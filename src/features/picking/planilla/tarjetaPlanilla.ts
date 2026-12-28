// La Planilla en el teléfono: una tarjeta por tienda. Módulo puro: entran las celdas, el reloj y las alertas; sale
// lo que dice la franja plegada y la pastilla de cada tarjeta. Lo dibuja `TarjetasPlanilla` en `PlanillaTab.tsx`.
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// La tabla de la Planilla mide 1040 px: en el teléfono había que correrla de lado para ver una tienda entera, y
// la barra de botones se partía en cinco o seis líneas fijas arriba. El coordinador la usa para revisar el avance
// caminando por la bodega, y para corregir nombres. Decidió sobre la maqueta (27/12/2026, «B · La Planilla en el
// teléfono», https://claude.ai/artifact/49kRJmbKDKsdPxQaPnkrmq):
//
//   - una tarjeta por tienda con sus cuatro secciones, SOLO en el teléfono (menos de 640 px): la ventana angosta
//     del computador sigue con la tabla y su barra de lado, y la tablet la aprueba cuando la pruebe en una real;
//   - las alertas juntas en una franja roja que se abre al tocarla;
//   - en la tarjeta, lo que está en curso en ámbar y la tanda de más de 2 h 30 en rojo, y la tarjeta de esa
//     tienda también en rojo;
//   - al tocar un movimiento sube su detalle con las horas y «Cambiar nombre».

import { estadoCompacto } from './celdaCompacta';
import { formatearDuracion, type FechaOdoo } from './horasPlanilla';

/** «2 tandas +2 h 30 · 1 sin tanda»: lo que dice la franja roja plegada. `null` si no hay ninguna alerta. */
export function resumenDeAlertas(
  a: { tandasLargas: readonly unknown[]; sinTanda: readonly unknown[] } | null | undefined,
): string | null {
  if (!a) return null;
  const n = a.tandasLargas.length;
  const k = a.sinTanda.length;
  const partes = [n ? `${n} ${n === 1 ? 'tanda' : 'tandas'} +2 h 30` : '', k ? `${k} sin tanda` : ''].filter(Boolean);
  return partes.length ? partes.join(' · ') : null;
}

export type MarcaDeTarjeta = { marca: 'alerta'; tiempo: string } | { marca: 'curso' } | null;

/**
 * La pastilla de la tarjeta: en rojo el tiempo de la tanda más larga, si alguna de sus celdas está en la alerta
 * de 2 h 30 (es el tiempo de la TANDA, el mismo de la franja: ver `celdaCompacta.ts`); «en curso» si algo corre;
 * nada si todo está validado o el reloj todavía no arrancó.
 */
export function marcaDeTarjeta(
  celdas: readonly { asignadoEn?: FechaOdoo; validadoEn?: FechaOdoo; tanda?: string | null }[],
  ahora: Date | null,
  largas: ReadonlyMap<string, number>,
): MarcaDeTarjeta {
  let mayor = -1;
  let corre = false;
  for (const c of celdas) {
    const e = estadoCompacto(c, ahora, largas);
    if (e.marca === 'alerta') mayor = Math.max(mayor, largas.get((c.tanda ?? '').trim()) ?? -1);
    else if (e.marca === 'curso') corre = true;
  }
  if (mayor >= 0) return { marca: 'alerta', tiempo: formatearDuracion(mayor) };
  return corre ? { marca: 'curso' } : null;
}
