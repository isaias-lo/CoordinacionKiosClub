// Tocar un nombre de los avisos de la Planilla lleva a su movimiento en la tabla (28/12/2026). Módulo puro: a qué
// celdas llevar. Lo que corre la tabla y hace latir la celda vive en `PlanillaTab`, porque necesita la página.
//
// Maqueta aprobada el 28/12/2026 (https://claude.ai/artifact/V1FJ24i8YarPy6EfnuG7vq):
//   · 2 h 30: la celda de esa tanda, que ya está en rojo; si la tanda tiene varias tiendas, la primera;
//   · sin tanda: su último movimiento validado (la «última: 18FLO» del aviso);
//   · si un filtro esconde la fila, la Planilla pasa a «Todas»;
//   · Congelados: desde el 30/12/2026 tiene su vista en la Planilla (`VistaCongelados`), así que su nombre lleva ahí,
//     a la fila de su tanda. Antes no llevaba a ninguna parte, porque `movimientosDesdeOdoo` lo descarta.
//
// Cada celda de la tabla y de las tarjetas del teléfono lleva su tienda y su tanda (`data-pl-cod`, `data-pl-tanda`),
// y cada fila su tienda (`data-pl-fila`).

import type { Especialidad } from '@/features/picking/seguimiento/especialidad';
import type { SinTanda, TandaLarga } from './alertasDePicking';

export interface Destino {
  /** La tanda de Odoo (`batch_id`): cada celda de la Planilla sabe la suya. */
  tanda: string;
  /** Las tiendas donde buscarla, en orden: la primera es a la que se lleva. */
  cods: string[];
  /** Es de Congelados: se busca en la vista Congelados, no en la matriz. */
  congelados?: true;
}

/** Congelados va a su propia vista; Seco y Chocolates, a la matriz. */
const conVista = (e: Especialidad, d: Destino): Destino => (e === 'congelados' ? { ...d, congelados: true } : d);

export function destinoDeTandaLarga(t: TandaLarga): Destino | null {
  const tanda = t.tanda.trim();
  if (!tanda) return null;
  return conVista(t.especialidad, { tanda, cods: t.tiendas.filter(Boolean) });
}

export function destinoDeSinTanda(s: SinTanda): Destino | null {
  const tanda = s.ultimaTanda.trim();
  if (!tanda) return null;
  return conVista(s.especialidad, { tanda, cods: s.ultimaTienda ? [s.ultimaTienda] : [] });
}

/** Una celda de la Planilla como la marca la página. */
export interface CeldaMarcada {
  cod: string;
  tanda: string;
}

/**
 * A qué celdas llevar, entre las que se ven: las de la tanda en las tiendas del destino, en el orden del destino y
 * después en el de la página. Si ahí no está —el movimiento cambió de fila—, las de la tanda donde estén.
 */
export function celdasDelDestino<C extends CeldaMarcada>(celdas: readonly C[], d: Destino): C[] {
  const deLaTanda = celdas.filter(c => c.tanda === d.tanda);
  const enSusTiendas = deLaTanda.filter(c => d.cods.includes(c.cod))
    .sort((a, b) => d.cods.indexOf(a.cod) - d.cods.indexOf(b.cod));
  return enSusTiendas.length ? enSusTiendas : deLaTanda;
}

/** Ninguna de sus tiendas está entre las filas que se ven: hay que soltar el filtro y mostrar «Todas». */
export function hayQueSoltarElFiltro(codsVisibles: readonly string[], d: Destino): boolean {
  return d.cods.length > 0 && !d.cods.some(c => codsVisibles.includes(c));
}
