// Un nombre por TANDA cuando una cuenta tuvo dos o más tandas en una tienda el mismo día. Módulo
// puro: sin red ni UI. Mockup aprobado el 11/12/2026 (sección 7, «Cada tanda con su nombre ·
// automático»).
//
// ── POR QUÉ LA TANDA ──────────────────────────────────────────────────────────────────────────
//
// Hasta acá el nombre era UNO por tienda + cuenta + día (`nombreDePicking.ts`), decidido el 02/12
// porque en noviembre nunca hubo dos personas con una cuenta en una tienda. En diciembre pasó dos
// veces en Seco, las dos con la cuenta de Jefferson Negrete: 66OSO el 08/12 y 65POF el 10/12. En
// 65POF Demian Sierra hizo Aseo 2 y Javiera Gonzalez Hogar 1, y elegir a Demian en Aseo cambió
// también Hogar: era el mismo dato.
//
// En Odoo una tanda se le asigna ENTERA a una persona, y en los dos casos cada una tuvo la suya
// (65POF: BATCH/DT/73961 y 73940; 66OSO: 73347 y 73337). Así que el alcance lo da la tanda y no
// hace falta preguntarlo. Medido del 01 al 09/12/2026: 37 combinaciones tienda + cuenta + día con
// dos tandas o más, y en ninguna de Seco dos personas compartieron tanda.
//
// Donde NO alcanza es Congelados: con la cuenta de Mario Patiño dos personas trabajan la MISMA
// tanda (24 tiendas el 03/12). Ahí la tanda no separa a nadie y quién hizo qué sigue saliendo de
// olas, como antes.
//
// ── CÓMO SE GUARDA ────────────────────────────────────────────────────────────────────────────
//
// En la misma tabla que el nombre de la tarjeta (`picking_session_state`), con su propio `tipo`:
// `P:BATCH/DT/73961`. La clave lleva el sufijo como todo uso nuevo (`claveSesion`), así no pelea
// por la fila con el nombre de la tarjeta. Sin migración.
//
// ── QUÉ MANDA ─────────────────────────────────────────────────────────────────────────────────
//
//     nombre de la tanda  >  nombre de la tarjeta  >  dueño de la cuenta
//
// La regla es la misma en todos lados —Picking, la etiqueta, Bodega, la Planilla y Estadísticas— y
// NO depende de cuántas tandas haya: si un lado leyera la tanda y otro la tarjeta, podrían decir dos
// nombres distintos para el mismo pallet. Lo que cambia con dos tandas o más es solo QUÉ se escribe
// al elegir: con una, la tarjeta y su tanda (para que una fila vieja de la tanda no tape lo nuevo);
// con varias, solo la tanda elegida. Ver `palletsDelCambio`.

import { TIPO_NOMBRE } from '@/lib/sessionStateKeys';
import { esAuditoria } from '@/features/despacho/shared/aperturaOdoo';
import { movimientoDeApertura } from '@/features/despacho/shared/aperturaEnEtiqueta';
import { seccionDePlanilla } from './seccionDePlanilla';

/** El comienzo del `tipo` del nombre de una tanda: «P:». */
export const PREFIJO_TANDA = `${TIPO_NOMBRE}:`;

/** El `tipo` de la fila con el nombre de UNA tanda: «P:BATCH/DT/73961». */
export function tipoNombreDeTanda(tanda: string): string {
  return `${PREFIJO_TANDA}${tanda.trim()}`;
}

/** La tanda de un `tipo`, o `null` si la fila no es el nombre de una tanda. */
export function tandaDelTipo(tipo: string | null | undefined): string | null {
  const t = String(tipo ?? '');
  if (!t.startsWith(PREFIJO_TANDA)) return null;
  return t.slice(PREFIJO_TANDA.length).trim() || null;
}

/** ¿La fila es un nombre —de la tarjeta o de una tanda—? Sin `tipo` es de la tarjeta: las más viejas. */
export function esTipoDeNombre(tipo: string | null | undefined): boolean {
  const t = String(tipo ?? '').trim();
  return t === '' || t === TIPO_NOMBRE || tandaDelTipo(t) !== null;
}

/**
 * Una tanda que se puede guardar, limpia, o `null`.
 *
 * Se rechaza lo que rompería algo: el «+» es con lo que se unen las tandas de un pallet
 * (`unirBatches`), y «|», «,» y los paréntesis son separadores de llaves y de filtros.
 */
export function tandaValida(x: unknown): string | null {
  const s = String(x ?? '').trim();
  if (!s || s.length > 60 || /[|+,()]/.test(s)) return null;
  return s;
}

/** Las tandas distintas, en el orden en que aparecen. Los vacíos no son tandas. */
export function tandasDistintas(valores: Iterable<string | null | undefined>): string[] {
  const out: string[] = [];
  const vistas = new Set<string>();
  for (const v of valores) {
    const s = String(v ?? '').trim();
    if (s && !vistas.has(s)) { vistas.add(s); out.push(s); }
  }
  return out;
}

/**
 * Las tandas de un pallet. Su `batch` es la unión con «+» de las tandas de los movimientos que
 * lleva (`unirBatches`): uno armado dentro de una sección lleva solo la suya; uno armado en
 * «Todas», todas las de la tarjeta.
 */
export function tandasDelBatch(batch: string | null | undefined): string[] {
  return tandasDistintas(String(batch ?? '').split('+'));
}

/** El número de la tanda, para mostrarla corta: «BATCH/DT/73961» → «73961». */
export function numeroDeTanda(tanda: string): string {
  const m = /(\d+)\s*$/.exec(tanda);
  return m ? m[1] : tanda.trim();
}

/**
 * El nombre que le toca a algo hecho en esas tandas: un pallet, un movimiento.
 *
 * Una tanda con su nombre, ese. Varias —un pallet armado en «Todas»—: si todas dicen la misma
 * persona, esa; si dicen personas distintas no hay una sola que poner y va el de la tarjeta. Sin
 * tanda —un encargado manual, un pallet anterior al 15/10/2026—, el de la tarjeta.
 */
export function nombreParaTandas(
  tandas: readonly string[],
  nombresPorTanda: ReadonlyMap<string, string>,
  deLaTarjeta: string,
): string {
  if (tandas.length === 0) return deLaTarjeta;
  const deCada = tandas.map(t => nombresPorTanda.get(t)?.trim() || deLaTarjeta);
  return deCada.every(n => n === deCada[0]) ? deCada[0] : deLaTarjeta;
}

/** Lo que se eligió y para qué alcance. */
export interface CambioDeTanda {
  nombre: string;
  /** La tanda del movimiento o de la fila donde se eligió, si tiene. */
  tanda: string | null;
  /** La cuenta tuvo varias tandas en la tienda: el cambio vale SOLO para esta. */
  soloTanda: boolean;
}

/**
 * Los pallets que tienen que pasar a decir el nombre nuevo.
 *
 * El nombre de un pallet queda escrito al crearlo (`picker_label`), y la etiqueta y Bodega lo leen
 * de ahí: sin renombrarlos seguirían diciendo el de antes (caso 39PSB, ver `renamePickerSlots`).
 *
 * - Solo una tanda: los pallets de esa tanda y de ninguna otra. Uno armado en «Todas», con las dos
 *   tandas, no es solo de esta persona: conserva lo que tenía.
 * - Toda la tarjeta: todos, MENOS los de otra tanda que ya tiene su propio nombre y es otro. Pasa
 *   cuando la misma cuenta trabajó Seco y Congelados en la tienda y cada pestaña eligió el suyo:
 *   renombrar todo le pondría a las cajas de congelado el nombre elegido en Seco.
 */
export function palletsDelCambio(
  pallets: ReadonlyArray<{ id: number; batch?: string | null }>,
  cambio: CambioDeTanda,
  nombresPorTanda: ReadonlyMap<string, string>,
): number[] {
  const nombre = cambio.nombre.trim();
  return pallets.filter(p => {
    const suyas = tandasDelBatch(p.batch);
    if (cambio.soloTanda) return !!cambio.tanda && suyas.length === 1 && suyas[0] === cambio.tanda;
    if (suyas.length !== 1 || suyas[0] === cambio.tanda) return true;
    const propio = nombresPorTanda.get(suyas[0])?.trim();
    return !propio || propio === nombre;
  }).map(p => p.id);
}

/** Lo mínimo de una operación de Odoo en Picking para saber su tanda y qué lleva. */
export interface OperacionConTanda {
  name: string;
  origin?: string | null;
  state?: string;
  batch?: string | null;
  categories?: readonly string[];
}

/** Una tanda de la tarjeta, con lo que lleva: «Aseo 2», «Comida + Hogar». */
export interface TandaDeOperaciones {
  tanda: string;
  titulo: string;
}

/**
 * Lo que es un movimiento, para nombrar su tanda: como lo dice el origen en una apertura («Aseo 2»,
 * el mismo texto de la banda de la etiqueta) y si no, su sección.
 */
export function parteDeMovimiento(origin: string | null | undefined, seccion: string | null | undefined): string {
  return movimientoDeApertura(origin)?.texto ?? (seccion ?? '').trim();
}

/** Las partes sin repetir, unidas como en la banda de la etiqueta: «Comida 2 + Aseo 2». */
export function tituloDeTanda(partes: Iterable<string>): string {
  return tandasDistintas(partes).join(' + ');
}

/**
 * Las tandas de las operaciones de una tarjeta, en orden, con lo que lleva cada una.
 *
 * No cuentan las anuladas —no son trabajo de nadie— ni las auditorías: una auditoría es un
 * movimiento gemelo del original a nombre de quien audita, y su nombre se anota en «¿Quién
 * auditó?», no en la etiqueta del pallet.
 */
export function tandasDeOperaciones(ops: readonly OperacionConTanda[]): TandaDeOperaciones[] {
  const porTanda = new Map<string, string[]>();
  for (const o of ops) {
    const tanda = String(o.batch ?? '').trim();
    if (!tanda || o.state === 'cancel' || esAuditoria(o.origin)) continue;
    const parte = parteDeMovimiento(o.origin, seccionDePlanilla(o.origin ?? '') ?? o.categories?.[0] ?? null) || o.name;
    const partes = porTanda.get(tanda);
    if (partes) partes.push(parte); else porTanda.set(tanda, [parte]);
  }
  return [...porTanda].map(([tanda, partes]) => ({ tanda, titulo: tituloDeTanda(partes) }));
}
