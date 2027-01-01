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

// ── HOY ───────────────────────────────────────────────────────────────────────────────────────
//
// Las filas de hoy las carga PickingScreen en cuatro lecturas y llegan vacías mientras tanto: un arreglo vacío no
// dice si no hubo nada, si todavía no contesta la base o si falló. Por eso cada lectura anota de qué DÍA es y si
// llegó (31/12/2026). Con el día, pasada la medianoche las filas de ayer tampoco se muestran como de hoy.

export type LecturaDeHoy = 'impresiones' | 'eventos' | 'pallets' | 'nombres';
export type LecturasDeHoy = Readonly<Partial<Record<LecturaDeHoy, { dia: string; ok: boolean }>>>;

export function llego(l: LecturasDeHoy, cual: LecturaDeHoy, dia: string): boolean {
  return l[cual]?.dia === dia && l[cual].ok;
}

export function fallo(l: LecturasDeHoy, cual: LecturaDeHoy, dia: string): boolean {
  return l[cual]?.dia === dia && !l[cual].ok;
}

/** Anota cómo terminó una lectura. Si ese día ya había llegado, una relectura que falla no lo borra: sigue lo último
 *  bueno. Devuelve el MISMO objeto si no cambia nada, para no redibujar en cada vuelta. */
export function anotarLectura(l: LecturasDeHoy, cual: LecturaDeHoy, dia: string, ok: boolean): LecturasDeHoy {
  const antes = l[cual];
  if (antes && (antes.dia > dia || (antes.dia === dia && (antes.ok || !ok)))) return l;
  return { ...l, [cual]: { dia, ok } };
}

/** Al reintentar, lo que falló vuelve a estar cargando. */
export function reintentando(l: LecturasDeHoy): LecturasDeHoy {
  return Object.fromEntries(Object.entries(l).filter(([, x]) => x.ok));
}

/** El estado de HOY con las lecturas que usa una pantalla. Igual que en un día anterior, si falla UNA falla el día. */
export function estadoDeHoy(l: LecturasDeHoy, cuales: readonly LecturaDeHoy[], hoy: string): EstadoDia {
  if (cuales.some(c => fallo(l, c, hoy))) return 'error';
  return cuales.every(c => llego(l, c, hoy)) ? 'listo' : 'cargando';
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
