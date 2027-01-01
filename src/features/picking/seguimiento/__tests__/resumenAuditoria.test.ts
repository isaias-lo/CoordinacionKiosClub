import { describe, it, expect } from 'vitest';
import { minutosDe, minutosDeLaUnion, paraResumen, pasaDelMaximo, resumenDeAuditorias, type AuditoriaParaResumen } from '../resumenAuditoria';

// Auditorías reales del 11/12/2026 en 65POF (apertura del 10/12). Marcas de Odoo en UTC.
const a = (ref: string, persona: string, inicio: string | null, fin: string, lineas: number, movimiento: string): AuditoriaParaResumen =>
  ({ ref, persona, cuenta: 'Inventario', inicio, fin, lineas, cod: '65POF', movimiento, diaOrigen: '2026-12-10' });
const BRYAN = [
  a('160074', 'Bryan Montecinos', '2026-12-11 12:50:00', '2026-12-11 14:05:32', 100, 'Comida 2'),
  a('160101', 'Bryan Montecinos', '2026-12-11 17:53:10', '2026-12-11 18:35:45', 68, 'Chocolates 2'),
  a('160102', 'Bryan Montecinos', '2026-12-11 17:53:10', '2026-12-11 18:35:45', 68, 'Chocolates 1'),
];

describe('minutosDe', () => {
  it('de la asignación a la validación', () => {
    expect(minutosDe('2026-12-11 12:21:30', '2026-12-11 13:22:32')).toBe(61);
  });
  it('sin inicio, al revés o de 10 horas o más no se mide', () => {
    expect(minutosDe(null, '2026-12-11 13:22:32')).toBeNull();
    expect(minutosDe('2026-12-11 14:00:00', '2026-12-11 13:00:00')).toBeNull();
    expect(minutosDe('2026-12-11 01:00:00', '2026-12-11 11:00:00')).toBeNull();
  });
});

describe('minutosDeLaUnion', () => {
  it('lo simultáneo cuenta una vez', () => {
    const t = (h: number) => h * 3_600_000;
    expect(minutosDeLaUnion([[t(1), t(2)], [t(1), t(2)], [t(3), t(3.5)]])).toBe(90);
  });
  it('lo que se pisa en parte se junta', () => {
    const t = (h: number) => h * 3_600_000;
    expect(minutosDeLaUnion([[t(1), t(2)], [t(1.5), t(3)]])).toBe(120);
    expect(minutosDeLaUnion([])).toBe(0);
  });
});

describe('resumenDeAuditorias', () => {
  const r = resumenDeAuditorias([
    ...BRYAN,
    a('159927', 'Diego Echeverria', '2026-12-11 12:21:30', '2026-12-11 13:22:32', 98, 'Comida 1'),
    a('X', 'Juliette Mendoza', null, '2026-12-03 15:00:00', 119, 'Hogar'),
  ]);

  it('Bryan Montecinos: Chocolates 1 y 2 en la misma tanda cuentan una vez en el tiempo', () => {
    const bryan = r.personas.find(p => p.persona === 'Bryan Montecinos');
    expect(bryan).toMatchObject({ auditorias: 3, lineas: 236, minutos: 118, promedio: 54, lineasPorHora: 120 });
  });

  it('el detalle va en orden, con el día de Chile en que se validó', () => {
    const bryan = r.personas.find(p => p.persona === 'Bryan Montecinos');
    expect(bryan?.detalle.map(d => [d.movimiento, d.dia, d.minutos])).toEqual([
      ['Comida 2', '2026-12-11', 76], ['Chocolates 2', '2026-12-11', 43], ['Chocolates 1', '2026-12-11', 43],
    ]);
  });

  it('una sin hora de inicio cuenta en auditorías y líneas, no en tiempo', () => {
    expect(r.personas.find(p => p.persona === 'Juliette Mendoza'))
      .toMatchObject({ auditorias: 1, lineas: 119, minutos: 0, promedio: null, lineasPorHora: null });
  });

  it('los totales y el orden: de la que más auditó a la que menos', () => {
    expect(r).toMatchObject({ auditorias: 5, lineas: 453, minutos: 179 });
    expect(r.personas.map(p => p.persona)).toEqual(['Bryan Montecinos', 'Juliette Mendoza', 'Diego Echeverria']);
    // Las líneas por hora salen solo de lo medible: 334 líneas en 179 minutos.
    expect(r.lineasPorHora).toBe(112);
  });
});

describe('paraResumen', () => {
  const fila = {
    ref: '99REC/DT/160074', origin: 'AUDITORIA Abastecimiento Apertura Comida 2 - 65POF 10/12/2026', cuenta: 'Inventario',
    asignadoEn: '2026-12-11 12:50:00', validadoEn: '2026-12-11 14:05:32', lineas: 100, toLocation: '65POF/Entrada', partner: '',
  };
  const nombre = (c: string) => (c === 'Inventario' ? 'Bryan Montecinos' : c);

  it('tienda, movimiento, día del origen y el nombre de la cuenta', () => {
    expect(paraResumen(fila, nombre, () => null)).toMatchObject({
      cod: '65POF', movimiento: 'Comida 2', diaOrigen: '2026-12-10', persona: 'Bryan Montecinos', lineas: 100,
    });
  });

  it('lo corregido en «¿Quién auditó?» manda, con la llave del día de los movimientos', () => {
    const r = paraResumen(fila, nombre, k => (k.dia === '2026-12-10' && k.cod === '65POF' && k.seccion === 'Comida'
      && k.cuenta === 'Inventario' ? 'Mildred Pérez' : null));
    expect(r.persona).toBe('Mildred Pérez');
  });
});

describe('pasaDelMaximo', () => {
  it('corta donde corta el servidor: más de 62 días entre la primera fecha y la última', () => {
    expect(pasaDelMaximo('2026-10-01', '2026-12-02')).toBe(false); // 62
    expect(pasaDelMaximo('2026-10-01', '2026-12-03')).toBe(true);  // 63
    expect(pasaDelMaximo('2026-12-31', '2026-12-31')).toBe(false);
  });
  it('un período que cruza el cambio de hora cuenta igual', () => {
    expect(pasaDelMaximo('2026-08-01', '2026-10-02')).toBe(false);
  });
});
