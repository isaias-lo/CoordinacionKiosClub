// En qué columna de la Planilla va cada Agregado, Extra y Solicitud. Módulo puro.
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// Hasta el 16/12/2026 iban todos juntos en una franja bajo su tienda, a la izquierda. El
// coordinador pidió verlos «en donde corresponda»: el agregado de Chocolates de 42ANP, en la
// columna de Chocolates de 42ANP (sección 11 del mockup). La franja además iba DEBAJO de su tienda,
// y la de 41ANA quedaba pegada arriba de 42ANP: se leía como de 42ANP.
//
// ── DE DÓNDE SALE LA SECCIÓN, EN ESTE ORDEN ───────────────────────────────────────────────────
//
//   1. La que ya trae el extra: «Abastecimiento Extra Comida» (`ExtraPlanilla.seccion`).
//   2. La palabra en el origen: «Agregado CHEAF ASEO», «Solicitudes Tiendas hogar», «Agregado FC
//      CHOCOLATES». Lo escribió quien creó el movimiento, así que manda sobre los productos.
//   3. Merry Candy y el Calendario de Adviento van a Chocolates: es la regla con la que
//      `extrasPlanilla.ts` ya les da la especialidad Chocolates.
//   4. La sección de la MAYORÍA de sus productos, por su categoría en Odoo (la calcula el
//      servidor: ver `seccionProductos`). Así caen las Sandalias y el Bodyboard en Hogar.
//   5. Ninguna: va en la línea «Sin sección» de su tienda.
//
// Medido del 17/11 al 16/12/2026 sobre los 254 agregados y solicitudes con tanda: 248 caen en una
// columna. Los 6 restantes son cintas de empaque, displays y una activación, cuya categoría es
// «X Activos de Uso Kios»: no son de ninguna sección.
//
// Esto decide SOLO dónde se dibuja. La sección con que se guarda una corrección sigue siendo
// `seccionDeCorreccion` —la del origen o el tipo—: cambiarla movería lo que ya está guardado.

import { SECCIONES, type SeccionPlanilla } from './armarPlanilla';

/**
 * La sección de cada categoría de Odoo, por su segundo nivel («All / Limpieza y Aseo / …»).
 *
 * Medido del 01 al 16/12/2026 sobre lo NORMAL (150 movimientos de cada sección, 33.306 líneas):
 * cada categoría va a la sección donde cae la mayoría de sus líneas. La más pareja es «Salud y
 * Cuidado Personal» (75% Hogar); las demás pasan del 80%, salvo «Mascotas» (70% Hogar).
 *
 * «Dulces y Chocolates» se reparte: 62% Comida y 38% Chocolates. Ahí decide el TERCER nivel: la
 * subcategoría «Chocolates» es de Chocolates y el resto, de Comida (ver `seccionDeCategoria`).
 */
const POR_CATEGORIA: Readonly<Record<string, SeccionPlanilla>> = {
  'Despensa': 'Comida',
  'Líquidos y Bebidas': 'Comida',
  'Snacks y Frutos Secos': 'Comida',
  'Desayuno': 'Comida',
  'Dulces y Chocolates': 'Comida',
  'Limpieza y Aseo': 'Aseo',
  'Hogar': 'Hogar',
  'Vestuario y Accesorios': 'Hogar',
  'Deporte y Outdoor': 'Hogar',
  'Jardín y Terraza': 'Hogar',
  'Mascotas': 'Hogar',
  'Salud y Cuidado Personal': 'Hogar',
};

/** «All / Dulces y Chocolates / Chocolates» → `Chocolates`. Una categoría que no se conoce → `null`. */
export function seccionDeCategoria(categoria: string): SeccionPlanilla | null {
  const partes = String(categoria ?? '').split('/').map(p => p.trim());
  if (partes[1] === 'Dulces y Chocolates' && partes[2] === 'Chocolates') return 'Chocolates';
  return POR_CATEGORIA[partes[1] ?? ''] ?? null;
}

/**
 * La sección de la mayoría de los productos de un movimiento: una categoría por línea. Las que no
 * se conocen no votan. Un empate se rompe por el orden de la Planilla (Comida, Aseo, Hogar,
 * Chocolates), para que el resultado no dependa del orden en que llegan las líneas.
 */
export function seccionPorProductos(categorias: readonly string[]): SeccionPlanilla | null {
  const votos = new Map<SeccionPlanilla, number>();
  for (const c of categorias) {
    const s = seccionDeCategoria(c);
    if (s) votos.set(s, (votos.get(s) ?? 0) + 1);
  }
  let mejor: SeccionPlanilla | null = null;
  for (const s of SECCIONES) {
    const n = votos.get(s) ?? 0;
    if (n > 0 && (mejor === null || n > (votos.get(mejor) ?? 0))) mejor = s;
  }
  return mejor;
}

const PALABRA = /\b(comida|aseo|hogar|chocolates?)\b/i;

/** La sección escrita en el origen: «Agregado CHEAF ASEO 08RNC» → `Aseo`. */
export function seccionEnElOrigen(origin: string): SeccionPlanilla | null {
  const m = PALABRA.exec(String(origin ?? ''));
  if (!m) return null;
  const p = m[1].toLowerCase();
  if (p.startsWith('chocolate')) return 'Chocolates';
  return (p.charAt(0).toUpperCase() + p.slice(1)) as SeccionPlanilla;
}

/** Lo de otras áreas y Congelados no se muestra en la Planilla: no vale la pena preguntar por sus productos. */
const NO_SE_MUESTRA = /congelad|seremi|meli\s*full|walmart|traspaso\b.*\bweb/i;

/**
 * ¿Hay que preguntarle a Odoo por los productos de este movimiento? Solo si su origen no dice la
 * sección: lo normal («Abastecimiento Comida …») ya la dice, así que un día sin agregados no hace
 * ninguna consulta de más.
 */
export function pideSeccionPorProductos(origin: string): boolean {
  const o = String(origin ?? '');
  return !NO_SE_MUESTRA.test(o) && seccionEnElOrigen(o) === null;
}

/** Lo mínimo de un extra para decidir su columna. */
export interface DatosColumna {
  seccion: SeccionPlanilla | null;
  origin: string;
  seccionProductos?: SeccionPlanilla | null;
}

/** La columna de un extra, en el orden de arriba. `null` = va en «Sin sección». */
export function columnaDelExtra(x: DatosColumna): SeccionPlanilla | null {
  if (x.seccion) return x.seccion;
  const escrita = seccionEnElOrigen(x.origin);
  if (escrita) return escrita;
  if (/merry\s*candy|calendario/i.test(x.origin ?? '')) return 'Chocolates';
  return x.seccionProductos ?? null;
}

/** Los extras de una tienda repartidos por columna, en el orden en que llegaron, y los sin sección. */
export function extrasPorColumna<T extends DatosColumna>(
  extras: readonly T[],
): { porSeccion: Record<SeccionPlanilla, T[]>; sinSeccion: T[] } {
  const porSeccion = { Comida: [], Aseo: [], Hogar: [], Chocolates: [] } as Record<SeccionPlanilla, T[]>;
  const sinSeccion: T[] = [];
  for (const x of extras) {
    const c = columnaDelExtra(x);
    if (c) porSeccion[c].push(x); else sinSeccion.push(x);
  }
  return { porSeccion, sinSeccion };
}

/** Lo que dice la etiqueta verde. Un Agregado lleva la palabra: «Chocolates» solo se leía como la sección. */
export function textoEtiquetaExtra(x: { tipo: string; etiqueta: string }): string {
  return x.tipo === 'Agregado' ? `Agregado · ${x.etiqueta}` : x.etiqueta;
}

/** Los registros de los extras de todas las tiendas, por columna y sin sección: la fila de total. */
export function totalesDeExtras<T extends { registros: number }>(
  repartos: ReadonlyArray<{ porSeccion: Record<SeccionPlanilla, T[]>; sinSeccion: T[] }>,
): { porSeccion: Record<SeccionPlanilla, number>; sinSeccion: number; total: number } {
  const suma = (xs: readonly T[]) => xs.reduce((t, x) => t + x.registros, 0);
  const porSeccion = { Comida: 0, Aseo: 0, Hogar: 0, Chocolates: 0 } as Record<SeccionPlanilla, number>;
  let sinSeccion = 0;
  for (const r of repartos) {
    for (const s of SECCIONES) porSeccion[s] += suma(r.porSeccion[s]);
    sinSeccion += suma(r.sinSeccion);
  }
  const total = SECCIONES.reduce((t, s) => t + porSeccion[s], sinSeccion);
  return { porSeccion, sinSeccion, total };
}
