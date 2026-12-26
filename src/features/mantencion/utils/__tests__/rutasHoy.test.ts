import { describe, it, expect } from 'vitest';
import { detalleDeParada, horaChile, nombresTecnicos } from '../rutasHoy';
import type { ParadaMant, TrabajoMant } from '../../tipos';

const trabajo = (p: Partial<TrabajoMant> = {}): TrabajoMant => ({
  id: 1, solicitudId: 's', resultado: null, motivo: null, texto: null, resultadoEn: null, resultadoPorNombre: null,
  cierre: null, cierreNota: null, cierreEn: null, ...p,
});
const parada = (p: Partial<ParadaMant> = {}): ParadaMant => ({
  id: 1, orden: 1, codigoTienda: '48BRU', nombreTienda: 'Las Brujas', direccion: null, lat: -33.44, lon: -70.54,
  telefono: null, llegadaEn: null, trabajos: [trabajo()], ...p,
});

describe('horaChile', () => {
  it('pasa a la hora de Chile (verano: UTC−3)', () => {
    expect(horaChile('2026-12-11T14:05:00Z')).toBe('11:05');
  });

  it('vacío o ilegible: nada', () => {
    expect(horaChile(null)).toBe('');
    expect(horaChile('basura')).toBe('');
  });
});

describe('detalleDeParada', () => {
  it('sin llegar: por visitar', () => {
    expect(detalleDeParada(parada())).toEqual({ estado: 'pendiente', texto: 'Por visitar' });
  });

  it('llegó y falta algo: en la tienda desde la hora de «Llegué»', () => {
    expect(detalleDeParada(parada({ llegadaEn: '2026-12-11T14:05:00Z' })).texto).toBe('En la tienda desde las 11:05');
  });

  it('todo listo: la hora del último trabajo marcado', () => {
    expect(detalleDeParada(parada({ trabajos: [
      trabajo({ resultado: 'listo', resultadoEn: '2026-12-11T12:40:00Z' }),
      trabajo({ id: 2, resultado: 'listo', resultadoEn: '2026-12-11T13:10:00Z' }),
    ] })).texto).toBe('Listo a las 10:10');
  });

  it('alguno no se pudo: lo dice con el motivo', () => {
    expect(detalleDeParada(parada({ trabajos: [
      trabajo({ resultado: 'listo', resultadoEn: '2026-12-11T13:00:00Z' }),
      trabajo({ id: 2, resultado: 'no_se_pudo', motivo: 'material', resultadoEn: '2026-12-11T13:20:00Z' }),
    ] }))).toEqual({ estado: 'no_se_pudo', texto: 'No se pudo a las 10:20 · Falta material' });
  });
});

describe('nombresTecnicos', () => {
  it('uno, dos o tres', () => {
    expect(nombresTecnicos(['Pedro'])).toBe('Pedro');
    expect(nombresTecnicos(['Pedro', 'Juan'])).toBe('Pedro y Juan');
    expect(nombresTecnicos(['Pedro', 'Juan', 'Ana'])).toBe('Pedro, Juan y Ana');
    expect(nombresTecnicos([])).toBe('Sin técnico');
  });
});
