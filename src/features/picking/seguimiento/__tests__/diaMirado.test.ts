import { describe, it, expect } from 'vitest';
import {
  anotarLectura, armarDia, estadoDeHoy, reintentando, vistaDelDia, esAnteriorALaHistoria, DIA_VACIO,
  type LecturaDeHoy, type LecturasDeHoy,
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
  const AYER = '2026-12-31';
  const HOY = '2027-01-01';
  const TODAS = ['impresiones', 'eventos', 'pallets', 'nombres'] as const;
  const con = (dia: string, ok: Partial<Record<LecturaDeHoy, boolean>>) =>
    Object.entries(ok).reduce((l, [c, x]) => anotarLectura(l, c as LecturaDeHoy, dia, x), {} as LecturasDeHoy);
  const llegaronDe = (dia: string) => con(dia, { impresiones: true, eventos: true, pallets: true, nombres: true });

  it('sin respuesta todavía está cargando, no en cero', () => {
    expect(estadoDeHoy({}, TODAS, HOY)).toBe('cargando');
    expect(estadoDeHoy(con(HOY, { impresiones: true }), TODAS, HOY)).toBe('cargando');
  });
  it('con todo leído, un día vacío sí es «Sin actividad»', () => {
    expect(estadoDeHoy(llegaronDe(HOY), TODAS, HOY)).toBe('listo');
  });
  it('si falla una, es un error y no un cero', () => {
    for (const mala of TODAS) {
      expect(estadoDeHoy(con(HOY, { impresiones: true, eventos: true, pallets: true, nombres: true, [mala]: false }), TODAS, HOY)).toBe('error');
    }
  });
  it('cada pantalla mira solo las lecturas que usa: el Historial no muestra altas ni bajas', () => {
    const l = con(HOY, { impresiones: true, eventos: false, pallets: true, nombres: true });
    expect(estadoDeHoy(l, ['impresiones', 'pallets', 'nombres'], HOY)).toBe('listo');
  });
  it('a medianoche lo de ayer no pasa por lo de hoy, aunque la recarga falle', () => {
    const l = llegaronDe(AYER);
    expect(estadoDeHoy(l, TODAS, HOY)).toBe('cargando');
    expect(estadoDeHoy(anotarLectura(l, 'impresiones', HOY, false), TODAS, HOY)).toBe('error');
  });
  it('una relectura que falla deja lo último bueno del mismo día', () => {
    const l = llegaronDe(HOY);
    expect(anotarLectura(l, 'pallets', HOY, false)).toBe(l);
  });
  it('una respuesta tardía de ayer no pisa la de hoy', () => {
    const l = llegaronDe(HOY);
    expect(anotarLectura(l, 'pallets', AYER, true)).toBe(l);
  });
  it('al reintentar vuelve a cargar y después llega', () => {
    const l = reintentando(con(HOY, { impresiones: true, eventos: false, pallets: true, nombres: true }));
    expect(estadoDeHoy(l, TODAS, HOY)).toBe('cargando');
    expect(estadoDeHoy(anotarLectura(l, 'eventos', HOY, true), TODAS, HOY)).toBe('listo');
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
