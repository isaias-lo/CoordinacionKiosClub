import { describe, it, expect } from 'vitest';
import {
  faltantes, textoFaltan, textoTripulacion, conTripulacion, conCampo, deCamion, parseTripulacion,
  mergeTripulacion, mismaTripulacion, vacia, pendientesDeTripulacion, rangoPendientes, tituloPendientes, OBLIGATORIOS,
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

describe('pendientesDeTripulacion', () => {
  it('el rango va de 14 días atrás a ayer, nunca antes del 16 dic', () => {
    expect(rangoPendientes('2026-12-17')).toEqual({ desde: '2026-12-16', hasta: '2026-12-16' });
    expect(rangoPendientes('2027-01-10')).toEqual({ desde: '2026-12-27', hasta: '2027-01-09' });
  });

  it('junta por día lo que quedó sin conductor o pioneta 1; hoy y lo completo no avisan', () => {
    const d = pendientesDeTripulacion([
      { fecha: '2026-12-16', patente: 'rgzj70', chofer: 'Sin asignar', pioneta_1: null },
      { fecha: '2026-12-16', patente: 'TYKK42', chofer: 'Manuel', pioneta_1: '' },
      { fecha: '2026-12-16', patente: 'RWVD46', chofer: 'Ana', pioneta_1: 'Luis', pioneta_2: null },
      { fecha: '2026-12-17', patente: 'TYKK42', chofer: 'Manuel', pioneta_1: null },
      { fecha: '2026-12-18', patente: 'HOY', chofer: null },
      { fecha: '2026-12-15', patente: 'VIEJO', chofer: null },
    ], '2026-12-18');
    expect(d).toEqual([
      { fecha: '2026-12-17', camiones: [{ patente: 'TYKK42', falta: ['p1'] }] },
      { fecha: '2026-12-16', camiones: [
        { patente: 'RGZJ70', falta: ['ch', 'p1'] },
        { patente: 'TYKK42', falta: ['p1'] },
      ] },
    ]);
    expect(tituloPendientes(d)).toBe('Falta conductor o pioneta en 3 camiones de 2 días');
    expect(tituloPendientes([d[0]])).toBe('Falta conductor o pioneta en 1 camión del 17/12');
  });

  it('un camión con dos rutas el mismo día sale una vez, con todo lo que le falta', () => {
    const d = pendientesDeTripulacion([
      { fecha: '2026-12-16', patente: 'A', chofer: 'X', pioneta_1: null },
      { fecha: '2026-12-16', patente: 'A', chofer: null, pioneta_1: 'Y' },
    ], '2026-12-17');
    expect(d[0].camiones).toEqual([{ patente: 'A', falta: ['ch', 'p1'] }]);
  });
});
