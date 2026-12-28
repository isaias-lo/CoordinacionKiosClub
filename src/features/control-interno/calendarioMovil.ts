// El calendario en el teléfono: un día a la vez. Módulo puro: recibe el calendario y devuelve datos, sin red
// ni UI. Lo dibuja `components/CalendarioMovil.tsx`.
//
// ── POR QUÉ UN DÍA A LA VEZ ───────────────────────────────────────────────────────────────────
//
// En el teléfono el tablero del computador no cabe: columnas de 118 px (entran dos días y medio), seis
// pestañas partidas en varias líneas y media pantalla de controles antes de la primera tienda. Un día a lo
// ancho, con código y nombre, se lee entero; la semana se recorre con la barra de días. Es el Diseño 1 de la
// maqueta, aprobado por el coordinador el 27/12/2026 (https://claude.ai/artifact/49kRJmbKDKsdPxQaPnkrmq).
//
// ── LA BARRA DE DÍAS ──────────────────────────────────────────────────────────────────────────
//
// Es el mismo «Días» del computador (`cal_visible_count`, de 1 a 7 desde el lunes) más «Ocultar días sin
// tiendas», que el coordinador eligió: un día sin ninguna tienda en ninguna zona no sale. La semana del 28 al
// 31/12/2026 se trabajó de lunes a jueves, y la barra mostraba lo mismo sin tocar nada.
//
// ── EL BUSCADOR ───────────────────────────────────────────────────────────────────────────────
//
// Mirando un día a la vez no se sabe qué otros días sale una tienda. Lo pidió el coordinador el 27/12: escribir
// «CFL» y ver en qué días sale y en qué lugar, y que tocar un día lleve ahí.

import type { CalGrupos } from './grupoCalendario';

export const DIAS_SEMANA = ['LU', 'MA', 'MI', 'JU', 'VI', 'SA', 'DO'];
export type GrupoTienda = 'rm' | 'costa' | 'fal';
export const GRUPOS_TIENDA: GrupoTienda[] = ['rm', 'costa', 'fal'];

const NOMBRE_DIA: Record<string, string> = {
  LU: 'lunes', MA: 'martes', MI: 'miércoles', JU: 'jueves', VI: 'viernes', SA: 'sábado', DO: 'domingo',
};
/** «lunes», «miércoles»… El código tal cual si no es un día. */
export const nombreDelDia = (dia: string): string => NOMBRE_DIA[dia] ?? dia;

const deLa = (cal: CalGrupos, dia: string, g: GrupoTienda): string[] => cal[dia]?.[g] ?? [];
const copia = (cal: CalGrupos): CalGrupos => JSON.parse(JSON.stringify(cal));
function conDia(cal: CalGrupos, dia: string): void {
  if (!cal[dia]) cal[dia] = { rm: [], costa: [], fal: [] };
  for (const g of GRUPOS_TIENDA) if (!cal[dia][g]) cal[dia][g] = [];
}

/** Las tiendas de un día, en las tres zonas. */
export function totalDelDia(cal: CalGrupos, dia: string): number {
  return GRUPOS_TIENDA.reduce((t, g) => t + deLa(cal, dia, g).length, 0);
}

/** Los días de la barra: de lunes a `cuantos` (el «Días» del computador), sin los vacíos si se pidió. */
export function diasDeLaBarra(cal: CalGrupos, cuantos: number, ocultarVacios: boolean): string[] {
  const n = Math.min(7, Math.max(1, Math.round(cuantos) || 1));
  return DIAS_SEMANA.slice(0, n).filter(d => !ocultarVacios || totalDelDia(cal, d) > 0);
}

/** «Ocultar días sin tiendas», guardado en cada equipo como el «Días» (`cal_visible_count`). La misma llave en el
 *  teléfono y en el computador (`calendarioTablero.ts`): es un solo interruptor. */
export const CLAVE_OCULTAR = 'cal_ocultar_vacios';
/** Cuánto dura «Deshacer» después de quitar una tienda, en el teléfono y en el computador. */
export const DESHACER_MS = 6000;

/** La barra con un día de más: el que se abrió desde el buscador aunque «Días» u «Ocultar» lo dejen afuera. */
export function barraConElegido(barra: readonly string[], elegido: string): string[] {
  if (barra.includes(elegido)) return [...barra];
  return DIAS_SEMANA.filter(d => barra.includes(d) || d === elegido);
}

/** El día de al lado en la barra, al deslizar. En la punta se queda donde está. */
export function diaVecino(barra: readonly string[], actual: string, paso: 1 | -1): string {
  const i = barra.indexOf(actual);
  if (i < 0) return barra[0] ?? actual;
  return barra[Math.min(barra.length - 1, Math.max(0, i + paso))];
}

/** «Lunes a jueves»: lo que muestra la barra con ese «Días». */
export function rangoDeDias(cuantos: number): string {
  const n = Math.min(7, Math.max(1, Math.round(cuantos) || 1));
  if (n === 1) return 'Solo lunes';
  if (n === 2) return 'Lunes y martes';
  return `Lunes a ${nombreDelDia(DIAS_SEMANA[n - 1])}`;
}

/** Quita la tienda del lugar `idx`. Devuelve el calendario nuevo y la tienda quitada, para «Deshacer». */
export function quitarTienda(cal: CalGrupos, dia: string, grupo: GrupoTienda, idx: number):
  { cal: CalGrupos; quitada: string | null } {
  if (idx < 0 || idx >= deLa(cal, dia, grupo).length) return { cal, quitada: null };
  const nuevo = copia(cal);
  const [quitada] = nuevo[dia][grupo].splice(idx, 1);
  return { cal: nuevo, quitada };
}

/** «Deshacer»: la vuelve a poner donde estaba, o al final si la lista quedó más corta. Nunca la duplica. */
export function devolverTienda(cal: CalGrupos, dia: string, grupo: GrupoTienda, idx: number, cod: string): CalGrupos {
  if (deLa(cal, dia, grupo).includes(cod)) return cal;
  const nuevo = copia(cal);
  conDia(nuevo, dia);
  const lista = nuevo[dia][grupo];
  lista.splice(Math.min(Math.max(0, idx), lista.length), 0, cod);
  return nuevo;
}

/** La agrega al final del día y la zona, si no estaba. */
export function agregarAlFinal(cal: CalGrupos, dia: string, grupo: GrupoTienda, cod: string): CalGrupos {
  if (deLa(cal, dia, grupo).includes(cod)) return cal;
  const nuevo = copia(cal);
  conDia(nuevo, dia);
  nuevo[dia][grupo].push(cod);
  return nuevo;
}

export interface DiaDeTienda { dia: string; grupo: GrupoTienda; /** 1 = la primera del día. */ puesto: number }

/** En qué días sale una tienda, en qué zona y en qué lugar. */
export function diasDeTienda(cal: CalGrupos, cod: string): DiaDeTienda[] {
  const dias: DiaDeTienda[] = [];
  for (const dia of DIAS_SEMANA) {
    for (const g of GRUPOS_TIENDA) {
      const i = deLa(cal, dia, g).indexOf(cod);
      if (i >= 0) { dias.push({ dia, grupo: g, puesto: i + 1 }); break; }
    }
  }
  return dias;
}

/** «Sale 4 días: lunes, miércoles, viernes y sábado», o «No sale en esta semana». */
export function textoDiasDeTienda(dias: readonly { dia: string }[]): string {
  if (dias.length === 0) return 'No sale en esta semana';
  const n = dias.map(d => nombreDelDia(d.dia));
  const lista = n.length === 1 ? n[0] : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`;
  return `Sale ${dias.length} ${dias.length === 1 ? 'día' : 'días'}: ${lista}`;
}
