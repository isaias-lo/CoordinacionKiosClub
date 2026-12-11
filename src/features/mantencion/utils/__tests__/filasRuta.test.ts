import { describe, it, expect } from 'vitest';
import {
  MAX_DIAS_RANGO, materialDeFila, rangoDeRutas, rutasDeFilas, trabajoDeFila,
  type FilaParada, type FilaRuta, type FilaTrabajo, type LugarRuta,
} from '../filasRuta';
import { esTecnico, veTodo } from '../permisoMantencion';

const ruta = (p: Partial<FilaRuta> = {}): FilaRuta => ({
  id: 'r1', fecha: '2026-12-12', tecnico_ids: ['t1'], tecnico_nombres: ['Pedro'],
  creada_por_nombre: 'Jesus', created_at: '2026-12-11T15:00:00Z', ...p,
});
const parada = (p: Partial<FilaParada> = {}): FilaParada => ({ id: 1, ruta_id: 'r1', orden: 1, codigo_tienda: '11ILC', llegada_en: null, ...p });
const trabajo = (p: Partial<FilaTrabajo> = {}): FilaTrabajo => ({
  id: 10, parada_id: 1, solicitud_id: 's1', resultado: null, motivo: null, texto: null, resultado_en: null,
  resultado_por_nombre: null, cierre: null, cierre_nota: null, cierre_en: null, ...p,
});
const lugares = new Map<string, LugarRuta>([
  ['11ILC', { nombre: 'Isabel la Católica', direccion: 'Av. Américo Vespucio Sur 1463, Las Condes', lat: -33.4262, lon: -70.577 }],
  ['02SCL', { nombre: 'San Carlos de Apoquindo', direccion: null, lat: -33.3919, lon: -70.5065 }],
]);

describe('rutasDeFilas', () => {
  it('arma la ruta con sus paradas en orden y los trabajos de cada una', () => {
    const [r] = rutasDeFilas(
      [ruta()],
      [parada({ id: 2, orden: 2, codigo_tienda: '02SCL' }), parada({ id: 1, orden: 1 })],
      [trabajo({ id: 11, parada_id: 2, solicitud_id: 's2' }), trabajo()],
      lugares,
    );
    expect(r.tecnicos).toEqual([{ id: 't1', nombre: 'Pedro' }]);
    expect(r.paradas.map(p => p.codigoTienda)).toEqual(['11ILC', '02SCL']);
    expect(r.paradas[0]).toMatchObject({ nombreTienda: 'Isabel la Católica', lat: -33.4262, trabajos: [{ id: 10, solicitudId: 's1' }] });
    expect(r.paradas[1].trabajos.map(t => t.solicitudId)).toEqual(['s2']);
  });

  it('dos técnicos juntos quedan los dos, con su nombre', () => {
    const [r] = rutasDeFilas([ruta({ tecnico_ids: ['t1', 't2'], tecnico_nombres: ['Pedro', 'Juan'] })], [], [], lugares);
    expect(r.tecnicos.map(t => t.nombre)).toEqual(['Pedro', 'Juan']);
  });

  it('una tienda que no está en el catálogo aparece igual, con su código y sin coordenadas', () => {
    const [r] = rutasDeFilas([ruta()], [parada({ codigo_tienda: 'CD' })], [], lugares);
    expect(r.paradas[0]).toMatchObject({ nombreTienda: 'CD', lat: null, lon: null });
  });

  it('el código de tienda se busca sin importar mayúsculas', () => {
    const [r] = rutasDeFilas([ruta()], [parada({ codigo_tienda: '11ilc' })], [], lugares);
    expect(r.paradas[0].nombreTienda).toBe('Isabel la Católica');
  });

  it('las paradas de otra ruta no se mezclan', () => {
    const rs = rutasDeFilas([ruta(), ruta({ id: 'r2', fecha: '2026-12-13' })],
      [parada(), parada({ id: 5, ruta_id: 'r2', codigo_tienda: '02SCL' })], [], lugares);
    expect(rs.map(r => r.paradas.length)).toEqual([1, 1]);
    expect(rs[1].paradas[0].codigoTienda).toBe('02SCL');
  });

  it('las rutas salen por fecha', () => {
    const rs = rutasDeFilas([ruta({ id: 'b', fecha: '2026-12-14' }), ruta({ id: 'a', fecha: '2026-12-12' })], [], [], lugares);
    expect(rs.map(r => r.id)).toEqual(['a', 'b']);
  });
});

describe('trabajoDeFila / materialDeFila', () => {
  it('un valor que no se reconoce queda en null, no en un texto que la pantalla no sabe pintar', () => {
    const t = trabajoDeFila(trabajo({ resultado: 'raro', motivo: 'flojera', cierre: '?' }));
    expect(t).toMatchObject({ resultado: null, motivo: null, cierre: null });
  });

  it('un trabajo listo y cerrado se lee completo', () => {
    const t = trabajoDeFila(trabajo({ resultado: 'listo', resultado_en: 'x', texto: 'ok', cierre: 'cerrada', cierre_en: 'y' }));
    expect(t).toMatchObject({ resultado: 'listo', texto: 'ok', cierre: 'cerrada' });
  });

  it('un material que falta trae su estado; uno usado, no', () => {
    const base = { id: 1, solicitud_id: 's', trabajo_id: 10, material: 'Foco', cantidad: 1, reportado_por_nombre: 'Pedro', created_at: 'x' };
    expect(materialDeFila({ ...base, tipo: 'falta', estado: 'pedido' })).toMatchObject({ tipo: 'falta', estado: 'pedido' });
    expect(materialDeFila({ ...base, tipo: 'usado', estado: null })).toMatchObject({ tipo: 'usado', estado: null });
  });
});

describe('rangoDeRutas', () => {
  const hoy = '2026-12-11';

  it('sin parámetros: una semana atrás y un mes adelante', () => {
    expect(rangoDeRutas(null, null, hoy)).toEqual({ desde: '2026-12-04', hasta: '2027-01-10' });
  });

  it('respeta un rango válido', () => {
    expect(rangoDeRutas('2026-12-11', '2026-12-11', hoy)).toEqual({ desde: '2026-12-11', hasta: '2026-12-11' });
  });

  it('un rango al revés se da vuelta', () => {
    expect(rangoDeRutas('2026-12-20', '2026-12-10', hoy)).toEqual({ desde: '2026-12-10', hasta: '2026-12-20' });
  });

  it('un rango demasiado largo se corta: toda consulta lleva tope', () => {
    const r = rangoDeRutas('2026-01-01', '2099-12-31', hoy);
    expect(r.desde).toBe('2026-01-01');
    expect(r.hasta).toBe('2026-04-03');
    expect(MAX_DIAS_RANGO).toBe(92);
  });

  it('lo que no es fecha se ignora', () => {
    expect(rangoDeRutas('ayer', 'DROP TABLE', hoy)).toEqual({ desde: '2026-12-04', hasta: '2027-01-10' });
    expect(rangoDeRutas('2026-13-45', null, hoy).desde).toBe('2026-12-04');
  });
});

describe('esTecnico', () => {
  it('solo el rol de técnico; y el técnico no ve todo', () => {
    expect(esTecnico('tecnico-mantencion')).toBe(true);
    expect(esTecnico('encargado-mantencion')).toBe(false);
    expect(esTecnico(null)).toBe(false);
    expect(veTodo('tecnico-mantencion')).toBe(false);
  });
});
