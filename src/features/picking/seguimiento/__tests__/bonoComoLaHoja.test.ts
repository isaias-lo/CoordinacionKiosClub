import { describe, it, expect } from 'vitest';
import {
  diasHabiles, esDelEquipo, esUnMes, mesDe, mesParaPedir, partirPorEquipo, percentil, tablaBono, textoVsAnterior,
  type DiaDeLaHoja, type MarcaDeJefatura,
} from '../bonoComoLaHoja';
import type { PickerStatRow } from '../../picking-types';

// «Días hábiles» de la hoja el 28/12/2026: Navidad feriado, el 24/12 especial (de 8:00 a 14:00 = 6 h de 8,5: vale
// 0,71) y el 31/12 especial todavía sin hora de salida (vale entero).
const DIAS: DiaDeLaHoja[] = [
  { fecha: '2026-12-24', feriado: false, especial: true, vale: 0.71, salida: '14:00' },
  { fecha: '2026-12-25', feriado: true, especial: false, vale: 0, salida: '' },
  { fecha: '2026-12-31', feriado: false, especial: true, vale: null, salida: '' },
  { fecha: '2027-01-01', feriado: true, especial: false, vale: 0, salida: '' },
];

describe('diasHabiles', () => {
  it('24/12 → 31/12 son 4,71, como la hoja: sin Navidad y con el 24 a 0,71', () => {
    expect(diasHabiles('2026-12-24', '2026-12-31', DIAS)).toBe(4.71);
  });

  it('a la fecha del 28/12 van 1,71: el 24 y el 28', () => {
    expect(diasHabiles('2026-12-24', '2026-12-28', DIAS)).toBe(1.71);
  });

  it('enero 2027: 20 días, como dice «Léeme» (130 h)', () => {
    expect(diasHabiles('2027-01-01', '2027-01-31', DIAS)).toBe(20);
  });

  it('un feriado marcado también como especial se resta una sola vez', () => {
    const conLasDos = DIAS.map(d => (d.fecha === '2026-12-25' ? { ...d, especial: true } : d));
    expect(diasHabiles('2026-12-24', '2026-12-31', conLasDos)).toBe(4.71);
  });

  it('un período al revés o vacío no tiene días', () => {
    expect(diasHabiles('2026-12-31', '2026-12-24', DIAS)).toBe(0);
    expect(diasHabiles('', '2026-12-24', DIAS)).toBe(0);
  });
});

describe('mesDe y percentil', () => {
  it('el mes calendario de una fecha', () => {
    expect(mesDe('2027-02-10')).toEqual({ desde: '2027-02-01', hasta: '2027-02-28' });
    expect(mesDe('2026-12-30')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
  });

  it('PERCENTILE de Sheets interpola; vacío da 0 como el IFERROR', () => {
    expect(percentil([5, 1, 3, 2, 4], 0.2)).toBeCloseTo(1.8);
    expect(percentil([100], 0.2)).toBe(100);
    expect(percentil([], 0.2)).toBe(0);
  });
});

const fila = (name: string, unidadesHoja: number, horas: number): PickerStatRow => ({
  name, ops: 10, totalMinutes: horas * 60, avgMinutesPerOp: 0, units: 0, lineCount: 0, avgSecondsPerLine: 0, cph: 0,
  unidadesHoja,
});
const MARCAS: MarcaDeJefatura[] = [
  { persona: 'Cristobal Labra', indefinido: 'Sí', terminaMes: 'Sí', bloque: '' },
  { persona: 'Rafael Von Dem Bussche', indefinido: 'Sí', terminaMes: 'Sí', bloque: '' },
  { persona: 'Joe Idrovo', indefinido: 'Sí', terminaMes: 'Sí', bloque: '' },
];
const BASE = {
  marcas: MARCAS, dias: DIAS, desde: '2026-12-24', hasta: '2026-12-31', hoy: '2026-12-28',
  porEspecialidad: {
    seco: [fila('Cristobal Labra', 2461, 9.7), fila('Rafael Von Dem Bussche', 409, 5.18), fila('Tanya Molina', 134, 1.97)],
    congelados: [fila('Joe Idrovo', 2156, 7.27)],
    chocolates: [fila('Tanya Molina', 0, 0.5)],
  },
};

describe('tablaBono', () => {
  const t = tablaBono(BASE);
  const de = (p: string) => t.filas.find(f => f.persona === p)!;

  it('la meta es 6,5 × días hábiles, y a la fecha lo que ya corresponde a hoy', () => {
    expect(t.meta).toBeCloseTo(30.615);
    expect(t.metaALaFecha).toBeCloseTo(11.115);
  });

  it('el bloque: quien hizo más horas de Congelados que de Seco va a «Congelados- Chocolate»', () => {
    expect(de('Joe Idrovo').bloque).toBe('Congelados- Chocolate');
    expect(de('Tanya Molina').bloque).toBe('Seco');
  });

  it('lo que escribió la jefatura en el bloque manda', () => {
    const m = tablaBono({ ...BASE, marcas: [...MARCAS, { persona: 'Tanya Molina', indefinido: '', terminaMes: '',
      bloque: 'Congelados- Chocolate' }] });
    expect(m.filas.find(f => f.persona === 'Tanya Molina')?.bloque).toBe('Congelados- Chocolate');
  });

  it('una persona con dos áreas suma las dos, como «Todo»', () => {
    expect(de('Tanya Molina').horas).toBeCloseTo(2.47);
  });

  it('objetivo = promedio de los CPH de Seco; factor de ritmo entre 0,75 y 10', () => {
    const cphs = [2461 / 9.7, 409 / 5.18, 134 / 2.47];
    expect(t.objetivo).toBeCloseTo(cphs.reduce((a, b) => a + b) / 3);
    expect(de('Rafael Von Dem Bussche').factorRitmo).toBe(0.75);
    expect(de('Rafael Von Dem Bussche').avisos).toContain('ritmo-al-piso');
  });

  it('cumplimiento con tope 100 % y factor de horas 0,4 + 0,6 × cumplimiento', () => {
    const c = de('Cristobal Labra');
    expect(c.cumplimiento).toBeCloseTo(9.7 / 30.615);
    expect(c.factorHoras).toBeCloseTo(0.4 + 0.6 * (9.7 / 30.615));
    expect(c.aLaFecha).toBeCloseTo(9.7 / 11.115);
  });

  it('el mínimo es el percentil 20 de Seco que termina el mes; Congelados- Chocolate siempre cumple', () => {
    expect(t.minimo).toBeCloseTo(percentil([2461, 409], 0.2));
    expect(de('Rafael Von Dem Bussche').cumpleMinimo).toBe(false);
    expect(de('Joe Idrovo').cumpleMinimo).toBe(true);
  });

  it('sin nadie con «Termina mes», el mínimo da 0 y se dice; los sin marcar se listan', () => {
    const s = tablaBono({ ...BASE, marcas: [] });
    expect(s.minimo).toBe(0);
    expect(s.sinTerminaMes).toBe(true);
    expect(s.sinMarcar).toHaveLength(4);
    expect(t.sinMarcar).toEqual(['Tanya Molina']);
  });

  it('pocas horas en el período se avisa; ordenadas por unidades como la hoja', () => {
    expect(de('Tanya Molina').avisos).toContain('pocas-horas');
    expect(t.filas.map(f => f.persona)).toEqual(['Cristobal Labra', 'Joe Idrovo', 'Rafael Von Dem Bussche', 'Tanya Molina']);
  });

  it('el CPH anterior sale de las filas del período anterior, si las hay', () => {
    const a = tablaBono({ ...BASE, porEspecialidadAnterior: { seco: [fila('Cristobal Labra', 1000, 10)] } });
    expect(a.filas.find(f => f.persona === 'Cristobal Labra')?.cphAnterior).toBe(100);
    expect(a.filas.find(f => f.persona === 'Joe Idrovo')?.cphAnterior).toBeNull();
  });
});

describe('esUnMes y mesParaPedir', () => {
  it('«Este mes» (del 1 a hoy) y un mes entero son un mes; una semana o un mes a medias, no', () => {
    expect(esUnMes('2026-12-01', '2026-12-30', '2026-12-30')).toBe(true);
    expect(esUnMes('2026-11-01', '2026-11-30', '2026-12-30')).toBe(true);
    expect(esUnMes('2026-12-28', '2026-12-30', '2026-12-30')).toBe(false);
    expect(esUnMes('2026-11-01', '2026-11-20', '2026-12-30')).toBe(false);
  });

  it('pide el mes hasta hoy si está en curso, y entero si ya pasó', () => {
    expect(mesParaPedir('2026-12-29', '2026-12-30')).toEqual({ desde: '2026-12-01', hasta: '2026-12-30' });
    expect(mesParaPedir('2026-11-10', '2026-12-30')).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
  });
});

describe('solo el equipo en lo impreso (30/12/2026)', () => {
  it('del equipo es quien tiene «Sí» con tilde en Indefinido o en Termina mes', () => {
    expect(esDelEquipo({ indefinido: 'Sí', terminaMes: 'Sí' })).toBe(true);
    // Contrato a plazo: Indefinido «No», Termina mes «Sí».
    expect(esDelEquipo({ indefinido: 'No', terminaMes: 'Sí' })).toBe(true);
    expect(esDelEquipo({ indefinido: 'Sí', terminaMes: 'No' })).toBe(true);
    expect(esDelEquipo({ indefinido: '', terminaMes: '' })).toBe(false);
    expect(esDelEquipo({ indefinido: 'No', terminaMes: 'No' })).toBe(false);
    // Sin tilde no cuenta, igual que en las fórmulas de la hoja.
    expect(esDelEquipo({ indefinido: 'Si', terminaMes: 'Si' })).toBe(false);
  });

  it('los sin marca quedan fuera, en el orden de la tabla; las cuentas no cambian', () => {
    const t = tablaBono(BASE);
    expect(t.conEquipo).toBe(true);
    const { equipo, fuera } = partirPorEquipo(t);
    expect(equipo.map(f => f.persona)).toEqual(['Cristobal Labra', 'Joe Idrovo', 'Rafael Von Dem Bussche']);
    expect(fuera.map(f => f.persona)).toEqual(['Tanya Molina']);
    // El objetivo sigue contando a Tanya, que es de Seco y no está marcada: es solo qué se muestra.
    expect(t.objetivo).toBeCloseTo((2461 / 9.7 + 409 / 5.18 + 134 / 2.47) / 3);
  });

  it('mientras nadie tenga una marca, el equipo es todos', () => {
    const t = tablaBono({ ...BASE, marcas: [] });
    expect(t.conEquipo).toBe(false);
    expect(partirPorEquipo(t).equipo).toHaveLength(4);
    expect(partirPorEquipo(t).fuera).toEqual([]);
  });

  it('la flecha contra el período anterior, en texto', () => {
    expect(textoVsAnterior({ cph: 112, cphAnterior: 100 })).toBe('▲ 12 %');
    expect(textoVsAnterior({ cph: 80, cphAnterior: 100 })).toBe('▼ 20 %');
    expect(textoVsAnterior({ cph: 100.2, cphAnterior: 100 })).toBe('= igual');
    expect(textoVsAnterior({ cph: 100, cphAnterior: null })).toBe('—');
    expect(textoVsAnterior({ cph: 0, cphAnterior: 100 })).toBe('—');
  });
});

describe('para la hoja impresa: pedidos, SKU y Auditoría (31/12/2026)', () => {
  const conOps = (name: string, u: number, h: number, ops: number, sku: number): PickerStatRow => ({ ...fila(name, u, h), ops, lineCount: sku });
  it('pedidos y SKU suman las áreas de cada persona; las cuentas no cambian', () => {
    const t = tablaBono({ ...BASE, porEspecialidad: {
      seco: [conOps('Tanya Molina', 134, 1.97, 3, 120)], chocolates: [conOps('Tanya Molina', 0, 0.5, 1, 9)],
      congelados: [conOps('Joe Idrovo', 2156, 7.27, 20, 600)] } });
    const tanya = t.filas.find(f => f.persona === 'Tanya Molina')!;
    expect([tanya.pedidos, tanya.sku]).toEqual([4, 129]);
    expect(tanya.horas).toBeCloseTo(2.47);
  });

  it('Auditoría sale de la columna T; sin marca, nadie', () => {
    const t = tablaBono({ ...BASE, marcas: [...MARCAS.slice(0, 2), { ...MARCAS[2], auditoria: 'Sí' }] });
    expect(t.filas.find(f => f.persona === 'Joe Idrovo')?.deAuditoria).toBe(true);
    expect(tablaBono(BASE).filas.some(f => f.deAuditoria)).toBe(false);
  });
});

describe('el recuadro de la hoja impresa: Seco, Chocolate o Congelados (31/12/2026)', () => {
  it('en el bloque «Congelados- Chocolate», el área con más horas; el bloque no cambia', () => {
    const t = tablaBono(BASE);
    expect(t.filas.find(f => f.persona === 'Joe Idrovo')).toMatchObject({ bloque: 'Congelados- Chocolate', areaImpresa: 'Congelados' });
    expect(t.filas.find(f => f.persona === 'Tanya Molina')?.areaImpresa).toBe('Seco');
    const mixta = tablaBono({ ...BASE, porEspecialidad: { chocolates: [fila('Christian Flores', 800, 5)], congelados: [fila('Christian Flores', 600, 3)] } });
    expect(mixta.filas[0]).toMatchObject({ bloque: 'Congelados- Chocolate', areaImpresa: 'Chocolate', unidades: 1400 });
  });
});
