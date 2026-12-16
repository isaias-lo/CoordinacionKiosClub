// Despacho unificado (1 dic 2026): Seco, Congelados y 2ª vuelta viven en UNA pestaña.
//
// Antes eran tres pestañas, pero las tres dibujan el mismo tablero (`ManualDispatch`) con tres
// diferencias: la unidad (Congelados se mide en bultos), los camiones y cierres de cada uno, y el
// día de origen de la 2ª vuelta. Isaias pidió juntarlas porque «repiten casi los mismos procesos».
//
// Solo se junta la NAVEGACIÓN. El estado sigue separado a propósito —cada tablero con su selección
// de camiones, sus asignaciones y sus cierres—: una patente puede llevar seco y congelado el mismo
// día, y cerrarla en uno no puede darla por cerrada en el otro (ver RutasScreen, «Set aparte, clave
// aparte»). Por eso los modos internos siguen siendo 'drag' / 'cong' / 'v2'.

export type TipoDespacho = 'drag' | 'cong' | 'v2';

export const TIPOS_DESPACHO: { id: TipoDespacho; texto: string; color: string }[] = [
  { id: 'drag', texto: 'Seco',       color: '#1B2A6B' },
  { id: 'cong', texto: 'Congelados', color: '#0E7490' },
  { id: 'v2',   texto: '2ª vuelta',  color: '#5B21B6' },
];

/** ¿Este modo es uno de los tableros de la pestaña Despacho? ('man' es el Manual de Seco). */
export function esDespacho(modo: string): modo is TipoDespacho | 'man' {
  return modo === 'drag' || modo === 'cong' || modo === 'v2' || modo === 'man';
}

/** La pestaña de arriba que va subrayada para este modo. */
export function pestanaDe(modo: string): string {
  return esDespacho(modo) ? 'drag' : modo;
}

/**
 * A dónde lleva tocar una pestaña. Tocar «Despacho» estando afuera vuelve al último tablero que se
 * usó (quien arma Congelados no quiere caer en Seco cada vez que vuelve de Flota); estando adentro
 * no cambia nada.
 */
export function destinoPestana(pestana: string, modoActual: string, ultimoTipo: TipoDespacho): string {
  if (pestana !== 'drag') return pestana;
  if (esDespacho(modoActual)) return modoActual;
  return ultimoTipo;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * La línea chica bajo cada tipo en el selector: lo que todavía falta asignar ahí.
 * - Seco: las tiendas listas sin camión, y aparte las que siguen en Bodega.
 * - Congelados: las tiendas sin furgón (todas están listas: aparecen recién registradas).
 * - 2ª vuelta: las pendientes de días anteriores, de todas las fechas.
 */
export function detalleTipo(
  tipo: TipoDespacho,
  r: { sinCamion: number; enBodega?: number; pendientes?: number },
): string {
  if (tipo === 'v2') {
    const n = r.pendientes ?? 0;
    return n > 0 ? plural(n, 'pendiente', 'pendientes') : 'sin pendientes';
  }
  const partes: string[] = [];
  if (r.sinCamion > 0) partes.push(plural(r.sinCamion, 'lista', 'listas'));
  if ((r.enBodega ?? 0) > 0) partes.push(`${r.enBodega} en Bodega`);
  if (partes.length === 0) return 'todo asignado';
  return partes.join(' · ');
}
