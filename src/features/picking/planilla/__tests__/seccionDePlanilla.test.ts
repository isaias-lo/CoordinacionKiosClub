import { describe, it, expect } from 'vitest';
import { seccionDePlanilla } from '../seccionDePlanilla';

describe('seccionDePlanilla: las cuatro secciones con celda', () => {
  it('lee la sección de un abastecimiento normal', () => {
    expect(seccionDePlanilla('Abastecimiento Comida 41ANA 04/11/2026')).toBe('Comida');
    expect(seccionDePlanilla('Abastecimiento Aseo 41ANA 04/11/2026')).toBe('Aseo');
    expect(seccionDePlanilla('Abastecimiento Hogar 17MAI 04/11/2026')).toBe('Hogar');
  });

  it('chocolate, en singular o en plural, es Chocolates', () => {
    expect(seccionDePlanilla('Abastecimiento Chocolate 41ANA 04/11/2026')).toBe('Chocolates');
    expect(seccionDePlanilla('Abastecimiento Chocolates 41ANA 04/11/2026')).toBe('Chocolates');
  });

  it('una apertura también tiene celda', () => {
    expect(seccionDePlanilla('Abastecimiento Apertura Hogar 62PLD 30/10/2026')).toBe('Hogar');
  });

  it('no distingue mayúsculas', () => {
    expect(seccionDePlanilla('abastecimiento comida 41ana')).toBe('Comida');
  });
});

describe('seccionDePlanilla: lo que no tiene celda', () => {
  it('la emergencia del domingo 29/11/2026 no dice de qué sección es', () => {
    expect(seccionDePlanilla('Abastecimiento de emergencia Black 16PQA 29/11/2026')).toBeNull();
  });

  it('congelados tiene su propia pestaña', () => {
    expect(seccionDePlanilla('Abastecimiento Congelados 41ANA 04/11/2026')).toBeNull();
  });

  it('un Extra no tiene celda, aunque nombre la sección', () => {
    expect(seccionDePlanilla('Abastecimiento Extra Comida 02SCL 13/11/2026')).toBeNull();
  });

  it('Agregados y Solicitudes no tienen sección', () => {
    expect(seccionDePlanilla('Agregado Cheaf 27MCH 13/11/2026')).toBeNull();
    expect(seccionDePlanilla('Agregado Faltante 16PQA emergencia 29/11/2026')).toBeNull();
    expect(seccionDePlanilla('Solicitud de tienda 41ANA')).toBeNull();
  });

  it('una merma que dice «Abastecimiento» no es de la Planilla', () => {
    expect(seccionDePlanilla('Merma Abastecimiento 14PF/INT/02745')).toBeNull();
  });

  it('una auditoría es gemela del original: no cuenta, ni bien ni mal escrita', () => {
    expect(seccionDePlanilla('AUDITORIA Abastecimiento Comida 53VAL 19/11/2026')).toBeNull();
    expect(seccionDePlanilla('AUDIOTORIA Abastecimiento Comida 53VAL 19/11/2026')).toBeNull();
  });

  it('sin origen no hay sección', () => {
    expect(seccionDePlanilla(null)).toBeNull();
    expect(seccionDePlanilla(undefined)).toBeNull();
    expect(seccionDePlanilla('')).toBeNull();
  });
});

describe('seccionDePlanilla: las «Urgencia» (19/12/2026)', () => {
  it('una urgencia tiene celda en su sección, como un abastecimiento', () => {
    expect(seccionDePlanilla('Urgencia Aseo - 01TPS 19/12/2026')).toBe('Aseo');
    expect(seccionDePlanilla('Urgencia Chocolates - 01TPS 19/12/2026')).toBe('Chocolates');
  });
  it('la de Congelados no: tiene su pestaña', () => {
    expect(seccionDePlanilla('Urgencia Congelados - 58TAM 19/12/2026')).toBeNull();
  });
  it('su auditoría tampoco', () => {
    expect(seccionDePlanilla('AUDITORIA Urgencia Comida - 20CTC 19/12/2026')).toBeNull();
  });
});
