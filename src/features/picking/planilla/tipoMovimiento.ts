// El TIPO de cada movimiento de la Planilla, y la tienda partida en un bloque por tipo. Módulo puro.
//
// ── EL PEDIDO ──────────────────────────────────────────────────────────────────────────────────
//
// 19/12/2026: Abastecimiento creó 59 movimientos «Urgencia Comida - 20CTC 19/12/2026» (#919 los
// trata como un abastecimiento más). El coordinador pidió, con mockup aprobado ese día, que la hoja
// impresa y la Planilla de la app digan de qué tipo es cada fila, en una columna al lado de la zona:
//
//     01TPS | Stripcenter | URGENCIA
//     01TPS | Stripcenter | Abastecimiento
//
// «así se sabe si se repiten tiendas». Una tienda con los dos tipos el mismo día sale en DOS filas
// seguidas, una por tipo; la Urgencia primero, como en su ejemplo. Una apertura dice «Apertura».
//
// ── POR QUÉ SE PARTE AL DIBUJAR Y NO AL ARMAR ─────────────────────────────────────────────────
//
// `armarPlanilla` sigue dando una fila por tienda: de esa forma la leen el registro en olas, los
// totales, el estado del día y el filtro. Partirla ahí habría movido todo eso; acá solo se decide
// cómo se MUESTRA. Las dos hojas y la pantalla parten con esta misma función, así que no pueden
// partir distinto.

import { SECCIONES, type FilaPlanilla, type SeccionPlanilla } from './armarPlanilla';

export type TipoMovimiento = 'Urgencia' | 'Abastecimiento' | 'Apertura';

/** El orden de los bloques de una tienda: la Urgencia primero, como en el ejemplo del coordinador. */
export const ORDEN_TIPOS: readonly TipoMovimiento[] = ['Urgencia', 'Abastecimiento', 'Apertura'];

/**
 * El tipo de un movimiento por su origen. Sirve igual para el de una auditoría, que es el mismo
 * origen con AUDITORIA delante: «AUDITORIA Urgencia Comida - 01TPS 19/12/2026» es de una urgencia.
 */
export function tipoDeMovimiento(origin: string | null | undefined): TipoMovimiento {
  const o = String(origin ?? '');
  if (/\burgencia\b/i.test(o)) return 'Urgencia';
  if (/\bapertura\b/i.test(o)) return 'Apertura';
  return 'Abastecimiento';
}

/** El tipo de una celda o un auditor. Lo que no lo trae —una línea agregada a mano— es un abastecimiento. */
export function tipoDe(x: { tipo?: TipoMovimiento | null }): TipoMovimiento {
  return x.tipo ?? 'Abastecimiento';
}

/** Cómo se escribe en la columna: la urgencia en mayúsculas, que es la que hay que ver. */
export function textoDeTipo(tipo: TipoMovimiento | null): string {
  if (tipo === 'Urgencia') return 'URGENCIA';
  return tipo ?? '';
}

/** Una fila de la hoja: la tienda con solo los movimientos de UN tipo. */
export interface BloqueTipo {
  fila: FilaPlanilla;
  /** `null` cuando la tienda no tiene movimientos en las secciones de esa hoja: va una fila sin tipo. */
  tipo: TipoMovimiento | null;
  /** La posición de la TIENDA, no del bloque: las filas de una misma tienda llevan el mismo fondo. */
  indiceTienda: number;
  /** El primer bloque de su tienda: ahí van los agregados, que son de la tienda y no de un tipo. */
  primero: boolean;
  /** Los tipos que tiene la tienda en esa hoja, en orden. */
  tiposDeLaTienda: readonly TipoMovimiento[];
}

/**
 * Cada tienda en un bloque por tipo, mirando solo las `secciones` de esa hoja: en la de Seco, una
 * tienda con urgencia solo en Chocolates no tiene por qué salir dos veces.
 */
export function bloquesPorTipo(
  filas: readonly FilaPlanilla[],
  secciones: readonly SeccionPlanilla[] = SECCIONES,
): BloqueTipo[] {
  const out: BloqueTipo[] = [];
  filas.forEach((fila, indiceTienda) => {
    const presentes = new Set<TipoMovimiento>();
    for (const s of secciones) for (const c of fila.celdas[s]) presentes.add(tipoDe(c));
    const tipos = ORDEN_TIPOS.filter(t => presentes.has(t));
    if (tipos.length === 0) {
      out.push({ fila, tipo: null, indiceTienda, primero: true, tiposDeLaTienda: [] });
      return;
    }
    tipos.forEach((tipo, k) => {
      const celdas = { ...fila.celdas };
      for (const s of SECCIONES) celdas[s] = fila.celdas[s].filter(c => tipoDe(c) === tipo);
      out.push({ fila: { ...fila, celdas }, tipo, indiceTienda, primero: k === 0, tiposDeLaTienda: tipos });
    });
  });
  return out;
}

/**
 * Las auditorías que van en la fila de un bloque.
 *
 * Con un solo tipo en la tienda, todas: si el origen de una auditoría no dijera el tipo, igual tiene
 * que verse. Con dos o más, cada una en la fila de su tipo, y la que no calce con ninguno en la
 * primera: una auditoría no se cae de la hoja por no saber dónde ponerla.
 */
export function auditoresDelBloque<A extends { tipo?: TipoMovimiento | null }>(
  todos: readonly A[],
  bloque: Pick<BloqueTipo, 'tipo' | 'tiposDeLaTienda' | 'primero'>,
): A[] {
  if (bloque.tiposDeLaTienda.length <= 1 || bloque.tipo === null) return [...todos];
  return todos.filter(a => tipoDe(a) === bloque.tipo
    || (bloque.primero && !bloque.tiposDeLaTienda.includes(tipoDe(a))));
}

/** Cuántas tiendas tienen al menos una fila de urgencia: va en el encabezado de la hoja. */
export function tiendasConUrgencia(bloques: readonly BloqueTipo[]): number {
  return new Set(bloques.filter(b => b.tipo === 'Urgencia').map(b => b.fila.cod)).size;
}
