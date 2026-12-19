// Si un pallet es de URGENCIA y de qué secciones, para su etiqueta. PURO.
//
// ── EL PEDIDO ──────────────────────────────────────────────────────────────────────────────────
//
// 19/12/2026: Abastecimiento creó 59 movimientos «Urgencia Comida - 20CTC 19/12/2026» y el
// coordinador pidió que la etiqueta del pallet lo diga, para no mezclarlos al cargar ni al recibir.
// Mockup aprobado ese día: una banda a franjas con «URGENCIA» y la sección como la dice el origen.
//
// ── QUÉ MOVIMIENTOS SON DEL PALLET ─────────────────────────────────────────────────────────────
//
// Los `refs` del pallet NO alcanzan: Picking le guarda a cada pallet los movimientos de TODO su
// grupo (tienda + cuenta). Si una cuenta tiene un abastecimiento normal y una urgencia de la misma
// tienda, mirar solo los refs pondría la banda en los pallets normales. Por eso se acota, en orden:
//
//   1. a la TANDA del pallet: es como Odoo las separa (el 19/12 cada urgencia iba en su tanda);
//   2. si no, a los refs, cuando dejan afuera algo (un movimiento que llegó después del pallet);
//   3. y después a la SECCIÓN del pallet, si tiene una.
//
// Con eso, si lo que queda es TODO urgencia, hay banda. Si queda mezclado, hay banda solo si la
// tanda o los refs lo acotaron (el pallet lleva de las dos cosas); si nada lo acotó, no se adivina.

import { categoriaDeOrigin } from './aperturaOdoo';

export interface UrgenciaEtiqueta {
  /** Las secciones de urgencia del pallet, como las dice el origen: «Comida», «Comida + Aseo». */
  secciones: string;
}

/** Lo mínimo de un movimiento del grupo: su nombre (lo que guardan los refs), su origen y su tanda. */
export interface MovimientoDelGrupo {
  name: string;
  origin: string | null | undefined;
  batch?: string | null;
}

/** Lo que se sabe del pallet. */
export interface PalletParaUrgencia {
  refs?: string | null;
  /** Sus tandas (`tandasDelBatch`). */
  tandas?: readonly string[];
  /** Su sección de Picking: comida, aseo, hogar, chocolates, congelados. */
  seccion?: string | null;
}

/** ¿Es una urgencia? Anclado al principio, igual que el cruce: «Guía Urgencia …» no lo es. */
export function esUrgencia(origin: string | null | undefined): boolean {
  return /^\s*urgencia\b/i.test(String(origin ?? ''));
}

/** El orden de las secciones en la banda: el mismo de la Planilla. */
const ORDEN = ['Comida', 'Aseo', 'Hogar', 'Chocolates', 'Congelados'];
const lugar = (s: string) => { const i = ORDEN.indexOf(s); return i < 0 ? ORDEN.length : i; };

/** La urgencia del pallet, o `null` si no es de urgencia o no se puede saber. */
export function urgenciaDelPallet(
  operaciones: readonly MovimientoDelGrupo[],
  pallet: PalletParaUrgencia,
): UrgenciaEtiqueta | null {
  let candidatos = [...operaciones];
  let acotadoFuerte = false;

  const tandas = new Set((pallet.tandas ?? []).map(t => t.trim()).filter(Boolean));
  const porTanda = tandas.size ? candidatos.filter(o => tandas.has(String(o.batch ?? '').trim())) : [];
  if (porTanda.length) {
    candidatos = porTanda;
    acotadoFuerte = true;
  } else {
    const refs = new Set(String(pallet.refs ?? '').split('+').map(s => s.trim()).filter(Boolean));
    const porRefs = refs.size ? candidatos.filter(o => refs.has(o.name)) : [];
    if (porRefs.length) {
      acotadoFuerte = porRefs.length < candidatos.length;
      candidatos = porRefs;
    }
  }

  const seccion = String(pallet.seccion ?? '').trim().toLowerCase();
  if (seccion) {
    const deLaSeccion = candidatos.filter(o => (categoriaDeOrigin(o.origin) ?? '').toLowerCase() === seccion);
    if (deLaSeccion.length) candidatos = deLaSeccion;
  }

  const urgentes = candidatos.filter(o => esUrgencia(o.origin));
  if (!urgentes.length) return null;
  if (urgentes.length < candidatos.length && !acotadoFuerte) return null;

  const secciones = [...new Set(urgentes.map(o => categoriaDeOrigin(o.origin)).filter((s): s is string => !!s))]
    .sort((a, b) => lugar(a) - lugar(b) || a.localeCompare(b));
  return { secciones: secciones.join(' + ') };
}
