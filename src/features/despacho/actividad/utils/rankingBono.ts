// Ranking de bono de los asistentes de bodega. Puro y testeable: recibe filas de
// `actividad_bodega` y devuelve quién pesó cuántos pallets y bultos.
//
// ── DE DÓNDE SALE «QUIÉN» ──────────────────────────────────────────────────────────────────────
//
// Cada vez que alguien guarda una unidad en Bodega queda una fila `registrar_item` con el actor
// sacado del token en el servidor (`/api/actividad` → `verifyActor`), no de lo que mande el
// navegador. Es la única tabla que lo guarda: `picking_pallets` no tiene autor. Hay datos con
// usuario desde el 29 sep 2026 en el proyecto vivo; el ranking parte ahí (lo anterior está en el
// proyecto viejo de Supabase).
//
// ── LAS REGLAS (aprobadas por Isaias el 10 dic 2026) ───────────────────────────────────────────
//
//   · UNA UNIDAD, UNA PERSONA. La unidad es el slot de Picking (`detalle.slotId`). Si dos personas
//     guardan el mismo pallet, cuenta para quien lo pesó PRIMERO. Repesar o editar no suma de
//     nuevo: es justo el trabajo duplicado que mide `reingresosBodega.ts`, y premiarlo sería
//     premiar el problema.
//   · Pallet, bulto y chocolate cuentan solo CON PESO. Un pallet web sale sin pesar: no cuenta.
//   · Web / retiro (W) no se pesa nunca: cuenta al agregarlo. Hasta el 10 dic no se registraba
//     quién lo agregaba, así que lo anterior no tiene dueño y no aparece.
//   · Lo que después se SUMA o se UNE a un pallet sigue contando: el trabajo de pesarlo ya se
//     hizo. Por eso NO se puede filtrar por «el slot todavía existe»: sumar un chocolate a un
//     pallet borra su slot (en nov fueron ~980 chocolates así).
//   · Lo que se ELIMINA no cuenta para nadie — salvo que el borrado se haya revertido.
//   · Día, semana (lunes a domingo) y mes se miden por la hora de Chile en que se guardó, no por
//     el día de despacho: pesar hoy un pallet de ayer es trabajo de hoy.

import { fechaChileDe } from '@/lib/fechaChile';

export type ClaseBono = 'pallet' | 'bulto' | 'chocolate' | 'web';

/** Lo que se lee de `actividad_bodega`. */
export interface FilaBono {
  id: number;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  accion: string;
  fuente: string;
  tienda_cod: string | null;
  tienda_nombre: string | null;
  mensaje?: string | null;
  detalle: Record<string, unknown> | null;
}

/** Una unidad que suma al ranking de alguien. */
export interface UnidadBono {
  slotId: number;
  clase: ClaseBono;
  actorId: string;
  actorName: string;
  createdAt: string;
  /** Día de Chile (YYYY-MM-DD) en que se guardó. */
  dia: string;
  peso: number;
  label: string;
  contenido: string | null;
  tiendaCod: string | null;
  tiendaNombre: string | null;
  fuente: string;
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * La clase de una unidad por su etiqueta. Las etiquetas vienen de dos bodegas que no escriben igual:
 * Nacional guarda `B3` (vía `ordenToLabel`) y RM/Costa guarda el `orden` crudo, que para el bulto
 * lleva el número ADELANTE (`3B`, ver `ordenDeItem`). Las dos son bulto.
 *
 * Contenedor (C) y adquisición (A) no son parte del bono: devuelven null.
 */
export function claseDeEtiqueta(label: string | null | undefined): ClaseBono | null {
  const l = (label ?? '').trim().toUpperCase();
  if (/^CH\d+$/.test(l)) return 'chocolate';
  if (/^P\d+$/.test(l)) return 'pallet';
  if (/^B\d+$/.test(l) || /^\d+B$/.test(l)) return 'bulto';
  if (/^W\d+$/.test(l)) return 'web';
  return null;
}

function ordenCronologico(a: FilaBono, b: FilaBono): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
  return a.id - b.id;
}

function esRevertirBorrado(f: FilaBono): boolean {
  if (f.accion !== 'revertir') return false;
  // `detalle.revierte` existe desde el 10 dic; antes solo quedaba en el mensaje.
  return f.detalle?.revierte === 'borrado' || /^Revirti[oó] el borrado/i.test(f.mensaje ?? '');
}

/** Slots eliminados y no restaurados, recorriendo en orden: un borrado revertido vuelve a contar. */
export function slotsEliminados(filas: FilaBono[]): Set<number> {
  const fuera = new Set<number>();
  for (const f of [...filas].sort(ordenCronologico)) {
    const slot = num(f.detalle?.slotId);
    if (slot == null) continue;
    if (f.accion === 'eliminar_item') fuera.add(slot);
    else if (esRevertirBorrado(f)) fuera.delete(slot);
  }
  return fuera;
}

/** Por qué un registro suma o no. Es lo que dice la lista de registros. */
export type MotivoRegistro =
  | 'cuenta'
  | 'repetido'     // la unidad ya la había registrado alguien (o la misma persona) antes
  | 'sin_peso'     // pallet web o guardado sin pesar
  | 'eliminado'    // la unidad se borró después
  | 'no_aplica';   // contenedor o adquisición

export interface RegistroBono {
  id: number;
  createdAt: string;
  dia: string;
  actorId: string | null;
  actorName: string;
  accion: 'registrar_item' | 'unificar' | 'sumar';
  label: string | null;
  sourceLabel: string | null;
  clase: ClaseBono | null;
  contenido: string | null;
  peso: number | null;
  tiendaCod: string | null;
  tiendaNombre: string | null;
  fuente: string;
  motivo: MotivoRegistro | null;
  /** En un `repetido`: quién se llevó la unidad. */
  primero: string | null;
  /** La unidad de Picking (`detalle.slotId`). */
  slotId: number | null;
}

/**
 * Recorre las filas UNA vez y devuelve las unidades que cuentan y la lista de registros con su
 * motivo. Las uniones y sumas entran a la lista (Isaias pidió ver quién une y quién suma) pero no
 * suman al ranking: el pallet y el bulto ya contaron al pesarse.
 */
export function analizarBono(filas: FilaBono[]): { unidades: UnidadBono[]; registros: RegistroBono[] } {
  const eliminados = slotsEliminados(filas);
  const primeroDe = new Map<number, UnidadBono>();
  const unidades: UnidadBono[] = [];
  const registros: RegistroBono[] = [];

  for (const f of [...filas].sort(ordenCronologico)) {
    if (f.accion !== 'registrar_item' && f.accion !== 'unificar' && f.accion !== 'sumar') continue;
    const d = f.detalle ?? {};
    const label = str(d.label);
    const slot = num(d.slotId);
    const peso = num(d.peso);
    const actorName = f.actor_name?.trim() || 'Usuario';
    const base: RegistroBono = {
      id: f.id, createdAt: f.created_at, dia: fechaChileDe(f.created_at),
      actorId: f.actor_id, actorName, accion: f.accion, label, sourceLabel: str(d.sourceLabel),
      clase: null, contenido: str(d.contenido), peso, tiendaCod: f.tienda_cod, tiendaNombre: f.tienda_nombre,
      fuente: f.fuente, motivo: null, primero: null, slotId: slot,
    };
    if (f.accion !== 'registrar_item') { registros.push(base); continue; }

    const clase = claseDeEtiqueta(label);
    base.clase = clase;
    if (!clase) { registros.push({ ...base, motivo: 'no_aplica' }); continue; }
    // Sin slot no hay cómo saber si es la misma unidad que otro registro: no se cuenta, porque
    // contarla podría pagar dos veces el mismo pallet.
    if (slot == null) { registros.push({ ...base, motivo: 'no_aplica' }); continue; }
    if (clase !== 'web' && !(peso != null && peso > 0)) { registros.push({ ...base, motivo: 'sin_peso' }); continue; }
    const previo = primeroDe.get(slot);
    if (previo) { registros.push({ ...base, motivo: 'repetido', primero: previo.actorName }); continue; }
    if (eliminados.has(slot)) { registros.push({ ...base, motivo: 'eliminado' }); continue; }
    if (!f.actor_id) { registros.push({ ...base, motivo: 'no_aplica' }); continue; }

    const u: UnidadBono = {
      slotId: slot, clase, actorId: f.actor_id, actorName, createdAt: f.created_at, dia: base.dia,
      peso: peso ?? 0, label: label ?? '', contenido: base.contenido,
      tiendaCod: f.tienda_cod, tiendaNombre: f.tienda_nombre, fuente: f.fuente,
    };
    primeroDe.set(slot, u);
    unidades.push(u);
    registros.push({ ...base, motivo: 'cuenta' });
  }
  return { unidades, registros };
}

// ── Períodos ───────────────────────────────────────────────────────────────────────────────────

export type Periodo = 'hoy' | 'semana' | 'mes';

function sumarDias(fecha: string, dias: number): string {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** El lunes de la semana de `fecha` (YYYY-MM-DD). */
export function lunesDe(fecha: string): string {
  const [y, m, d] = fecha.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
  return sumarDias(fecha, dow === 0 ? -6 : 1 - dow);
}

/** Último día del mes `YYYY-MM`. */
export function finDeMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Días [desde, hasta] (incluidos) de un período que contiene a `fecha`. */
export function rangoDePeriodo(periodo: Periodo, fecha: string): { desde: string; hasta: string } {
  if (periodo === 'hoy') return { desde: fecha, hasta: fecha };
  if (periodo === 'semana') { const l = lunesDe(fecha); return { desde: l, hasta: sumarDias(l, 6) }; }
  const mes = fecha.slice(0, 7);
  return { desde: `${mes}-01`, hasta: finDeMes(mes) };
}

/** Los meses `YYYY-MM` desde `desde` hasta `hasta`, en orden. */
export function mesesEntre(desde: string, hasta: string): string[] {
  const out: string[] = [];
  let [y, m] = desde.slice(0, 7).split('-').map(Number);
  const [yh, mh] = hasta.slice(0, 7).split('-').map(Number);
  while (y < yh || (y === yh && m <= mh)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

// ── Ranking ────────────────────────────────────────────────────────────────────────────────────

export interface FilaRanking {
  actorId: string;
  nombre: string;
  pallets: number;
  /** Bultos de hogar (B), de cualquier contenido. */
  bultos: number;
  chocolates: number;
  web: number;
  /** El total de bultos del bono: hogar + chocolate + web. */
  totalBultos: number;
  kg: number;
  /** Puesto en pallets y en bultos. Empates comparten puesto (1, 1, 3). */
  puestoPallets: number;
  puestoBultos: number;
}

function puestos<T>(filas: T[], valor: (f: T) => number): Map<T, number> {
  const orden = [...filas].sort((a, b) => valor(b) - valor(a));
  const out = new Map<T, number>();
  orden.forEach((f, i) => {
    const prev = i > 0 ? orden[i - 1] : null;
    out.set(f, prev && valor(prev) === valor(f) ? out.get(prev)! : i + 1);
  });
  return out;
}

/**
 * Suma las unidades de [desde, hasta] por persona.
 *
 * `participantes` (actor_id) fija QUIÉNES entran, y entran aunque no tengan nada: un asistente que
 * no pesó nada ese día tiene que verse con 0, no desaparecer. Sin participantes entran todos los
 * que registraron algo. `nombres` da el nombre de quien todavía no tiene unidades.
 */
export function rankingDe(
  unidades: UnidadBono[],
  desde: string,
  hasta: string,
  participantes: string[] | null,
  nombres: Record<string, string> = {},
): FilaRanking[] {
  const porActor = new Map<string, FilaRanking>();
  const nueva = (actorId: string, nombre: string): FilaRanking => ({
    actorId, nombre, pallets: 0, bultos: 0, chocolates: 0, web: 0, totalBultos: 0, kg: 0, puestoPallets: 0, puestoBultos: 0,
  });
  const filtro = participantes && participantes.length ? new Set(participantes) : null;
  if (filtro) for (const id of filtro) porActor.set(id, nueva(id, nombres[id] ?? 'Sin registros'));

  for (const u of unidades) {
    if (u.dia < desde || u.dia > hasta) continue;
    if (filtro && !filtro.has(u.actorId)) continue;
    let f = porActor.get(u.actorId);
    if (!f) { f = nueva(u.actorId, u.actorName); porActor.set(u.actorId, f); }
    f.nombre = u.actorName;
    if (u.clase === 'pallet') f.pallets++;
    else if (u.clase === 'bulto') f.bultos++;
    else if (u.clase === 'chocolate') f.chocolates++;
    else f.web++;
    f.kg += u.peso;
  }

  const filas = [...porActor.values()];
  for (const f of filas) { f.totalBultos = f.bultos + f.chocolates + f.web; f.kg = Math.round(f.kg); }
  const pp = puestos(filas, f => f.pallets);
  const pb = puestos(filas, f => f.totalBultos);
  for (const f of filas) { f.puestoPallets = pp.get(f)!; f.puestoBultos = pb.get(f)!; }
  // Orden de la pantalla: pallets primero (es el criterio principal del bono), luego bultos.
  return filas.sort((a, b) => b.pallets - a.pallets || b.totalBultos - a.totalBultos || a.nombre.localeCompare(b.nombre));
}

/** Un ranking por mes, del más reciente al más antiguo. */
export function historicoMensual(
  unidades: UnidadBono[],
  meses: string[],
  participantes: string[] | null,
  nombres: Record<string, string> = {},
): { mes: string; filas: FilaRanking[] }[] {
  return [...meses].reverse().map(mes => ({ mes, filas: rankingDe(unidades, `${mes}-01`, finDeMes(mes), participantes, nombres) }));
}

/**
 * Clave en `config_despacho` con los actor_id que participan del bono (JSON). Se elige en la
 * pantalla y no por rol: Sebastian es admin, así que el rol no distingue a los asistentes.
 */
export const CLAVE_PARTICIPANTES = 'bono_participantes';

/** Lee la lista de participantes guardada en `config_despacho` (JSON de actor_id). */
export function parseParticipantes(valor: string | null | undefined): string[] | null {
  if (!valor) return null;
  try {
    const v = JSON.parse(valor) as unknown;
    if (!Array.isArray(v)) return null;
    const ids = v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map(x => x.trim());
    return ids.length ? [...new Set(ids)] : null;
  } catch {
    return null;
  }
}

/**
 * Nombre para una tarjeta: nombre + primer apellido. En Chile un nombre completo de cuatro palabras
 * es «Nombre Segundo Apellido1 Apellido2», así que el apellido es la tercera; con dos o tres
 * palabras, la segunda.
 */
export function nombreCorto(nombre: string): string {
  const t = nombre.trim().split(/\s+/).filter(Boolean);
  if (t.length <= 2) return t.join(' ');
  return `${t[0]} ${t.length >= 4 ? t[2] : t[1]}`;
}
