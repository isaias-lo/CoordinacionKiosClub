import { describe, it, expect } from 'vitest';
import {
  FRASES_LISTO, aplicarFrase, avisoDeParadaTerminada, conPendientes, filaDeLaRuta, paradasDelDia, rutasPorDia, siguienteParada,
  textoAvance,
} from '../miRuta';
import { claveDeAccion } from '../../colaTecnico';
import type { ParadaMant, RutaMant, TrabajoMant } from '../../tipos';

const trabajo = (p: Partial<TrabajoMant> = {}): TrabajoMant => ({
  id: 1, solicitudId: 's', resultado: null, motivo: null, texto: null, resultadoEn: null, resultadoPorNombre: null,
  cierre: null, cierreNota: null, cierreEn: null, ...p,
});
const parada = (p: Partial<ParadaMant> = {}): ParadaMant => ({
  id: 1, orden: 1, codigoTienda: '48BRU', nombreTienda: 'Las Brujas', direccion: null, lat: -33.44, lon: -70.54,
  telefono: null, llegadaEn: null, trabajos: [trabajo()], ...p,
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

describe('paradasDelDia', () => {
  it('junta las paradas de las rutas del día, una ruta detrás de la otra', () => {
    const a = ruta({ id: 'a', paradas: [parada({ id: 1, orden: 1 }), parada({ id: 2, orden: 2 })] });
    const b = ruta({ id: 'b', paradas: [parada({ id: 3, orden: 1 })] });
    expect(paradasDelDia([a, b]).map(p => p.id)).toEqual([1, 2, 3]);
  });

  it('sin rutas, sin paradas', () => {
    expect(paradasDelDia([])).toEqual([]);
  });
});

describe('textoAvance', () => {
  it('«1 de 3 paradas · Pedro y Luis»', () => {
    expect(textoAvance(1, 3, 'Pedro y Luis')).toBe('1 de 3 paradas · Pedro y Luis');
  });

  it('una sola parada, en singular', () => {
    expect(textoAvance(0, 1, 'Pedro')).toBe('0 de 1 parada · Pedro');
  });

  it('sin nombres no deja el «·» colgando', () => {
    expect(textoAvance(2, 4, '')).toBe('2 de 4 paradas');
  });
});

describe('filaDeLaRuta', () => {
  it('lista: ✓', () => {
    const p = parada({ trabajos: [trabajo({ resultado: 'listo' })] });
    expect(filaDeLaRuta(p, false)).toEqual({ marca: '✓', tono: 'hecha', detalle: 'Lista' });
  });

  it('si algo no se pudo, la parada igual queda hecha pero se marca', () => {
    const p = parada({ trabajos: [trabajo({ id: 1, resultado: 'listo' }), trabajo({ id: 2, resultado: 'no_se_pudo' })] });
    expect(filaDeLaRuta(p, false)).toMatchObject({ marca: '✕', tono: 'fallida' });
  });

  it('la siguiente dice «Siguiente» y cuántos trabajos', () => {
    const p = parada({ orden: 2, trabajos: [trabajo({ id: 1 }), trabajo({ id: 2 })] });
    expect(filaDeLaRuta(p, true)).toEqual({ marca: '2', tono: 'actual', detalle: 'Siguiente · 2 trabajos' });
  });

  it('en la tienda, aunque no sea la siguiente por orden', () => {
    const p = parada({ orden: 3, llegadaEn: '2026-12-26T14:00:00Z' });
    expect(filaDeLaRuta(p, false)).toEqual({ marca: '3', tono: 'actual', detalle: 'En la tienda · 1 trabajo' });
  });

  it('una que viene después dice qué lleva', () => {
    const p = parada({ orden: 4 });
    expect(filaDeLaRuta(p, false, ['1 pallet'])).toEqual({ marca: '4', tono: 'pendiente', detalle: '1 trabajo · lleva 1 pallet' });
  });
});

describe('aplicarFrase', () => {
  it('con el texto vacío, pone la frase', () => {
    expect(aplicarFrase('', 'Ajustado')).toBe('Ajustado');
  });

  it('tocar otra frase rápida la cambia (se cambió de idea)', () => {
    expect(aplicarFrase('Ajustado', 'Cambié la pieza')).toBe('Cambié la pieza');
  });

  it('si el técnico escribió algo suyo, la suma sin borrarle nada', () => {
    expect(aplicarFrase('Cambié el sifón', 'Reparado y probado')).toBe('Cambié el sifón. Reparado y probado');
    expect(aplicarFrase('Cambié el sifón. ', 'Reparado y probado')).toBe('Cambié el sifón. Reparado y probado');
  });

  it('no la repite si ya está', () => {
    expect(aplicarFrase('Cambié el sifón. Ajustado', 'Ajustado')).toBe('Cambié el sifón. Ajustado');
  });

  it('las frases son cortas y distintas', () => {
    expect(new Set(FRASES_LISTO).size).toBe(FRASES_LISTO.length);
    for (const f of FRASES_LISTO) expect(f.length).toBeLessThanOrEqual(30);
  });
});

describe('avisoDeParadaTerminada', () => {
  const brujas = (resultado: 'listo' | 'no_se_pudo') => parada({ nombreTienda: 'Las Brujas', trabajos: [trabajo({ resultado })] });
  const florida = parada({ id: 3, nombreTienda: 'Florida' });

  it('lista, y dice cuál sigue', () => {
    expect(avisoDeParadaTerminada(brujas('listo'), florida)).toBe('✓ Las Brujas lista. Sigue Florida.');
  });

  it('si algo no se pudo, no dice «lista»', () => {
    expect(avisoDeParadaTerminada(brujas('no_se_pudo'), florida)).toBe('Las Brujas terminada: algo no se pudo y Jesús ya lo ve. Sigue Florida.');
  });

  it('la última parada no dice «Sigue»', () => {
    expect(avisoDeParadaTerminada(brujas('listo'), null)).toBe('✓ Las Brujas lista.');
  });
});
