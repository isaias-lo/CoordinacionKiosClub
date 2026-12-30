import { describe, it, expect } from 'vitest';
import { cuandoExportar, horaDeConfig } from '../cuandoExportar';

const base = { habilitado: true, hora: '07:00', ultimaFecha: '2026-06-14', ayer: '2026-12-29' };

describe('cuandoExportar: el cron diario de las 11:00 UTC', () => {
  it('en invierno llega a las 07 de Santiago y exporta', () => {
    expect(cuandoExportar({ ...base, horaActual: 7 })).toEqual({ exportar: true });
  });

  it('en verano llega a las 08 y TAMBIÉN exporta (antes contestaba «not time yet»)', () => {
    expect(cuandoExportar({ ...base, horaActual: 8 })).toEqual({ exportar: true });
  });

  it('antes de la hora configurada no exporta', () => {
    expect(cuandoExportar({ ...base, horaActual: 6 })).toEqual({ exportar: false, motivo: 'not time yet', horaActual: 6, horaConfigurada: 7 });
  });

  it('si ayer ya se exportó, no lo repite', () => {
    expect(cuandoExportar({ ...base, horaActual: 8, ultimaFecha: '2026-12-29' })).toEqual({ exportar: false, motivo: 'already exported today' });
  });

  it('deshabilitado no exporta, sea la hora que sea', () => {
    expect(cuandoExportar({ ...base, habilitado: false, horaActual: 8 })).toEqual({ exportar: false, motivo: 'disabled' });
  });

  it('una hora configurada después de la del cron no exporta sola', () => {
    expect(cuandoExportar({ ...base, hora: '09:00', horaActual: 8 }).exportar).toBe(false);
  });
});

describe('horaDeConfig', () => {
  it('lee la hora de «HH:MM»', () => {
    expect(horaDeConfig('07:00')).toBe(7);
    expect(horaDeConfig('9:30')).toBe(9);
  });

  it('una hora vacía o rara vale 7, la de siempre', () => {
    expect(horaDeConfig('')).toBe(7);
    expect(horaDeConfig(null)).toBe(7);
    expect(horaDeConfig('25:00')).toBe(7);
    expect(horaDeConfig('xx')).toBe(7);
  });
});
