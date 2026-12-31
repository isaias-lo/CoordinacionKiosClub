import { describe, it, expect } from 'vitest';
import { pesajePorTienda, palletsVisibles } from '../pesajePicking';

const norm = (c: string) => c.toUpperCase().replace(/\s+/g, '');

describe('pesajePorTienda', () => {
  it('cuenta pallets y pesados por tienda (4 pallets: 2 con peso, 1 guardado en 0, 1 sin guardar)', () => {
    const filas = [
      { store_cod: '02SCL', tipo: 'P', peso_kg: 410 },
      { store_cod: '02SCL', tipo: 'P', peso_kg: '388.5' },
      { store_cod: '02SCL', tipo: 'P', peso_kg: null },
      { store_cod: '02SCL', tipo: 'P', peso_kg: 0 },
    ];
    expect(pesajePorTienda(filas, norm)).toEqual({ '02SCL': { pallets: 4, pesados: 3 } });
  });
  it('solo pallets: bultos, chocolates, cajas y pallets web no cuentan', () => {
    const filas = ['B', 'CH', 'CC', 'CN', 'W', 'C'].map(tipo => ({ store_cod: '01TPS', tipo, peso_kg: null }));
    expect(pesajePorTienda(filas, norm)).toEqual({});
  });
  it('normaliza el código para que calce con el tablero y salta filas sin tienda', () => {
    const filas = [{ store_cod: ' 37viñ ', tipo: 'p', peso_kg: 5 }, { store_cod: '', tipo: 'P' }, { tipo: 'P' }];
    expect(pesajePorTienda(filas, norm)).toEqual({ '37VIÑ': { pallets: 1, pesados: 1 } });
  });
});

describe('palletsVisibles', () => {
  it('sin datos de Picking, el número de Bodega sin aviso', () => {
    expect(palletsVisibles({ bodega: 3, terminada: false })).toEqual({ pallets: 3, porPesar: 0 });
  });
  it('en Bodega: el mayor de los dos y cuántos faltan por pesar (02SCL: 4 P, 2 por pesar)', () => {
    expect(palletsVisibles({ bodega: 2, pesaje: { pallets: 4, pesados: 2 }, terminada: false }))
      .toEqual({ pallets: 4, porPesar: 2 });
  });
  it('en Bodega con un pallet guardado sin pesar (06MQH: Bodega 6, Picking 6 con 5 pesados)', () => {
    expect(palletsVisibles({ bodega: 6, pesaje: { pallets: 6, pesados: 5 }, terminada: false }))
      .toEqual({ pallets: 6, porPesar: 1 });
  });
  it('terminada: manda Bodega aunque Picking diga más (Bodega unió pallets)', () => {
    expect(palletsVisibles({ bodega: 3, pesaje: { pallets: 5, pesados: 5 }, terminada: true }))
      .toEqual({ pallets: 3, porPesar: 0 });
  });
  it('terminada: «por pesar» nunca pasa de lo que Bodega registró', () => {
    expect(palletsVisibles({ bodega: 2, pesaje: { pallets: 5, pesados: 1 }, terminada: true }))
      .toEqual({ pallets: 2, porPesar: 2 });
  });
});
