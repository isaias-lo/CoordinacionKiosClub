// Qué días quedaron sin registrar en la hoja de olas. Puro y testeable.
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// Registrar es un clic al cerrar el turno, y un clic se olvida. Pasó dos veces en dos semanas:
//
//     mié 11/11/2026   el bloque se creó pero quedó con 17 de 68 filas con nombre: se apretó
//                      Registrar a media mañana y no se volvió a apretar al cerrar
//     vie 13/11/2026   no se registró nada: 135 movimientos y 31 tiendas sin una sola fila
//
// Nadie se entera hasta que alguien va a buscar ese día, y para entonces ya pasaron días. De la
// hoja de olas sale el bono, así que un día sin registrar es trabajo que no se paga.
//
// La idea es del coordinador (16/11/2026) y es mejor que un selector de fecha suelto: el sistema
// avisa qué día falta y lleva ahí, en vez de dejar una fecha libre que alguien pueda mover por
// error creyendo que mira el día de hoy.
//
// ── CÓMO SE DECIDE QUE UN DÍA ESTÁ PENDIENTE ──────────────────────────────────────────────────
//
// Cruzando dos cosas que el sistema ya sabe mirar: si Odoo tuvo movimientos ese día, y qué tiene
// la hoja. De ahí salen tres casos, y el tercero importa tanto como los otros dos:
//
//     con movimientos y SIN bloque .............. pendiente · «sin-bloque»
//     con bloque pero con pocas filas llenas .... pendiente · «incompleto»
//     SIN movimientos ........................... NO se avisa
//
// El tercero es el que mantiene vivo al aviso. Los sábados y domingos no se trabaja —el sábado
// 14/11 tuvo cero movimientos— y un aviso que aparece todos los lunes por un día que nunca tuvo
// trabajo se deja de leer en una semana, y con él los que sí importan.
//
// ── «MOVIMIENTOS» SON LOS QUE LA PLANILLA PUEDE REGISTRAR, NO TODO LO QUE TUVO TANDA ──────────
//
// El domingo 29/11/2026 —fin de semana Black— SÍ se trabajó: 11 movimientos con tanda, todos
// «Abastecimiento de emergencia Black <tienda>». Ninguno dice de qué sección es, así que la
// Planilla no tiene celda para ellos. El aviso los contó igual y mandó a registrar un día que la
// Planilla mostraba vacío —con las 34 tiendas del lunes, porque el calendario dobla el domingo—,
// donde lo único que podía hacer «Registrar» era crear 105 filas vacías en la hoja del bono.
//
// Por eso `agruparPorDia` cuenta con la MISMA regla con la que se arma la Planilla,
// `seccionDePlanilla`: si la Planilla no tiene nada que escribir ese día, no hay día pendiente.
// El trabajo sin sección no desaparece por esto: tiene tanda, y lo que mide por tanda
// (Estadísticas, la hoja «Tiempo Picking» del bono) lo sigue contando.
//
// ── EL DÍA DE UN MOVIMIENTO ES EL PROGRAMADO, NO EL DE VALIDACIÓN ──────────────────────────────
//
// La Planilla de un día muestra lo que Odoo tiene PROGRAMADO para ese día, de las tiendas que ese
// día despachan. El aviso agrupaba por día de VALIDACIÓN, y en una apertura los dos se separan: se
// programa un día hábil y se termina de validar días después. Sobre octubre y noviembre de 2026,
// 33 de 4.833 movimientos registrables tienen los dos días distintos, y 32 son de dos aperturas:
//
//     61RIO   programada vie 02/10   validada dom 04/10 (8)
//     62PLD   programada vie 30/10   validada sáb 31/10 (7), lun 02/11 (9), mar 03/11 (3) y mié 04/11 (5)
//     48BRU   programado mar 13/10   validado mié 14/10 (1)
//
// Por día de validación, el domingo 04/10 y el sábado 31/10 eran «días con trabajo», y el aviso
// mandaba a registrarlos. La Planilla de esos días no muestra esas aperturas —la tienda no
// despacha ese día— y «Registrar» solo podía crear un bloque vacío de fin de semana, como el del
// domingo 29/11. Por día programado no queda ningún fin de semana y ningún día hábil se pierde.
//
// El día programado no tiene problema de borde: el 98% está a las 09:00 de Chile, 74 a las 00:00 y
// ninguno cerca de las 21:00, que es donde un día UTC se confundiría con el de Chile.
//
// ── EL UMBRAL DEL 80%, MEDIDO ─────────────────────────────────────────────────────────────────
//
// Un bloque nunca se llena al 100%: las filas de congelados y la de Falabella Full van vacías a
// propósito, y una tienda sin carga deja sus tres filas en blanco. Medido en la hoja sobre los
// días que SÍ se registraron bien:
//
//     mar 10/11   88 de  88   100%
//     vie 06/11   87 de  88    99%
//     lun 09/11   93 de  95    98%
//     mié 04/11   66 de  68    97%
//     jue 12/11   88 de  91    97%
//     ───────────────────────────────
//     mié 11/11   17 de  68    25%   ← el que hay que detectar
//
// Entre el peor día sano (97%) y el día roto (25%) hay una distancia enorme. El umbral en 80%
// cae en el medio con margen para los dos lados: deja pasar un día con varias tiendas sin carga
// —cinco tiendas sin carga sobre 95 filas dan 84%— y atrapa cualquier registro a medias.

import { fechaChileDe, odooDateToISO } from '@/lib/fechaChile';
import { seccionDePlanilla } from './seccionDePlanilla';

/** Un día tal como aparece en la hoja, ya agrupado. */
export interface DiaEnHoja {
  /** ISO `YYYY-MM-DD`. */
  fecha: string;
  filas: number;
  conNombre: number;
  desde: number;
  hasta: number;
}

/** Lo que Odoo tuvo ese día. */
export interface DiaConTrabajo {
  fecha: string;
  movimientos: number;
  tiendas: number;
}

export type MotivoPendiente = 'sin-bloque' | 'incompleto';

export interface DiaPendiente {
  fecha: string;
  motivo: MotivoPendiente;
  movimientos: number;
  tiendas: number;
  /** Solo en `incompleto`: cuántas filas tiene el bloque y cuántas llevan nombre. */
  filas?: number;
  conNombre?: number;
  desde?: number;
  hasta?: number;
}

/** Por debajo de esto, el bloque está a medio llenar. Ver la cabecera para la medición. */
export const UMBRAL_LLENO = 0.8;

/** Cuántos días hacia atrás mira el aviso. El porqué está en `buscarPendientes` (PlanillaTab). */
export const DIAS_AVISO = 12;

/**
 * La ventana del aviso, en días de Chile: desde hace `dias` días hasta hoy.
 *
 * Sale de `hoy`, que ya es el día local. Se calculaba con `toISOString()`, que da el día UTC: después
 * de las 21:00 de Chile la ventana arrancaba un día más tarde.
 */
export function ventanaAviso(hoy: string, dias: number = DIAS_AVISO): { desde: string; hasta: string } {
  const [y, m, d] = hoy.split('-').map(Number);
  return { desde: new Date(Date.UTC(y, m - 1, d - dias)).toISOString().slice(0, 10), hasta: hoy };
}

/**
 * Los días que quedaron pendientes, del más reciente al más viejo.
 *
 * `hoy` se EXCLUYE siempre: que el día de hoy no esté registrado es lo normal hasta que se cierra
 * el turno, y avisarlo sería gritar todos los días.
 */
export function diasPendientes(
  conTrabajo: readonly DiaConTrabajo[],
  enHoja: readonly DiaEnHoja[],
  hoy: string,
  umbral: number = UMBRAL_LLENO,
): DiaPendiente[] {
  const porFecha = new Map(enHoja.map(d => [d.fecha, d]));
  const out: DiaPendiente[] = [];

  for (const t of conTrabajo) {
    if (!t.fecha || t.fecha >= hoy) continue;        // hoy y cualquier cosa futura quedan fuera
    if (t.movimientos <= 0) continue;                // un día sin trabajo no es un día pendiente

    const h = porFecha.get(t.fecha);
    if (!h) {
      out.push({ fecha: t.fecha, motivo: 'sin-bloque', movimientos: t.movimientos, tiendas: t.tiendas });
      continue;
    }
    // Un bloque de cero filas no existe en la práctica, pero dividir por cero sí rompe.
    const lleno = h.filas > 0 ? h.conNombre / h.filas : 0;
    if (lleno < umbral) {
      out.push({
        fecha: t.fecha, motivo: 'incompleto',
        movimientos: t.movimientos, tiendas: t.tiendas,
        filas: h.filas, conNombre: h.conNombre, desde: h.desde, hasta: h.hasta,
      });
    }
  }

  return out.sort((a, b) => b.fecha.localeCompare(a.fecha));
}

/** «135 movimientos · 31 tiendas» / «17 de 68 filas con nombre». */
export function detallePendiente(d: DiaPendiente): string {
  if (d.motivo === 'incompleto')
    return `${d.conNombre} de ${d.filas} filas con nombre`;
  const t = d.tiendas === 1 ? '1 tienda' : `${d.tiendas} tiendas`;
  return `${d.movimientos} movimiento${d.movimientos === 1 ? '' : 's'} · ${t}`;
}

/** Un movimiento de Odoo, con lo mínimo para agruparlo por día. */
export interface MovimientoCrudo {
  /** El día local YA resuelto: `YYYY-MM-DD`. Ver la advertencia de abajo. */
  dia: string;
  /** El `origin` de Odoo, de donde salen la sección y el código de tienda. Sin sección, el
   *  movimiento no cuenta: ver la cabecera. */
  origin?: string | null;
}

/**
 * Agrupa movimientos por día y cuenta tiendas distintas.
 *
 * Cuenta SOLO lo que tiene celda en la Planilla —Comida, Aseo, Hogar o Chocolates, según
 * `seccionDePlanilla`—. Emergencias, Extra, Agregados, Solicitudes, congelados y auditorías no
 * suman: un día que tuvo solo eso no tiene nada que registrar en la hoja de olas. Ver la cabecera.
 *
 * ── LA ADVERTENCIA QUE JUSTIFICA QUE ESTO SEA UNA FUNCIÓN ────────────────────────────────────
 *
 * `dia` tiene que ser `YYYY-MM-DD` y nada más. La primera versión de esto vivía suelta dentro de
 * la ruta y armaba la clave con `odooDateToISO`, que **no devuelve un día**: devuelve la marca de
 * tiempo entera, `2026-11-04T13:19:46Z`. Con eso cada movimiento fue su propio «día» y el aviso
 * salió con una fila por movimiento — decenas de filas diciendo «1 movimiento · 0 tiendas».
 *
 * La que da el día local en Chile es `fechaChileDe`. Y la diferencia no es cosmética: un
 * movimiento validado a las 22:00 de Chile es del día de Chile, no del siguiente en UTC.
 *
 * Por eso esta función descarta cualquier clave que no tenga la forma de un día: si vuelve a
 * entrar una marca de tiempo, el resultado queda vacío y se nota, en vez de producir una lista
 * larga y creíble.
 */
export function agruparPorDia(movs: readonly MovimientoCrudo[]): DiaConTrabajo[] {
  const SOLO_DIA = /^\d{4}-\d{2}-\d{2}$/;
  const COD_TIENDA = /\b(\d{2}[A-ZÑ]{2,4}\d?)\b/;
  const porDia = new Map<string, { movimientos: number; tiendas: Set<string> }>();

  for (const m of movs) {
    const dia = String(m.dia ?? '').trim();
    if (!SOLO_DIA.test(dia)) continue;
    if (!seccionDePlanilla(m.origin)) continue;   // sin celda en la Planilla: ver la cabecera
    let a = porDia.get(dia);
    if (!a) { a = { movimientos: 0, tiendas: new Set() }; porDia.set(dia, a); }
    a.movimientos++;
    const cod = COD_TIENDA.exec(String(m.origin ?? '').toUpperCase())?.[1];
    if (cod) a.tiendas.add(cod);
  }

  return [...porDia]
    .map(([fecha, a]) => ({ fecha, movimientos: a.movimientos, tiendas: a.tiendas.size }))
    .sort((x, y) => y.fecha.localeCompare(x.fecha));
}

/** Una fila de Odoo como la pide `dias_con_trabajo`. `date_done` puede venir, y NO se usa. */
export interface FilaOdooAviso {
  origin: string | false | null;
  scheduled_date: string | false | null;
  date_done?: string | false | null;
}

/**
 * De las filas de Odoo a lo que agrupa `agruparPorDia`. El día de cada movimiento es su día
 * PROGRAMADO en Chile, el mismo con el que la Planilla lo muestra: ver la cabecera.
 *
 * `fechaChileDe` y NO `odooDateToISO` solo: la segunda devuelve la marca de tiempo entera
 * («2026-11-04T13:19:46Z»), no un día. Ver la advertencia de `agruparPorDia`.
 */
export function movimientosDelAviso(filas: readonly FilaOdooAviso[]): MovimientoCrudo[] {
  return filas.map(f => ({
    dia: typeof f.scheduled_date === 'string' ? fechaChileDe(odooDateToISO(f.scheduled_date) ?? '') : '',
    origin: typeof f.origin === 'string' ? f.origin : null,
  }));
}
