import { describe, it, expect } from 'vitest';
import {
  auditadas, auditadoDeOtrosDias, auditoriasPorCelda, conAuditadoCorregido, diaCorto, diaSiDistinto, filasDeCelda,
  numeroDeApertura, type AuditoriaFila,
} from '../filasDeCelda';
import type { MovimientoOdoo } from '../desdeOdoo';

// 65POF: apertura pickeada el jueves 10/12/2026 y auditada el viernes 11/12 (datos de Odoo).
/** Un movimiento mínimo de la celda: su referencia y, en una apertura, su texto. */
type Mov = { ref: string; aperturaTexto?: string };
const NOMBRES = { 'Laura Roiatti Finato': 'Diego Echeverria', Inventario: 'Bryan Montecinos', 'Movimiento interno': 'Josue Suazo' };
const aud = (ref: string, mov: string, cuenta: string, p: Partial<MovimientoOdoo> = {}): MovimientoOdoo => ({
  ref, origin: `AUDITORIA Abastecimiento Apertura ${mov} - 65POF 10/12/2026`, estado: 'done', registros: 100,
  responsable: cuenta, asignadoEn: '2026-12-11 12:21:30', validadoEn: '2026-12-11 13:22:32', dia: '2026-12-10',
  toLocation: '65POF/Entrada', partner: '', ...p,
});
const CRUDOS = [
  aud('99REC/DT/159927', 'Comida 1', 'Laura Roiatti Finato', { registros: 98 }),
  aud('99REC/DT/160087', 'Comida 4', 'Laura Roiatti Finato', { asignadoEn: '2026-12-11 13:40:20', validadoEn: '2026-12-11 14:55:11' }),
  aud('99REC/DT/160074', 'Comida 2', 'Inventario', { asignadoEn: '2026-12-11 12:50:00', validadoEn: '2026-12-11 14:05:32' }),
  aud('99REC/DT/160099', 'Hogar 4', 'Mario Patiño', { estado: 'assigned', asignadoEn: null, validadoEn: null, programadoEn: '2026-12-11 11:55:29' }),
  aud('99REC/DT/160151', 'Comida 6', '', { estado: 'confirmed', registros: 0, validadoEn: null }),
];
const JUEVES = new Map([['65POF', '2026-12-10']]);

describe('numeroDeApertura', () => {
  it('el número del final del movimiento', () => {
    expect(numeroDeApertura('Comida 4')).toBe(4);
    expect(numeroDeApertura('Chocolates 12')).toBe(12);
  });
  it('sin número no hay', () => {
    expect(numeroDeApertura('Comida')).toBeNull();
    expect(numeroDeApertura(undefined)).toBeNull();
  });
});

describe('auditoriasPorCelda: una por una, sin juntar por cuenta', () => {
  const celdas = auditoriasPorCelda(CRUDOS, NOMBRES, JUEVES);

  it('Diego Echeverria auditó Comida 1 y Comida 4: van separadas, cada una con su número', () => {
    const comida = celdas.get('65POF|Comida') ?? [];
    expect(comida.map(a => [a.numero, a.nombre])).toEqual([
      [1, 'Diego Echeverria'], [2, 'Bryan Montecinos'], [4, 'Diego Echeverria'],
    ]);
  });

  it('trae las líneas, el estado y la hora de validación de Chile', () => {
    const c1 = (celdas.get('65POF|Comida') ?? [])[0];
    expect(c1).toMatchObject({ registros: 98, estado: 'done', hora: '10:22', movimiento: 'Comida 1' });
  });

  it('una sin validar también entra; un resto sin responsable no', () => {
    expect((celdas.get('65POF|Hogar') ?? []).map(a => a.estado)).toEqual(['assigned']);
    expect((celdas.get('65POF|Comida') ?? []).some(a => a.ref === '99REC/DT/160151')).toBe(false);
  });

  it('en la hoja del viernes no tienen celda: el origen dice 10/12', () => {
    expect(auditoriasPorCelda(CRUDOS, NOMBRES, new Map([['65POF', '2026-12-11']])).size).toBe(0);
  });
});

describe('filasDeCelda: cada movimiento con su auditoría al lado', () => {
  const celdas = auditoriasPorCelda(CRUDOS, NOMBRES, JUEVES);
  const comida = celdas.get('65POF|Comida') ?? [];
  const movs = [1, 2, 3, 4].map(n => ({ ref: `M${n}`, aperturaTexto: `Comida ${n}` }));

  it('por el número de la apertura', () => {
    const filas = filasDeCelda(movs, comida);
    expect(filas.map(f => [f.movimiento?.ref, f.auditorias.map(a => a.ref)])).toEqual([
      ['M1', ['99REC/DT/159927']], ['M2', ['99REC/DT/160074']], ['M3', []], ['M4', ['99REC/DT/160087']],
    ]);
  });

  const suelta = (ref: string, cuenta: string): AuditoriaFila => ({
    ref, cuenta, nombre: cuenta, hora: '13:27', estado: 'done', registros: 115, numero: null,
    movimiento: 'Comida', seccion: 'Comida', asignadoEn: '2026-12-10 15:47:01', validadoEn: '2026-12-10 16:27:38',
  });

  it('un día normal: la auditoría va con el único movimiento', () => {
    const filas = filasDeCelda<Mov>([{ ref: '58TAM' }], [suelta('A1', 'Laura Roiatti Finato')]);
    expect(filas).toHaveLength(1);
    expect(filas[0].auditorias.map(a => a.ref)).toEqual(['A1']);
  });

  it('dos auditorías de la misma cuenta en un movimiento van juntas en su fila', () => {
    const filas = filasDeCelda<Mov>([{ ref: '62PLD' }], [suelta('A1', 'Pickers 16'), suelta('A2', 'Pickers 16')]);
    expect(filas).toHaveLength(1);
    expect(filas[0].auditorias.map(a => a.ref)).toEqual(['A1', 'A2']);
  });

  it('una auditoría que sobra, de otra cuenta, va en una fila propia sin movimiento', () => {
    const filas = filasDeCelda<Mov>([{ ref: 'M' }], [suelta('A1', 'Bodega Web'), suelta('A2', 'Inventario')]);
    expect(filas.map(f => [f.movimiento?.ref ?? null, f.auditorias.map(a => a.ref)])).toEqual([['M', ['A1']], [null, ['A2']]]);
  });

  it('sin auditorías, cada movimiento en su fila', () => {
    expect(filasDeCelda(movs, [])).toHaveLength(4);
  });

  it('cuenta las auditadas: solo las validadas', () => {
    const hogar = filasDeCelda([{ aperturaTexto: 'Hogar 4' }], celdas.get('65POF|Hogar') ?? []);
    expect(auditadas(hogar)).toEqual({ auditadas: 0, movimientos: 1 });
    expect(auditadas(filasDeCelda(movs, comida))).toEqual({ auditadas: 3, movimientos: 4 });
  });
});

describe('diaSiDistinto', () => {
  it('la auditoría del viernes en la hoja del jueves dice «vie 11/12»', () => {
    expect(diaSiDistinto('2026-12-11 13:22:32', '2026-12-10')).toBe('vie 11/12');
  });
  it('el mismo día no dice nada, tampoco sin marca', () => {
    expect(diaSiDistinto('2026-12-10 16:27:38', '2026-12-10')).toBeNull();
    expect(diaSiDistinto(null, '2026-12-10')).toBeNull();
  });
  it('usa el día de Chile: las 01:30 UTC del 11 todavía son el 10 en Chile', () => {
    expect(diaSiDistinto('2026-12-11 01:30:00', '2026-12-10')).toBeNull();
  });
});

describe('auditadoDeOtrosDias: la franja de la hoja de hoy', () => {
  it('65POF el viernes 11/12: lo auditado hoy de la apertura del jueves, también lo sin validar', () => {
    const grupos = auditadoDeOtrosDias(CRUDOS, NOMBRES, '2026-12-11', new Map([['65POF', '2026-12-11']]));
    expect(grupos).toHaveLength(1);
    expect(grupos[0]).toMatchObject({ cod: '65POF', dia: '2026-12-10' });
    expect(grupos[0].auditorias.map(a => a.movimiento)).toEqual(['Comida 1', 'Comida 2', 'Comida 4', 'Hogar 4']);
  });

  it('si la tienda tiene sus celdas de ese día en esta hoja, no va a la franja', () => {
    expect(auditadoDeOtrosDias(CRUDOS, NOMBRES, '2026-12-11', JUEVES)).toEqual([]);
  });

  it('lo auditado OTRO día no es de hoy', () => {
    const delJueves = aud('99REC/DT/159747', 'Comida 1', 'Laura Roiatti Finato', {
      origin: 'AUDITORIA Abastecimiento Comida 58TAM 10/12/2026', toLocation: '58TAM/Entrada',
      asignadoEn: '2026-12-10 15:47:01', validadoEn: '2026-12-10 16:27:38' });
    expect(auditadoDeOtrosDias([delJueves], NOMBRES, '2026-12-11', new Map())).toEqual([]);
  });

  it('lo corregido en «¿Quién auditó?» con el día de los movimientos', () => {
    const grupos = auditadoDeOtrosDias(CRUDOS, NOMBRES, '2026-12-11', new Map());
    const corregidos = conAuditadoCorregido(grupos, [
      { fecha: '2026-12-10', cod: '65POF', seccion: 'Comida', cuenta: 'Inventario', persona: 'Mildred Pérez' },
    ]);
    const c2 = corregidos[0].auditorias.find(a => a.movimiento === 'Comida 2');
    expect(c2).toMatchObject({ nombre: 'Mildred Pérez', corregido: true, nombreOdoo: 'Bryan Montecinos' });
  });
});

describe('diaCorto', () => {
  it('el día de la semana y la fecha corta', () => {
    expect(diaCorto('2026-12-10')).toBe('jue 10/12');
    expect(diaCorto('2026-12-13')).toBe('dom 13/12');
  });
  it('una fecha mal formada queda tal cual', () => {
    expect(diaCorto('10/12')).toBe('10/12');
  });
});

describe('el nombre de una cuenta que está en la tabla sin nombre', () => {
  it('sale con la cuenta, no en blanco (Mario Patiño, 11/12)', () => {
    const pendiente = aud('99REC/DT/160099', 'Hogar 4', 'Mario Patiño', { estado: 'assigned', validadoEn: null, asignadoEn: null, registros: 112 });
    const celdas = auditoriasPorCelda([pendiente], { 'Mario Patiño': '' }, JUEVES);
    expect(celdas.get('65POF|Hogar')?.[0].nombre).toBe('Mario Patiño');
  });
});

describe('una auditoría sin validar y SIN líneas no cuenta (la «Comida 2» repetida de 65POF, 160081)', () => {
  const repetida = aud('99REC/DT/160081', 'Comida 2', 'Mario Patiño', {
    estado: 'confirmed', validadoEn: null, asignadoEn: null, registros: 0, programadoEn: '2026-12-11 11:39:39' });

  it('no va a la celda', () => {
    expect(auditoriasPorCelda([repetida], NOMBRES, JUEVES).size).toBe(0);
  });

  it('ni a la franja de lo auditado hoy', () => {
    expect(auditadoDeOtrosDias([repetida], NOMBRES, '2026-12-11', new Map())).toEqual([]);
  });

  it('una sin validar CON líneas sí cuenta: la están haciendo', () => {
    expect(auditoriasPorCelda([{ ...repetida, registros: 100, estado: 'assigned' }], NOMBRES, JUEVES).size).toBe(1);
  });
});
