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
//  2. La hoja solo reconoce el pack si el código interno del PRODUCTO PACK termina en P (pack) o
//     M (master).
//  3. Por LÍNEA de Odoo: los PACKS, del más grande al más chico, y lo que sobra, suelto. Los
//     MASTERS se usan SOLO si el producto no tiene ningún pack. 26 latas con pack de 12 = 2 packs
//     + 2 sueltas = 4.
//  4. Un pack hecho de packs se baja hasta la unidad multiplicando: «FCARJEL20P ← 2 × FCARJEL19P
//     ← 24 unidades» es un pack de 48 unidades. La cadena solo pasa por packs que la hoja reconoce.
//
// Los puntos 3 y 4 están en el código del analista (`Picking_abastecimiento.ipynb`, leído el
// 29/12/2026): `opciones()` usa los packs si hay y si no los masters, y `a_unitario()` baja master →
// pack → unidad. Así, 12 Tajín con pack de 2 y master de 12 son 6 packs; 12 Nongshim Hot & Spicy
// con pack de 18 y master de 12 son 12 sueltas, no 1 master; y 48 Jelly Belly son 1 pack de 48.
//
// Medido contra la hoja, todos los días con unidades convertidas (21/09 → 02/12/2026, 7.652 mov.):
//
//     noviembre (3.175) y 01-02/12 (184) ............... 100% exactos, 0 unidades de diferencia
//     septiembre y octubre (4.293) ...................... 95-96%, lo mismo que el código del analista
//     antes (#856): masters después de los packs, sin cadena . 99,0% en noviembre, +8 unidades
//     del más grande al más chico, sin mirar el tipo (#855) .. 91,7%
//
// Lo de septiembre y octubre no es la regla: el pack de 18 de Reese's Nutrageous perdió su código
// en Odoo el 13/11/2026, y la hoja de esos meses se calculó antes, cuando todavía lo reconocía (167
// de los 175 movimientos que no calzan). El código del analista, corrido hoy, falla en los mismos.
//
// A propósito NO se copian tres cosas del código del analista:
//   · El código del pack se rellena hacia abajo en el export de listas (`ffill`): una lista cuyo pack
//     no tiene código hereda el del pack anterior y deja fuera a los DOS. Cuál pierde depende del
//     orden del export. Acá cada lista se lee por su id y eso no pasa.
//   · `int()` trunca las cantidades con decimales de los productos con pack: 1 línea en 7.652
//     (1,84 → 1).
//   · Descarta un código de pack que tiene dos listas: 3 códigos, sin efecto en ningún día medido.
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
  /** La plantilla del componente (campo relacionado y almacenado de `mrp.bom.line`). */
  product_tmpl_id?: number | false | null;
}

/** Un pack: «1 pack ← `n` unidades del producto `productoId`». */
export interface PackDeProducto {
  productoId: number;
  n: number;
  /** El código interno del PRODUCTO PACK, o `null` si no tiene. Decide si la hoja lo reconoce. */
  codigoPack: string | null;
  /** La plantilla del producto pack y la del componente: con las dos se sigue un pack hecho de
   *  packs hasta la unidad (punto 4 de la cabecera). Sin ellas no hay cadena. */
  plantilla?: number;
  plantillaDelComponente?: number;
}

/** Por producto unitario, los tamaños en el ORDEN en que la hoja los aplica: los packs de mayor a
 *  menor y después los masters de mayor a menor, sin repetidos. */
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

/** Qué es el producto pack para la hoja, por la letra final de su código: P = pack, M = master. */
export function tipoDePack(codigo: string | false | null | undefined): 'pack' | 'master' | null {
  if (typeof codigo !== 'string') return null;
  const c = codigo.trim().toUpperCase();
  return c.endsWith('P') ? 'pack' : c.endsWith('M') ? 'master' : null;
}

/** ¿La hoja reconoce este código de producto pack? Termina en P (pack) o M (master). */
export function esCodigoDePack(codigo: string | false | null | undefined): boolean {
  return tipoDePack(codigo) !== null;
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
      ...(l.product_tmpl_id ? { plantilla: l.product_tmpl_id.id } : {}),
      ...(typeof c.product_tmpl_id === 'number' ? { plantillaDelComponente: c.product_tmpl_id } : {}),
    });
  }
  return packs;
}

/**
 * Arma las dos tablas —la de la hoja y la completa— con los tamaños que la hoja aplica a cada
 * producto: sus packs de mayor a menor, o, SOLO si no tiene ningún pack, sus masters de mayor a
 * menor (punto 3 de la cabecera). Un pack hecho de packs se baja antes hasta la unidad (punto 4).
 *
 * En la tabla completa, los packs que la hoja no reconoce van con los packs: es lo que contaría la
 * hoja si tuvieran bien el código.
 */
export function tablaDePacks(packs: readonly PackDeProducto[]): TablaDePacks {
  // Las listas de cada producto pack, para seguir la cadena. Una plantilla con dos listas es ambigua
  // y la cadena no pasa por ella.
  const porPlantilla = new Map<number, PackDeProducto[]>();
  for (const p of packs) {
    if (typeof p.plantilla !== 'number') continue;
    const xs = porPlantilla.get(p.plantilla);
    if (xs) xs.push(p); else porPlantilla.set(p.plantilla, [p]);
  }
  /** Baja el pack hasta la unidad pasando solo por packs que `sigue` acepta. */
  const hastaLaUnidad = (p: PackDeProducto, sigue: (q: PackDeProducto) => boolean) => {
    let productoId = p.productoId, n = p.n, plantilla = p.plantillaDelComponente;
    const vistas = new Set<number>(typeof p.plantilla === 'number' ? [p.plantilla] : []);
    while (typeof plantilla === 'number' && !vistas.has(plantilla)) {
      const qs = porPlantilla.get(plantilla);
      if (!qs || qs.length !== 1 || !sigue(qs[0])) break;
      vistas.add(plantilla);
      productoId = qs[0].productoId;
      n *= qs[0].n;
      plantilla = qs[0].plantillaDelComponente;
    }
    return { productoId, n };
  };
  const armar = (grupo: (p: PackDeProducto) => 0 | 1 | null): TamanosPorProducto => {
    const porProducto = new Map<number, [number[], number[]]>();
    for (const p of packs) {
      const g = grupo(p);
      if (g === null) continue;
      const { productoId, n } = hastaLaUnidad(p, q => grupo(q) !== null);
      const grupos = porProducto.get(productoId) ?? [[], []];
      if (!grupos[g].includes(n)) grupos[g].push(n);
      porProducto.set(productoId, grupos);
    }
    const m = new Map<number, number[]>();
    for (const [id, [deTipoPack, masters]] of porProducto) {
      m.set(id, deTipoPack.length > 0 ? deTipoPack.sort((a, b) => b - a) : masters.sort((a, b) => b - a));
    }
    return m;
  };
  const tipo = (p: PackDeProducto) => tipoDePack(p.codigoPack);
  return {
    comoLaHoja: armar(p => (tipo(p) === 'pack' ? 0 : tipo(p) === 'master' ? 1 : null)),
    todos: armar(p => (tipo(p) === 'master' ? 1 : 0)),
  };
}

/**
 * Las unidades de UNA línea, con los tamaños EN EL ORDEN EN QUE VIENEN: cada uno se usa todas las
 * veces que cabe, lo que sobra pasa al siguiente, y lo que queda al final cuenta suelto. 72 latas
 * con packs de 36 y 12 = 2; 50 = 1 + 1 + 2 sueltas = 4; 11 con pack de 12 = 11, porque no completan
 * una caja.
 *
 * El orden lo arma `tablaDePacks` y acá NO se reordena. Ordenar por tamaño sin mirar si es pack o
 * master fue el error del #855.
 */
export function unidadesDeLinea(cantidad: number, tamanos: readonly number[]): number {
  if (!(cantidad > 0)) return 0;
  let resto = cantidad;
  let unidades = 0;
  for (const n of tamanos) {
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
 * mismo producto, con pack de 12, son 12 unidades y no 1. Sumando por producto calzan 28
 * movimientos menos (3.299 contra 3.327).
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
