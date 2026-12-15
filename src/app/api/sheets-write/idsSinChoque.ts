// Que una fila de DESPACHO nunca pise la de OTRA unidad. Puro y testeable.
//
// ── QUÉ PASABA (medido el 07/12/2026) ──────────────────────────────────────────────────────────
//
// El id de una fila es `${orden}${cod}${stamp}${prefijo}` (ver `idsRepetidos` en `mirror.ts`): el
// sello es el día de DESPACHO y el `orden` vuelve a empezar en 1 cada día. Dos unidades de días de
// armado distintos que salen el mismo día con el mismo número sacan el MISMO id. Pasa cuando
// Bodega registra con la fecha de despacho igual a la de armado —el 11/11 y el 18/11 todas sus
// filas salieron así— y el día anterior ya había sellado las suyas con ese mismo día.
//
// El espejo no distinguía eso de un re-registro: si el id ya existía, ACTUALIZABA la fila con el
// peso, las medidas y el `picking_slot_id` de la unidad nueva. La fila del otro pallet quedaba
// pisada, y la hoja —que filtra por id— ni siquiera agregaba la segunda. El 10/11 y el 17/11
// salieron así del registro, y del CRUCE PESOS, 31 pallets y 3.553 kg.
//
// ── LA REGLA ───────────────────────────────────────────────────────────────────────────────────
//
// Una fila es de la unidad que dice su `picking_slot_id`. Si el id que llega ya es de OTRA unidad
// —en la base o en la hoja—, la que llega se escribe como `${id}-${slot}`. Es determinista: al
// re-registrar, la unidad vuelve a caer en esa misma fila y la actualiza en vez de duplicarse.
// Sin `picking_slot_id` de un lado o del otro no se puede saber de quién es la fila, y se deja
// como antes. Desde noviembre todas las filas de Bodega lo traen (2.861 de 2.861).
//
// Se resuelve en el servidor y no en `buildRows` a propósito: vale desde el deploy para todos los
// equipos, también para las handheld que siguen con la versión vieja en caché.

/** Una unidad que se escribió con otro id porque el suyo ya era de otra unidad. */
export interface Renombre {
  /** El id que traía la fila. */
  de: string;
  /** El id con que se escribió. */
  a: string;
  /** La unidad que llegaba (`picking_slot_id`). */
  unidad: number;
  /** La unidad dueña del id que traía. */
  duena: number;
}

/** El id de una unidad cuyo id natural ya es de otra. */
export function idSinChoque(id: string, slot: number): string {
  return `${id}-${slot}`;
}

/** El `picking_slot_id` de una celda o un campo: un número positivo, o `null`. */
export function unidadDe(v: unknown): number | null {
  const n = Number(String(v ?? '').trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * De qué unidad es cada id que ya existe. La base manda: es la que lee el cruce. La hoja completa
 * lo que la base no tiene —una fila que se escribió en la hoja y cuya copia a la base falló— y su
 * unidad conocida cubre una de la base sin unidad.
 */
export function unirDuenas(
  base: Iterable<{ id: string; picking_slot_id: unknown }>,
  hoja: Iterable<readonly [string, number | null]>,
): Map<string, number | null> {
  const duenas = new Map<string, number | null>();
  for (const [id, slot] of hoja) if (id) duenas.set(id, slot);
  for (const fila of base) {
    const slot = unidadDe(fila.picking_slot_id);
    if (slot !== null || !duenas.has(fila.id)) duenas.set(fila.id, slot);
  }
  return duenas;
}

/**
 * Los ids con que se escribe un lote, en el mismo orden.
 *
 * `duenas` dice de qué unidad es cada id que YA existe; `null` = existe pero no se sabe de quién.
 * Dentro del lote vale lo mismo: si dos filas traen el mismo id para unidades distintas, la
 * segunda también se renombra (el caso de `idsRepetidos`, que antes solo se avisaba).
 */
export function resolverChoques(
  lote: readonly { id: string; slot: number | null }[],
  duenas: ReadonlyMap<string, number | null>,
): { ids: string[]; renombres: Renombre[] } {
  const ocupados = new Map(duenas);
  const ids: string[] = [];
  const renombres: Renombre[] = [];
  for (const { id, slot } of lote) {
    const duena = ocupados.get(id);
    if (slot === null || duena === null || duena === undefined || duena === slot) {
      ids.push(id);
      if (slot !== null && duena === undefined) ocupados.set(id, slot);
      continue;
    }
    const nuevo = idSinChoque(id, slot);
    ids.push(nuevo);
    ocupados.set(nuevo, slot);
    renombres.push({ de: id, a: nuevo, unidad: slot, duena });
  }
  return { ids, renombres };
}

/** Una línea para el log: qué id estaba ocupado, por quién, y cómo se escribió la que llegaba. */
export function textoRenombres(renombres: readonly Renombre[]): string {
  return renombres.map(r => `${r.de} es de la unidad ${r.duena}: la ${r.unidad} va como ${r.a}`).join('; ');
}
