import { describe, it, expect } from 'vitest';
import { calidadDeLosDatos } from '../calidadDeLosDatos';
import type { PickerStatRow } from '../../picking-types';

const fila = (o: Partial<PickerStatRow>): PickerStatRow => ({ name: 'X', ops: 0, totalMinutes: 0, avgMinutesPerOp: 0, ...o } as PickerStatRow);

// La revisión del 09/12/2026 (datos del 01 al 09/12): registro de olas 82,1%, única persona en la cuenta 8,5%,
// repartido 4,5%, día vecino 2,5%, anotado 2,4%. Repartido entre dos personas para la prueba.
const diciembre = [
  fila({ name: 'Diego Echeverría', ops: 600, cuentas: ['Pickers 4'], atribucion: { registro: 500, 'misma-cuenta': 50, 'dia-vecino': 15, anotado: 14 } }),
  fila({ name: 'Valentina Conejera', ops: 400, cuentas: ['Pickers 13'], atribucion: { registro: 321, 'misma-cuenta': 35, repartido: 45, 'dia-vecino': 10, anotado: 10 } }),
];

describe('calidadDeLosDatos', () => {
  it('con hora y persona segura sobre lo que se espera: todo en verde', () => {
    const items = calidadDeLosDatos(diciembre, 80, true);
    expect(items.map(i => [i.texto, i.tono])).toEqual([
      ['92% de las operaciones con hora', 'ok'],
      ['93% con la persona segura', 'ok'],
      ['Ninguna cuenta con dos personas', 'ok'],
      ['Registro de olas leído', 'ok'],
    ]);
  });

  it('con muchas operaciones sin hora, en ámbar', () => {
    expect(calidadDeLosDatos(diciembre, 300, true)[0]).toMatchObject({ texto: '70% de las operaciones con hora', tono: 'aviso' });
  });

  it('una cuenta que usaron dos personas se avisa, y la ayuda dice quiénes', () => {
    const compartida = [...diciembre, fila({ name: 'Diego Farr', ops: 50, cuentas: ['Pickers 13'] })];
    const item = calidadDeLosDatos(compartida, 0, undefined).find(i => i.texto.includes('dos personas'));
    expect(item).toEqual({ texto: '1 cuenta con dos personas', tono: 'aviso', ayuda: 'Pickers 13: Diego Farr, Valentina Conejera' });
  });

  it('sin la hoja de olas se avisa; sin el dato, no se dice nada', () => {
    expect(calidadDeLosDatos(diciembre, 0, false).at(-1)).toMatchObject({ texto: 'La hoja de olas no respondió', tono: 'aviso' });
    expect(calidadDeLosDatos(diciembre, 0, undefined).some(i => i.texto.includes('olas'))).toBe(false);
  });

  it('un cache viejo sin cuentas ni atribución no inventa porcentajes', () => {
    expect(calidadDeLosDatos([fila({ name: 'A', ops: 10 })], 0, undefined)).toEqual([
      { texto: '100% de las operaciones con hora', tono: 'ok', ayuda: expect.any(String) },
    ]);
  });

  it('las operaciones sin responsable se dicen cuando hay, y no con cero (31/12/2026)', () => {
    expect(calidadDeLosDatos(diciembre, 0, true, 3).find(i => i.texto.includes('responsable')))
      .toMatchObject({ texto: '3 operaciones sin responsable', tono: 'aviso' });
    expect(calidadDeLosDatos(diciembre, 0, true, 1).some(i => i.texto === '1 operación sin responsable')).toBe(true);
    expect(calidadDeLosDatos(diciembre, 0, true, 0).some(i => i.texto.includes('responsable'))).toBe(false);
  });

  it('sin operaciones no hay nada que medir', () => {
    expect(calidadDeLosDatos([], 0, undefined)).toEqual([]);
  });
});
