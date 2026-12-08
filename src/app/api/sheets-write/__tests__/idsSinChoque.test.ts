import { describe, it, expect } from 'vitest';
import { idSinChoque, resolverChoques, textoRenombres, unidadDe, unirDuenas } from '../idsSinChoque';

describe('resolverChoques', () => {
  it('un id libre se usa tal cual', () => {
    const r = resolverChoques([{ id: 'P116PQA05122026P', slot: 12284 }], new Map());
    expect(r.ids).toEqual(['P116PQA05122026P']);
    expect(r.renombres).toEqual([]);
  });

  it('re-registrar la MISMA unidad conserva el id: es una actualización', () => {
    const r = resolverChoques([{ id: 'P116PQA04122026P', slot: 11978 }], new Map([['P116PQA04122026P', 11978]]));
    expect(r.ids).toEqual(['P116PQA04122026P']);
    expect(r.renombres).toEqual([]);
  });

  it('un id que ya es de OTRA unidad no se pisa: la que llega va con su unidad al final', () => {
    // El caso real del 10/11: el P3 de 01TPS armado el 10 llegó con el id que ya tenía el P3 del 11.
    const r = resolverChoques([{ id: 'P301TPS11112026P', slot: 8001 }], new Map([['P301TPS11112026P', 9001]]));
    expect(r.ids).toEqual(['P301TPS11112026P-8001']);
    expect(r.renombres).toEqual([{ de: 'P301TPS11112026P', a: 'P301TPS11112026P-8001', unidad: 8001, duena: 9001 }]);
  });

  it('re-registrar después de un choque vuelve a la misma fila, no crea otra', () => {
    const duenas = new Map<string, number | null>([['P301TPS11112026P', 9001], ['P301TPS11112026P-8001', 8001]]);
    const r = resolverChoques([{ id: 'P301TPS11112026P', slot: 8001 }], duenas);
    expect(r.ids).toEqual(['P301TPS11112026P-8001']);
  });

  it('sin unidad del lado que llega no se puede saber de quién es: queda como antes', () => {
    const r = resolverChoques([{ id: 'A126ALC04122026A', slot: null }], new Map([['A126ALC04122026A', 9001]]));
    expect(r.ids).toEqual(['A126ALC04122026A']);
    expect(r.renombres).toEqual([]);
  });

  it('una fila existente sin unidad conocida tampoco se renombra', () => {
    const r = resolverChoques([{ id: 'P126ALC04122026P', slot: 12261 }], new Map([['P126ALC04122026P', null]]));
    expect(r.ids).toEqual(['P126ALC04122026P']);
    expect(r.renombres).toEqual([]);
  });

  it('dentro del lote, el mismo id para dos unidades: la segunda se renombra', () => {
    const r = resolverChoques([
      { id: 'A126ALC02102026A', slot: 501 },
      { id: 'A126ALC02102026A', slot: 502 },
    ], new Map());
    expect(r.ids).toEqual(['A126ALC02102026A', 'A126ALC02102026A-502']);
    expect(r.renombres).toHaveLength(1);
  });

  it('la misma unidad dos veces en el lote no se renombra', () => {
    const r = resolverChoques([
      { id: 'P116PQA05122026P', slot: 12284 },
      { id: 'P116PQA05122026P', slot: 12284 },
    ], new Map());
    expect(r.ids).toEqual(['P116PQA05122026P', 'P116PQA05122026P']);
    expect(r.renombres).toEqual([]);
  });

  it('respeta el orden del lote', () => {
    const r = resolverChoques([
      { id: 'X1', slot: 1 }, { id: 'X2', slot: 2 }, { id: 'X3', slot: 3 },
    ], new Map([['X2', 99]]));
    expect(r.ids).toEqual(['X1', 'X2-2', 'X3']);
  });
});

describe('unirDuenas', () => {
  it('la base manda sobre la hoja', () => {
    const d = unirDuenas([{ id: 'X', picking_slot_id: 1 }], [['X', 2]]);
    expect(d.get('X')).toBe(1);
  });

  it('una fila de la base sin unidad no borra la unidad que sí dice la hoja', () => {
    const d = unirDuenas([{ id: 'X', picking_slot_id: null }], [['X', 2]]);
    expect(d.get('X')).toBe(2);
  });

  it('la hoja completa lo que la base no tiene', () => {
    const d = unirDuenas([], [['X', 2], ['Y', null]]);
    expect(d.get('X')).toBe(2);
    expect(d.has('Y')).toBe(true);
    expect(d.get('Y')).toBeNull();
  });

  it('una fila de la base sin unidad y sin rastro en la hoja queda como dueña desconocida', () => {
    const d = unirDuenas([{ id: 'X', picking_slot_id: null }], []);
    expect(d.has('X')).toBe(true);
    expect(d.get('X')).toBeNull();
  });
});

describe('unidadDe', () => {
  it('lee el número de la celda o del campo', () => {
    expect(unidadDe('12284')).toBe(12284);
    expect(unidadDe(' 12284 ')).toBe(12284);
    expect(unidadDe(77)).toBe(77);
  });

  it('lo que no es un id de unidad es null', () => {
    for (const v of ['', null, undefined, 'abc', 0, -3, 12.5, '12,5']) expect(unidadDe(v)).toBeNull();
  });
});

describe('idSinChoque y textoRenombres', () => {
  it('el id renombrado lleva la unidad al final', () => {
    expect(idSinChoque('CH101TPS04122026CH', 12227)).toBe('CH101TPS04122026CH-12227');
  });

  it('el texto dice qué id estaba ocupado, por quién y cómo se escribió', () => {
    expect(textoRenombres([{ de: 'X', a: 'X-2', unidad: 2, duena: 1 }]))
      .toBe('X es de la unidad 1: la 2 va como X-2');
  });
});
