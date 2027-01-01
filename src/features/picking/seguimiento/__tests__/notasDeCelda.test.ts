import { describe, it, expect } from 'vitest';
import { notasDeCelda } from '../notasDeCelda';
import type { PickerStatRow } from '../../picking-types';

// Una fila de noviembre de 2026 (las cifras de la maqueta del 04/12): 73,8 h de reloj y 94,7 en la hoja del bono.
const fila = (p: Partial<PickerStatRow> = {}): PickerStatRow => ({
  name: 'Picker de noviembre', ops: 79, units: 71630, lineCount: 5307, totalMinutes: 4428,
  avgMinutesPerOp: 56, avgSecondsPerLine: 50, cph: 970, lph: 71.9, ...p,
});

describe('notasDeCelda: lo que va en ámbar debajo de un número', () => {
  it('bajo las horas, «Tiempo Picking» cuando la hoja del bono cuenta más de 10 % de más', () => {
    const n = notasDeCelda('totalMinutes', fila({ totalMinutesSumados: 5682, tandasSolapadas: 12 }));
    expect(n.map(x => x.texto)).toEqual(['Tiempo Picking 94,7']);
    expect(n[0].titulo).toContain('94,7');
  });

  it('bajo las horas, nada cuando la hoja y el reloj casi coinciden (el 80 % de la gente)', () => {
    expect(notasDeCelda('totalMinutes', fila({ totalMinutesSumados: 4600 }))).toEqual([]);
  });

  it('bajo las horas, nada en una fila guardada antes del #816, que no trae los minutos sumados', () => {
    expect(notasDeCelda('totalMinutes', fila())).toEqual([]);
  });

  it('bajo las unidades, «como la hoja» siempre que venga, aunque sea 0', () => {
    expect(notasDeCelda('units', fila({ unidadesHoja: 16721 })).map(x => x.texto)).toEqual(['como la hoja 16.721']);
    expect(notasDeCelda('units', fila({ unidadesHoja: 0 })).map(x => x.texto)).toEqual(['como la hoja 0']);
    expect(notasDeCelda('units', fila())).toEqual([]);
  });

  it('bajo U/h, «como la hoja» solo si es mayor que cero', () => {
    expect(notasDeCelda('cph', fila({ cphHoja: 227 })).map(x => x.texto)).toEqual(['como la hoja 227']);
    expect(notasDeCelda('cph', fila({ cphHoja: 0 }))).toEqual([]);
    expect(notasDeCelda('cph', fila())).toEqual([]);
  });

  it('bajo U/h NO van las horas de la hoja (desde el 27/12/2026)', () => {
    expect(notasDeCelda('cph', fila({ totalMinutesSumados: 5682 }))).toEqual([]);
  });

  it('las demás columnas no llevan notas', () => {
    const r = fila({ totalMinutesSumados: 5682, unidadesHoja: 16721, cphHoja: 227 });
    expect(notasDeCelda('ops', r)).toEqual([]);
    expect(notasDeCelda('lph', r)).toEqual([]);
  });
});
