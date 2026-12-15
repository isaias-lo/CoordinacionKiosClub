import { describe, it, expect } from 'vitest';
import {
  armarViajes, fechaDeCelda, kmRecorrido, leerFilasControl, normalizarCod, PARAMETROS_KM,
  textoTransportista, totalesKm, type TiendaGps,
} from '../informeKm';

// GPS de `tiendas` en producción (14/12/2026).
const TIENDAS = new Map<string, TiendaGps>([
  ['01TPS', { nombre: 'Trapenses', lat: -33.347548, lon: -70.542238 }],
  ['09LEO', { nombre: 'Los Leones', lat: -33.442166, lon: -70.599243 }],
  ['14PF', { nombre: 'Pedro Fontova', lat: -33.366405, lon: -70.670044 }],
  ['19SUB', { nombre: 'Subcentro', lat: -33.413644, lon: -70.583988 }],
  ['20CTC', { nombre: 'Costanera Center', lat: -33.415851, lon: -70.607317 }],
  ['30PHU', { nombre: 'Padre Hurtado', lat: -33.387667, lon: -70.54889 }],
  ['34SMB', { nombre: 'Simon Bolivar', lat: -33.446862, lon: -70.580861 }],
  ['56PZA', { nombre: 'Plaza de Armas', lat: -33.436512, lon: -70.649615 }],
  ['61RIO', { nombre: 'Espacio Rio', lat: null, lon: null }],
]);

const base = { patentes: ['RGZJ70', 'RWVD46'], desde: '2026-09-01', hasta: '2026-12-31', tiendas: TIENDAS, transporte: new Map<string, string>() };

describe('armarViajes — reproduce las filas que la planilla ya tenía', () => {
  it('28/09 RGZJ70: 20CTC, 19SUB, 14PF → 20,322 km línea recta y $13.209', () => {
    const filas = leerFilasControl([
      ['Fecha', 'Dia', 'Tienda', 'Pallets', 'Bultos', 'Patente 1. Vuelta', 'Patente 2. Vuelta'],
      ['28/09/2026', 'Lunes', '20CTC', 3, 2, 'RGZJ70', ''],
      ['28/09/2026', 'Lunes', '19SUB', 2, 0, 'RGZJ70', ''],
      ['28/09/2026', 'Lunes', '14PF', 3, 2, 'RGZJ70', ''],
      ['28/09/2026', 'Lunes', '56PZA', 2, 0, 'TYKK42', ''],
    ]);
    const [v, ...resto] = armarViajes(filas, base);
    expect(resto).toHaveLength(0);
    expect(v.detalleTiendas).toBe('20CTC (Costanera Center), 19SUB (Subcentro), 14PF (Pedro Fontova)');
    expect(v).toMatchObject({ dia: 'Lunes', vuelta: 1, paradas: 3, pallets: 8, bultos: 4, kmLineaRecta: 20.322 });
    expect(v.kmEstimados).toBeCloseTo(26.4186, 4);
    expect(Math.round(v.costo!)).toBe(13209);
  });

  it('13/10: la patente en la columna G es la 2ª vuelta (01TPS sola → 22,966 km)', () => {
    const filas = leerFilasControl([
      ['13/10/2026', 'Martes', '34SMB', 3, 4, 'RGZJ70', ''],
      ['13/10/2026', 'Martes', '01TPS', 4, 5, '', 'RGZJ70'],
    ]);
    const vs = armarViajes(filas, base);
    expect(vs.map(v => [v.vuelta, v.tiendas.join(), v.kmLineaRecta])).toEqual([
      [1, '34SMB', expect.any(Number)],
      [2, '01TPS', 22.966],
    ]);
  });

  it('una tienda sola es ida y vuelta: 30PHU → 18,256 km', () => {
    expect(kmRecorrido(PARAMETROS_KM.cd, [{ lat: -33.387667, lon: -70.54889 }])).toBeCloseTo(18.256, 3);
  });
});

describe('armarViajes — bordes', () => {
  it('respeta el tope superior del rango (hay filas con fecha 2099-12-31)', () => {
    const filas = leerFilasControl([['31/12/2099', 'x', '20CTC', 1, 0, 'RGZJ70', '']]);
    expect(armarViajes(filas, base)).toEqual([]);
  });

  it('sin GPS no inventa kilómetros y dice qué tienda falta', () => {
    const filas = leerFilasControl([['01/12/2026', 'x', '61RIO', 2, 0, 'RGZJ70', '']]);
    const [v] = armarViajes(filas, base);
    expect(v).toMatchObject({ kmLineaRecta: null, kmEstimados: null, costo: null, sinGps: ['61RIO'] });
  });

  it('la misma tienda repetida en la hoja no suma dos veces', () => {
    const filas = leerFilasControl([
      ['01/12/2026', 'x', '20CTC', 2, 1, 'RGZJ70', ''],
      ['01/12/2026', 'x', '20CTC', 2, 1, 'RGZJ70', ''],
    ]);
    expect(armarViajes(filas, base)[0]).toMatchObject({ paradas: 1, pallets: 2 });
  });

  it('toma el transportista de la base por fecha y patente', () => {
    const filas = leerFilasControl([['01/12/2026', 'x', '20CTC', 2, 1, 'rgzj-70', '']]);
    const [v] = armarViajes(filas, { ...base, transporte: new Map([['2026-12-01|RGZJ70', 'Kios Club']]) });
    expect(v.transportista).toBe('Según sistema: Kios Club');
  });

  it('totales suman paradas, pallets y costo, y cuentan días distintos', () => {
    const filas = leerFilasControl([
      ['13/10/2026', 'x', '34SMB', 3, 4, 'RGZJ70', ''],
      ['13/10/2026', 'x', '01TPS', 4, 5, '', 'RGZJ70'],
    ]);
    const t = totalesKm(armarViajes(filas, base));
    expect(t).toMatchObject({ viajes: 2, dias: 1, paradas: 2, pallets: 7, bultos: 9 });
  });
});

describe('lectores', () => {
  it('normalizarCod resuelve los códigos viejos sin número', () => {
    expect(normalizarCod('smb', TIENDAS)).toBe('34SMB');
    expect(normalizarCod('20CTC', TIENDAS)).toBe('20CTC');
    expect(normalizarCod('XYZ', TIENDAS)).toBe('XYZ');
  });

  it('fechaDeCelda entiende dd/mm/aaaa, ISO y el número serial de Sheets', () => {
    expect(fechaDeCelda('5/1/2026')).toBe('2026-01-05');
    expect(fechaDeCelda('2026-12-14')).toBe('2026-12-14');
    expect(fechaDeCelda(46370)).toBe('2026-12-14');
    expect(fechaDeCelda('Fecha')).toBe('');
  });

  it('textoTransportista', () => {
    expect(textoTransportista('Luis Fica')).toBe('Según sistema: Luis Fica');
    expect(textoTransportista('  ')).toBe('Sin transportista registrado en el sistema');
  });
});
