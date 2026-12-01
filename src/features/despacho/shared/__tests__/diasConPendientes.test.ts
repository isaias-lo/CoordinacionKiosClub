import { describe, it, expect } from 'vitest';
import {
  pendientesPorDia, opcionesDeDia, textoConteo, avisoPendientes, inicioDeVentana,
  type SlotParaPendientes,
} from '../diasConPendientes';

const HOY = '2026-12-01';
const AYER = '2026-11-30';
const RM = new Set(['02SCL', '21NUC', '11ILC']);
const esRM = (c: string) => RM.has(c);

function slot(p: Partial<SlotParaPendientes>): SlotParaPendientes {
  return { date: AYER, store_cod: '02SCL', tipo: 'P', peso_kg: null, is_active: true, ...p };
}

describe('pendientesPorDia', () => {
  it('cuenta P, B y CH sin peso y las tiendas distintas', () => {
    const r = pendientesPorDia([
      slot({}), slot({}), slot({ tipo: 'B', store_cod: '21NUC' }), slot({ tipo: 'CH' }),
    ], esRM);
    expect(r).toEqual([{ dia: AYER, conteo: { P: 2, B: 1, CH: 1, total: 4, tiendas: 2 } }]);
  });

  it('lo pesado, lo inactivo y lo de otra bodega no cuenta', () => {
    const r = pendientesPorDia([
      slot({ peso_kg: 150 }),
      slot({ peso_kg: 0 }),            // pesado en cero sigue siendo pesado
      slot({ is_active: false }),
      slot({ store_cod: '60PBL' }),    // Nacional, no es de esta bodega
      slot({ store_cod: null }),
    ], esRM);
    expect(r).toEqual([]);
  });

  it('congelados no cuenta: se pesa en su pestaña', () => {
    const r = pendientesPorDia([
      slot({ tipo: 'CC' }), slot({ tipo: 'CN' }),
      slot({ tipo: 'B', section: 'congelados' }),
      slot({ tipo: 'B', contenido: 'congelados' }),
    ], esRM);
    expect(r).toEqual([]);
  });

  it('ordena del día más reciente al más viejo', () => {
    const r = pendientesPorDia([
      slot({ date: '2026-11-27' }), slot({ date: AYER }), slot({ date: '2026-11-28' }),
    ], esRM);
    expect(r.map(d => d.dia)).toEqual([AYER, '2026-11-28', '2026-11-27']);
  });

  it('acepta el tipo en minúscula', () => {
    expect(pendientesPorDia([slot({ tipo: 'ch' })], esRM)[0].conteo.CH).toBe(1);
  });
});

describe('opcionesDeDia', () => {
  const pend = pendientesPorDia([
    slot({ date: AYER }), slot({ date: '2026-11-28', tipo: 'B' }),
    slot({ date: '2026-11-20' }),   // fuera de la ventana de 7 días
    slot({ date: '2026-12-02' }),   // futuro: nunca
    slot({ date: HOY }),            // hoy va siempre, sin conteo
  ], esRM);

  it('hoy primero; después los pasados con pendientes dentro de la ventana', () => {
    const r = opcionesDeDia(HOY, HOY, pend);
    expect(r.map(o => o.dia)).toEqual([HOY, AYER, '2026-11-28']);
    expect(r[0]).toMatchObject({ esHoy: true, actual: true, conteo: null });
    expect(r[1]).toMatchObject({ esHoy: false, actual: false });
    expect(r[1].conteo?.P).toBe(1);
  });

  it('sin pendientes, solo hoy', () => {
    expect(opcionesDeDia(HOY, HOY, []).map(o => o.dia)).toEqual([HOY]);
  });

  it('marca el día que se está trabajando', () => {
    const r = opcionesDeDia(HOY, AYER, pend);
    expect(r.find(o => o.dia === AYER)?.actual).toBe(true);
    expect(r[0].actual).toBe(false);
  });

  it('el día actual aparece aunque ya no le quede nada', () => {
    const r = opcionesDeDia(HOY, '2026-11-29', pend);
    expect(r.map(o => o.dia)).toEqual([HOY, AYER, '2026-11-29', '2026-11-28']);
    expect(r.find(o => o.dia === '2026-11-29')).toMatchObject({ actual: true, conteo: null });
  });
});

describe('textoConteo', () => {
  it('solo lo que hay', () => {
    expect(textoConteo({ P: 11, B: 12, CH: 1, total: 24, tiendas: 9 })).toBe('11 P · 12 B · 1 CH');
    expect(textoConteo({ P: 0, B: 3, CH: 0, total: 3, tiendas: 1 })).toBe('3 B');
  });
});

describe('avisoPendientes', () => {
  it('ayer con pendientes → «Ayer»', () => {
    const a = avisoPendientes(HOY, HOY, pendientesPorDia([slot({})], esRM));
    expect(a).toMatchObject({ dia: AYER, cuando: 'Ayer' });
  });

  it('lunes por la mañana avisa del viernes', () => {
    const a = avisoPendientes('2026-11-30', '2026-11-30', pendientesPorDia([slot({ date: '2026-11-27' })], esRM));
    expect(a?.dia).toBe('2026-11-27');
    expect(a?.cuando).toMatch(/^El viernes 27/);
  });

  it('más de 3 días atrás no insiste (queda en la lista del botón)', () => {
    expect(avisoPendientes(HOY, HOY, pendientesPorDia([slot({ date: '2026-11-27' })], esRM))).toBeNull();
  });

  it('trabajando un día pasado no hay aviso: manda la banda', () => {
    expect(avisoPendientes(HOY, AYER, pendientesPorDia([slot({})], esRM))).toBeNull();
  });

  it('lo de hoy no es «de un día anterior»', () => {
    expect(avisoPendientes(HOY, HOY, pendientesPorDia([slot({ date: HOY })], esRM))).toBeNull();
  });
});

describe('inicioDeVentana', () => {
  it('7 días antes, cruzando el mes', () => {
    expect(inicioDeVentana(HOY)).toBe('2026-11-24');
    expect(inicioDeVentana('2026-03-02', 3)).toBe('2026-02-27');
  });
});
