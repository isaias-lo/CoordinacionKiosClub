// La pestaña de Picking en la dirección (`?pestana=planilla`), y qué panel se ve al abrir en el teléfono. Puro y
// testeable.
//
// ── EL MARCADOR ABRÍA EN SECO DICIENDO «PLANILLA» (30/12/2026) ─────────────────────────────────
//
// Picking guarda dos cosas por separado: la PESTAÑA, recordada en el equipo (`usePestanaRecordada('picking_tab')`), y
// en el teléfono QUÉ PANEL se ve —la lista de tiendas o el contenido—, que no se recordaba y arrancaba siempre en la
// lista. Al abrir desde un marcador volvía la pestaña (el título decía «Planilla» y abajo quedaba marcado «Más»), pero
// el panel era la lista de tiendas de hoy, la de Seco. Había que tocar Más › Planilla para verla.
//
// Ahora, al abrir, el panel sigue la misma regla que la barra de abajo (`irAPestanaTelefono`): la lista de tiendas
// solo en Seco y Congelados sin ninguna elegida; las demás pestañas, directo su contenido.
//
// ── EL ENLACE FIJO ────────────────────────────────────────────────────────────────────────────
//
// `/picking?pestana=planilla` abre siempre la Planilla, aunque la última vez se haya estado en otra pestaña, y la
// dirección se mantiene al día al cambiar de pestaña: un marcador o un ícono de la pantalla de inicio guardado desde
// cualquier pantalla abre en esa misma. Los nombres son los rótulos del menú, sin tildes: más fáciles de escribir que
// las claves internas (la de la Planilla es «hoja», ver `pestanas.ts`).

import type { PestanaPicking } from './pestanas';
import { usaSelectorDeTiendas } from '../selectorTiendas';

/** El nombre en la dirección de cada pestaña: el rótulo del menú, en minúsculas y sin tildes. */
const NOMBRE: Record<PestanaPicking, string> = {
  monitoreo: 'seco', congelados: 'congelados', actividad: 'actividad', hoja: 'planilla',
  historial: 'historial', estadisticas: 'estadisticas', configuracion: 'configuracion', calendario: 'calendario',
};

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** El nombre que va en `?pestana=`. */
export function nombreEnUrl(tab: PestanaPicking): string {
  return NOMBRE[tab];
}

/**
 * La pestaña que pide la dirección, o `null` si no pide ninguna o pide una que no existe. Acepta tildes y mayúsculas
 * («Estadísticas») y también la clave interna de la Planilla («hoja»).
 */
export function pestanaDesdeUrl(search: string | null | undefined): PestanaPicking | null {
  let valor: string | null = null;
  try { valor = new URLSearchParams(search ?? '').get('pestana'); } catch { return null; }
  if (!valor) return null;
  const v = sinTildes(valor);
  for (const [tab, nombre] of Object.entries(NOMBRE) as Array<[PestanaPicking, string]>) {
    if (v === nombre || v === tab) return tab;
  }
  return null;
}

/** La dirección de ahora con `?pestana=` puesta, sin tocar lo demás. */
export function urlConPestana(href: string, tab: PestanaPicking): string {
  const url = new URL(href);
  url.searchParams.set('pestana', nombreEnUrl(tab));
  return url.pathname + url.search + url.hash;
}

/** Qué panel se ve en el teléfono al abrir una pestaña: la misma regla que la barra de abajo. */
export function panelAlAbrir(tab: PestanaPicking, tiendasElegidas: number): 'stores' | 'planilla' {
  return usaSelectorDeTiendas(tab) && tiendasElegidas === 0 ? 'stores' : 'planilla';
}
