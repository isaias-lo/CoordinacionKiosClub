// Quitar a alguien del aviso «sin tanda» con una ×, en este equipo. Módulo puro.
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// El aviso «sin tanda» (`alertasDePicking.ts`) no puede saber que alguien salió: el 28/12/2026 Cristian Flores
// (Pickers 16, Chocolates) se fue a una cita médica, y como en Chocolates seguía habiendo trabajo por asignar, la
// franja lo dejó en rojo hasta el final del turno.
//
// Primero se hizo un menú con «No vuelve hoy / Vuelve a las…» y un motivo, guardado en Supabase (#962). El mismo
// día, antes de crear la tabla, el coordinador eligió algo más simple: la idea es solo que el aviso no incomode. Una
// × al lado del nombre lo saca del aviso en ESTE equipo, sin motivo, sin tabla y sin registro en «Control». Cada
// equipo lo quita por su lado.
//
// ── CUÁNDO VUELVE ─────────────────────────────────────────────────────────────────────────────
//
// Se guarda la cuenta y `desde`: la última validación que mostraba el aviso al quitarlo. Si la cuenta valida algo
// después, volvió a trabajar, y si más tarde queda otra vez sin tanda el aviso la retoma sola. Al día siguiente se
// parte de cero: cada día tiene su clave, y las de otros días se borran.
//
// No toca ningún número: el aviso no lo lee Estadísticas, ni el respaldo, ni el bono.

import type { AlertasDePicking, SinTanda } from './alertasDePicking';

export interface Quitado {
  cuenta: string;
  /** La última validación que mostraba el aviso al quitarlo, en milisegundos. */
  desde: number;
}

const PREFIJO = 'planilla_sin_aviso_';

/** La clave del día en el almacenamiento del navegador. */
export const claveQuitados = (fecha: string) => `${PREFIJO}${fecha}`;

/** Las claves de otros días, para borrarlas. */
export const clavesViejas = (claves: readonly string[], fecha: string) =>
  claves.filter(k => k.startsWith(PREFIJO) && k !== claveQuitados(fecha));

/** Lo guardado → lista. Cualquier cosa rara (vacío, JSON roto, datos sueltos) es una lista vacía. */
export function leerQuitados(guardado: string | null): Quitado[] {
  if (!guardado) return [];
  try {
    const datos: unknown = JSON.parse(guardado);
    if (!Array.isArray(datos)) return [];
    return datos.flatMap(d => {
      const q = d as Partial<Quitado>;
      return typeof q?.cuenta === 'string' && q.cuenta && typeof q.desde === 'number' && Number.isFinite(q.desde)
        ? [{ cuenta: q.cuenta, desde: q.desde }] : [];
    });
  } catch {
    return [];
  }
}

/** Quitar una cuenta del aviso: reemplaza lo que hubiera de esa cuenta. */
export function quitar(lista: readonly Quitado[], s: Pick<SinTanda, 'cuenta' | 'validadaEn'>): Quitado[] {
  return [...lista.filter(q => q.cuenta !== s.cuenta), { cuenta: s.cuenta, desde: s.validadaEn }];
}

/** «Volver a avisar». */
export function devolver(lista: readonly Quitado[], cuenta: string): Quitado[] {
  return lista.filter(q => q.cuenta !== cuenta);
}

/** Los avisos «sin tanda» sin los quitados, y los quitados que siguen sin tanda. Las tandas de 2 h 30 no cambian. */
export function aplicarQuitados(alertas: AlertasDePicking, lista: readonly Quitado[]): { alertas: AlertasDePicking; fuera: SinTanda[] } {
  const sinTanda: SinTanda[] = [];
  const fuera: SinTanda[] = [];
  for (const s of alertas.sinTanda) {
    const q = lista.find(x => x.cuenta === s.cuenta);
    // Validó algo después de quitarlo: volvió, y este es otro hueco.
    if (q && s.validadaEn <= q.desde) fuera.push(s); else sinTanda.push(s);
  }
  return { alertas: { ...alertas, sinTanda }, fuera };
}
