import { describe, it, expect } from 'vitest';
import {
  esSkoop, estadoDelPack, motivoDelCodigo, ordenarPacks, packsParaRevisar, textoParaCopiar, usoDePacksSinReconocer,
  type UsoDelPack,
} from '../packsSinReconocer';
import { tablaDePacks, type PackDeProducto } from '../unidadesComoLaHoja';

// Casos reales de Odoo del 30/12/2026.
const PACKS: PackDeProducto[] = [
  { productoId: 1, n: 80, codigoPack: 'FCARCHP051', plantilla: 101 },   // Chupa Chups: termina en número
  { productoId: 2, n: 18, codigoPack: null, plantilla: 102 },           // Nutrageous: sin código
  { productoId: 3, n: 12, codigoPack: 'FBEBMTN01112', plantilla: 103 }, // Mtn Dew: el suelto ya tiene su 12 con P
  { productoId: 3, n: 12, codigoPack: 'FBEBMTN011P', plantilla: 104 },
  { productoId: 4, n: 6, codigoPack: 'FCHOMMSKP06', plantilla: 105 },   // Skoop: porción, no caja
  { productoId: 5, n: 20, codigoPack: 'x', plantilla: 106 },            // Belvita: el código es «x»
];
const INFO = new Map([
  [1, { codigo: 'FCARCHP013', nombre: 'Chupete' }], [2, { codigo: 'FCHOREE211', nombre: 'Nutrageous' }],
  [3, { codigo: 'FBEBMTN011', nombre: 'Mtn Dew' }], [4, { codigo: 'FCHOM&MSKP021', nombre: 'Porción' }],
  [5, { codigo: 'FGLLBLI02B', nombre: 'Belvita' }],
]);
const PLANTILLAS = new Map([
  [101, { codigo: 'FCARCHP051', nombre: 'Chupetes Mini Surtidos Chupa Chups 80 x 6 g' }],
  [102, { codigo: null, nombre: "Barra Chocolate Nutrageous Reese's 18 x 47 g" }],
  [103, { codigo: 'FBEBMTN01112', nombre: 'Bebidas Lata Mtn Dew 12 un x 355 ml' }],
  [106, { codigo: 'x', nombre: 'Belvita Galleta Canela 20 uni' }],
]);
const COMO_LA_HOJA = new Map([[3, [12]]]);
const ULTIMA = new Map([[1, '2026-12-24'], [5, '2025-04-18']]);

describe('motivoDelCodigo y Skoop', () => {
  it('dice corto qué tiene mal el código', () => {
    expect(motivoDelCodigo('FCARCHP051')).toBe('termina en número');
    expect(motivoDelCodigo(null)).toBe('sin código');
    expect(motivoDelCodigo('x')).toBe('el código es «x»');
    expect(motivoDelCodigo('fsdegr')).toBe('el código es «fsdegr»');
    expect(motivoDelCodigo('FCHOREE21B')).toBe('termina en «B»');
  });

  it('las porciones de Skoop llevan SKP en el suelto', () => {
    expect(esSkoop('FCHOM&MSKP021')).toBe(true);
    expect(esSkoop('FCARCHP013')).toBe(false);
  });
});

describe('packsParaRevisar', () => {
  const lista = packsParaRevisar(PACKS, INFO, PLANTILLAS, COMO_LA_HOJA, ULTIMA);

  it('solo los que la hoja no reconoce, sin Skoop', () => {
    expect(lista.map(p => p.productoId)).toEqual([1, 2, 3, 5]);
  });

  it('con el nombre del producto pack, el suelto y el motivo', () => {
    expect(lista[0]).toEqual({ productoId: 1, n: 80, codigoPack: 'FCARCHP051',
      nombrePack: 'Chupetes Mini Surtidos Chupa Chups 80 x 6 g', codigoSuelto: 'FCARCHP013',
      motivo: 'termina en número', sinEfecto: false, ultimaVez: '2026-12-24' });
  });

  it('«Sin efecto» si el suelto ya tiene un pack del mismo tamaño que la hoja reconoce', () => {
    expect(lista.find(p => p.productoId === 3)?.sinEfecto).toBe(true);
  });
});

describe('estado, orden y el texto de «Copiar lista»', () => {
  const lista = packsParaRevisar(PACKS, INFO, PLANTILLAS, COMO_LA_HOJA, ULTIMA);
  const USO = new Map<number, UsoDelPack>([
    [1, { movs: 180, unidades: 68958, deMas: 68019 }], [2, { movs: 108, unidades: 3511, deMas: 3315 }],
    [3, { movs: 158, unidades: 7900, deMas: 0 }],
  ]);

  it('cuenta de a uno, sin efecto o sin movimiento', () => {
    expect(lista.map(p => estadoDelPack(p, USO.get(p.productoId)))).toEqual(['uno', 'uno', 'ok', 'quieto']);
  });

  it('primero los que más contaron de más, después los sin efecto, al final los quietos', () => {
    expect(ordenarPacks(lista, USO).map(p => p.productoId)).toEqual([1, 2, 3, 5]);
  });

  it('el texto trae código, nombre, pack de cuánto y de qué suelto, el motivo y lo de más', () => {
    const t = textoParaCopiar(lista, USO, 'diciembre 2026', '2026-12-30').split('\n');
    expect(t[1]).toContain('Revisado el 30/12/2026, movimientos de diciembre 2026');
    expect(t[3]).toBe('1. FCARCHP051 — Chupetes Mini Surtidos Chupa Chups 80 x 6 g — pack de 80 de FCARCHP013 — '
      + 'termina en número — 180 movimientos en el período, 68.019 u de más');
    expect(t[4]).toContain("2. SIN CÓDIGO — Barra Chocolate Nutrageous Reese's 18 x 47 g");
    expect(t[5]).toContain('sin movimiento en el período; el último, el 18/04/2025');
    expect(t.at(-1)).toContain('· FBEBMTN01112 — Bebidas Lata Mtn Dew 12 un x 355 ml — el suelto ya tiene un pack de 12');
  });
});

describe('usoDePacksSinReconocer', () => {
  it('por suelto: movimientos distintos, unidades y las que la hoja contó de más', () => {
    const tabla = tablaDePacks(PACKS);
    const uso = usoDePacksSinReconocer(PACKS, [
      { picking_id: 10, product_id: 1, quantity: 160 },   // 2 tarros de 80: la hoja cuenta 160, con el pack 2
      { picking_id: 10, product_id: 1, quantity: 40 },    // medio tarro: 40 en los dos casos
      { picking_id: 11, product_id: 1, quantity: 80 },
      { picking_id: 12, product_id: 3, quantity: 24 },    // Mtn Dew: ya tiene su 12 con P, sin efecto
      { picking_id: 13, product_id: 99, quantity: 5 },    // un producto sin pack: no entra
    ], tabla);
    expect(uso).toEqual({ '1': { movs: 2, unidades: 280, deMas: 280 - 43 }, '3': { movs: 1, unidades: 24, deMas: 0 } });
  });
});
