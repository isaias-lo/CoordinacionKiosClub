import { describe, it, expect } from 'vitest';
import { leerVista, LS_VISTA_ENRUTADOR } from '../vistaEnrutador';

describe('leerVista', () => {
  it('sin preferencia, la nueva: es la de todos desde el 1 dic 2026', () => {
    for (const v of [null, undefined, '', 'nueva', 'NUEVA', 'true']) expect(leerVista(v)).toBe('nueva');
  });
  it('solo «clasica» elegida a mano vuelve a la clásica', () => {
    expect(leerVista('clasica')).toBe('clasica');
  });
  it('la llave no es la vieja: una «clasica» guardada antes del cambio no cuenta', () => {
    expect(LS_VISTA_ENRUTADOR).not.toBe('enrutador_vista');
  });
});
