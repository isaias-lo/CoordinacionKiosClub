import { describe, it, expect } from 'vitest';
import {
  avisoDeNombres, conLoQueLlego, correccionesDe, crearTurnos, estadoDeDiaPasado, fallaronLasPersonas, filasDe, loDeEseDia,
  motivoDeOdoo, personasPorLlegar, porQueFaltanTiendas, porQueNoRegistrar, type CargaDelDia, type LoQueLlego,
} from '../cargaDelDia';
import { diaTrasCambiarHoy } from '../elegirDia';
import type { MovimientoOdoo } from '../desdeOdoo';
import type { FilaGuardada } from '../conCorrecciones';
import type { FilaNombreDePicking } from '../nombreDePicking';

const AYER = '2026-12-31';
const HOY = '2027-01-01';
const LAS_1840 = new Date('2026-12-31T21:40:00Z');
const LAS_1843 = new Date('2026-12-31T21:43:00Z');

const mov = (ref: string) => ({ ref }) as unknown as MovimientoOdoo;
const nombre = (label: string): FilaNombreDePicking => ({ state_key: 'x', picker_label: label });
const correccion = (picker: string) => ({ id: 1, picker }) as FilaGuardada;

/** Con esto se puede registrar; cada caso cambia lo que le falta. */
const TODO = { hayDia: true, tiendas: 'lista', faltanPersonas: false, fallidas: [] } as const;

const llego = (x: Partial<LoQueLlego> = {}): LoQueLlego => ({
  movimientos: [mov('A')], errorOdoo: null, auditorias: [mov('AUD')], guardados: [correccion('Corregida')],
  nombresPicking: [nombre('Persona Uno')], llegaronDuenos: true, ...x,
});
const buena = (fecha = AYER): CargaDelDia => conLoQueLlego(null, fecha, llego(), LAS_1840);

describe('loDeEseDia: lo de otro día no se muestra', () => {
  it('al pasar la medianoche, lo cargado de ayer no aparece bajo la fecha de hoy', () => {
    expect(loDeEseDia(buena(), HOY)).toBeNull();
  });
  it('lo del mismo día sí: el refresco de cada 3 minutos no deja la pantalla en blanco', () => {
    const c = buena();
    expect(loDeEseDia(c, AYER)).toBe(c);
  });
});

describe('«¿Quién lo hizo?» abierto a medianoche', () => {
  const cuadro = { fecha: '2026-12-28', cod: '59EGN' };
  it('mirando un día pasado sigue abierto: ese día no cambió', () => {
    expect(loDeEseDia(cuadro, diaTrasCambiarHoy('2026-12-28', AYER, HOY))).toBe(cuadro);
  });
  it('mirando hoy se cierra: sus tandas son de la hoja que se deja de mirar', () => {
    expect(loDeEseDia({ ...cuadro, fecha: AYER }, diaTrasCambiarHoy(AYER, AYER, HOY))).toBeNull();
  });
});

describe('conLoQueLlego', () => {
  it('una carga buena reemplaza todo y mueve la hora', () => {
    const c = conLoQueLlego(buena(), AYER, llego({ movimientos: [mov('B')] }), LAS_1843);
    expect(c.movimientos).toEqual([mov('B')]);
    expect(c.actualizado).toBe(LAS_1843);
    expect(c.errorOdoo).toBeNull();
    expect(c.fallidas).toEqual([]);
  });
  it('un día sin movimientos es una carga buena, no una falla', () => {
    const c = conLoQueLlego(null, AYER, llego({ movimientos: [] }), LAS_1840);
    expect(c.movimientos).toEqual([]);
    expect(c.errorOdoo).toBeNull();
  });
  it('si Odoo falla, queda lo último bueno del mismo día con SU hora y el motivo', () => {
    const c = conLoQueLlego(buena(), AYER, llego({ movimientos: null, errorOdoo: 'Se cortó.' }), LAS_1843);
    expect(c.movimientos).toEqual([mov('A')]);
    expect(c.actualizado).toBe(LAS_1840);
    expect(c.errorOdoo).toBe('Se cortó.');
  });
  it('si los nombres de Picking no llegan, quedan los del mismo día y se anota la falla', () => {
    const c = conLoQueLlego(buena(), AYER, llego({ nombresPicking: null }), LAS_1843);
    expect(c.nombresPicking).toEqual([nombre('Persona Uno')]);
    expect(c.fallidas).toEqual(['picking']);
  });
  it('lo mismo con las correcciones y con los dueños de las cuentas', () => {
    const c = conLoQueLlego(buena(), AYER, llego({ guardados: null, llegaronDuenos: false }), LAS_1843);
    expect(c.guardados).toEqual([correccion('Corregida')]);
    expect(c.fallidas).toEqual(['correcciones', 'duenos']);
  });
  it('de OTRO día no se conserva nada, aunque falle todo', () => {
    const c = conLoQueLlego(buena(AYER), HOY, llego({
      movimientos: null, errorOdoo: 'x', auditorias: null, guardados: null, nombresPicking: null,
    }), LAS_1843);
    expect(c).toMatchObject({ fecha: HOY, movimientos: null, auditorias: [], guardados: [], nombresPicking: [], actualizado: null });
  });
  it('la falla se borra sola cuando la lectura vuelve a llegar', () => {
    const mala = conLoQueLlego(buena(), AYER, llego({ nombresPicking: null }), LAS_1843);
    expect(conLoQueLlego(mala, AYER, llego(), LAS_1843).fallidas).toEqual([]);
  });
});

describe('crearTurnos', () => {
  it('la respuesta lenta de ayer, que llega después de pedir hoy, no es la última', () => {
    const turno = crearTurnos();
    const ayer = turno();
    expect(ayer()).toBe(true);
    const hoy = turno();
    expect(ayer()).toBe(false);
    expect(hoy()).toBe(true);
  });
});

describe('leer las respuestas', () => {
  it('filasDe: una lista vacía llegó; un error, otro formato o sin red, no', () => {
    expect(filasDe({ ok: true, status: 200, json: { data: [] } }, 'data')).toEqual([]);
    expect(filasDe({ ok: false, status: 500, json: { error: 'x' } }, 'data')).toBeNull();
    expect(filasDe({ ok: true, status: 200, json: { disabled: true } }, 'data')).toBeNull();
    expect(filasDe({ ok: true, status: 200, json: null }, 'data')).toBeNull();
    expect(filasDe(null, 'data')).toBeNull();
  });
  it('correccionesDe normaliza las filas de la base', () => {
    const r = { ok: true, status: 200, json: { ok: true, filas: [{ id: '7', ref: 'CD/1', cod: '59EGN', seccion: 'Aseo', picker: 'X' }] } };
    expect(correccionesDe(r)).toEqual([{ id: 7, ref: 'CD/1', cod: '59EGN', seccion: 'Aseo', registrosOdoo: null,
      pickerOdoo: null, asignadoEn: null, registros: null, picker: 'X' }]);
    expect(correccionesDe(null)).toBeNull();
  });
  it('motivoDeOdoo dice lo que dijo el servidor, también con el interruptor apagado', () => {
    expect(motivoDeOdoo({ ok: true, status: 200, json: { error: 'Odoo está desactivado por el administrador', disabled: true } }))
      .toBe('Odoo está desactivado por el administrador.');
    expect(motivoDeOdoo({ ok: false, status: 429, json: { error: 'Demasiadas solicitudes. Intenta más tarde.' } }))
      .toBe('Demasiadas solicitudes. Intenta más tarde.');
  });
  it('motivoDeOdoo sin explicación del servidor', () => {
    expect(motivoDeOdoo(null)).toBe('No hay conexión con el servidor.');
    expect(motivoDeOdoo({ ok: false, status: 504, json: null })).toBe('El servidor respondió con un error (504).');
    expect(motivoDeOdoo({ ok: true, status: 200, json: null })).toBe('La respuesta llegó incompleta.');
  });
  it('un motivo larguísimo se corta', () => {
    expect(motivoDeOdoo({ ok: false, status: 500, json: { error: 'a'.repeat(900) } })).toHaveLength(201);
  });
});

describe('fallaronLasPersonas', () => {
  it('con error, sí; y sigue contando mientras se reintenta', () => {
    expect(fallaronLasPersonas({ estado: 'error', error: 'x' })).toBe(true);
    expect(fallaronLasPersonas({ estado: 'cargando', error: 'x' })).toBe(true);
  });
  it('lista, sin la tabla, o fuera de Picking, no', () => {
    expect(fallaronLasPersonas({ estado: 'listo', error: null })).toBe(false);
    expect(fallaronLasPersonas({ estado: 'cargando', error: null })).toBe(false);
    expect(fallaronLasPersonas({ estado: 'faltaSql', error: 'x' })).toBe(false);
    expect(fallaronLasPersonas(null)).toBe(false);
  });
});

describe('la lista de tiendas de un día pasado', () => {
  const del30 = { fecha: '2026-12-30', carga: '30PHU,59EGN', cods: ['59EGN', '30PHU'] };
  it('la del 30 no sirve para el 29: ni se registra ni se baja', () => {
    expect(estadoDeDiaPasado(del30, '2026-12-30', '30PHU,59EGN')).toBe('lista');
    expect(estadoDeDiaPasado(del30, '2026-12-29', '30PHU,59EGN')).toBe('cargando');
    expect(loDeEseDia(del30, '2026-12-29')).toBeNull();
    expect(porQueNoRegistrar({ ...TODO, tiendas: estadoDeDiaPasado(del30, '2026-12-29', ''), fecha: '2026-12-29' }))
      .toBe('Todavía no llega la lista de tiendas de este día.');
  });
  it('armada antes de que llegara Odoo, le faltan las de adelanto', () => {
    expect(estadoDeDiaPasado({ ...del30, carga: '' }, '2026-12-30', '30PHU,59EGN')).toBe('cargando');
  });
  it('la foto del día no depende de las que trabajaron', () => {
    expect(estadoDeDiaPasado({ ...del30, carga: null }, '2026-12-30', '30PHU,59EGN')).toBe('lista');
  });
  it('sin lista todavía, cargando', () => {
    expect(estadoDeDiaPasado(null, '2026-12-30', '')).toBe('cargando');
  });
});

describe('porQueFaltanTiendas', () => {
  it('una falla del calendario dice por qué y qué hacer; no es lo mismo que esperar', () => {
    expect(porQueFaltanTiendas('lista')).toBeNull();
    expect(porQueFaltanTiendas('error')).toMatch(/No se pudo leer el calendario.*«Actualizar»/);
    expect(porQueNoRegistrar({ ...TODO, tiendas: 'error', fecha: HOY })).toBe(porQueFaltanTiendas('error'));
  });
});

describe('personasPorLlegar', () => {
  it('la primera carga en curso: todavía no', () => {
    expect(personasPorLlegar({ estado: 'cargando', error: null, cargadaEn: null })).toBe(true);
    expect(porQueNoRegistrar({ ...TODO, faltanPersonas: true, fecha: HOY })).toMatch(/Todavía no llega.*«Pickers y apoyos»/);
  });
  it('ya llegó una vez, no existe esa tabla, falló, o fuera de Picking: no', () => {
    expect(personasPorLlegar({ estado: 'cargando', error: null, cargadaEn: 1 })).toBe(false);
    expect(personasPorLlegar({ estado: 'faltaSql', error: null, cargadaEn: null })).toBe(false);
    expect(personasPorLlegar({ estado: 'error', error: 'x', cargadaEn: null })).toBe(false);
    expect(personasPorLlegar(null)).toBe(false);
  });
});

describe('avisoDeNombres y porQueNoRegistrar', () => {
  it('el texto cuando faltan los de Picking', () => {
    expect(avisoDeNombres(['picking'])).toBe(
      'No llegaron los nombres anotados en Picking: lo que ves puede ser el dueño de la cuenta. Toca «Actualizar» antes de registrar.');
  });
  it('varias lecturas, y sin dueños lo que se ve puede ser la cuenta', () => {
    expect(avisoDeNombres(['picking', 'correcciones', 'duenos'])).toBe(
      'No llegaron los nombres anotados en Picking, los nombres corregidos en la Planilla ni los dueños de las cuentas: '
      + 'lo que ves puede ser el nombre de la cuenta o su dueño. Toca «Actualizar» antes de registrar.');
  });
  it('con todo cargado se puede registrar', () => {
    expect(porQueNoRegistrar({ ...TODO, hayDia: true, fallidas: [], fecha: AYER, diaDelCuadro: AYER })).toBeNull();
    expect(avisoDeNombres([])).toBeNull();
  });
  it('sin nombres o sin el día, no', () => {
    expect(porQueNoRegistrar({ ...TODO, hayDia: true, fallidas: ['correcciones'], fecha: AYER })).toMatch(/Actualizar/);
    expect(porQueNoRegistrar({ ...TODO, hayDia: false, fallidas: [], fecha: AYER })).toMatch(/Todavía no llega/);
  });
  it('con la vista previa de ayer abierta al pasar la medianoche, tampoco', () => {
    expect(porQueNoRegistrar({ ...TODO, hayDia: true, fallidas: [], fecha: HOY, diaDelCuadro: AYER })).toMatch(/Cambió el día/);
  });
});
