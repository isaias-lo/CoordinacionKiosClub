import { describe, it, expect } from 'vitest';
import {
  cuentasDe, repartirPorAreas, repartirPorListaDePickers, textoCuentasFuera, type FilaDePicker,
} from '../filtroPickers';

/** La lista real: las cuentas built-in más las claves de `picker_canonical_names`. */
const LISTA = new Set(['pickers 11', 'pickers 13', 'pickers 15', 'adquisiciones', 'control interno',
  'movimiento interno', 'supervisor web']);
const esDePickers = (c: string) => LISTA.has(c.toLowerCase().trim());

const fila = (name: string, cuentas?: string[], ops = 1): FilaDePicker =>
  cuentas ? { name, cuentas, ops } : { name, ops };

describe('cuentasDe', () => {
  it('usa `cuentas` cuando está', () => {
    expect(cuentasDe(fila('Diego Farr', ['Pickers 11']))).toEqual(['Pickers 11']);
  });

  it('sin `cuentas`, el nombre ES la cuenta (cache guardado antes del #788)', () => {
    expect(cuentasDe(fila('Pickers 11'))).toEqual(['Pickers 11']);
  });

  it('una lista vacía de cuentas se trata como ausente', () => {
    expect(cuentasDe(fila('Pickers 11', []))).toEqual(['Pickers 11']);
  });
});

describe('repartirPorListaDePickers: el bug del #788', () => {
  it('una fila con nombre de PERSONA entra por su cuenta', () => {
    // Es el caso exacto que se rompió: «Diego Farr» no está en ninguna lista de cuentas.
    const r = repartirPorListaDePickers([fila('Diego Farr', ['Pickers 11'])], esDePickers);
    expect(r.dentro.map(f => f.name)).toEqual(['Diego Farr']);
    expect(r.fuera).toHaveLength(0);
  });

  it('quien usó DOS pistolas entra si al menos una está en la lista', () => {
    const r = repartirPorListaDePickers(
      [fila('Cristobal Labra', ['Pickers 15', 'Pistola nueva'])], esDePickers);
    expect(r.dentro).toHaveLength(1);
  });

  it('una cuenta que no está en la lista queda fuera', () => {
    const r = repartirPorListaDePickers([fila('Mario Patiño', ['Mario Patiño'], 410)], esDePickers);
    expect(r.dentro).toHaveLength(0);
    expect(r.opsFuera).toBe(410);
    expect(r.cuentasFuera).toEqual(['Mario Patiño']);
  });

  it('reparte un período completo sin perder ninguna fila', () => {
    const filas = [
      fila('Diego Farr', ['Pickers 11'], 62),
      fila('Valentina Conejera', ['Pickers 13'], 47),
      fila('Mario Patiño', ['Mario Patiño'], 124),
      fila('Abastecimiento', ['Abastecimiento'], 1),
    ];
    const r = repartirPorListaDePickers(filas, esDePickers);
    expect(r.dentro).toHaveLength(2);
    expect(r.fuera).toHaveLength(2);
    expect(r.dentro.length + r.fuera.length).toBe(filas.length);
    expect(r.opsFuera).toBe(125);
  });

  it('conserva el orden en que venían las filas', () => {
    const r = repartirPorListaDePickers(
      [fila('C', ['Pickers 15']), fila('A', ['Pickers 11']), fila('B', ['Pickers 13'])], esDePickers);
    expect(r.dentro.map(f => f.name)).toEqual(['C', 'A', 'B']);
  });

  it('un cache viejo —con la cuenta como nombre— se sigue filtrando bien', () => {
    // Lo guardado en el navegador antes del #788 no tiene `cuentas`. Si se vaciara la pantalla,
    // el arreglo se vería roto hasta que alguien apretara «Actualizar datos».
    const r = repartirPorListaDePickers(
      [fila('Pickers 11', undefined, 5), fila('Mario Patiño', undefined, 3)], esDePickers);
    expect(r.dentro.map(f => f.name)).toEqual(['Pickers 11']);
    expect(r.opsFuera).toBe(3);
  });

  it('no le importan las mayúsculas si el predicado no se las mira', () => {
    const r = repartirPorListaDePickers([fila('control interno', ['Control Interno'], 10)], esDePickers);
    expect(r.dentro).toHaveLength(1);
  });

  it('sin filas devuelve vacío sin romperse', () => {
    expect(repartirPorListaDePickers([], esDePickers))
      .toEqual({ dentro: [], fuera: [], opsFuera: 0, cuentasFuera: [] });
  });
});

describe('repartirPorListaDePickers: lo que queda fuera', () => {
  it('las cuentas fuera van de mayor a menor en operaciones', () => {
    // En octubre una sola cuenta explicaba 410 de las 471: alfabético lo escondería.
    const r = repartirPorListaDePickers([
      fila('Abastecimiento', ['Abastecimiento'], 8),
      fila('Mario Patiño', ['Mario Patiño'], 410),
      fila('Sofía Leonor', ['Sofía Leonor'], 20),
    ], esDePickers);
    expect(r.cuentasFuera).toEqual(['Mario Patiño', 'Sofía Leonor', 'Abastecimiento']);
  });

  it('con el mismo peso, desempata alfabéticamente', () => {
    const r = repartirPorListaDePickers(
      [fila('Zeta', ['Zeta'], 5), fila('Alfa', ['Alfa'], 5)], esDePickers);
    expect(r.cuentasFuera).toEqual(['Alfa', 'Zeta']);
  });

  it('una cuenta no se repite aunque venga en dos filas', () => {
    const r = repartirPorListaDePickers(
      [fila('X', ['Externo'], 2), fila('Y', ['Externo'], 3)], esDePickers);
    expect(r.cuentasFuera).toEqual(['Externo']);
    expect(r.opsFuera).toBe(5);
  });

  it('las cuentas de una fila que SÍ entró no se reportan como fuera', () => {
    // Una pistola nueva que entró de la mano de una conocida no es una cuenta «perdida».
    const r = repartirPorListaDePickers(
      [fila('Cristobal Labra', ['Pickers 15', 'Pistola nueva'], 9)], esDePickers);
    expect(r.cuentasFuera).toEqual([]);
    expect(r.opsFuera).toBe(0);
  });
});

describe('repartirPorAreas: los chips muestran a la misma gente que «Todas» (31/12/2026)', () => {
  const todas = [fila('Persona A', ['Pickers 11'], 30), fila('Persona B', ['Pickers 13', 'Pistola nueva'], 20), fila('Bodega', ['Otra área'], 12)];
  const porArea = {
    seco: [fila('Persona A', ['Pickers 11'], 30), fila('Persona B', ['Pickers 13'], 15), fila('Bodega', ['Otra área'], 9)],
    congelados: [fila('Persona B', ['Pistola nueva'], 5), fila('Bodega', ['Otra área'], 3)],
    chocolates: [],
  };
  const r = repartirPorAreas(porArea, todas, esDePickers);

  it('la cuenta que no está en la lista sale también del área, y se cuenta lo de ESA área', () => {
    expect(r.seco.dentro.map(f => f.name)).toEqual(['Persona A', 'Persona B']);
    expect([r.seco.opsFuera, r.seco.cuentasFuera]).toEqual([9, ['Otra área']]);
    expect(r.congelados.opsFuera).toBe(3);
  });

  it('quien está en «Todas» está en todas sus áreas, aunque en una usara una cuenta fuera de la lista', () => {
    expect(r.congelados.dentro.map(f => f.name)).toEqual(['Persona B']);
  });

  it('lo de las áreas suma lo de «Todas», adentro y afuera', () => {
    const t = repartirPorListaDePickers(todas, esDePickers);
    const areas = Object.values(r);
    const ops = (xs: readonly FilaDePicker[]) => xs.reduce((s, f) => s + f.ops, 0);
    expect(areas.reduce((s, a) => s + ops(a.dentro), 0)).toBe(ops(t.dentro));
    expect(areas.reduce((s, a) => s + a.opsFuera, 0)).toBe(t.opsFuera);
  });

  it('quien entró en el período que se mira entra también en el anterior: si no, salía «nuevo»', () => {
    // El mes pasado usó solo la pistola que no está en la lista; en este, una que sí.
    const previo = [fila('Persona B', ['Pistola nueva'], 40), fila('Bodega', ['Otra área'], 7)];
    const admitidas = new Set(repartirPorListaDePickers(todas, esDePickers).dentro.map(f => f.name));
    expect(repartirPorListaDePickers(previo, esDePickers, admitidas).dentro.map(f => f.name)).toEqual(['Persona B']);
    const areas = repartirPorAreas({ seco: previo }, previo, esDePickers, admitidas);
    expect(areas.seco.dentro.map(f => f.name)).toEqual(['Persona B']);
    expect(areas.seco.cuentasFuera).toEqual(['Otra área']);
  });

  it('un área sin nadie queda vacía, no ausente', () => {
    expect(r.chocolates.dentro).toEqual([]);
  });
});

describe('textoCuentasFuera', () => {
  it('una sola va sola', () => {
    expect(textoCuentasFuera(['Mario Patiño'])).toBe('Mario Patiño');
  });

  it('dos van con «y»', () => {
    expect(textoCuentasFuera(['Mario Patiño', 'Abastecimiento'])).toBe('Mario Patiño y Abastecimiento');
  });

  it('más de dos cuentan el resto', () => {
    expect(textoCuentasFuera(['Mario Patiño', 'Abastecimiento', '38SP2', '39PSB']))
      .toBe('Mario Patiño, Abastecimiento y 2 más');
  });

  it('sin cuentas no dice nada', () => {
    expect(textoCuentasFuera([])).toBe('');
  });

  it('se puede pedir que muestre más', () => {
    expect(textoCuentasFuera(['A', 'B', 'C', 'D'], 3)).toBe('A, B, C y 1 más');
  });
});
