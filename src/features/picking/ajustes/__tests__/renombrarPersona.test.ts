import { describe, it, expect } from 'vitest';
import {
  elegibles, etiquetaRenombrada, palabraParaBuscar, patronDePalabra, textoCorregido, textoLoAnotado,
  validarRenombre, type PersonaPicking,
} from '../personasPicking';

// La lista del 17/12/2026: dueños de cuenta y personas sin cuenta.
const duenos = { 'Pickers 13': 'Valentina Conejera', 'Pickers 9': 'Marcelo Vergara' };
const personas: PersonaPicking[] = [
  { id: 15, nombre: 'valeria vergara', clave: 'valeria vergara', apoyo: true, area: 'Web', activo: true },
  { id: 14, nombre: 'Maria Camila', clave: 'maria camila', apoyo: true, area: 'Etiquetado', activo: true },
  { id: 4, nombre: 'Claudia Gonzalez', clave: 'claudia gonzalez', apoyo: true, area: 'Etiquetado', activo: true },
];
const lista = elegibles(duenos, personas);
const valeria = lista.find(e => e.clave === 'valeria vergara')!;
const camila = lista.find(e => e.clave === 'maria camila')!;

describe('validarRenombre', () => {
  it('acepta corregir mayúsculas: es la misma persona, con el nombre bien escrito', () => {
    const v = validarRenombre('Valeria Vergara', valeria, lista);
    expect(v).toMatchObject({ ok: true, nombre: 'Valeria Vergara', clave: 'valeria vergara' });
  });

  it('acepta completar el apellido', () => {
    expect(validarRenombre('Maria Camila Gonzalez', camila, lista)).toMatchObject({ ok: true, clave: 'maria camila gonzalez' });
  });

  it('no deja ponerle el nombre de otra persona que ya está', () => {
    const v = validarRenombre('Claudia Gonzalez', camila, lista);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.motivo).toBe('Ya está en la lista: Claudia Gonzalez.');
  });

  it('tampoco el de un dueño de cuenta', () => {
    expect(validarRenombre('Marcelo Vergara', valeria, lista).ok).toBe(false);
  });

  it('el mismo nombre, o uno sin apellido, no se guarda', () => {
    expect(validarRenombre('valeria vergara', valeria, lista)).toMatchObject({ ok: false, motivo: 'Es el mismo nombre.' });
    expect(validarRenombre('Va', valeria, lista)).toMatchObject({ ok: false, motivo: 'Escribe el nombre y el apellido.' });
  });

  it('avisa las parecidas, como al agregar', () => {
    const v = validarRenombre('Claudia', camila, lista);
    expect(v.ok && v.parecidas.map(p => p.nombre)).toEqual(['Claudia Gonzalez']);
  });
});

describe('etiquetaRenombrada', () => {
  it('cambia el nombre y conserva la marca «(Apoyo)»', () => {
    expect(etiquetaRenombrada('valeria vergara (Apoyo)', 'valeria vergara', 'Valeria Vergara')).toBe('Valeria Vergara (Apoyo)');
    expect(etiquetaRenombrada('Valeria vergara', 'valeria vergara', 'Valeria Vergara')).toBe('Valeria Vergara');
    expect(etiquetaRenombrada('VALERIA VERGARA APOYO)', 'valeria vergara', 'Valeria Vergara')).toBe('Valeria Vergara (Apoyo)');
  });

  it('solo el nombre COMPLETO: «Marcelo Vergara» no es de «valeria vergara»', () => {
    expect(etiquetaRenombrada('Marcelo Vergara', 'valeria vergara', 'Valeria Vergara')).toBeNull();
    expect(etiquetaRenombrada('Valeria', 'valeria vergara', 'Valeria Vergara')).toBeNull();
  });

  it('lo que no es un nombre, como la marca de tienda terminada, no se toca', () => {
    expect(etiquetaRenombrada('{"terminada":true,"por":"Steven Plaza"}', 'steven plaza', 'Stiven Plaza')).toBeNull();
    expect(etiquetaRenombrada('', 'steven plaza', 'Stiven Plaza')).toBeNull();
  });
});

describe('palabraParaBuscar y patronDePalabra', () => {
  it('busca por la palabra más larga del nombre', () => {
    expect(palabraParaBuscar('valeria vergara')).toBe('valeria');
    expect(palabraParaBuscar('johan caceres')).toBe('caceres');
  });

  it('encuentra la palabra con o sin tildes y sin importar mayúsculas', () => {
    const r = new RegExp(patronDePalabra('caceres'), 'i');
    expect(r.test('JOHAN CÁCERES (APOYO)')).toBe(true);
    expect(r.test('Johan Caceres')).toBe(true);
    expect(new RegExp(patronDePalabra('pena'), 'i').test('Ana Peña')).toBe(true);
  });

  it('escapa lo que en una expresión regular tiene significado', () => {
    expect(patronDePalabra('a.b')).toBe('[aáàâä]\\.b');
  });
});

describe('lo que se avisa', () => {
  it('al abrir: cuánto de lo ya anotado lleva ese nombre y de cuándo', () => {
    expect(textoLoAnotado(null)).toBe('Contando lo ya anotado con este nombre…');
    expect(textoLoAnotado({ tarjetas: 3, pallets: 1, desde: '2026-12-17', hasta: '2026-12-17' }))
      .toBe('Se corrige también en lo ya anotado: 3 tarjetas de Picking y 1 pallet del 17/12.');
    expect(textoLoAnotado({ tarjetas: 1, pallets: 6, desde: '2026-12-01', hasta: '2026-12-17' }))
      .toBe('Se corrige también en lo ya anotado: 1 tarjeta de Picking y 6 pallets del 01/12 al 17/12.');
    expect(textoLoAnotado({ tarjetas: 0, pallets: 0 })).toBe('Todavía no hay nada anotado con este nombre.');
  });

  it('al guardar: qué se corrigió, o nada si no había nada anotado', () => {
    expect(textoCorregido(3, 1)).toBe('También se corrigió en 3 tarjetas de Picking y 1 pallet.');
    expect(textoCorregido(0, 0)).toBe('');
  });
});
