import { describe, it, expect } from 'vitest';
import { esDespacho, pestanaDe, destinoPestana, detalleTipo, TIPOS_DESPACHO } from '../despachoUnificado';

describe('esDespacho / pestanaDe', () => {
  it('seco, congelados, 2ª vuelta y el manual son la pestaña Despacho', () => {
    for (const m of ['drag', 'cong', 'v2', 'man']) {
      expect(esDespacho(m)).toBe(true);
      expect(pestanaDe(m)).toBe('drag');
    }
  });
  it('flota, plan y calendario son su propia pestaña', () => {
    for (const m of ['flota', 'plan', 'cal']) {
      expect(esDespacho(m)).toBe(false);
      expect(pestanaDe(m)).toBe(m);
    }
  });
  it('los tres tipos, en orden, con el color que tenía cada pestaña', () => {
    expect(TIPOS_DESPACHO.map(t => t.id)).toEqual(['drag', 'cong', 'v2']);
  });
});

describe('destinoPestana', () => {
  it('volver a Despacho desde afuera abre el último tablero usado', () => {
    expect(destinoPestana('drag', 'flota', 'cong')).toBe('cong');
    expect(destinoPestana('drag', 'plan', 'drag')).toBe('drag');
  });
  it('tocar Despacho estando adentro no cambia de tablero', () => {
    expect(destinoPestana('drag', 'v2', 'drag')).toBe('v2');
    expect(destinoPestana('drag', 'man', 'cong')).toBe('man');
  });
  it('las otras pestañas van a sí mismas', () => {
    expect(destinoPestana('flota', 'cong', 'cong')).toBe('flota');
  });
});

describe('detalleTipo', () => {
  it('seco cuenta listas y las que siguen en Bodega', () => {
    expect(detalleTipo('drag', { sinCamion: 9, enBodega: 6 })).toBe('9 listas · 6 en Bodega');
    expect(detalleTipo('drag', { sinCamion: 1, enBodega: 0 })).toBe('1 lista');
    expect(detalleTipo('drag', { sinCamion: 0, enBodega: 2 })).toBe('2 en Bodega');
  });
  it('sin nada pendiente dice que está todo asignado', () => {
    expect(detalleTipo('drag', { sinCamion: 0, enBodega: 0 })).toBe('todo asignado');
    expect(detalleTipo('cong', { sinCamion: 0 })).toBe('todo asignado');
  });
  it('2ª vuelta cuenta pendientes de días anteriores', () => {
    expect(detalleTipo('v2', { sinCamion: 0, pendientes: 3 })).toBe('3 pendientes');
    expect(detalleTipo('v2', { sinCamion: 0, pendientes: 1 })).toBe('1 pendiente');
    expect(detalleTipo('v2', { sinCamion: 0, pendientes: 0 })).toBe('sin pendientes');
  });
});
