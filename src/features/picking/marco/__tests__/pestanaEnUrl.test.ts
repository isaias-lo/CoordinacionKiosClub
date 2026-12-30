import { describe, it, expect } from 'vitest';
import { nombreEnUrl, panelAlAbrir, pestanaDesdeUrl, urlConPestana } from '../pestanaEnUrl';

describe('pestanaDesdeUrl', () => {
  it('?pestana=planilla abre la Planilla (la clave interna es «hoja»)', () => {
    expect(pestanaDesdeUrl('?pestana=planilla')).toBe('hoja');
    expect(pestanaDesdeUrl('?pestana=hoja')).toBe('hoja');
  });

  it('los nombres del menú, con tildes o mayúsculas', () => {
    expect(pestanaDesdeUrl('?pestana=seco')).toBe('monitoreo');
    expect(pestanaDesdeUrl('?pestana=Estad%C3%ADsticas')).toBe('estadisticas');
    expect(pestanaDesdeUrl('?pestana=CONGELADOS')).toBe('congelados');
    expect(pestanaDesdeUrl('?otro=1&pestana=calendario')).toBe('calendario');
  });

  it('sin el parámetro, o con una pestaña que no existe, ninguna: vale la recordada', () => {
    expect(pestanaDesdeUrl('')).toBeNull();
    expect(pestanaDesdeUrl(null)).toBeNull();
    expect(pestanaDesdeUrl('?pestana=bodega')).toBeNull();
    expect(pestanaDesdeUrl('?pestana=')).toBeNull();
  });
});

describe('urlConPestana y nombreEnUrl', () => {
  it('pone ?pestana= con el nombre del menú y deja lo demás', () => {
    expect(urlConPestana('https://coordinacion-kios-club.vercel.app/picking', 'hoja')).toBe('/picking?pestana=planilla');
    expect(urlConPestana('https://x.app/picking?pestana=seco&a=1#b', 'estadisticas')).toBe('/picking?pestana=estadisticas&a=1#b');
    expect(nombreEnUrl('monitoreo')).toBe('seco');
  });

  it('ida y vuelta: cada pestaña vuelve a ser la misma', () => {
    for (const tab of ['monitoreo', 'congelados', 'actividad', 'hoja', 'historial', 'estadisticas', 'configuracion', 'calendario'] as const) {
      expect(pestanaDesdeUrl(`?pestana=${nombreEnUrl(tab)}`)).toBe(tab);
    }
  });
});

describe('panelAlAbrir: el marcador abría en Seco diciendo «Planilla»', () => {
  it('Planilla, Estadísticas y las demás abren directo su contenido', () => {
    expect(panelAlAbrir('hoja', 0)).toBe('planilla');
    expect(panelAlAbrir('estadisticas', 0)).toBe('planilla');
    expect(panelAlAbrir('calendario', 0)).toBe('planilla');
  });

  it('Seco y Congelados, como la barra de abajo: la lista si no hay tiendas elegidas', () => {
    expect(panelAlAbrir('monitoreo', 0)).toBe('stores');
    expect(panelAlAbrir('congelados', 0)).toBe('stores');
    expect(panelAlAbrir('monitoreo', 3)).toBe('planilla');
  });
});
