// Qué se muestra del día que se mira en Actividad e Historial: cargando, error, sin historia o los
// datos. Módulo puro (sin React ni Supabase); la carga está en `useDiaMirado.ts`.
//
// ── POR QUÉ LA RESPUESTA LLEVA SU DÍA (31/12/2026) ────────────────────────────────────────────
//
// Antes la pantalla guardaba «las filas del otro día» sin decir de cuál. Al pasar de un día anterior
// a otro, las del primero seguían a la vista bajo la fecha nueva hasta que llegaba la respuesta, sin
// ninguna señal, y el CSV se bajaba con el nombre del día nuevo y las filas del viejo. Con el día
// pegado a la respuesta, lo que no es del día que se mira no se puede mostrar.

import type { ActivityData } from './cargarDia';
import type { PrintRecord, PickerNameChange, PalletSlot } from '../picking-types';
import type { PickingEvento } from '../picking-utils';

/** El primer día que tiene la base viva. Lo anterior quedó en otro proyecto (CLAUDE.md, «Hay TRES
 *  proyectos de Supabase») y desde acá no se lee: esos días no están vacíos, están en otra parte. */
export const PRIMER_DIA_CON_REGISTROS = '2026-09-28';

export type EstadoDia = 'cargando' | 'listo' | 'error' | 'sin-historia';

export const DIA_VACIO: ActivityData = { printRecords: [], nameChanges: [], palletSlots: [], eventos: [] };

export function esAnteriorALaHistoria(dia: string): boolean {
  return dia < PRIMER_DIA_CON_REGISTROS;
}

/** Lo que contestó la base: de qué día es, y los datos (`null` = no se pudo leer). */
export interface RespuestaDelDia { dia: string; datos: ActivityData | null }

/** Lo que se muestra de `dia` con la última respuesta que llegó. */
export function vistaDelDia(respuesta: RespuestaDelDia | null, dia: string): { estado: EstadoDia; datos: ActivityData } {
  if (esAnteriorALaHistoria(dia)) return { estado: 'sin-historia', datos: DIA_VACIO };
  if (!respuesta || respuesta.dia !== dia) return { estado: 'cargando', datos: DIA_VACIO };
  if (!respuesta.datos) return { estado: 'error', datos: DIA_VACIO };
  return { estado: 'listo', datos: respuesta.datos };
}

/** Cuántas impresiones dijo la base que hay hoy (`null` = no contestó). */
export interface RespuestaDeHoy { dia: string; total: number | null }

/**
 * El estado de HOY. Las filas de hoy las carga PickingScreen y llegan vacías mientras tanto: un
 * arreglo vacío no dice si no hay impresiones o si todavía no contestan. Por eso se le pregunta a la
 * base cuántas hay, y solo un 0 suyo es «Sin impresiones hoy» (31/12/2026: el Historial decía
 * «0» y «Sin impresiones hoy» mientras cargaba).
 */
export function estadoDeHoy(respuesta: RespuestaDeHoy | null, hoy: string, filas: number): EstadoDia {
  if (filas > 0) return 'listo';
  if (!respuesta || respuesta.dia !== hoy) return 'cargando';
  // Dice que hay y no llegó ninguna: la carga de las filas falló.
  return respuesta.total === 0 ? 'listo' : 'error';
}

interface Respuesta { data: unknown[] | null; error: { message?: string } | null }

/**
 * Las cuatro lecturas de un día, juntas. Si falla UNA, falla el día: con `data ?? []` un error de la
 * base se mostraba como «Sin impresiones ese día», que es afirmar algo que no se sabe (31/12/2026).
 */
export function armarDia(r: { prints: Respuesta; eventos: Respuesta; pallets: Respuesta; nombres: Respuesta }): ActivityData {
  for (const [tabla, x] of Object.entries(r)) {
    if (x.error || !x.data) throw new Error(`No se pudo leer ${tabla}: ${x.error?.message || 'sin respuesta'}`);
  }
  return {
    printRecords: r.prints.data as PrintRecord[],
    eventos:      r.eventos.data as PickingEvento[],
    palletSlots:  (r.pallets.data as PalletSlot[])
      .filter(s => !String(s.state_key ?? '').endsWith('__bodega') && s.picker_label !== 'Bodega'),
    nameChanges:  r.nombres.data as PickerNameChange[],
  };
}
