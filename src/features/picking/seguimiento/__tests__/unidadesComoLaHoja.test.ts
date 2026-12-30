import { describe, it, expect } from 'vitest';
import {
  esCodigoDePack, packsDeListas, tablaDePacks, tipoDePack, unidadesComoLaHoja, unidadesDeLinea,
  type ComponenteDeOdoo, type ListaDeOdoo, type PackDeProducto,
} from '../unidadesComoLaHoja';

const lista = (id: number, codigo: string | false, product_qty = 1): ListaDeOdoo =>
  ({ id, product_qty, product_tmpl_id: { id: id + 1000, default_code: codigo } });
const comp = (bom_id: number, product_id: number, product_qty: number): ComponenteDeOdoo =>
  ({ bom_id, product_id, product_qty });

describe('esCodigoDePack', () => {
  it('termina en P o M: son los packs que la hoja reconoce', () => {
    expect(esCodigoDePack('FBEBMTN01P')).toBe(true);   // Pack 36 Mountain Dew
    expect(esCodigoDePack('FCAFSTB07M')).toBe(true);   // Frappuccino 6 x 280 ml
  });

  it('termina en número o no hay código: la hoja lo cuenta de a uno', () => {
    expect(esCodigoDePack('FCARCHP051')).toBe(false);  // Chupa Chups Minis 80 x 6 g
    expect(esCodigoDePack('')).toBe(false);
    expect(esCodigoDePack(null)).toBe(false);
    expect(esCodigoDePack(false)).toBe(false);
    expect(esCodigoDePack(undefined)).toBe(false);
  });

  it('los espacios alrededor no cambian nada', () => {
    expect(esCodigoDePack(' FBEBMTN01P ')).toBe(true);
  });
});

describe('tipoDePack', () => {
  it('la letra final dice qué es: P = pack, M = master', () => {
    expect(tipoDePack('FCDMTAJ01P')).toBe('pack');    // Tajín, pack de 2
    expect(tipoDePack('FCDMTAJ04M')).toBe('master');  // Tajín, master de 12
  });

  it('sin código o terminado en número no es ninguno de los dos', () => {
    expect(tipoDePack('FCARCHP051')).toBeNull();
    expect(tipoDePack(null)).toBeNull();
    expect(tipoDePack(false)).toBeNull();
  });

  it('no lo cambian las minúsculas ni los espacios', () => {
    expect(tipoDePack(' fcdmtaj04m ')).toBe('master');
  });
});

describe('packsDeListas', () => {
  it('una lista de UN componente es un pack: 1 pack ← N unidades', () => {
    const packs = packsDeListas([lista(1, 'FBEBMTN06P')], [comp(1, 500, 12)]);
    expect(packs).toEqual([{ productoId: 500, n: 12, codigoPack: 'FBEBMTN06P', plantilla: 1001 }]);
  });

  it('guarda la plantilla del pack y la del componente, para seguir los packs hechos de packs', () => {
    // FCARJEL20P (lista 2, plantilla 1002) ← 2 × FCARJEL19P (producto y plantilla 17185, que es la
    // lista 1 → plantilla 1001 en estos datos de prueba).
    const packs = packsDeListas(
      [lista(1, 'FCARJEL19P'), lista(2, 'FCARJEL20P')],
      [{ ...comp(1, 17187, 24), product_tmpl_id: 17186 }, { ...comp(2, 17185, 2), product_tmpl_id: 1001 }],
    );
    expect(packs[1]).toEqual({ productoId: 17185, n: 2, codigoPack: 'FCARJEL20P', plantilla: 1002, plantillaDelComponente: 1001 });
    expect(tablaDePacks(packs).comoLaHoja.get(17187)).toEqual([48, 24]);
  });

  it('una lista de varios componentes es una receta, no un pack', () => {
    // «The Merry Candy Box» = 6,85 cajas + 1 bolsa Kirkland: no dice cuántas unidades trae una caja.
    expect(packsDeListas([lista(1, 'FCARKCB011')], [comp(1, 500, 6.85), comp(1, 501, 1)])).toEqual([]);
  });

  it('N se divide por lo que produce la lista: 2 packs ← 24 latas es un pack de 12', () => {
    expect(packsDeListas([lista(1, 'X01P', 2)], [comp(1, 500, 24)])[0].n).toBe(12);
  });

  it('un 1 a 1 o un fraccionado no es un pack', () => {
    // 1 Tiramisú ← 1 sticker; 1 sal 250 g ← 250 g de la de 1 kg (en otra unidad, da < 1).
    expect(packsDeListas([lista(1, 'A'), lista(2, 'B')], [comp(1, 500, 1), comp(2, 501, 0.25)])).toEqual([]);
  });

  it('el pack sin código queda con `codigoPack` null', () => {
    // Reese's Nutrageous 18 x 47 g: el producto pack no tiene código interno.
    const packs = packsDeListas(
      [lista(1, false), { id: 2, product_qty: 1, product_tmpl_id: false }],
      [comp(1, 500, 18), comp(2, 501, 12)],
    );
    expect(packs.map(p => p.codigoPack)).toEqual([null, null]);
  });

  it('un componente sin producto o una lista sin cantidad se ignoran', () => {
    const packs = packsDeListas(
      [lista(1, 'A01P'), lista(2, 'B01P', 0)],
      [{ bom_id: 1, product_id: false, product_qty: 12 }, comp(2, 501, 12)],
    );
    expect(packs).toEqual([]);
  });
});

describe('tablaDePacks', () => {
  const packs: PackDeProducto[] = [
    { productoId: 1, n: 12, codigoPack: 'FBEBMTN06P' },
    { productoId: 1, n: 36, codigoPack: 'FBEBMTN01P' },
    { productoId: 2, n: 80, codigoPack: 'FCARCHP051' },
    { productoId: 3, n: 10, codigoPack: 'FGLLMMO01P' },
    { productoId: 3, n: 10, codigoPack: 'FGLLMMO02P' },
  ];

  it('la hoja solo ve los de código P o M; la tabla completa ve todos', () => {
    const t = tablaDePacks(packs);
    expect(t.comoLaHoja.has(2)).toBe(false);
    expect(t.todos.get(2)).toEqual([80]);
  });

  it('los tamaños quedan de mayor a menor y sin repetidos', () => {
    const t = tablaDePacks(packs);
    expect(t.comoLaHoja.get(1)).toEqual([36, 12]);
    expect(t.comoLaHoja.get(3)).toEqual([10]);
  });

  it('si el producto tiene packs, los masters no se usan, aunque el master sea más grande', () => {
    // Tajín: pack de 2 (FCDMTAJ01P) y master de 12 (FCDMTAJ04M). En el código del analista,
    // `opciones()` usa los packs si hay y si no los masters.
    const t = tablaDePacks([
      { productoId: 7, n: 12, codigoPack: 'FCDMTAJ04M' },
      { productoId: 7, n: 2, codigoPack: 'FCDMTAJ01P' },
    ]);
    expect(t.comoLaHoja.get(7)).toEqual([2]);
  });

  it('en la tabla completa, el pack sin código cuenta como pack y deja fuera a los masters', () => {
    const t = tablaDePacks([
      { productoId: 8, n: 24, codigoPack: 'X01M' },
      { productoId: 8, n: 18, codigoPack: null },
    ]);
    expect(t.comoLaHoja.get(8)).toEqual([24]);
    expect(t.todos.get(8)).toEqual([18]);
  });
});

describe('tablaDePacks: un pack hecho de packs se baja hasta la unidad', () => {
  // Jelly Belly: FCARJEL19P (plantilla 17185) ← 24 unidades del producto 17187; FCARJEL20P ← 2 ×
  // FCARJEL19P. En el código del analista, `a_unitario()` multiplica: 2 × 24 = 48.
  const jellyBelly: PackDeProducto[] = [
    { productoId: 17187, n: 24, codigoPack: 'FCARJEL19P', plantilla: 17185, plantillaDelComponente: 17186 },
    { productoId: 17185, n: 2, codigoPack: 'FCARJEL20P', plantilla: 6773, plantillaDelComponente: 17185 },
  ];

  it('el pack de 2 × 24 queda como pack de 48 de la unidad, no como pack de 2 del pack', () => {
    const t = tablaDePacks(jellyBelly);
    expect(t.comoLaHoja.get(17187)).toEqual([48, 24]);
    expect(t.comoLaHoja.has(17185)).toBe(false);
  });

  it('sin las plantillas no hay cadena: queda como antes', () => {
    const t = tablaDePacks(jellyBelly.map(({ productoId, n, codigoPack }) => ({ productoId, n, codigoPack })));
    expect(t.comoLaHoja.get(17187)).toEqual([24]);
    expect(t.comoLaHoja.get(17185)).toEqual([2]);
  });

  it('para la hoja, la cadena no pasa por un pack sin código; para la tabla completa, sí', () => {
    const t = tablaDePacks([
      { productoId: 1, n: 12, codigoPack: null, plantilla: 50, plantillaDelComponente: 10 },
      { productoId: 2, n: 4, codigoPack: 'X04M', plantilla: 60, plantillaDelComponente: 50 },
    ]);
    expect(t.comoLaHoja.get(2)).toEqual([4]);
    expect(t.comoLaHoja.has(1)).toBe(false);
    expect(t.todos.get(1)).toEqual([12]);
  });

  it('un master hecho de packs no se usa si la unidad tiene pack', () => {
    const t = tablaDePacks([
      { productoId: 1, n: 6, codigoPack: 'A06P', plantilla: 50, plantillaDelComponente: 10 },
      { productoId: 50, n: 4, codigoPack: 'A24M', plantilla: 60, plantillaDelComponente: 50 },
    ]);
    expect(t.comoLaHoja.get(1)).toEqual([6]);
  });

  it('una plantilla con dos listas es ambigua: la cadena se detiene ahí', () => {
    const t = tablaDePacks([
      { productoId: 1, n: 12, codigoPack: 'B12P', plantilla: 50, plantillaDelComponente: 10 },
      { productoId: 1, n: 10, codigoPack: 'B12P', plantilla: 50, plantillaDelComponente: 10 },
      { productoId: 50, n: 2, codigoPack: 'B24P', plantilla: 60, plantillaDelComponente: 50 },
    ]);
    expect(t.comoLaHoja.get(1)).toEqual([12, 10]);
    expect(t.comoLaHoja.get(50)).toEqual([2]);
  });

  it('una lista que se contiene a sí misma no cuelga la tabla', () => {
    const t = tablaDePacks([
      { productoId: 50, n: 2, codigoPack: 'C02P', plantilla: 60, plantillaDelComponente: 50 },
      { productoId: 60, n: 3, codigoPack: 'C03P', plantilla: 50, plantillaDelComponente: 60 },
    ]);
    expect(t.comoLaHoja.size).toBeGreaterThan(0);
  });
});

describe('unidadesDeLinea', () => {
  it('un pack cerrado vale 1', () => {
    expect(unidadesDeLinea(24, [24])).toBe(1);
  });

  it('packs primero y lo que sobra suelto: 26 latas con pack de 12 = 4', () => {
    expect(unidadesDeLinea(26, [12])).toBe(4);
  });

  it('del más grande al más chico: 50 latas con packs de 36 y 12 = 4', () => {
    expect(unidadesDeLinea(50, [36, 12])).toBe(4);
    expect(unidadesDeLinea(72, [36, 12])).toBe(2);
  });

  it('el más grande primero aunque otra combinación diera menos, como la hoja', () => {
    // Bubbaloo, packs de 70 y 47, 94 chicles: la hoja dice 1 pack de 70 + 24 sueltos = 25, no
    // 2 packs de 47. Sale del movimiento real de abajo, que calza exacto.
    expect(unidadesDeLinea(94, [70, 47])).toBe(25);
  });

  it('si no completa un pack, cuenta todo suelto: 11 latas con pack de 12 = 11', () => {
    expect(unidadesDeLinea(11, [12])).toBe(11);
  });

  it('sin packs, la cantidad tal cual, también fraccionada', () => {
    expect(unidadesDeLinea(6, [])).toBe(6);
    expect(unidadesDeLinea(2.5, [])).toBe(2.5);
  });

  it('usa los tamaños en el orden en que vienen: no los reordena', () => {
    // 12 con [2, 12] = 6 packs de 2; con [12, 2] = 1. El orden lo pone `tablaDePacks`.
    expect(unidadesDeLinea(12, [2, 12])).toBe(6);
    expect(unidadesDeLinea(12, [12, 2])).toBe(1);
  });

  it('cero, negativo o NaN no suman', () => {
    expect(unidadesDeLinea(0, [12])).toBe(0);
    expect(unidadesDeLinea(-3, [12])).toBe(0);
    expect(unidadesDeLinea(Number.NaN, [12])).toBe(0);
  });
});

describe('como la hoja: packs antes que masters (casos reales de noviembre)', () => {
  // Líneas de movimientos que calzan exacto con «Tiempo Picking». Con el orden por tamaño del #855
  // daban 1 en las tres.
  const linea = (q: number, packs: PackDeProducto[]) =>
    unidadesComoLaHoja([{ picking_id: 1, product_id: packs[0].productoId, quantity: q }], tablaDePacks(packs)).get(1)?.comoLaHoja;

  it('12 Tajín con pack de 2 y master de 12 son 6 packs, no 1 master', () => {
    expect(linea(12, [
      { productoId: 1, n: 2, codigoPack: 'FCDMTAJ01P' },
      { productoId: 1, n: 12, codigoPack: 'FCDMTAJ04M' },
    ])).toBe(6);
  });

  it('20 Shin Ramyun con pack de 18 y master de 20: 1 pack + 2 sueltas = 3', () => {
    expect(linea(20, [
      { productoId: 2, n: 18, codigoPack: 'FPRENON07P' },
      { productoId: 2, n: 20, codigoPack: 'FPRENON16M' },
    ])).toBe(3);
  });

  it('35 Kraft con pack de 18 y master de 35: 1 pack + 17 sueltas = 18', () => {
    expect(linea(35, [
      { productoId: 3, n: 18, codigoPack: 'FPREKRA04P' },
      { productoId: 3, n: 35, codigoPack: 'FPREKRA04M' },
    ])).toBe(18);
  });

  it('un producto que solo tiene master se convierte con el master', () => {
    // Frappuccino Mocha Starbucks: solo master de 6 (FCAFSTB07M).
    expect(linea(12, [{ productoId: 4, n: 6, codigoPack: 'FCAFSTB07M' }])).toBe(2);
  });

  it('12 Nongshim Hot & Spicy con pack de 18 y master de 12 son 12 sueltas, no 1 master', () => {
    // 99REC/DT/146044 y otros dos de noviembre: la hoja contó 12. El #856 contaba 1.
    expect(linea(12, [
      { productoId: 17898, n: 18, codigoPack: 'FPRENON04P' },
      { productoId: 17898, n: 12, codigoPack: 'FPRENON15M' },
    ])).toBe(12);
  });

  it('48 Jelly Belly son 1 pack de 48 y 72 son 2 (48 + 24), como la hoja', () => {
    // 99REC/DT/153788, noviembre: 48 unidades. 28 movimientos de noviembre tenían este producto en
    // cantidades de 48 o más; sin la cadena se contaban de 24 en 24.
    const packs: PackDeProducto[] = [
      { productoId: 17187, n: 24, codigoPack: 'FCARJEL19P', plantilla: 17185, plantillaDelComponente: 17186 },
      { productoId: 17185, n: 2, codigoPack: 'FCARJEL20P', plantilla: 6773, plantillaDelComponente: 17185 },
    ];
    expect(linea(48, packs)).toBe(1);
    expect(linea(72, packs)).toBe(2);
    expect(linea(24, packs)).toBe(1);
  });
});

describe('unidadesComoLaHoja', () => {
  // 99REC/DT/150617, noviembre de 2026: 21 líneas, la hoja «Tiempo Picking» dice 225.
  // [producto, cantidad, packs (tamaño y código del producto pack)]
  const MOV = 150617;
  const real: Array<[number, number, Array<[number, string]>]> = [
    [62179, 8, [[8, 'FADEHEI36M']]],                     // Salsa American Burger Heinz
    [25552, 24, [[24, 'FCARGOB01P']]],                   // Jawbreaker Gobstopper
    [21451, 14, [[14, 'FCARSTE11P']]],                   // Crazy Sours Skittles
    [15357, 2, []],                                      // Goldfish Cheddar
    [57976, 8, [[8, 'FJUGMZA01M']]],                     // Jugo Lychee Maaza
    [17785, 60, [[30, 'FBRRNUY01P']]],                   // Nature Valley Protein
    [12634, 147, [[49, 'FBRRNUY04P'], [6, 'FBRRNUY09P']]], // Oats 'n Honey
    [86276, 6, []],                                      // Monster Bad Apple
    [61687, 1, [[50, 'FCARPIG07M']]],                    // Paleta Picosito
    [13353, 6, []],                                      // Café Kirkland
    [26558, 18, [[9, 'FCARCHP02P']]],                    // Xtreme Bites Chupa Chups
    [67040, 56, [[28, 'FCARHAI43M']]],                   // Goldbears Haribo
    [13648, 5, []],                                      // Cinnamon Toast Crunch
    [14096, 160, [[80, 'FCARCHP051']]],                  // Chupa Chups Minis — el pack que la hoja no reconoce
    [19016, 3, [[2, 'FADELEA02P']]],                     // Lea & Perrins
    [18830, 24, [[24, 'FCARRLS02P']]],                   // Rip Rolls
    [71099, 10, [[10, 'FCARCHP17P']]],                   // Gomitas Gusano Chupa Chups
    [62196, 10, [[10, 'FSNAVLL01M']]],                   // Papas El Valle
    [13823, 94, [[70, 'FCHIBOO01P'], [47, 'FCHIBOO05P']]], // Bubbaloo
    [17899, 6, [[6, 'FPRENON02P']]],                     // Nongshim Udon
    [38789, 12, [[12, 'FCHOREE33M']]],                   // Reese's Pieces Theater
  ];
  const tablaReal = tablaDePacks(real.flatMap(([productoId, , ps]) =>
    ps.map(([n, codigoPack]) => ({ productoId, n, codigoPack }))));
  const lineasReales = real.map(([product_id, quantity]) => ({ picking_id: MOV, product_id, quantity }));

  it('un movimiento real calza con la hoja: 225', () => {
    expect(unidadesComoLaHoja(lineasReales, tablaReal).get(MOV)?.comoLaHoja).toBe(225);
  });

  it('con todos los packs el mismo movimiento da 67: la diferencia son los 160 Chupa Chups', () => {
    // 160 chupetes = 2 tarros de 80. La hoja cuenta 160 porque el código del pack termina en 1.
    expect(unidadesComoLaHoja(lineasReales, tablaReal).get(MOV)?.conTodosLosPacks).toBe(67);
  });

  it('se convierte línea por línea, no por producto: dos líneas de 6 con pack de 12 son 12', () => {
    const t = tablaDePacks([{ productoId: 1, n: 12, codigoPack: 'X01P' }]);
    const r = unidadesComoLaHoja([
      { picking_id: 9, product_id: 1, quantity: 6 },
      { picking_id: 9, product_id: 1, quantity: 6 },
    ], t);
    expect(r.get(9)?.comoLaHoja).toBe(12);
  });

  it('separa por movimiento', () => {
    const t = tablaDePacks([{ productoId: 1, n: 12, codigoPack: 'X01P' }]);
    const r = unidadesComoLaHoja([
      { picking_id: 1, product_id: 1, quantity: 24 },
      { picking_id: 2, product_id: 1, quantity: 5 },
    ], t);
    expect(r.get(1)?.comoLaHoja).toBe(2);
    expect(r.get(2)?.comoLaHoja).toBe(5);
  });
});
