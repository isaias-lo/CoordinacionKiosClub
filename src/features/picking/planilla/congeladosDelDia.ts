// Congelados del día para la Planilla: una fila por movimiento y un resumen por persona. Módulo puro.
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// La Planilla dibuja Comida, Aseo, Hogar y Chocolates, y `movimientosDesdeOdoo` descarta Congelados a
// propósito: no son de la hoja de olas por tienda (ver `seccionDePlanilla.ts`). Pero `planilla_dia` ya los
// trae, y el coordinador los quería «a la mano con un clic», también de días pasados, sin tocar la vista de
// siempre. Maqueta aprobada el 30/12/2026: https://claude.ai/artifact/FNmc3PFVKNesfAF25xKxuf (propuesta 1).
//
// ── LA LISTA SALE DE ODOO, NO DEL CALENDARIO ──────────────────────────────────────────────────
//
// El calendario de Congelados cambia seguido y guarda solo el vigente. Así que las filas son lo que se movió
// ese día, esté o no en el calendario —el 29/12, 75PUC no estaba y tuvo movimiento—, y el calendario solo
// marca «fuera del calendario» y «sin movimiento»: hoy con el vigente, y un día pasado con su foto
// (`calendario_dia`, desde el 30/12/2026), si la tiene. Decisión del coordinador del 30/12.
//
// ── LAS HORAS SON LA UNIÓN ────────────────────────────────────────────────────────────────────
//
// Una persona abre varias tandas a la vez: el 29/12 Haisemberg Garmendia abrió cinco entre las 13:54 y las
// 13:57. Sumadas daban 4 h 34; trabajadas fueron 1 h 25. El resumen cuenta la unión de los lapsos, como
// Estadísticas (ver `minutosDeLaUnion`), y la fila marca «en paralelo» la que se pisó con otra de la misma
// persona, para que sus minutos no se lean como exclusivos.
//
// ── EL AGREGADO SE NOMBRA (30/12/2026) ────────────────────────────────────────────────────────
//
// Desde #981 los «Agregado helado Congelados» salen acá. Ese día 56PZA y 65POF tuvieron dos filas cada una, el
// abastecimiento y el agregado, en la misma tanda y con las mismas horas: no se distinguía cuál era cuál. El
// coordinador pidió ver el agregado marcado. `tipoDeCongelados` lo nombra desde el origen; el abastecimiento de
// siempre no lleva marca.

import { categoriaDeOrigin, esAuditoria } from '@/features/despacho/shared/aperturaOdoo';
import { especialidadDeOrigin } from '@/features/picking/seguimiento/especialidad';
import { resolveStoreCode } from '@/features/picking/picking-utils';
import { odooDateToISO } from '@/lib/fechaChile';
import { minutosDeLaUnion } from '@/features/picking/seguimiento/resumenAuditoria';
import type { MovimientoOdoo } from './desdeOdoo';
import { duracionMinutos } from './horasPlanilla';

export interface FilaCongelados {
  ref: string;
  cod: string;
  /** La cuenta de Odoo, cruda («Mario Patiño», «Movimiento interno»). */
  cuenta: string;
  /** Quién: el nombre elegido para su tanda, o la dueña de la cuenta en Congelados ese día. */
  persona: string;
  /** El nombre se eligió para esta tanda (en Picking o en esta vista). Si no, es la dueña de la cuenta. */
  elegido: boolean;
  tanda: string | null;
  /** `assigned` (en curso) o `done`. */
  estado: string;
  asignadoEn: string | null;
  validadoEn: string | null;
  /** Asignado → validado, al minuto. `null` en curso. */
  minutos: number | null;
  /** Se pisó con otra de la misma persona: sus minutos no son solo de esta tienda. */
  enParalelo: boolean;
  /** Las líneas, como la columna «registros» de Odoo. */
  registros: number;
  /** Las unidades como la hoja del bono; `null` mientras no llegan, o si no está validado. */
  unidades: number | null;
  /** Hay calendario de ese día y la tienda no estaba. */
  fueraDelCalendario: boolean;
  /** El origen de Odoo, crudo. */
  origen: string;
  /** «Agregado helado», «Emergencia»…: qué fue, si no es el abastecimiento de siempre (`tipoDeCongelados`). */
  tipo: string | null;
}

export interface OpcionesCongelados {
  /** Quién hizo el movimiento. Ver `PlanillaTab`: tanda > dueña de la cuenta en Congelados. */
  persona: (cuenta: string, tanda: string | null, cod: string) => string;
  /** Si para esa tanda alguien eligió el nombre (30/12/2026). Sin esto, ninguno se da por elegido. */
  elegido?: (cuenta: string, tanda: string | null, cod: string) => boolean;
  /** Las unidades como la hoja, por referencia del movimiento. */
  unidades?: ReadonlyMap<string, number> | null;
  /** Las tiendas del calendario de ese día; `null` si no se sabe (un día pasado). */
  calendario?: readonly string[] | null;
}

const ms = (odoo: string | null): number | null => {
  const iso = odooDateToISO(odoo);
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(t) ? t : null;
};

/**
 * ¿Es un movimiento de Congelados que es trabajo? Asignado o hecho, y no una auditoría. Con la misma regla de
 * Estadísticas (`especialidadDeOrigin`): también los agregados de congelados o helado (30/12/2026).
 */
export function esDeCongelados(m: Pick<MovimientoOdoo, 'origin' | 'estado'>): boolean {
  if (m.estado !== 'done' && m.estado !== 'assigned') return false;
  if (esAuditoria(m.origin)) return false;
  return especialidadDeOrigin(m.origin) === 'congelados';
}

/** Lo que sobra de un origen para nombrarlo: la tienda, la fecha, la palabra congelados y los paréntesis. */
const sinRelleno = (s: string) => s
  .replace(/(?<![A-Za-zÑñ0-9])\d{2}[A-ZÑ]{2,4}\d?(?![A-Za-zÑñ0-9])/g, ' ')
  .replace(/\d{1,2}\/\d{1,2}\/\d{2,4}/g, ' ')
  .replace(/\b(?:con\s+)?congelados?\b/gi, ' ')
  .replace(/[()]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();
const MAX_TIPO = 24;
const acortar = (s: string) => (s.length > MAX_TIPO ? `${s.slice(0, MAX_TIPO - 1).trimEnd()}…` : s);

/**
 * Qué fue un movimiento de Congelados, para marcarlo en la vista. `null` es el abastecimiento de siempre
 * («Abastecimiento Congelados 65POF 30/12/2026», también con «Urgencia» o «Apertura»: es la regla de
 * `categoriaDeOrigin`). Lo demás es lo que `especialidadDeOrigin` suma a Congelados por el texto:
 *
 *     «Agregado helado Congelados 65POF 30/12/2026» ............ Agregado helado
 *     «Agregado Congelados 34SMB 23/12/2026» ................... Agregado
 *     «Agregado Congelados Cinnamon 37VIÑ 05/11/2026» .......... Agregado Cinnamon
 *     «Abastecimiento Emergencia 58TAM con Congelados 16/12» ... Emergencia
 */
export function tipoDeCongelados(origin: string | null | undefined): string | null {
  const o = String(origin ?? '');
  if (/^congelados$/i.test(categoriaDeOrigin(o) ?? '')) return null;
  const agregado = /^\s*agregados?\b/i.exec(o);
  if (agregado) {
    const resto = sinRelleno(o.slice(agregado[0].length));
    return acortar(resto ? `Agregado ${resto}` : 'Agregado');
  }
  const resto = sinRelleno(o.replace(/^\s*abastecimiento\b/i, ''));
  return acortar(resto ? resto.charAt(0).toUpperCase() + resto.slice(1) : 'Agregado');
}

/** Los Congelados del día `fecha`, en el orden en que se asignaron. */
export function filasDeCongelados(
  crudos: readonly MovimientoOdoo[] | null | undefined,
  fecha: string,
  op: OpcionesCongelados,
): FilaCongelados[] {
  const enCal = op.calendario ? new Set(op.calendario.map(c => c.trim().toUpperCase())) : null;
  const vistos = new Set<string>();
  const filas: FilaCongelados[] = [];
  for (const m of crudos ?? []) {
    if (m.dia !== fecha || !esDeCongelados(m) || !m.ref || vistos.has(m.ref)) continue;
    const cod = resolveStoreCode({ toLocation: m.toLocation, origin: m.origin, partner: m.partner });
    if (!cod) continue;
    vistos.add(m.ref);
    const cuenta = (m.responsable ?? '').trim();
    const tanda = m.tanda?.trim() || null;
    const hecho = m.estado === 'done';
    filas.push({
      ref: m.ref, cod, cuenta, tanda, estado: m.estado,
      persona: op.persona(cuenta, tanda, cod) || cuenta,
      elegido: op.elegido?.(cuenta, tanda, cod) ?? false,
      asignadoEn: m.asignadoEn, validadoEn: hecho ? m.validadoEn : null,
      minutos: hecho ? duracionMinutos(m.asignadoEn, m.validadoEn) : null,
      enParalelo: false,
      registros: m.registros ?? 0,
      unidades: hecho ? (op.unidades?.get(m.ref) ?? null) : null,
      fueraDelCalendario: !!enCal && !enCal.has(cod),
      origen: m.origin ?? '',
      tipo: tipoDeCongelados(m.origin),
    });
  }
  // En paralelo: dos lapsos cerrados de la misma persona que se pisan. Que uno empiece justo cuando el otro
  // termina no es pisarse (el 29/12, 58TAM terminó 13:20 y 10TRQ empezó 13:20).
  for (const f of filas) {
    const a = ms(f.asignadoEn), b = ms(f.validadoEn);
    if (a === null || b === null) continue;
    f.enParalelo = filas.some(o => {
      if (o === f || o.persona !== f.persona) return false;
      const c = ms(o.asignadoEn), d = ms(o.validadoEn);
      return c !== null && d !== null && Math.floor(c / 60000) < Math.floor(b / 60000)
        && Math.floor(a / 60000) < Math.floor(d / 60000);
    });
  }
  return filas.sort((x, y) => (ms(x.asignadoEn) ?? Infinity) - (ms(y.asignadoEn) ?? Infinity)
    || x.cod.localeCompare(y.cod));
}

export interface PersonaCongelados {
  persona: string;
  cuentas: string[];
  tiendas: number;
  lineas: number;
  /** La suma de lo validado con unidades; `null` si todavía no llegó ninguna. */
  unidades: number | null;
  /** La primera asignación y la última validación, crudas de Odoo. */
  desde: string | null;
  hasta: string | null;
  /** Minutos trabajados: la unión de los lapsos cerrados. */
  minutos: number;
  enCurso: number;
}

/** Una tarjeta por persona, en el orden en que empezaron. */
export function resumenPorPersona(filas: readonly FilaCongelados[]): PersonaCongelados[] {
  const grupos = new Map<string, FilaCongelados[]>();
  for (const f of filas) grupos.set(f.persona, [...(grupos.get(f.persona) ?? []), f]);
  const out: PersonaCongelados[] = [];
  for (const [persona, xs] of grupos) {
    const lapsos: Array<[number, number]> = [];
    for (const f of xs) {
      const a = ms(f.asignadoEn), b = ms(f.validadoEn);
      if (a !== null && b !== null && b >= a) lapsos.push([Math.floor(a / 60000) * 60000, Math.floor(b / 60000) * 60000]);
    }
    const conUnidades = xs.filter(f => f.unidades !== null);
    const inicios = xs.map(f => f.asignadoEn).filter((x): x is string => !!x).sort((p, q) => (ms(p) ?? 0) - (ms(q) ?? 0));
    const fines = xs.map(f => f.validadoEn).filter((x): x is string => !!x).sort((p, q) => (ms(p) ?? 0) - (ms(q) ?? 0));
    out.push({
      persona,
      cuentas: [...new Set(xs.map(f => f.cuenta).filter(Boolean))],
      tiendas: new Set(xs.map(f => f.cod)).size,
      lineas: xs.reduce((t, f) => t + f.registros, 0),
      unidades: conUnidades.length ? conUnidades.reduce((t, f) => t + (f.unidades ?? 0), 0) : null,
      desde: inicios[0] ?? null,
      hasta: fines[fines.length - 1] ?? null,
      minutos: minutosDeLaUnion(lapsos),
      enCurso: xs.filter(f => f.estado !== 'done').length,
    });
  }
  return out.sort((p, q) => (ms(p.desde) ?? Infinity) - (ms(q.desde) ?? Infinity));
}

/**
 * El día del calendario de Congelados para una fecha ISO: «DO»…«SA». A diferencia del de Seco (`diaCalendario`), NO
 * pliega el domingo al lunes: el calendario de Congelados tiene domingo, como lo lee la pestaña Congelados de Picking.
 */
export function diaDeCongelados(fechaISO: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((fechaISO ?? '').trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.toISOString().slice(0, 10) !== m[0]) return null;
  return ['DO', 'LU', 'MA', 'MI', 'JU', 'VI', 'SA'][d.getUTCDay()];
}

/** Las tiendas del calendario que no tuvieron ningún movimiento de Congelados. */
export function sinMovimiento(calendario: readonly string[] | null | undefined, filas: readonly FilaCongelados[]): string[] {
  const con = new Set(filas.map(f => f.cod));
  return [...new Set((calendario ?? []).map(c => c.trim().toUpperCase()).filter(c => c && !con.has(c)))];
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Lo que dice el buscador de la Planilla: tienda, persona, cuenta, tanda o tipo («agregado»), sin tildes. */
export function filtrarCongelados(filas: readonly FilaCongelados[], texto: string): FilaCongelados[] {
  const q = sinTildes(texto.trim());
  if (!q) return [...filas];
  return filas.filter(f => sinTildes(`${f.cod} ${f.persona} ${f.cuenta} ${f.tanda ?? ''} ${f.tipo ?? ''}`).includes(q));
}

/**
 * El carril de cada fila en la línea de tiempo de su persona: el primero libre, para que dos tandas abiertas
 * a la vez queden una debajo de la otra en vez de encimadas. Las que no tienen las dos horas no se dibujan.
 */
export function carriles(filas: readonly FilaCongelados[]): Map<string, number> {
  const out = new Map<string, number>();
  const finDe: number[] = [];
  const conHoras = filas
    .map(f => ({ f, a: ms(f.asignadoEn), b: ms(f.validadoEn) }))
    .filter((x): x is { f: FilaCongelados; a: number; b: number } => x.a !== null && x.b !== null)
    .sort((x, y) => x.a - y.a);
  for (const { f, a, b } of conHoras) {
    let i = finDe.findIndex(fin => fin <= a);
    if (i < 0) { i = finDe.length; finDe.push(b); } else finDe[i] = b;
    out.set(f.ref, i);
  }
  return out;
}
