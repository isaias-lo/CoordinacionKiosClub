// El aviso «sin tanda»: «Colación» o la ×, en este equipo. Módulo puro.
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// El aviso «sin tanda» (`alertasDePicking.ts`) no puede saber que alguien salió: el 28/12/2026 Cristian Flores
// (Pickers 16, Chocolates) se fue a una cita médica, y como en Chocolates seguía habiendo trabajo por asignar, la
// franja lo dejó en rojo hasta el final del turno.
//
// Primero se hizo un menú con «No vuelve hoy / Vuelve a las…» y un motivo, guardado en Supabase (#962). El mismo
// día, antes de crear la tabla, el coordinador eligió algo más simple: la idea es solo que el aviso no incomode. Una
// × al lado del nombre lo sacaba del aviso en ESTE equipo y lo dejaba en «Quitados del aviso» (#963).
//
// ── COLACIÓN O × (28/12/2026, tarde) ──────────────────────────────────────────────────────────
//
// Esa lista se llenaba con todos: a las 14:53 tenía quince nombres. Maqueta aprobada con sus cuatro recomendaciones
// (https://claude.ai/artifact/V1FJ24i8YarPy6EfnuG7vq):
//   · la × lo saca sin dejarlo en ninguna lista (la pantalla ofrece «Deshacer» unos segundos, por si fue sin querer);
//   · «Colación» lo pasa a «En colación», la única lista que queda;
//   · si a la hora de marcarla sigue sin tanda, vuelve al aviso: la colación medida dura 59 minutos;
//   · todo en este equipo, sin Supabase.
//
// ── CUÁNDO VUELVE ─────────────────────────────────────────────────────────────────────────────
//
// Se guarda la cuenta y `desde`: la última validación que mostraba el aviso al marcarlo. Si la cuenta valida algo
// después, volvió a trabajar, y si más tarde queda otra vez sin tanda el aviso la retoma sola, se haya marcado con la
// × o con «Colación». Al día siguiente se parte de cero: cada día tiene su clave, y las de otros días se borran.
//
// No toca ningún número: el aviso no lo lee Estadísticas, ni el respaldo, ni el bono.

import type { AlertasDePicking, SinTanda } from './alertasDePicking';

/** `quitado` = la ×: sale sin dejar lista. `colacion` = pasa a «En colación». */
export type Motivo = 'quitado' | 'colacion';

export interface Quitado {
  cuenta: string;
  /** La última validación que mostraba el aviso al marcarlo, en milisegundos. */
  desde: number;
  /** Lo guardado antes de que existiera «Colación» no lo trae: era una ×. */
  motivo: Motivo;
  /** Cuándo se marcó, en milisegundos. La colación vuelve a avisar `ESPERA_COLACION_MS` después. */
  marcadoEn: number;
}

/** Una persona en colación que sigue sin tanda, con la hora a la que vuelve al aviso si no toma una. */
export interface EnColacion extends SinTanda {
  vuelveEn: number;
}

/** Cuánto espera «En colación» antes de volver al aviso: una hora (decisión del 28/12/2026). */
export const ESPERA_COLACION_MS = 60 * 60_000;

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
      if (typeof q?.cuenta !== 'string' || !q.cuenta || typeof q.desde !== 'number' || !Number.isFinite(q.desde)) return [];
      const motivo: Motivo = q.motivo === 'colacion' ? 'colacion' : 'quitado';
      const marcadoEn = typeof q.marcadoEn === 'number' && Number.isFinite(q.marcadoEn) ? q.marcadoEn : q.desde;
      return [{ cuenta: q.cuenta, desde: q.desde, motivo, marcadoEn }];
    });
  } catch {
    return [];
  }
}

/** Marca una cuenta: reemplaza lo que hubiera de esa cuenta (una colación pasa a × y al revés). */
function marcar(lista: readonly Quitado[], s: Pick<SinTanda, 'cuenta' | 'validadaEn'>, motivo: Motivo, ahora: number): Quitado[] {
  return [...lista.filter(q => q.cuenta !== s.cuenta), { cuenta: s.cuenta, desde: s.validadaEn, motivo, marcadoEn: ahora }];
}

/** La ×: lo saca del aviso sin dejarlo en ninguna lista. */
export const quitar = (lista: readonly Quitado[], s: Pick<SinTanda, 'cuenta' | 'validadaEn'>, ahora: number) =>
  marcar(lista, s, 'quitado', ahora);

/** «Colación»: lo pasa a «En colación» por una hora. */
export const aColacion = (lista: readonly Quitado[], s: Pick<SinTanda, 'cuenta' | 'validadaEn'>, ahora: number) =>
  marcar(lista, s, 'colacion', ahora);

/** «Volver a avisar» y «Deshacer»: la cuenta vuelve al aviso. */
export function devolver(lista: readonly Quitado[], cuenta: string): Quitado[] {
  return lista.filter(q => q.cuenta !== cuenta);
}

/**
 * Los avisos «sin tanda» sin los marcados, y los que están en colación. Las tandas de 2 h 30 no cambian. `ahora` es el
 * reloj de la Planilla, en milisegundos.
 */
export function aplicarQuitados(alertas: AlertasDePicking, lista: readonly Quitado[], ahora: number): {
  alertas: AlertasDePicking; enColacion: EnColacion[];
} {
  const sinTanda: SinTanda[] = [];
  const enColacion: EnColacion[] = [];
  for (const s of alertas.sinTanda) {
    const q = lista.find(x => x.cuenta === s.cuenta);
    // Sin marca, o validó algo después de marcarlo: volvió, y este es otro hueco.
    if (!q || s.validadaEn > q.desde) { sinTanda.push(s); continue; }
    if (q.motivo === 'quitado') continue;
    const vuelveEn = q.marcadoEn + ESPERA_COLACION_MS;
    // Pasó la hora y sigue sin tanda: vuelve al aviso.
    if (ahora >= vuelveEn) sinTanda.push(s); else enColacion.push({ ...s, vuelveEn });
  }
  return { alertas: { ...alertas, sinTanda }, enColacion };
}
