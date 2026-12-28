// Las tarjetas de Estadísticas en el teléfono: qué dice cada una. Sin React, para poder probarlo.
//
// ── POR QUÉ TARJETAS (28/12/2026) ───────────────────────────────────────────────────────────────────────────────
//
// Aprobadas sobre la maqueta «Bodega y Estadísticas» (https://claude.ai/artifact/SFxhUGNP1taLkmSifUVzSg). En el
// teléfono salía la tabla vieja: las columnas de antes, en orden alfabético, sin puesto, sin flecha y sin las cifras
// de la hoja, y había que correrla de lado. Ahora el teléfono usa la misma vista que el escritorio y solo cambia la
// tabla por una tarjeta por persona: el puesto, el SKU por hora grande con su barra, la flecha contra el período
// anterior y abajo U/h, operaciones y horas, con lo de la hoja en ámbar. Las notas son las de la tabla
// (`notasDeCelda`) y la barra se mide igual (`anchoBarra`), así una y otra no pueden decir cosas distintas.

import type { PickerStatRow } from '../picking-types';
import { miles, skuPorHora, textoHoras, textoSegundos } from './estadisticas';
import { notasDeCelda, type NotaDeCelda } from './notasDeCelda';

/**
 * El largo de la barra de SKU por hora, en %, contra el mayor de los que tienen puesto: los sin puesto no entran al
 * orden ni llevan barra. Nunca menos de 2 %, para que se vea que la barra está. La usan la tabla y las tarjetas.
 */
export function anchoBarra(sku: number, max: number): number {
  if (!(max > 0)) return 0;
  return Math.min(100, Math.max(2, Math.round((sku / max) * 100)));
}

export interface DatosDeTarjeta {
  /** SKU por hora, la métrica del ranking, como en la tabla: «72», o «—» sin dato. */
  skuPorHora: string;
  /** El mismo ritmo al revés, como cronómetro: «0:50» por SKU. */
  porSku: string;
  /** El largo de la barra en %. `null` = sin puesto: sin barra, como en la tabla. */
  barra: number | null;
  uh: string;
  notasUh: NotaDeCelda[];
  ops: string;
  horas: string;
  notasHoras: NotaDeCelda[];
}

/** `conPuesto` = la persona entra al orden. `maxSku` = el SKU por hora más alto entre los que tienen puesto. */
export function datosDeTarjeta(r: PickerStatRow, conPuesto: boolean, maxSku: number): DatosDeTarjeta {
  const sku = skuPorHora(r);
  return {
    skuPorHora: sku > 0 ? miles(sku) : '—',
    porSku: textoSegundos(r.avgSecondsPerLine),
    barra: conPuesto && maxSku > 0 ? anchoBarra(sku, maxSku) : null,
    uh: miles(r.cph),
    notasUh: notasDeCelda('cph', r),
    ops: miles(r.ops),
    horas: textoHoras(r.totalMinutes),
    notasHoras: notasDeCelda('totalMinutes', r),
  };
}
