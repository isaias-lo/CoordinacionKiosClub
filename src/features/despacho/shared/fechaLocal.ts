import { fechaChile, fechaChileDe } from '@/lib/fechaChile';

/**
 * Fecha de HOY en 'YYYY-MM-DD' según el día del **CD (America/Santiago)**.
 *
 * Nació como "día local del equipo" para arreglar el bug de los slots de Bodega: con el día UTC,
 * pasadas las ~20:00 en Chile la fecha ya rodaba a "mañana", así que un slot creado al tocar
 * "Agregar" quedaba guardado bajo OTRA fecha que la que leen el loader, el sync y el semáforo — el
 * ítem "desaparecía" y el backfill lo revivía como borrador.
 *
 * Ahora la zona es **fija** (no la del equipo). El día del reloj del equipo funcionaba en el CD,
 * pero en el servidor ese reloj es UTC: la misma función devolvía días distintos en el servidor y
 * en el navegador, que es exactamente el error de hidratación de React (#418) y el "Hoy" corrido de
 * Picking › Actividad. Con zona fija, servidor y cliente siempre dicen el mismo día.
 *
 * Acepta un `Date` para poder testearla de forma determinista.
 */
export function fechaISOLocal(d?: Date): string {
  return d ? fechaChileDe(d) : fechaChile();
}

/**
 * La FECHA DE DESPACHO que usa Bodega al registrar: la elegida, o mañana por defecto.
 *
 * ── POR QUÉ VIVE ACÁ Y NO EN CADA MODAL ────────────────────────────────────────────────────────
 *
 * De esta fecha sale el `stamp` del id de cada fila (`${orden}${cod}${stamp}${prefijo}`), y de la
 * igualdad de ese id depende que registrar UNA tienda y después el día entero no duplique nada:
 * `api/sheets-write` solo agrega los ids que la hoja no tiene.
 *
 * Si el botón por tienda y el modal del día calcularan "mañana" cada uno por su lado, bastaría que
 * uno corriera a las 23:59 y el otro a las 00:01 para que los ids no coincidieran y la tienda
 * saliera dos veces. Por eso hay UNA sola función, y los dos la llaman.
 *
 * El "+1 día" se hace sobre el día del CD, no sobre el reloj del equipo, por la misma razón que
 * `fechaISOLocal`.
 */
export function fechaDespachoBodega(elegida?: string | null, hoy?: Date): string {
  if (elegida) return elegida;
  const [y, m, d] = fechaISOLocal(hoy).split('-').map(Number);
  // `Date.UTC` + getUTC* para que el +1 no dependa de la zona del equipo: acá ya se trabaja con
  // números de calendario, no con un instante.
  const manana = new Date(Date.UTC(y, m - 1, d + 1));
  return `${manana.getUTCFullYear()}-${String(manana.getUTCMonth() + 1).padStart(2, '0')}-${String(manana.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Las dos fechas con que Bodega REGISTRA un día: la de ARMADO —la columna FECHA— y la de DESPACHO,
 * que sella el id de cada fila. Las dos salen del DÍA QUE LA PANTALLA TRABAJA, no de hoy.
 *
 * Desde el #734 (14/10/2026) se puede volver a trabajar un día anterior (`?dia=`), y
 * `diaDeTrabajo.ts` dejó escrito que el despacho se calcula desde ese día «o el registro
 * estrenaría un sello distinto y duplicaría las filas». El botón por tienda y los contextos se
 * ajustaron; los dos modales del día siguieron con HOY. Registrar el 04/12 el 07/12 desde el
 * modal habría sellado las 94 unidades con el 08/12 y escrito FECHA 07/12: una segunda fila para
 * cada pallet ya registrado. Pasó el 28/11 en Nacional con 9 filas del 25/11.
 *
 * La pestaña que queda abierta de un día para otro —el motivo para preferir hoy, el 01/10— ya
 * no escribe en silencio: la avisa `AvisoDiaViejo` (#722), y lo que tiene en pantalla es la
 * carga de su día, así que su fecha es la que corresponde.
 */
export function fechasDelRegistro(diaDeTrabajo: string, elegida?: string | null): { armado: string; despacho: string } {
  return { armado: diaDeTrabajo, despacho: fechaDespachoBodega(elegida, mediodiaDe(diaDeTrabajo)) };
}

/**
 * El `Date` del MEDIODÍA de un día ISO. Es la base con que se le pide a `fechaDespachoBodega` que
 * calcule desde un día que no es hoy.
 *
 * Mediodía y no medianoche a propósito: `new Date('2026-10-13')` se interpreta como UTC y en Chile
 * cae el 12. Con las 12:00 locales no hay huso que lo corra de día.
 */
export function mediodiaDe(iso: string): Date {
  return new Date(`${iso}T12:00:00`);
}
