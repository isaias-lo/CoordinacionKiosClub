// Las horas de la planilla. Módulo puro: entra texto de Odoo, sale texto para la hoja.
//
// ── POR QUÉ LA CONVERSIÓN NO SE ESCRIBE ACÁ ───────────────────────────────────────────────────
//
// Odoo guarda las fechas en UTC y sin zona («2026-11-03 11:33:29»). Leerlas como si fueran locales
// deja la planilla tres horas adelantada: en el primer mockup 27MCH Hogar aparecía empezando 11:33
// cuando el picker la tomó a las 08:33.
//
// Ese bug ya está resuelto en el repositorio, y su arreglo está documentado: el comentario de
// `odooDateToISO` (`lib/fechaChile.ts`) dice que al pasarle el naive tal cual a `new Date(...)`
// «JS lo interpreta como hora LOCAL del navegador/servidor, y luego fmtHoraChile lo desplazaría
// una segunda vez, mostrando la hora equivocada». Así que la conversión sale de ahí y no de una
// copia nueva: `odooDateToISO` marca la Z y `fmtHoraChile` formatea en `America/Santiago`, que
// además resuelve solo el cambio de horario (UTC-3 en verano, UTC-4 en invierno).
//
// `todayISO()` no sirve para nada de esto (ver CLAUDE.md): usa UTC y rueda cerca de las 20:00.

import { odooDateToISO, fmtHoraChile } from '@/lib/fechaChile';

/** Lo que puede llegar de Odoo: el naive en texto, o `false` cuando el campo está vacío. */
export type FechaOdoo = string | false | null | undefined;

/** Odoo → `Date`, o `null` si no hay fecha. */
function aFecha(crudo: FechaOdoo): Date | null {
  const iso = odooDateToISO(typeof crudo === 'string' ? crudo : null);
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * La hora de Chile como `HH:MM`, o `''` si no hay dato. Nunca inventa una hora.
 *
 * Devuelve `''` y no el `'—'` de `fmtHoraChile` a propósito: esta misma cadena va al CSV, donde
 * una celda vacía es un dato ausente y un guion es texto que la planilla de cálculo no suma. El
 * guion lo pone quien muestra en pantalla (`horaChile(x) || '—'`).
 */
export function horaChile(crudo: FechaOdoo): string {
  const d = aFecha(crudo);
  if (!d) return '';
  return fmtHoraChile(d);
}

/**
 * Minutos entre la asignación y la validación, o `null` si falta una de las dos.
 *
 * Los dos extremos se truncan al minuto antes de restar, porque la hoja muestra `HH:MM` y se
 * firma: con los segundos crudos, 08:33:50 → 10:59:10 daba 145 mientras que restar a mano las dos
 * horas impresas da 146, y quien firma no puede verificar esa diferencia.
 *
 * Mide tiempo REAL, no horas de reloj, y eso importa dos veces al año. Medido: el 05/04/2026 las
 * 02:30 y las 03:30 UTC muestran las dos «23:30» en la hoja, porque Chile vuelve a UTC-4 y la hora
 * de pared se repite. Restar las horas impresas daría cero donde pasaron sesenta minutos.
 *
 * Una validación anterior al inicio también da `null`. No debería pasar —sería dato corrupto o un
 * movimiento reasignado en Odoo—, pero un número negativo en una hoja firmada es peor que una
 * celda vacía.
 */
export function duracionMinutos(asignadoEn: FechaOdoo, validadoEn: FechaOdoo): number | null {
  const a = aFecha(asignadoEn);
  const b = aFecha(validadoEn);
  if (!a || !b) return null;
  const min = Math.floor(b.getTime() / 60000) - Math.floor(a.getTime() / 60000);
  return min < 0 ? null : min;
}

/**
 * `146` → `'2 h 26'`; `20` → `'20 min'`; `null` → `'—'`.
 *
 * No usa `fmtDuration` (`picking-utils.ts:338`), que da «2h 26m», por dos razones: es el formato
 * del mockup que el coordinador aprobó, y `fmtDuration(0)` devuelve `'—'`, mientras que acá un
 * movimiento de cero minutos es un dato real y no un dato ausente.
 */
export function formatearDuracion(min: number | null): string {
  if (min === null) return '—';
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

/** El estado del contador de una celda. */
export interface Reloj {
  /** `corre` = asignado y sin validar · `listo` = validado · `sin-datos` = sin hora de asignación. */
  estado: 'corre' | 'listo' | 'sin-datos';
  /** Minutos transcurridos, o `null` si no se pueden saber. */
  minutos: number | null;
  /** Ya formateado: `'2 h 26'`, `'20 min'` o `'—'`. */
  texto: string;
}

/**
 * Cuánto lleva un movimiento, corriendo o ya detenido.
 *
 * Es el contador que el coordinador pidió: arranca cuando se asigna y se detiene al validar. No
 * hace falta guardar nada nuevo — Odoo ya trae las dos horas, así que esto es una resta contra el
 * reloj y no un cronómetro que haya que arrancar, parar y persistir. Un cronómetro de verdad se
 * desincronizaría al recargar la página o al abrirla en otro equipo; esta resta siempre da lo
 * mismo en todos lados.
 *
 * `ahora` entra por parámetro en vez de leer el reloj adentro: así la función es pura y los tests
 * pueden fijar un instante. La pantalla le pasa un `Date` que refresca cada medio minuto.
 *
 * Un movimiento validado que todavía no tiene hora de asignación da `sin-datos`, no cero: no se
 * puede afirmar que tardó nada.
 */
export function relojDe(asignadoEn: FechaOdoo, validadoEn: FechaOdoo, ahora: Date): Reloj {
  const fin = duracionMinutos(asignadoEn, validadoEn);
  if (fin !== null) return { estado: 'listo', minutos: fin, texto: formatearDuracion(fin) };

  // Sin validar: cuenta contra el reloj. No se delega en `duracionMinutos` porque esa recibe el
  // TEXTO de Odoo y acá el segundo extremo es un `Date`; la resta se hace acá con el mismo
  // truncado a minutos, para que un movimiento no cambie de duración al validarse.
  const a = aFecha(asignadoEn);
  if (!a) return { estado: 'sin-datos', minutos: null, texto: '—' };
  const corriendo = Math.floor(ahora.getTime() / 60000) - Math.floor(a.getTime() / 60000);
  // Negativo = el reloj del navegador atrasa respecto de Odoo. Un «−3 min» en pantalla se lee
  // como que la planilla está rota, así que se informa como sin datos.
  if (corriendo < 0) return { estado: 'sin-datos', minutos: null, texto: '—' };
  return { estado: 'corre', minutos: corriendo, texto: formatearDuracion(corriendo) };
}

// ── LA HORA DE ASIGNACIÓN DE LO QUE NACIÓ A NOMBRE DE OTRO ───────────────────────────────────
//
// El contador arranca en `user_assigned_date`, y Odoo SOLO lo escribe en la primera asignación, de
// nadie a alguien. Una apertura no pasa por ahí: cada movimiento nace a nombre de la cuenta
// «Abastecimiento», que es la que los crea, y después se le pasa a una pistola. Ese cambio queda en
// el historial (`mail.tracking.value`, «Abastecimiento» → «Pickers 15» a las 15:02) pero no en
// `user_assigned_date`, que queda vacío. Resultado: 64PTE, el 02/12/2026, con sus 15 movimientos
// asignados y la Planilla sin un solo contador. Es lo mismo que pasa con las auditorías, que nacen
// a nombre de Mario Patiño.
//
// La hora del pase coincide con la creación de su TANDA: se le crea la tanda al dárselo. Medido del
// 01/11 al 02/12/2026 sobre los 703 movimientos sin `user_assigned_date` que están en una tanda:
// 697 coinciden al minuto con el historial y 4 con menos de 5 minutos de diferencia. Los dos que no
// son una auditoría reasignada 41 min antes de armar su tanda y el 59EGN que Mario creó por error
// el 01/12. Leer la tanda es una consulta; el historial, dos y bastante más pesadas.
//
// Y no hay huecos: en ese mes, NINGÚN movimiento de las cuatro secciones quedó sin hora y sin tanda
// a la vez (los 4.084 que sí son movimientos sin origen y Agregados, que la Planilla no muestra).

/**
 * Desde cuándo corre el contador: `user_assigned_date` si Odoo lo tiene, o si no la creación de la
 * tanda del movimiento. `null` si no hay ninguna de las dos: todavía no se le dio a nadie.
 */
export function horaDeAsignacion(asignadoEnOdoo: FechaOdoo, creacionDeSuTanda: FechaOdoo): string | null {
  if (typeof asignadoEnOdoo === 'string' && asignadoEnOdoo.trim()) return asignadoEnOdoo;
  if (typeof creacionDeSuTanda === 'string' && creacionDeSuTanda.trim()) return creacionDeSuTanda;
  return null;
}

/** Lo que muestra el reloj de una celda: el símbolo sale de `estado`. */
export interface LineaReloj {
  estado: 'corre' | 'listo';
  /** «08:24–10:24» si ya se validó; «desde 10:33» si sigue en curso. */
  rango: string;
  /** «2 h 00», «16 min». */
  duracion: string;
}

/**
 * La línea del reloj de un movimiento: desde cuándo, hasta cuándo y cuánto. Pedida y aprobada el
 * 02/12/2026 (fila 5 del mockup de apoyos): además del tiempo que corre, la hora en que se asignó y
 * la hora en que se validó, para poder leer la hoja sin hacer cuentas.
 *
 * La duración sale de `relojDe` y no de restar las dos horas impresas: es la misma resta truncada
 * al minuto, así que coinciden, y en el cambio de horario sigue midiendo tiempo real.
 *
 * `null` cuando no hay hora de asignación: sin ella no hay lapso que mostrar, igual que antes.
 */
export function lineaDeReloj(asignadoEn: FechaOdoo, validadoEn: FechaOdoo, ahora: Date): LineaReloj | null {
  const r = relojDe(asignadoEn, validadoEn, ahora);
  if (r.estado === 'sin-datos') return null;
  const desde = horaChile(asignadoEn);
  if (r.estado === 'listo') return { estado: 'listo', rango: `${desde}–${horaChile(validadoEn)}`, duracion: r.texto };
  return { estado: 'corre', rango: `desde ${desde}`, duracion: r.texto };
}
