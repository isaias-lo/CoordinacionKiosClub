import { describe, it, expect } from 'vitest';
import { alineacionDelMenu } from '../menuImprimir';

describe('alineacionDelMenu', () => {
  it('con el botón hacia la derecha de la pantalla, abre hacia la izquierda (como el mockup)', () => {
    expect(alineacionDelMenu(1100, 1200, 350, 1440)).toBe('right');
  });

  it('con el botón al principio de la línea, abre hacia la derecha para no salirse', () => {
    expect(alineacionDelMenu(16, 120, 350, 1440)).toBe('left');
  });

  it('justo en el margen todavía entra hacia la izquierda', () => {
    expect(alineacionDelMenu(300, 358, 350, 1440)).toBe('right');
    expect(alineacionDelMenu(300, 357, 350, 1440)).toBe('left');
  });

  it('si no entra de ningún lado, se queda hacia la izquierda', () => {
    expect(alineacionDelMenu(100, 200, 350, 300)).toBe('right');
  });
});
