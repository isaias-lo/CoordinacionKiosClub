import { describe, it, expect } from 'vitest';
import { avisoDeCierre, fechasDeEstadoMaterial, gruposDeMateriales, ordenarPorCerrar, textoMateriales } from '../cierres';
import type { MaterialMant, PorCerrar } from '../../tipos';

const ahora = new Date('2026-12-11T15:00:00Z');

describe('avisoDeCierre', () => {
  it('es «más que»: con 3, a los 3 días no avisa y a los 4 sí', () => {
    expect(avisoDeCierre('2026-12-08T15:00:00Z', 3, ahora)).toBeNull();
    expect(avisoDeCierre('2026-12-07T15:00:00Z', 3, ahora)).toMatch(/^Lleva 4 días/);
  });

  it('con plazo 0, al día siguiente dice «1 día», no «1 días»', () => {
    expect(avisoDeCierre('2026-12-10T15:00:00Z', 0, ahora)).toMatch(/^Lleva 1 día esperando/);
  });

  it('dice dónde se cambia el plazo', () => {
    expect(avisoDeCierre('2026-12-01T15:00:00Z', 3, ahora)).toMatch(/Ajustes/);
  });

  it('sin fecha no avisa', () => {
    expect(avisoDeCierre(null, 3, ahora)).toBeNull();
  });
});

describe('ordenarPorCerrar', () => {
  const pc = (id: number, resultadoEn: string): PorCerrar => ({ trabajo: { id, resultadoEn } } as unknown as PorCerrar);

  it('el que más espera, primero', () => {
    expect(ordenarPorCerrar([pc(1, '2026-12-10T10:00:00Z'), pc(2, '2026-12-05T10:00:00Z')]).map(x => x.trabajo.id)).toEqual([2, 1]);
  });
});

describe('gruposDeMateriales', () => {
  const m = (id: number, p: Partial<MaterialMant>): MaterialMant => ({
    id, solicitudId: 's', trabajoId: 1, tipo: 'falta', material: 'x', cantidad: 1, estado: 'por_pedir', reportadoPorNombre: null,
    createdAt: `2026-12-0${id}T10:00:00Z`, ...p,
  });

  it('por pedir antes que pedido; dentro de cada uno, el más antiguo primero; lo que llegó aparte', () => {
    const g = gruposDeMateriales([
      m(5, { estado: 'pedido' }), m(4, {}), m(3, { estado: 'llego' }), m(2, { estado: 'pedido' }), m(6, {}),
    ]);
    expect(g.pendientes.map(x => x.id)).toEqual([4, 6, 2, 5]);
    expect(g.llegados.map(x => x.id)).toEqual([3]);
  });

  it('lo usado no es algo que pedir', () => {
    expect(gruposDeMateriales([m(1, { tipo: 'usado', estado: null })])).toEqual({ pendientes: [], llegados: [] });
  });
});

describe('textoMateriales', () => {
  it('nombre y cantidad', () => {
    expect(textoMateriales([{ material: 'Foco LED 50 W', cantidad: 1 }, { material: 'Tarugos', cantidad: 4 }])).toBe('Foco LED 50 W ×1, Tarugos ×4');
  });
});

describe('fechasDeEstadoMaterial', () => {
  const ahora = new Date('2026-12-12T15:00:00Z');
  const iso = ahora.toISOString();

  it('pedirlo pone la fecha de pedido; llegar pone la de recepción y conserva la de pedido', () => {
    expect(fechasDeEstadoMaterial('pedido', { pedidoEn: null, llegoEn: null }, ahora)).toEqual({ pedido_en: iso, llego_en: null });
    expect(fechasDeEstadoMaterial('llego', { pedidoEn: '2026-12-10T10:00:00Z', llegoEn: null }, ahora))
      .toEqual({ pedido_en: '2026-12-10T10:00:00Z', llego_en: iso });
  });

  it('volver a «Pedido» desde «Llegó» borra la recepción (no llegó) y conserva el primer pedido', () => {
    expect(fechasDeEstadoMaterial('pedido', { pedidoEn: '2026-12-10T10:00:00Z', llegoEn: '2026-12-11T10:00:00Z' }, ahora))
      .toEqual({ pedido_en: '2026-12-10T10:00:00Z', llego_en: null });
  });

  it('volver a «Por pedir» borra las dos', () => {
    expect(fechasDeEstadoMaterial('por_pedir', { pedidoEn: 'x', llegoEn: 'y' }, ahora)).toEqual({ pedido_en: null, llego_en: null });
  });

  it('llegar sin haberlo marcado pedido: solo la recepción', () => {
    expect(fechasDeEstadoMaterial('llego', { pedidoEn: null, llegoEn: null }, ahora)).toEqual({ pedido_en: null, llego_en: iso });
  });
});
