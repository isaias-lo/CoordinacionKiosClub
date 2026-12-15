import { describe, it, expect } from 'vitest';
import { buscarTiendas, iniciales, normalizar } from '../buscarTienda';
import type { TiendaMant } from '../../tipos';

const t = (codigo: string, nombre: string): TiendaMant => ({ codigo, nombre, zona: 'RM' });
const TIENDAS: TiendaMant[] = [
  t('05LP', 'Luis Pasteur'),
  t('60PBL', 'Los Pablos'),
  t('11ILC', 'Isabel la Católica'),
  t('23PEÑ', 'Peñalolén'),
  t('37VIÑ', 'Viña del Mar'),
  t('09LEO', 'Los Leones'),
  t('26ALC', 'Alto las Condes'),
  t('12LAS', 'Las Condes'),
  t('CD', 'Bodega (CD)'),
];
const codigos = (q: string) => buscarTiendas(TIENDAS, q).map(x => x.codigo);

describe('normalizar / iniciales', () => {
  it('quita tildes, mayúsculas y la tilde de la Ñ', () => {
    expect(normalizar('  Peñalolén ')).toBe('penalolen');
    expect(normalizar('VIÑA')).toBe('vina');
  });

  it('iniciales de cada palabra, también las cortas; los paréntesis separan', () => {
    expect(iniciales('Isabel la Católica')).toBe('ilc');
    expect(iniciales('Bodega (CD)')).toBe('bc');
  });
});

describe('buscarTiendas', () => {
  it('sin texto no trae nada', () => {
    expect(codigos('')).toEqual([]);
    expect(codigos('   ')).toEqual([]);
  });

  it('«LP» trae primero Luis Pasteur por el código, después Los Pablos por iniciales', () => {
    expect(codigos('LP')).toEqual(['05LP', '60PBL']);
  });

  it('el código exacto le gana a todo', () => {
    expect(codigos('cd')[0]).toBe('CD');
  });

  it('busca por el comienzo de cualquier palabra del nombre', () => {
    expect(codigos('leon')).toEqual(['09LEO']);
  });

  it('da lo mismo la tilde o la Ñ, en el nombre y en el código', () => {
    expect(codigos('penalolen')).toEqual(['23PEÑ']);
    expect(codigos('vin')).toEqual(['37VIÑ']);
  });

  it('a igual calce ordena por nombre', () => {
    // «condes»: las dos calzan por comienzo de palabra
    expect(codigos('condes')).toEqual(['26ALC', '12LAS']);
  });

  it('lo que calza en el código va antes que lo que calza en medio del nombre', () => {
    // «i»: 11ILC y 37VIÑ la tienen en el código (empatan: van por nombre); Luis Pasteur, en medio del nombre
    expect(codigos('i')).toEqual(['11ILC', '37VIÑ', '05LP']);
  });

  it('iniciales: «ilc» trae Isabel la Católica', () => {
    expect(codigos('ilc')).toEqual(['11ILC']);
    expect(codigos('ldm')).toEqual([]);
    expect(codigos('vdm')).toEqual(['37VIÑ']);
  });

  it('también encuentra texto en medio del nombre, al final', () => {
    expect(codigos('ste')).toEqual(['05LP']);
  });

  it('nada que calce: lista vacía', () => {
    expect(codigos('zzz')).toEqual([]);
  });
});
