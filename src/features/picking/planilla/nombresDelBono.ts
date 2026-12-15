// Los nombres de la hoja «Bono Picking», tal como están escritos. Módulo puro: sin red ni UI.
//
// ── EL BONO SUMA POR NOMBRE, Y UN ESPACIO LO ROMPE ────────────────────────────────────────────
//
// Cada fila de «Bono Picking» suma con `SUMIFS('Tiempo Picking'!F:F; 'Tiempo Picking'!D:D; A6; …)`,
// y la columna D de «Tiempo Picking» es el nombre que el registro escribe en PICKING!F. SUMIFS no
// distingue mayúsculas, pero un espacio de más o de menos —o una tilde— hace que la fila no sume, y
// no da ningún error. Cinco filas del bono terminan en espacio: «Cristian Morales », «CRISTOBAL
// LABRA », «Jhon Negrette », «Javiera Gonzalez » y «Ariana Nikol Velazco ».
//
// Pasó. El 20/11/2026 se editó en Ajustes el nombre de olas de Pickers 5 y se guardó recortado (lo
// recortan la pantalla y la API). Desde el 23/11 el registro lo escribió SIN el espacio final que su
// fila del bono tiene: medido sobre 01/11 → 01/12/2026, 20 movimientos que esa fila no suma.
//
// ── POR ESO SE ESCRIBE EL DE LA FILA ──────────────────────────────────────────────────────────
//
// Al registrar, si nuestro nombre difiere del de una fila del bono solo en mayúsculas, espacios o
// tildes, se escribe EL DE LA FILA. Y si no está en ninguna, se avisa: lo que se registre a ese
// nombre no va a sumar. No depende de que el dato guardado esté bien escrito.

import type { Aviso } from './registroOlas';

/** La clave para comparar dos grafías del mismo nombre: sin tildes, en minúscula, espacios simples. */
function clave(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Los encabezados que abren un bloque de nombres: « Pickers» (con espacio adelante) y «Nombre». */
const ENCABEZADOS = new Set(['pickers', 'nombre']);

/**
 * Los nombres de las filas del bono, con sus espacios, de la columna A de la hoja.
 *
 * La hoja tiene dos bloques —el principal y «Congelados- Chocolate»—, cada uno entre su encabezado
 * y su fila TOTAL. Se toman los DOS: medir contra el primero solo hizo creer el 20/11 que faltaban
 * cuatro personas que estaban en el segundo (ver la nota del 21/11 en la memoria del proyecto).
 */
export function nombresDelBono(columnaA: ReadonlyArray<unknown>): string[] {
  const out: string[] = [];
  let enBloque = false;
  for (const fila of columnaA) {
    const celda = String((Array.isArray(fila) ? fila[0] : fila) ?? '');
    const k = clave(celda);
    if (ENCABEZADOS.has(k)) { enBloque = true; continue; }
    if (k.startsWith('total')) { enBloque = false; continue; }
    if (enBloque && k && !out.includes(celda)) out.push(celda);
  }
  return out;
}

/** El nombre con que escribir a alguien, y si está en alguna fila del bono. */
export interface ComoEnElBono {
  nombre: string;
  /** `false` = ninguna fila lo suma. Sin la lista del bono no se puede saber, y se da por bueno. */
  enBono: boolean;
}

/**
 * El nombre EXACTO de la fila del bono que corresponde a `nombre`.
 *
 * Primero igual salvo mayúsculas (eso SUMIFS ya lo perdona); si no, igual salvo espacios y tildes,
 * pero solo si es UNA fila: con dos parecidas no se elige. Sin la lista —no se pudo leer la hoja—
 * se devuelve el nuestro y no se avisa nada, que es como funcionaba antes.
 */
export function comoEnElBono(nombre: string, nombresBono: readonly string[]): ComoEnElBono {
  if (nombresBono.length === 0) return { nombre, enBono: true };
  const igual = nombresBono.find(b => b.toLowerCase() === nombre.toLowerCase());
  if (igual !== undefined) return { nombre: igual, enBono: true };
  const k = clave(nombre);
  const parecidas = nombresBono.filter(b => clave(b) === k);
  if (parecidas.length === 1) return { nombre: parecidas[0], enBono: true };
  return { nombre, enBono: false };
}

/**
 * El mapa persona → nombre de olas con cada nombre llevado al de su fila del bono, y los que no
 * están en ninguna fila. `exentos` son los que se sabe que no van en el bono —los apoyos, decidido
 * el 01/12/2026—: esos se escriben igual y no se avisan, porque ahí no sumar es lo esperado.
 */
export function nombresParaElBono(
  porPersona: ReadonlyMap<string, string>,
  nombresBono: readonly string[],
  exentos: ReadonlySet<string>,
): { porPersona: Map<string, string>; fuera: Set<string> } {
  const out = new Map<string, string>();
  const fuera = new Set<string>();
  for (const [persona, olas] of porPersona) {
    const c = comoEnElBono(olas, nombresBono);
    out.set(persona, c.nombre);
    if (!c.enBono && !exentos.has(olas.trim())) fuera.add(c.nombre);
  }
  return { porPersona: out, fuera };
}

/** Un aviso por cada nombre que el registro va a escribir y que ninguna fila del bono suma. */
export function avisosFueraDelBono(
  escrituras: ReadonlyArray<{ columna: string; valor: string }>,
  fuera: ReadonlySet<string>,
): Aviso[] {
  const nombres = [...new Set(escrituras.filter(e => e.columna === 'F' && fuera.has(e.valor)).map(e => e.valor))];
  return nombres.map(n => ({
    tipo: 'no-esta-en-bono' as const,
    detalle: `«${n}» no está en ninguna fila de «Bono Picking»: lo que se registre a ese nombre no va a sumar ` +
             'en el bono. Hay que escribirlo igual que en esa hoja, o pedir que lo agreguen.',
  }));
}
