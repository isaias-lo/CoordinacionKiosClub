// Las «Unidades» como las cuenta la hoja del bono, calculadas desde Odoo. Módulo puro: entran las
// listas de materiales y las líneas movidas, salen unidades por movimiento.
//
// ── DE DÓNDE SALE ─────────────────────────────────────────────────────────────────────────────
//
// La hoja «Tiempo Picking» —con la que la jefatura arma el bono— no copia la cantidad de Odoo.
// Según el analista de operaciones (03/12/2026), se descargan los movimientos y la LISTA DE
// MATERIALES de los productos, un código suyo los cruza y eso se sube a la hoja. Un pack cerrado
// cuenta como UNA unidad, «porque es como una caja».
//
// ── LA REGLA, DEDUCIDA Y MEDIDA ───────────────────────────────────────────────────────────────
//
//  1. Un pack es una lista de materiales (`mrp.bom`) de UN solo componente: «1 pack ← N unidades».
//  2. La hoja solo reconoce el pack si el código interno del PRODUCTO PACK termina en P o M.
//  3. Por LÍNEA de Odoo: primero los packs enteros, del más grande al más chico, y lo que sobra
//     suelto. 26 latas con pack de 12 = 2 packs + 2 sueltas = 4.
//
// Medido contra los 3.359 movimientos de la hoja del 02/11 al 02/12/2026:
//
//     esta regla ................................... 3.079 exactos (91,7%)
//     con todos los packs, sin mirar el código ..... 2.814 (83,8%)
//     solo los que terminan en P ...................   763 (22,7%)
//     sumando por producto en vez de por línea ..... 3.057 (91,0%)
//     la cantidad de Odoo tal cual .................  15 de 83 en una muestra
//
// Lo que paga el bono es el TOTAL del mes por persona, y ahí la diferencia mediana es 0,21%: 35 de
// 36 personas quedan bajo el 1%. El 8% de movimientos que no calza no se pudo explicar: no son
// ediciones posteriores a validar, y los mismos packs sí se convierten en otros movimientos.
//
// ── POR QUÉ LA HOJA CUENTA PACKS ──────────────────────────────────────────────────────────────
//
// Hasta el 18/09/2026, en Odoo 16, a la tienda se le despachaba el PRODUCTO pack: en agosto
// salieron 567 «Pack 12 Mountain Dew». Desde Odoo 19 (21/09) se despacha la unidad: en noviembre,
// 8.968 latas. Sin convertir, Odoo cuenta 3,5 veces lo que la hoja. La conversión vuelve a contar
// cajas, como antes de la migración.
//
// ── LO QUE LA HOJA NO RECONOCE ────────────────────────────────────────────────────────────────
//
// 26 de las 6.062 listas de pack tienen el producto pack sin código o con uno que termina en
// número, y la hoja los cuenta de a uno. Uno solo pesa: Chupa Chups Minis, pack de 80 con código
// FCARCHP051, sumó 37.999 unidades de más en noviembre —el 6,6% del mes—, chupete por chupete,
// aunque siempre sale en tarros cerrados (149 de 149 líneas en múltiplos de 80). Por eso se
// calculan las DOS: `comoLaHoja`, para calzar con el bono, y `conTodosLosPacks`, para que la
// diferencia se pueda mostrar en vez de esconderla.

/** Una lista de materiales como la devuelve `web_search_read` con `product_tmpl_id: { fields: { default_code: {} } }`. */
export interface ListaDeOdoo {
  id: number;
  /** Cuántos packs produce la lista. Casi siempre 1. */
  product_qty: number;
  product_tmpl_id: { id: number; default_code?: string | false | null } | false | null;
}

/** Un componente de una lista, como lo devuelve `web_search_read` con `{ bom_id: {}, product_id: {}, product_qty: {} }`. */
export interface ComponenteDeOdoo {
  bom_id: number | false | null;
  product_id: number | false | null;
  product_qty: number;
}

/** Un pack: «1 pack ← `n` unidades del producto `productoId`». */
export interface PackDeProducto {
  productoId: number;
  n: number;
  /** El código interno del PRODUCTO PACK, o `null` si no tiene. Decide si la hoja lo reconoce. */
  codigoPack: string | null;
}

/** Por producto unitario, los tamaños de sus packs de MAYOR a menor, sin repetidos. */
export type TamanosPorProducto = ReadonlyMap<number, readonly number[]>;

export interface TablaDePacks {
  /** Solo los packs que reconoce la hoja: los de código terminado en P o M. */
  comoLaHoja: TamanosPorProducto;
  /** Todos los packs de la lista de materiales, tengan el código que tengan. */
  todos: TamanosPorProducto;
}

/** Una línea movida (`stock.move.line`), con los many2one como id. */
export interface LineaMovida {
  picking_id: number;
  product_id: number;
  quantity: number;
}

export interface UnidadesDeMovimiento {
  comoLaHoja: number;
  conTodosLosPacks: number;
}

/** ¿La hoja reconoce este código de producto pack? Termina en P (pack) o M (master). */
export function esCodigoDePack(codigo: string | false | null | undefined): boolean {
  return typeof codigo === 'string' && /[PM]$/i.test(codigo.trim());
}

/**
 * Los packs que describen las listas de materiales.
 *
 * Solo las de UN componente son packs: las de varios son recetas —una caja de regalo armada con
 * diez productos— y no dicen cuántas unidades trae una caja. `n` se divide por lo que produce la
 * lista: «2 packs ← 24 latas» es un pack de 12. Lo que no pasa de 1 no es un pack: es un producto
 * fraccionado o un 1 a 1.
 */
export function packsDeListas(
  listas: readonly ListaDeOdoo[],
  componentes: readonly ComponenteDeOdoo[],
): PackDeProducto[] {
  const porLista = new Map<number, ComponenteDeOdoo[]>();
  for (const c of componentes) {
    if (typeof c.bom_id !== 'number') continue;
    const xs = porLista.get(c.bom_id);
    if (xs) xs.push(c); else porLista.set(c.bom_id, [c]);
  }

  const packs: PackDeProducto[] = [];
  for (const l of listas) {
    const cs = porLista.get(l.id);
    if (!cs || cs.length !== 1) continue;
    const [c] = cs;
    if (typeof c.product_id !== 'number' || !(l.product_qty > 0)) continue;
    const n = c.product_qty / l.product_qty;
    if (!(n > 1)) continue;
    const codigo = l.product_tmpl_id ? l.product_tmpl_id.default_code : null;
    packs.push({
      productoId: c.product_id,
      n,
      codigoPack: typeof codigo === 'string' && codigo.trim() ? codigo.trim() : null,
    });
  }
  return packs;
}

/** Arma las dos tablas —la de la hoja y la completa— con los tamaños de mayor a menor. */
export function tablaDePacks(packs: readonly PackDeProducto[]): TablaDePacks {
  const armar = (incluir: (p: PackDeProducto) => boolean): TamanosPorProducto => {
    const m = new Map<number, number[]>();
    for (const p of packs) {
      if (!incluir(p)) continue;
      const xs = m.get(p.productoId);
      if (!xs) m.set(p.productoId, [p.n]);
      else if (!xs.includes(p.n)) xs.push(p.n);
    }
    for (const xs of m.values()) xs.sort((a, b) => b - a);
    return m;
  };
  return { comoLaHoja: armar(p => esCodigoDePack(p.codigoPack)), todos: armar(() => true) };
}

/**
 * Las unidades de UNA línea: los packs enteros valen 1, del más grande al más chico, y lo que
 * sobra cuenta suelto. 72 latas con packs de 36 y 12 = 2; 50 = 1 + 1 + 2 sueltas = 4; 11 con pack
 * de 12 = 11, porque no completan una caja.
 */
export function unidadesDeLinea(cantidad: number, tamanos: readonly number[]): number {
  if (!(cantidad > 0)) return 0;
  let resto = cantidad;
  let unidades = 0;
  for (const n of [...tamanos].sort((a, b) => b - a)) {
    if (!(n > 0)) continue;
    // El 1e-9 evita que 36 / 12 dé 2,9999… con cantidades que vienen de sumas en coma flotante.
    const packs = Math.floor(resto / n + 1e-9);
    unidades += packs;
    resto = Math.max(0, resto - packs * n);
  }
  return Math.round((unidades + resto) * 1e6) / 1e6;
}

/**
 * Por movimiento, las unidades contadas como la hoja y con todos los packs.
 *
 * Se convierte LÍNEA por línea y no sumando por producto, como la hoja: dos líneas de 6 latas del
 * mismo producto, con pack de 12, son 12 unidades y no 1. Sumando por producto calzaban 22
 * movimientos menos (3.057 contra 3.079).
 */
export function unidadesComoLaHoja(
  lineas: readonly LineaMovida[],
  tabla: TablaDePacks,
): Map<number, UnidadesDeMovimiento> {
  const porMovimiento = new Map<number, UnidadesDeMovimiento>();
  for (const l of lineas) {
    const acc = porMovimiento.get(l.picking_id) ?? { comoLaHoja: 0, conTodosLosPacks: 0 };
    acc.comoLaHoja += unidadesDeLinea(l.quantity, tabla.comoLaHoja.get(l.product_id) ?? []);
    acc.conTodosLosPacks += unidadesDeLinea(l.quantity, tabla.todos.get(l.product_id) ?? []);
    porMovimiento.set(l.picking_id, acc);
  }
  return porMovimiento;
}
