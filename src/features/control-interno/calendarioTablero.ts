// El tablero del calendario en el computador: qué días se ven y cómo se pinta lo que se busca. Módulo puro:
// recibe el calendario y devuelve datos, sin red ni UI. Lo dibuja `CalendarioColumnas.tsx`; el teléfono tiene lo
// suyo en `calendarioMovil.ts`.
//
// Son ajustes que aprobó el coordinador el 27/12/2026 sobre la maqueta (v6, «A · El calendario en el computador
// también», https://claude.ai/artifact/49kRJmbKDKsdPxQaPnkrmq). El arrastre de tiendas, dentro de un día y
// entre días, no cambia.
//
// ── «OCULTAR DÍAS SIN TIENDAS» ────────────────────────────────────────────────────────────────
//
// El mismo interruptor del teléfono (`CLAVE_OCULTAR`) y la misma regla: un día sin tiendas en ninguna zona no
// ocupa columna. La semana del 28 al 31/12/2026 se trabajó de lunes a jueves, y el viernes vacío se comía una
// columna. Con una diferencia: un día que se vació en esta edición sigue a la vista hasta guardar. Si no, al
// quitar la última tienda del viernes, o al arrastrarla al jueves, la columna desaparecía bajo el mouse y no
// quedaba dónde devolverla.
//
// ── EL BUSCADOR TAMBIÉN MIRA ──────────────────────────────────────────────────────────────────
//
// Antes solo servía para agregar. Ahora lo que coincide se pinta de amarillo en el tablero y el resto se
// aclara, para ver de un vistazo en qué días sale una tienda. Coincide con la misma regla que la lista
// (`coincideTienda`). Si nada de lo que está a la vista coincide, no se aclara nada: un tablero todo gris no
// dice nada.

import { DIAS_SEMANA, totalDelDia } from './calendarioMovil';
import { coincideTienda, type CalGrupos } from './grupoCalendario';

/** De lunes a `cuantos` (el «Días», de 1 a 7). */
const hasta = (cuantos: number): string[] =>
  DIAS_SEMANA.slice(0, Math.min(7, Math.max(1, Math.round(cuantos) || 1)));

/**
 * Las columnas del tablero: de lunes a `cuantos`. Con `ocultar`, sin los días que no tienen tiendas en ninguna
 * zona, ni en lo que se está editando ni en lo guardado. Si no queda ninguno (un calendario vacío), no se oculta
 * nada: un tablero sin columnas no tiene dónde soltar ni qué mirar.
 */
export function diasDelTablero(
  local: CalGrupos, guardado: CalGrupos | null, cuantos: number, ocultar: boolean,
): string[] {
  const dias = hasta(cuantos);
  if (!ocultar) return dias;
  const conTiendas = dias.filter(d =>
    totalDelDia(local, d) > 0 || (!!guardado && totalDelDia(guardado, d) > 0));
  return conTiendas.length > 0 ? conTiendas : dias;
}

/** Los días que el interruptor deja afuera, para decirlo al lado: «VIE, SÁB sin tiendas». */
export function diasOcultos(
  local: CalGrupos, guardado: CalGrupos | null, cuantos: number, ocultar: boolean,
): string[] {
  const visibles = new Set(diasDelTablero(local, guardado, cuantos, ocultar));
  return hasta(cuantos).filter(d => !visibles.has(d));
}

export interface BusquedaEnTablero {
  /** Las tiendas a la vista que coinciden. */
  coinciden: Set<string>;
  /** Aclarar el resto: solo si algo a la vista coincide. */
  aclarar: boolean;
}

/** Cuáles de las tiendas a la vista coinciden con lo buscado. */
export function busquedaEnTablero(
  q: string, aLaVista: Iterable<string>, nombre: (cod: string) => string,
): BusquedaEnTablero {
  const coinciden = new Set<string>();
  if (q.trim()) for (const cod of aLaVista) if (coincideTienda(q, cod, nombre(cod))) coinciden.add(cod);
  return { coinciden, aclarar: coinciden.size > 0 };
}

export type MarcaDeBusqueda = 'resaltada' | 'aclarada' | null;

/** Cómo se pinta una tienda del tablero: en amarillo si coincide, aclarada si es otra la que coincide. */
export function marcaEnTablero(cod: string, b: BusquedaEnTablero): MarcaDeBusqueda {
  if (b.coinciden.has(cod)) return 'resaltada';
  return b.aclarar ? 'aclarada' : null;
}
