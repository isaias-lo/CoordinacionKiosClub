import { describe, it, expect } from 'vitest';
import {
  faltantes, textoFaltan, textoTripulacion, conTripulacion, conCampo, deCamion, parseTripulacion,
  mergeTripulacion, mismaTripulacion, bloqueadas, avisoBloqueadas, vacia, OBLIGATORIOS,
} from '../tripulacion';
import type { Vehiculo } from '../../data/flota';

const v: Vehiculo = { p: 'TYKK42', c: 10, b: 20, t: 'Camión grande', tlbd: false, on: true, porton: true, refrigerado: false, empresa: 'Luis Fica', ch: 'Viejo', p1: 'Viejo P' };

describe('faltantes y textos', () => {
  it('la regla pide conductor y pioneta 1', () => {
    expect(OBLIGATORIOS).toEqual(['ch', 'p1']);
    expect(faltantes(undefined)).toEqual(['ch', 'p1']);
    expect(faltantes({ ch: 'Juan', p1: '  ' })).toEqual(['p1']);
    expect(faltantes({ ch: 'Juan', p1: 'Ana' })).toEqual([]);
  });

  it('el pioneta 2 no traba con la regla por defecto, sí si se pide', () => {
    expect(faltantes({ ch: 'Juan', p1: 'Ana' }, ['ch', 'p1', 'p2'])).toEqual(['p2']);
  });

  it('textoFaltan', () => {
    expect(textoFaltan([])).toBeNull();
    expect(textoFaltan(['ch'])).toBe('Falta conductor');
    expect(textoFaltan(['ch', 'p1'])).toBe('Falta conductor y pioneta 1');
    expect(textoFaltan(['ch', 'p1', 'p2'])).toBe('Falta conductor, pioneta 1 y pioneta 2');
  });

  it('textoTripulacion', () => {
    expect(textoTripulacion({ ch: 'Juan', p1: 'Ana', p2: 'Luis' })).toBe('Juan · Ana, Luis');
    expect(textoTripulacion({ p1: 'Ana' })).toBe('Ana');
    expect(textoTripulacion(undefined)).toBe('');
  });
});

describe('conTripulacion', () => {
  it('manda lo del día, no el catálogo', () => {
    expect(conTripulacion(v, { ch: 'Juan', p1: 'Ana' })).toMatchObject({ ch: 'Juan', p1: 'Ana', p2: '' });
    expect(conTripulacion(v, undefined)).toMatchObject({ ch: '', p1: '', p2: '' });
  });
});

describe('conCampo y deCamion', () => {
  it('guarda por tablero y patente normalizada, con la hora', () => {
    let d = conCampo(vacia(), 'seco', ' tykk42 ', 'ch', ' Juan ', 100);
    d = conCampo(d, 'seco', 'TYKK42', 'p1', 'Ana', 200);
    expect(deCamion(d, 'seco', 'TYKK42')).toEqual({ ch: 'Juan', p1: 'Ana', en: 200 });
    expect(deCamion(d, 'cong', 'TYKK42')).toBeUndefined();
  });
});

describe('parse y merge', () => {
  it('parse tolera basura', () => {
    expect(parseTripulacion(null)).toEqual(vacia());
    expect(parseTripulacion({ seco: { tykk42: { ch: 'Juan', p1: 3, en: 5 }, X: 'no' }, otro: 1 }))
      .toEqual({ seco: { TYKK42: { ch: 'Juan', en: 5 } }, cong: {}, v2: {} });
  });

  it('por camión gana el más nuevo; no se pisan camiones distintos', () => {
    const local = { seco: { A: { ch: 'L', en: 10 }, B: { ch: 'Lb', en: 1 } }, cong: {}, v2: {} };
    const remota = { seco: { A: { ch: 'R', en: 5 }, B: { ch: 'Rb', en: 2 }, C: { ch: 'Rc', en: 1 } }, cong: {}, v2: {} };
    expect(mergeTripulacion(local, remota).seco).toEqual({ A: { ch: 'L', en: 10 }, B: { ch: 'Rb', en: 2 }, C: { ch: 'Rc', en: 1 } });
  });

  it('mismaTripulacion no depende del orden de las llaves', () => {
    const a = { seco: { A: { ch: 'x', en: 1 }, B: { ch: 'y', en: 1 } }, cong: {}, v2: {} };
    const b = { seco: { B: { ch: 'y', en: 1 }, A: { ch: 'x', en: 1 } }, cong: {}, v2: {} };
    expect(mismaTripulacion(a, b)).toBe(true);
    expect(mismaTripulacion(a, vacia())).toBe(false);
  });
});

describe('bloqueadas', () => {
  it('lista solo las incompletas y arma el aviso', () => {
    const d = conCampo(conCampo(vacia(), 'seco', 'A', 'ch', 'Juan', 1), 'seco', 'A', 'p1', 'Ana', 2);
    const b = bloqueadas(['A', 'B'], d, 'seco');
    expect(b).toEqual([{ patente: 'B', falta: ['ch', 'p1'] }]);
    expect(avisoBloqueadas(b)).toBe('No se cerró B (falta conductor y pioneta 1). Complétalo con conductor y pionetas para poder cerrar.');
    expect(avisoBloqueadas([])).toBeNull();
    expect(avisoBloqueadas(bloqueadas(['X', 'Y'], d, 'seco'))).toMatch(/^No se cerró X \(falta conductor y pioneta 1\) ni Y/);
  });
});
