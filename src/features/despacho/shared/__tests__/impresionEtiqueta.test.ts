import { describe, it, expect } from 'vitest';
import { CLASE_CUERPO_ETIQUETA, CSS_IMPRESION_ETIQUETAS } from '../impresionEtiqueta';

describe('impresión de etiquetas: solo se estira el cuerpo (65POF, 10/12/2026)', () => {
  it('la regla que llena la hoja nombra al cuerpo por su clase', () => {
    expect(CSS_IMPRESION_ETIQUETAS).toContain(`.picking-label>.${CLASE_CUERPO_ETIQUETA}{flex:1!important`);
  });

  it('no estira cualquier bloque hijo: la banda de apertura y los distintivos conservan su tamaño', () => {
    expect(CSS_IMPRESION_ETIQUETAS).not.toMatch(/\.picking-label\s*>\s*div\b/);
  });

  it('sigue imprimiendo una etiqueta por hoja, apaisada y con los fondos', () => {
    expect(CSS_IMPRESION_ETIQUETAS.startsWith('@media print{')).toBe(true);
    expect(CSS_IMPRESION_ETIQUETAS).toContain('@page{size:landscape;margin:0}');
    expect(CSS_IMPRESION_ETIQUETAS).toContain('break-after:page');
    expect(CSS_IMPRESION_ETIQUETAS).toContain('print-color-adjust:exact');
  });
});
