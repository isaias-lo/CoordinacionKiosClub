import { describe, it, expect } from 'vitest';
import { filasQueCambiaron, mismosPallets, sumarNovedades, unPocoAntes } from '../filasQueCambiaron';

describe('filasQueCambiaron', () => {
  const f = (cod: string, n: number) => ({ cod, n, updated_at: String(Math.random()) });
  it('deja pasar solo lo nuevo y lo distinto', () => {
    const r = filasQueCambiaron([f('A', 1), f('B', 2), f('C', 3)], [f('A', 1), f('B', 9)], 'cod', ['n']);
    expect(r.map(x => x.cod)).toEqual(['B', 'C']);
  });
  it('sin cambios, nada que escribir (updated_at no cuenta)', () => {
    expect(filasQueCambiaron([f('A', 1)], [f('A', 1)], 'cod', ['n'])).toEqual([]);
  });
});

describe('sumarNovedades', () => {
  const clave = (x: { id: number }) => x.id, orden = (x: { t: string }) => x.t;
  const prev = [{ id: 1, t: 'a', n: 1 }, { id: 2, t: 'b', n: 1 }];
  it('agrega y ordena', () => {
    expect(sumarNovedades(prev, [{ id: 3, t: 'c', n: 1 }], clave, orden).map(clave)).toEqual([1, 2, 3]);
  });
  it('una reimpresión reemplaza la fila y la mueve al final', () => {
    expect(sumarNovedades(prev, [{ id: 1, t: 'z', n: 2 }], clave, orden)).toEqual([prev[1], { id: 1, t: 'z', n: 2 }]);
  });
  it('si solo vino lo repetido, devuelve la misma lista', () => {
    expect(sumarNovedades(prev, [{ ...prev[1] }], clave, orden)).toBe(prev);
  });
});

describe('mismosPallets', () => {
  const local = new Map<number, number | null>([[1, 10.5], [2, null]]);
  it('iguales', () => { expect(mismosPallets(local, [{ id: 2, peso_kg: null }, { id: 1, peso_kg: 10.5 }])).toBe(true); });
  it('uno de más, uno de menos u otro peso', () => {
    expect(mismosPallets(local, [{ id: 1, peso_kg: 10.5 }])).toBe(false);
    expect(mismosPallets(local, [{ id: 1, peso_kg: 10.5 }, { id: 3, peso_kg: null }])).toBe(false);
    expect(mismosPallets(local, [{ id: 1, peso_kg: 10.5 }, { id: 2, peso_kg: 7 }])).toBe(false);
  });
});

it('unPocoAntes retrocede el margen', () => {
  expect(unPocoAntes('2026-12-21T12:01:00.123456+00:00')).toBe('2026-12-21T12:00:00.123Z');
});
