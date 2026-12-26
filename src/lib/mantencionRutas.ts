import type { SupabaseClient } from '@supabase/supabase-js';
import { enTandas, todasLasFilas } from '@/lib/mantencionServer';
import { permisoDe } from '@/lib/permisoUsuario';
import { ROL_TECNICO } from '@/features/mantencion/utils/permisoMantencion';
import {
  COLUMNAS_PARADA, COLUMNAS_RUTA, COLUMNAS_TRABAJO, rutasDeFilas,
  type FilaParada, type FilaRuta, type FilaTrabajo, type LugarRuta,
} from '@/features/mantencion/utils/filasRuta';
import type { RutaMant, TecnicoMant } from '@/features/mantencion/tipos';
import { telefonoDeTienda } from '@/features/mantencion/utils/telefono';

// Lectura de las rutas de Mantención (Fase 2), con service role. Las reglas están en
// `features/mantencion/utils/rutas.ts`; el armado de filas, en `utils/filasRuta.ts`.

/**
 * Quiénes pueden ir en una ruta: las cuentas con rol de técnico. El rol sale de `app_metadata`
 * (lo escribe solo el servidor, ver #826), nunca de `user_metadata`.
 */
export async function tecnicosDisponibles(sb: SupabaseClient): Promise<TecnicoMant[]> {
  return (await usuariosConRol(sb, ROL_TECNICO)).map(({ id, nombre }) => ({ id, nombre }));
}

/** Las cuentas con un rol, por nombre. El rol sale de `app_metadata` (ver arriba). */
export async function usuariosConRol(sb: SupabaseClient, rol: string): Promise<Array<{ id: string; nombre: string; correo: string | null }>> {
  const out: Array<{ id: string; nombre: string; correo: string | null }> = [];
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    for (const u of data.users) {
      if (permisoDe(u).role !== rol) continue;
      const nombre = (u.user_metadata?.full_name as string | undefined)?.trim() || u.email || 'Sin nombre';
      out.push({ id: u.id, nombre, correo: u.email ?? null });
    }
    if (data.users.length < 1000) break;
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Nombre, dirección, coordenadas y teléfono de cada tienda (o lugar de Mantención, como el CD). */
export async function ubicacionesDe(sb: SupabaseClient, codigos: readonly string[]): Promise<Map<string, LugarRuta>> {
  const out = new Map<string, LugarRuta>();
  const unicos = [...new Set(codigos)];
  for (const tanda of enTandas(unicos)) {
    const { data, error } = await sb.from('tiendas')
      .select('codigo, nombre, direccion, lat, lon, tel_encargado, tel_supervisor').in('codigo', tanda);
    if (error) throw new Error(`tiendas: ${error.message}`);
    for (const t of (data ?? []) as Array<{
      codigo: string; nombre: string; direccion: string | null; lat: number | null; lon: number | null;
      tel_encargado: string | null; tel_supervisor: string | null;
    }>) {
      out.set(t.codigo.toUpperCase(), {
        nombre: t.nombre, direccion: t.direccion, lat: t.lat, lon: t.lon,
        telefono: telefonoDeTienda(t.tel_encargado, t.tel_supervisor),
      });
    }
    const faltan = tanda.filter(c => !out.has(c.toUpperCase()));
    if (faltan.length) {
      const { data: lugares } = await sb.from('mant_lugares').select('codigo, nombre').in('codigo', faltan);
      for (const l of (lugares ?? []) as Array<{ codigo: string; nombre: string }>) {
        out.set(l.codigo.toUpperCase(), { nombre: l.nombre, direccion: null, lat: null, lon: null, telefono: null });
      }
    }
  }
  return out;
}

/**
 * Las rutas entre `desde` y `hasta` (ambas incluidas), con paradas y trabajos. Con `tecnicoId`,
 * solo las de ese técnico. El rango siempre viene acotado: ver `rangoDeRutas`.
 */
export async function cargarRutas(
  sb: SupabaseClient,
  { desde, hasta, tecnicoId, ids }: { desde?: string; hasta?: string; tecnicoId?: string; ids?: readonly string[] },
): Promise<RutaMant[]> {
  const rutas = await todasLasFilas<FilaRuta>((d, h) => {
    let q = sb.from('mant_rutas').select(COLUMNAS_RUTA);
    if (desde) q = q.gte('fecha', desde);
    if (hasta) q = q.lte('fecha', hasta);
    if (tecnicoId) q = q.contains('tecnico_ids', [tecnicoId]);
    if (ids) q = q.in('id', ids.length ? [...ids] : ['00000000-0000-0000-0000-000000000000']);
    return q.order('fecha').order('id').range(d, h);
  });
  if (!rutas.length) return [];

  const paradas: FilaParada[] = [];
  for (const tanda of enTandas(rutas.map(r => r.id))) {
    paradas.push(...await todasLasFilas<FilaParada>((d, h) =>
      sb.from('mant_paradas').select(COLUMNAS_PARADA).in('ruta_id', tanda).order('id').range(d, h)));
  }
  const trabajos: FilaTrabajo[] = [];
  for (const tanda of enTandas(paradas.map(p => p.id))) {
    trabajos.push(...await todasLasFilas<FilaTrabajo>((d, h) =>
      sb.from('mant_trabajos').select(COLUMNAS_TRABAJO).in('parada_id', tanda).order('id').range(d, h)));
  }
  const lugares = await ubicacionesDe(sb, paradas.map(p => p.codigo_tienda));
  return rutasDeFilas(rutas, paradas, trabajos, lugares);
}

/** La ruta y la parada de un trabajo, para saber quién puede marcarlo. */
export async function trabajoConRuta(sb: SupabaseClient, trabajoId: number) {
  const { data: t, error } = await sb.from('mant_trabajos')
    .select(`${COLUMNAS_TRABAJO}, client_op_id`).eq('id', trabajoId).maybeSingle();
  if (error) throw new Error(`mant_trabajos: ${error.message}`);
  if (!t) return null;
  const trabajo = t as FilaTrabajo & { client_op_id: string | null };
  const parada = await paradaConRuta(sb, trabajo.parada_id);
  return parada ? { trabajo, ...parada } : null;
}

export async function paradaConRuta(sb: SupabaseClient, paradaId: number) {
  const { data: p, error } = await sb.from('mant_paradas').select(COLUMNAS_PARADA).eq('id', paradaId).maybeSingle();
  if (error) throw new Error(`mant_paradas: ${error.message}`);
  if (!p) return null;
  const parada = p as FilaParada;
  const { data: r, error: rErr } = await sb.from('mant_rutas').select(COLUMNAS_RUTA).eq('id', parada.ruta_id).maybeSingle();
  if (rErr) throw new Error(`mant_rutas: ${rErr.message}`);
  return r ? { parada, ruta: r as FilaRuta } : null;
}
