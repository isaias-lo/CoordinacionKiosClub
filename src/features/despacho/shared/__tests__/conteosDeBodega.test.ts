import { describe, it, expect } from 'vitest';
import { conteosNacional, conteosSantiago } from '../conteosDeBodega';
import { bultosNacional, bultosSantiago } from '../numeroCard';

const COD: Record<string, string> = { 'KIOS CHILLAN': '36CHL', 'KIOS TEMUCO': '46TRE' };
const codDe = (n: string) => COD[n];

describe('conteosNacional', () => {
  const dispatch = {
    'KIOS CHILLAN': [{ pkg: 'pallet' }, { pkg: 'pallet' }, { pkg: 'pallet' }, { pkg: 'pallet' }, { pkg: 'bulto' }, { pkg: 'chocolate' }, { pkg: 'contenedor' }],
    'KIOS TEMUCO': [],
    'TIENDA FUERA DEL CATALOGO': [{ pkg: 'pallet' }],
  };

  it('no publica nada mientras el estado del día no bajó (arranque de localStorage)', () => {
    // El caso del 19/12: el arranque viejo traía 1 pallet y la tienda ya llevaba 4.
    expect(conteosNacional({ hidratado: false, dispatch, codDe, bultos: bultosNacional })).toBeNull();
  });

  it('ya hidratado, cuenta cada envase y deja fuera las tiendas sin carga', () => {
    const r = conteosNacional({ hidratado: true, dispatch, codDe, bultos: bultosNacional })!;
    expect(r.counts).toEqual({ '36CHL': { p: 4, b: 1, c: 1, ch: 1 } });
  });

  it('las tiendas sin carga siguen siendo conocidas (para limpiar su fila), las de fuera del catálogo no', () => {
    const r = conteosNacional({ hidratado: true, dispatch, codDe, bultos: bultosNacional })!;
    expect(r.conocidas.sort()).toEqual(['36CHL', '46TRE']);
  });

  it('con estado vacío devuelve conteos vacíos, no null', () => {
    expect(conteosNacional({ hidratado: true, dispatch: {}, codDe, bultos: bultosNacional })).toEqual({ counts: {}, conocidas: [] });
  });
});

describe('conteosSantiago', () => {
  const items = {
    '02SCL': [{ tipo: 'Pallet' }, { tipo: 'Pallet' }, { tipo: 'Bulto' }, { tipo: 'Chocolate' }],
    '05LCD': [],
  };

  it('no publica nada mientras el estado del día no bajó', () => {
    expect(conteosSantiago({ hidratado: false, items, bultos: bultosSantiago })).toBeNull();
  });

  it('ya hidratado, cuenta por tipo y conoce también las tiendas vacías', () => {
    const r = conteosSantiago({ hidratado: true, items, bultos: bultosSantiago })!;
    expect(r.counts).toEqual({ '02SCL': { p: 2, b: 1, c: 0, ch: 1 } });
    expect(r.conocidas.sort()).toEqual(['02SCL', '05LCD']);
  });
});
