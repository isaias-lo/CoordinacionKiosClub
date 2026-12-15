// Los slots de Picking del día, repartidos por tienda para Nacional. PURO.
//
// ── POR QUÉ (61RIO, 63CAL, 60PBL · 10/12/2026) ────────────────────────────────────────────────
//
// Nacional indexa por NOMBRE de tienda («Los Pablos»), y el nombre sale de `TIENDAS`, que para
// las tiendas creadas en Config (las que no están en SENDU_EXTRAS) se llena en runtime con
// `registrarTiendasBD`, DESPUÉS del fetch a /api/tiendas. La consulta a `picking_pallets` sale
// en paralelo y suele volver antes: en esa primera carga el código de esas tiendas no tiene
// nombre y sus slots se saltaban (`if (!name) continue`), sin aviso.
//
// La hidratación re-dibujaba la lista de tiendas pero NO volvía a cargar los slots. Las
// unidades de esas tiendas quedaban fuera hasta que cualquier cambio en `picking_pallets` —de
// cualquier tienda— disparaba otra carga por Realtime: el pallet «desaparece y vuelve a
// aparecer», y solo en las tiendas nuevas. Las curadas a mano tienen nombre desde el arranque.
//
// RM/Costa no tiene el problema: indexa por código, que viene en la fila.
//
// Por eso esta función devuelve también los códigos que se quedaron sin tienda: quien la llama
// puede volver a cargar cuando el catálogo los conozca, en vez de perderlos callado.

export interface FilaConTienda { store_cod?: unknown }

export function agruparSlotsPorTienda<F extends FilaConTienda, S>(
  filas: readonly F[],
  claveDe: (cod: string) => string | undefined,
  construir: (fila: F) => S,
): { porClave: Record<string, S[]>; sinTienda: string[] } {
  const porClave: Record<string, S[]> = {};
  const sinTienda: string[] = [];
  for (const fila of filas) {
    const cod = String(fila.store_cod ?? '');
    const clave = claveDe(cod);
    if (!clave) {
      if (cod && !sinTienda.includes(cod)) sinTienda.push(cod);
      continue;
    }
    (porClave[clave] ??= []).push(construir(fila));
  }
  return { porClave, sinTienda };
}

/** ¿El catálogo acaba de conocer alguna tienda cuyos slots se saltaron en la última carga? */
export function hayQueRecargarSlots(sinTienda: readonly string[], agregadas: readonly string[]): boolean {
  if (!sinTienda.length || !agregadas.length) return false;
  const nuevas = new Set(agregadas.map(c => String(c).trim().toUpperCase()));
  return sinTienda.some(c => nuevas.has(String(c).trim().toUpperCase()));
}
