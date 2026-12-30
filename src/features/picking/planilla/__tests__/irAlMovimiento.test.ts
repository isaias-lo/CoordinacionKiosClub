import { describe, it, expect } from 'vitest';
import { celdasDelDestino, destinoDeSinTanda, destinoDeTandaLarga, hayQueSoltarElFiltro } from '../irAlMovimiento';
import type { SinTanda, TandaLarga } from '../alertasDePicking';

// Casos reales de los tests del aviso: BATCH/DT/77405 (Control Interno en 33CON, 22/12/2026, abierta más de 2 h 30) y
// Bodega Web, sin tanda después de validar BATCH/DT/77832 en 29CFL el 23/12/2026.
const larga: TandaLarga = { tanda: 'BATCH/DT/77405', cuentas: ['Control Interno'], especialidad: 'seco', tiendas: ['33CON'],
  sku: 150, desde: 0, minutos: 154 };
const bodegaWeb: SinTanda = { cuenta: 'Bodega Web', especialidad: 'seco', ultimaTienda: '29CFL', ultimaTanda: 'BATCH/DT/77832',
  validadaEn: 0, minutos: 17, colacion: true };

describe('a dónde lleva cada nombre', () => {
  it('una tanda de 2 h 30 lleva a su tanda, en sus tiendas', () => {
    expect(destinoDeTandaLarga(larga)).toEqual({ tanda: 'BATCH/DT/77405', cods: ['33CON'] });
  });

  it('quien está sin tanda lleva a la tanda y la tienda de lo último que validó', () => {
    expect(destinoDeSinTanda(bodegaWeb)).toEqual({ tanda: 'BATCH/DT/77832', cods: ['29CFL'] });
  });

  it('Chocolates está en la Planilla y lleva a su celda', () => {
    expect(destinoDeSinTanda({ ...bodegaWeb, especialidad: 'chocolates' })).not.toBeNull();
  });

  it('Congelados lleva a su vista (30/12/2026), a la fila de su tanda', () => {
    expect(destinoDeTandaLarga({ ...larga, especialidad: 'congelados' }))
      .toEqual({ tanda: 'BATCH/DT/77405', cods: ['33CON'], congelados: true });
    expect(destinoDeSinTanda({ ...bodegaWeb, especialidad: 'congelados' }))
      .toEqual({ tanda: 'BATCH/DT/77832', cods: ['29CFL'], congelados: true });
  });

  it('sin tanda conocida no hay a dónde llevar', () => {
    expect(destinoDeSinTanda({ ...bodegaWeb, ultimaTanda: '' })).toBeNull();
    expect(destinoDeTandaLarga({ ...larga, tanda: '  ' })).toBeNull();
  });
});

describe('celdasDelDestino: qué celdas laten', () => {
  const celdas = [
    { cod: '13PIE', tanda: 'BATCH/DT/77832', id: 'a' },
    { cod: '29CFL', tanda: 'BATCH/DT/77728', id: 'b' },
    { cod: '29CFL', tanda: 'BATCH/DT/77832', id: 'c' },
    { cod: '29CFL', tanda: 'BATCH/DT/77832', id: 'd' },
  ];

  it('las de la tanda en su tienda, en el orden de la página (Comida y Aseo de la misma tanda)', () => {
    expect(celdasDelDestino(celdas, { tanda: 'BATCH/DT/77832', cods: ['29CFL'] }).map(c => c.id)).toEqual(['c', 'd']);
  });

  it('con varias tiendas, primero la primera del destino', () => {
    expect(celdasDelDestino(celdas, { tanda: 'BATCH/DT/77832', cods: ['29CFL', '13PIE'] }).map(c => c.id)).toEqual(['c', 'd', 'a']);
  });

  it('si en su tienda no está, las de la tanda donde estén', () => {
    expect(celdasDelDestino(celdas, { tanda: 'BATCH/DT/77832', cods: ['57CAS'] }).map(c => c.id)).toEqual(['a', 'c', 'd']);
  });

  it('una tanda que no está en la tabla no marca nada', () => {
    expect(celdasDelDestino(celdas, { tanda: 'BATCH/DT/99999', cods: ['29CFL'] })).toEqual([]);
  });
});

describe('hayQueSoltarElFiltro', () => {
  it('si un filtro esconde la fila, se suelta para mostrar «Todas»', () => {
    expect(hayQueSoltarElFiltro(['01TPS', '05LP'], { tanda: 'BATCH/DT/77832', cods: ['29CFL'] })).toBe(true);
  });

  it('si la fila se ve, el filtro queda como está', () => {
    expect(hayQueSoltarElFiltro(['01TPS', '29CFL'], { tanda: 'BATCH/DT/77832', cods: ['29CFL'] })).toBe(false);
  });

  it('sin tienda conocida no se toca el filtro', () => {
    expect(hayQueSoltarElFiltro(['01TPS'], { tanda: 'BATCH/DT/77832', cods: [] })).toBe(false);
  });
});
