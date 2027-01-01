import { describe, it, expect } from 'vitest';
import { anchoBarra, datosDeTarjeta } from '../tarjetaEstadisticas';
import { notasDeCelda } from '../notasDeCelda';
import type { PickerStatRow } from '../../picking-types';

// Una fila de noviembre de 2026 (las cifras de la maqueta del 04/12): 71,9 SKU/h, 970 u/h (227 como la hoja),
// 79 operaciones, 73,8 h de reloj y 94,7 en la hoja del bono.
const fila = (p: Partial<PickerStatRow> = {}): PickerStatRow => ({
  name: 'Picker de noviembre', ops: 79, units: 71630, lineCount: 5307, totalMinutes: 4428,
  avgMinutesPerOp: 56, avgSecondsPerLine: 50, cph: 970, lph: 71.9, cphHoja: 227, unidadesHoja: 16721,
  totalMinutesSumados: 5682, tandasSolapadas: 12, ...p,
});

describe('anchoBarra: el largo de la barra de SKU por hora', () => {
  it('es la proporción contra el mayor de los que tienen puesto', () => {
    expect(anchoBarra(71.9, 71.9)).toBe(100);
    expect(anchoBarra(35.95, 71.9)).toBe(50);
  });

  it('nunca menos de 2 %, para que se vea que la barra está', () => {
    expect(anchoBarra(0.5, 71.9)).toBe(2);
  });

  it('nunca más de 100 %', () => {
    expect(anchoBarra(80, 71.9)).toBe(100);
  });

  it('sin un máximo no hay barra', () => {
    expect(anchoBarra(50, 0)).toBe(0);
  });
});

describe('datosDeTarjeta: lo que dice la tarjeta de una persona en el teléfono', () => {
  it('trae el SKU por hora como la tabla (entero), el ritmo por SKU y las tres cifras de abajo', () => {
    const d = datosDeTarjeta(fila(), true, 71.9);
    expect(d.skuPorHora).toBe('72');
    expect(d.porSku).toBe('0:50');
    expect(d.uh).toBe('970');
    expect(d.ops).toBe('79');
    expect(d.horas).toBe('73,8');
  });

  it('lleva en ámbar lo mismo que la tabla: como la hoja bajo U/h y Tiempo Picking bajo las horas', () => {
    const r = fila();
    const d = datosDeTarjeta(r, true, 71.9);
    expect(d.notasUh.map(n => n.texto)).toEqual(['como la hoja 227']);
    expect(d.notasHoras.map(n => n.texto)).toEqual(['Tiempo Picking 94,7']);
    expect(d.notasUh).toEqual(notasDeCelda('cph', r));
    expect(d.notasHoras).toEqual(notasDeCelda('totalMinutes', r));
  });

  it('con puesto lleva barra, medida contra el mayor', () => {
    expect(datosDeTarjeta(fila({ lph: 61.3 }), true, 71.9).barra).toBe(85);
  });

  it('sin puesto no lleva barra, como en la tabla', () => {
    expect(datosDeTarjeta(fila(), false, 71.9).barra).toBeNull();
  });

  it('sin nadie con puesto (máximo 0) tampoco lleva barra', () => {
    expect(datosDeTarjeta(fila(), true, 0).barra).toBeNull();
  });

  it('una fila guardada sin `lph` saca el SKU por hora del tiempo por SKU', () => {
    expect(datosDeTarjeta(fila({ lph: undefined, avgSecondsPerLine: 50 }), true, 72).skuPorHora).toBe('72');
  });

  it('sin ritmo medido dice «—» y no un cero creíble', () => {
    const d = datosDeTarjeta(fila({ lph: 0, avgSecondsPerLine: 0, totalMinutes: 0, totalMinutesSumados: 0 }), false, 71.9);
    expect(d.skuPorHora).toBe('—');
    expect(d.porSku).toBe('—');
    expect(d.horas).toBe('—');
    expect(d.notasHoras).toEqual([]);
  });
});
