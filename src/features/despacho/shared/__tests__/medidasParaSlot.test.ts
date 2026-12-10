import { describe, it, expect } from 'vitest';
import { medidaEntera, camposParaSlot } from '../medidasParaSlot';

describe('medidaEntera', () => {
  it('redondea al centímetro', () => {
    expect(medidaEntera(80.5)).toBe(81);
    expect(medidaEntera(131.4)).toBe(131);
    expect(medidaEntera(80)).toBe(80);
  });
  it('acepta texto con coma', () => {
    expect(medidaEntera('80,5')).toBe(81);
  });
  it('lo que no es número queda null', () => {
    expect(medidaEntera(null)).toBeNull();
    expect(medidaEntera('')).toBeNull();
    expect(medidaEntera('abc')).toBeNull();
    expect(medidaEntera(undefined)).toBeNull();
  });
});

describe('camposParaSlot', () => {
  it('el caso del 33CON: alto 80,5 ya no tumba el peso', () => {
    expect(camposParaSlot({ peso_kg: 33, alto: 80.5, largo: 59.2, ancho: 41, peso_v: 32.6 }))
      .toEqual({ peso_kg: 33, alto: 81, largo: 59, ancho: 41, peso_v: 32.6 });
  });
  it('el peso y el volumétrico conservan sus decimales', () => {
    expect(camposParaSlot({ peso_kg: 6.39, peso_v: 1.57 })).toEqual({ peso_kg: 6.39, peso_v: 1.57 });
  });
  it('no agrega medidas que no venían', () => {
    expect(camposParaSlot({ peso_kg: 10 })).toEqual({ peso_kg: 10 });
  });
  it('una medida en null se escribe null', () => {
    expect(camposParaSlot({ alto: null })).toEqual({ alto: null });
  });
});
