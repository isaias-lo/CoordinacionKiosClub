// Pallets pesados y por pesar de cada tienda, para el tablero de Despacho (1 dic 2026).
//
// ── POR QUÉ SE MIRA PICKING ────────────────────────────────────────────────────────────────────
//
// El Enrutador cuenta los pallets de `despacho_sesion`, que es lo GUARDADO en Bodega. Un pallet
// que Picking ya imprimió pero que Bodega todavía no pesó no está ahí: el lunes 30 nov 02SCL tenía
// 4 pallets en Picking (2 pesados) y el tablero mostraba 2; 59EGN, 5 (3 pesados) contra 3. Isaias
// pidió ver en la tienda que sigue en Bodega «la cantidad de pallets, incluyendo pesado y no
// pesado», para saber lo que viene antes de que Bodega la cierre.
//
// ── POR QUÉ NO CAMBIA EL TOTAL VÁLIDO ──────────────────────────────────────────────────────────
//
// CLAUDE.md: «Los conteos salen de lo GUARDADO en Bodega, no de Picking». Si Bodega une pallets o
// suma un chocolate a un pallet, lo que sale hacia la flota es lo registrado. Por eso:
//   - tienda TERMINADA (verde): manda el número de Bodega, siempre. Picking solo dice si quedó
//     alguno sin pesar.
//   - tienda EN BODEGA (gris): todavía no es carga para rutear (no se puede asignar). Se muestra
//     el mayor de los dos números, como anticipo, y cuántos faltan por pesar.
// Nada de esto entra a la capacidad del camión, al registro ni al manifiesto.

import { slotPesado } from '../../shared/sinPesar';

/** Fila de `picking_pallets` como la devuelve `/api/picking-pallets?date=` (solo activas). */
export interface FilaPesaje {
  store_cod?: string | null;
  tipo?: string | null;
  peso_kg?: number | string | null;
}

export interface PesajeTienda {
  /** Pallets que Picking tiene para la tienda ese día. */
  pallets: number;
  /** De esos, los que Bodega ya guardó, también en 0 kg. */
  pesados: number;
}

/**
 * Cuenta los pallets (tipo 'P') por tienda. Bultos, chocolates, contenedores y pallets web ('W',
 * que no se pesan nunca, ver `sinPesar.ts`) no entran: lo que se pidió es pallets.
 * `norm` es el normalizador de códigos del Enrutador, para que la llave calce con `calT`.
 */
export function pesajePorTienda(
  filas: readonly FilaPesaje[],
  norm: (cod: string) => string,
): Record<string, PesajeTienda> {
  const out: Record<string, PesajeTienda> = {};
  for (const f of filas) {
    if (String(f.tipo ?? '').toUpperCase() !== 'P') continue;
    const cod = String(f.store_cod ?? '').trim();
    if (!cod) continue;
    const k = norm(cod);
    const t = out[k] ?? (out[k] = { pallets: 0, pesados: 0 });
    t.pallets += 1;
    if (slotPesado(f.peso_kg)) t.pesados += 1;
  }
  return out;
}

/**
 * Lo que se dibuja en la tienda: pallets y cuántos faltan por pesar.
 * `bodega` = pallets guardados en Bodega (calT.p, con contenedores sumados como hoy).
 */
export function palletsVisibles(opts: {
  bodega: number;
  pesaje?: PesajeTienda;
  terminada: boolean;
}): { pallets: number; porPesar: number } {
  const { bodega, pesaje, terminada } = opts;
  if (!pesaje) return { pallets: bodega, porPesar: 0 };
  const sinPesar = Math.max(0, pesaje.pallets - pesaje.pesados);
  if (terminada) return { pallets: bodega, porPesar: Math.min(sinPesar, bodega) };
  return { pallets: Math.max(bodega, pesaje.pallets), porPesar: sinPesar };
}
