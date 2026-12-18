import { describe, it, expect } from 'vitest';
import { filasPorId, filasDeLaUnidad, type FilaQueApunta, type UnidadQueSeBorra } from '../limpiarDespacho';

// La columna A de la hoja: fila 1 = encabezado, el resto ids de despacho.
const colA = ['ID', 'P151SER11092026P', '1B01TPS12092026B', 'P251SER11092026P', '2B01TPS12092026B'];

describe('filasPorId', () => {
  it('ubica la fila del id buscado (1-indexada, contando el encabezado)', () => {
    expect(filasPorId(colA, new Set(['P251SER11092026P']))).toEqual([4]);
  });

  it('devuelve las filas de mayor a menor: borrar de abajo hacia arriba no corre a las demás', () => {
    expect(filasPorId(colA, new Set(['P151SER11092026P', '2B01TPS12092026B']))).toEqual([5, 2]);
  });

  it('nunca devuelve el encabezado, aunque el id se llame "ID"', () => {
    expect(filasPorId(colA, new Set(['ID']))).toEqual([]);
  });

  it('sin coincidencias no borra nada', () => {
    expect(filasPorId(colA, new Set(['no-existe']))).toEqual([]);
  });

  it('ignora espacios y celdas vacías', () => {
    expect(filasPorId(['ID', '  P151SER11092026P  ', null, undefined], new Set(['P151SER11092026P']))).toEqual([2]);
  });

  it('una hoja vacía no rompe', () => {
    expect(filasPorId([], new Set(['x']))).toEqual([]);
  });
});

// Caso real del 18/12/2026: el pallet 11.200 (un CH de 61RIO armado el 01/12) tenía el mismo
// `picking_slot_id` que CH213PIE02092026CH, una fila de 13PIE del 01/09 migrada del proyecto viejo
// el 28/09 a las 18:36 (21:36 UTC).
const pallet: UnidadQueSeBorra = { id: 11200, store_cod: '61RIO', created_at: '2026-12-01T14:05:10.000Z' };
const filaDePicking: FilaQueApunta = { id: 'CH261RIO01122026CH', cod: '61RIO', created_at: '2026-12-01T14:05:11.400Z' };
const filaMigrada: FilaQueApunta = { id: 'CH213PIE02092026CH', cod: '13PIE', created_at: '2026-09-28T21:36:00.000Z' };

describe('filasDeLaUnidad', () => {
  it('borra la fila que Picking escribió para esta unidad', () => {
    expect(filasDeLaUnidad([filaDePicking], pallet)).toEqual(['CH261RIO01122026CH']);
  });

  it('no toca la fila migrada de septiembre que comparte el número', () => {
    expect(filasDeLaUnidad([filaDePicking, filaMigrada], pallet)).toEqual(['CH261RIO01122026CH']);
  });

  it('no toca una fila migrada aunque sea de la misma tienda: es de meses antes', () => {
    const mismaTienda = { ...filaMigrada, id: 'CH161RIO02092026CH', cod: '61RIO' };
    expect(filasDeLaUnidad([mismaTienda], pallet)).toEqual([]);
  });

  it('no toca una fila de otra tienda aunque sea posterior al pallet', () => {
    expect(filasDeLaUnidad([{ ...filaDePicking, cod: '13PIE' }], pallet)).toEqual([]);
  });

  it('acepta una fila unos segundos anterior al pallet (relojes), no una de días antes', () => {
    const segundosAntes = { ...filaDePicking, created_at: '2026-12-01T14:04:50.000Z' };
    const dosDiasAntes = { ...filaDePicking, id: 'otra', created_at: '2026-11-29T14:05:10.000Z' };
    expect(filasDeLaUnidad([segundosAntes, dosDiasAntes], pallet)).toEqual(['CH261RIO01122026CH']);
  });

  it('sin hora de creación (de la fila o del pallet) no borra nada', () => {
    expect(filasDeLaUnidad([{ ...filaDePicking, created_at: null }], pallet)).toEqual([]);
    expect(filasDeLaUnidad([filaDePicking], { ...pallet, created_at: null })).toEqual([]);
    expect(filasDeLaUnidad([{ ...filaDePicking, created_at: 'no es fecha' }], pallet)).toEqual([]);
  });

  it('sin tienda (de la fila o del pallet) no borra nada', () => {
    expect(filasDeLaUnidad([{ ...filaDePicking, cod: null }], pallet)).toEqual([]);
    expect(filasDeLaUnidad([filaDePicking], { ...pallet, store_cod: '  ' })).toEqual([]);
  });

  it('compara la tienda sin importar espacios, mayúsculas ni cómo viene escrita la Ñ', () => {
    const unidad = { ...pallet, store_cod: '23PE\u00d1' };
    const fila = { ...filaDePicking, id: 'P123PEN01122026P', cod: ' 23pen\u0303 ' };
    expect(filasDeLaUnidad([fila], unidad)).toEqual(['P123PEN01122026P']);
  });

  it('sin filas no hay nada que borrar', () => {
    expect(filasDeLaUnidad([], pallet)).toEqual([]);
  });
});
