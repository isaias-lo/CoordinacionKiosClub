import { describe, it, expect } from 'vitest';
import { flechaDelBono, horasPorPersona } from '../flechaBono';
import { comparables } from '../tendencia';
import type { PickerStatRow } from '../../picking-types';

const base = { cph: 112, horas: 40, cphAnterior: 100, horasAnterior: 38, impedimento: null };

describe('flechaDelBono', () => {
  it('sube o baja desde 5 %, como en Rendimiento', () => {
    expect(flechaDelBono(base)).toEqual({ direccion: 'sube', texto: '▲ 12 %' });
    expect(flechaDelBono({ ...base, cph: 80 })).toEqual({ direccion: 'baja', texto: '▼ 20 %' });
    expect(flechaDelBono({ ...base, cph: 105 }).texto).toBe('▲ 5 %');
  });

  it('menos de 5 % es igual: antes 2 % ya era una flecha', () => {
    expect(flechaDelBono({ ...base, cph: 102 })).toEqual({ direccion: 'igual', texto: '= igual' });
    expect(flechaDelBono({ ...base, cph: 95.5 }).direccion).toBe('igual');
  });

  it('con menos de 5 h en cualquiera de los dos no hay flecha, y dice por qué', () => {
    // El caso visto en pantalla: «▲ 344 %» con 0,1 h.
    expect(flechaDelBono({ ...base, cph: 444, horas: 0.1 })).toEqual({ direccion: 'sin-datos', texto: '—', motivo: 'menos de 5 h ahora' });
    expect(flechaDelBono({ ...base, horasAnterior: 4.9 }).motivo).toBe('menos de 5 h antes');
    expect(flechaDelBono({ ...base, horas: 5, horasAnterior: 5 }).direccion).toBe('sube');
  });

  it('sin período anterior, sin horas antes o sin CPH, un guion con su motivo', () => {
    expect(flechaDelBono({ ...base, cphAnterior: null, horasAnterior: undefined }).motivo).toBe('sin horas antes');
    expect(flechaDelBono({ ...base, impedimento: 'no llegó el anterior' }).motivo).toBe('no llegó el anterior');
    expect(flechaDelBono({ ...base, cphAnterior: 0 }).motivo).toBe('sin CPH para comparar');
  });
});

describe('horasPorPersona', () => {
  const fila = (name: string, totalMinutes: number) => ({ name, totalMinutes } as PickerStatRow);
  it('suma las áreas de cada persona, sin distinguir tildes ni «(Apoyo)»', () => {
    const m = horasPorPersona({ seco: [fila('Persona Única', 120)], congelados: [fila('Persona Unica (Apoyo)', 60)] });
    expect([...m]).toEqual([['persona unica', 3]]);
  });
  it('sin período anterior, vacío', () => {
    expect(horasPorPersona(null).size).toBe(0);
  });
});

describe('comparables: el SKU y las unidades se contaron igual en los dos períodos', () => {
  const con = [{ unidadesHoja: 10 }], sin = [{}];
  it('si las líneas llegaron en uno solo, no se comparan', () => {
    expect(comparables(con, sin)).toBe(false);
    expect(comparables(sin, con)).toBe(false);
  });
  it('en los dos o en ninguno, sí; y un período sin trabajo no lo impide', () => {
    expect(comparables(con, con)).toBe(true);
    expect(comparables(sin, sin)).toBe(true);
    expect(comparables(con, [])).toBe(true);
  });
});
