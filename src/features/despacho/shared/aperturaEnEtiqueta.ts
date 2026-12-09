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
// y la etiqueta tiene que decir que es una apertura y cuál de esos lleva el pallet, para cuadrarlo
// al recibir. Hasta acá la banda APERTURA salía solo cuando la tienda entraba como
// adelanto con día de movimientos (`bandaApertura.ts`): una apertura con movimientos del mismo día
// salía como etiqueta normal.
//
// ── DE DÓNDE SALE EL NÚMERO ───────────────────────────────────────────────────────────────────
//
// Del pallet mismo: `picking_pallets.refs` guarda los movimientos de Odoo que lleva, unidos con
// «+» (en 66OSO, el P1 es `99REC/DT/158784`), y el número se lee del origen de cada uno. Sin refs
// que calcen no se adivina: si el grupo es de apertura, la etiqueta lo dice, sin número.
//
// ── COMO LO DICE EL ORIGEN, NO A NUESTRA MANERA ───────────────────────────────────────────────
//
// La primera versión (#868) lo reescribía: «APERTURA · COMIDA 1», en mayúsculas y con CHOCOLATE en
// singular. El mismo 08/12 el coordinador pidió que dijera lo que dice el documento de origen
// —«Apertura Aseo 2», «Apertura Chocolates 1»—: es lo que se busca en Odoo para saber qué movimiento
// hizo cada picker, y una palabra distinta obliga a traducir. Por eso `texto` se copia tal cual y la
// sección normalizada queda SOLO para ordenar y no repetir.
//
// Tampoco se limita a las cuatro secciones de hoy: «Apertura <palabras> <número>» se lee igual, así
// una sección nueva sale con su nombre en vez de quedar sin número.

export interface AperturaEtiqueta {
  /** Los movimientos del pallet como los dice el origen, sin el «Apertura»: «Aseo 2»,
   *  «Comida 2 + Aseo 2». Vacío si no hay número que leer. */
  movimientos: string;
}

/** Lo mínimo de un movimiento de Odoo: su nombre (lo que guarda `refs`) y su origen. */
export interface MovimientoConOrigen {
  name: string;
  origin: string | null | undefined;
}

/** Un movimiento de apertura leído de su origen. */
export interface MovimientoDeApertura {
  /** La sección normalizada —COMIDA, ASEO, HOGAR, CHOCOLATE…—, solo para ordenar y no repetir. */
  seccion: string;
  numero: number;
  /** Como lo escribe el origen: «Aseo 2», «Chocolates 1». Es lo que va en la etiqueta. */
  texto: string;
}

const RE_APERTURA = /\bapertura\b/i;
// «Apertura», una o más PALABRAS y el número. Solo letras y espacios entre medio: la cola
// «- 66OSO 08/12/2026» no puede colarse como sección, y sin número no hay movimiento.
const RE_MOVIMIENTO = /\bapertura\s+(\p{L}+(?:\s+\p{L}+)*?)\s*(\d+)/iu;
/** El orden de las secciones en la etiqueta: el mismo de la Planilla. Las que no estén, al final. */
const ORDEN = ['COMIDA', 'ASEO', 'HOGAR', 'CHOCOLATE'];

function normal(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
}

/** La sección, el número y el texto de un movimiento de apertura, o `null` si el origen no los trae. */
export function movimientoDeApertura(origin: string | null | undefined): MovimientoDeApertura | null {
  const m = RE_MOVIMIENTO.exec(String(origin ?? ''));
  if (!m) return null;
  const palabras = m[1].replace(/\s+/g, ' ');
  const s = normal(palabras);
  return {
    seccion: s === 'CHOCOLATES' ? 'CHOCOLATE' : s,
    numero: Number(m[2]),
    texto: `${palabras} ${m[2]}`,
  };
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

  // Uno por movimiento: el mismo origen dos veces (dos refs, o un ref repetido) se dice una vez.
  const vistos = new Map<string, MovimientoDeApertura>();
  for (const o of delPallet) {
    const m = movimientoDeApertura(o.origin);
    if (m && !vistos.has(`${m.seccion}|${m.numero}`)) vistos.set(`${m.seccion}|${m.numero}`, m);
  }
  const lugar = (s: string) => { const i = ORDEN.indexOf(s); return i < 0 ? ORDEN.length : i; };
  // Cada uno con SU texto, unidos con «+» como los refs: «Comida 2 + Aseo 2». Juntar los números
  // («Comida 1 y 3») dejaría de ser lo que dice el origen de cada uno.
  const movimientos = [...vistos.values()]
    .sort((a, b) => lugar(a.seccion) - lugar(b.seccion) || a.seccion.localeCompare(b.seccion) || a.numero - b.numero)
    .map(m => m.texto)
    .join(' + ');
  return { movimientos };
}
