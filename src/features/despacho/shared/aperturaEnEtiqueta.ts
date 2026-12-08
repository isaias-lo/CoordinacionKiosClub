// Qué movimiento de apertura lleva un pallet, para su etiqueta. PURO.
//
// ── EL PEDIDO ──────────────────────────────────────────────────────────────────────────────────
//
// 08/12/2026, armando la apertura de 66OSO. Odoo parte una apertura en varios movimientos por
// sección, numerados en el origen:
//
//     Abastecimiento Apertura Comida 7 - 66OSO 08/12/2026
//     Abastecimiento Apertura Hogar 4 - 66OSO 08/12/2026
//     Abastecimiento Apertura Aseo 1 - 66OSO 08/12/2026
//
// y la etiqueta tiene que decir que es una apertura y cuál de esos lleva el pallet —«COMIDA 7»—,
// para cuadrarlo al recibir. Hasta acá la banda APERTURA salía solo cuando la tienda entraba como
// adelanto con día de movimientos (`bandaApertura.ts`): una apertura con movimientos del mismo día
// salía como etiqueta normal.
//
// ── DE DÓNDE SALE EL NÚMERO ───────────────────────────────────────────────────────────────────
//
// Del pallet mismo: `picking_pallets.refs` guarda los movimientos de Odoo que lleva, unidos con
// «+» (en 66OSO, el P1 es `99REC/DT/158784`), y el número se lee del origen de cada uno. Sin refs
// que calcen no se adivina: si el grupo es de apertura, la etiqueta lo dice, sin número.

export interface AperturaEtiqueta {
  /** «COMIDA 7», «COMIDA 5 Y 7», «COMIDA 7 · ASEO 1». Vacío si no hay número que leer. */
  movimientos: string;
}

/** Lo mínimo de un movimiento de Odoo: su nombre (lo que guarda `refs`) y su origen. */
export interface MovimientoConOrigen {
  name: string;
  origin: string | null | undefined;
}

const RE_APERTURA = /\bapertura\b/i;
const RE_MOVIMIENTO = /\bapertura\s+(comida|hogar|aseo|chocolates?)\s*(\d+)/i;
/** El orden de las secciones en la etiqueta: el mismo de la Planilla. */
const ORDEN = ['COMIDA', 'ASEO', 'HOGAR', 'CHOCOLATE'];

/** La sección y el número de un movimiento de apertura, o `null` si el origen no los trae. */
export function movimientoDeApertura(origin: string | null | undefined): { seccion: string; numero: number } | null {
  const m = RE_MOVIMIENTO.exec(String(origin ?? ''));
  if (!m) return null;
  const s = m[1].toUpperCase();
  return { seccion: s.startsWith('CHOCOLATE') ? 'CHOCOLATE' : s, numero: Number(m[2]) };
}

/**
 * Si el pallet es de apertura y qué movimientos lleva, o `null` si no es de apertura.
 *
 * `operaciones` son los movimientos de su grupo (tienda + cuenta); `refs`, los del pallet.
 */
export function aperturaDelPallet(
  operaciones: readonly MovimientoConOrigen[],
  refs: string | null | undefined,
): AperturaEtiqueta | null {
  const mios = new Set(String(refs ?? '').split('+').map(s => s.trim()).filter(Boolean));
  const delPallet = mios.size ? operaciones.filter(o => mios.has(o.name)) : [];
  // Sin refs que calcen, el grupo completo dice SI es apertura; el número no se puede saber.
  const fuente = delPallet.length ? delPallet : operaciones;
  if (!fuente.some(o => RE_APERTURA.test(String(o.origin ?? '')))) return null;
  if (!delPallet.length) return { movimientos: '' };

  const porSeccion = new Map<string, Set<number>>();
  for (const o of delPallet) {
    const m = movimientoDeApertura(o.origin);
    if (!m) continue;
    const nums = porSeccion.get(m.seccion) ?? new Set<number>();
    nums.add(m.numero);
    porSeccion.set(m.seccion, nums);
  }
  const movimientos = [...porSeccion.entries()]
    .sort(([a], [b]) => ORDEN.indexOf(a) - ORDEN.indexOf(b))
    .map(([s, ns]) => `${s} ${[...ns].sort((x, y) => x - y).join(' Y ')}`)
    .join(' · ');
  return { movimientos };
}
