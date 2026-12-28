import { describe, it, expect } from 'vitest';
import {
  aColacion, aplicarQuitados, claveQuitados, clavesViejas, devolver, ESPERA_COLACION_MS, leerQuitados, quitar,
} from '../quitarDelAviso';
import type { AlertasDePicking, SinTanda } from '../alertasDePicking';

// El caso real del lunes 28/12/2026: Cristian Flores (Pickers 16, Chocolates) validó su último abastecimiento a las
// 10:36 y salió a una cita médica; el coordinador lo quiere fuera del aviso, sin lista. Pickers 17 está almorzando.
const ms = (iso: string) => Date.parse(iso);
const flores: SinTanda = { cuenta: 'Pickers 16', especialidad: 'chocolates', ultimaTienda: '62PLD', ultimaTanda: 'BATCH/DT/78010',
  validadaEn: ms('2026-12-28T13:36:14Z'), minutos: 133, colacion: false };
const camilo: SinTanda = { cuenta: 'Pickers 17', especialidad: 'seco', ultimaTienda: '57CAS', ultimaTanda: 'BATCH/DT/78044',
  validadaEn: ms('2026-12-28T16:18:00Z'), minutos: 18, colacion: true };
const alertas: AlertasDePicking = { tandasLargas: [], sinTanda: [flores, camilo] };
/** 13:40 de Chile: cuando se marcan. */
const marca = ms('2026-12-28T16:40:00Z');

describe('aplicarQuitados', () => {
  it('sin marcas, el aviso sale como siempre y nadie está en colación', () => {
    const r = aplicarQuitados(alertas, [], marca);
    expect(r.alertas.sinTanda).toEqual([flores, camilo]);
    expect(r.enColacion).toEqual([]);
  });

  it('la × lo saca del aviso y no lo deja en ninguna lista; a los demás no los toca', () => {
    const r = aplicarQuitados(alertas, quitar([], flores, marca), marca);
    expect(r.alertas.sinTanda.map(s => s.cuenta)).toEqual(['Pickers 17']);
    expect(r.enColacion).toEqual([]);
  });

  it('«Colación» lo pasa a «En colación», con la hora a la que vuelve a avisar: una hora después de marcarla', () => {
    const r = aplicarQuitados(alertas, aColacion([], camilo, marca), marca + 10 * 60_000);
    expect(r.alertas.sinTanda.map(s => s.cuenta)).toEqual(['Pickers 16']);
    expect(r.enColacion).toEqual([{ ...camilo, vuelveEn: marca + ESPERA_COLACION_MS }]);
    expect(ESPERA_COLACION_MS).toBe(60 * 60_000);
  });

  it('si a la hora sigue sin tanda, vuelve al aviso', () => {
    const r = aplicarQuitados(alertas, aColacion([], camilo, marca), marca + ESPERA_COLACION_MS);
    expect(r.alertas.sinTanda.map(s => s.cuenta)).toEqual(['Pickers 16', 'Pickers 17']);
    expect(r.enColacion).toEqual([]);
  });

  it('si vuelve y valida algo, el aviso lo retoma solo, se haya marcado con la × o con «Colación»', () => {
    const volvio = { ...flores, validadaEn: ms('2026-12-28T18:05:00Z'), minutos: 20 };
    const almorzo = { ...camilo, validadaEn: ms('2026-12-28T17:20:00Z'), minutos: 16 };
    const r = aplicarQuitados({ tandasLargas: [], sinTanda: [volvio, almorzo] },
      aColacion(quitar([], flores, marca), camilo, marca), marca + 50 * 60_000);
    expect(r.alertas.sinTanda).toEqual([volvio, almorzo]);
    expect(r.enColacion).toEqual([]);
  });

  it('las tandas de más de 2 h 30 no cambian', () => {
    const larga = { tanda: 'BATCH/DT/1', cuentas: ['Pickers 16'], especialidad: 'chocolates' as const, tiendas: ['62PLD'], sku: 40, desde: flores.validadaEn, minutos: 160 };
    expect(aplicarQuitados({ tandasLargas: [larga], sinTanda: [flores] }, quitar([], flores, marca), marca).alertas.tandasLargas)
      .toEqual([larga]);
  });
});

describe('marcar y devolver', () => {
  it('marcar dos veces la misma cuenta deja una sola, con la última marca', () => {
    const otra = { ...flores, validadaEn: flores.validadaEn + 60_000 };
    expect(quitar(quitar([], flores, marca), otra, marca + 1)).toEqual([
      { cuenta: 'Pickers 16', desde: otra.validadaEn, motivo: 'quitado', marcadoEn: marca + 1 },
    ]);
  });

  it('una colación pasa a × y al revés', () => {
    expect(quitar(aColacion([], camilo, marca), camilo, marca + 5)[0]).toMatchObject({ motivo: 'quitado', marcadoEn: marca + 5 });
    expect(aColacion(quitar([], camilo, marca), camilo, marca + 5)[0]).toMatchObject({ motivo: 'colacion', marcadoEn: marca + 5 });
  });

  it('«Volver a avisar» y «Deshacer» la sacan de la lista', () => {
    expect(devolver(aColacion(quitar([], flores, marca), camilo, marca), 'Pickers 16')).toEqual([
      { cuenta: 'Pickers 17', desde: camilo.validadaEn, motivo: 'colacion', marcadoEn: marca },
    ]);
  });
});

describe('lo guardado en el navegador', () => {
  it('se lee lo que se guardó', () => {
    const lista = aColacion(quitar([], flores, marca), camilo, marca);
    expect(leerQuitados(JSON.stringify(lista))).toEqual(lista);
  });

  it('lo guardado con la × de antes (sin motivo) es una ×, marcada cuando validó', () => {
    expect(leerQuitados('[{"cuenta":"Pickers 16","desde":5}]')).toEqual([{ cuenta: 'Pickers 16', desde: 5, motivo: 'quitado', marcadoEn: 5 }]);
  });

  it('un motivo desconocido es una ×', () => {
    expect(leerQuitados('[{"cuenta":"Pickers 4","desde":5,"motivo":"otro","marcadoEn":9}]'))
      .toEqual([{ cuenta: 'Pickers 4', desde: 5, motivo: 'quitado', marcadoEn: 9 }]);
  });

  it('vacío, roto o con datos sueltos es una lista vacía, sin romper la pantalla', () => {
    expect(leerQuitados(null)).toEqual([]);
    expect(leerQuitados('{no es json')).toEqual([]);
    expect(leerQuitados('{"cuenta":"Pickers 16"}')).toEqual([]);
    expect(leerQuitados('[{"cuenta":"Pickers 16"},{"cuenta":"","desde":1},{"cuenta":"Pickers 4","desde":5,"motivo":"colacion","marcadoEn":7}]'))
      .toEqual([{ cuenta: 'Pickers 4', desde: 5, motivo: 'colacion', marcadoEn: 7 }]);
  });

  it('cada día tiene su clave, y al otro día se parte de cero: se borran las de otros días y nada más', () => {
    expect(claveQuitados('2026-12-28')).toBe('planilla_sin_aviso_2026-12-28');
    expect(clavesViejas(['planilla_sin_aviso_2026-12-27', 'planilla_sin_aviso_2026-12-28', 'planilla_ver_horas'], '2026-12-28'))
      .toEqual(['planilla_sin_aviso_2026-12-27']);
  });
});
