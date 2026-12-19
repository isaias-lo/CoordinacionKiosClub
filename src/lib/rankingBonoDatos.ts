// Lectura de lo que necesita el ranking de bono, compartida por la pantalla
// (`/api/actividad/ranking`) y la copia a Google Sheets (`/api/actividad/ranking/sheets`): las dos
// tienen que contar EXACTAMENTE lo mismo, y la forma más barata de garantizarlo es que lean por el
// mismo sitio. Las reglas de qué cuenta están en `features/despacho/actividad/utils/rankingBono.ts`.

import { supabaseServer } from '@/lib/supabaseServer';
import { fechaChile, limitesDiaChile } from '@/lib/fechaChile';
import {
  CLAVE_PARTICIPANTES, finDeMes, mesesEntre, parseParticipantes, type FilaBono,
} from '@/features/despacho/actividad/utils/rankingBono';

/**
 * Primer día en el proyecto vivo: empieza el 29/09 (ver CLAUDE.md; lo anterior está en el proyecto
 * viejo y no se trae). Desde ese día todas las filas tienen actor y slot (medido el 10 dic).
 * Septiembre queda como un mes de DOS días: la pantalla lo dice (`inicioDatos`), para que no se
 * lea como un mes flojo. Isaias pidió mostrarlo igual (10 dic).
 */
export const INICIO_DATOS = '2026-09-29';
const ACCIONES = ['registrar_item', 'eliminar_item', 'revertir', 'unificar', 'sumar'];
const PAGINA = 1000;

async function leerMes(mes: string): Promise<FilaBono[]> {
  const sb = supabaseServer();
  const desde = limitesDiaChile(`${mes}-01`).desde;
  const hasta = limitesDiaChile(finDeMes(mes)).hasta;
  const filas: FilaBono[] = [];
  // PostgREST corta en ~1000 filas sin avisar: se pagina, con orden estable.
  for (let off = 0; ; off += PAGINA) {
    const { data, error } = await sb
      .from('actividad_bodega')
      .select('id, created_at, actor_id, actor_name, accion, fuente, tienda_cod, tienda_nombre, mensaje, detalle')
      .in('accion', ACCIONES)
      .gte('created_at', desde)
      .lt('created_at', hasta)
      .order('id', { ascending: true })   // orden estable: sin él una página repite o salta filas
      .range(off, off + PAGINA - 1);
    if (error) throw new Error(error.message);
    const pagina = (data ?? []) as FilaBono[];
    filas.push(...pagina);
    if (pagina.length < PAGINA) break;
  }
  return filas;
}

/** Valores de `config_despacho` que usa el bono. */
async function leerConfig(claves: string[]): Promise<Record<string, string>> {
  const { data, error } = await supabaseServer().from('config_despacho').select('clave, valor').in('clave', claves);
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).map(r => [r.clave as string, (r.valor as string) ?? '']));
}

export interface DatosBono {
  hoy: string;
  meses: string[];
  filas: FilaBono[];
  participantes: string[] | null;
  config: Record<string, string>;
}

/** Todo lo de `actividad_bodega` desde `INICIO_DATOS`, un mes por consulta y en paralelo. */
export async function leerDatosBono(clavesExtra: string[] = []): Promise<DatosBono> {
  const hoy = fechaChile();
  const meses = mesesEntre(INICIO_DATOS, hoy);
  const [porMes, config] = await Promise.all([
    Promise.all(meses.map(leerMes)),
    leerConfig([CLAVE_PARTICIPANTES, ...clavesExtra]),
  ]);
  return { hoy, meses, filas: porMes.flat(), participantes: parseParticipantes(config[CLAVE_PARTICIPANTES]), config };
}
