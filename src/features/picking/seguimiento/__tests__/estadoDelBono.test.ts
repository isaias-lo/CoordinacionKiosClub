import { describe, it, expect } from 'vitest';
import { estadoDelBono, porQueNoSeImprime } from '../estadoDelBono';

const base = { cargando: false, hayDatos: true, sinOdoo: null, falla: null, filas: 30, conUnidadesHoja: true, mes: 'enero', enCurso: true };
const FALLA = { titulo: 'El aplicativo no puede entrar a Odoo: Odoo rechaza su usuario o su clave.', detalle: 'No es tu conexión.' };

describe('estadoDelBono: dice lo que pasa, no siempre «faltan las unidades»', () => {
  it('con filas y unidades como la hoja, listo; también mientras se actualiza o si la actualización falló', () => {
    expect(estadoDelBono(base)).toEqual({ clase: 'listo' });
    expect(estadoDelBono({ ...base, cargando: true }).clase).toBe('listo');
    expect(estadoDelBono({ ...base, falla: FALLA }).clase).toBe('listo');
  });
  it('cargando', () => {
    expect(estadoDelBono({ ...base, hayDatos: false, filas: 0, conUnidadesHoja: false, cargando: true })).toMatchObject({ clase: 'cargando', titulo: 'Cargando…' });
  });
  it('un mes que recién empieza no es un error', () => {
    expect(estadoDelBono({ ...base, filas: 0, conUnidadesHoja: false })).toMatchObject({ clase: 'sin-trabajo', titulo: 'Todavía no hay trabajo validado en enero' });
    expect(estadoDelBono({ ...base, filas: 0, conUnidadesHoja: false, enCurso: false })).toMatchObject({ titulo: 'No hay trabajo validado en enero' });
  });
  it('si la carga falló, el error; con Odoo apagado, eso', () => {
    const sinDatos = { ...base, hayDatos: false, filas: 0, conUnidadesHoja: false };
    expect(estadoDelBono({ ...sinDatos, falla: FALLA })).toMatchObject({ clase: 'error', titulo: FALLA.titulo });
    expect(estadoDelBono({ ...sinDatos, sinOdoo: { titulo: 'Odoo está desactivado', detalle: '' } })).toMatchObject({ clase: 'error', titulo: 'Odoo está desactivado' });
    expect(estadoDelBono(sinDatos).clase).toBe('sin-cargar');
  });
  it('solo si llegaron las filas sin las unidades se dice que faltan las unidades', () => {
    expect(estadoDelBono({ ...base, conUnidadesHoja: false }).clase).toBe('sin-unidades');
  });
});

describe('porQueNoSeImprime: la hoja de Etiquetado la ven todos', () => {
  const listo = { esMes: true, estado: { clase: 'listo' }, marcas: 'listo' } as const;
  it('con las unidades y las marcas leídas, se imprime', () => {
    expect(porQueNoSeImprime(listo)).toBeNull();
  });
  it('sin las unidades como la hoja saldrían todos con 0: no', () => {
    expect(porQueNoSeImprime({ ...listo, estado: estadoDelBono({ ...base, conUnidadesHoja: false }) })).toContain('saldrían todos con 0');
  });
  it('sin el respaldo saldría «nadie está marcado» y con gente de otras áreas: no', () => {
    expect(porQueNoSeImprime({ ...listo, marcas: 'error' })).toContain('no se pudo leer el respaldo');
    expect(porQueNoSeImprime({ ...listo, marcas: 'cargando' })).toContain('marcas');
  });
  it('sin un mes entero, cargando o sin datos, tampoco', () => {
    expect(porQueNoSeImprime({ ...listo, esMes: false })).toContain('mes entero');
    expect(porQueNoSeImprime({ ...listo, estado: estadoDelBono({ ...base, hayDatos: false, cargando: true }) })).toContain('cargar');
    expect(porQueNoSeImprime({ ...listo, estado: estadoDelBono({ ...base, filas: 0 }) })).toContain('No hay datos');
  });
});
