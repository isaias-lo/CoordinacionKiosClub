import { describe, it, expect } from 'vitest';
import { agruparPorArea, ordenarAreas, siguienteOrden, validarAreaNueva } from '../areasApoyo';
import { claveSinMarcas, nombreLimpio, type Elegible } from '../personasPicking';

// Las seis de la tabla al crearse (sql/2026-12-19_areas_apoyo.sql).
const FILAS = [
  { nombre: 'Otra', orden: 999 }, { nombre: 'Web', orden: 10 }, { nombre: 'Movimiento interno', orden: 50 },
  { nombre: 'Etiquetado', orden: 20 }, { nombre: 'Control interno', orden: 40 }, { nombre: 'Inventario', orden: 30 },
];
const AREAS = ordenarAreas(FILAS);

describe('ordenarAreas y siguienteOrden', () => {
  it('por su orden, con Otra al final', () => {
    expect(AREAS).toEqual(['Web', 'Etiquetado', 'Inventario', 'Control interno', 'Movimiento interno', 'Otra']);
  });
  it('a igual orden, alfabético', () => {
    expect(ordenarAreas([{ nombre: 'Zeta', orden: 60 }, { nombre: 'Alfa', orden: 60 }])).toEqual(['Alfa', 'Zeta']);
  });
  it('una nueva va después de las demás y antes de Otra', () => {
    expect(siguienteOrden(FILAS)).toBe(60);
    expect(siguienteOrden([])).toBe(10);
  });
});

describe('validarAreaNueva', () => {
  it('acepta un área nueva y le pone mayúscula inicial', () => {
    expect(validarAreaNueva('  bodega   web ', AREAS)).toEqual({ ok: true, nombre: 'Bodega web' });
  });
  it('no repite una que ya está, aunque cambien las mayúsculas, las tildes o el plural', () => {
    expect(validarAreaNueva('inventario', AREAS)).toMatchObject({ ok: false, existente: 'Inventario' });
    expect(validarAreaNueva('Inventarios', AREAS)).toMatchObject({ ok: false, existente: 'Inventario' });
    expect(validarAreaNueva('MOVIMIENTO INTERNO', AREAS)).toMatchObject({ ok: false, existente: 'Movimiento interno' });
  });
  it('tampoco una con una letra cambiada: partiría a la misma gente en dos grupos', () => {
    expect(validarAreaNueva('Etiquetdo', AREAS)).toMatchObject({ ok: false, motivo: 'Ya está: Etiquetado.' });
  });
  it('pide un nombre y pone un tope', () => {
    expect(validarAreaNueva(' ', AREAS)).toMatchObject({ ok: false, motivo: 'Escribe el nombre del área.' });
    expect(validarAreaNueva('x'.repeat(41), AREAS)).toMatchObject({ ok: false, motivo: 'Máximo 40 letras.' });
  });
});

const p = (nombre: string, area: string | null): Elegible =>
  ({ nombre, clave: nombre.toLowerCase(), apoyo: true, area, duenoDe: [], id: 1 });

describe('agruparPorArea', () => {
  const grupos = agruparPorArea([
    p('Millaray', 'Web'), p('Beatriz Miranda', 'Web'), p('Sofia Cortez', 'Etiquetado'),
    p('Jordi Caceres', null), p('Tanya Molina', 'Otra'), p('Alguien', 'Area borrada'),
  ], AREAS);

  it('en el orden de las áreas, con las vacías y Sin área al final', () => {
    expect(grupos.map(g => [g.area, g.personas.length])).toEqual([
      ['Web', 2], ['Etiquetado', 1], ['Inventario', 0], ['Control interno', 0], ['Movimiento interno', 0],
      ['Otra', 1], ['Area borrada', 1], [null, 1]]);
  });
  it('dentro de cada área, por nombre', () => {
    expect(grupos[0].personas.map(x => x.nombre)).toEqual(['Beatriz Miranda', 'Millaray']);
  });
  it('sin nadie sin área, no sale ese grupo', () => {
    expect(agruparPorArea([p('Millaray', 'Web')], AREAS).some(g => g.area === null)).toBe(false);
  });
});

describe('las palabras del área no son parte del nombre', () => {
  it('«Movimiento interno» escrito junto al nombre se saca, como las otras áreas', () => {
    expect(nombreLimpio('JUAN PEREZ (APOYO MOVIMIENTO INTERNO)')).toBe('Juan Perez');
    expect(claveSinMarcas('Juan Perez movimiento interno')).toBe('juan perez');
  });
});
