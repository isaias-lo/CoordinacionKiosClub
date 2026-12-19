import { describe, it, expect } from 'vitest';
import { esUrgencia, urgenciaDelPallet, type MovimientoDelGrupo } from '../urgenciaEnEtiqueta';

// Movimientos reales del 19/12/2026 (01TPS): Pickers 6 tenía Hogar y Aseo en la tanda 76420.
const hogar: MovimientoDelGrupo = { name: '99REC/DT/164786', origin: 'Urgencia Hogar - 01TPS 19/12/2026', batch: 'BATCH/DT/76420' };
const aseo: MovimientoDelGrupo = { name: '99REC/DT/164800', origin: 'Urgencia Aseo - 01TPS 19/12/2026', batch: 'BATCH/DT/76420' };
const comida: MovimientoDelGrupo = { name: '99REC/DT/164771', origin: 'Urgencia Comida - 01TPS 19/12/2026', batch: 'BATCH/DT/76421' };
// Un abastecimiento normal de la misma tienda y cuenta, en otra tanda (el caso que hay que separar).
const normal: MovimientoDelGrupo = { name: '99REC/DT/164001', origin: 'Abastecimiento Comida 01TPS 19/12/2026', batch: 'BATCH/DT/76300' };

describe('esUrgencia', () => {
  it('reconoce el origen de Odoo, sin importar mayúsculas', () => {
    expect(esUrgencia('Urgencia Comida - 20CTC 19/12/2026')).toBe(true);
    expect(esUrgencia('  urgencia aseo - 01TPS 19/12/2026')).toBe(true);
  });
  it('anclada al principio: un abastecimiento, una guía o una auditoría no lo son', () => {
    expect(esUrgencia('Abastecimiento Comida 01TPS 19/12/2026')).toBe(false);
    expect(esUrgencia('Guía Urgencia Hogar 19/12/2026')).toBe(false);
    expect(esUrgencia('AUDITORIA Urgencia Comida - 01TPS 19/12/2026')).toBe(false);
    expect(esUrgencia(null)).toBe(false);
  });
});

describe('urgenciaDelPallet', () => {
  it('un pallet de una tanda de urgencia lleva la banda con su sección', () => {
    expect(urgenciaDelPallet([comida], { tandas: ['BATCH/DT/76421'] })).toEqual({ secciones: 'Comida' });
  });

  it('dos secciones en la tanda: las dos, en el orden de la Planilla', () => {
    expect(urgenciaDelPallet([hogar, aseo], { tandas: ['BATCH/DT/76420'] })).toEqual({ secciones: 'Aseo + Hogar' });
  });

  it('la sección del pallet acota: un pallet de Hogar dice solo Hogar', () => {
    expect(urgenciaDelPallet([hogar, aseo], { tandas: ['BATCH/DT/76420'], seccion: 'hogar' })).toEqual({ secciones: 'Hogar' });
  });

  it('EL CASO A SEPARAR: misma cuenta con normal y urgencia, el pallet de la tanda normal NO lleva banda', () => {
    const grupo = [normal, comida];
    const refsDelGrupo = grupo.map(o => o.name).join('+');
    expect(urgenciaDelPallet(grupo, { refs: refsDelGrupo, tandas: ['BATCH/DT/76300'] })).toBeNull();
    expect(urgenciaDelPallet(grupo, { refs: refsDelGrupo, tandas: ['BATCH/DT/76421'] })).toEqual({ secciones: 'Comida' });
  });

  it('sin tanda y con los refs de todo el grupo mezclado, no se adivina', () => {
    const grupo = [normal, comida];
    expect(urgenciaDelPallet(grupo, { refs: grupo.map(o => o.name).join('+') })).toBeNull();
    expect(urgenciaDelPallet(grupo, {})).toBeNull();
  });

  it('sin tanda, pero todo el grupo es urgencia: banda', () => {
    expect(urgenciaDelPallet([hogar, aseo], {})).toEqual({ secciones: 'Aseo + Hogar' });
  });

  it('refs que dejan afuera lo que llegó después del pallet sí acotan', () => {
    // El pallet se armó cuando la cuenta solo tenía la urgencia; el abastecimiento llegó después.
    expect(urgenciaDelPallet([normal, comida], { refs: comida.name })).toEqual({ secciones: 'Comida' });
    expect(urgenciaDelPallet([normal, comida], { refs: normal.name })).toBeNull();
  });

  it('un grupo sin urgencias no lleva banda', () => {
    expect(urgenciaDelPallet([normal], { tandas: ['BATCH/DT/76300'] })).toBeNull();
    expect(urgenciaDelPallet([], {})).toBeNull();
  });

  it('una tanda que no calza con ningún movimiento no acota: cae a los refs', () => {
    expect(urgenciaDelPallet([hogar, aseo], { tandas: ['BATCH/DT/99999'], refs: hogar.name })).toEqual({ secciones: 'Hogar' });
  });
});
