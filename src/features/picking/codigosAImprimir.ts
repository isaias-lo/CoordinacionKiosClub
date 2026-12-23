// Qué etiquetas se pueden imprimir: solo las que tienen su código guardado. Puro y testeable.
//
// ── QUÉ PASÓ (23/12/2026) ─────────────────────────────────────────────────────────────────────
//
// Bodega avisó que la pistola no leía algunos códigos. Sí los leía: la base no los conocía. En 39PSB
// se agregaron 10 chocolates y se imprimió enseguida, con 8 todavía viajando al servidor. El código
// se guardó para los 2 que ya habían llegado; mientras tanto llegaron los otros 8 y la impresión,
// que se dibuja después, los incluyó con un número que nadie guardó. El 21/12 pasó igual en 57CAS,
// 66OSO y 53VAL.
//
// Dos reglas, entonces: se espera a que lo que va en camino llegue ANTES de numerar, y se imprime
// exactamente lo que se numeró — no lo que haya en pantalla un momento después.

import { buildCanonicalId } from './picking-utils';

export interface SlotAImprimir {
  id: number;
  store_cod: string;
  state_key: string;
  tipo?: string | null;
}

export interface CodigoDeSlot {
  id: number;
  seq: number;
  canonical_id: string;
}

/**
 * Las unidades de esos encargados que están viajando al servidor: provisorias (id negativo) que no
 * quedaron en la cola sin conexión. Las de la cola no se esperan: pueden tardar horas.
 */
export function altasEnViaje(
  slots: readonly SlotAImprimir[], stateKeys: ReadonlySet<string>, enCola: ReadonlyMap<number, unknown>,
): number {
  return slots.filter(s => s.id < 0 && stateKeys.has(s.state_key) && !enCola.has(s.id)).length;
}

/** El número y el código de cada unidad guardada de esos encargados (o solo de `soloIds`). */
export function codigosAImprimir(
  slots: readonly SlotAImprimir[],
  numeros: Readonly<Record<number, number>>,
  stateKeys: ReadonlySet<string>,
  fecha: string,
  soloIds?: ReadonlySet<number>,
): CodigoDeSlot[] {
  const out: CodigoDeSlot[] = [];
  for (const s of slots) {
    if (!(s.id > 0) || !stateKeys.has(s.state_key)) continue;
    if (soloIds && !soloIds.has(s.id)) continue;
    const seq = numeros[s.id];
    if (seq === undefined) continue; // "Sin asignar": no se numera ni se imprime
    out.push({ id: s.id, seq, canonical_id: buildCanonicalId(s.tipo || 'P', seq, s.store_cod, fecha) });
  }
  return out;
}

/**
 * Deja en la pantalla el número con que se guardó cada unidad, sin esperar a Realtime: la etiqueta
 * se dibuja con esto, y tiene que decir lo mismo que la base. Uno que ya tenía código lo conserva.
 */
export function conCodigosGuardados<S extends { id: number; seq?: number | null; canonical_id?: string | null }>(
  slots: S[], codigos: readonly CodigoDeSlot[],
): S[] {
  const porId = new Map(codigos.map(c => [c.id, c]));
  return slots.map(s => {
    const c = porId.get(s.id);
    return !c || s.canonical_id ? s : { ...s, seq: c.seq, canonical_id: c.canonical_id };
  });
}

/** Espera a que `pendientes()` llegue a 0. Con tope: una conexión colgada no traba la impresión. */
export async function esperarAltas(pendientes: () => number, topeMs = 8000, cadaMs = 100): Promise<void> {
  const fin = Date.now() + topeMs;
  while (pendientes() > 0 && Date.now() < fin) await new Promise(r => setTimeout(r, cadaMs));
}
