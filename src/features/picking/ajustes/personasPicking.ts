// Quién más usa cada pistola y la gente de apoyo de otras áreas. Módulo puro: lo usan la pestaña
// «Pickers y apoyos» de Ajustes y `/api/pickers-personas`, para que las dos validen igual.
//
// ── POR QUÉ UNA LISTA Y NO TEXTO LIBRE ────────────────────────────────────────────────────────
//
// La Planilla ya decidió esto. El comentario de `PlanillaTab.tsx` dice: «La lista de personas para
// elegir sale de Config · Pickers: escribir libre dejaría entrar dos grafías del mismo nombre, y
// después esos dos no se pueden sumar en ninguna métrica». Las etiquetas de Picking, que sí se
// escriben libres, lo confirman. Medido el 01/12/2026:
//
//     Manuel Castillo .... «MANUEL CASTILLO (APOYO)» · «MANUEL CASTILLO APOYO)» · «MANUEL CASTILLO»
//     Johan Cáceres ...... «JOHAN CACERES (APOYO)» · «JOHAN CACERES» · «JOHAN APOYO ETIQUETADO» (24/11)
//     Joshua Ortiz ....... «JOSHUA ORTIZ (APOYO)» · «JOSHUA ORTIZ»
//
// Así que la regla sigue y se amplía: el texto libre solo sirve para AGREGAR a alguien, y antes de
// agregarlo `personasParecidas` revisa que no sea alguien que ya está, con otra grafía. La marca
// «(Apoyo)» no se escribe: la pone `nombreEnEtiqueta` a partir del dato.
//
// ── DUEÑOS Y PERSONAS SIN CUENTA ──────────────────────────────────────────────────────────────
//
// Los dueños siguen en `picker_canonical_names` (cuenta → persona). Acá viven solo las personas sin
// cuenta propia (`personas_picking`) y qué personas usan cada cuenta además de su dueño
// (`cuenta_personas`). Para elegir se juntan las dos listas: ver `elegibles`.

import { claveDeCuenta } from '../seguimiento/nombreDeCuenta';

/**
 * Las áreas con que nació la lista (02/12/2026). Hasta correr `sql/2026-12-19_areas_apoyo.sql`, la
 * regla de la base (`personas_picking_area_check`) solo acepta estas: es la lista que se ofrece
 * mientras la tabla `areas_apoyo` no exista.
 */
export const AREAS_SIN_TABLA = ['Web', 'Etiquetado', 'Inventario', 'Control interno', 'Otra'] as const;

/** Las que trae la tabla `areas_apoyo` al crearse: las de antes y Movimiento interno (19/12/2026). */
export const AREAS_BASE = ['Web', 'Etiquetado', 'Inventario', 'Control interno', 'Movimiento interno', 'Otra'] as const;

/** Un área de apoyo. Desde el 19/12/2026 se pueden crear en Ajustes, así que es texto. Ver `areasApoyo.ts`. */
export type AreaApoyo = string;

/** Una fila de `personas_picking`. */
export interface PersonaPicking {
  id: number;
  nombre: string;
  clave: string;
  apoyo: boolean;
  area: AreaApoyo | null;
  activo: boolean;
}

/** Una fila de `cuenta_personas`: esta persona usa esta cuenta además de su dueño. */
export interface VinculoCuenta {
  /** `claveDeCuenta`: «control interno», aunque Odoo diga «Control Interno». */
  cuenta: string;
  /** `claveDeNombre` de la persona. */
  persona: string;
  origen: 'manual' | 'aprendido';
  /** `YYYY-MM-DD`. Lo llena el paso 3, cuando se elige a la persona en Picking o en la Planilla. */
  ultimoUso: string | null;
}

/** Alguien que se puede elegir: un dueño de cuenta o una persona sin cuenta. */
export interface Elegible {
  clave: string;
  nombre: string;
  apoyo: boolean;
  area: AreaApoyo | null;
  /** Las cuentas de las que es dueño (`claveDeCuenta`). Vacío para una persona sin cuenta. */
  duenoDe: string[];
  /** El id en `personas_picking`; `null` para un dueño. */
  id: number | null;
}

/** «  Simón   Sabathier » → «simon sabathier». Es lo que se compara, nunca lo que se muestra. */
export function claveDeNombre(nombre: string): string {
  return (nombre ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Las palabras que se escriben a mano junto al nombre y no son parte de él: «apoyo» y el área. Salen
 * de las áreas BASE y no de las que se creen después: esta función no tiene la lista de la base, y
 * un área nueva escrita junto a un nombre solo deja de sacarse, no rompe nada.
 */
const MARCAS = new Set(['apoyo', ...AREAS_BASE.flatMap(a => claveDeNombre(a).split(' '))]);
const PUNTUACION = /[()[\]{}.,;:/\\_-]+/g;

/** Las palabras de un nombre escrito a mano, sin marcas ni puntuación, con su grafía original. */
function palabrasSinMarcas(texto: string): string[] {
  return (texto ?? '').replace(PUNTUACION, ' ').split(/\s+/)
    .filter(p => p && !MARCAS.has(claveDeNombre(p)));
}

/** La clave de lo que se escribió a mano: «MANUEL CASTILLO APOYO)» → «manuel castillo». */
export function claveSinMarcas(texto: string): string {
  return claveDeNombre(palabrasSinMarcas(texto).join(' '));
}

/**
 * El nombre que se guarda: sin marcas, con espacios simples, y si vino TODO EN MAYÚSCULAS —como se
 * escriben las etiquetas— en mayúscula inicial. «MANUEL CASTILLO (APOYO)» → «Manuel Castillo».
 */
export function nombreLimpio(texto: string): string {
  const palabras = palabrasSinMarcas(texto);
  const todoMayusculas = palabras.length > 0 && palabras.every(p => p === p.toUpperCase());
  return palabras
    .map(p => (todoMayusculas ? p.charAt(0) + p.slice(1).toLowerCase() : p))
    .join(' ');
}

/** Cómo sale en la etiqueta, en Bodega y en la Planilla: «Manuel Castillo (Apoyo)». */
export function nombreEnEtiqueta(p: { nombre: string; apoyo: boolean }): string {
  return p.apoyo ? `${p.nombre} (Apoyo)` : p.nombre;
}

/**
 * Todos los que se pueden elegir: los dueños de `picker_canonical_names` y las personas activas
 * sin cuenta. Una persona dueña de dos cuentas sale una vez. Ordenados por nombre.
 */
export function elegibles(
  duenos: Readonly<Record<string, string>>,
  personas: readonly PersonaPicking[],
): Elegible[] {
  const porClave = new Map<string, Elegible>();
  for (const [cuenta, nombre] of Object.entries(duenos)) {
    const clave = claveDeNombre(nombre);
    if (!clave) continue;               // una pistola sin nombre no es una persona
    const e = porClave.get(clave);
    if (e) e.duenoDe.push(claveDeCuenta(cuenta));
    else porClave.set(clave, { clave, nombre: nombre.trim(), apoyo: false, area: null,
                               duenoDe: [claveDeCuenta(cuenta)], id: null });
  }
  for (const p of personas) {
    if (!p.activo || porClave.has(p.clave)) continue;
    porClave.set(p.clave, { clave: p.clave, nombre: p.nombre, apoyo: p.apoyo, area: p.area,
                            duenoDe: [], id: p.id });
  }
  return [...porClave.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/**
 * ¿Lo escrito es alguien que ya está? `igual` si la clave limpia coincide; `parecidas` si una
 * contiene todas las palabras de la otra: así «Johan» encuentra a «Johan Cáceres», y «Diego»
 * encuentra a los dos Diegos en vez de elegir uno al azar.
 */
export function personasParecidas(
  texto: string, lista: readonly Elegible[],
): { igual: Elegible | null; parecidas: Elegible[] } {
  const clave = claveSinMarcas(texto);
  if (!clave) return { igual: null, parecidas: [] };
  const igual = lista.find(e => e.clave === clave) ?? null;
  const mias = clave.split(' ');
  const parecidas = lista.filter(e => {
    if (e === igual) return false;
    const suyas = e.clave.split(' ');
    return mias.every(p => suyas.includes(p)) || suyas.every(p => mias.includes(p));
  });
  return { igual, parecidas };
}

export type ValidacionPersona =
  | { ok: true; nombre: string; clave: string; parecidas: Elegible[] }
  | { ok: false; motivo: string; igual?: Elegible };

/**
 * ¿Se puede agregar a esta persona? Con una igual, no: se ofrece la que está. Con parecidas, sí,
 * pero la pantalla las muestra antes: puede ser la misma con otra grafía o alguien distinto.
 */
export function validarPersonaNueva(texto: string, lista: readonly Elegible[]): ValidacionPersona {
  const nombre = nombreLimpio(texto);
  if (claveDeNombre(nombre).replace(/ /g, '').length < 3) {
    return { ok: false, motivo: 'Escribe el nombre y el apellido.' };
  }
  const { igual, parecidas } = personasParecidas(nombre, lista);
  if (igual) return { ok: false, motivo: `Ya está en la lista: ${igual.nombre}.`, igual };
  return { ok: true, nombre, clave: claveDeNombre(nombre), parecidas };
}

/** Las personas que usan una cuenta además de su dueño, para los chips. Ordenadas por nombre. */
export function personasDeCuenta(
  cuenta: string, vinculos: readonly VinculoCuenta[], lista: readonly Elegible[],
): Array<Elegible & { origen: VinculoCuenta['origen']; ultimoUso: string | null }> {
  const c = claveDeCuenta(cuenta);
  const porClave = new Map(lista.map(e => [e.clave, e]));
  return vinculos
    .filter(v => v.cuenta === c)
    .map(v => {
      const e = porClave.get(v.persona);
      // Una clave que ya no está en la lista —el dueño de otra cuenta cambió de nombre— se muestra
      // igual, para poder quitarla. Esconderla dejaría un vínculo que nadie ve.
      const base: Elegible = e ?? { clave: v.persona, nombre: titulo(v.persona), apoyo: false,
                                    area: null, duenoDe: [], id: null };
      return { ...base, origen: v.origen, ultimoUso: v.ultimoUso };
    })
    .filter(p => !p.duenoDe.includes(c))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Para «+ Persona» de una cuenta: todos menos su dueño y quienes ya la usan. */
export function candidatasParaCuenta(
  cuenta: string, vinculos: readonly VinculoCuenta[], lista: readonly Elegible[],
): Elegible[] {
  const c = claveDeCuenta(cuenta);
  const ya = new Set(vinculos.filter(v => v.cuenta === c).map(v => v.persona));
  return lista.filter(e => !e.duenoDe.includes(c) && !ya.has(e.clave));
}

/** El último día en que alguien usó una cuenta prestada. `null` si todavía no hay registro. */
export function ultimoUsoDe(clave: string, vinculos: readonly VinculoCuenta[]): string | null {
  let ultimo: string | null = null;
  for (const v of vinculos) {
    if (v.persona === clave && v.ultimoUso && (!ultimo || v.ultimoUso > ultimo)) ultimo = v.ultimoUso;
  }
  return ultimo;
}

// ── EL SELECTOR DE PICKING Y DE LA PLANILLA ─────────────────────────────────────────────────

/**
 * La persona que dice una etiqueta. Sirve para lo que eligió el selector («Manuel Castillo
 * (Apoyo)») y también para lo escrito a mano antes de que existiera («MANUEL CASTILLO APOYO)»):
 * las dos dan la misma clave. `null` si no es nadie de la lista —«Marjorie Arriagada y Steven»—.
 */
export function personaDeEtiqueta(texto: string, lista: readonly Elegible[]): Elegible | null {
  const clave = claveSinMarcas(texto);
  return clave ? lista.find(e => e.clave === clave) ?? null : null;
}

/** ¿Esta persona es la dueña de esta cuenta? Elegir al dueño no enseña nada: ya se sabe. */
export function esDuenoDe(cuenta: string, clave: string, lista: readonly Elegible[]): boolean {
  const c = claveDeCuenta(cuenta);
  return lista.some(e => e.clave === clave && e.duenoDe.includes(c));
}

/**
 * Lo que el selector ofrece primero para una cuenta: su dueño y quienes la usan, el que la usó
 * más reciente arriba. El resto se busca. Así, en una cuenta prestada, la persona de hoy suele
 * estar a un toque.
 */
export function opcionesDeCuenta(
  cuenta: string, vinculos: readonly VinculoCuenta[], lista: readonly Elegible[],
): { dueno: Elegible | null; usan: ReturnType<typeof personasDeCuenta> } {
  const c = claveDeCuenta(cuenta);
  const dueno = lista.find(e => e.duenoDe.includes(c)) ?? null;
  const usan = personasDeCuenta(cuenta, vinculos, lista)
    .sort((a, b) => (b.ultimoUso ?? '').localeCompare(a.ultimoUso ?? '') || a.nombre.localeCompare(b.nombre, 'es'));
  return { dueno, usan };
}

/**
 * El buscador: cada palabra escrita tiene que ser el comienzo de alguna palabra del nombre, sin
 * importar tildes ni mayúsculas. «man cas» encuentra a Manuel Castillo; «tillo» no.
 */
export function filtrarPersonas(texto: string, lista: readonly Elegible[]): Elegible[] {
  const buscadas = claveDeNombre(texto).split(' ').filter(Boolean);
  if (buscadas.length === 0) return [...lista];
  return lista.filter(e => {
    const suyas = e.clave.split(' ');
    return buscadas.every(b => suyas.some(s => s.startsWith(b)));
  });
}

/** «manuel castillo» → «Manuel Castillo». Solo para mostrar una clave que perdió su persona. */
function titulo(clave: string): string {
  return clave.replace(/(^|\s)\S/g, ch => ch.toUpperCase());
}

/** Lo mínimo entre dos pedidos de la lista al volver a la pestaña. */
export const RECARGA_MINIMA_MS = 15_000;

/**
 * ¿Hay que volver a pedir la lista al volver a la pestaña? Sí, si pasó el mínimo desde el último
 * pedido: `focus` y `visibilitychange` llegan juntos, y quien cambia de ventana seguido no tiene por
 * qué pedirla cada vez. Abrir el cuadro o el selector la pide siempre, sin este mínimo.
 */
export function debeRecargar(ultimoMs: number, ahoraMs: number, minimoMs = RECARGA_MINIMA_MS): boolean {
  return ahoraMs - ultimoMs >= minimoMs;
}

// ── CORREGIR EL NOMBRE DE UNA PERSONA (17/12/2026) ────────────────────────────────────────────
//
// Pedido del coordinador: poder arreglar un nombre mal escrito («valeria vergara» en minúscula,
// «Maria Camila» sin apellido) sin borrar y volver a agregar. Borrar y agregar dejaba la historia
// partida: «Steven Plaza» quedó dado de baja con sus tarjetas del 14 y 15/12, y «Stiven Plaza» empezó
// de cero. Al corregir se cambia también lo ya anotado con ese nombre —tarjetas de Picking y
// pallets—, así Estadísticas no lo cuenta como dos personas. Mockup aprobado: sección 13.

/**
 * ¿Se puede corregir el nombre de esta persona a lo escrito? Las mismas reglas que al agregar, sin
 * contarla a ella misma: «valeria vergara» → «Valeria Vergara» es la misma clave y se acepta.
 */
export function validarRenombre(
  texto: string, persona: Pick<Elegible, 'clave' | 'nombre'>, lista: readonly Elegible[],
): ValidacionPersona {
  const nombre = nombreLimpio(texto);
  if (claveDeNombre(nombre).replace(/ /g, '').length < 3) {
    return { ok: false, motivo: 'Escribe el nombre y el apellido.' };
  }
  if (nombre === persona.nombre) return { ok: false, motivo: 'Es el mismo nombre.' };
  const otras = lista.filter(e => e.clave !== persona.clave);
  const { igual, parecidas } = personasParecidas(nombre, otras);
  if (igual) return { ok: false, motivo: `Ya está en la lista: ${igual.nombre}.`, igual };
  return { ok: true, nombre, clave: claveDeNombre(nombre), parecidas };
}

/**
 * La etiqueta de una tarjeta o un pallet con el nombre corregido, o `null` si no es de esta persona.
 *
 * Compara el nombre COMPLETO, sin la marca «(Apoyo)» ni el área: «Valeria vergara» y «valeria vergara
 * (Apoyo)» son de «valeria vergara»; «Marcelo Vergara» no, aunque tenga la misma palabra. La marca se
 * conserva: si la etiqueta decía «(Apoyo)», la nueva también.
 */
export function etiquetaRenombrada(etiqueta: string, claveVieja: string, nombreNuevo: string): string | null {
  const t = String(etiqueta ?? '');
  if (!claveVieja || claveSinMarcas(t) !== claveVieja) return null;
  return /\bapoyo\b/i.test(t) ? `${nombreNuevo} (Apoyo)` : nombreNuevo;
}

/** La palabra más larga de una clave: con ella se buscan en la base las etiquetas que la contienen. */
export function palabraParaBuscar(clave: string): string {
  return String(clave ?? '').split(' ').reduce((a, b) => (b.length > a.length ? b : a), '');
}

const VOCALES: Record<string, string> = { a: '[aáàâä]', e: '[eéèêë]', i: '[iíìîï]', o: '[oóòôö]', u: '[uúùûü]', n: '[nñ]' };

/**
 * Una expresión regular que encuentra la palabra con o sin tildes: «caceres» → «c[aá…]c[eé…]r[eé…]s».
 * Postgres compara `~*` sin distinguir mayúsculas, pero sí tildes, y las etiquetas se escribieron a
 * mano: «Johan Cáceres» tiene que salir buscando «caceres».
 */
export function patronDePalabra(palabra: string): string {
  return [...claveDeNombre(palabra)].map(c => VOCALES[c] ?? c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('');
}

/** «3 tarjetas de Picking y 1 pallet»; vacío si no hay nada. */
function cuantoAnotado(tarjetas: number, pallets: number): string {
  const partes: string[] = [];
  if (tarjetas > 0) partes.push(`${tarjetas} ${tarjetas === 1 ? 'tarjeta' : 'tarjetas'} de Picking`);
  if (pallets > 0) partes.push(`${pallets} ${pallets === 1 ? 'pallet' : 'pallets'}`);
  return partes.join(' y ');
}

/** «2026-12-17» → «17/12». */
const diaCorto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Lo que se avisa al abrir la corrección: cuánto de lo ya anotado lleva ese nombre y de cuándo.
 * `null` mientras se cuenta.
 */
export function textoLoAnotado(c: {
  tarjetas: number; pallets: number; desde?: string | null; hasta?: string | null;
} | null): string {
  if (!c) return 'Contando lo ya anotado con este nombre…';
  const cuanto = cuantoAnotado(c.tarjetas, c.pallets);
  if (!cuanto) return 'Todavía no hay nada anotado con este nombre.';
  const cuando = c.desde && c.hasta
    ? (c.desde === c.hasta ? ` del ${diaCorto(c.desde)}` : ` del ${diaCorto(c.desde)} al ${diaCorto(c.hasta)}`)
    : '';
  return `Se corrige también en lo ya anotado: ${cuanto}${cuando}.`;
}

/** Lo que se dice al guardar: «También se corrigió en 3 tarjetas de Picking y 1 pallet.», o nada. */
export function textoCorregido(tarjetas: number, pallets: number): string {
  const cuanto = cuantoAnotado(tarjetas, pallets);
  return cuanto ? `También se corrigió en ${cuanto}.` : '';
}
