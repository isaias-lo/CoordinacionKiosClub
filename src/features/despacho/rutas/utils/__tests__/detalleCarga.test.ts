import { describe, it, expect } from 'vitest';
import { unidadDeItem, unidadesDeRegistro, detallesPorTienda, ordenarUnidades, resumenDetalle, type UnidadDetalle } from '../detalleCarga';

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

  it('día pasado: sin estado de Bodega, las unidades salen del registro con su peso', () => {
    const d = detallesPorTienda({
      santiago: { _handled: true },
      regiones: null,
      picking: [
        { id: 14317, store_cod: '40LIL', tipo: 'P', contenido: 'comida', peso_kg: 493 },
        { id: 14311, store_cod: '40LIL', tipo: 'CH', peso_kg: 25.6 },
        { id: 900, store_cod: '40LIL', tipo: 'CN', contenido: 'congelado' },
        { id: 901, store_cod: '40LIL', tipo: 'CC' },
        { id: 902, store_cod: '40LIL', tipo: 'B', contenido: 'hogar', peso_kg: '12.5' },
      ],
      registro: [
        { cod: '40LIL', tipo: 'Pallet', carga: 'Comida', peso_kg: '493', n_pallet_bulto: 'P1', picking_slot_id: 14317 },
        { cod: '40LIL', tipo: 'Bulto CH', carga: 'Chocolate', peso_kg: '25.6', n_pallet_bulto: 'CH1', picking_slot_id: 14311 },
      ],
      norm,
      codDeNombre: () => undefined,
    });
    expect(d['40LIL'].unidades).toEqual([
      { clase: 'pallet', etiqueta: 'P1', contenido: 'Comida', peso: 493, sinPesar: false, web: false, pickingSlotId: 14317 },
      { clase: 'chocolate', etiqueta: 'CH1', contenido: 'Chocolate', peso: 25.6, sinPesar: false, web: false, pickingSlotId: 14311 },
    ]);
    // Congelados (CC/CN) no van en seco; lo de Picking sin guardar trae su peso.
    expect(d['40LIL'].sinGuardar).toEqual([{ clase: 'bulto', texto: 'Bulto', contenido: 'Hogar', peso: 12.5 }]);
  });

  it('el estado de Bodega gana sobre el registro cuando la tienda lo tiene', () => {
    const d = detallesPorTienda({
      santiago: { items: { '05LP': [{ tipo: 'Bulto', contenido: 'Hogar', orden: 'B1', peso: 4, producto: 'Escoba' }] } },
      regiones: null,
      picking: [],
      registro: [{ cod: '05LP', tipo: 'Bulto', carga: 'Hogar', peso_kg: 4, n_pallet_bulto: 'B1' }],
      norm,
      codDeNombre: () => undefined,
    });
    expect(d['05LP'].unidades).toHaveLength(1);
    expect(d['05LP'].unidades[0].producto).toBe('Escoba');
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

describe('unidadesDeRegistro', () => {
  it('reconoce cada tipo, marca lo sin pesar y el pallet web', () => {
    const us = unidadesDeRegistro([
      { tipo: 'Web / retiro', carga: '', n_pallet_bulto: 'W1' },
      { tipo: 'Pallet', carga: 'Hogar-Aseo', peso_kg: null, n_pallet_bulto: 'P2' },
      { tipo: 'Pallet', carga: '', peso_kg: null, n_pallet_bulto: 'P1' },
      { tipo: 'Bulto', carga: 'Comida', peso_kg: '24', n_pallet_bulto: 'B1' },
      { tipo: 'Raro', carga: 'Comida', n_pallet_bulto: 'X1' },
    ]);
    expect(us.map(u => [u.clase, u.etiqueta, u.contenido, u.sinPesar, u.web])).toEqual([
      ['pallet', 'P1', 'Web', false, true],
      ['pallet', 'P2', 'Hogar · Aseo', true, false],
      ['bulto', 'B1', 'Comida', false, false],
      ['agregado', 'W1', 'Web / retiro', false, false],
    ]);
  });

  it('una unidad registrada dos veces queda una sola, la más reciente', () => {
    const us = unidadesDeRegistro([
      { tipo: 'Pallet', carga: 'Comida', peso_kg: 400, n_pallet_bulto: 'P1', created_at: '2026-12-14T19:33:04Z' },
      { tipo: 'Pallet', carga: 'Comida', peso_kg: 409, n_pallet_bulto: 'P1', created_at: '2026-12-12T12:39:21Z' },
    ]);
    expect(us).toHaveLength(1);
    expect(us[0].peso).toBe(400);
  });
});
