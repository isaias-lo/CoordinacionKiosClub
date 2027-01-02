// El día de la Planilla que se elige a mano. Módulo puro: sin red ni UI.
//
// Pedido del coordinador, 14/12/2026 (sección 9 del mockup, aprobada el 15/12): poder abrir la
// Planilla de cualquier día para responder «¿quién hizo PHU el sábado 12?» sin esperar a que ese
// día aparezca en el aviso de días sin registrar. La Planilla sigue abriendo SIEMPRE en hoy; esto
// solo la mueve cuando alguien elige otro día.
//
// Un día futuro no se puede elegir: no tiene nada que mostrar y se confundiría con hoy.

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** La fecha como `Date` a mediodía UTC, para que sumar días no tropiece con husos ni cambios de hora. */
function aFecha(fecha: string): Date | null {
  const m = RE.exec(String(fecha ?? '').trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  // Un «2026-02-30» no es una fecha: Date lo corre al 2 de marzo, y eso se descarta.
  return d.toISOString().slice(0, 10) === m[0] ? d : null;
}

/** Un día escrito o elegido, si es válido y no es futuro; si no, `null`. */
export function diaElegible(valor: string, hoy: string): string | null {
  const d = aFecha(valor);
  if (!d) return null;
  const fecha = d.toISOString().slice(0, 10);
  return fecha <= hoy ? fecha : null;
}

/** El día `dias` antes (negativo) o después, sin pasar de hoy. */
export function moverDia(fecha: string, dias: number, hoy: string): string {
  const d = aFecha(fecha);
  if (!d) return hoy;
  d.setUTCDate(d.getUTCDate() + dias);
  const nueva = d.toISOString().slice(0, 10);
  return nueva > hoy ? hoy : nueva;
}

/**
 * El día que se mira cuando HOY cambia con la pestaña abierta (31/12/2026). Quien miraba hoy sigue
 * mirando hoy —el nuevo—; quien había elegido un día pasado se queda en él.
 *
 * Antes `hoy` se fijaba al abrir la pestaña: pasada la medianoche la Planilla seguía tratando el día
 * anterior como el de hoy y `max` no dejaba elegir el verdadero.
 */
export function diaTrasCambiarHoy(fecha: string, hoyAntes: string, hoyAhora: string): string {
  // El `>` es por un reloj que se corrigió hacia atrás: un día futuro no se puede mirar.
  return fecha === hoyAntes || fecha > hoyAhora ? hoyAhora : fecha;
}

/** «sáb» de una fecha `YYYY-MM-DD`, o `''` si no es válida. */
export function diaDeLaSemana(fecha: string): string {
  const d = aFecha(fecha);
  return d ? DIAS[d.getUTCDay()] : '';
}
