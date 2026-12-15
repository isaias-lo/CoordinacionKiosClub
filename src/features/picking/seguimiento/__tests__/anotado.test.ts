import { describe, it, expect } from 'vitest';
import { claveAnotado, indiceAnotado, olasDiceOtra } from '../anotado';
import { elegibles } from '../../ajustes/personasPicking';
import type { FilaNombreDePicking } from '../../planilla/nombreDePicking';

// Los dueños de cuenta y el apoyo, como quedaron el 04/12/2026.
const LISTA = elegibles(
  { 'control interno': 'Martin Villarroel', 'pickers 15': 'Cristobal Labra' },
  [{ id: 1, clave: 'geraldine guerra', nombre: 'Geraldine Guerra', apoyo: true, area: 'Web', activo: true }] as never,
);
const tarjeta = (date: string, state_key: string, picker_label: string, extra: Partial<FilaNombreDePicking> = {}) =>
  ({ date, state_key, picker_label, tipo: 'P', ...extra });

describe('claveAnotado', () => {
  it('el día más la misma llave de tarjeta que Picking y la Planilla', () => {
    expect(claveAnotado('2026-12-04', ' 20ctc ', 'Control Interno')).toBe('2026-12-04|20CTC__control interno');
  });
});

describe('indiceAnotado', () => {
  it('un apoyo elegido en la Planilla, con su traza', () => {
    const idx = indiceAnotado([tarjeta('2026-12-04', '20CTC__control interno', 'Geraldine Guerra (Apoyo)',
      { origen: 'planilla', cambiado_por: 'Erick Arcila', updated_at: '2026-12-04T16:55:00Z' })], LISTA);
    expect(idx.get('2026-12-04|20CTC__control interno')).toEqual({
      persona: 'Geraldine Guerra', apoyo: true, en: 'planilla', hora: '13:55', por: 'Erick Arcila',
    });
  });

  it('el nombre de la lista aunque la etiqueta esté escrita a mano y en mayúsculas', () => {
    const idx = indiceAnotado([tarjeta('2026-12-01', '13PIE__pickers 15', 'CRISTOBAL LABRA')], LISTA);
    expect(idx.get('2026-12-01|13PIE__pickers 15')?.persona).toBe('Cristobal Labra');
    expect(idx.get('2026-12-01|13PIE__pickers 15')?.apoyo).toBe(false);
  });

  it('un apoyo que todavía no está en la lista se reconoce por lo escrito', () => {
    // El 01/12, antes de la lista: «MANUEL CASTILLO (APOYO)» escrito a mano en 13PIE.
    const idx = indiceAnotado([tarjeta('2026-12-01', '13PIE__isaac henriquez', 'MANUEL CASTILLO (APOYO)')], LISTA);
    expect(idx.get('2026-12-01|13PIE__isaac henriquez')).toMatchObject({ persona: 'Manuel Castillo', apoyo: true });
  });

  it('una fila sin origen se cuenta como de Picking, igual que en la Planilla', () => {
    const idx = indiceAnotado([tarjeta('2026-12-01', '13PIE__pickers 15', 'Cristobal Labra')], LISTA);
    expect(idx.get('2026-12-01|13PIE__pickers 15')?.en).toBe('picking');
  });

  it('separa los días: la misma tienda y cuenta en dos días son dos anotaciones', () => {
    const idx = indiceAnotado([
      tarjeta('2026-12-01', '20CTC__control interno', 'Martin Villarroel'),
      tarjeta('2026-12-04', '20CTC__control interno', 'Geraldine Guerra (Apoyo)'),
    ], LISTA);
    expect(idx.get('2026-12-01|20CTC__control interno')?.persona).toBe('Martin Villarroel');
    expect(idx.get('2026-12-04|20CTC__control interno')?.persona).toBe('Geraldine Guerra');
  });

  it('ignora lo que no es un nombre: el progreso de Odoo y una etiqueta que solo dice «(APOYO)»', () => {
    const idx = indiceAnotado([
      { date: '2026-12-04', state_key: '__odoo_refresh__', picker_label: '{"ts":1}', tipo: 'odoo-progress' },
      tarjeta('2026-12-04', '33CON__control interno', '(APOYO)'),
    ], LISTA);
    expect(idx.size).toBe(0);
  });
});

describe('olasDiceOtra', () => {
  const traducir = (p: string) => ({ 'bryan montesino': 'Bryan Montecinos' } as Record<string, string>)[p.toLowerCase()] ?? p;

  it('la misma persona con la grafía de la hoja no es otra persona', () => {
    expect(olasDiceOtra('Bryan Montecinos', 'Bryan montesino', traducir)).toBeUndefined();
  });

  it('otra persona en la fila de olas se devuelve con el nombre de la app', () => {
    expect(olasDiceOtra('Geraldine Guerra', 'Bryan montesino', traducir)).toBe('Bryan Montecinos');
  });

  it('sin fila de olas no hay nada que comparar', () => {
    expect(olasDiceOtra('Geraldine Guerra', undefined, traducir)).toBeUndefined();
    expect(olasDiceOtra('Geraldine Guerra', '  ', traducir)).toBeUndefined();
  });
});

describe('lo anotado por tanda (65POF, 10/12/2026)', () => {
  const LISTA_65 = elegibles({ 'jefferson negrete': 'Javiera Gonzalez' },
    [{ id: 9, clave: 'demian sierra', nombre: 'Demian Sierra', apoyo: false, area: 'Web', activo: true }] as never);

  it('la llave de una tanda es la de la tarjeta más la tanda', () => {
    expect(claveAnotado('2026-12-10', '65POF', 'Jefferson Negrete', 'BATCH/DT/73961'))
      .toBe('2026-12-10|65POF__jefferson negrete|BATCH/DT/73961');
  });

  it('el índice trae el nombre de la tanda con su propia llave, sin pisar el de la tarjeta', () => {
    const idx = indiceAnotado([
      tarjeta('2026-12-10', '65POF__jefferson negrete', 'Javiera Gonzalez'),
      tarjeta('2026-12-10', '65POF__jefferson negrete::P:BATCH/DT/73961', 'Demian Sierra', { tipo: 'P:BATCH/DT/73961' }),
    ], LISTA_65);
    expect(idx.get(claveAnotado('2026-12-10', '65POF', 'Jefferson Negrete'))?.persona).toBe('Javiera Gonzalez');
    expect(idx.get(claveAnotado('2026-12-10', '65POF', 'Jefferson Negrete', 'BATCH/DT/73961'))?.persona).toBe('Demian Sierra');
  });
});
