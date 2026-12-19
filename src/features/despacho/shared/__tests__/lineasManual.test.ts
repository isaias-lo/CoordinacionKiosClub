import { describe, it, expect } from 'vitest';
import { lineasDeSesion, rowToLine } from '../lineasManual';
import type { SesionRow } from '@/lib/despachoSesion';

const fila = (tienda_cod: string, fuente: string, pallets: number, bultos: number, chocolates = 0): SesionRow =>
  ({ fecha: '2026-12-19', fuente, tienda_cod, pallets, bultos, contenedores: 0, chocolates });

describe('lineasDeSesion — las líneas del Manual, las mismas en Bodega y en el Reporte', () => {
  it('una línea por tienda aunque las dos bodegas la reporten: el máximo de cada envase', () => {
    const [l] = lineasDeSesion([fila('01TPS', 'santiago', 4, 3, 1), fila('01TPS', 'regiones', 2, 5, 0)]);
    expect([l.cod, l.p, l.b, l.ch]).toEqual(['01TPS', 4, 5, 1]);
  });

  it('congelados no entra: es otra bodega', () => {
    expect(lineasDeSesion([fila('05LP', 'congelados', 0, 12), fila('13PIE', 'santiago', 3, 1, 2)]).map(l => l.cod))
      .toEqual(['13PIE']);
  });

  it('lo cargado en la pantalla abierta pisa solo la fila de su propio espejo', () => {
    const [l] = lineasDeSesion([fila('01TPS', 'santiago', 4, 3, 1)], [fila('01TPS', 'santiago', 5, 3, 1)]);
    expect(l.p).toBe(5);
  });

  it('ordenadas por código, para que dos copias del mismo día salgan iguales', () => {
    expect(lineasDeSesion([fila('13PIE', 'santiago', 3, 1), fila('01TPS', 'santiago', 4, 3)]).map(l => l.cod))
      .toEqual(['01TPS', '13PIE']);
  });

  it('una fila de regiones va al grupo REGIONES', () => {
    expect(rowToLine(fila('60PBL', 'regiones', 2, 0)).g).toBe('fal');
  });
});
