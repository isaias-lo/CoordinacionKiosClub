import { describe, it, expect } from 'vitest';
import { conPendientes, rutasPorDia, siguienteParada } from '../miRuta';
import { claveDeAccion } from '../../colaTecnico';
import type { ParadaMant, RutaMant, TrabajoMant } from '../../tipos';

const trabajo = (p: Partial<TrabajoMant> = {}): TrabajoMant => ({
  id: 1, solicitudId: 's', resultado: null, motivo: null, texto: null, resultadoEn: null, resultadoPorNombre: null,
  cierre: null, cierreNota: null, cierreEn: null, ...p,
});
const parada = (p: Partial<ParadaMant> = {}): ParadaMant => ({
  id: 1, orden: 1, codigoTienda: '48BRU', nombreTienda: 'Las Brujas', direccion: null, lat: -33.44, lon: -70.54,
  llegadaEn: null, trabajos: [trabajo()], ...p,
});
const ruta = (p: Partial<RutaMant> = {}): RutaMant => ({
  id: 'r1', fecha: '2026-12-11', tecnicos: [{ id: 't', nombre: 'Pedro' }], creadaPorNombre: 'Jesus', createdAt: 'x',
  paradas: [parada()], ...p,
});
const ahora = new Date('2026-12-11T14:00:00Z');

describe('conPendientes', () => {
  it('«Listo» en la cola se ve marcado y avisa que falta enviarlo', () => {
    const r = conPendientes([ruta()], [{ accion: 'listo', trabajoId: 1, texto: 'Listo', fotos: ['f'], usados: [], clientOpId: 'op' }], ahora);
    expect(r.rutas[0].paradas[0].trabajos[0]).toMatchObject({ resultado: 'listo', texto: 'Listo', resultadoEn: ahora.toISOString() });
    expect([...r.trabajosPorEnviar]).toEqual([1]);
  });

  it('«No se pudo» en la cola trae su motivo', () => {
    const r = conPendientes([ruta()], [{ accion: 'no_se_pudo', trabajoId: 1, motivo: 'sin_acceso', texto: 'Cerrada', faltan: [], clientOpId: 'op' }], ahora);
    expect(r.rutas[0].paradas[0].trabajos[0]).toMatchObject({ resultado: 'no_se_pudo', motivo: 'sin_acceso' });
  });

  it('«Llegué» en la cola pone la llegada', () => {
    const r = conPendientes([ruta()], [{ accion: 'llegue', paradaId: 1 }], ahora);
    expect(r.rutas[0].paradas[0].llegadaEn).toBe(ahora.toISOString());
    expect([...r.llegadasPorEnviar]).toEqual([1]);
  });

  it('si el servidor ya lo tiene, gana el servidor y no se avisa nada', () => {
    const servidor = ruta({ paradas: [parada({ llegadaEn: '2026-12-11T13:00:00Z', trabajos: [trabajo({ resultado: 'listo', resultadoEn: 'y', texto: 'del servidor' })] })] });
    const r = conPendientes([servidor], [
      { accion: 'llegue', paradaId: 1 },
      { accion: 'listo', trabajoId: 1, texto: 'del celular', fotos: ['f'], usados: [], clientOpId: 'op' },
    ], ahora);
    expect(r.rutas[0].paradas[0]).toMatchObject({ llegadaEn: '2026-12-11T13:00:00Z', trabajos: [{ texto: 'del servidor' }] });
    expect(r.trabajosPorEnviar.size).toBe(0);
    expect(r.llegadasPorEnviar.size).toBe(0);
  });

  it('lo ya enviado se ve marcado aunque la recarga no lo traiga, y sin aviso de «por enviar»', () => {
    const r = conPendientes([ruta()], [], ahora, [
      { accion: 'llegue', paradaId: 1 },
      { accion: 'listo', trabajoId: 1, texto: 'ok', fotos: ['f'], usados: [], clientOpId: 'op' },
    ]);
    expect(r.rutas[0].paradas[0]).toMatchObject({ llegadaEn: ahora.toISOString(), trabajos: [{ resultado: 'listo' }] });
    expect(r.trabajosPorEnviar.size).toBe(0);
    expect(r.llegadasPorEnviar.size).toBe(0);
  });

  it('no cambia las rutas que recibió', () => {
    const original = ruta();
    conPendientes([original], [{ accion: 'llegue', paradaId: 1 }], ahora);
    expect(original.paradas[0].llegadaEn).toBeNull();
  });
});

describe('rutasPorDia', () => {
  it('separa las de hoy de las que vienen; las pasadas no van', () => {
    const r = rutasPorDia([ruta({ id: 'ayer', fecha: '2026-12-10' }), ruta({ id: 'lun', fecha: '2026-12-14' }), ruta({ id: 'hoy' }), ruta({ id: 'sab', fecha: '2026-12-12' })], '2026-12-11');
    expect(r.hoy.map(x => x.id)).toEqual(['hoy']);
    expect(r.proximas.map(x => x.id)).toEqual(['sab', 'lun']);
  });
});

describe('siguienteParada', () => {
  it('la primera que falta terminar', () => {
    expect(siguienteParada([
      parada({ id: 1, trabajos: [trabajo({ resultado: 'listo' })] }),
      parada({ id: 2, trabajos: [trabajo({ resultado: 'no_se_pudo', motivo: 'tiempo' })] }),
      parada({ id: 3 }),
    ])).toBe(2);
  });

  it('todo hecho: -1', () => {
    expect(siguienteParada([parada({ trabajos: [trabajo({ resultado: 'listo' })] })])).toBe(-1);
  });
});

describe('claveDeAccion (cola del celular)', () => {
  it('«Listo» y «No se pudo» usan su clientOpId; «Llegué», una clave fija por parada', () => {
    expect(claveDeAccion({ accion: 'llegue', paradaId: 7 })).toBe('llegue-7');
    expect(claveDeAccion({ accion: 'listo', trabajoId: 1, texto: 't', fotos: ['f'], usados: [], clientOpId: 'abc' })).toBe('abc');
  });
});
