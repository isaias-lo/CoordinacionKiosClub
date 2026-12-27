import { describe, it, expect } from 'vitest';
import { delDia, diaDeInstante, diaParaTienda, listaDeNombres, ultimasVisitas } from '../visitaTienda';

const trabajo = (id: number, solicitud_id: string, parada_id: number, p: Record<string, unknown> = {}) => ({
  id, solicitud_id, parada_id, resultado: null, resultado_en: null, resultado_por_nombre: null, cierre_en: null, ...p,
});

describe('ultimasVisitas', () => {
  const paradas = [
    { id: 1, ruta_id: 'r21', llegada_en: '2026-12-21T13:00:00Z' },
    { id: 2, ruta_id: 'r28', llegada_en: null },
    { id: 3, ruta_id: 'r28', llegada_en: null },
  ];
  const rutas = [
    { id: 'r21', fecha: '2026-12-21', tecnico_nombres: ['Pedro Rojas'] },
    { id: 'r28', fecha: '2026-12-28', tecnico_nombres: ['Pedro Rojas', 'Luis Soto', ' '] },
  ];

  it('arma la visita con el día, los técnicos, la llegada y quién lo marcó', () => {
    const v = ultimasVisitas([trabajo(10, 'a', 1, {
      resultado: 'listo', resultado_en: '2026-12-21T14:00:00Z', resultado_por_nombre: ' Pedro Rojas ', cierre_en: '2026-12-22T12:00:00Z',
    })], paradas, rutas).get('a');
    expect(v).toEqual({
      fecha: '2026-12-21', tecnicos: ['Pedro Rojas'], llegadaEn: '2026-12-21T13:00:00Z', resultado: 'listo',
      resultadoEn: '2026-12-21T14:00:00Z', resultadoPorNombre: 'Pedro Rojas', cierreEn: '2026-12-22T12:00:00Z',
    });
  });

  it('si pasó por dos rutas, gana la del día más nuevo aunque venga primero en la lista', () => {
    const v = ultimasVisitas([
      trabajo(30, 'a', 2), trabajo(10, 'a', 1, { resultado: 'no_se_pudo', resultado_en: '2026-12-21T14:00:00Z' }),
    ], paradas, rutas).get('a');
    expect(v?.fecha).toBe('2026-12-28');
    expect(v?.resultado).toBeNull();
  });

  it('el mismo día, gana el trabajo más nuevo; los nombres vacíos de la ruta no cuentan', () => {
    const v = ultimasVisitas([trabajo(31, 'a', 3), trabajo(30, 'a', 2, { resultado: 'listo', resultado_en: 'x' })], paradas, rutas).get('a');
    expect(v?.resultado).toBeNull();
    expect(v?.tecnicos).toEqual(['Pedro Rojas', 'Luis Soto']);
  });

  it('un trabajo sin su parada o sin su ruta no inventa una visita', () => {
    const m = ultimasVisitas([trabajo(1, 'a', 99), trabajo(2, 'b', 1)], paradas, []);
    expect(m.size).toBe(0);
  });

  it('un resultado que la app no conoce queda en null', () => {
    expect(ultimasVisitas([trabajo(1, 'a', 1, { resultado: 'raro' })], paradas, rutas).get('a')?.resultado).toBeNull();
  });
});

describe('diaParaTienda', () => {
  const hoy = '2026-12-27'; // domingo

  it('hoy, mañana y ayer', () => {
    expect(diaParaTienda('2026-12-27', hoy)).toBe('hoy');
    expect(diaParaTienda('2026-12-28', hoy)).toBe('mañana');
    expect(diaParaTienda('2026-12-26', hoy)).toBe('ayer');
  });

  it('dentro de una semana, con el día de la semana', () => {
    expect(diaParaTienda('2026-12-30', hoy)).toBe('el miércoles 30');
    expect(diaParaTienda('2026-12-21', hoy)).toBe('el lunes 21');
    expect(diaParaTienda('2027-01-02', hoy)).toBe('el sábado 2');
  });

  it('más lejos, con día y mes', () => {
    expect(diaParaTienda('2027-01-04', hoy)).toBe('el 4/1');
    expect(diaParaTienda('2026-12-19', hoy)).toBe('el 19/12');
  });

  it('una fecha ilegible no inventa nada', () => {
    expect(diaParaTienda('mañana', hoy)).toBe('');
  });
});

describe('delDia y diaDeInstante', () => {
  it('«del lunes 21», «de ayer»', () => {
    expect(delDia('2026-12-21', '2026-12-27')).toBe('del lunes 21');
    expect(delDia('2026-12-26', '2026-12-27')).toBe('de ayer');
    expect(delDia('x', '2026-12-27')).toBe('');
  });

  it('el día de un instante se cuenta en Chile: las 23:30 del sábado no son domingo', () => {
    expect(diaDeInstante('2026-12-27T02:30:00Z', '2026-12-27')).toBe('ayer');
    expect(diaDeInstante('2026-12-27T15:00:00Z', '2026-12-27')).toBe('hoy');
  });
});

describe('listaDeNombres', () => {
  it('uno, dos y tres o más', () => {
    expect(listaDeNombres([])).toBe('');
    expect(listaDeNombres(['Pedro Rojas'])).toBe('Pedro Rojas');
    expect(listaDeNombres(['Pedro Rojas', 'Luis Soto'])).toBe('Pedro Rojas y Luis Soto');
    expect(listaDeNombres(['Ana', 'Pedro', ' ', 'Luis'])).toBe('Ana, Pedro y Luis');
  });
});
