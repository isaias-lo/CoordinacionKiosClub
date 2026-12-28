// POST /api/respaldo-productividad — copia un día a «Productividad pickers · Respaldo».
//
// Lo llama la Planilla después de registrar el día en olas (y su botón «Copiar el día al respaldo»). El
// cuerpo trae solo la fecha: el día lo calcula ESTE servidor, pidiéndole a Estadísticas lo mismo que muestra
// la pantalla (`estadisticasDelDia.ts`), igual que el cierre nocturno de los últimos 3 días (`cierre/route.ts`).
// Las filas salen de la misma función, `armarRespaldo`. Ver `seguimiento/respaldoProductividad.ts`.
//
// ── LA COPIA SEGURA (28/12/2026, punto de la revisión de Estadísticas del 21/12) ───────────────
//
// Hasta acá la ruta aceptaba a cualquiera con sesión, escribía los números que mandaba el navegador sin
// recalcularlos, y borraba la copia anterior del día ANTES de escribir la nueva. Ahora:
//   - solo copia quien puede abrir Picking, que es donde está el botón;
//   - lo que se escribe lo calcula el servidor, con la sesión de quien copia;
//   - primero se escribe y después se borra lo viejo (`escribirRespaldo`): si algo falla, no se pierde el día;
//   - un día sin movimientos no se copia, para no borrar lo que ya estaba.

import { NextRequest, NextResponse } from 'next/server';
import { verifyRuta } from '@/lib/apiAuth';
import { fechaChile } from '@/lib/fechaChile';
import { SinPermisoEnRespaldo, URL_RESPALDO, completarPlanilla, escribirRespaldo } from '@/lib/respaldoSheet';
import { armarRespaldo, registradoEl } from '@/features/picking/seguimiento/respaldoProductividad';
import { ultimosPorDia } from '@/features/picking/seguimiento/planillaFormulas';
import { leerDatosDeControl } from './datosDeControl';
import { estadisticasDelDia } from './estadisticasDelDia';

// Calcular el día (unos segundos) y escribir las pestañas.
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  if (!await verifyRuta(request, '/picking')) {
    return NextResponse.json({ ok: false, error: 'Para copiar el día al respaldo hay que poder abrir Picking.' },
                             { status: 403 });
  }

  const body = await request.json().catch(() => null) as { fecha?: unknown } | null;
  const fecha = typeof body?.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.fecha) ? body.fecha : null;
  if (!fecha) return NextResponse.json({ ok: false, error: 'Fecha inválida' }, { status: 400 });
  if (fecha > fechaChile()) {
    return NextResponse.json({ ok: false, error: 'Ese día todavía no llega: no hay nada que copiar.' }, { status: 400 });
  }

  // La sesión de quien copia, reenviada a Estadísticas como en `picking-store-progress`.
  const cookie = request.headers.get('cookie');
  const authorization = request.headers.get('authorization');
  const dia = await estadisticasDelDia(new URL(request.url).origin, fecha, {
    ...(cookie ? { cookie } : {}),
    ...(authorization ? { authorization } : {}),
  });
  if ('error' in dia) {
    return NextResponse.json({ ok: false, error: `No se pudo calcular el día en Estadísticas: ${dia.error}. No se escribió nada.` },
                             { status: 502 });
  }
  if (dia.pedidos.length === 0) {
    return NextResponse.json({ ok: false,
      error: 'Estadísticas no tiene movimientos de ese día: no se copió nada, para no borrar lo que ya estaba.' },
      { status: 409 });
  }

  const cuando = registradoEl(new Date());
  const control = await leerDatosDeControl();
  const filas = armarRespaldo(fecha, dia, cuando, { ...control, cierre: false });

  try {
    const escritas = await escribirRespaldo(fecha, filas);
    // Las pestañas de fórmulas y, si el día es especial, su último validado. Va aparte: si falla, el
    // día ya quedó copiado y la respuesta lo dice.
    const planilla = await completarPlanilla(ultimosPorDia([[fecha, dia.pedidos]])).catch((e: unknown) => {
      console.error('[respaldo-productividad] pestañas de fórmulas', e);
      return { error: e instanceof Error ? e.message : 'No se pudieron completar las pestañas de fórmulas' };
    });
    return NextResponse.json({ ok: true, fecha, escritas, url: URL_RESPALDO, planilla });
  } catch (e) {
    if (e instanceof SinPermisoEnRespaldo) {
      return NextResponse.json({ ok: false, error: e.message, motivo: 'sin-permiso' }, { status: 403 });
    }
    console.error('[respaldo-productividad]', e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : 'No se pudo escribir el respaldo' },
                             { status: 500 });
  }
}
