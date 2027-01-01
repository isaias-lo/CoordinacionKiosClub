import { describe, expect, it } from 'vitest';
import { unSoloNombre } from '../unSoloNombre';

describe('unSoloNombre: una persona, un nombre en toda la respuesta', () => {
  it('manda la escritura de Ajustes, aunque otra aparezca más', () => {
    const n = unSoloNombre(['ana nunez', 'ana nunez', 'Ana Núñez'], ['Ana Núñez', 'Beto Prueba']);
    expect(['ana nunez', 'ANA NÚÑEZ', 'Ana  Núñez (Apoyo)'].map(n)).toEqual(['Ana Núñez', 'Ana Núñez', 'Ana Núñez']);
  });
  it('sin Ajustes, la que más aparece', () => {
    expect(unSoloNombre(['Ana Nunez', 'ana nunez', 'Ana Nunez'])('ana nunez')).toBe('Ana Nunez');
  });
  it('un apellido escrito de otra forma no se junta: eso lo confirma una persona', () => {
    const n = unSoloNombre(['Ana Soto', 'Ana Sotto'], ['Ana Sotto']);
    expect(n('Ana Soto')).toBe('Ana Soto');
  });
});
