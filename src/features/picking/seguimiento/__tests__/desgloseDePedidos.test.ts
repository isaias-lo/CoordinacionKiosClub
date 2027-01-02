import { describe, it, expect } from 'vitest';
import {
  notaDeSuma, pedidosDe, resumenPedidos, seccionDelPedido, tandaDelPedido, textoComoSeSupo, textoDelPeriodo, textoSuma,
} from '../desgloseDePedidos';
import type { PedidoDeEstadisticas } from '../../picking-types';

// Los tres pedidos reales de 20CTC con la cuenta Control Interno, el 04/12/2026.
const pedido = (p: Partial<PedidoDeEstadisticas>): PedidoDeEstadisticas => ({
  pedido: '99REC/DT/158070', cod: '20CTC', seccion: 'Hogar', origen: 'Abastecimiento Hogar 20CTC 04/12/2026',
  cuenta: 'Control Interno', lineas: 50, unidades: 120, asignadoEn: '2026-12-04 14:35:47',
  validadoEn: '2026-12-04 16:48:36', persona: 'Geraldine Guerra', peso: 1, via: 'anotado', ...p,
});
const P = [
  pedido({}),
  pedido({ pedido: '99REC/DT/158041', seccion: 'Aseo', lineas: 18 }),
  pedido({ pedido: '99REC/DT/158234', seccion: null, origen: 'Agregado Sandalias 20CTC 04/12/2026', lineas: 1 }),
  pedido({ pedido: '99REC/DT/157987', persona: 'Martin Villarroel', cod: '06MQH', via: 'cuenta',
           validadoEn: '2026-12-03 20:03:22', asignadoEn: null }),
];

describe('pedidosDe', () => {
  it('solo los de esa persona, sin importar mayúsculas ni tildes', () => {
    expect(pedidosDe('geraldine guerra', P).map(p => p.pedido)).toEqual([
      '99REC/DT/158041', '99REC/DT/158070', '99REC/DT/158234',
    ]);
    expect(pedidosDe('Martín Villarroel', P)).toHaveLength(1);
  });
});

describe('el desglose suma lo mismo que la fila (31/12/2026)', () => {
  const ps = [
    pedido({ pedido: 'a', persona: 'Persona A', lineas: 40 }),
    pedido({ pedido: 'b', persona: 'Persona A', origen: 'Abastecimiento Congelados 20CTC 04/12/2026', lineas: 30, peso: 0.5 }),
    pedido({ pedido: 'c', persona: 'Persona A', origen: 'Agregado Chocolates 20CTC 04/12/2026', lineas: 5 }),
  ];
  it('con un área puesta, solo los de esa área', () => {
    expect(pedidosDe('Persona A', ps, 'seco').map(p => p.pedido)).toEqual(['a']);
    expect(pedidosDe('Persona A', ps, 'congelados').map(p => p.pedido)).toEqual(['b']);
    expect(pedidosDe('Persona A', ps, 'chocolates').map(p => p.pedido)).toEqual(['c']);
    expect(pedidosDe('Persona A', ps, 'todas')).toHaveLength(3);
  });
  it('la suma, con el peso de los repartidos', () => {
    expect(textoSuma(resumenPedidos(ps))).toBe('Suma: 2,5 pedidos · 60 SKU');
    expect(textoSuma({ pedidos: 1, sku: 1340 })).toBe('Suma: 1 pedido · 1.340 SKU');
  });
});

describe('notaDeSuma: por qué el desglose no suma lo de la fila (31/12/2026)', () => {
  const fila = { ops: 12, lineCount: 1340, unidadesHoja: 900 };
  it('si calzan, o si solo los corre el redondeo, no dice nada', () => {
    expect(notaDeSuma({ pedidos: 12, sku: 1340 }, fila, true)).toBeNull();
    expect(notaDeSuma({ pedidos: 12.1, sku: 1341 }, fila, true)).toBeNull();
    expect(notaDeSuma({ pedidos: 12, sku: 1340 }, undefined, true)).toBeNull();
  });
  it('si entró trabajo después de la tabla, lo dice con los números de la fila', () => {
    expect(notaDeSuma({ pedidos: 13, sku: 1400 }, fila, true))
      .toBe('La fila dice 12 pedidos · 1.340 SKU: entró trabajo o cambió un nombre después de cargar la tabla. Pulsa «Actualizar datos».');
  });
  it('si las líneas de Odoo llegaron en uno solo, no se comparan: no es que falte trabajo', () => {
    expect(notaDeSuma({ pedidos: 12, sku: 1500 }, fila, false)).toContain('no se puede comparar');
    expect(notaDeSuma({ pedidos: 12, sku: 1340 }, { ops: 12, lineCount: 1500 }, true)).toContain('no se puede comparar');
    expect(notaDeSuma({ pedidos: 12, sku: 1500 }, { ops: 12, lineCount: 1500 }, false)).toBeNull();
  });
});

describe('seccionDelPedido', () => {
  it('la sección, o «Agregado» si el origen lo dice', () => {
    expect(seccionDelPedido(P[0])).toBe('Hogar');
    expect(seccionDelPedido(P[2])).toBe('Agregado');
    expect(seccionDelPedido({ seccion: null, origen: 'SOBRANTE ABASTECIMIENTO 06MQH' })).toBe('—');
  });
});

describe('textoComoSeSupo', () => {
  it('lo anotado dice dónde, a qué hora y quién', () => {
    expect(textoComoSeSupo({ via: 'anotado', peso: 1, anotado: { en: 'planilla', hora: '13:55', por: 'Erick Arcila' } }))
      .toBe('anotado en la Planilla · 13:55 · Erick Arcila');
    expect(textoComoSeSupo({ via: 'anotado', peso: 1, anotado: { en: 'picking', hora: null, por: null } }))
      .toBe('anotado en Picking');
  });

  it('cada otra vía con sus palabras, y el repartido con su parte', () => {
    expect(textoComoSeSupo({ via: 'registro', peso: 1 })).toBe('registro de olas');
    expect(textoComoSeSupo({ via: 'misma-cuenta', peso: 1 })).toBe('la única persona en la cuenta ese día');
    expect(textoComoSeSupo({ via: 'repartido', peso: 0.5 })).toBe('repartido ½');
    expect(textoComoSeSupo({ via: 'repartido', peso: 0.4 })).toBe('repartido 40%');
    expect(textoComoSeSupo({ via: 'dia-vecino', peso: 1 })).toBe('día vecino');
    expect(textoComoSeSupo({ via: 'cuenta', peso: 1 })).toBe('dueño de la cuenta');
  });
});

describe('tandaDelPedido', () => {
  it('el día y las horas de Chile, no las de Odoo en UTC', () => {
    expect(tandaDelPedido(P[0])).toBe('04/12 · 11:35–13:48');
  });

  it('sin hora de asignación dice cuándo se validó', () => {
    expect(tandaDelPedido(P[3])).toBe('03/12 · validado 17:03');
  });

  it('sin ninguna hora, un guion', () => {
    expect(tandaDelPedido({ asignadoEn: null, validadoEn: null })).toBe('—');
  });
});

describe('resumenPedidos', () => {
  it('suma con el peso de los repartidos y cuenta los que hay que revisar', () => {
    const r = resumenPedidos([pedido({}), pedido({ pedido: 'x', peso: 0.5, via: 'repartido', lineas: 10 }),
                              pedido({ pedido: 'y', olasDice: 'Martin Villarroel', lineas: 4 })]);
    expect(r).toEqual({ pedidos: 2.5, sku: 59, revisar: 1 });
  });
});

describe('textoDelPeriodo', () => {
  it('el rango, o un solo día', () => {
    expect(textoDelPeriodo('2026-12-01', '2026-12-04')).toBe('01/12 → 04/12');
    expect(textoDelPeriodo('2026-12-04', '2026-12-04')).toBe('04/12');
  });
});
