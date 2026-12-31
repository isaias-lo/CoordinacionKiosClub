// "Agregar sin pesar" — permite guardar un pallet/bulto en Bodega sin ingresar
// dimensiones. Un item pesado de verdad siempre tiene peso > 0 (lo garantiza
// saveRow al validar), así que peso 0/ausente ⟺ sin pesar.
//
// ── SALVO LOS AGREGADOS ────────────────────────────────────────────────────────────────────────
//
// Una adquisición y un web/retiro NO se pesan: nacen completos, y apretar el botón es todo lo que
// hay que hacer (ver `adquisicion.ts` → `naceCompleta`). Contarlos como "sin pesar" pedía un peso
// que no iba a llegar nunca: la tarjeta de la tienda quedaba con la alerta puesta para siempre y
// el aviso dejaba de significar algo, porque ya no distinguía "falta pesar esto" de "esto no se
// pesa".
//
// El módulo de agregados ya anticipaba esto —`naceCompleta` existe justamente para eso— pero
// quien mira el peso es esta función, y no lo sabía.

import { esAgregado } from './adquisicion';

// ── Y SALVO EL PALLET WEB (9 oct 2026) ─────────────────────────────────────────────────────────
//
// Un pallet armado con pedidos web que sale sin pasar por la balanza. Isaias lo pidió como opción
// del «+» junto a Adquisición y Web/retiro: cuenta como un pallet más del día (P), pero no se pesa
// ni se mide. Por lo mismo que los agregados, no puede quedar marcado como «sin pesar»: nadie va a
// volver a pesarlo, y la alerta quedaría puesta para siempre.
//
// Se marca con `palletWeb: true` en el ítem y NO con un envase nuevo: para Picking, la planilla, el
// Enrutador y los conteos sigue siendo un Pallet, que es lo que sube al camión.

/** ¿Es un pallet web? (se guarda sin peso a propósito). */
export function esPalletWeb(item: { palletWeb?: boolean | null }): boolean {
  return item.palletWeb === true;
}

/**
 * ¿Esta unidad está esperando que alguien la pese?
 *
 * Se miran los DOS campos porque cada espejo de Bodega llama distinto a la misma cosa: en RM/Costa
 * `tipo` es el envase ('Pallet', 'Adquisicion'), y en Nacional `tipo` es el CONTENIDO ('comida',
 * 'hogar') y el envase vive en `pkg` ('pallet', 'adquisicion'). Mirar uno solo dejaría el arreglo
 * puesto en un espejo y roto en el otro.
 */
export function esSinPesar(item: {
  peso?: number | null;
  tipo?: string | null;
  pkg?: string | null;
  palletWeb?: boolean | null;
}): boolean {
  if (esAgregado(item.tipo) || esAgregado(item.pkg)) return false;
  if (esPalletWeb(item)) return false;
  return !item.peso || item.peso <= 0;
}

/**
 * ¿Bodega ya guardó esta unidad? `null` = todavía no. Un 0 es una unidad guardada sin pasar por la
 * balanza, y cuenta como pesada (31 dic 2026, ver `shared/baldosaTienda.ts`).
 */
export function slotPesado(peso_kg: number | string | null | undefined): boolean {
  return peso_kg != null && peso_kg !== '' && Number(peso_kg) >= 0;
}

export const DIMS_SIN_PESAR = { peso: 0, alto: 0, largo: 0, ancho: 0, pesoVolumetrico: 0 } as const;
