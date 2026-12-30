import { describe, it, expect } from 'vitest';
import { fotoDelDia, listaDeDiaPasado } from '../fotoDelCalendario';
import type { CalendarioSemanal } from '../codsDelDia';

// Tiendas reales del martes 29/12/2026 (Congelados) y un trozo del calendario de Seco.
const CENTRAL: CalendarioSemanal = {
  MA: { fal: ['41ANA'], costa: ['08RNC'], rm: ['01TPS', '20CTC'] },
  VI: { fal: [], costa: [], rm: [] },
  DO: { rm: ['16PQA'] },
};
const CONG: CalendarioSemanal = {
  MA: { fal: [], costa: ['37VIÑ', '08RNC'], rm: ['16PQA', '67ACH'] },
};
const MARTES = '2026-12-29', VIERNES = '2027-01-01', DOMINGO = '2026-12-27', LUNES = '2026-12-28';

describe('fotoDelDia', () => {
  it('cada lado en el orden de Picking: fal, costa, rm y después los adelantos que no estaban', () => {
    expect(fotoDelDia(CENTRAL, CONG, ['75PUC', '20CTC'], MARTES)).toEqual({
      seco: ['41ANA', '08RNC', '01TPS', '20CTC', '75PUC'],
      congelados: ['37VIÑ', '08RNC', '16PQA', '67ACH', '75PUC', '20CTC'],
    });
  });

  it('el domingo es domingo, como en Picking: no se pliega al lunes', () => {
    expect(fotoDelDia(CENTRAL, CONG, [], DOMINGO).seco).toEqual(['16PQA']);
  });

  it('un día que el calendario tiene vacío da una lista vacía: ese día no había tiendas', () => {
    expect(fotoDelDia(CENTRAL, CONG, [], VIERNES).seco).toEqual([]);
  });

  it('un día que el calendario no tiene no da foto de ese lado, en vez de una vacía', () => {
    expect(fotoDelDia(CENTRAL, CONG, [], LUNES)).toEqual({ seco: null, congelados: null });
    expect(fotoDelDia(null, undefined, ['75PUC'], MARTES)).toEqual({ seco: null, congelados: null });
  });

  it('limpia los códigos y no repite', () => {
    expect(fotoDelDia({ MA: { rm: [' 01tps', '01TPS'] } }, null, ['01tps '], MARTES).seco).toEqual(['01TPS']);
  });
});

describe('listaDeDiaPasado', () => {
  it('con foto, la lista es la foto tal cual: las que trabajaron sin estar van a «no despachan»', () => {
    expect(listaDeDiaPasado(['20CTC', '01TPS'], CENTRAL, MARTES, ['99XXX'])).toEqual(['20CTC', '01TPS']);
  });

  it('una foto vacía también vale: ese día no había tiendas en el calendario', () => {
    expect(listaDeDiaPasado([], CENTRAL, VIERNES, ['01TPS'])).toEqual([]);
  });

  it('sin foto, la regla de #973: la plantilla vigente más las que trabajaron', () => {
    expect(listaDeDiaPasado(null, { VI: { rm: ['05LP'] } }, '2026-12-18', ['01TPS'])).toEqual(['05LP', '01TPS']);
  });
});
