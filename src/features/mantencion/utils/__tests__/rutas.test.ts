import { describe, it, expect } from 'vitest';
import {
  AccionTecnicoSchema, CD, CierreSchema, PublicarRutaSchema, avanceRuta, efectoDeCierre, efectoDeLlegada,
  efectoDeMaterialQueLlego, efectoDePublicar, efectoDeQuitarDeRuta, efectoDeResultado, estadoParada, kmEntre,
  motivoParaNoPublicar, motivoParaNoRutear, notaDeFaltantes, ordenarPorCercania, sePuedeBorrarRuta,
  urlComoLlegar, urlRutaGoogle, type PublicarRuta, type TiendaParaRuta,
} from '../rutas';
import type { SolicitudMant } from '../../tipos';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';

const sol = (p: Partial<SolicitudMant> = {}): SolicitudMant => ({
  id: U1, codigoTienda: '11ILC', nombreTienda: 'Isabel la Católica', categoria: null, descripcion: 'Fuga bajo el lavaplatos',
  urgencia: 'media', estado: 'pendiente', origen: 'app', duplicadaDe: null, esperaMotivo: null, esperaDesde: null, esperaNota: null,
  creadaPorNombre: null, creadaEn: '2026-12-01T13:00:00Z', fotos: [], comentarios: [], piezas: [], ...p,
});

// Coordenadas reales (tabla tiendas).
const ILC = { lat: -33.4262, lon: -70.5770 };
const SCL = { lat: -33.3919, lon: -70.5065 };
const CTC = { lat: -33.4159, lon: -70.6073 };
const FLO = { lat: -33.5279, lon: -70.5758 };

describe('motivoParaNoRutear', () => {
  it('pendiente, clasificada, sin espera, en RM y con ubicación: se puede', () => {
    expect(motivoParaNoRutear(sol(), 'RM', true)).toBeNull();
  });

  it('no_resuelta vuelve a poder programarse', () => {
    expect(motivoParaNoRutear(sol({ estado: 'no_resuelta' }), 'RM', true)).toBeNull();
  });

  it('sin clasificar no: primero pasa por «Por revisar»', () => {
    expect(motivoParaNoRutear(sol({ urgencia: null }), 'RM', true)).toMatch(/clasificar/);
  });

  it('en espera no', () => {
    expect(motivoParaNoRutear(sol({ esperaMotivo: 'compra', esperaDesde: '2026-12-02T10:00:00Z' }), 'RM', true)).toMatch(/espera/);
  });

  it('ya programada no: no puede estar en dos rutas', () => {
    expect(motivoParaNoRutear(sol({ estado: 'programada' }), 'RM', true)).toMatch(/ruta/);
  });

  it('cerrada, descartada o unida no', () => {
    expect(motivoParaNoRutear(sol({ estado: 'cerrada' }), 'RM', true)).toMatch(/abierta/);
    expect(motivoParaNoRutear(sol({ duplicadaDe: U2 }), 'RM', true)).toMatch(/abierta/);
  });

  it('Ruta Sur y Ruta Norte no se visitan', () => {
    expect(motivoParaNoRutear(sol(), 'Ruta Sur', true)).toMatch(/no se visita/);
    expect(motivoParaNoRutear(sol(), 'Ruta Norte', true)).toMatch(/no se visita/);
  });

  it('Costa sí se visita', () => {
    expect(motivoParaNoRutear(sol(), 'Costa', true)).toBeNull();
  });

  it('sin ubicación no hay dónde ir', () => {
    expect(motivoParaNoRutear(sol(), 'RM', false)).toMatch(/ubicación/);
  });
});

describe('kmEntre', () => {
  it('el mismo punto es 0', () => {
    expect(kmEntre(ILC, ILC)).toBe(0);
  });

  it('CD a Florida: unos 15 km en línea recta', () => {
    const km = kmEntre(CD, FLO);
    expect(km).toBeGreaterThan(13);
    expect(km).toBeLessThan(17);
  });

  it('es simétrica', () => {
    expect(kmEntre(SCL, FLO)).toBeCloseTo(kmEntre(FLO, SCL), 9);
  });
});

describe('ordenarPorCercania', () => {
  it('desde el CD va siempre a la más cercana que falte', () => {
    const r = ordenarPorCercania(CD, [
      { c: 'FLO', ...FLO }, { c: 'SCL', ...SCL }, { c: 'CTC', ...CTC }, { c: 'ILC', ...ILC },
    ]);
    expect(r.map(p => p.c)).toEqual(['CTC', 'ILC', 'SCL', 'FLO']);
  });

  it('no pierde ni repite paradas y no cambia la lista original', () => {
    const lista = [{ c: 'A', ...FLO }, { c: 'B', ...SCL }];
    const r = ordenarPorCercania(CD, lista);
    expect(r.map(p => p.c).sort()).toEqual(['A', 'B']);
    expect(lista.map(p => p.c)).toEqual(['A', 'B']);
  });

  it('vacía da vacía', () => {
    expect(ordenarPorCercania(CD, [])).toEqual([]);
  });

  it('empate: queda primero la que ya iba antes', () => {
    const r = ordenarPorCercania(CD, [{ c: 'X', ...ILC }, { c: 'Y', ...ILC }]);
    expect(r.map(p => p.c)).toEqual(['X', 'Y']);
  });
});

describe('urlRutaGoogle / urlComoLlegar', () => {
  it('sale y vuelve al CD, con las paradas en orden', () => {
    const u = new URL(urlRutaGoogle([CTC, ILC]));
    expect(u.searchParams.get('origin')).toBe(`${CD.lat},${CD.lon}`);
    expect(u.searchParams.get('destination')).toBe(`${CD.lat},${CD.lon}`);
    expect(u.searchParams.get('waypoints')).toBe(`${CTC.lat},${CTC.lon}|${ILC.lat},${ILC.lon}`);
    expect(u.searchParams.get('travelmode')).toBe('driving');
  });

  it('sin paradas muestra el CD', () => {
    expect(urlRutaGoogle([])).toContain('maps/search');
  });

  it('cómo llegar lleva solo el destino: sale de donde está el técnico', () => {
    const u = new URL(urlComoLlegar(FLO));
    expect(u.searchParams.get('destination')).toBe(`${FLO.lat},${FLO.lon}`);
    expect(u.searchParams.get('origin')).toBeNull();
  });
});

describe('estadoParada / avanceRuta', () => {
  const t = (resultado: 'listo' | 'no_se_pudo' | null) => ({ resultado });

  it('sin llegar y sin resultados: pendiente', () => {
    expect(estadoParada({ llegadaEn: null, trabajos: [t(null)] })).toBe('pendiente');
  });

  it('llegó y falta algo: en la tienda', () => {
    expect(estadoParada({ llegadaEn: '2026-12-11T14:05:00Z', trabajos: [t('listo'), t(null)] })).toBe('en_tienda');
  });

  it('todo listo: lista (aunque no haya tocado «Llegué»)', () => {
    expect(estadoParada({ llegadaEn: null, trabajos: [t('listo'), t('listo')] })).toBe('lista');
  });

  it('todo con resultado y alguno no se pudo: no se pudo', () => {
    expect(estadoParada({ llegadaEn: 'x', trabajos: [t('listo'), t('no_se_pudo')] })).toBe('no_se_pudo');
  });

  it('una parada sin trabajos no cuenta como hecha', () => {
    expect(estadoParada({ llegadaEn: null, trabajos: [] })).toBe('pendiente');
  });

  it('el avance cuenta las listas y las que no se pudieron', () => {
    expect(avanceRuta([
      { llegadaEn: null, trabajos: [t('listo')] },
      { llegadaEn: 'x', trabajos: [t('no_se_pudo')] },
      { llegadaEn: 'x', trabajos: [t(null)] },
      { llegadaEn: null, trabajos: [t(null)] },
    ])).toEqual({ hechas: 2, total: 4 });
  });
});

describe('PublicarRutaSchema', () => {
  const base: PublicarRuta = { fecha: '2026-12-12', tecnicoIds: [U2], paradas: [{ codigoTienda: '11ILC', solicitudIds: [U1] }] };

  it('acepta una ruta completa', () => {
    expect(PublicarRutaSchema.safeParse(base).success).toBe(true);
  });

  it('sin técnicos, sin paradas o con una parada vacía no', () => {
    expect(PublicarRutaSchema.safeParse({ ...base, tecnicoIds: [] }).success).toBe(false);
    expect(PublicarRutaSchema.safeParse({ ...base, paradas: [] }).success).toBe(false);
    expect(PublicarRutaSchema.safeParse({ ...base, paradas: [{ codigoTienda: '11ILC', solicitudIds: [] }] }).success).toBe(false);
  });

  it('una fecha mal escrita no', () => {
    expect(PublicarRutaSchema.safeParse({ ...base, fecha: '12-12-2026' }).success).toBe(false);
  });
});

describe('motivoParaNoPublicar', () => {
  const tiendas = new Map<string, TiendaParaRuta>([
    ['11ILC', { codigo: '11ILC', zona: 'RM', lat: ILC.lat, lon: ILC.lon }],
    ['02SCL', { codigo: '02SCL', zona: 'RM', lat: SCL.lat, lon: SCL.lon }],
    ['31TLC', { codigo: '31TLC', zona: 'Ruta Sur', lat: -35.4, lon: -71.6 }],
  ]);
  const sols = new Map<string, SolicitudMant>([
    [U1, sol()],
    [U3, sol({ id: U3, codigoTienda: '02SCL', nombreTienda: 'San Carlos' })],
  ]);
  const ruta = (p: Partial<PublicarRuta> = {}): PublicarRuta => ({
    fecha: '2026-12-12', tecnicoIds: [U2],
    paradas: [{ codigoTienda: '11ILC', solicitudIds: [U1] }, { codigoTienda: '02SCL', solicitudIds: [U3] }], ...p,
  });
  const hoy = '2026-12-11';

  it('una ruta válida pasa', () => {
    expect(motivoParaNoPublicar(ruta(), sols, tiendas, hoy)).toBeNull();
  });

  it('hoy mismo se puede; ayer no', () => {
    expect(motivoParaNoPublicar(ruta({ fecha: hoy }), sols, tiendas, hoy)).toBeNull();
    expect(motivoParaNoPublicar(ruta({ fecha: '2026-12-10' }), sols, tiendas, hoy)).toMatch(/pasó/);
  });

  it('un técnico repetido no', () => {
    expect(motivoParaNoPublicar(ruta({ tecnicoIds: [U2, U2] }), sols, tiendas, hoy)).toMatch(/repetido/);
  });

  it('la misma tienda dos veces no', () => {
    expect(motivoParaNoPublicar(ruta({ paradas: [
      { codigoTienda: '11ILC', solicitudIds: [U1] }, { codigoTienda: '11ilc', solicitudIds: [U3] },
    ] }), sols, tiendas, hoy)).toMatch(/dos veces/);
  });

  it('el mismo trabajo en dos paradas no', () => {
    expect(motivoParaNoPublicar(ruta({ paradas: [
      { codigoTienda: '11ILC', solicitudIds: [U1] }, { codigoTienda: '02SCL', solicitudIds: [U1] },
    ] }), sols, tiendas, hoy)).toMatch(/dos veces/);
  });

  it('un trabajo de otra tienda no', () => {
    expect(motivoParaNoPublicar(ruta({ paradas: [{ codigoTienda: '02SCL', solicitudIds: [U1] }] }), sols, tiendas, hoy))
      .toMatch(/no es de 02SCL/);
  });

  it('un trabajo que no existe o una tienda que no existe no', () => {
    expect(motivoParaNoPublicar(ruta({ paradas: [{ codigoTienda: '11ILC', solicitudIds: [U2] }] }), sols, tiendas, hoy)).toMatch(/no existe/);
    expect(motivoParaNoPublicar(ruta({ paradas: [{ codigoTienda: '99XX', solicitudIds: [U1] }] }), sols, tiendas, hoy)).toMatch(/no existe/);
  });

  it('un trabajo que ya no se puede rutear dice por qué', () => {
    const conEspera = new Map(sols);
    conEspera.set(U1, sol({ esperaMotivo: 'proveedor', esperaDesde: '2026-12-01T10:00:00Z' }));
    expect(motivoParaNoPublicar(ruta(), conEspera, tiendas, hoy)).toMatch(/está en espera/);
  });

  it('una tienda de Ruta Sur no', () => {
    const s = new Map(sols); s.set(U3, sol({ id: U3, codigoTienda: '31TLC' }));
    expect(motivoParaNoPublicar(ruta({ paradas: [{ codigoTienda: '31TLC', solicitudIds: [U3] }] }), s, tiendas, hoy))
      .toMatch(/no se visita/);
  });
});

describe('AccionTecnicoSchema', () => {
  const listo = { accion: 'listo', trabajoId: 7, texto: 'Cambié el sifón', fotos: ['data:image/jpeg;base64,xx'], clientOpId: 'op1' };

  it('«Listo» con texto y foto pasa; los materiales usados son opcionales', () => {
    const r = AccionTecnicoSchema.safeParse(listo);
    expect(r.success).toBe(true);
    if (r.success && r.data.accion === 'listo') expect(r.data.usados).toEqual([]);
  });

  it('«Listo» sin foto del después no', () => {
    expect(AccionTecnicoSchema.safeParse({ ...listo, fotos: [] }).success).toBe(false);
  });

  it('«Listo» sin texto no', () => {
    expect(AccionTecnicoSchema.safeParse({ ...listo, texto: '   ' }).success).toBe(false);
  });

  it('«No se pudo» por material exige decir qué falta', () => {
    const base = { accion: 'no_se_pudo', trabajoId: 7, motivo: 'material', texto: 'No traía el foco', clientOpId: 'op2' };
    expect(AccionTecnicoSchema.safeParse(base).success).toBe(false);
    expect(AccionTecnicoSchema.safeParse({ ...base, faltan: [{ material: 'Foco LED 50 W', cantidad: 1 }] }).success).toBe(true);
  });

  it('«No se pudo» por otro motivo no pide materiales', () => {
    expect(AccionTecnicoSchema.safeParse({ accion: 'no_se_pudo', trabajoId: 7, motivo: 'sin_acceso', texto: 'Cerrada', clientOpId: 'op3' }).success).toBe(true);
  });

  it('un motivo que no existe no', () => {
    expect(AccionTecnicoSchema.safeParse({ accion: 'no_se_pudo', trabajoId: 7, motivo: 'flojera', texto: 'x', clientOpId: 'op4' }).success).toBe(false);
  });

  it('«Llegué» solo necesita la parada', () => {
    expect(AccionTecnicoSchema.safeParse({ accion: 'llegue', paradaId: 3 }).success).toBe(true);
  });
});

describe('CierreSchema', () => {
  it('cerrar solo pide el trabajo; devolver pide la nota', () => {
    expect(CierreSchema.safeParse({ accion: 'cerrar', trabajoId: 1 }).success).toBe(true);
    expect(CierreSchema.safeParse({ accion: 'devolver', trabajoId: 1 }).success).toBe(false);
    expect(CierreSchema.safeParse({ accion: 'devolver', trabajoId: 1, nota: 'Falta la foto' }).success).toBe(true);
  });
});

describe('efectos sobre la solicitud', () => {
  it('publicar la deja programada y lo anota', () => {
    expect(efectoDePublicar(sol())).toEqual({
      cambios: { estado: 'programada' }, eventos: [{ campo: 'estado', anterior: 'pendiente', nuevo: 'programada' }],
    });
  });

  it('«Llegué» pasa a en ejecución solo lo programado', () => {
    expect(efectoDeLlegada(sol({ estado: 'programada' }))?.cambios).toEqual({ estado: 'en_ejecucion' });
    expect(efectoDeLlegada(sol({ estado: 'por_cerrar' }))).toBeNull();
  });

  it('«Listo» la deja por cerrar', () => {
    const e = efectoDeResultado({ accion: 'listo', trabajoId: 1, texto: 't', fotos: ['f'], usados: [], clientOpId: 'o' }, sol({ estado: 'en_ejecucion' }));
    expect(e.cambios).toEqual({ estado: 'por_cerrar' });
  });

  it('«No se pudo» la devuelve a programar, sin espera si no es material', () => {
    const e = efectoDeResultado({ accion: 'no_se_pudo', trabajoId: 1, motivo: 'tiempo', texto: 't', faltan: [], clientOpId: 'o' }, sol({ estado: 'en_ejecucion' }));
    expect(e.cambios).toEqual({ estado: 'no_resuelta' });
  });

  it('«No se pudo» por material: además queda en espera con lo que falta', () => {
    const ahora = new Date('2026-12-11T14:20:00Z');
    const e = efectoDeResultado({
      accion: 'no_se_pudo', trabajoId: 1, motivo: 'material', texto: 't',
      faltan: [{ material: 'Foco LED 50 W', cantidad: 1 }, { material: 'Tarugos', cantidad: 4 }], clientOpId: 'o',
    }, sol({ estado: 'en_ejecucion' }), ahora);
    expect(e.cambios).toEqual({
      estado: 'no_resuelta', espera_motivo: 'material', espera_desde: ahora.toISOString(),
      espera_nota: 'Falta: Foco LED 50 W ×1, Tarugos ×4',
    });
    expect(e.eventos.map(x => x.campo)).toEqual(['estado', 'espera']);
  });

  it('cerrar la cierra; devolver la vuelve a programar', () => {
    const s = sol({ estado: 'por_cerrar' });
    expect(efectoDeCierre({ accion: 'cerrar', trabajoId: 1 }, s).cambios).toEqual({ estado: 'cerrada' });
    expect(efectoDeCierre({ accion: 'devolver', trabajoId: 1, nota: 'x' }, s).cambios).toEqual({ estado: 'no_resuelta' });
  });

  it('al borrar la ruta, lo programado vuelve a pendiente', () => {
    expect(efectoDeQuitarDeRuta(sol({ estado: 'programada' }))?.cambios).toEqual({ estado: 'pendiente' });
    expect(efectoDeQuitarDeRuta(sol({ estado: 'en_ejecucion' }))).toBeNull();
  });
});

describe('notaDeFaltantes', () => {
  it('cabe en la nota de espera (300)', () => {
    const largo = Array.from({ length: 40 }, (_, i) => ({ material: `Material número ${i}`, cantidad: 1 }));
    expect(notaDeFaltantes(largo).length).toBeLessThanOrEqual(300);
  });
});

describe('efectoDeMaterialQueLlego', () => {
  const enEspera = sol({ estado: 'no_resuelta', esperaMotivo: 'material', esperaDesde: '2026-12-11T14:20:00Z', esperaNota: 'Falta: foco' });

  it('si llegó lo único que faltaba, sale de la espera', () => {
    expect(efectoDeMaterialQueLlego(enEspera, [{ id: 1, estado: 'pedido' }], 1)?.cambios)
      .toEqual({ espera_motivo: null, espera_desde: null, espera_nota: null });
  });

  it('si todavía falta otra cosa, sigue esperando', () => {
    expect(efectoDeMaterialQueLlego(enEspera, [{ id: 1, estado: 'pedido' }, { id: 2, estado: 'por_pedir' }], 1)).toBeNull();
  });

  it('si la espera ya no es por material (Jesús la cambió), no la toca', () => {
    expect(efectoDeMaterialQueLlego(sol({ esperaMotivo: 'compra', esperaDesde: 'x' }), [{ id: 1, estado: 'pedido' }], 1)).toBeNull();
  });
});

describe('sePuedeBorrarRuta', () => {
  it('antes de que el técnico empiece, sí', () => {
    expect(sePuedeBorrarRuta([{ llegadaEn: null, trabajos: [{ resultado: null }] }])).toBe(true);
  });

  it('si ya llegó a una tienda o marcó algo, no', () => {
    expect(sePuedeBorrarRuta([{ llegadaEn: 'x', trabajos: [{ resultado: null }] }])).toBe(false);
    expect(sePuedeBorrarRuta([{ llegadaEn: null, trabajos: [{ resultado: 'listo' }] }])).toBe(false);
  });
});
