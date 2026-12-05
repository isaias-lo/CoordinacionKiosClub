// «¿Quién auditó?»: corregir en la Planilla la persona que auditó una celda. Módulo puro.
//
// ── POR QUÉ HACE FALTA ────────────────────────────────────────────────────────────────────────
//
// Odoo guarda la CUENTA con que se auditó, no la persona. El auditor que muestra la Planilla es el
// dueño de esa cuenta (`auditores.ts`). Cuando dos personas comparten una cuenta —el ejemplo del
// coordinador: se daña una pistola y Camilo Sanchez y Karla Solar auditan los dos con Pickers 17—,
// la mitad de las celdas sale a nombre de quien no auditó, y la columna K de la planilla de
// auditoría, que paga el bono de auditores, también.
//
// Mockup aprobado el 04/12/2026 (https://claude.ai/artifact/GKeQNYBvMiw4UCg5AmRwta): Mildred lo
// corrige en la Planilla MIENTRAS avanza el día, igual que se corrige quién pickeó, y «Registrar
// auditoría» escribe lo corregido al final del turno.
//
// ── UN DATO POR DÍA + TIENDA + SECCIÓN + CUENTA ───────────────────────────────────────────────
//
// No basta con tienda + sección: medido sobre 01/09 → 02/12/2026, de 1.629 celdas auditadas, 23
// las auditaron DOS cuentas distintas, y corregir una no puede cambiar la otra. Con la cuenta en la
// llave, en el ejemplo se cambia a Karla solo donde auditó ella y lo de Camilo queda igual. Las 128
// celdas con dos auditorías de la MISMA cuenta quedan con un solo dato: es la misma persona.
//
// El día es el de la TIENDA en la Planilla (el del origen de la auditoría), no el de hoy: es el que
// usa `auditoresPorCelda` para emparejar, y el mismo que mira el registro.

import { claveCelda, type AuditorCelda } from './auditores';
import { SECCIONES, type SeccionPlanilla } from './armarPlanilla';

/** Una corrección guardada (`auditoria_correcciones`). */
export interface CorreccionAuditor {
  fecha: string;
  cod: string;
  seccion: SeccionPlanilla;
  cuenta: string;
  /** La persona que auditó de verdad, como se ve en la app («Karla Solar»). */
  persona: string;
  cambiado_por?: string | null;
  updated_at?: string | null;
}

/** Sin tildes, en mayúscula y con espacios simples: así se comparan tienda, sección y cuenta. */
function norm(s: string | null | undefined): string {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}

/**
 * La llave de una corrección. Se compara normalizada porque los dos lados escriben distinto: la
 * Planilla trae «23PEÑ» y «Comida», el origen de la auditoría puede traer «COMIDA», y la cuenta
 * «control interno» existe en minúscula en Ajustes.
 */
export function claveCorreccion(fecha: string, cod: string, seccion: string, cuenta: string): string {
  return `${fecha}|${norm(cod).replace(/\s/g, '')}|${norm(seccion)}|${norm(cuenta)}`;
}

/** La persona corregida para una auditoría, o `null` si nadie la corrigió. */
export function correccionPara(
  indice: ReadonlyMap<string, string>, fecha: string, cod: string, seccion: string, cuenta: string,
): string | null {
  return indice.get(claveCorreccion(fecha, cod, seccion, cuenta)) ?? null;
}

/** Las correcciones indexadas por su llave. */
export function indiceCorrecciones(correcciones: readonly CorreccionAuditor[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of correcciones) {
    if (c.persona?.trim()) m.set(claveCorreccion(c.fecha, c.cod, c.seccion, c.cuenta), c.persona.trim());
  }
  return m;
}

/**
 * Los auditores de la Planilla con las correcciones aplicadas.
 *
 * `diaDe` dice el día de cada tienda (para una apertura no es el de hoy). Una corrección que nombra
 * al mismo dueño de la cuenta no marca nada: es lo mismo que no haberla hecho.
 */
export function conAuditoresCorregidos(
  auditores: ReadonlyMap<string, AuditorCelda[]>,
  correcciones: readonly CorreccionAuditor[],
  diaDe: (cod: string) => string,
): Map<string, AuditorCelda[]> {
  const indice = indiceCorrecciones(correcciones);
  if (indice.size === 0) return new Map(auditores);
  const out = new Map<string, AuditorCelda[]>();
  for (const [k, lista] of auditores) {
    const corte = k.lastIndexOf('|');
    const cod = k.slice(0, corte), seccion = k.slice(corte + 1);
    out.set(k, lista.map(a => {
      const persona = correccionPara(indice, diaDe(cod), cod, seccion, a.cuenta);
      if (!persona || norm(persona) === norm(a.nombre)) return a;
      return { ...a, nombre: persona, corregido: true, nombreOdoo: a.nombre };
    }));
  }
  return out;
}

/** Las celdas que auditó una cuenta, para «También en las otras N auditorías de esa cuenta». */
export function celdasDeLaCuenta(
  auditores: ReadonlyMap<string, AuditorCelda[]>, cuenta: string,
): Array<{ cod: string; seccion: SeccionPlanilla }> {
  const out: Array<{ cod: string; seccion: SeccionPlanilla }> = [];
  for (const [k, lista] of auditores) {
    if (!lista.some(a => norm(a.cuenta) === norm(cuenta))) continue;
    const corte = k.lastIndexOf('|');
    out.push({ cod: k.slice(0, corte), seccion: k.slice(corte + 1) as SeccionPlanilla });
  }
  return out;
}

/** Quienes auditaron en la Planilla, sin repetir: lo primero que ofrece el cuadro. */
export function auditaronEnElDia(
  auditores: ReadonlyMap<string, AuditorCelda[]>,
): Array<{ nombre: string; cuenta: string }> {
  const vistos = new Map<string, { nombre: string; cuenta: string }>();
  for (const lista of auditores.values()) {
    for (const a of lista) if (a.nombre.trim() && !vistos.has(norm(a.nombre))) vistos.set(norm(a.nombre), { nombre: a.nombre, cuenta: a.cuenta });
  }
  return [...vistos.values()].sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
}

const ES_SECCION = new Set<string>(SECCIONES);

/** Lo que guarda o borra un POST: una fila por celda. `persona: null` = volver a lo de Odoo. */
export interface CambioAuditor {
  fecha: string;
  cuenta: string;
  persona: string | null;
  celdas: Array<{ cod: string; seccion: SeccionPlanilla }>;
}

/** Valida el cuerpo del POST de `/api/planilla-auditor`. */
export function validarCambioAuditor(body: unknown):
  { ok: true; cambio: CambioAuditor } | { ok: false; motivo: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const fecha = String(b.fecha ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, motivo: 'Fecha inválida' };
  const cuenta = String(b.cuenta ?? '').trim();
  if (!cuenta) return { ok: false, motivo: 'Falta la cuenta' };
  const persona = b.persona == null ? null : String(b.persona).replace(/\s+/g, ' ').trim();
  if (persona !== null && (persona.length === 0 || persona.length > 80)) {
    return { ok: false, motivo: 'El nombre tiene que tener entre 1 y 80 letras' };
  }
  if (!Array.isArray(b.celdas) || b.celdas.length === 0) return { ok: false, motivo: 'No llegó ninguna celda' };
  // Tope: un día tiene ~30 tiendas × 4 secciones. Más que eso no es un día.
  if (b.celdas.length > 150) return { ok: false, motivo: 'Demasiadas celdas' };
  const celdas: CambioAuditor['celdas'] = [];
  for (const c of b.celdas as Array<Record<string, unknown>>) {
    const cod = String(c?.cod ?? '').trim();
    const seccion = String(c?.seccion ?? '');
    if (!cod || !ES_SECCION.has(seccion)) return { ok: false, motivo: 'Celda inválida' };
    if (!celdas.some(x => x.cod === cod && x.seccion === seccion)) celdas.push({ cod, seccion: seccion as SeccionPlanilla });
  }
  return { ok: true, cambio: { fecha, cuenta, persona, celdas } };
}

/** La llave de la celda en el mapa de auditores, reexportada para quien arma el pedido. */
export { claveCelda };
