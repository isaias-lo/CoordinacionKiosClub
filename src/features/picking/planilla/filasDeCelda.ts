// Cada movimiento de una celda de la Planilla con SU auditoría al lado. Módulo puro: sin red ni UI.
// Mockup aprobado el 11/12/2026 (sección 8, «La Planilla como hoja»).
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// Hasta acá la celda mostraba dos listas sueltas: los movimientos bajo «Usuario» y, bajo «Auditor»,
// las auditorías juntadas por cuenta (`auditoresPorCelda`). En una apertura grande eso no se lee:
// 65POF tuvo el 10/12 ocho movimientos de Comida con ocho auditorías, y Diego Echeverria auditó
// Comida 1 y Comida 4. Juntadas por cuenta salían como UNA, de 09:21 a 11:55, y no había forma de
// saber qué auditoría era de qué movimiento. Ahora cada auditoría va en la fila de su movimiento,
// con sus propios tiempos.
//
// ── CÓMO SE EMPAREJA ──────────────────────────────────────────────────────────────────────────
//
//   1. Por el número de la apertura: «AUDITORIA … Apertura Comida 4 …» va con «… Comida 4 …».
//   2. Lo que queda, en orden: la primera auditoría con el primer movimiento que no tiene. Un día
//      normal tiene un movimiento y, a veces, una auditoría por celda.
//   3. Una auditoría que sobra va junto a otra de la MISMA cuenta si la hay —la misma persona
//      auditó en dos movimientos de Odoo: 62PLD Comida, 18/11, con 37 y 31 líneas—, y si no, en
//      una fila propia, sin movimiento al lado.
//
// No se empareja por la cantidad de líneas, aunque suelan coincidir: ver `auditores.ts`.
//
// ── Y LO AUDITADO HOY DE OTROS DÍAS ───────────────────────────────────────────────────────────
//
// Una auditoría va en la hoja del día de su ORIGEN (#889). La de una apertura auditada al día
// siguiente queda en la hoja de ayer, y hoy no se veía en ningún lado aunque se hizo hoy: 65POF, el
// viernes 11/12. `auditadoDeOtrosDias` la junta para una franja al final de la hoja de hoy.

import { categoriaDeOrigin, esAuditoria } from '@/features/despacho/shared/aperturaOdoo';
import { tipoDeMovimiento } from './tipoMovimiento';
import { movimientoDeApertura } from '@/features/despacho/shared/aperturaEnEtiqueta';
import { resolveStoreCode } from '@/features/picking/picking-utils';
import { fechaChileDe, fmtHoraChile, odooDateToISO } from '@/lib/fechaChile';
import { SECCIONES, type SeccionPlanilla } from './armarPlanilla';
import { claveCelda, fechaDeOrigen, type AuditorCelda } from './auditores';
import { correccionPara, indiceCorrecciones, type CorreccionAuditor } from './correccionAuditor';
import type { MovimientoOdoo } from './desdeOdoo';

const ES_SECCION = new Set<string>(SECCIONES);

/** Una auditoría sola, sin juntar con las otras de su cuenta. */
export interface AuditoriaFila extends AuditorCelda {
  ref: string;
  estado: string;
  /** Las líneas auditadas (`move_line_ids`). */
  registros: number;
  /** El número de la apertura en el origen («Comida 4» → 4), o `null` si no es de apertura. */
  numero: number | null;
  /** El movimiento como lo dice el origen («Comida 4»), o la sección. */
  movimiento: string;
  seccion: SeccionPlanilla;
}

/** El número del final de «Comida 4», o `null`. */
export function numeroDeApertura(texto: string | null | undefined): number | null {
  const m = /(\d+)\s*$/.exec(String(texto ?? '').trim());
  return m ? Number(m[1]) : null;
}

/** La auditoría de un movimiento crudo de Odoo y su tienda, o `null` si no es una que vaya a una celda. */
function auditoriaDe(m: MovimientoOdoo, nombres: Readonly<Record<string, string>>): { cod: string; auditoria: AuditoriaFila } | null {
  if (!esAuditoria(m.origin)) return null;
  const cat = categoriaDeOrigin(m.origin);
  if (!cat || !ES_SECCION.has(cat)) return null;
  const cod = resolveStoreCode({ toLocation: m.toLocation, origin: m.origin, partner: m.partner });
  if (!cod) return null;
  const cuenta = (m.responsable ?? '').trim();
  if (!cuenta) return null;   // una auditoría sin responsable no dice quién auditó
  // Sin validar y sin líneas no la está haciendo nadie: Odoo la tiene «En espera», sin nada reservado
  // (la «Comida 2» repetida de 65POF, 160081). Contarla mostraba 17 auditorías donde había 16.
  if (m.estado !== 'done' && !(m.registros > 0)) return null;
  const apertura = movimientoDeApertura(m.origin);
  const hora = m.validadoEn ? fmtHoraChile(odooDateToISO(m.validadoEn)) : null;
  return {
    cod,
    auditoria: {
      ref: m.ref, estado: m.estado, registros: m.registros || 0,
      // `||`: una cuenta en la tabla sin nombre (Mario Patiño) trae '' y salía en blanco.
      nombre: nombres[cuenta] || cuenta, cuenta,
      hora: hora && hora !== '—' ? hora : null,
      asignadoEn: m.asignadoEn ?? null, validadoEn: m.validadoEn ?? null,
      numero: apertura?.numero ?? null, movimiento: apertura?.texto ?? cat,
      seccion: cat as SeccionPlanilla,
      tipo: tipoDeMovimiento(m.origin),
    },
  };
}

/**
 * Las auditorías de cada celda, una por una. Los mismos filtros que `auditoresPorCelda` —tienda,
 * sección y fecha del origen contra el día de la tienda—, pero sin juntar por cuenta.
 */
export function auditoriasPorCelda(
  crudos: readonly MovimientoOdoo[],
  nombres: Readonly<Record<string, string>>,
  diaPorTienda: ReadonlyMap<string, string>,
): Map<string, AuditoriaFila[]> {
  const out = new Map<string, AuditoriaFila[]>();
  for (const m of crudos) {
    const a = auditoriaDe(m, nombres);
    if (!a) continue;
    const suDia = diaPorTienda.get(a.cod);
    if (!suDia || (fechaDeOrigen(m.origin) ?? m.dia) !== suDia) continue;
    const { cod, auditoria } = a;
    const clave = claveCelda(cod, auditoria.seccion);
    const lista = out.get(clave) ?? [];
    lista.push(auditoria);
    out.set(clave, lista);
  }
  for (const lista of out.values()) lista.sort(porNumeroYHora);
  return out;
}

function porNumeroYHora(a: AuditoriaFila, b: AuditoriaFila): number {
  return (a.numero ?? Infinity) - (b.numero ?? Infinity)
    || String(a.asignadoEn ?? a.validadoEn ?? '').localeCompare(String(b.asignadoEn ?? b.validadoEn ?? ''));
}

/** Una fila de la celda: un movimiento y lo que lo auditó, o una auditoría sin movimiento al lado. */
export interface FilaDeCelda<M> {
  movimiento: M | null;
  auditorias: AuditoriaFila[];
}

/** Ver «CÓMO SE EMPAREJA» arriba. */
export function filasDeCelda<M extends { aperturaTexto?: string }>(
  movimientos: readonly M[],
  auditorias: readonly AuditoriaFila[],
): FilaDeCelda<M>[] {
  const filas: FilaDeCelda<M>[] = movimientos.map(movimiento => ({ movimiento, auditorias: [] }));
  const sueltas: AuditoriaFila[] = [];
  // 1. Por el número de la apertura.
  for (const a of auditorias) {
    const fila = a.numero == null ? undefined
      : filas.find(f => f.auditorias.length === 0 && numeroDeApertura(f.movimiento?.aperturaTexto) === a.numero);
    if (fila) fila.auditorias.push(a); else sueltas.push(a);
  }
  for (const a of sueltas) {
    // 3. Junto a otra de la misma cuenta, si la hay.
    const mismaCuenta = filas.find(f => f.auditorias.some(x => x.cuenta === a.cuenta));
    if (mismaCuenta) { mismaCuenta.auditorias.push(a); continue; }
    // 2. Con el primer movimiento que no tiene; si no queda ninguno, en una fila propia.
    const libre = filas.find(f => f.movimiento && f.auditorias.length === 0
      && (a.numero == null || numeroDeApertura(f.movimiento.aperturaTexto) == null));
    if (libre) libre.auditorias.push(a);
    else filas.push({ movimiento: null, auditorias: [a] });
  }
  return filas;
}

/** Cuántos movimientos tienen una auditoría ya validada: «auditadas 5 de 6». */
export function auditadas<M>(filas: readonly FilaDeCelda<M>[]): { auditadas: number; movimientos: number } {
  const conMov = filas.filter(f => f.movimiento);
  return {
    movimientos: conMov.length,
    auditadas: conMov.filter(f => f.auditorias.some(a => a.estado === 'done')).length,
  };
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** «jue 10/12» de una fecha `YYYY-MM-DD`, o la fecha tal cual si no es válida. */
export function diaCorto(fecha: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fecha ?? '').trim());
  if (!m) return String(fecha ?? '');
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return `${DIAS[new Date(Date.UTC(a, mes - 1, d)).getUTCDay()]} ${m[3]}/${m[2]}`;
}

/**
 * «vie 11/12» si una marca de Odoo cae otro día que el de la hoja, o `null` si es el mismo. Es lo
 * que dice que la auditoría de una apertura se hizo al día siguiente.
 */
export function diaSiDistinto(marcaOdoo: string | null | undefined, fechaHoja: string): string | null {
  const iso = odooDateToISO(marcaOdoo ?? null);
  if (!iso) return null;
  const dia = fechaChileDe(iso);
  if (!dia || dia === fechaHoja) return null;
  return diaCorto(dia);
}

/** Lo auditado hoy de movimientos de otro día, por tienda y día del origen. */
export interface AuditadoDeOtroDia {
  cod: string;
  /** El día de los movimientos (el del origen), `YYYY-MM-DD`. */
  dia: string;
  auditorias: AuditoriaFila[];
}

/**
 * Las auditorías hechas el día de la hoja sobre movimientos de un día ANTERIOR que no tienen celda
 * en esta hoja. «Hechas ese día» es validadas ese día o, si todavía no se validan, programadas ese
 * día: una sin validar también tiene que verse, porque falta.
 */
export function auditadoDeOtrosDias(
  crudos: readonly MovimientoOdoo[],
  nombres: Readonly<Record<string, string>>,
  fecha: string,
  diaPorTienda: ReadonlyMap<string, string>,
): AuditadoDeOtroDia[] {
  const grupos = new Map<string, AuditadoDeOtroDia>();
  const vistas = new Set<string>();
  for (const m of crudos) {
    const a = auditoriaDe(m, nombres);
    if (!a || vistas.has(a.auditoria.ref)) continue;
    const origen = fechaDeOrigen(m.origin);
    if (!origen || origen >= fecha || diaPorTienda.get(a.cod) === origen) continue;
    const hecha = m.validadoEn ?? m.programadoEn ?? null;
    if (!hecha || fechaChileDe(odooDateToISO(hecha) ?? '') !== fecha) continue;
    vistas.add(a.auditoria.ref);
    const clave = `${a.cod}|${origen}`;
    const g = grupos.get(clave) ?? { cod: a.cod, dia: origen, auditorias: [] };
    g.auditorias.push(a.auditoria);
    grupos.set(clave, g);
  }
  const orden = (s: SeccionPlanilla) => SECCIONES.indexOf(s);
  return [...grupos.values()]
    .map(g => ({ ...g, auditorias: g.auditorias.sort((x, y) => orden(x.seccion) - orden(y.seccion) || porNumeroYHora(x, y)) }))
    .sort((x, y) => x.dia.localeCompare(y.dia) || x.cod.localeCompare(y.cod));
}

/**
 * Lo corregido en «¿Quién auditó?» sobre las auditorías de la franja. La llave es la misma de
 * siempre —día, tienda, sección y cuenta—, con el día de los MOVIMIENTOS, que es con el que se
 * guardó la corrección en la hoja de ese día.
 */
export function conAuditadoCorregido(
  grupos: readonly AuditadoDeOtroDia[],
  correcciones: readonly CorreccionAuditor[],
): AuditadoDeOtroDia[] {
  const indice = indiceCorrecciones(correcciones);
  if (indice.size === 0) return [...grupos];
  return grupos.map(g => ({
    ...g,
    auditorias: g.auditorias.map(a => {
      const persona = correccionPara(indice, g.dia, g.cod, a.seccion, a.cuenta);
      if (!persona || persona.trim().toLowerCase() === a.nombre.trim().toLowerCase()) return a;
      return { ...a, nombre: persona, corregido: true, nombreOdoo: a.nombre };
    }),
  }));
}
