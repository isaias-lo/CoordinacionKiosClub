import { describe, it, expect } from 'vitest';
import { avisosFueraDelBono, comoEnElBono, nombresDelBono, nombresParaElBono } from '../nombresDelBono';
import { planRegistro, type FilaHoja } from '../registroOlas';
import type { MovimientoPlanilla } from '../armarPlanilla';

// La columna A de «Bono Picking» como estaba el 02/12/2026 (01/11 → 01/12), recortada: el
// encabezado « Pickers» trae un espacio ADELANTE, cinco nombres traen uno ATRÁS y hay una fila vacía.
const COLUMNA_A = [
  ['$'], ['Unidades minimas'], ['Fecha inicial'], ['1/11/2026'],
  [' Pickers'],
  ['Cristian Morales '], ['Juliette Mendoza'], ['CRISTOBAL LABRA '], ['Jhon Negrette '],
  ['Diego Echeverría'], [''], ['Ariana Nikol Velazco '], ['Bryan montesino'],
  ['TOTAL'],
  ['Congelados- Chocolate'],
  ['Nombre'],
  ['Haisemberg Garmendia'], ['Valentina Conejera'], ['Diego Farr'], ['Joe Idrovo'],
  ['TOTAL'],
];
const BONO = nombresDelBono(COLUMNA_A);

describe('nombresDelBono', () => {
  it('toma los nombres de los DOS bloques, con sus espacios', () => {
    expect(BONO).toEqual([
      'Cristian Morales ', 'Juliette Mendoza', 'CRISTOBAL LABRA ', 'Jhon Negrette ', 'Diego Echeverría',
      'Ariana Nikol Velazco ', 'Bryan montesino',
      'Haisemberg Garmendia', 'Valentina Conejera', 'Diego Farr', 'Joe Idrovo',
    ]);
  });
  it('no toma los parámetros de arriba, los TOTAL ni el título del segundo bloque', () => {
    expect(BONO).not.toContain('Unidades minimas');
    expect(BONO).not.toContain('TOTAL');
    expect(BONO).not.toContain('Congelados- Chocolate');
  });
  it('acepta la columna como filas de la API o como texto suelto', () => {
    expect(nombresDelBono(['Nombre', 'Diego Farr', 'TOTAL'])).toEqual(['Diego Farr']);
  });
});

describe('comoEnElBono', () => {
  it('Pickers 5: sin el espacio final, se escribe el de su fila (el caso del 23/11)', () => {
    expect(comoEnElBono('Ariana Nikol Velazco', BONO)).toEqual({ nombre: 'Ariana Nikol Velazco ', enBono: true });
  });
  it('si solo cambian las mayúsculas, también se escribe el de la fila', () => {
    expect(comoEnElBono('cristobal labra ', BONO)).toEqual({ nombre: 'CRISTOBAL LABRA ', enBono: true });
  });
  it('una tilde de menos también se corrige', () => {
    expect(comoEnElBono('Diego Echeverria', BONO)).toEqual({ nombre: 'Diego Echeverría', enBono: true });
  });
  it('el que ya está bien escrito queda igual', () => {
    expect(comoEnElBono('Cristian Morales ', BONO)).toEqual({ nombre: 'Cristian Morales ', enBono: true });
  });
  it('alguien que no está en ninguna fila se avisa y no se cambia', () => {
    expect(comoEnElBono('Matias Pereira', BONO)).toEqual({ nombre: 'Matias Pereira', enBono: false });
  });
  it('con dos filas parecidas no se elige ninguna', () => {
    const dos = ['Ariana Nikol Velazco', 'Ariana Nikol Velazco '];
    expect(comoEnElBono('ARIANA  NIKOL VELAZCO', dos)).toEqual({ nombre: 'ARIANA  NIKOL VELAZCO', enBono: false });
  });
  it('sin la lista del bono no se puede afirmar nada: queda como estaba, sin aviso', () => {
    expect(comoEnElBono('Ariana Nikol Velazco', [])).toEqual({ nombre: 'Ariana Nikol Velazco', enBono: true });
  });
});

describe('nombresParaElBono y su aviso', () => {
  const porPersona = new Map([
    ['Ariana Nikol Velazco', 'Ariana Nikol Velazco'],      // nombre_olas recortado el 20/11
    ['Matias Pereira', 'Matias Pereira'],                  // no tiene fila en el bono
    ['Manuel Castillo', 'Manuel Castillo'],                // apoyo: no va en el bono, a propósito
  ]);
  const r = nombresParaElBono(porPersona, BONO, new Set(['Manuel Castillo']));

  it('cada nombre queda como en su fila', () => {
    expect(r.porPersona.get('Ariana Nikol Velazco')).toBe('Ariana Nikol Velazco ');
  });
  it('fuera del bono queda quien no tiene fila; el apoyo no se avisa', () => {
    expect([...r.fuera]).toEqual(['Matias Pereira']);
  });
  it('se avisa una vez por nombre, y solo si de verdad se va a escribir', () => {
    const avisos = avisosFueraDelBono([
      { columna: 'F', valor: 'Matias Pereira' }, { columna: 'S', valor: 'Isaac Henriquez' },
      { columna: 'F', valor: 'Matias Pereira' }, { columna: 'F', valor: 'Ariana Nikol Velazco ' },
    ], r.fuera);
    expect(avisos.map(a => a.tipo)).toEqual(['no-esta-en-bono']);
    expect(avisos[0].detalle).toContain('«Matias Pereira» no está en ninguna fila de «Bono Picking»');
    expect(avisosFueraDelBono([{ columna: 'S', valor: 'Matias Pereira' }], r.fuera)).toEqual([]);
  });
});

describe('el registro escribe el nombre de la fila del bono', () => {
  const mov = (p: Partial<MovimientoPlanilla> = {}): MovimientoPlanilla => ({
    cod: '01TPS', seccion: 'Comida', registros: 68, picker: 'Ariana Nikol Velazco', cuenta: 'Pickers 5',
    asignadoEn: '2026-12-01 14:12:00', validadoEn: null, estado: 'assigned', ...p,
  });
  const grupo = (desde: number, tienda: string, f = ''): FilaHoja[] => [
    { fila: desde, tienda, seccion: 'COMIDA', pistolero: f, usuario: '' },
    { fila: desde + 1, tienda: '', seccion: 'ASEO ', pistolero: '', usuario: '' },
    { fila: desde + 2, tienda: '', seccion: 'HOGAR', pistolero: '', usuario: '' },
  ];
  const { porPersona } = nombresParaElBono(new Map([['Ariana Nikol Velazco', 'Ariana Nikol Velazco']]), BONO, new Set());

  it('con el espacio final que su fila del bono pide', () => {
    const p = planRegistro([mov()], grupo(10, '01TPS'), porPersona);
    expect(p.escrituras).toContainEqual({ fila: 10, columna: 'F', valor: 'Ariana Nikol Velazco ' });
  });
  it('una fila ya escrita sin el espacio se reconoce como suya, no como otra persona', () => {
    const p = planRegistro([mov()], grupo(10, '01TPS', 'Ariana Nikol Velazco'), porPersona);
    expect(p.avisos.filter(a => a.tipo === 'ya-escrita')).toEqual([]);
  });
});

describe('el equipo sin cuenta propia, al registrar (08/12/2026)', () => {
  const BONO = ['Javiera Gonzalez ', 'Cristian Morales '];

  it('si tiene fila en el bono, se escribe EL de la fila', () => {
    const { porPersona, fuera } = nombresParaElBono(new Map([['Javiera Gonzalez', 'Javiera Gonzalez']]), BONO, new Set());
    expect(porPersona.get('Javiera Gonzalez')).toBe('Javiera Gonzalez ');
    expect(fuera.size).toBe(0);
  });

  it('si no tiene fila, se escribe igual con su nombre y se avisa: no queda vacío', () => {
    const { porPersona, fuera } = nombresParaElBono(new Map([['Demian Sierra', 'Demian Sierra']]), BONO, new Set());
    expect(porPersona.get('Demian Sierra')).toBe('Demian Sierra');
    expect(fuera.has('Demian Sierra')).toBe(true);
  });
});
