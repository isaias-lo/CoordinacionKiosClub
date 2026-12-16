import { describe, it, expect } from 'vitest';
import { unidadDeItem, detallesPorTienda, ordenarUnidades, resumenDetalle, type UnidadDetalle } from '../detalleCarga';

const norm = (c: string) => c.trim().toUpperCase();

describe('unidadDeItem', () => {
  it('RM/Costa: el envase está en tipo y el contenido en contenido', () => {
    const u = unidadDeItem({ tipo: 'Pallet', contenido: 'Hogar-Aseo', orden: 'P1', peso: 120.5 }, 'santiago');
    expect(u).toMatchObject({ clase: 'pallet', etiqueta: 'P1', contenido: 'Hogar · Aseo', peso: 120.5, sinPesar: false, web: false });
  });

  it('Nacional: el envase está en pkg y el contenido en tipo; box es bulto', () => {
    const u = unidadDeItem({ pkg: 'box', tipo: 'hogar', orden: '1B', peso: 12, producto: 'Silla Zero Gravity 1 un' }, 'regiones');
    expect(u).toMatchObject({ clase: 'bulto', contenido: 'Hogar', producto: 'Silla Zero Gravity 1 un' });
  });

  it('bulto escaneado lleva el nombre del producto; sin escanear no', () => {
    expect(unidadDeItem({ tipo: 'Bulto', contenido: 'Hogar', orden: '1B', peso: 5, producto: 'Quitasol Capri' }, 'santiago')?.producto).toBe('Quitasol Capri');
    expect(unidadDeItem({ tipo: 'Bulto', contenido: 'Hogar', orden: '2B', peso: 5, producto: '  ' }, 'santiago')).not.toHaveProperty('producto');
  });

  it('pallet sin peso queda sin pesar; pallet web no', () => {
    expect(unidadDeItem({ tipo: 'Pallet', contenido: 'Comida', orden: 'P2', peso: 0 }, 'santiago')?.sinPesar).toBe(true);
    const web = unidadDeItem({ tipo: 'Pallet', contenido: 'Hogar', orden: 'P3', peso: 0, palletWeb: true }, 'santiago');
    expect(web).toMatchObject({ web: true, sinPesar: false });
  });

  it('chocolate siempre dice Chocolate', () => {
    expect(unidadDeItem({ tipo: 'Chocolate', contenido: 'Hogar', orden: 'CH1', peso: 10 }, 'santiago')?.contenido).toBe('Chocolate');
    expect(unidadDeItem({ pkg: 'chocolate', tipo: 'chocolate', orden: 'CH1', peso: 10 }, 'regiones')?.clase).toBe('chocolate');
  });

  it('agregados usan su etiqueta y no quedan sin pesar', () => {
    const a = unidadDeItem({ tipo: 'Adquisicion', contenido: 'Hogar', orden: 'A1', peso: 0 }, 'santiago');
    expect(a).toMatchObject({ clase: 'agregado', contenido: 'Adquisición', sinPesar: false });
    expect(unidadDeItem({ pkg: 'web-retiro', tipo: 'hogar', orden: 'W1', peso: 0 }, 'regiones')?.contenido).toBe('Web / retiro');
  });

  it('describe lo juntado', () => {
    const u = unidadDeItem({ tipo: 'Pallet', contenido: 'Comida', orden: 'P1', peso: 200, juntado: { partes: ['comida', 'hogar'], CH: 2, B: 1 } }, 'santiago');
    expect(u?.dentro).toBe('2 unidos · +2 CH · +1 B');
    expect(unidadDeItem({ tipo: 'Pallet', contenido: 'Comida', orden: 'P1', peso: 200, unidos: 2 }, 'santiago')?.dentro).toBe('3 unidos');
  });

  it('envase desconocido devuelve null', () => {
    expect(unidadDeItem({ tipo: 'Cosa', orden: 'X' }, 'santiago')).toBeNull();
    expect(unidadDeItem({ pkg: undefined, tipo: 'hogar' }, 'regiones')).toBeNull();
  });
});

describe('detallesPorTienda', () => {
  it('junta los dos espejos y deja aparte lo de Picking sin guardar', () => {
    const d = detallesPorTienda({
      santiago: { items: { '05lp': [
        { tipo: 'Chocolate', contenido: 'Chocolate', orden: 'CH1', peso: 3.1, pickingSlotId: 1 },
        { tipo: 'Pallet', contenido: 'Comida', orden: 'P1', peso: 100, pickingSlotId: 2 },
      ] }, otraCosa: 1 },
      regiones: { dispatch: {
        'Chillán': [{ pkg: 'pallet', tipo: 'hogar', orden: 'pallet1', peso: 80, pickingSlotId: 10 }],
        'Los Pablos': [{ pkg: 'box', tipo: 'hogar', orden: '1B', peso: 4 }],
        'Sin código': [{ pkg: 'box', tipo: 'hogar', orden: '1B', peso: 4 }],
      } },
      picking: [
        { id: 1, store_cod: '05LP', tipo: 'CH' },
        { id: 2, store_cod: '05LP', tipo: 'P', contenido: 'comida' },
        { id: 3, store_cod: '05LP', tipo: 'P', contenido: 'hogar' },
        { id: 4, store_cod: '05LP', tipo: 'W' },
        { id: 10, store_cod: '30CHI', tipo: 'P' },
      ],
      norm,
      codDeNombre: n => (n === 'Los Pablos' ? '60PBL' : undefined),
    });
    expect(d['05LP'].unidades.map(u => u.etiqueta)).toEqual(['P1', 'CH1']);
    expect(d['05LP'].sinGuardar).toEqual([
      { clase: 'pallet', texto: 'Pallet', contenido: 'Hogar' },
      { clase: 'agregado', texto: 'Web / retiro' },
    ]);
    expect(d['30CHI'].unidades[0]).toMatchObject({ clase: 'pallet', contenido: 'Hogar', peso: 80 });
    expect(d['30CHI'].sinGuardar).toEqual([]);
    expect(d['60PBL'].unidades).toHaveLength(1);
    expect(Object.keys(d).sort()).toEqual(['05LP', '30CHI', '60PBL']);
  });

  it('sin estado no revienta', () => {
    expect(detallesPorTienda({ santiago: null, regiones: undefined, picking: [], norm, codDeNombre: () => undefined })).toEqual({});
  });
});

describe('ordenarUnidades y resumenDetalle', () => {
  const u = (clase: UnidadDetalle['clase'], etiqueta: string): UnidadDetalle =>
    ({ clase, etiqueta, contenido: '', peso: 0, sinPesar: false, web: false });

  it('ordena por clase y por número, P10 después de P2', () => {
    const r = ordenarUnidades([u('chocolate', 'CH1'), u('pallet', 'P10'), u('bulto', '1B'), u('pallet', 'P2')]);
    expect(r.map(x => x.etiqueta)).toEqual(['P2', 'P10', '1B', 'CH1']);
  });

  it('cuenta por clase sin ceros', () => {
    expect(resumenDetalle({ unidades: [u('pallet', 'P1'), u('pallet', 'P2'), u('chocolate', 'CH1')], sinGuardar: [] }))
      .toEqual([{ clase: 'pallet', n: 2 }, { clase: 'chocolate', n: 1 }]);
  });
});
