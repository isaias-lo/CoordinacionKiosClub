import { describe, it, expect } from 'vitest';
import { contar, plural } from '../plural';

describe('plural', () => {
  it('uno va en singular', () => {
    expect(plural(1, 'abierta')).toBe('abierta');
  });

  it('cero y varios van en plural', () => {
    expect(plural(0, 'abierta')).toBe('abiertas');
    expect(plural(2, 'abierta')).toBe('abiertas');
  });

  it('acepta un plural que no es singular + «s»', () => {
    expect(plural(3, 'lugar', 'lugares')).toBe('lugares');
    expect(plural(1, 'lugar', 'lugares')).toBe('lugar');
  });
});

describe('contar', () => {
  it('pone el número delante', () => {
    expect(contar(1, 'día')).toBe('1 día');
    expect(contar(4, 'día')).toBe('4 días');
    expect(contar(0, 'gancho')).toBe('0 ganchos');
  });
});
