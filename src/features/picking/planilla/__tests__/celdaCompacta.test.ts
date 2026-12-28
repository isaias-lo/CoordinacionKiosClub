import { describe, it, expect } from 'vitest';
import { estadoCompacto, leerVerHoras, mapaDeTandasLargas } from '../celdaCompacta';

// Diciembre: Chile está en UTC-3 y Odoo guarda la hora en UTC. Casos del jueves 24/12/2026 a las 11:00.
const a11 = new Date('2026-12-24T14:00:00Z');
// Simon Sabathier en 50PTM: asignado a las 08:09, se validó recién a las 11:24.
const simon = { asignadoEn: '2026-12-24 11:09:00', validadoEn: null, tanda: 'BATCH/DT/78031' };
// Un movimiento asignado a las 10:14 y todavía sin validar.
const enCurso = { asignadoEn: '2026-12-24 13:14:00', validadoEn: null, tanda: 'BATCH/DT/78090' };
// Uno ya validado: 08:04–09:21.
const hecho = { asignadoEn: '2026-12-24 11:04:00', validadoEn: '2026-12-24 12:21:00', tanda: 'BATCH/DT/78002' };

describe('estadoCompacto', () => {
  const largas = mapaDeTandasLargas([{ tanda: 'BATCH/DT/78031', minutos: 171 }]);

  it('la tanda que pasó las 2 h 30 va en alerta, con el tiempo de la tanda', () => {
    expect(estadoCompacto(simon, a11, largas)).toMatchObject({ marca: 'alerta', tiempo: '2 h 51' });
  });
  it('lo que corre y no está en la alerta va en curso, con lo que lleva', () => {
    expect(estadoCompacto(enCurso, a11, largas)).toMatchObject({ marca: 'curso', tiempo: '46 min' });
  });
  it('lo validado va en verde (28/12), sin tiempo al lado, y trae su línea para el detalle', () => {
    const e = estadoCompacto(hecho, a11, largas);
    expect(e.marca).toBe('validado');
    expect(e.tiempo).toBeNull();
    expect(e.linea).toMatchObject({ estado: 'listo', duracion: '1 h 17' });
  });
  it('en alerta manda el tiempo de la tanda, aunque el movimiento se haya asignado después', () => {
    const tardio = { ...simon, asignadoEn: '2026-12-24 12:30:00' };
    expect(estadoCompacto(tardio, a11, largas)).toMatchObject({ marca: 'alerta', tiempo: '2 h 51' });
  });
  it('sin reloj todavía (antes del primer efecto) no marca nada', () => {
    expect(estadoCompacto(simon, null, largas)).toEqual({ marca: 'nada', tiempo: null, linea: null });
  });
  it('sin tanda no puede estar en la alerta', () => {
    expect(estadoCompacto({ ...enCurso, tanda: null }, a11, largas).marca).toBe('curso');
  });
  it('validado sin hora de asignación también va en verde: sale de la validación, no de la línea', () => {
    const e = estadoCompacto({ asignadoEn: null, validadoEn: '2026-12-24 12:36:59', tanda: null }, a11, largas);
    expect(e).toEqual({ marca: 'validado', tiempo: null, linea: null });
  });
  it('en una tanda que pasó las 2 h 30, lo ya validado va en verde y lo abierto sigue en rojo', () => {
    expect(estadoCompacto({ ...hecho, tanda: 'BATCH/DT/78031' }, a11, largas).marca).toBe('validado');
    expect(estadoCompacto(simon, a11, largas).marca).toBe('alerta');
  });
  it('lo validado no depende del reloj: va en verde aunque el reloj todavía no monte', () => {
    expect(estadoCompacto(hecho, null, largas)).toEqual({ marca: 'validado', tiempo: null, linea: null });
  });
});

describe('mapaDeTandasLargas', () => {
  it('sin alertas (otro día, o antes de cargar) queda vacío', () => {
    expect(mapaDeTandasLargas(null).size).toBe(0);
  });
  it('limpia los espacios del nombre de la tanda', () => {
    expect(mapaDeTandasLargas([{ tanda: ' BATCH/DT/1 ', minutos: 160 }]).get('BATCH/DT/1')).toBe(160);
  });
});

describe('leerVerHoras', () => {
  it('apagado salvo que esté prendido', () => {
    expect(leerVerHoras('1')).toBe(true);
    expect(leerVerHoras('0')).toBe(false);
    expect(leerVerHoras(null)).toBe(false);
  });
});
