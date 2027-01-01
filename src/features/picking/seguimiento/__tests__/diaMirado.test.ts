import { describe, it, expect } from 'vitest';
import {
  armarDia, estadoDeHoy, vistaDelDia, esAnteriorALaHistoria, DIA_VACIO,
} from '../diaMirado';
import type { ActivityData } from '../cargarDia';
import type { PrintRecord } from '../../picking-types';

const print = (state_key: string): PrintRecord =>
  ({ state_key, printed_at: '2026-12-29T12:00:00Z', picker_label: 'Picker 1', pallets: 1, tipo: 'P' });
const dia29: ActivityData = { ...DIA_VACIO, printRecords: [print('A__x')] };

describe('vistaDelDia', () => {
  it('muestra los datos cuando son del día que se mira', () => {
    expect(vistaDelDia({ dia: '2026-12-29', datos: dia29 }, '2026-12-29')).toEqual({ estado: 'listo', datos: dia29 });
  });
  it('al pasar a otro día no deja a la vista las filas del anterior', () => {
    // Antes se veían (y se exportaban) las del 29 con la fecha del 28.
    expect(vistaDelDia({ dia: '2026-12-29', datos: dia29 }, '2026-12-28')).toEqual({ estado: 'cargando', datos: DIA_VACIO });
  });
  it('un error no es un día vacío', () => {
    expect(vistaDelDia({ dia: '2026-12-29', datos: null }, '2026-12-29').estado).toBe('error');
    expect(vistaDelDia({ dia: '2026-12-29', datos: DIA_VACIO }, '2026-12-29').estado).toBe('listo');
  });
  it('antes del 28/09/2026 dice que no hay historia, sin esperar respuesta', () => {
    expect(esAnteriorALaHistoria('2026-09-27')).toBe(true);
    expect(esAnteriorALaHistoria('2026-09-28')).toBe(false);
    expect(vistaDelDia(null, '2026-09-27').estado).toBe('sin-historia');
    expect(vistaDelDia(null, '2026-09-28').estado).toBe('cargando');
  });
});

describe('estadoDeHoy', () => {
  const hoy = '2026-12-31';
  it('sin respuesta todavía está cargando, no en cero', () => {
    expect(estadoDeHoy(null, hoy, 0)).toBe('cargando');
  });
  it('solo un 0 de la base es «Sin impresiones hoy»', () => {
    expect(estadoDeHoy({ dia: hoy, total: 0 }, hoy, 0)).toBe('listo');
  });
  it('si la base no contesta, o dice que hay y no llegó ninguna, es un error', () => {
    expect(estadoDeHoy({ dia: hoy, total: null }, hoy, 0)).toBe('error');
    expect(estadoDeHoy({ dia: hoy, total: 12 }, hoy, 0)).toBe('error');
  });
  it('con filas a la vista se muestran', () => {
    expect(estadoDeHoy(null, hoy, 3)).toBe('listo');
    expect(estadoDeHoy({ dia: hoy, total: null }, hoy, 3)).toBe('listo');
  });
  it('la respuesta de ayer no vale para hoy', () => {
    expect(estadoDeHoy({ dia: '2026-12-30', total: 0 }, hoy, 0)).toBe('cargando');
  });
});

describe('armarDia', () => {
  const ok = { data: [] as unknown[], error: null };
  const bien = { prints: ok, eventos: ok, pallets: ok, nombres: ok };
  it('un día sin nada es un día vacío', () => {
    expect(armarDia(bien)).toEqual(DIA_VACIO);
  });
  it('falla si falla cualquiera de las cuatro lecturas', () => {
    const mal = { data: null, error: { message: 'timeout' } };
    for (const k of ['prints', 'eventos', 'pallets', 'nombres'] as const) {
      expect(() => armarDia({ ...bien, [k]: mal })).toThrow(/timeout/);
    }
  });
  it('una respuesta sin datos ni error tampoco es un día vacío', () => {
    expect(() => armarDia({ ...bien, prints: { data: null, error: null } })).toThrow();
  });
  it('deja fuera las unidades que creó Bodega', () => {
    const pallets = { data: [
      { id: 1, state_key: 'A__x', picker_label: 'Picker 1' },
      { id: 2, state_key: 'A__bodega', picker_label: 'Picker 1' },
      { id: 3, state_key: 'A__y', picker_label: 'Bodega' },
    ], error: null };
    expect(armarDia({ ...bien, pallets }).palletSlots.map(s => s.id)).toEqual([1]);
  });
});
