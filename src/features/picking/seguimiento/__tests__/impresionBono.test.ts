import { describe, it, expect } from 'vitest';
import { htmlDelBono } from '../impresionBono';
import { tablaBono, type MarcaDeJefatura } from '../bonoComoLaHoja';
import type { PickerStatRow } from '../../picking-types';

const fila = (name: string, unidadesHoja: number, horas: number): PickerStatRow => ({
  name, ops: 10, totalMinutes: horas * 60, avgMinutesPerOp: 0, units: 0, lineCount: 0, avgSecondsPerLine: 0, cph: 0,
  unidadesHoja,
});
const MARCAS: MarcaDeJefatura[] = [
  { persona: 'Cristobal Labra', indefinido: 'Sí', terminaMes: 'Sí', bloque: '' },
  // A plazo: no es indefinido, pero termina el mes.
  { persona: 'Rafael Von Dem Bussche', indefinido: 'No', terminaMes: 'Sí', bloque: '' },
  { persona: 'Joe Idrovo', indefinido: 'Sí', terminaMes: 'Sí', bloque: '' },
];
const ENTRADA = {
  marcas: MARCAS, dias: [], desde: '2026-12-01', hasta: '2026-12-31', hoy: '2026-12-30',
  porEspecialidad: {
    seco: [fila('Cristobal Labra', 2461, 9.7), fila('Rafael Von Dem Bussche', 409, 5.18), fila('Tanya <Molina> (Apoyo)', 134, 1.97)],
    congelados: [fila('Joe Idrovo', 2156, 7.27)],
  },
};
const hoja = (marcas = MARCAS) => htmlDelBono({
  tabla: tablaBono({ ...ENTRADA, marcas }), mes: 'diciembre 2026', desde: '2026-12-01', hasta: '2026-12-31', generado: '30/12 18:40',
});

describe('htmlDelBono', () => {
  it('imprime solo el equipo, con los dos bloques', () => {
    const h = hoja();
    expect(h).toContain('Cristobal Labra');
    expect(h).toContain('Rafael Von Dem Bussche');
    expect(h).toContain('Joe Idrovo');
    expect(h).not.toContain('Molina');
    expect(h).toContain('Bloque principal · Seco');
    expect(h).toContain('Congelados- Chocolate');
  });

  it('dice cuántos quedan fuera y dónde están sus números', () => {
    expect(hoja()).toContain('1 persona queda fuera de esta hoja');
    expect(hoja()).toContain('«Todo» del respaldo');
  });

  it('sin puntos ni monto, como la pantalla', () => {
    const h = hoja();
    expect(h).not.toContain('Bono propuesto');
    expect(h).not.toContain('Puntos');
    expect(h).not.toMatch(/\$\s?\d/);
  });

  it('mientras nadie esté marcado salen todos, y lo dice; los nombres van escapados', () => {
    const h = hoja([]);
    expect(h).toContain('Nadie tiene todavía «Sí»');
    expect(h).toContain('Tanya &lt;Molina&gt;');
    expect(h).not.toContain('<Molina>');
  });

  it('el título, el período y las reglas de arriba', () => {
    const h = hoja();
    expect(h).toContain('<h1>Bono · diciembre 2026</h1>');
    expect(h).toContain('01/12 → 31/12');
    expect(h).toContain('Objetivo CPH:');
    expect(h).toContain('3 personas');
  });
});
