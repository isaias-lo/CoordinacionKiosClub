import { describe, it, expect } from 'vitest';
import { lineasParaEnviar, revisarLinea, type LineaVisita } from '../visita';
import { CAMPOS_PIEZA_VACIOS } from '../piezas';

const linea = (p: Partial<LineaVisita> = {}): LineaVisita => ({
  clave: 'l1', descripcion: 'Instalar extractores', categoria: 'Climatización', medidas: CAMPOS_PIEZA_VACIOS, ...p,
});

describe('revisarLinea', () => {
  it('una línea común va sin piezas', () => {
    expect(revisarLinea(linea())).toEqual({ ok: true, descripcion: 'Instalar extractores', categoria: 'Climatización', piezas: [] });
  });

  it('sin texto, falta qué hay que hacer', () => {
    expect(revisarLinea(linea({ descripcion: '  ' }))).toEqual({ ok: false, falta: 'qué hay que hacer' });
  });

  it('una del taller lleva su pieza', () => {
    const r = revisarLinea(linea({
      descripcion: 'Ranurado en pilar', categoria: 'Ranurados y pallets',
      medidas: { ...CAMPOS_PIEZA_VACIOS, alto: '210', ancho: '16' },
    }));
    expect(r).toEqual({
      ok: true, descripcion: 'Ranurado en pilar', categoria: 'Ranurados y pallets',
      piezas: [{ altoCm: 210, anchoCm: 16, cantidad: 1, ganchos: 0, sinMedida: false }],
    });
  });

  it('una del taller sin medida y sin marcarlo no pasa', () => {
    const r = revisarLinea(linea({ categoria: 'Ranurados y pallets' }));
    expect(r.ok).toBe(false);
  });

  it('las medidas de una línea que ya no es del taller se ignoran', () => {
    const r = revisarLinea(linea({ medidas: { ...CAMPOS_PIEZA_VACIOS, alto: 'x' } }));
    expect(r.ok && r.piezas).toEqual([]);
  });
});

describe('lineasParaEnviar', () => {
  it('ignora las líneas en blanco', () => {
    const l = [linea({ clave: 'a' }), linea({ clave: 'b', descripcion: ' ' }), linea({ clave: 'c' })];
    expect(lineasParaEnviar(l).map(x => x.clave)).toEqual(['a', 'c']);
  });
});
