import { describe, it, expect } from 'vitest';
import {
  CONFIG_POR_DEFECTO, contadoresDelTablero, diasDesde, duplicadosPendientes, esSinProgramar,
  esTrabajoAbierto, estaEnEspera, fichasDelTablero, sinClasificar, solicitudesEnEspera, textoAlerta,
  textoEsperandoDesde,
} from '../tablero';
import type { SolicitudMant, TiendaMant } from '../../tipos';

let n = 0;
const sol = (p: Partial<SolicitudMant> = {}): SolicitudMant => ({
  id: `s${++n}`, codigoTienda: '26ALC', nombreTienda: 'Alcántara', categoria: null, descripcion: 'd',
  urgencia: null, estado: 'pendiente', origen: 'app', duplicadaDe: null, esperaMotivo: null, esperaDesde: null, esperaNota: null,
  creadaPorNombre: null, creadaEn: '2026-11-21T13:00:00Z', fotos: [], comentarios: [], piezas: [], ...p,
});
const tiendas: TiendaMant[] = [
  { codigo: '26ALC', nombre: 'Alcántara', zona: 'RM' },
  { codigo: '31TLC', nombre: 'Talca', zona: 'Ruta Sur' },
];
const ahora = new Date('2026-11-21T15:00:00Z');

describe('esTrabajoAbierto / esSinProgramar', () => {
  it('cerrada, descartada o unida no es trabajo abierto', () => {
    expect(esTrabajoAbierto(sol())).toBe(true);
    expect(esTrabajoAbierto(sol({ estado: 'cerrada' }))).toBe(false);
    expect(esTrabajoAbierto(sol({ estado: 'descartada' }))).toBe(false);
    expect(esTrabajoAbierto(sol({ duplicadaDe: 'x' }))).toBe(false);
  });

  it('pendiente y no_resuelta están sin programar; programada no', () => {
    expect(esSinProgramar(sol())).toBe(true);
    expect(esSinProgramar(sol({ estado: 'no_resuelta' }))).toBe(true);
    expect(esSinProgramar(sol({ estado: 'programada' }))).toBe(false);
  });
});

describe('duplicadosPendientes', () => {
  const a = sol({ id: 'a', categoria: 'Eléctrico', creadaEn: '2026-11-10T10:00:00Z' });
  const b = sol({ id: 'b', categoria: 'eléctrico', creadaEn: '2026-11-20T10:00:00Z' });

  it('misma tienda y categoría: la más vieja es la original', () => {
    const [p] = duplicadosPendientes([b, a]);
    expect([p.original.id, p.posible.id]).toEqual(['a', 'b']);
  });

  it('un par marcado «no es duplicado» no vuelve', () => {
    expect(duplicadosPendientes([a, b], [{ originalId: 'a', posibleId: 'b' }])).toEqual([]);
  });

  it('una ya unida no forma par', () => {
    expect(duplicadosPendientes([a, { ...b, duplicadaDe: 'a', estado: 'descartada' }])).toEqual([]);
  });
});

describe('sinClasificar', () => {
  it('solo pendientes sin urgencia, de la más vieja a la más nueva', () => {
    const vieja = sol({ creadaEn: '2026-11-01T10:00:00Z' });
    const nueva = sol({ creadaEn: '2026-11-20T10:00:00Z' });
    const lista = [nueva, sol({ urgencia: 'leve' }), vieja, sol({ estado: 'descartada' })];
    expect(sinClasificar(lista, []).map(s => s.id)).toEqual([vieja.id, nueva.id]);
  });

  it('la que espera decisión de duplicado no aparece dos veces', () => {
    const a = sol({ id: 'a2', categoria: 'Gas', creadaEn: '2026-11-10T10:00:00Z', urgencia: 'media' });
    const b = sol({ id: 'b2', categoria: 'Gas' });
    const pend = duplicadosPendientes([a, b]);
    expect(sinClasificar([a, b], pend)).toEqual([]);
  });
});

describe('diasDesde', () => {
  it('cuenta días de Chile', () => {
    expect(diasDesde('2026-11-21T04:00:00Z', ahora)).toBe(0);
    expect(diasDesde('2026-11-21T02:00:00Z', ahora)).toBe(1);
    expect(diasDesde('2026-11-09T15:00:00Z', ahora)).toBe(12);
  });
});

describe('textoEsperandoDesde', () => {
  it('fecha de Chile y días que van', () => {
    expect(textoEsperandoDesde('2026-11-09T15:00:00Z', ahora)).toBe('09-11-2026 · 12 días');
  });

  it('un día va en singular', () => {
    expect(textoEsperandoDesde('2026-11-21T02:00:00Z', ahora)).toMatch(/· 1 día$/);
  });

  it('puesta hoy: cero días', () => {
    expect(textoEsperandoDesde('2026-11-21T04:00:00Z', ahora)).toMatch(/· 0 días$/);
  });

  it('sin fecha, o con una fecha que no se lee, es una raya', () => {
    expect(textoEsperandoDesde(null, ahora)).toBe('—');
    expect(textoEsperandoDesde(undefined, ahora)).toBe('—');
    expect(textoEsperandoDesde('basura', ahora)).toBe('—');
  });
});

describe('fichasDelTablero', () => {
  it('el ejemplo del plan: 7 sin programar, 1 urgente, 12 días → 18 puntos', () => {
    const lista = [
      sol({ urgencia: 'urgente', creadaEn: '2026-11-09T15:00:00Z' }),
      ...Array.from({ length: 6 }, () => sol({ urgencia: 'leve' })),
    ];
    const [f] = fichasDelTablero(lista, tiendas, CONFIG_POR_DEFECTO, [], ahora);
    expect(f).toMatchObject({ codigoTienda: '26ALC', abiertas: 7, sinProgramar: 7, urgentes: 1, diasMasAntigua: 12, puntaje: 18 });
    expect(f.nivel).toBe('roja');
  });

  it('las tiendas sin nada abierto no aparecen', () => {
    const f = fichasDelTablero([sol({ estado: 'cerrada' })], tiendas, CONFIG_POR_DEFECTO, [], ahora);
    expect(f).toEqual([]);
  });

  it('ordena por puntaje: la tienda con una urgente va primero', () => {
    const lista = [sol({ codigoTienda: '31TLC' }), sol({ codigoTienda: '31TLC' }), sol({ urgencia: 'urgente' })];
    expect(fichasDelTablero(lista, tiendas, CONFIG_POR_DEFECTO, [], ahora).map(f => f.codigoTienda)).toEqual(['26ALC', '31TLC']);
  });

  it('el posible duplicado no suma al conteo mientras no se decida, pero sí cuenta para revisar', () => {
    const a = sol({ categoria: 'Eléctrico', creadaEn: '2026-11-10T10:00:00Z', urgencia: 'media' });
    const b = sol({ categoria: 'Eléctrico' });
    const [f] = fichasDelTablero([a, b], tiendas, CONFIG_POR_DEFECTO, [], ahora);
    expect(f.abiertas).toBe(1);
    expect(f.porRevisar).toBe(1);
  });

  it('con «no es duplicado» las dos suman', () => {
    const a = sol({ id: 'x1', categoria: 'Eléctrico', creadaEn: '2026-11-10T10:00:00Z' });
    const b = sol({ id: 'x2', categoria: 'Eléctrico' });
    const [f] = fichasDelTablero([a, b], tiendas, CONFIG_POR_DEFECTO, [{ originalId: 'x1', posibleId: 'x2' }], ahora);
    expect(f.abiertas).toBe(2);
  });

  it('una tienda que no está en el catálogo igual aparece, con su código', () => {
    const [f] = fichasDelTablero([sol({ codigoTienda: '99ZZZ', nombreTienda: '99ZZZ' })], tiendas, CONFIG_POR_DEFECTO, [], ahora);
    expect(f).toMatchObject({ codigoTienda: '99ZZZ', zona: 'Sin zona' });
  });

  it('respeta los umbrales de la configuración', () => {
    const lista = Array.from({ length: 3 }, () => sol({ urgencia: 'leve' }));
    const [f] = fichasDelTablero(lista, tiendas, { ...CONFIG_POR_DEFECTO, umbralTotal: 2, umbralSinProgramar: 10 }, [], ahora);
    expect(f.nivel).toBe('ambar');
  });
});

describe('contadoresDelTablero', () => {
  it('suma abiertas, urgentes, tiendas en alerta y lo que espera revisión', () => {
    const lista = [sol({ urgencia: 'urgente' }), sol(), sol({ codigoTienda: '31TLC', urgencia: 'leve' })];
    const fichas = fichasDelTablero(lista, tiendas, CONFIG_POR_DEFECTO, [], ahora);
    expect(contadoresDelTablero(fichas, lista)).toEqual({ abiertas: 3, tiendasEnAlerta: 1, urgentes: 1, porRevisar: 1 });
  });
});

describe('textoAlerta', () => {
  it('se lee en castellano', () => {
    expect(textoAlerta({ tipo: 'urgencia', nivel: 'roja', valor: 1 })).toBe('1 urgente');
    expect(textoAlerta({ tipo: 'sin_programar', nivel: 'roja', valor: 6 })).toBe('6 sin programar');
    expect(textoAlerta({ tipo: 'antiguedad', nivel: 'ambar', valor: 9 })).toBe('la más antigua: 9 días');
  });

  it('con uno, en singular: «1 abierta», «1 día»', () => {
    expect(textoAlerta({ tipo: 'volumen_total', nivel: 'ambar', valor: 1 })).toBe('1 abierta');
    expect(textoAlerta({ tipo: 'volumen_total', nivel: 'roja', valor: 8 })).toBe('8 abiertas');
    expect(textoAlerta({ tipo: 'antiguedad', nivel: 'ambar', valor: 1 })).toBe('la más antigua: 1 día');
  });
});

describe('en espera', () => {
  const espera = (p: Partial<SolicitudMant> = {}) =>
    sol({ esperaMotivo: 'aprobacion', esperaDesde: '2026-11-25T12:00:00Z', ...p });

  it('lo que espera no está sin programar, pero sigue abierto', () => {
    const s = espera();
    expect(estaEnEspera(s)).toBe(true);
    expect(esSinProgramar(s)).toBe(false);
    expect(esTrabajoAbierto(s)).toBe(true);
  });

  it('suma a abiertas, no a sin programar ni a los días de la más antigua', () => {
    // El caso del patio de Luis Pasteur: 586 días esperando una aprobación.
    const vieja = espera({ creadaEn: '2025-04-23T12:00:00Z' });
    const nueva = sol({ creadaEn: '2026-11-19T15:00:00Z' });
    const [f] = fichasDelTablero([vieja, nueva], tiendas, CONFIG_POR_DEFECTO, [], ahora);
    expect(f).toMatchObject({ abiertas: 2, sinProgramar: 1, diasMasAntigua: 2, enEspera: 1, motivosEspera: ['aprobacion'] });
    expect(f.alertas.map(a => a.tipo)).not.toContain('antiguedad');
  });

  it('los motivos de una tienda no se repiten', () => {
    const [f] = fichasDelTablero([espera(), espera(), espera({ esperaMotivo: 'compra' })], tiendas, CONFIG_POR_DEFECTO, [], ahora);
    expect(f.motivosEspera.sort()).toEqual(['aprobacion', 'compra']);
  });

  it('lo que espera ya no está «por revisar» aunque no tenga urgencia', () => {
    expect(sinClasificar([espera()], [])).toEqual([]);
  });

  it('la lista de espera: solo abiertas, la que espera hace más tiempo primero', () => {
    const a = espera({ esperaDesde: '2026-11-28T12:00:00Z' });
    const b = espera({ esperaDesde: '2026-11-02T12:00:00Z' });
    const c = espera({ estado: 'descartada' });
    expect(solicitudesEnEspera([a, b, c, sol()]).map(x => x.id)).toEqual([b.id, a.id]);
  });
});
