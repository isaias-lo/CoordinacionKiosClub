// Buscar una tienda escribiendo, en vez de bajar por una lista de 70. Mockup aprobado «7 · Nueva
// solicitud: buscar la tienda» (09/12/2026): en la primera prueba en vivo Jesús quería escribir «LP»
// y llegar a Luis Pasteur, y el selector solo dejaba recorrer la lista.

import type { TiendaMant } from '../tipos';

/** Hasta cuántas tiendas se muestran como botones, sin buscador (un supervisor tiene 1 a 3). */
export const TIENDAS_COMO_BOTONES = 6;

/** Cuántos resultados se listan; si hay más, se pide seguir escribiendo. */
export const MAX_RESULTADOS = 8;

/** Sin tildes, sin mayúsculas y la Ñ como N: «Peñalolén» se encuentra escribiendo «penalolen». */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function palabras(texto: string): string[] {
  return normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean);
}

/** «Isabel la Católica» → «ilc». */
export function iniciales(nombre: string): string {
  return palabras(nombre).map(p => p[0]).join('');
}

/**
 * Qué tan bien calza una tienda con lo escrito; menor es mejor y `null` es que no calza.
 *
 * El código va primero: «LP» trae Luis Pasteur (05LP) antes que Los Pablos, que también tiene las
 * iniciales L·P.
 */
function puntaje(t: TiendaMant, q: string): number | null {
  const codigo = normalizar(t.codigo);
  const nombre = normalizar(t.nombre);
  if (codigo === q) return 0;
  if (codigo.includes(q)) return 1;
  if (nombre.startsWith(q)) return 2;
  if (palabras(t.nombre).some(p => p.startsWith(q))) return 3;
  if (iniciales(t.nombre).startsWith(q)) return 4;
  if (nombre.includes(q)) return 5;
  return null;
}

/** Las tiendas que calzan, la mejor primero; a igual puntaje, por nombre. Sin texto, ninguna. */
export function buscarTiendas(tiendas: readonly TiendaMant[], texto: string): TiendaMant[] {
  const q = normalizar(texto);
  if (!q) return [];
  return tiendas
    .map(t => ({ t, p: puntaje(t, q) }))
    .filter((x): x is { t: TiendaMant; p: number } => x.p !== null)
    .sort((a, b) => a.p - b.p || a.t.nombre.localeCompare(b.t.nombre, 'es'))
    .map(x => x.t);
}
