import type { supabaseServer } from '@/lib/supabaseServer';
import {
  filasParaGuardar, nombresPorSincronizar, type CambioDueno, type PedidoDueno, type SeccionDueno,
} from '@/features/picking/ajustes/duenosPorSeccion';
import { nombreOlasDePersona } from '@/features/picking/ajustes/nombresDePicker';

// El dueño por sección en el servidor: leer el historial y mantener `picker_canonical_names` al día.
// Las reglas son de `ajustes/duenosPorSeccion.ts`; esto solo habla con la base. Lo usan
// `/api/pickers-personas` y `/api/picker-canonical-names`.

type Sb = ReturnType<typeof supabaseServer>;

/** Postgres responde 42P01 cuando la tabla no existe: el SQL todavía no se corrió. */
export const TABLA_NO_EXISTE = '42P01';

export const FALTA_SQL_DUENOS = 'Falta correr sql/2026-12-24_duenos_por_seccion.sql para elegir por sección.';

/**
 * Todo el historial, o `filas: null` si la tabla todavía no existe. De a mil filas, como corta
 * PostgREST (CLAUDE.md): la tabla es chica, pero un tope silencioso no avisa el día que deja de serlo.
 */
export async function historialDuenos(sb: Sb): Promise<{ filas: CambioDueno[] | null; error?: string }> {
  const filas: CambioDueno[] = [];
  for (let desde = 0; ; desde += 1000) {
    const r = await sb.from('cuenta_duenos')
      .select('cuenta, seccion, persona, desde, creado_por, created_at')
      .order('id').range(desde, desde + 999);
    if (r.error?.code === TABLA_NO_EXISTE) return { filas: null };
    if (r.error) return { filas: null, error: r.error.message };
    for (const f of r.data ?? []) {
      filas.push({
        cuenta: String(f.cuenta), seccion: f.seccion as SeccionDueno, persona: String(f.persona ?? ''),
        desde: String(f.desde).slice(0, 10), creadoPor: (f.creado_por as string | null) ?? null,
        creadoEn: (f.created_at as string | null) ?? null,
      });
    }
    if ((r.data ?? []).length < 1000) break;
  }
  return { filas };
}

/** Guarda un cambio ya validado, con las filas «desde siempre» si es el primero de la cuenta. */
export async function guardarCambioDueno(
  sb: Sb, historial: readonly CambioDueno[], canonicos: Readonly<Record<string, string>>,
  cambio: PedidoDueno, por: string,
): Promise<string | null> {
  const filas = filasParaGuardar(historial, canonicos, cambio).map(f => ({ ...f, creado_por: por }));
  const { error } = await sb.from('cuenta_duenos').upsert(filas, { onConflict: 'cuenta,seccion,desde' });
  return error ? (error.code === TABLA_NO_EXISTE ? FALTA_SQL_DUENOS : error.message) : null;
}

/**
 * Lleva `display_name` a quien arma Seco hoy (o Congelados, si Seco quedó vacía) en las cuentas
 * configuradas por sección. Es lo que siguen leyendo la auditoría, la lista de personas y la pantalla
 * del teléfono. Cuando cambia la persona, la cuenta hereda los nombres de planilla que la persona que
 * llega ya tiene en otra cuenta, y nunca los del que se fue (ver `ajustes/nombresDePicker.ts`).
 */
export async function sincronizarNombres(
  sb: Sb, historial: readonly CambioDueno[], hoy: string, por: string,
): Promise<string | null> {
  const r = await sb.from('picker_canonical_names').select('key, display_name, nombre_olas, nombre_auditoria');
  if (r.error) return r.error.message;
  const filas = r.data ?? [];
  const canonicos = Object.fromEntries(filas.map(f => [String(f.key), String(f.display_name ?? '')]));
  for (const c of nombresPorSincronizar(historial, canonicos, hoy)) {
    const otras = filas.filter(f => f.key !== c.key);
    const u = await sb.from('picker_canonical_names').update({
      display_name: c.ahora,
      nombre_olas: nombreOlasDePersona(otras, c.ahora),
      nombre_auditoria: nombreOlasDePersona(otras.map(f => ({ display_name: f.display_name, nombre_olas: f.nombre_auditoria })), c.ahora),
      updated_by_name: por,
      updated_at: new Date().toISOString(),
    }).eq('key', c.key);
    if (u.error) return u.error.message;
  }
  return null;
}
