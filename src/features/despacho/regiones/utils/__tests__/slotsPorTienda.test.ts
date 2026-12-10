import { describe, it, expect } from 'vitest';
import { agruparSlotsPorTienda, hayQueRecargarSlots } from '../slotsPorTienda';

const filas = [
  { id: 1, store_cod: '28TEM' },
  { id: 2, store_cod: '60PBL' },
  { id: 3, store_cod: '28TEM' },
  { id: 4, store_cod: '60PBL' },
  { id: 5, store_cod: '' },
];

describe('agruparSlotsPorTienda', () => {
  it('agrupa por la clave (nombre) que da el catálogo', () => {
    const { porClave, sinTienda } = agruparSlotsPorTienda(
      filas,
      cod => ({ '28TEM': 'Temuco', '60PBL': 'Los Pablos' } as Record<string, string>)[cod],
      f => f.id,
    );
    expect(porClave).toEqual({ Temuco: [1, 3], 'Los Pablos': [2, 4] });
    expect(sinTienda).toEqual([]);
  });

  it('anota, sin repetir, los códigos que el catálogo todavía no conoce (tienda de Config sin hidratar)', () => {
    const { porClave, sinTienda } = agruparSlotsPorTienda(
      filas,
      cod => (cod === '28TEM' ? 'Temuco' : undefined),
      f => f.id,
    );
    expect(porClave).toEqual({ Temuco: [1, 3] });
    expect(sinTienda).toEqual(['60PBL']);
  });

  it('sin filas no hay nada', () => {
    expect(agruparSlotsPorTienda([], () => 'x', () => 1)).toEqual({ porClave: {}, sinTienda: [] });
  });
});

describe('hayQueRecargarSlots', () => {
  it('recarga si el catálogo acaba de conocer una tienda que la carga se saltó', () => {
    expect(hayQueRecargarSlots(['60PBL', '02SCL'], ['61RIO', '60PBL'])).toBe(true);
  });

  it('compara sin importar mayúsculas ni espacios', () => {
    expect(hayQueRecargarSlots(['63cal'], [' 63CAL '])).toBe(true);
  });

  it('no recarga si las agregadas no tenían slots saltados', () => {
    expect(hayQueRecargarSlots(['02SCL'], ['60PBL'])).toBe(false);
  });

  it('no recarga si la carga no saltó nada (el catálogo llegó primero)', () => {
    expect(hayQueRecargarSlots([], ['60PBL'])).toBe(false);
  });

  it('no recarga si el catálogo no agregó nada', () => {
    expect(hayQueRecargarSlots(['60PBL'], [])).toBe(false);
  });
});
