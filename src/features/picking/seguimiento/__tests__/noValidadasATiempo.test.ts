import { describe, it, expect } from 'vitest';
import { tandasNoValidadasATiempo } from '../noValidadasATiempo';
import type { OperacionCruda } from '../rendimiento';

const op = (p: Partial<OperacionCruda> = {}): OperacionCruda => ({
  userId: 2, userName: 'Pickers 2', asignadoEn: '2026-12-14 12:00:00', validadoEn: '2026-12-14 14:00:00',
  units: 10, lines: 2, tanda: 'BATCH/A', especialidad: 'seco', ...p,
});

describe('tandasNoValidadasATiempo', () => {
  // EL caso real: la de Pickers 2, asignada el 14/12 a las 13:42 y validada el 15/12 a las 09:21 (Chile).
  const olvidada = [
    op({ tanda: 'BATCH/DT/75555', asignadoEn: '2026-12-14 16:42:00', validadoEn: '2026-12-15 12:21:00', lines: 5, units: 30, cod: '42ANP', persona: 'Martin Barraza' }),
    op({ tanda: 'BATCH/DT/75555', asignadoEn: '2026-12-14 16:42:00', validadoEn: '2026-12-15 12:20:00', lines: 3, units: 12, cod: '42ANP', persona: 'Martin Barraza' }),
  ];

  it('lista la tanda con sus dos fechas, cuánto quedó abierta y que cruzó de un día a otro', () => {
    const [t] = tandasNoValidadasATiempo(olvidada);
    expect(t).toEqual({
      tanda: 'BATCH/DT/75555', cuentas: ['Pickers 2'], personas: ['Martin Barraza'], especialidad: 'seco',
      tiendas: ['42ANP'], asignada: '2026-12-14T16:42:00.000Z', validada: '2026-12-15T12:21:00.000Z',
      minutos: 1179, cruzaDia: true, sku: 8, unidades: 42,
    });
  });

  it('una tanda con trabajo de 6,2 h no aparece', () => {
    expect(tandasNoValidadasATiempo([op({ asignadoEn: '2026-12-14 14:10:00', validadoEn: '2026-12-14 20:19:00' })])).toEqual([]);
  });

  it('una tanda de más de 7 h del mismo día queda, sin «cruzó de día»', () => {
    const [t] = tandasNoValidadasATiempo([op({ asignadoEn: '2026-12-15 11:30:00', validadoEn: '2026-12-15 19:00:00' })]);
    expect(t.minutos).toBe(450);
    expect(t.cruzaDia).toBe(false);
  });

  it('un pedido repartido entre dos personas suma una vez sus SKU', () => {
    const [t] = tandasNoValidadasATiempo([
      op({ asignadoEn: '2026-12-01 11:40:00', validadoEn: '2026-12-02 12:37:00', lines: 61, units: 300, peso: 0.5, persona: 'A', userName: 'Mario Patiño', especialidad: 'congelados' }),
      op({ asignadoEn: '2026-12-01 11:40:00', validadoEn: '2026-12-02 12:37:00', lines: 61, units: 300, peso: 0.5, persona: 'B', userName: 'Mario Patiño', especialidad: 'congelados' }),
    ]);
    expect(t.sku).toBe(61);
    expect(t.unidades).toBe(300);
    expect(t.personas).toEqual(['A', 'B']);
  });

  it('sin persona atribuida muestra la cuenta, y sin tienda queda vacía', () => {
    const [t] = tandasNoValidadasATiempo([op({ asignadoEn: '2026-12-08 11:41:00', validadoEn: '2026-12-10 16:09:00', userName: 'Inventario' })]);
    expect(t.personas).toEqual(['Inventario']);
    expect(t.tiendas).toEqual([]);
  });

  it('van de la más vieja a la más nueva', () => {
    const l = tandasNoValidadasATiempo([
      op({ tanda: 'B2', asignadoEn: '2026-12-14 16:42:00', validadoEn: '2026-12-15 12:21:00' }),
      op({ tanda: 'B1', asignadoEn: '2026-12-01 19:05:00', validadoEn: '2026-12-02 11:03:00' }),
    ]);
    expect(l.map(t => t.tanda)).toEqual(['B1', 'B2']);
  });
});
