import { describe, it, expect } from 'vitest';
import { diaDeLaSemana, diaElegible, diaTrasCambiarHoy, moverDia } from '../elegirDia';

const HOY = '2026-12-15';

describe('diaElegible', () => {
  it('un día pasado se puede elegir: el sábado 12/12 de PHU', () => {
    expect(diaElegible('2026-12-12', HOY)).toBe('2026-12-12');
  });
  it('hoy también', () => {
    expect(diaElegible(HOY, HOY)).toBe(HOY);
  });
  it('un día futuro no: no tiene nada que mostrar', () => {
    expect(diaElegible('2026-12-16', HOY)).toBeNull();
  });
  it('lo que no es una fecha, tampoco', () => {
    expect(diaElegible('', HOY)).toBeNull();
    expect(diaElegible('12/12/2026', HOY)).toBeNull();
    expect(diaElegible('2026-02-30', HOY)).toBeNull();
  });
});

describe('diaTrasCambiarHoy', () => {
  it('quien miraba hoy pasa al día nuevo', () => {
    expect(diaTrasCambiarHoy('2026-12-31', '2026-12-31', '2027-01-01')).toBe('2027-01-01');
  });
  it('quien miraba un día pasado se queda en él', () => {
    expect(diaTrasCambiarHoy('2026-12-28', '2026-12-31', '2027-01-01')).toBe('2026-12-28');
  });
  it('un reloj que se corrige hacia atrás no deja un día futuro', () => {
    expect(diaTrasCambiarHoy('2026-12-31', '2027-01-02', '2026-12-30')).toBe('2026-12-30');
  });
});

describe('moverDia', () => {
  it('un día atrás y uno adelante', () => {
    expect(moverDia('2026-12-12', -1, HOY)).toBe('2026-12-11');
    expect(moverDia('2026-12-12', 1, HOY)).toBe('2026-12-13');
  });
  it('cruza el mes y el año', () => {
    expect(moverDia('2026-12-01', -1, HOY)).toBe('2026-11-30');
    expect(moverDia('2026-01-01', -1, HOY)).toBe('2025-12-31');
  });
  it('no pasa de hoy', () => {
    expect(moverDia(HOY, 1, HOY)).toBe(HOY);
  });
  it('una fecha rota vuelve a hoy', () => {
    expect(moverDia('nada', -1, HOY)).toBe(HOY);
  });
});

describe('diaDeLaSemana', () => {
  it('el 12/12/2026 fue sábado y el 10/12 jueves', () => {
    expect(diaDeLaSemana('2026-12-12')).toBe('sáb');
    expect(diaDeLaSemana('2026-12-10')).toBe('jue');
  });
  it('sin fecha válida, nada', () => {
    expect(diaDeLaSemana('')).toBe('');
  });
});
