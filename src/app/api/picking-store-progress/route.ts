import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/apiAuth';
import { supabaseServer } from '@/lib/supabaseServer';
import { computeOdooProgress } from '@/features/picking/picking-utils';
import { computeStoreStatus } from '@/features/despacho/shared/storeStatus';
import { fechaChile } from '@/lib/fechaChile';
import { filasQueCambiaron } from '@/lib/filasQueCambiaron';

function todayISO(): string {
  // Un solo "hoy" para toda la app: el día del CD (America/Santiago). Ver lib/fechaChile.ts.
  return fechaChile();
}

const TIPO     = 'odoo-progress';
// Fila de control: guarda el timestamp del último refresco a Odoo. Vive en `shared_session_state` y
// no junto al progreso: ahí cada marca —una por minuto— se la mandaba Realtime a todas las Bodegas y
// Pickings abiertos, y cada uno recargaba. En esta tabla nadie está suscrito a esta fuente.
const META_FUENTE = 'odoo_refresco';
const TTL_MS   = 60_000;               // refresco batch automático: como máximo 1 por minuto (compartido entre todos)

/**
 * Llama UNA vez a Odoo (vía el proxy server-side `/api/odoo`, que usa las
 * credenciales de entorno) y calcula el progreso {total, done, congTotal, congDone} por
 * tienda (congTotal/congDone = subconteo de Abastecimiento Congelados, ver computeOdooProgress).
 * Devuelve null si Odoo falla → el caller usa la caché previa (best-effort).
 */
async function fetchOdooProgress(request: NextRequest): Promise<Record<string, { total: number; done: number; congTotal: number; congDone: number }> | null> {
  try {
    // Reenvía la sesión de quien pregunta: /api/odoo pide sesión desde el 16/10/2026.
    const cookie = request.headers.get('cookie');
    const authorization = request.headers.get('authorization');
    const res = await fetch(new URL('/api/odoo', request.url), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { cookie } : {}),
        ...(authorization ? { authorization } : {}),
      },
      // query vacío = TODAS las tiendas del día en una sola llamada batch.
      // includeDoneToday: cuenta también los pickings TERMINADOS hoy aunque su
      // scheduled_date sea de otro día (adelantados) → no quedan grises en el semáforo.
      body: JSON.stringify({ action: 'picking_today_operations', query: '', includeDoneToday: true }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      pickings?: Array<{ origin: string; state: string; toLocation?: string; partner?: string }>;
      error?: string;
    };
    if (data.error || !data.pickings) return null;

    return computeOdooProgress(data.pickings);
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  if (!await verifyAuth(request))
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const date = request.nextUrl.searchParams.get('date') ?? todayISO();
  const sb   = supabaseServer();

  const { data, error } = await sb
    .from('picking_session_state')
    .select('state_key, picker_label, updated_at')
    .eq('date', date)
    .eq('tipo', TIPO);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let rows = data ?? [];

  // ── Refresco perezoso y throttleado ──────────────────────────────────────
  // Solo para el día de hoy. Si la caché está vieja (> TTL), hace 1 llamada
  // batch a Odoo y actualiza la tabla. El "candado" es la fila META: se reclama
  // ANTES de llamar a Odoo para que peticiones concurrentes no disparen en
  // paralelo. Así, aunque haya N asistentes mirando bodegas, es máx 1 llamada/min.
  if (date === todayISO()) {
    const { data: meta } = await sb.from('shared_session_state')
      .select('state').eq('fecha', date).eq('fuente', META_FUENTE).maybeSingle();
    const lastTs = Number((meta?.state as { ts?: number } | null)?.ts) || 0;

    // Refresco automático: solo si la caché está vieja (> TTL)
    if (Date.now() - lastTs > TTL_MS) {
      // Reclamar la ventana (optimista) antes de la llamada lenta
      await sb.from('shared_session_state').upsert(
        { fecha: date, fuente: META_FUENTE, state: { ts: Date.now() }, updated_at: new Date().toISOString() },
        { onConflict: 'fecha,fuente' },
      );

      const fresh = await fetchOdooProgress(request);
      if (fresh) {
        const upRows = Object.entries(fresh).map(([cod, v]) => ({
          state_key:    cod,
          date,
          tipo:         TIPO,
          picker_label: JSON.stringify({ total: v.total, done: v.done, congTotal: v.congTotal, congDone: v.congDone }),
          updated_at:   new Date().toISOString(),
        }));
        // Solo las tiendas que avanzaron: reescribir las 60 cada minuto era el 60% de las
        // escrituras que reparte el tiempo real de toda la app. Ver `filasQueCambiaron.ts`.
        const cambiaron = filasQueCambiaron(upRows, rows, 'state_key', ['picker_label']);
        if (cambiaron.length) {
          await sb.from('picking_session_state').upsert(cambiaron, { onConflict: 'state_key,date' });
        }
        // Reflejar lo fresco en la respuesta (merge sobre lo leído)
        const map = new Map(rows.map(r => [r.state_key, r as typeof rows[number]]));
        for (const r of upRows) map.set(r.state_key, r);
        rows = Array.from(map.values());
      }
    }
  }

  const result: Record<string, { total: number; done: number; congTotal: number; congDone: number; status: string }> = {};
  for (const row of rows) {
    if (row.state_key.startsWith('__')) continue;   // saltar filas de control (la de antes del 21/12/2026)
    try {
      const parsed = JSON.parse(row.picker_label) as { total: number; done: number; congTotal?: number; congDone?: number };
      // status se calcula sobre el total completo (seco + congelados) — NO cambia el semáforo actual.
      const status = computeStoreStatus(parsed.total, parsed.done);
      // congTotal/congDone son opcionales: filas cacheadas viejas (previas a este cambio)
      // solo tienen {total,done} → defaultear a 0 para no romper el parseo.
      result[row.state_key] = {
        total:     parsed.total,
        done:      parsed.done,
        congTotal: parsed.congTotal ?? 0,
        congDone:  parsed.congDone ?? 0,
        status,
      };
    } catch { /* skip malformed */ }
  }
  return NextResponse.json({ stores: result });
}

// El POST (que PickingScreen usaba para postear su propio conteo de progreso) se eliminó a
// propósito: era un segundo escritor de picking_session_state(odoo-progress) con un `total`
// calculado distinto al del refresco batch del GET, y ambos se pisaban → semáforo inestable
// (verde↔naranja). Ahora el GET es la fuente única de verdad. No reintroducir un POST aquí
// sin unificar primero la atribución de tiendas con `resolveStoreCode`.
