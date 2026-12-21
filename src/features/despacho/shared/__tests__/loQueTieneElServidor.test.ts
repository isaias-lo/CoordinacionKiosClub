import { describe, it, expect } from 'vitest';
import { crearLoQueTieneElServidor, esperaDeRescate, mismasTiendas, huellaNacional, huellaSantiago } from '../loQueTieneElServidor';

const item = { id: 'a', orden: 1, peso: 72.5, pickingSlotId: 9 };
/** El mismo ítem como lo devuelve jsonb: claves en otro orden. */
const itemDeLaBase = { id: 'a', peso: 72.5, orden: 1, pickingSlotId: 9 };

describe('huella: lo mismo es lo mismo aunque la base lo devuelva en otro orden', () => {
  it('Nacional: el eco propio se reconoce', () => {
    const mio = { dispatch: { VIÑA: [item] }, pdfData: {}, registrado: false, registros: {}, decisiones: {}, fechaDespacho: '', borrados: ['slot:2', 'slot:1'] };
    const vuelta = { pdfData: {}, dispatch: { VIÑA: [itemDeLaBase] }, borrados: ['slot:1', 'slot:2'], sessionDate: '2026-12-21', pushedAt: 5 };
    expect(huellaNacional(vuelta)).toBe(huellaNacional(mio));
  });

  it('RM/Costa: ídem', () => {
    const mio = { step: 'form', regimen: null, items: { '18FLO': [item] }, borrados: [] };
    expect(huellaSantiago({ items: { '18FLO': [itemDeLaBase] }, step: 'form', pushedAt: 1 } as never)).toBe(huellaSantiago(mio));
  });

  it.each([
    ['un peso', { dispatch: { A: [{ ...item, peso: 80 }] } }],
    ['un ítem más', { dispatch: { A: [item, { ...item, id: 'b' }] } }],
    ['el orden de los ítems', { dispatch: { A: [{ ...item, id: 'b' }, item] } }],
    ['una lápida', { dispatch: { A: [item] }, borrados: ['slot:1'] }],
    ['registrar el día', { dispatch: { A: [item] }, registros: { '2026-12-22': true } }],
    ['reabrirlo', { dispatch: { A: [item] }, decisiones: { '2026-12-22': { registrado: false, ts: 1 } } }],
    ['la fecha de despacho', { dispatch: { A: [item] }, fechaDespacho: '2026-12-23' }],
  ])('cambia con %s', (_n, otro) => {
    expect(huellaNacional(otro)).not.toBe(huellaNacional({ dispatch: { A: [item] } }));
  });
});

describe('lo que tiene el servidor', () => {
  it('sin saber nada, hay que subir', () => {
    expect(crearLoQueTieneElServidor().tiene('x')).toBe(false);
  });

  it('lo que trajo otro equipo no se vuelve a subir', () => {
    const s = crearLoQueTieneElServidor();
    s.llego('x');
    expect(s.tiene('x')).toBe(true);
    expect(s.tiene('y')).toBe(false);
  });

  it('agregar y deshacer con la subida en vuelo: hay que subir el deshacer', () => {
    const s = crearLoQueTieneElServidor();
    s.llego('antes');
    const n = s.sale();
    expect(s.tiene('antes')).toBe(false);
    s.termino(n, true, 'conPallet');
    expect(s.tiene('antes')).toBe(false);
    expect(s.tiene('conPallet')).toBe(true);
  });

  it('una subida que falló no cuenta como guardada', () => {
    const s = crearLoQueTieneElServidor();
    s.termino(s.sale(), false, 'x');
    expect(s.tiene('x')).toBe(false);
  });

  it('dos subidas cruzadas: no se da nada por sabido si terminan al revés', () => {
    const s = crearLoQueTieneElServidor();
    const a = s.sale(), b = s.sale();
    s.termino(b, true, 'b');
    expect(s.tiene('b')).toBe(false);
    s.termino(a, true, 'a');
    expect(s.tiene('a')).toBe(false);
    expect(s.tiene('b')).toBe(false);
  });

  it('un remoto que llega con una subida en vuelo se ignora', () => {
    const s = crearLoQueTieneElServidor();
    s.sale();
    s.llego('x');
    expect(s.tiene('x')).toBe(false);
  });
});

describe('el rescate: otro equipo subió su copia sin mi pallet', () => {
  it('mismasTiendas ignora el orden de las claves y las tiendas vacías', () => {
    expect(mismasTiendas({ A: [item], B: [] }, { A: [itemDeLaBase] })).toBe(true);
    expect(mismasTiendas({ A: [item, { ...item, id: 'b' }] }, { A: [item] })).toBe(false);
    expect(mismasTiendas({}, undefined)).toBe(true);
  });

  it('tres seguidos al tiro; después, uno por minuto', () => {
    let previos: number[] = [];
    const esperas = [0, 1000, 2000, 3000, 61_000].map(t => {
      const r = esperaDeRescate(previos, t);
      previos = r.previos;
      return r.espera;
    });
    expect(esperas).toEqual([0, 0, 0, 60_000, 0]);
  });
});
