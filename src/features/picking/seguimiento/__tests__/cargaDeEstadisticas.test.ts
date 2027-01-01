import { describe, it, expect } from 'vitest';
import { avisosDeLaCarga, estadoDeActualizado } from '../cargaDeEstadisticas';

// Diciembre: Chile está en UTC-3. El domingo 27/12/2026 a las 23:00.
const ahora = new Date('2026-12-28T02:00:00Z');

describe('estadoDeActualizado', () => {
  it('cargado hoy: la hora, sin ámbar', () => {
    const e = estadoDeActualizado('2026-12-28T01:41:00Z', ahora, '2026-12-31');
    expect(e).toMatchObject({ texto: 'Actualizado hoy a las 22:41', viejo: false });
  });
  it('«Este mes» cargado ayer: de otro día y el mes seguía abierto → ámbar', () => {
    const e = estadoDeActualizado('2026-12-26T21:05:00Z', ahora, '2026-12-31');
    expect(e).toMatchObject({ texto: 'Actualizado el 26/12 a las 18:05', viejo: true });
  });
  it('noviembre cargado el 02/12: el período ya estaba cerrado, no tiene nada nuevo → sin ámbar', () => {
    const e = estadoDeActualizado('2026-12-02T13:15:00Z', ahora, '2026-11-30');
    expect(e).toMatchObject({ texto: 'Actualizado el 02/12 a las 10:15', viejo: false });
  });
  it('el día de Chile y no el de UTC: a las 22:30 del 26/12 ya es 27/12 en UTC', () => {
    const e = estadoDeActualizado('2026-12-27T01:30:00Z', ahora, '2026-12-31');
    expect(e?.texto).toBe('Actualizado el 26/12 a las 22:30');
  });
  it('sin carga no dice nada', () => {
    expect(estadoDeActualizado(null, ahora, '2026-12-31')).toBeNull();
    expect(estadoDeActualizado('no es una fecha', ahora, '2026-12-31')).toBeNull();
  });
});

describe('avisosDeLaCarga', () => {
  it('un aviso por cada cosa que no llegó', () => {
    const a = avisosDeLaCarga({ previo: false, nombres: false, anotado: false, conPacks: false });
    expect(a.map(x => x.titulo)).toEqual([
      'No se pudo leer la tabla de nombres.',
      'No se pudo leer lo anotado en Picking y en la Planilla.',
      'No llegaron las unidades como la hoja.',
      'No se pudo traer el período anterior.',
    ]);
  });
  it('lo que llegó no avisa', () => {
    expect(avisosDeLaCarga({ previo: true, nombres: true, anotado: true, conPacks: true })).toEqual([]);
  });
  it('el período anterior contado de otra forma: sin flechas, y se dice por qué', () => {
    expect(avisosDeLaCarga({ previo: true, previoComparable: false }).map(x => x.titulo)).toEqual(['Sin flechas contra el período anterior.']);
    // Si no llegó, ya lo dice el otro aviso.
    expect(avisosDeLaCarga({ previo: false, previoComparable: false })).toHaveLength(1);
  });
  it('una carga de antes de estos avisos (sin los datos) no avisa nada', () => {
    expect(avisosDeLaCarga({})).toEqual([]);
  });
});
