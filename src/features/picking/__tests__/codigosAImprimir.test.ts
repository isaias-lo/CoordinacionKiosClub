import { describe, it, expect } from 'vitest';
import { altasEnViaje, codigosAImprimir, conCodigosGuardados, esperarAltas } from '../codigosAImprimir';
import { computePalletNums } from '../picking-utils';

const SK = '39PSB__pickers 11';
const ch = (id: number, t: string, extra: object = {}) => ({
  id, store_cod: '39PSB', state_key: SK, tipo: 'CH', picker_label: 'Diego', seq: null as number | null,
  canonical_id: null as string | null, created_at: `2026-12-23T12:22:${t}Z`, ...extra,
});

describe('altasEnViaje', () => {
  it('cuenta las provisorias del encargado, no las guardadas ni las de otro', () => {
    const slots = [ch(16517, '00'), ch(-1, '01'), ch(-2, '02'), ch(-3, '03', { state_key: 'otro' })];
    expect(altasEnViaje(slots, new Set([SK]), new Map())).toBe(2);
  });
  it('no espera las que quedaron en la cola sin conexión', () => {
    expect(altasEnViaje([ch(-1, '01'), ch(-2, '02')], new Set([SK]), new Map([[-1, 'op']]))).toBe(1);
  });
});

describe('codigosAImprimir', () => {
  it('39PSB: con las 10 ya guardadas, las 10 llevan código y ninguno se repite', () => {
    const slots = Array.from({ length: 10 }, (_, i) => ch(16517 + i, `0${i}`));
    const cods = codigosAImprimir(slots, computePalletNums(slots), new Set([SK]), '2026-12-23');
    expect(cods).toHaveLength(10);
    expect(new Set(cods.map(c => c.canonical_id)).size).toBe(10);
    expect(cods[0]).toEqual({ id: 16517, seq: 1, canonical_id: 'CH139PSB23122026CH' });
  });
  it('deja fuera las provisorias, las sin número y las no seleccionadas', () => {
    const slots = [ch(1, '01'), ch(2, '02'), ch(3, '03'), ch(-1, '04')];
    const cods = codigosAImprimir(slots, { 1: 1, 2: 2, [-1]: 4 }, new Set([SK]), '2026-12-23', new Set([2, 3, -1]));
    expect(cods.map(c => c.id)).toEqual([2]);
  });
});

describe('conCodigosGuardados', () => {
  it('la etiqueta conserva el número guardado aunque después llegue una unidad anterior', () => {
    const slots = [ch(5, '05')];
    const cods = codigosAImprimir(slots, computePalletNums(slots), new Set([SK]), '2026-12-23');
    const luego = [...conCodigosGuardados(slots, cods), ch(4, '01')];
    expect(computePalletNums(luego)).toEqual({ 5: 1, 4: 2 });
  });
  it('no pisa un código que ya existía', () => {
    const slots = [ch(5, '05', { seq: 3, canonical_id: 'CH339PSB22122026CH' })];
    expect(conCodigosGuardados(slots, [{ id: 5, seq: 3, canonical_id: 'CH339PSB23122026CH' }])).toEqual(slots);
  });
});

describe('esperarAltas', () => {
  it('sigue apenas llegan', async () => {
    let n = 3;
    await esperarAltas(() => n--, 1000, 1);
    expect(n).toBeLessThan(0);
  });
  it('con una conexión colgada, sigue al cumplirse el tope', async () => {
    const t = Date.now();
    await esperarAltas(() => 1, 30, 5);
    expect(Date.now() - t).toBeLessThan(1000);
  });
});
