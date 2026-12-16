// Quién va en cada camión: conductor, pioneta 1 y pioneta 2 (16 dic 2026). Puro y testeable.
//
// ── POR QUÉ EXISTE ──────────────────────────────────────────────────────────────────────────────
//
// Hasta acá el conductor salía de `Vehiculo.ch` (el catálogo de Flota, uno fijo por camión, casi
// siempre vacío) y los pionetas de `p1`/`p2`, igual de fijos. «Quién maneja» los ponía DESPUÉS de
// cerrar. El resultado medido: de 184 rutas cerradas entre el 15 nov y el 16 dic, las 184 dicen
// «Sin asignar» y ninguna tiene pioneta.
//
// Isaias pidió (16 dic) que el camión se habilite en Flota, que ahí se le ponga conductor y
// pionetas, y que sin esos datos se pueda cargar con tiendas pero NO cerrar.
//
// El mismo 16 dic, después de hablar con los de carga, lo cambió: se carga y se cierra en la tarde,
// y los choferes y pionetas recién se asignan a la mañana siguiente. Así que ya NO bloquea el
// cierre: el camión cierra sin gente y al día siguiente sale un aviso en la campana del Enrutador
// con lo que quedó sin completar (ver `pendientesDeTripulacion`), que se llena en «Quién maneja».
//
// ── DÓNDE VIVE ──────────────────────────────────────────────────────────────────────────────────
//
// En `shared_session_state`, fuente 'tripulacion', una fila por día de armado, separada por
// tablero: el mismo camión puede salir hoy en 2ª vuelta con una gente y mañana en seco con otra.
// Cada camión lleva la hora de su último cambio (`en`) y al juntar lo de dos equipos gana el más
// nuevo POR CAMIÓN, para que dos personas completando camiones distintos no se pisen.

import type { Vehiculo } from '../data/flota';

export type TableroTripulacion = 'seco' | 'cong' | 'v2';

export interface Tripulacion {
  ch?: string;
  p1?: string;
  p2?: string;
  /** ms del último cambio, para juntar sin pisar. */
  en?: number;
}

/** Por tablero, por patente normalizada. */
export type TripulacionDia = Record<TableroTripulacion, Record<string, Tripulacion>>;

export type CampoTripulacion = 'ch' | 'p1' | 'p2';

export const NOMBRE_CAMPO: Record<CampoTripulacion, string> = { ch: 'conductor', p1: 'pioneta 1', p2: 'pioneta 2' };

/**
 * Lo que tiene que quedar puesto: conductor y pioneta 1 (pioneta 2 es opcional). Isaias eligió la
 * regla el 16 dic 2026. No bloquea el cierre: lo que falte se avisa al día siguiente.
 */
export const OBLIGATORIOS: readonly CampoTripulacion[] = ['ch', 'p1'];

export const vacia = (): TripulacionDia => ({ seco: {}, cong: {}, v2: {} });

export const clavePatente = (p: string) => String(p ?? '').trim().toUpperCase().replace(/[\s-]/g, '');

const limpio = (s?: string | null) => String(s ?? '').trim();

/** Qué falta, en el orden de los campos. Vacío = se puede cerrar. */
export function faltantes(t: Tripulacion | undefined, obligatorios: readonly CampoTripulacion[] = OBLIGATORIOS): CampoTripulacion[] {
  return obligatorios.filter(c => !limpio(t?.[c]));
}

/** «Falta conductor», «Falta conductor y pioneta 1». `null` si está completa. */
export function textoFaltan(f: readonly CampoTripulacion[]): string | null {
  if (f.length === 0) return null;
  const n = f.map(c => NOMBRE_CAMPO[c]);
  return `Falta ${n.length === 1 ? n[0] : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`}`;
}

/** «Juan Pérez · Ana, Luis». Lo que se ve en la tarjeta del camión. */
export function textoTripulacion(t: Tripulacion | undefined): string {
  const ch = limpio(t?.ch);
  const ps = [limpio(t?.p1), limpio(t?.p2)].filter(Boolean);
  return [ch, ps.join(', ')].filter(Boolean).join(' · ');
}

/**
 * El vehículo con la gente del día puesta. Manda lo del día y nada más: si el catálogo trae un
 * conductor fijo viejo, no se usa, porque eso es lo que dejaba los manifiestos con gente que no
 * iba arriba.
 */
export function conTripulacion(v: Vehiculo, t: Tripulacion | undefined): Vehiculo {
  return { ...v, ch: limpio(t?.ch), p1: limpio(t?.p1), p2: limpio(t?.p2) };
}

/** Cambia un campo de un camión y le pone la hora. */
export function conCampo(
  dia: TripulacionDia, tablero: TableroTripulacion, patente: string, campo: CampoTripulacion, valor: string, ahora: number,
): TripulacionDia {
  const k = clavePatente(patente);
  const antes = dia[tablero][k] ?? {};
  return { ...dia, [tablero]: { ...dia[tablero], [k]: { ...antes, [campo]: valor.trim(), en: ahora } } };
}

export function deCamion(dia: TripulacionDia | null | undefined, tablero: TableroTripulacion, patente: string): Tripulacion | undefined {
  return dia?.[tablero]?.[clavePatente(patente)];
}

/** Lee lo guardado. Tolera basura: lo que no tiene forma de tripulación se ignora. */
export function parseTripulacion(estado: unknown): TripulacionDia {
  const out = vacia();
  if (!estado || typeof estado !== 'object') return out;
  for (const tb of ['seco', 'cong', 'v2'] as const) {
    const porPat = (estado as Record<string, unknown>)[tb];
    if (!porPat || typeof porPat !== 'object') continue;
    for (const [p, t] of Object.entries(porPat as Record<string, unknown>)) {
      if (!t || typeof t !== 'object') continue;
      const x = t as Record<string, unknown>;
      out[tb][clavePatente(p)] = {
        ...(typeof x.ch === 'string' ? { ch: x.ch } : {}),
        ...(typeof x.p1 === 'string' ? { p1: x.p1 } : {}),
        ...(typeof x.p2 === 'string' ? { p2: x.p2 } : {}),
        ...(typeof x.en === 'number' ? { en: x.en } : {}),
      };
    }
  }
  return out;
}

/** Junta dos versiones: por camión gana la de `en` más nuevo (empate: la remota). */
export function mergeTripulacion(local: TripulacionDia, remota: TripulacionDia): TripulacionDia {
  const out = vacia();
  for (const tb of ['seco', 'cong', 'v2'] as const) {
    const pats = new Set([...Object.keys(local[tb]), ...Object.keys(remota[tb])]);
    for (const p of pats) {
      const l = local[tb][p], r = remota[tb][p];
      out[tb][p] = !r ? l! : !l ? r : (l.en ?? 0) > (r.en ?? 0) ? l : r;
    }
  }
  return out;
}

export function mismaTripulacion(a: TripulacionDia, b: TripulacionDia): boolean {
  return JSON.stringify(ordenada(a)) === JSON.stringify(ordenada(b));
}

function ordenada(d: TripulacionDia) {
  return (['seco', 'cong', 'v2'] as const).map(tb =>
    Object.keys(d[tb]).sort().map(p => [p, d[tb][p].ch ?? '', d[tb][p].p1 ?? '', d[tb][p].p2 ?? '', d[tb][p].en ?? 0]));
}

// ── Recordatorio del día siguiente ──────────────────────────────────────────────────────────────

/**
 * Desde cuándo se avisa. Antes de este día ninguna ruta llevaba gente (las 184 del 15 nov al 16
 * dic dicen «Sin asignar»): avisarlas todas sería ruido que nadie va a completar.
 */
export const AVISAR_DESDE = '2026-12-16';

/** Cuántos días hacia atrás se mira: lo más viejo ya no se va a completar de memoria. */
export const DIAS_HACIA_ATRAS = 14;

/** Una ruta guardada (`rutas_despacho`), lo justo para el aviso. */
export interface RutaConGente {
  id?: number;
  fecha: string;
  patente: string;
  chofer?: string | null;
  pioneta_1?: string | null;
  pioneta_2?: string | null;
}

export interface DiaPendiente {
  fecha: string;
  camiones: { patente: string; falta: CampoTripulacion[] }[];
}

/** Al cerrar sin conductor, la ruta guarda «Sin asignar»: eso es que falta, no un nombre. */
const vacioDeVerdad = (s?: string | null) => {
  const t = limpio(s);
  return !t || t.toLowerCase() === 'sin asignar';
};

/** El rango que se consulta: [desde, hasta], los dos inclusive. Hoy no entra: se completa mañana. */
export function rangoPendientes(hoy: string): { desde: string; hasta: string } {
  const d = new Date(`${hoy}T12:00:00Z`);
  const menos = (n: number) => new Date(d.getTime() - n * 86_400_000).toISOString().slice(0, 10);
  const atras = menos(DIAS_HACIA_ATRAS);
  return { desde: atras > AVISAR_DESDE ? atras : AVISAR_DESDE, hasta: menos(1) };
}

/**
 * Las rutas de días anteriores a `hoy` que quedaron sin conductor o pioneta 1, juntas por día (el
 * más reciente primero). Un camión con dos rutas el mismo día sale una vez.
 */
export function pendientesDeTripulacion(rutas: readonly RutaConGente[], hoy: string): DiaPendiente[] {
  const { desde, hasta } = rangoPendientes(hoy);
  const porDia = new Map<string, Map<string, CampoTripulacion[]>>();
  for (const r of rutas) {
    const f = String(r.fecha ?? '').slice(0, 10);
    if (!f || f < desde || f > hasta) continue;
    const falta = OBLIGATORIOS.filter(c => vacioDeVerdad(c === 'ch' ? r.chofer : c === 'p1' ? r.pioneta_1 : r.pioneta_2));
    if (falta.length === 0) continue;
    const dia = porDia.get(f) ?? new Map<string, CampoTripulacion[]>();
    porDia.set(f, dia);
    const p = limpio(r.patente).toUpperCase();
    const antes = dia.get(p) ?? [];
    dia.set(p, OBLIGATORIOS.filter(c => antes.includes(c) || falta.includes(c)));
  }
  return [...porDia.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([fecha, m]) => ({ fecha, camiones: [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([patente, falta]) => ({ patente, falta })) }));
}

/** «Faltan conductor o pioneta en 5 camiones de 2 días». */
export function tituloPendientes(dias: readonly DiaPendiente[]): string {
  const n = dias.reduce((s, d) => s + d.camiones.length, 0);
  const camiones = n === 1 ? '1 camión' : `${n} camiones`;
  return dias.length === 1
    ? `Falta conductor o pioneta en ${camiones} del ${dias[0].fecha.split('-').reverse().slice(0, 2).join('/')}`
    : `Falta conductor o pioneta en ${camiones} de ${dias.length} días`;
}
