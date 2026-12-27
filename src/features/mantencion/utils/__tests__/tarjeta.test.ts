import { describe, it, expect } from 'vitest';
import { estadoDeTarjeta, etiquetaUrgencia, otraFoto, textoMasFotos, textoOrigen, textoSinFoto } from '../tarjeta';
import type { SolicitudMant } from '../../tipos';

let n = 0;
const sol = (p: Partial<SolicitudMant> = {}): SolicitudMant => ({
  id: `s${++n}`, codigoTienda: '05LP', nombreTienda: 'Luis Pasteur', categoria: null, descripcion: 'd',
  urgencia: null, estado: 'pendiente', origen: 'app', duplicadaDe: null, esperaMotivo: null, esperaDesde: null, esperaNota: null,
  creadaPorNombre: null, creadaEn: '2026-12-09T13:00:00Z', fotos: [], comentarios: [], piezas: [], ...p,
});

describe('estadoDeTarjeta', () => {
  it('nueva y sin urgencia: «Sin clasificar» en ámbar', () => {
    expect(estadoDeTarjeta(sol())).toEqual({ texto: 'Sin clasificar', tono: 'ambar' });
  });

  it('clasificada: la urgencia con su color', () => {
    expect(estadoDeTarjeta(sol({ urgencia: 'urgente' }))).toEqual({ texto: 'Urgente', tono: 'rojo' });
    expect(estadoDeTarjeta(sol({ urgencia: 'media' }))).toEqual({ texto: 'Media', tono: 'ambar' });
    expect(estadoDeTarjeta(sol({ urgencia: 'leve' }))).toEqual({ texto: 'Leve', tono: 'verde' });
  });

  it('en espera le gana a la urgencia y dice el motivo', () => {
    expect(estadoDeTarjeta(sol({ urgencia: 'urgente', esperaMotivo: 'compra' })))
      .toEqual({ texto: 'En espera · Compra de Adquisiciones', tono: 'gris' });
  });

  it('unida a otra no se lee como descartada, aunque en la base lo esté', () => {
    expect(estadoDeTarjeta(sol({ estado: 'descartada', duplicadaDe: 'x' })))
      .toEqual({ texto: 'Unida a otra', tono: 'gris' });
  });

  it('retirada por la tienda no se lee como descartada por Mantención', () => {
    expect(estadoDeTarjeta(sol({ estado: 'descartada', urgencia: 'media', retiradaEn: '2026-12-27T14:22:00Z' })))
      .toEqual({ texto: 'Retirado por la tienda', tono: 'gris' });
  });

  it('descartada y cerrada muestran su estado aunque tengan urgencia o espera', () => {
    expect(estadoDeTarjeta(sol({ estado: 'descartada', urgencia: 'media' })).texto).toBe('Descartada');
    expect(estadoDeTarjeta(sol({ estado: 'cerrada', esperaMotivo: 'material' })))
      .toEqual({ texto: 'Cerrada', tono: 'verde' });
  });
});

describe('etiquetaUrgencia', () => {
  it('traduce las tres', () => {
    expect(etiquetaUrgencia('leve').texto).toBe('Leve');
    expect(etiquetaUrgencia('urgente').tono).toBe('rojo');
  });
});

describe('textoOrigen / textoSinFoto', () => {
  it('dice de dónde vino', () => {
    expect(textoOrigen('app')).toBe('por la app');
    expect(textoOrigen('whatsapp')).toBe('por WhatsApp');
    expect(textoOrigen('visita')).toBe('en visita');
    expect(textoOrigen('planilla')).toBe('de la planilla');
  });

  it('sin foto explica por qué según el origen', () => {
    expect(textoSinFoto('visita')).toBe('Sin foto: se ingresó en una visita');
    expect(textoSinFoto('whatsapp')).toBe('Sin foto: llegó por WhatsApp');
    expect(textoSinFoto('app')).toBe('Sin foto');
  });
});

describe('textoMasFotos', () => {
  it('nada con una o ninguna', () => {
    expect(textoMasFotos(0)).toBeNull();
    expect(textoMasFotos(1)).toBeNull();
  });

  it('singular y plural', () => {
    expect(textoMasFotos(2)).toBe('+1 foto');
    expect(textoMasFotos(4)).toBe('+3 fotos');
  });
});

describe('otraFoto', () => {
  it('avanza y retrocede', () => {
    expect(otraFoto(0, 3, 1)).toBe(1);
    expect(otraFoto(2, 3, -1)).toBe(1);
  });

  it('da la vuelta en los extremos', () => {
    expect(otraFoto(2, 3, 1)).toBe(0);
    expect(otraFoto(0, 3, -1)).toBe(2);
  });

  it('sin fotos se queda en cero', () => {
    expect(otraFoto(0, 0, 1)).toBe(0);
  });
});
