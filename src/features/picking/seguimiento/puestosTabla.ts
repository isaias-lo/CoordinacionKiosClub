// El orden de la tabla de Estadísticas y el puesto de cada fila. Módulo puro.
//
// ── QUIÉN QUEDA SIN PUESTO ────────────────────────────────────────────────────────────────────
//
// Ordenando por un RITMO o un PROMEDIO —SKU por hora, unidades por hora, los tiempos promedio—,
// quien tiene pocas operaciones queda abajo y sin puesto. Sin esto, alguien con una sola tanda
// rápida sale primero: su número existe, pero mide una muestra, no a la persona. Aprobado por el
// coordinador sobre el mockup el 01/12/2026.
//
// La vara es la que ya usa el sistema, `minOpsDelPeriodo` (`rankingEspecialidad.ts`, con sus
// mediciones): un tercio de las operaciones de quien más tiene, con piso de 2 y tope de 10. Se
// cuentan las operaciones CON HORA DE ASIGNACIÓN, porque son el divisor del ritmo: una operación
// sin esa hora suma a los totales pero no al promedio. En noviembre fueron 144 de 2.956 (4,9%),
// repartidas entre casi todas las cuentas, así que la diferencia existe y la pantalla la nombra.
//
// Ordenando por un TOTAL —operaciones, SKU, unidades, horas— o por nombre no se aparta a nadie:
// un total no se distorsiona por tener pocas operaciones, simplemente es chico.
//
// ── EL EMPATE COMPARTE PUESTO ─────────────────────────────────────────────────────────────────
//
// Como en `rankingEspecialidad.ts`: dos personas con 71 SKU por hora son el mismo puesto y el
// siguiente salta (1, 2, 2, 4). Numerarlas 2 y 3 inventaría un desempate que los datos no tienen.
// Se compara el número QUE SE VE, redondeado como en la celda: es el que la gente compara.
//
// ── EL PUESTO 1 ES EL MEJOR, SE MIRE COMO SE MIRE (31/12/2026) ────────────────────────────────
//
// El puesto era la posición en pantalla. En «T. PROM. / SKU» y «T. PROM. / PEDIDO», donde menos es
// mejor, tocar el encabezado dejaba primero —y en azul— a quien más tarda. Y al invertir el orden de
// cualquier columna, el último pasaba a ser el 1. El puesto se calcula siempre de mejor a peor, y
// invertir el orden solo cambia quién se dibuja arriba.

import type { PickerStatRow } from '../picking-types';
import type { Via } from './atribucion';
import { skuPorHora, unidadesPorOp } from './estadisticas';
import { minOpsDelPeriodo } from './rankingEspecialidad';

/** Por qué columna se ordena. `porOp` y `lph` se calculan; las demás son campos de la fila. */
export type Orden = 'name' | 'lph' | 'ops' | 'lineCount' | 'units' | 'porOp' | 'avgMinutesPerOp'
  | 'avgSecondsPerLine' | 'totalMinutes' | 'cph';

/** Las columnas que son un ritmo o un promedio: las únicas donde una muestra chica engaña. */
const RITMOS: ReadonlySet<Orden> = new Set<Orden>(
  ['lph', 'cph', 'avgSecondsPerLine', 'avgMinutesPerOp', 'porOp']);

export function esRitmo(o: Orden): boolean {
  return RITMOS.has(o);
}

/** Las columnas de tiempo promedio: el más rápido es el que MENOS tiene. */
const MENOS_ES_MEJOR: ReadonlySet<Orden> = new Set<Orden>(['avgSecondsPerLine', 'avgMinutesPerOp']);

/**
 * Si al tocar esa columna el orden parte de menor a mayor: así el puesto 1 queda arriba. Por nombre, de la A a la
 * Z; los tiempos, del más rápido al más lento; lo demás, de mayor a menor.
 */
export function parteAscendente(o: Orden): boolean {
  return o === 'name' || MENOS_ES_MEJOR.has(o);
}

/** El valor de una fila en una columna, el mismo que se dibuja. */
export function valorDe(r: PickerStatRow, o: Orden): number | string {
  if (o === 'porOp') return unidadesPorOp(r);
  if (o === 'lph') return skuPorHora(r);
  return r[o];
}

/** El número como se ve en la celda: HORAS lleva un decimal, todo lo demás va entero. */
function comoSeVe(o: Orden, v: number): number {
  // 61 y 62 minutos dicen los dos «1,0» horas: en pantalla son el mismo número.
  return o === 'totalMinutes' ? Math.round(v / 6) : Math.round(v);
}

export interface FilaConPuesto<F> {
  fila: F;
  /** 1-based. Dos valores iguales comparten puesto y el siguiente salta. */
  puesto: number;
}

export interface TablaOrdenada<F> {
  conPuesto: FilaConPuesto<F>[];
  /** Ordenadas igual, pero sin puesto. Vacío cuando se ordena por un total o por nombre. */
  sinPuesto: F[];
  /** La vara de este período, o `null` si la columna no la usa. Va en el resultado para que la
   *  pantalla pueda DECIRLA: cambia con el período y nadie la adivina. */
  minOps: number | null;
}

/**
 * Ordena las filas y les da puesto.
 *
 * Por un ritmo, entran al orden las filas con reloj, con ritmo y con al menos `minOps`
 * operaciones con hora; las demás van debajo, en el mismo orden y sin número.
 *
 * `asc` es solo cómo se dibuja: el puesto 1 es el mejor en los dos sentidos. Ver la cabecera.
 */
export function ordenarConPuestos<F extends PickerStatRow>(
  rows: readonly F[], orden: Orden, asc: boolean,
): TablaOrdenada<F> {
  const ordenadas = [...rows].sort((a, b) => {
    const x = valorDe(a, orden), y = valorDe(b, orden);
    const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number);
    return asc ? c : -c;
  });

  let entran: F[] = ordenadas;
  let sinPuesto: F[] = [];
  let minOps: number | null = null;
  if (esRitmo(orden)) {
    // Las filas guardadas antes de que existiera `opsMedidas` no lo traen: para ellas, sus
    // operaciones. Recargar los datos lo deja exacto.
    const conHora = (f: F) => f.opsMedidas ?? f.ops;
    const vara = minOpsDelPeriodo(ordenadas.map(f => ({
      cph: f.cph, totalMinutes: f.totalMinutes, opsMedidas: conHora(f) })));
    const entra = (f: F) =>
      f.totalMinutes > 0 && Number(valorDe(f, orden)) > 0 && conHora(f) >= vara;
    entran = ordenadas.filter(entra);
    sinPuesto = ordenadas.filter(f => !entra(f));
    minOps = vara;
  }

  // Los puestos, de mejor a peor: si la pantalla va al revés, se recorre desde el final.
  const alReves = asc !== parteAscendente(orden);
  if (alReves) entran = [...entran].reverse();

  const conPuesto: FilaConPuesto<F>[] = [];
  let puesto = 0;
  let anterior: number | null = null;
  entran.forEach((fila, i) => {
    const v = valorDe(fila, orden);
    // Por nombre no hay empate posible: cada fila es la siguiente.
    const visto = typeof v === 'number' ? comoSeVe(orden, v) : null;
    if (visto === null || visto !== anterior) { puesto = i + 1; anterior = visto; }
    conPuesto.push({ fila, puesto });
  });
  if (alReves) conPuesto.reverse();
  return { conPuesto, sinPuesto, minOps };
}

// ── DE DÓNDE SALIÓ EL NOMBRE ──────────────────────────────────────────────────────────────────

/** Una etiqueta debajo del nombre: cuántas operaciones entraron por una vía. */
export interface ChipAtribucion {
  via: Via;
  /** Lo que dice la etiqueta. */
  texto: string;
  /** Operaciones, con su peso: una repartida entre dos cuenta media. */
  n: number;
  /** El `title`: qué significa, para quien no lo sabe. */
  ayuda: string;
}

/** En el orden en que se busca, que es también el desempate. Ver `atribucion.ts`. */
const VIAS: ReadonlyArray<[Via, string, string]> = [
  ['anotado', 'anotado',
    'Lo anotado en Picking o en la Planilla para esa tienda y esa cuenta ese día. Va primero: ver anotado.ts.'],
  ['registro', 'registro',
    'La fila exacta del registro de olas: el mismo día, la misma cuenta, tienda y sección.'],
  ['misma-cuenta', 'la cuenta ese día',
    'No calzó una fila exacta, pero ese día solo esta persona usó esa cuenta.'],
  ['repartido', 'repartido',
    'Varias personas usaron la misma cuenta ese día —congelados—: el trabajo se dividió en partes iguales.'],
  ['dia-vecino', 'día vecino',
    'La cuenta no figura ese día: se tomó del día registrado anterior y del siguiente, que dicen la misma persona.'],
  ['cuenta', 'sin registro',
    'Ese día no está en el registro de olas —hoy, antes de registrar—: se usó el dueño actual de la cuenta.'],
];

/** Las etiquetas de una fila, de la vía con más operaciones a la de menos. */
export function chipsDeAtribucion(a: Partial<Record<Via, number>> | undefined): ChipAtribucion[] {
  if (!a) return [];
  return VIAS
    .map(([via, texto, ayuda], i) => ({ via, texto, ayuda, n: Number(a[via]) || 0, i }))
    .filter(c => c.n > 0)
    .sort((x, y) => y.n - x.n || x.i - y.i)
    .map(({ via, texto, ayuda, n }) => ({ via, texto, ayuda, n }));
}

/** «12», «0,5», «10,5»: un repartido puede dejar media operación, y «0» sería mentira. */
export function textoOperaciones(n: number): string {
  return n.toLocaleString('es-CL', { maximumFractionDigits: 1 });
}
