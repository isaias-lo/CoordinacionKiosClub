import { describe, it, expect } from 'vitest';
import { fechaHoraCorta, filasNoValidadas, nochesEntre, textoNoches } from '../listaNoValidadas';
import type { TandaNoValidada } from '../noValidadasATiempo';

// Las dos tandas reales de diciembre que muestra el mockup aprobado el 26/12/2026.
const pickers2: TandaNoValidada = {
  tanda: 'BATCH/DT/76712', cuentas: ['Pickers 2'], personas: ['Pickers 2'], especialidad: 'seco', tiendas: [],
  asignada: '2026-12-14T16:42:00.000Z', validada: '2026-12-15T12:21:00.000Z', minutos: 1179, cruzaDia: true, sku: 8, unidades: 96,
};
const inventario: TandaNoValidada = {
  tanda: 'BATCH/DT/76050', cuentas: ['Inventario'], personas: ['Inventario'], especialidad: 'seco', tiendas: ['99REC'],
  asignada: '2026-12-08T11:41:00.000Z', validada: '2026-12-10T16:09:00.000Z', minutos: 3148, cruzaDia: true, sku: 41, unidades: 702,
};

describe('fechaHoraCorta', () => {
  it('escribe la hora de Chile, no la de Odoo', () => {
    expect(fechaHoraCorta('2026-12-14T16:42:00.000Z')).toBe('14/12 13:42');
  });
  it('una fecha que no se entiende queda vacía', () => {
    expect(fechaHoraCorta('no-es-fecha')).toBe('');
  });
});

describe('nochesEntre', () => {
  it('cuenta los días de Chile entre asignada y validada', () => {
    expect(nochesEntre(pickers2.asignada, pickers2.validada)).toBe(1);
    expect(nochesEntre(inventario.asignada, inventario.validada)).toBe(2);
  });
  it('del mismo día es cero, aunque en UTC ya sea el día siguiente', () => {
    // 21:30 y 23:50 de Chile del 22/12 son 00:30 y 02:50 UTC del 23/12.
    expect(nochesEntre('2026-12-23T00:30:00.000Z', '2026-12-23T02:50:00.000Z')).toBe(0);
  });
});

describe('textoNoches', () => {
  it('dice si cruzó y cuántas noches', () => {
    expect([0, 1, 2].map(textoNoches)).toEqual(['No', 'Sí · 1 noche', 'Sí · 2 noches']);
  });
});

describe('filasNoValidadas', () => {
  it('arma las filas del mockup, la más nueva primero', () => {
    expect(filasNoValidadas([inventario, pickers2], 'todas')).toEqual([
      { tanda: 'BATCH/DT/76712', persona: 'Pickers 2', cuenta: 'Pickers 2', area: 'Seco', tienda: '—',
        // 13:42 → 09:21 son 1.179 minutos: 19,65 h, que se redondea a 19,7.
        asignada: '14/12 13:42', validada: '15/12 09:21', abierta: '19,7 h', noches: 1, sku: 8 },
      { tanda: 'BATCH/DT/76050', persona: 'Inventario', cuenta: 'Inventario', area: 'Seco', tienda: '99REC',
        asignada: '08/12 08:41', validada: '10/12 13:09', abierta: '52,5 h', noches: 2, sku: 41 },
    ]);
  });

  it('con un área elegida muestra solo las de esa área, como la tabla', () => {
    expect(filasNoValidadas([inventario, pickers2], 'chocolates')).toEqual([]);
    expect(filasNoValidadas([inventario, pickers2], 'seco')).toHaveLength(2);
  });

  it('no cambia el orden de la lista que recibe', () => {
    const lista = [inventario, pickers2];
    filasNoValidadas(lista, 'todas');
    expect(lista.map(t => t.tanda)).toEqual(['BATCH/DT/76050', 'BATCH/DT/76712']);
  });
});
