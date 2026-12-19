// Los conteos que cada Bodega publica en `despacho_sesion` para el Enrutador. Puro y testeable.
//
// ── POR QUÉ EXISTE ─────────────────────────────────────────────────────────────────────────────
//
// 19/12/2026, reclamo de Kimberly desde el Enrutador: «a veces sale 0 o 1 pallets y luego vuelve a
// su cantidad normal por tienda».
//
// Los dos contextos de Bodega (AppContext → Nacional, SantiagoContext → RM/Costa) arrancan con lo
// que el equipo dejó en localStorage la última vez que abrió la pantalla — `loadInitialState` /
// `loadState` —, y recién después bajan el estado del día desde `shared_session_state`. Ese
// arranque puede tener horas: la handheld que abrió Bodega a las 9 tiene 1 pallet de una tienda
// que a las 15 ya lleva 4.
//
// El push del estado completo ya esperaba a esa primera bajada (`isInitializedRef`, «guarda
// anti-wipe»). El de los CONTEOS no: el efecto de TiendasPage / StepForm corría al montar, con el
// arranque viejo, y hacía upsert de TODAS las tiendas con esos números. El Enrutador los recibe por
// Realtime y los dibuja; medio segundo después llega el estado real, el efecto vuelve a correr y
// los números vuelven. Cada vez que alguien abre o recarga Bodega en cualquier equipo.
//
// `combinarFilas` (rutas/utils/conteosPorFuente.ts) no lo tapa: combina las filas de los DOS
// espejos, y aquí se pisa la fila del mismo espejo.
//
// Regla: mientras el contexto no se hidrató desde el servidor, no se publica nada — ni a
// `despacho_sesion` ni al caché `regionesCounts`/`santiagoCounts`.

export type ConteoTienda = { p: number; b: number; c: number; ch: number };

export interface ConteosParaPublicar {
  /** Solo tiendas con carga. */
  counts: Record<string, ConteoTienda>;
  /** Todas las tiendas que este equipo tiene en pantalla, con o sin carga (ver `pushCounts`). */
  conocidas: string[];
}

function conCarga(t: ConteoTienda): boolean {
  return t.p > 0 || t.b > 0 || t.c > 0 || t.ch > 0;
}

/**
 * Nacional: `dispatch` viene indexado por NOMBRE de tienda; `codDe` lo traduce al código (las que
 * no están en el catálogo se saltan, como siempre). Devuelve `null` si todavía no hay que publicar.
 */
export function conteosNacional<T extends { pkg: string }>(opts: {
  hidratado: boolean;
  dispatch: Record<string, readonly T[]>;
  codDe: (nombre: string) => string | undefined;
  bultos: (items: readonly T[]) => number;
}): ConteosParaPublicar | null {
  if (!opts.hidratado) return null;
  const counts: Record<string, ConteoTienda> = {};
  const conocidas: string[] = [];
  for (const [nombre, items] of Object.entries(opts.dispatch)) {
    const cod = opts.codDe(nombre);
    if (!cod) continue;
    conocidas.push(cod);
    if (!items.length) continue;
    const t: ConteoTienda = {
      p:  items.filter(i => i.pkg === 'pallet').length,
      b:  opts.bultos(items),
      c:  items.filter(i => i.pkg === 'contenedor').length,
      ch: items.filter(i => i.pkg === 'chocolate').length,
    };
    if (conCarga(t)) counts[cod] = t;
  }
  return { counts, conocidas };
}

/** RM/Costa: `items` ya viene indexado por código. Devuelve `null` si todavía no hay que publicar. */
export function conteosSantiago<T extends { tipo: string }>(opts: {
  hidratado: boolean;
  items: Record<string, readonly T[]>;
  bultos: (items: readonly T[]) => number;
}): ConteosParaPublicar | null {
  if (!opts.hidratado) return null;
  const counts: Record<string, ConteoTienda> = {};
  const conocidas = Object.keys(opts.items);
  for (const [cod, list] of Object.entries(opts.items)) {
    const t: ConteoTienda = {
      p:  list.filter(i => i.tipo === 'Pallet').length,
      b:  opts.bultos(list),
      c:  list.filter(i => i.tipo === 'Contenedor').length,
      ch: list.filter(i => i.tipo === 'Chocolate').length,
    };
    if (conCarga(t)) counts[cod] = t;
  }
  return { counts, conocidas };
}
