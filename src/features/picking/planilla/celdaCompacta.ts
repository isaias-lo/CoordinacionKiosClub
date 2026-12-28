// La celda de la Planilla en pantalla, compacta. Módulo puro: entran la celda, el reloj y las tandas en alerta;
// sale qué marca lleva y qué tiempo muestra.
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// Hasta el 27/12/2026 cada nombre llevaba debajo su línea de horas («✓ 07:59–08:59 · 1 h 00», pedida el
// 02/12) y cada fila crecía al doble: con 26 tiendas no se veía la planilla entera. El coordinador decidió,
// sobre la maqueta (https://claude.ai/artifact/49kRJmbKDKsdPxQaPnkrmq):
//
//   - la línea de horas sale solo con el botón «Horas»;
//   - sin ella, lo que está en curso dice en la misma línea el tiempo que lleva, en ámbar;
//   - la tanda que pasó las 2 h 30 —la alerta de `alertasDePicking`— va en ROJO en su celda, además de la
//     franja de arriba, con un punto que late;
//   - las horas completas de un movimiento salen al tocar su nombre.
//
// El tiempo de una celda en alerta es el de su TANDA, el mismo que dice la franja: la alerta se mide desde la
// primera asignación de la tanda, y un movimiento asignado después mostraría menos que la franja.
//
// ── LO VALIDADO, EN VERDE (28/12/2026) ────────────────────────────────────────────────────────
//
// Hasta acá lo validado quedaba sin color, igual que lo que no empezó, y con «Horas» se apagaba también el
// ámbar: no se veía de un vistazo qué estaba listo. El coordinador aprobó, sobre la maqueta
// (https://claude.ai/artifact/1cejMTQnse8zmb9T53HetE), que lo validado vaya con fondo verde tenue y que los tres
// colores se vean en los dos modos. «Auditó», «— sin asignar» y el resto (↳) quedan como estaban.
//
// El verde sale de `validadoEn`, no de la línea del reloj: un movimiento validado sin hora de asignación no
// tiene línea (`lineaDeReloj` da `null`) y está igual de listo. Y no depende del reloj: lo validado ya no corre.

import { formatearDuracion, lineaDeReloj, type FechaOdoo, type LineaReloj } from './horasPlanilla';

export type MarcaCelda = 'nada' | 'curso' | 'alerta' | 'validado';

export interface EstadoCompacto {
  marca: MarcaCelda;
  /** Lo que lleva («1 h 18»). En alerta, lo que lleva su tanda. `null` si no corre. */
  tiempo: string | null;
  /** La línea completa del reloj, para el detalle y para el modo «Horas». */
  linea: LineaReloj | null;
}

/**
 * Qué marca lleva la celda: validado (verde), en curso (ámbar), alerta (rojo, su tanda pasó las 2 h 30) o nada
 * si todavía no corre. Lo validado gana aunque su tanda siga en la alerta: esa celda ya terminó.
 */
export function estadoCompacto(
  c: { asignadoEn?: FechaOdoo; validadoEn?: FechaOdoo; tanda?: string | null },
  ahora: Date | null,
  largas: ReadonlyMap<string, number>,
): EstadoCompacto {
  const linea = ahora ? lineaDeReloj(c.asignadoEn, c.validadoEn, ahora) : null;
  if (c.validadoEn) return { marca: 'validado', tiempo: null, linea };
  if (!linea || linea.estado !== 'corre') return { marca: 'nada', tiempo: null, linea };
  const tanda = (c.tanda ?? '').trim();
  const minutos = tanda ? largas.get(tanda) : undefined;
  if (minutos !== undefined) return { marca: 'alerta', tiempo: formatearDuracion(minutos), linea };
  return { marca: 'curso', tiempo: linea.duracion, linea };
}

/** Las tandas de la alerta de 2 h 30, para buscar la de una celda: tanda → minutos que lleva abierta. */
export function mapaDeTandasLargas(
  largas: readonly { tanda: string; minutos: number }[] | null | undefined,
): Map<string, number> {
  return new Map((largas ?? []).map(t => [t.tanda.trim(), t.minutos]));
}

/** «Horas» se guarda en cada equipo, apagado salvo que alguien lo haya prendido. */
export const CLAVE_VER_HORAS = 'planilla_ver_horas';
export const leerVerHoras = (guardado: string | null): boolean => guardado === '1';
