import { afterEach, describe, expect, it, vi } from 'vitest';
import { tiendasDelCalendario } from '../tiendasDelCalendario';

const SEMANA = {
  JU: { rm: ['59EGN'], costa: ['30PHU'], fal: ['75PUC'] },
  VI: { rm: ['23PEÑ'], costa: [], fal: [] },
  DO: { rm: ['38SP2'] },
};

describe('tiendasDelCalendario', () => {
  afterEach(() => vi.useRealTimers());

  it('el día sale de la fecha, no del reloj del equipo', () => {
    // El equipo ya está en el viernes 1/1; en Chile todavía es el jueves 31/12.
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 1, 12));
    expect(tiendasDelCalendario(SEMANA, '2026-12-31')?.map(t => t.cod)).toEqual(['75PUC', '30PHU', '59EGN']);
  });
  it('fal es Regiones; costa y rm salen por Santiago', () => {
    expect(tiendasDelCalendario(SEMANA, '2026-12-31')?.map(t => t.sources)).toEqual([['regiones'], ['rm'], ['rm']]);
  });
  it('el domingo no se pliega al lunes', () => {
    expect(tiendasDelCalendario(SEMANA, '2027-01-03')).toEqual([{ cod: '38SP2', sources: ['rm'] }]);
  });
  it('un día que el calendario no tiene, o una fecha rota, no es una lista vacía', () => {
    expect(tiendasDelCalendario(SEMANA, '2027-01-02')).toBeNull();
    expect(tiendasDelCalendario(SEMANA, '')).toBeNull();
  });
});
