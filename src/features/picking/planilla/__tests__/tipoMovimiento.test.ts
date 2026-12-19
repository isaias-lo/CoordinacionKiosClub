import { describe, it, expect } from 'vitest';
import { armarPlanilla, type MovimientoPlanilla } from '../armarPlanilla';
import {
  auditoresDelBloque, bloquesPorTipo, textoDeTipo, tiendasConUrgencia, tipoDe, tipoDeMovimiento,
} from '../tipoMovimiento';
import type { ZonaPlanilla } from '../zonaPlanilla';

// Orígenes reales del 19/12/2026 y de días normales.
describe('tipoDeMovimiento', () => {
  it('una urgencia, una apertura y un abastecimiento', () => {
    expect(tipoDeMovimiento('Urgencia Comida - 01TPS 19/12/2026')).toBe('Urgencia');
    expect(tipoDeMovimiento('Abastecimiento Apertura Comida 7 - 66OSO 08/12/2026')).toBe('Apertura');
    expect(tipoDeMovimiento('Abastecimiento Comida 27MCH 03/11/2026')).toBe('Abastecimiento');
  });
  it('la auditoría lleva el tipo de lo que audita', () => {
    expect(tipoDeMovimiento('AUDITORIA Urgencia Comida - 01TPS 19/12/2026')).toBe('Urgencia');
    expect(tipoDeMovimiento('AUDITORIA Abastecimiento Comida 39PSB 28/09/2026')).toBe('Abastecimiento');
  });
  it('sin origen, abastecimiento', () => {
    expect(tipoDeMovimiento('')).toBe('Abastecimiento');
    expect(tipoDeMovimiento(null)).toBe('Abastecimiento');
  });
});

describe('textoDeTipo y tipoDe', () => {
  it('la urgencia en mayúsculas, lo demás como se llama; sin tipo, vacío', () => {
    expect(textoDeTipo('Urgencia')).toBe('URGENCIA');
    expect(textoDeTipo('Abastecimiento')).toBe('Abastecimiento');
    expect(textoDeTipo('Apertura')).toBe('Apertura');
    expect(textoDeTipo(null)).toBe('');
  });
  it('una línea a mano, sin tipo, es un abastecimiento', () => {
    expect(tipoDe({})).toBe('Abastecimiento');
    expect(tipoDe({ tipo: 'Urgencia' })).toBe('Urgencia');
  });
});

function mov(p: Partial<MovimientoPlanilla> & { cod: string }): MovimientoPlanilla {
  return { seccion: 'Comida', registros: 10, picker: 'Marcelo Vergara', asignadoEn: null,
           validadoEn: null, estado: 'done', ...p };
}
const tiendas: Array<{ cod: string; zona: ZonaPlanilla }> = [
  { cod: '01TPS', zona: 'rm' }, { cod: '02SCL', zona: 'rm' }, { cod: '05LP', zona: 'rm' },
];

describe('bloquesPorTipo', () => {
  // 01TPS: urgencia y abastecimiento el mismo día (el caso del pedido). 02SCL: solo urgencia.
  // 05LP: sin carga.
  const p = armarPlanilla([
    mov({ cod: '01TPS', registros: 134, picker: 'Marjorie Arriagada', tipo: 'Abastecimiento' }),
    mov({ cod: '01TPS', registros: 40, tipo: 'Urgencia' }),
    mov({ cod: '01TPS', seccion: 'Hogar', registros: 76, picker: 'Juliette Mendoza', tipo: 'Urgencia' }),
    mov({ cod: '02SCL', registros: 49, picker: 'Simon Sabathier', tipo: 'Urgencia' }),
  ], tiendas);
  const bloques = bloquesPorTipo(p.filas);

  it('la tienda con los dos tipos sale dos veces, la Urgencia primero', () => {
    expect(bloques.map(b => [b.fila.cod, b.tipo])).toEqual([
      ['01TPS', 'Urgencia'], ['01TPS', 'Abastecimiento'], ['02SCL', 'Urgencia'], ['05LP', null]]);
  });

  it('cada bloque lleva solo los movimientos de su tipo', () => {
    expect(bloques[0].fila.celdas.Comida.map(c => c.registros)).toEqual([40]);
    expect(bloques[0].fila.celdas.Hogar.map(c => c.registros)).toEqual([76]);
    expect(bloques[1].fila.celdas.Comida.map(c => c.registros)).toEqual([134]);
    expect(bloques[1].fila.celdas.Hogar).toEqual([]);
  });

  it('las filas de una tienda comparten el fondo (su índice) y solo la primera lleva los agregados', () => {
    expect(bloques.map(b => b.indiceTienda)).toEqual([0, 0, 1, 2]);
    expect(bloques.map(b => b.primero)).toEqual([true, false, true, true]);
    expect(bloques[0].tiposDeLaTienda).toEqual(['Urgencia', 'Abastecimiento']);
  });

  it('una tienda sin carga sale una vez, sin tipo', () => {
    expect(bloques[3]).toMatchObject({ tipo: null, tiposDeLaTienda: [] });
  });

  it('mira solo las secciones de su hoja: urgencia solo en Chocolates no parte la de Seco', () => {
    const conChoc = armarPlanilla([
      mov({ cod: '01TPS', registros: 60, tipo: 'Abastecimiento' }),
      mov({ cod: '01TPS', seccion: 'Chocolates', registros: 11, picker: 'Christian Flores', tipo: 'Urgencia' }),
    ], tiendas.slice(0, 1));
    expect(bloquesPorTipo(conChoc.filas, ['Comida', 'Aseo', 'Hogar']).map(b => b.tipo)).toEqual(['Abastecimiento']);
    expect(bloquesPorTipo(conChoc.filas, ['Chocolates']).map(b => b.tipo)).toEqual(['Urgencia']);
  });

  it('cuenta las tiendas con urgencia, no las filas', () => {
    expect(tiendasConUrgencia(bloques)).toBe(2);
  });
});

describe('auditoresDelBloque', () => {
  const deUrgencia = { nombre: 'Bryan Montecinos', tipo: 'Urgencia' as const };
  const deAbast = { nombre: 'Mildred Rojas', tipo: 'Abastecimiento' as const };
  // Sin tipo: una auditoría guardada antes de que existiera el campo.
  const sinTipo = { nombre: 'Diego Echeverria', tipo: undefined };

  it('con un solo tipo en la tienda van todos, aunque no digan el tipo', () => {
    expect(auditoresDelBloque([deUrgencia, sinTipo], { tipo: 'Urgencia', tiposDeLaTienda: ['Urgencia'], primero: true }))
      .toEqual([deUrgencia, sinTipo]);
  });

  it('con dos tipos, cada uno en la fila del suyo', () => {
    const tipos = ['Urgencia', 'Abastecimiento'] as const;
    expect(auditoresDelBloque([deUrgencia, deAbast], { tipo: 'Urgencia', tiposDeLaTienda: tipos, primero: true }))
      .toEqual([deUrgencia]);
    expect(auditoresDelBloque([deUrgencia, deAbast], { tipo: 'Abastecimiento', tiposDeLaTienda: tipos, primero: false }))
      .toEqual([deAbast]);
  });

  it('el que no calza con ningún tipo de la tienda va en la primera fila, no se pierde', () => {
    const deApertura = { nombre: 'Josué Suazo', tipo: 'Apertura' as const };
    const tipos = ['Urgencia', 'Abastecimiento'] as const;
    expect(auditoresDelBloque([deApertura], { tipo: 'Urgencia', tiposDeLaTienda: tipos, primero: true })).toEqual([deApertura]);
    expect(auditoresDelBloque([deApertura], { tipo: 'Abastecimiento', tiposDeLaTienda: tipos, primero: false })).toEqual([]);
  });
});
