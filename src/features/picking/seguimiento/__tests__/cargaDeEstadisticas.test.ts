import { describe, it, expect } from 'vitest';
import { avisosDeLaCarga, errorEnPalabras, estadoDeActualizado } from '../cargaDeEstadisticas';

// Diciembre: Chile está en UTC-3. El domingo 27/12/2026 a las 23:00.
const ahora = new Date('2026-12-28T02:00:00Z');

describe('estadoDeActualizado', () => {
  it('cargado hoy: la hora, sin ámbar', () => {
    const e = estadoDeActualizado('2026-12-28T01:41:00Z', ahora, '2026-12-01', '2026-12-27');
    expect(e).toMatchObject({ texto: 'Del 1 al 27 de diciembre · datos de Odoo hasta hoy 22:41', viejo: false });
  });
  it('«Este mes» cargado ayer: de otro día y el mes seguía abierto → ámbar', () => {
    const e = estadoDeActualizado('2026-12-26T21:05:00Z', ahora, '2026-12-01', '2026-12-26');
    expect(e).toMatchObject({ texto: 'Del 1 al 26 de diciembre · datos de Odoo hasta el 26/12 18:05', viejo: true });
  });
  it('noviembre cargado el 02/12: el período ya estaba cerrado, no tiene nada nuevo → sin ámbar', () => {
    const e = estadoDeActualizado('2026-12-02T13:15:00Z', ahora, '2026-11-01', '2026-11-30');
    expect(e).toMatchObject({ texto: 'Del 1 al 30 de noviembre · datos de Odoo del 02/12 10:15', viejo: false });
  });
  it('el día de Chile y no el de UTC: a las 22:30 del 26/12 ya es 27/12 en UTC', () => {
    const e = estadoDeActualizado('2026-12-27T01:30:00Z', ahora, '2026-12-26', '2026-12-26');
    expect(e?.texto).toBe('26 de diciembre · datos de Odoo hasta el 26/12 22:30');
  });
  it('sin carga no dice nada', () => {
    expect(estadoDeActualizado(null, ahora, '2026-12-01', '2026-12-31')).toBeNull();
    expect(estadoDeActualizado('no es una fecha', ahora, '2026-12-01', '2026-12-31')).toBeNull();
  });
});

describe('errorEnPalabras (31/12/2026)', () => {
  it('la clave del aplicativo en Odoo: no le dice a la persona que revise la suya', () => {
    const crudo = 'Credenciales incorrectas para la base de datos "x". Verifica usuario y contraseña/API key.';
    const e = errorEnPalabras(crudo);
    expect(`${e.titulo} ${e.detalle}`).toBe('El aplicativo no puede entrar a Odoo: Odoo rechaza su usuario o su clave. '
      + 'No es tu conexión. Avísale a quien administra Odoo.');
    expect(e.tecnico).toBe(crudo);
  });
  it('lento, sin internet y lo demás', () => {
    expect(errorEnPalabras('signal timed out').titulo).toBe('Odoo tardó demasiado en responder.');
    expect(errorEnPalabras('Tiempo de espera agotado').titulo).toBe('Odoo tardó demasiado en responder.');
    expect(errorEnPalabras('Failed to fetch').titulo).toBe('No hay conexión con el aplicativo.');
    expect(errorEnPalabras('algo raro')).toMatchObject({ titulo: 'No se pudieron cargar los datos de Odoo.', tecnico: 'algo raro' });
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
