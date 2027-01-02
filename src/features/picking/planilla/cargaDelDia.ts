// Lo que la Planilla tiene cargado de UN día: qué se guarda cuando llega una respuesta, qué se
// conserva cuando una lectura falla y cuándo no se puede registrar. Puro y testeable: sin red ni UI.
//
// ── POR QUÉ EXISTE (31/12/2026) ───────────────────────────────────────────────────────────────
//
// Cada dato del día vivía suelto en la pantalla, sin decir de qué día era, y eso dejaba tres huecos:
//
//   1. Una respuesta lenta del día anterior llegaba después de cambiar de día y pisaba lo del nuevo.
//      La guarda que había (`const vivo = true`) nunca era falsa.
//   2. Al cambiar de día, los movimientos y los nombres del anterior seguían a la vista bajo la fecha
//      nueva hasta que llegaba la respuesta.
//   3. Si no llegaban los nombres, la Planilla mostraba al dueño de la cuenta SIN DECIRLO, y se podía
//      registrar en olas. Un nombre ya escrito en esa hoja no se vuelve a pisar: el bono de ese
//      trabajo quedaba en otra persona.
//
// Ahora lo cargado lleva su día (`fecha`) y se lee solo a través de `loDeEseDia`: lo de otro día no se
// puede mostrar. Con eso, un refresco que falla CONSERVA lo último bueno del mismo día —antes vaciaba
// los nombres para no mezclar días— y deja anotado qué faltó.

import type { MovimientoOdoo } from './desdeOdoo';
import type { FilaGuardada } from './conCorrecciones';
import type { FilaNombreDePicking } from './nombreDePicking';
import type { SeccionCorreccion } from './correccionPicker';

/** Las lecturas de las que sale el NOMBRE de cada celda. */
export type LecturaDeNombres = 'picking' | 'correcciones' | 'duenos' | 'personas';

export interface CargaDelDia {
  fecha: string;
  /** `null` = de este día todavía no llegó nada de Odoo. Un día sin movimientos es `[]`. */
  movimientos: MovimientoOdoo[] | null;
  auditorias: MovimientoOdoo[];
  guardados: FilaGuardada[];
  nombresPicking: FilaNombreDePicking[];
  /** Las lecturas de nombres que no llegaron en la ÚLTIMA carga. */
  fallidas: LecturaDeNombres[];
  /** Por qué no llegaron los movimientos en la última carga, o `null` si llegaron. */
  errorOdoo: string | null;
  /** De cuándo son los movimientos que se ven. No se mueve con una carga que falló. */
  actualizado: Date | null;
}

/** Lo que trajo una carga. `null` en un campo = esa lectura falló. */
export interface LoQueLlego {
  movimientos: MovimientoOdoo[] | null;
  errorOdoo: string | null;
  auditorias: MovimientoOdoo[] | null;
  guardados: FilaGuardada[] | null;
  nombresPicking: FilaNombreDePicking[] | null;
  /** Si llegó `picker_canonical_names`. No es de un día, así que se guarda aparte. */
  llegaronDuenos: boolean;
}

/** Lo que lleva su fecha —lo cargado, la lista de tiendas, un cuadro abierto—, solo si es de ese día. */
export function loDeEseDia<T extends { fecha: string }>(carga: T | null, fecha: string): T | null {
  return carga?.fecha === fecha ? carga : null;
}

// ── La lista de tiendas del día ───────────────────────────────────────────────────────────────
//
// Es la que decide qué movimientos entran a la hoja. Al pasar de un día pasado a otro quedaba la del anterior, sin
// decir de cuál era, y «Registrar en olas» mandaba la fecha del 29 con las tiendas del 30 (31/12/2026).

/** `error` = se pidió y no llegó: la que se ve puede no ser la del día. */
export type EstadoTiendas = 'cargando' | 'lista' | 'error';

/** Las tiendas de un día pasado. */
export interface TiendasDeUnDia {
  fecha: string;
  /** Las tiendas con carga con que se armó, o `null` si salió de la foto del día, que no depende de ellas. */
  carga: string | null;
  cods: string[];
}

/** ¿Ya está la lista de ese día pasado? Una armada antes de que llegara Odoo no tiene las tiendas de adelanto. */
export function estadoDeDiaPasado(lista: TiendasDeUnDia | null, fecha: string, carga: string): EstadoTiendas {
  const suya = loDeEseDia(lista, fecha);
  return suya && (suya.carga === null || suya.carga === carga) ? 'lista' : 'cargando';
}

/** Por qué todavía no hay hoja que registrar, bajar ni imprimir, o `null` si está la lista de tiendas. */
export function porQueFaltanTiendas(estado: EstadoTiendas): string | null {
  if (estado === 'lista') return null;
  if (estado === 'cargando') return 'Todavía no llega la lista de tiendas de este día.';
  return 'No se pudo leer el calendario: las tiendas que ves pueden no ser las de hoy. '
    + 'Toca «Actualizar» antes de registrar, bajar o imprimir.';
}

/** Lo que queda después de una carga: lo nuevo y, donde falló, lo último bueno de ESE día y de ninguno más. */
export function conLoQueLlego(previa: CargaDelDia | null, fecha: string, r: LoQueLlego, ahora: Date): CargaDelDia {
  const antes = loDeEseDia(previa, fecha);
  const fallidas: LecturaDeNombres[] = [];
  if (!r.nombresPicking) fallidas.push('picking');
  if (!r.guardados) fallidas.push('correcciones');
  if (!r.llegaronDuenos) fallidas.push('duenos');
  return {
    fecha,
    movimientos: r.movimientos ?? antes?.movimientos ?? null,
    auditorias: r.auditorias ?? antes?.auditorias ?? [],
    guardados: r.guardados ?? antes?.guardados ?? [],
    nombresPicking: r.nombresPicking ?? antes?.nombresPicking ?? [],
    fallidas,
    errorOdoo: r.movimientos ? null : (r.errorOdoo ?? 'No se supo el motivo.'),
    actualizado: r.movimientos ? ahora : antes?.actualizado ?? null,
  };
}

/**
 * Los turnos de una carga que se puede pedir de nuevo antes de que termine la anterior. Cada pedido
 * saca un turno; el turno dice si sigue siendo el último. Solo el último puede tocar la pantalla.
 */
export function crearTurnos(): () => () => boolean {
  let ultimo = 0;
  return () => {
    const mio = ++ultimo;
    return () => mio === ultimo;
  };
}

// ── Leer las respuestas ───────────────────────────────────────────────────────────────────────

/** Una respuesta ya leída. `null` = no hubo respuesta: sin red. `json` es `null` si no era JSON. */
export type Respuesta = { ok: boolean; status: number; json: Record<string, unknown> | null } | null;

/** Las filas de una respuesta, o `null` si falló. Una respuesta buena sin filas es `[]`, no una falla. */
export function filasDe<T>(r: Respuesta, campo: string): T[] | null {
  const filas = r?.ok ? r.json?.[campo] : null;
  return Array.isArray(filas) ? filas as T[] : null;
}

/** Las correcciones de `/api/planilla-picker`, normalizadas, o `null` si no llegaron. */
export function correccionesDe(r: Respuesta): FilaGuardada[] | null {
  return filasDe<Record<string, unknown>>(r, 'filas')?.map((f): FilaGuardada => ({
    id: Number(f.id),
    ref: f.ref ? String(f.ref) : null,
    cod: String(f.cod ?? ''),
    seccion: String(f.seccion ?? '') as SeccionCorreccion,
    registrosOdoo: f.registros_odoo == null ? null : Number(f.registros_odoo),
    pickerOdoo: f.picker_odoo == null ? null : String(f.picker_odoo),
    asignadoEn: f.asignado_en == null ? null : String(f.asignado_en),
    registros: f.registros == null ? null : Number(f.registros),
    picker: f.picker == null ? null : String(f.picker),
  })) ?? null;
}

const LARGO_MOTIVO = 200;

/**
 * Por qué no llegó el día de Odoo, en una frase. Manda lo que dijo el servidor: `/api/odoo` explica en
 * `error` tanto una falla como el interruptor del administrador (que contesta 200, con `disabled`).
 */
export function motivoDeOdoo(r: Respuesta): string {
  if (!r) return 'No hay conexión con el servidor.';
  const dicho = typeof r.json?.error === 'string' ? r.json.error.trim().replace(/\s+/g, ' ') : '';
  if (dicho) {
    const corto = dicho.length > LARGO_MOTIVO ? `${dicho.slice(0, LARGO_MOTIVO)}…` : dicho;
    return /[.…!?]$/.test(corto) ? corto : `${corto}.`;
  }
  return r.ok ? 'La respuesta llegó incompleta.' : `El servidor respondió con un error (${r.status}).`;
}

// ── Cuándo no se puede registrar ──────────────────────────────────────────────────────────────

/**
 * ¿Falló la última lectura de «Pickers y apoyos»? Mientras se reintenta (`cargando`, con el error
 * todavía puesto) sigue contando como falla: si no, el aviso se apagaba antes de saber si llegó.
 * `faltaSql` no es una falla de red: esa lista no existe ahí y la Planilla ya funcionaba sin ella.
 */
export function fallaronLasPersonas(lista: { estado: string; error: string | null } | null): boolean {
  return !!lista && !!lista.error && lista.estado !== 'listo' && lista.estado !== 'faltaSql';
}

/**
 * ¿Todavía no llega «Pickers y apoyos» por primera vez? Sin ella, un nombre sale como se escribió en la tarjeta o
 * con el dueño de siempre de la cuenta, y así quedaría en olas. Una falla la dice `fallaronLasPersonas`.
 */
export function personasPorLlegar(lista: { estado: string; error: string | null; cargadaEn: number | null } | null): boolean {
  return !!lista && lista.cargadaEn === null && lista.estado !== 'faltaSql' && !fallaronLasPersonas(lista);
}

export const ESPERANDO_PERSONAS = 'Todavía no llega la lista de «Pickers y apoyos»: los nombres pueden cambiar. '
  + 'Espera a que llegue para registrar.';

const QUE_FALTO: Record<LecturaDeNombres, string> = {
  picking: 'los nombres anotados en Picking',
  correcciones: 'los nombres corregidos en la Planilla',
  duenos: 'los dueños de las cuentas',
  personas: 'los nombres de «Pickers y apoyos»',
};

/** El aviso de que faltan nombres, o `null` si llegaron todos. */
export function avisoDeNombres(fallidas: readonly LecturaDeNombres[]): string | null {
  if (!fallidas.length) return null;
  const partes = fallidas.map(f => QUE_FALTO[f]);
  const lista = partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} ni ${partes[partes.length - 1]}`;
  // Sin los dueños, lo que aparece ni siquiera es una persona: es la cuenta («Pickers 8»).
  const loQueSeVe = fallidas.includes('duenos') ? 'el nombre de la cuenta o su dueño' : 'el dueño de la cuenta';
  return `No llegaron ${lista}: lo que ves puede ser ${loQueSeVe}. Toca «Actualizar» antes de registrar.`;
}

/**
 * Por qué NO se puede registrar en olas ahora, o `null` si se puede. Vale para abrir la vista previa
 * y para confirmar: con el cuadro abierto sigue corriendo el refresco, y a medianoche cambia el día.
 */
export function porQueNoRegistrar(x: {
  hayDia: boolean;
  tiendas: EstadoTiendas;
  /** «Pickers y apoyos» no ha llegado nunca. Ver `personasPorLlegar`. */
  faltanPersonas: boolean;
  fallidas: readonly LecturaDeNombres[];
  /** El día de la vista previa abierta y el que está en pantalla. Confirmar manda lo de la pantalla. */
  diaDelCuadro?: string | null;
  fecha: string;
}): string | null {
  if (x.diaDelCuadro && x.diaDelCuadro !== x.fecha) {
    return 'Cambió el día mientras este cuadro estaba abierto. Ciérralo y vuelve a revisar antes de registrar.';
  }
  if (!x.hayDia) return 'Todavía no llega el día de Odoo.';
  return porQueFaltanTiendas(x.tiendas) ?? avisoDeNombres(x.fallidas) ?? (x.faltanPersonas ? ESPERANDO_PERSONAS : null);
}
