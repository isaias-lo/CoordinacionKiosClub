// Escribir solo las filas que cambian. Puro y testeable.
//
// Postgres trata un UPDATE con los mismos valores como un cambio más, y Realtime se lo manda a cada
// equipo conectado. Desde el 28/09 hasta el 21/12/2026 `picking_session_state` acumuló 1.618.307
// updates sobre 5.113 filas y `despacho_sesion` 938.529 sobre 1.893: casi todos reescribían lo
// mismo. Eso agotó la cuota de mensajes y dejó la app sin servicio.

/** Las filas de `nuevas` que no están en `existentes`, o están con otro valor en algún `campo`. */
export function filasQueCambiaron<T extends object>(
  nuevas: readonly T[],
  existentes: readonly Partial<T>[],
  clave: keyof T,
  campos: readonly (keyof T)[],
): T[] {
  const previas = new Map(existentes.map(f => [f[clave], f]));
  return nuevas.filter(n => {
    const previa = previas.get(n[clave]);
    return !previa || campos.some(c => previa[c] !== n[c]);
  });
}

/**
 * Suma a una lista lo que trajo una consulta «desde lo último que vi». Lo repetido se reemplaza (la
 * consulta pide un poco de más, a propósito) y queda ordenado por `orden`. Devuelve la MISMA lista
 * si no trajo nada distinto, para no redibujar.
 */
export function sumarNovedades<T>(
  previas: T[], nuevas: readonly T[], clave: (f: T) => string | number, orden: (f: T) => string,
): T[] {
  const mapa = new Map(previas.map(f => [clave(f), f]));
  let cambio = false;
  for (const n of nuevas) {
    const p = mapa.get(clave(n));
    if (p && JSON.stringify(p) === JSON.stringify(n)) continue;
    mapa.set(clave(n), n);
    cambio = true;
  }
  if (!cambio) return previas;
  return [...mapa.values()].sort((a, b) => (orden(a) < orden(b) ? -1 : orden(a) > orden(b) ? 1 : 0));
}

/** ISO `ms` antes de `iso`: el margen por escrituras que se confirman fuera de orden. */
export function unPocoAntes(iso: string, ms = 60_000): string {
  return new Date(new Date(iso).getTime() - ms).toISOString();
}

/** ¿Los pallets en pantalla son los mismos que tiene la base, y con el mismo peso? */
export function mismosPallets(
  local: ReadonlyMap<number, number | null>,
  base: readonly { id: number; peso_kg: number | null }[],
): boolean {
  if (local.size !== base.length) return false;
  return base.every(b => local.has(b.id) && Number(local.get(b.id) ?? 0) === Number(b.peso_kg ?? 0));
}
