import { describe, it, expect } from 'vitest';
import { aplicarQuitados, claveQuitados, clavesViejas, devolver, leerQuitados, quitar } from '../quitarDelAviso';
import type { AlertasDePicking, SinTanda } from '../alertasDePicking';

// El caso real del lunes 28/12/2026: Cristian Flores (Pickers 16, Chocolates) validó su último abastecimiento a las
// 10:36 y salió a una cita médica. El coordinador lo quiere fuera del aviso.
const ms = (iso: string) => Date.parse(iso);
const flores: SinTanda = { cuenta: 'Pickers 16', especialidad: 'chocolates', ultimaTienda: '62PLD', validadaEn: ms('2026-12-28T13:36:14Z'), minutos: 133, colacion: false };
const camilo: SinTanda = { cuenta: 'Pickers 17', especialidad: 'seco', ultimaTienda: '57CAS', validadaEn: ms('2026-12-28T15:31:00Z'), minutos: 18, colacion: true };
const alertas: AlertasDePicking = { tandasLargas: [], sinTanda: [flores, camilo] };

describe('aplicarQuitados', () => {
  it('sin quitados, el aviso sale como siempre', () => {
    const r = aplicarQuitados(alertas, []);
    expect(r.alertas.sinTanda).toEqual([flores, camilo]);
    expect(r.fuera).toEqual([]);
  });

  it('la × lo saca del aviso y lo deja en «Quitados»; a los demás no los toca', () => {
    const r = aplicarQuitados(alertas, quitar([], flores));
    expect(r.alertas.sinTanda.map(s => s.cuenta)).toEqual(['Pickers 17']);
    expect(r.fuera.map(s => s.cuenta)).toEqual(['Pickers 16']);
  });

  it('si vuelve y valida algo, el aviso lo retoma solo', () => {
    const volvio = { ...flores, validadaEn: ms('2026-12-28T18:05:00Z'), minutos: 20 };
    const r = aplicarQuitados({ tandasLargas: [], sinTanda: [volvio] }, quitar([], flores));
    expect(r.alertas.sinTanda).toEqual([volvio]);
    expect(r.fuera).toEqual([]);
  });

  it('las tandas de más de 2 h 30 no cambian', () => {
    const larga = { tanda: 'BATCH/DT/1', cuentas: ['Pickers 16'], especialidad: 'chocolates' as const, tiendas: ['62PLD'], sku: 40, desde: flores.validadaEn, minutos: 160 };
    expect(aplicarQuitados({ tandasLargas: [larga], sinTanda: [flores] }, quitar([], flores)).alertas.tandasLargas).toEqual([larga]);
  });
});

describe('quitar y devolver', () => {
  it('quitar dos veces la misma cuenta deja una sola, con la última validación', () => {
    const otra = { ...flores, validadaEn: flores.validadaEn + 60_000 };
    expect(quitar(quitar([], flores), otra)).toEqual([{ cuenta: 'Pickers 16', desde: otra.validadaEn }]);
  });
  it('«Volver a avisar» la saca de la lista', () => {
    expect(devolver(quitar(quitar([], flores), camilo), 'Pickers 16')).toEqual([{ cuenta: 'Pickers 17', desde: camilo.validadaEn }]);
  });
});

describe('lo guardado en el navegador', () => {
  it('se lee lo que se guardó', () => {
    const lista = quitar([], flores);
    expect(leerQuitados(JSON.stringify(lista))).toEqual(lista);
  });
  it('vacío, roto o con datos sueltos es una lista vacía, sin romper la pantalla', () => {
    expect(leerQuitados(null)).toEqual([]);
    expect(leerQuitados('{no es json')).toEqual([]);
    expect(leerQuitados('{"cuenta":"Pickers 16"}')).toEqual([]);
    expect(leerQuitados('[{"cuenta":"Pickers 16"},{"cuenta":"","desde":1},{"cuenta":"Pickers 4","desde":5}]'))
      .toEqual([{ cuenta: 'Pickers 4', desde: 5 }]);
  });
  it('cada día tiene su clave, y al otro día se parte de cero: se borran las de otros días y nada más', () => {
    expect(claveQuitados('2026-12-28')).toBe('planilla_sin_aviso_2026-12-28');
    expect(clavesViejas(['planilla_sin_aviso_2026-12-27', 'planilla_sin_aviso_2026-12-28', 'planilla_ver_horas'], '2026-12-28'))
      .toEqual(['planilla_sin_aviso_2026-12-27']);
  });
});
