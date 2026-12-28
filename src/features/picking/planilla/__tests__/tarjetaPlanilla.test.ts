import { describe, it, expect } from 'vitest';
import { marcaDeTarjeta, resumenDeAlertas } from '../tarjetaPlanilla';
import { mapaDeTandasLargas } from '../celdaCompacta';

// Diciembre: Chile está en UTC-3 y Odoo guarda la hora en UTC. Casos del jueves 24/12/2026 a las 11:00, los
// mismos de `celdaCompacta.test.ts`.
const a11 = new Date('2026-12-24T14:00:00Z');
// Simon Sabathier en 50PTM: asignado a las 08:09, su tanda pasó las 2 h 30 (2 h 51 a las 11:00).
const simon = { asignadoEn: '2026-12-24 11:09:00', validadoEn: null, tanda: 'BATCH/DT/78031' };
// Otra tanda en la alerta, más corta: 2 h 36.
const otra = { asignadoEn: '2026-12-24 11:24:00', validadoEn: null, tanda: 'BATCH/DT/78040' };
// Asignado a las 10:14 y todavía sin validar.
const enCurso = { asignadoEn: '2026-12-24 13:14:00', validadoEn: null, tanda: 'BATCH/DT/78090' };
// Validado: 08:04–09:21.
const hecho = { asignadoEn: '2026-12-24 11:04:00', validadoEn: '2026-12-24 12:21:00', tanda: 'BATCH/DT/78002' };

const largas = mapaDeTandasLargas([
  { tanda: 'BATCH/DT/78031', minutos: 171 },
  { tanda: 'BATCH/DT/78040', minutos: 156 },
]);

describe('resumenDeAlertas', () => {
  it('las dos alertas juntas, como en la maqueta', () => {
    expect(resumenDeAlertas({ tandasLargas: [1, 2], sinTanda: [1] })).toBe('2 tandas +2 h 30 · 1 sin tanda');
  });
  it('en singular', () => {
    expect(resumenDeAlertas({ tandasLargas: [1], sinTanda: [] })).toBe('1 tanda +2 h 30');
  });
  it('solo las cuentas sin tanda', () => {
    expect(resumenDeAlertas({ tandasLargas: [], sinTanda: [1, 2, 3] })).toBe('3 sin tanda');
  });
  it('sin alertas no hay franja', () => {
    expect(resumenDeAlertas({ tandasLargas: [], sinTanda: [] })).toBeNull();
    expect(resumenDeAlertas(null)).toBeNull();
  });
});

describe('marcaDeTarjeta', () => {
  it('con una celda en la alerta, la tarjeta va en rojo con el tiempo de su tanda', () => {
    expect(marcaDeTarjeta([hecho, simon, enCurso], a11, largas)).toEqual({ marca: 'alerta', tiempo: '2 h 51' });
  });
  it('con dos tandas en la alerta, manda la más larga', () => {
    expect(marcaDeTarjeta([otra, simon], a11, largas)).toEqual({ marca: 'alerta', tiempo: '2 h 51' });
  });
  it('si algo corre y nada pasó las 2 h 30, va «en curso»', () => {
    expect(marcaDeTarjeta([hecho, enCurso], a11, largas)).toEqual({ marca: 'curso' });
  });
  it('todo validado: sin pastilla', () => {
    expect(marcaDeTarjeta([hecho], a11, largas)).toBeNull();
  });
  it('sin reloj todavía (antes del primer efecto): sin pastilla', () => {
    expect(marcaDeTarjeta([simon, enCurso], null, largas)).toBeNull();
  });
  it('una tienda sin movimientos: sin pastilla', () => {
    expect(marcaDeTarjeta([], a11, largas)).toBeNull();
  });
});
