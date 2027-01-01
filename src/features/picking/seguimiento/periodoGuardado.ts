// Qué período se está mirando en Estadísticas: el que se PIDIÓ («Este mes») y las fechas que trajo. Módulo puro.
//
// ── POR QUÉ (31/12/2026) ──────────────────────────────────────────────────────────────────────
//
// La pantalla guardaba solo las fechas. «Este mes» cargado el 30/12 quedaba guardado como 01/12 → 30/12, y al abrirla el
// 31 «Actualizar datos» volvía a pedir hasta el 30: decía «Actualizado hoy» y el trabajo del 31 no estaba. Como las
// fechas no se veían en ninguna parte, nadie podía notarlo.
//
// Ahora se guarda también QUÉ se pidió, y «Actualizar datos» vuelve a calcular sus fechas con el día de hoy. Al abrir con
// un período que ya se movió no se pide nada solo —son hasta 13 segundos de Odoo—: se ve lo guardado, con sus fechas, un
// aviso de que es de otro día y ningún botón de período encendido.

import { fechaChileDe } from '@/lib/fechaChile';
import { periodoDe, rangoDe, rangoEnPalabras, type Periodo } from './estadisticas';

/** `elegido` = fechas puestas a mano: no se mueven con los días. */
export type ClasePeriodo = Exclude<Periodo, 'elegir'> | 'elegido';

export interface PeriodoPedido { clase: ClasePeriodo; desde: string; hasta: string }

export const NOMBRE_PERIODO: Record<ClasePeriodo, string> = {
  hoy: 'Hoy', semana: 'Esta semana', mes: 'Este mes', elegido: 'las fechas elegidas',
};

/**
 * El período de lo guardado en el navegador. Lo de antes del 31/12/2026 no dice qué se pidió: se deduce comparando sus
 * fechas con las que tenía cada período el día en que se cargó. `null` si no hay fechas: no se sabe de cuándo es.
 */
export function periodoGuardado(
  c: { periodo?: ClasePeriodo; desde?: string; hasta?: string; cachedAt: string } | null,
): PeriodoPedido | null {
  if (!c?.desde || !c.hasta) return null;
  const { desde, hasta } = c;
  if (c.periodo) return { clase: c.periodo, desde, hasta };
  const cargado = new Date(c.cachedAt);
  const p = Number.isNaN(cargado.getTime()) ? 'elegir' : periodoDe(desde, hasta, cargado);
  return { clase: p === 'elegir' ? 'elegido' : p, desde, hasta };
}

/** El mismo período con las fechas que le tocan hoy. Las elegidas a mano quedan igual. */
export function periodoVigente(p: PeriodoPedido, ahora: Date): PeriodoPedido {
  return p.clase === 'elegido' ? p : { clase: p.clase, ...rangoDe(p.clase, ahora) };
}

/** Si las fechas siguen siendo las de ese período hoy. */
export function sigueVigente(p: PeriodoPedido, ahora: Date): boolean {
  const v = periodoVigente(p, ahora);
  return v.desde === p.desde && v.hasta === p.hasta;
}

/** El botón que va encendido. `null` = ninguno: lo que se ve fue «Este mes», pero ya no lo es. */
export function botonEncendido(p: PeriodoPedido, ahora: Date): Periodo | null {
  if (p.clase === 'elegido') return 'elegir';
  return sigueVigente(p, ahora) ? p.clase : null;
}

/** El aviso de que lo que se ve es de un período que ya se movió. `null` si no. */
export function avisoDePeriodoViejo(
  p: PeriodoPedido, cargadoEn: string | null | undefined, ahora: Date,
): { titulo: string; detalle: string } | null {
  if (!cargadoEn || sigueVigente(p, ahora)) return null;
  const v = periodoVigente(p, ahora);
  const dia = fechaChileDe(cargadoEn);
  return {
    titulo: `Lo que se ve no es «${NOMBRE_PERIODO[p.clase]}» de hoy.`,
    detalle: `Se cargó el ${dia.slice(8, 10)}/${dia.slice(5, 7)} y es ${enMedio(rangoEnPalabras(p.desde, p.hasta, ahora))}. `
      + `«Actualizar datos» trae lo ${enMedio(rangoEnPalabras(v.desde, v.hasta, ahora))}.`,
  };
}

/** «Del 1 al 31…» en mitad de una frase; un día solo, «del 31 de diciembre». */
function enMedio(rango: string): string {
  return /^Del /.test(rango) ? rango.replace(/^D/, 'd') : `del ${rango}`;
}

/**
 * Un turno por pedido (31/12/2026). Cambiando de período rápido, la respuesta del primero podía llegar después de la del
 * segundo y quedar debajo de las fechas del segundo. Cada pedido toma su turno y, al llegar, pregunta si sigue siendo el
 * último: si no, no escribe nada.
 */
export function crearTurnos(): { tomar: () => () => boolean } {
  let ultimo = 0;
  return { tomar: () => { const mio = ++ultimo; return () => mio === ultimo; } };
}
