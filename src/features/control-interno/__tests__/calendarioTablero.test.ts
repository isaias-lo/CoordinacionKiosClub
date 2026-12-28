import { describe, it, expect } from 'vitest';
import { busquedaEnTablero, diasDelTablero, diasOcultos, marcaEnTablero } from '../calendarioTablero';
import type { CalGrupos } from '../grupoCalendario';

// La semana del 28 al 31/12/2026: de lunes a jueves, y de viernes a domingo sin tiendas (como quedó en la base,
// recortada a unas pocas tiendas reales por día).
const vacio = () => ({ rm: [] as string[], costa: [] as string[], fal: [] as string[] });
const semana = (): CalGrupos => ({
  LU: { rm: ['01TPS', '40LIL'], costa: ['37VIÑ'], fal: ['51SER'] },
  MA: { rm: ['17MAI'], costa: [], fal: ['51SER'] },
  MI: { rm: ['23PEÑ'], costa: ['37VIÑ'], fal: [] },
  JU: { rm: ['23PEÑ', '40LIL'], costa: [], fal: ['51SER'] },
  VI: vacio(), SA: vacio(), DO: vacio(),
});

describe('diasDelTablero', () => {
  it('con «Ocultar días sin tiendas», el viernes y el sábado vacíos no ocupan columna', () => {
    expect(diasDelTablero(semana(), semana(), 6, true)).toEqual(['LU', 'MA', 'MI', 'JU']);
  });
  it('sin «Ocultar», de lunes hasta lo que diga «Días», vacíos incluidos', () => {
    expect(diasDelTablero(semana(), semana(), 6, false)).toEqual(['LU', 'MA', 'MI', 'JU', 'VI', 'SA']);
  });
  it('un día con tiendas solo en otra zona sí se ve: el día no está vacío', () => {
    const cal = { ...semana(), VI: { rm: [], costa: ['37VIÑ'], fal: [] } };
    expect(diasDelTablero(cal, cal, 5, true)).toEqual(['LU', 'MA', 'MI', 'JU', 'VI']);
  });
  it('un día que se vació en esta edición sigue a la vista hasta guardar', () => {
    const editado = { ...semana(), MA: vacio() };
    expect(diasDelTablero(editado, semana(), 6, true)).toContain('MA');
    // Ya guardado, sale.
    expect(diasDelTablero(editado, editado, 6, true)).not.toContain('MA');
  });
  it('un día que se llena editando aparece sin esperar a guardar', () => {
    const editado = { ...semana(), VI: { rm: ['40LIL'], costa: [], fal: [] } };
    expect(diasDelTablero(editado, semana(), 6, true)).toContain('VI');
  });
  it('sin lo guardado (todavía no cargó) decide con lo que hay', () => {
    expect(diasDelTablero(semana(), null, 6, true)).toEqual(['LU', 'MA', 'MI', 'JU']);
  });
  it('si ningún día tiene tiendas no oculta nada: un tablero sin columnas no sirve', () => {
    const nada: CalGrupos = { LU: vacio(), MA: vacio(), MI: vacio(), JU: vacio(), VI: vacio(), SA: vacio(), DO: vacio() };
    expect(diasDelTablero(nada, nada, 5, true)).toEqual(['LU', 'MA', 'MI', 'JU', 'VI']);
    expect(diasOcultos(nada, nada, 5, true)).toEqual([]);
  });
  it('«Días» fuera de rango se acota entre 1 y 7', () => {
    expect(diasDelTablero(semana(), semana(), 0, false)).toEqual(['LU']);
    expect(diasDelTablero(semana(), semana(), 9, false)).toHaveLength(7);
  });
});

describe('diasOcultos', () => {
  it('dice cuáles deja afuera, para mostrarlo al lado del interruptor', () => {
    expect(diasOcultos(semana(), semana(), 6, true)).toEqual(['VI', 'SA']);
  });
  it('sin «Ocultar» no deja ninguno', () => {
    expect(diasOcultos(semana(), semana(), 6, false)).toEqual([]);
  });
  it('con «Días» hasta el jueves no hay nada que ocultar', () => {
    expect(diasOcultos(semana(), semana(), 4, true)).toEqual([]);
  });
});

describe('busquedaEnTablero y marcaEnTablero', () => {
  const NOMBRES: Record<string, string> = {
    '01TPS': 'Trapenses', '40LIL': 'Las Lilas', '17MAI': 'Maipú', '23PEÑ': 'Peñalolén',
    '37VIÑ': 'Viña del Mar', '51SER': 'Serena 2',
  };
  const nombre = (cod: string) => NOMBRES[cod] ?? cod;
  // Lo que se ve en la pestaña RM, de lunes a jueves.
  const RM = ['01TPS', '40LIL', '17MAI', '23PEÑ'];

  it('«LIL»: Las Lilas en amarillo y el resto aclarado', () => {
    const b = busquedaEnTablero('LIL', RM, nombre);
    expect([...b.coinciden]).toEqual(['40LIL']);
    expect(marcaEnTablero('40LIL', b)).toBe('resaltada');
    expect(marcaEnTablero('01TPS', b)).toBe('aclarada');
  });
  it('por nombre, sin mayúsculas ni tildes: «maipu» encuentra Maipú', () => {
    expect([...busquedaEnTablero('maipu', RM, nombre).coinciden]).toEqual(['17MAI']);
  });
  it('el código como se ve en pantalla, con espacio: «40 LIL»', () => {
    expect([...busquedaEnTablero('40 LIL', RM, nombre).coinciden]).toEqual(['40LIL']);
  });
  it('la Ñ como N: «23pen» encuentra 23PEÑ', () => {
    expect([...busquedaEnTablero('23pen', RM, nombre).coinciden]).toEqual(['23PEÑ']);
  });
  it('busca dentro del nombre: «pen» pinta 23PEÑ y también Trapenses', () => {
    expect([...busquedaEnTablero('pen', RM, nombre).coinciden]).toEqual(['01TPS', '23PEÑ']);
  });
  it('una tienda que no está a la vista no aclara el tablero', () => {
    const b = busquedaEnTablero('51SER', RM, nombre);
    expect(b.coinciden.size).toBe(0);
    expect(b.aclarar).toBe(false);
    expect(marcaEnTablero('40LIL', b)).toBeNull();
  });
  it('sin búsqueda no se marca nada', () => {
    const b = busquedaEnTablero('   ', RM, nombre);
    expect(b.aclarar).toBe(false);
    expect(RM.map(c => marcaEnTablero(c, b))).toEqual([null, null, null, null]);
  });
});
