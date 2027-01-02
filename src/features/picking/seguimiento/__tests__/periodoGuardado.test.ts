import { describe, it, expect } from 'vitest';
import {
  avisoDePeriodoViejo, botonEncendido, copiaDelPeriodo, crearTurnos, periodoGuardado, periodoParaActualizar, periodoVigente, sigueVigente,
} from '../periodoGuardado';
import { cifra, rangoEnPalabras } from '../estadisticas';

// El caso real: «Este mes» cargado el miércoles 30/12/2026 y la pantalla abierta de nuevo el 31.
const EL_30 = new Date(2026, 11, 30, 18, 5), EL_31 = new Date(2026, 11, 31, 9, 0);
const guardado = { desde: '2026-12-01', hasta: '2026-12-30', cachedAt: EL_30.toISOString() };

describe('periodoGuardado', () => {
  it('lo guardado antes de este cambio se deduce del día en que se cargó', () => {
    expect(periodoGuardado(guardado)).toEqual({ clase: 'mes', desde: '2026-12-01', hasta: '2026-12-30' });
    expect(periodoGuardado({ ...guardado, desde: '2026-12-28' })?.clase).toBe('semana');
    expect(periodoGuardado({ ...guardado, desde: '2026-12-30' })?.clase).toBe('hoy');
    expect(periodoGuardado({ ...guardado, desde: '2026-12-10', hasta: '2026-12-20' })?.clase).toBe('elegido');
  });
  it('si lo dice, manda lo que dice: el día 1, «Hoy» y «Este mes» son las mismas fechas', () => {
    expect(periodoGuardado({ desde: '2026-12-01', hasta: '2026-12-01', cachedAt: new Date(2026, 11, 1, 10).toISOString(), periodo: 'mes' })?.clase).toBe('mes');
  });
  it('sin fechas no se sabe de cuándo es: como si no hubiera nada', () => {
    expect(periodoGuardado({ cachedAt: EL_30.toISOString() })).toBeNull();
    expect(periodoGuardado(null)).toBeNull();
  });
});

describe('«Actualizar datos» vuelve a calcular las fechas', () => {
  const mes = periodoGuardado(guardado)!;
  it('«Este mes» del 30, actualizado el 31, llega hasta el 31', () => {
    expect(periodoVigente(mes, EL_31)).toEqual({ clase: 'mes', desde: '2026-12-01', hasta: '2026-12-31' });
  });
  it('en enero, «Este mes» es enero', () => {
    expect(periodoVigente(mes, new Date(2027, 0, 4))).toEqual({ clase: 'mes', desde: '2027-01-01', hasta: '2027-01-04' });
  });
  it('las fechas elegidas a mano no se mueven', () => {
    const p = { clase: 'elegido', desde: '2026-11-01', hasta: '2026-11-30' } as const;
    expect(periodoVigente(p, EL_31)).toEqual(p);
    expect(sigueVigente(p, EL_31)).toBe(true);
  });
});

describe('el día 1, «Actualizar datos» en el bono completa el mes que terminó (31/12/2026)', () => {
  const EL_1 = new Date(2027, 0, 1, 9, 0);
  const diciembre = { clase: 'mes', desde: '2026-12-01', hasta: '2026-12-31' } as const;
  const completo = { clase: 'elegido', desde: '2026-12-01', hasta: '2026-12-31' };

  it('pide diciembre entero, también si se había cargado el 30; en Rendimiento, «Este mes» es enero', () => {
    expect(periodoParaActualizar(diciembre, EL_1, true)).toEqual(completo);
    expect(periodoParaActualizar(periodoGuardado(guardado)!, EL_1, true)).toEqual(completo);
    expect(periodoParaActualizar(diciembre, EL_1, false)).toEqual({ clase: 'mes', desde: '2027-01-01', hasta: '2027-01-01' });
  });
  it('con el mes en curso llega hasta hoy, y lo que no es un mes no cambia', () => {
    expect(periodoParaActualizar(periodoGuardado(guardado)!, EL_31, true)).toEqual(diciembre);
    expect(periodoParaActualizar({ clase: 'hoy', desde: '2026-12-31', hasta: '2026-12-31' }, EL_1, true).desde).toBe('2027-01-01');
  });
  it('el aviso promete lo mismo que va a pedir', () => {
    const cargado = EL_31.toISOString();
    expect(avisoDePeriodoViejo(diciembre, cargado, EL_1, true)).toEqual({
      titulo: 'El mes que se ve se cargó antes de que terminara.',
      detalle: 'Se cargó el 31/12. «Actualizar datos» lo trae entero: del 1 al 31 de diciembre de 2026.',
    });
    expect(avisoDePeriodoViejo(diciembre, cargado, EL_1)?.detalle).toContain('trae lo del 1 de enero');
  });
});

describe('copiaDelPeriodo: con Odoo caído vuelve lo guardado de esas mismas fechas (31/12/2026)', () => {
  it('solo si las fechas son las pedidas, y con el nombre con que se pidieron', () => {
    const c = { ...guardado, periodo: 'mes' as const, filas: 3 };
    expect(copiaDelPeriodo(c, { clase: 'elegido', desde: '2026-12-01', hasta: '2026-12-30' })).toEqual({ ...c, periodo: 'elegido' });
    expect(copiaDelPeriodo(c, { clase: 'mes', desde: '2026-12-01', hasta: '2026-12-31' })).toBeNull();
    expect(copiaDelPeriodo(null, { clase: 'mes', desde: '2026-12-01', hasta: '2026-12-31' })).toBeNull();
  });
});

describe('lo guardado ayer no pasa por «Este mes» de hoy', () => {
  const mes = periodoGuardado(guardado)!;
  it('ningún botón encendido, y el aviso dice qué se ve y qué traería', () => {
    expect(botonEncendido(mes, EL_30)).toBe('mes');
    expect(botonEncendido(mes, EL_31)).toBeNull();
    expect(avisoDePeriodoViejo(mes, guardado.cachedAt, EL_31)).toEqual({
      titulo: 'Lo que se ve no es «Este mes» de hoy.',
      detalle: 'Se cargó el 30/12 y es del 1 al 30 de diciembre. «Actualizar datos» trae lo del 1 al 31 de diciembre.',
    });
  });
  it('sin moverse, o sin nada cargado, no avisa', () => {
    expect(avisoDePeriodoViejo(mes, guardado.cachedAt, EL_30)).toBeNull();
    expect(avisoDePeriodoViejo(mes, null, EL_31)).toBeNull();
  });
  it('un día solo se dice como un día', () => {
    const hoy = { clase: 'hoy', desde: '2026-12-30', hasta: '2026-12-30' } as const;
    expect(avisoDePeriodoViejo(hoy, guardado.cachedAt, EL_31)?.detalle)
      .toBe('Se cargó el 30/12 y es del 30 de diciembre. «Actualizar datos» trae lo del 31 de diciembre.');
  });
});

describe('rangoEnPalabras', () => {
  it('el año solo si no es el de hoy', () => {
    expect(rangoEnPalabras('2026-12-01', '2026-12-31', EL_31)).toBe('Del 1 al 31 de diciembre');
    expect(rangoEnPalabras('2026-12-31', '2026-12-31', EL_31)).toBe('31 de diciembre');
    expect(rangoEnPalabras('2026-12-01', '2026-12-31', new Date(2027, 0, 4))).toBe('Del 1 al 31 de diciembre de 2026');
    expect(rangoEnPalabras('2026-11-28', '2026-12-03', EL_31)).toBe('Del 28 de noviembre al 3 de diciembre');
    expect(rangoEnPalabras('2026-12-28', '2027-01-03', new Date(2027, 0, 4))).toBe('Del 28 de diciembre de 2026 al 3 de enero de 2027');
  });
});

describe('cifra: sin datos no es cero', () => {
  it('un guion mientras carga o si falló; el número, aunque sea 0, con datos', () => {
    expect(cifra(0, false)).toBe('—');
    expect(cifra(0, true)).toBe('0');
    expect(cifra(1651, true)).toBe('1.651');
  });
});

describe('crearTurnos: solo escribe el último pedido', () => {
  it('la respuesta del primero que llega tarde ya no vale', () => {
    const turnos = crearTurnos();
    const a = turnos.tomar();
    expect(a()).toBe(true);
    const b = turnos.tomar();
    expect(a()).toBe(false);
    expect(b()).toBe(true);
  });
});
