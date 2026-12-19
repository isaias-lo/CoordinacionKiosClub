import { describe, it, expect } from 'vitest';
import { dominioDespachosDelDia, TIPO_DESPACHO_A_TIENDAS } from '../dominioOdoo';

// ── EL CASO 38SP2 DEL 07/10/2026 ──────────────────────────────────────────────────────────────
//
// CRUCE PESOS le abrió fila a 38SP2 —Paseo San Pedro de la Paz— justo después de dar REGISTRAR en
// RM/Costa, con una tienda que ni estaba en el calendario del día y que no es de RM.
//
// No fue el registro: REGISTRAR dispara el recálculo, y el recálculo le pide los movimientos a
// Odoo. El filtro era `origin like 'Abastecimiento'`, y `origin` es TEXTO LIBRE que los traslados
// entre tiendas escriben igual:
//
//     38SP2/INT/01490  «Abastecimiento Comida Para SP2 desde PUC»   74,2 kg   75PUC → 38SP2
//     31TLC/INT/01536  «Guía de Abastecimiento Hogar 23/09/2026»   152,6 kg
//
// Medido contra Odoo del 01/08 al 07/10 (52 días): de 9.306 movimientos que traía ese filtro, 680
// (7,3 %) no eran despachos del CD. Con el tipo de operación: 8.618 y cero impostores.

describe('el cruce solo mira lo que el CD despachó a una tienda', () => {
  const dominio = dominioDespachosDelDia('2026-10-07');

  it('EL ARREGLO: filtra por el TIPO DE OPERACIÓN de Odoo', () => {
    // Sin esta condición vuelven los traslados entre tiendas, las mermas y los ajustes.
    expect(dominio).toContainEqual(['picking_type_id.name', '=', 'Despacho Tiendas']);
  });

  it('conserva las cuatro condiciones que ya estaban', () => {
    // El tipo se SUMA, no reemplaza. Quitar cualquiera de estas cambiaría los números del cruce.
    expect(dominio).toContainEqual(['origin', 'like', 'Abastecimiento']);
    expect(dominio).toContainEqual(['date_done', '>=', '2026-10-07 00:00:00']);
    expect(dominio).toContainEqual(['date_done', '<=', '2026-10-07 23:59:59']);
    expect(dominio).toContainEqual(['state', '=', 'done']);
  });

  it('el día entero, de 00:00:00 a 23:59:59', () => {
    const d = dominioDespachosDelDia('2026-09-28');
    expect(d).toContainEqual(['date_done', '>=', '2026-09-28 00:00:00']);
    expect(d).toContainEqual(['date_done', '<=', '2026-09-28 23:59:59']);
  });

  it('también trae las «Urgencia» (19/12/2026): el «o» abarca solo los dos orígenes', () => {
    // En Odoo el '|' toma las DOS condiciones que le siguen. Si se corriera de lugar, el «o»
    // abarcaría el tipo o la fecha y volverían los traslados entre tiendas.
    const i = dominio.indexOf('|');
    expect(dominio.slice(i, i + 3)).toEqual(['|', ['origin', 'like', 'Abastecimiento'], ['origin', 'like', 'Urgencia']]);
  });

  it('seis condiciones y el «o» de las urgencias, ni una más', () => {
    expect(dominio).toHaveLength(7);
  });

  it('el nombre del tipo va en una constante, no suelto en el dominio', () => {
    expect(TIPO_DESPACHO_A_TIENDAS).toBe('Despacho Tiendas');
  });
});
