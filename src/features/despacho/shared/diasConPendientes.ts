// Qué días anteriores tienen algo sin pesar, para poder entrar a terminarlos. PURO.
//
// ── POR QUÉ (pedido de Isaias, 01/12/2026) ──────────────────────────────────────────────────────
//
// El 30/11 fue un día pesado y quedaron pallets sin pesar. A la mañana siguiente los pesaron, pero
// no encontraron cómo entrar al 30: Sebastián pesó tres P1 (21NUC, 02SCL, 11ILC) como pallets
// NUEVOS de hoy, y hubo que borrarlos.
//
// Bodega SÍ sabe trabajar un día pasado desde el 14/10 (`diaDeTrabajo.ts`: `?dia=`, ventana de 7
// días, banda fija). Lo que faltaba era la puerta: la única estaba en la campana, dentro del aviso
// de «despachos sin registrar», y ese aviso se va en cuanto el día se registra.
//
// ── POR QUÉ SOLO DÍAS CON PENDIENTES Y NO UN CALENDARIO ─────────────────────────────────────────
//
// `diaDeTrabajo.ts` lo explica: «Un día equivocado escribe carga en otro día SIN que nadie lo
// note» (la pestaña del viernes del 12/10, 19 pallets fantasma). Así que no se ofrece cualquier
// día: solo hoy y los días de la ventana donde de verdad queda algo sin pesar. Quien entra a un
// día lo hace porque la lista le muestra que ahí hay trabajo.
//
// «Sin pesar» = slot de Picking ACTIVO, sin `peso_kg`, de tipo P, B o CH, y de seco. Las cajas de
// congelados (CC/CN) se pesan en su pestaña y no cuentan (`soloSeco`).

import { MAX_DIAS_ATRAS, diaDeTrabajoAdmitido, diaEnPalabras } from './diaDeTrabajo';
import { esDeCongelados } from './unidadDeCongelados';

/** Los tipos que Bodega pesa en la pantalla de seco. */
export const TIPOS_QUE_SE_PESAN = ['P', 'B', 'CH'] as const;
type TipoQueSePesa = typeof TIPOS_QUE_SE_PESAN[number];

/** Lo mínimo de un slot de `picking_pallets` para saber si quedó sin pesar. */
export interface SlotParaPendientes {
  date: string;
  store_cod: string | null;
  tipo: string | null;
  peso_kg?: number | null;
  is_active?: boolean | null;
  section?: string | null;
  contenido?: string | null;
}

export interface ConteoPendiente {
  P: number;
  B: number;
  CH: number;
  total: number;
  /** Tiendas distintas con algo sin pesar. */
  tiendas: number;
}

export interface DiaConPendientes {
  dia: string;
  conteo: ConteoPendiente;
}

function vacio(): ConteoPendiente {
  return { P: 0, B: 0, CH: 0, total: 0, tiendas: 0 };
}

/**
 * Cuenta lo sin pesar por día, solo de las tiendas de ESTA bodega. Los días vienen del más
 * reciente al más viejo, y solo los que tienen algo.
 */
export function pendientesPorDia(
  slots: readonly SlotParaPendientes[],
  esDeEstaBodega: (cod: string) => boolean,
): DiaConPendientes[] {
  const porDia = new Map<string, { conteo: ConteoPendiente; tiendas: Set<string> }>();
  for (const s of slots) {
    if (s.is_active === false) continue;
    if (s.peso_kg != null) continue;
    const tipo = String(s.tipo ?? '').trim().toUpperCase();
    if (!(TIPOS_QUE_SE_PESAN as readonly string[]).includes(tipo)) continue;
    if (esDeCongelados(s)) continue;
    const cod = String(s.store_cod ?? '').trim();
    if (!cod || !esDeEstaBodega(cod)) continue;
    const dia = String(s.date ?? '').slice(0, 10);
    if (!dia) continue;
    let d = porDia.get(dia);
    if (!d) { d = { conteo: vacio(), tiendas: new Set() }; porDia.set(dia, d); }
    d.conteo[tipo as TipoQueSePesa]++;
    d.conteo.total++;
    d.tiendas.add(cod);
  }
  return [...porDia.entries()]
    .map(([dia, d]) => ({ dia, conteo: { ...d.conteo, tiendas: d.tiendas.size } }))
    .sort((a, b) => (a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0));
}

/** Una opción de la lista de días. */
export interface OpcionDia {
  dia: string;
  esHoy: boolean;
  /** Es el día que la pantalla está trabajando ahora. */
  actual: boolean;
  /** `null` para hoy: hoy se ofrece siempre, tenga o no pendientes. */
  conteo: ConteoPendiente | null;
}

/**
 * Lo que ofrece el botón de «Armado»: hoy primero, y después los días PASADOS de la ventana que
 * tienen algo sin pesar. El día que la pantalla ya está trabajando se incluye siempre (aunque se
 * haya terminado de pesar), para que la lista diga dónde se está parado.
 *
 * Nada del futuro y nada fuera de la ventana: la misma regla que `diaDeTrabajoAdmitido`, o la
 * lista ofrecería un día que la pantalla después descartaría en silencio.
 */
export function opcionesDeDia(
  hoy: string,
  actual: string,
  pendientes: readonly DiaConPendientes[],
  maxAtras = MAX_DIAS_ATRAS,
): OpcionDia[] {
  const out: OpcionDia[] = [{ dia: hoy, esHoy: true, actual: actual === hoy, conteo: null }];
  const vistos = new Set([hoy]);
  for (const p of pendientes) {
    if (vistos.has(p.dia) || p.conteo.total <= 0) continue;
    if (p.dia >= hoy || !diaDeTrabajoAdmitido(p.dia, hoy, maxAtras)) continue;
    vistos.add(p.dia);
    out.push({ dia: p.dia, esHoy: false, actual: p.dia === actual, conteo: p.conteo });
  }
  if (!vistos.has(actual) && actual < hoy && diaDeTrabajoAdmitido(actual, hoy, maxAtras)) {
    out.push({ dia: actual, esHoy: false, actual: true, conteo: null });
  }
  // Hoy arriba; los pasados, del más reciente al más viejo.
  const [primero, ...resto] = out;
  resto.sort((a, b) => (a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0));
  return [primero, ...resto];
}

/** «11 P · 12 B · 1 CH». Solo lo que hay. */
export function textoConteo(c: ConteoPendiente): string {
  const partes: string[] = [];
  if (c.P > 0) partes.push(`${c.P} P`);
  if (c.B > 0) partes.push(`${c.B} B`);
  if (c.CH > 0) partes.push(`${c.CH} CH`);
  return partes.join(' · ');
}

/** Hasta cuántos días atrás la línea ámbar insiste. Tres cubren el fin de semana (vie → lun). */
export const DIAS_AVISO = 3;

/** Días de calendario entre dos ISO (positivo si `a` es anterior a `b`). */
function diasAntes(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export interface AvisoPendientes {
  dia: string;
  /** «Ayer» o «El viernes 28 de noviembre». */
  cuando: string;
  conteo: ConteoPendiente;
}

/**
 * La línea ámbar de arriba de la lista: el día pasado MÁS RECIENTE con algo sin pesar, si es de
 * los últimos `DIAS_AVISO` días. Solo uno: es para que la mañana siguiente nadie pese de nuevo como
 * si fuera de hoy, no un historial (para eso está la lista del botón).
 *
 * Mientras la pantalla está en un día pasado no hay aviso: ya se está trabajando uno, y la banda
 * de arriba manda.
 */
export function avisoPendientes(
  hoy: string,
  actual: string,
  pendientes: readonly DiaConPendientes[],
  maxDias = DIAS_AVISO,
): AvisoPendientes | null {
  if (actual !== hoy) return null;
  for (const p of pendientes) {
    if (p.dia >= hoy || p.conteo.total <= 0) continue;
    const n = diasAntes(p.dia, hoy);
    if (n < 1 || n > maxDias) continue;
    // `toLocaleDateString` pone «viernes, 27 de…»: en una frase la coma sobra.
    const palabras = diaEnPalabras(p.dia).replace(',', '');
    const cuando = n === 1 ? 'Ayer' : `El ${palabras}`;
    return { dia: p.dia, cuando, conteo: p.conteo };
  }
  return null;
}

/** El primer día de la ventana: desde acá se consulta `picking_pallets`. */
export function inicioDeVentana(hoy: string, maxAtras = MAX_DIAS_ATRAS): string {
  const [y, m, d] = hoy.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - maxAtras);
  return dt.toISOString().slice(0, 10);
}
