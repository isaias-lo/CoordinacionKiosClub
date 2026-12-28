// Estadísticas de pickers: períodos rápidos, totales y formatos. Módulo puro.

import type { PickerStatRow } from '../picking-types';

export type Periodo = 'hoy' | 'semana' | 'mes' | 'elegir';

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** El día de una fecha (YYYY-MM-DD, hora local). Es el tope de lo que se puede pedir. */
export function diaLocal(d: Date): string {
  return iso(d);
}

/** Si dos instantes caen el mismo día local. Con la pantalla abierta de un día para otro, es lo
 *  que dice que «Hoy» ya no es el día en que se abrió. */
export function mismoDia(a: Date, b: Date): boolean {
  return iso(a) === iso(b);
}

/**
 * Fechas (YYYY-MM-DD, hora local) de un período rápido. La semana parte el lunes y el mes el
 * día 1, y los tres terminan HOY. El mes terminaba el día 30: pedía días que todavía no pasaron,
 * y el período anterior —que se calcula del mismo largo— salía de 30 días contra los 21 medidos.
 */
export function rangoDe(periodo: Exclude<Periodo, 'elegir'>, ahora: Date): { desde: string; hasta: string } {
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  if (periodo === 'hoy') return { desde: iso(hoy), hasta: iso(hoy) };
  if (periodo === 'semana') {
    const lunes = new Date(hoy);
    lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
    return { desde: iso(lunes), hasta: iso(hoy) };
  }
  return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta: iso(hoy) };
}

/** Qué período rápido corresponde a unas fechas, o 'elegir' si ninguno. */
export function periodoDe(desde: string, hasta: string, ahora: Date): Periodo {
  for (const p of ['hoy', 'semana', 'mes'] as const) {
    const r = rangoDe(p, ahora);
    if (r.desde === desde && r.hasta === hasta) return p;
  }
  return 'elegir';
}

export interface Totales {
  ops: number;
  sku: number;
  unidades: number;
  /** Minutos promedio por pedido, ponderado por operaciones. */
  minPorPedido: number;
  /** Segundos promedio por SKU, ponderado por SKU. */
  segPorSku: number;
  /** Unidades promedio por operación. */
  unidadesPorOp: number;
  /** Minutos de trabajo del período, sumando los de cada persona.
   *
   *  Sale de `totalMinutes`, que desde el #806 cuenta cada TANDA una sola vez. NO se calcula
   *  como `minPorPedido × ops`: ese promedio se redondea por fila y, multiplicado de vuelta
   *  por 27 personas, el total se corre. */
  minutos: number;
  /** Unidades de Odoo por hora de reloj del período. NO es la «CPH_Real» del bono: esa cuenta cada pack
   *  cerrado como 1 y suma las tandas en vez de unirlas (revisión de Estadísticas, 27/12/2026). */
  cph: number;
  /** Lo mismo con las unidades contadas como la hoja (`unidadesHoja`), sobre las mismas horas: se calcula
   *  igual que `cph` para que se puedan comparar lado a lado. `null` si las unidades como la hoja no llegaron. */
  cphHoja: number | null;
  /** SKU por hora del período: la métrica con la que se ordena. Ver `skuPorHoraDelPeriodo`. */
  lph: number;
  /** Unidades contadas como la hoja del bono (cada pack cerrado vale 1). `null` si ninguna fila las
   *  trae: no se pidieron, o el servidor no pudo leer las líneas de Odoo. Un cero sería un dato falso. */
  unidadesHoja: number | null;
}

export function totales(rows: PickerStatRow[]): Totales {
  const ops = rows.reduce((s, r) => s + r.ops, 0);
  const sku = rows.reduce((s, r) => s + r.lineCount, 0);
  const unidades = rows.reduce((s, r) => s + r.units, 0);
  const minutos = rows.reduce((s, r) => s + r.avgMinutesPerOp * r.ops, 0);
  const segSku = rows.reduce((s, r) => s + r.avgSecondsPerLine * r.lineCount, 0);
  // El tiempo real del período: la suma de lo medido por persona, no un promedio reconstruido.
  const reales = rows.reduce((s, r) => s + r.totalMinutes, 0);
  const unidadesHoja = rows.some(r => typeof r.unidadesHoja === 'number')
    ? rows.reduce((s, r) => s + (r.unidadesHoja ?? 0), 0)
    : null;
  return {
    ops, sku, unidades,
    minPorPedido: ops ? minutos / ops : 0,
    segPorSku: sku ? segSku / sku : 0,
    unidadesPorOp: ops ? unidades / ops : 0,
    minutos: reales,
    cph: reales > 0 ? (unidades / reales) * 60 : 0,
    cphHoja: unidadesHoja === null ? null : reales > 0 ? (unidadesHoja / reales) * 60 : 0,
    lph: skuPorHoraDelPeriodo(rows),
    unidadesHoja,
  };
}

/**
 * SKU por hora de una fila: la métrica con la que se ordena la tabla.
 *
 * Las filas nuevas la traen calculada (`lph`, ver `rendimiento.ts`). Las guardadas antes no, y
 * para esas sale del tiempo por SKU, que es su inverso: `avgSecondsPerLine` viene redondeado a
 * segundos enteros, así que el resultado puede correrse en una o dos unidades. Recargar los datos
 * lo deja exacto.
 */
export function skuPorHora(r: PickerStatRow): number {
  if (typeof r.lph === 'number') return r.lph;
  return r.avgSecondsPerLine > 0 ? Math.round(3600 / r.avgSecondsPerLine) : 0;
}

/**
 * SKU por hora del período: el promedio de las filas PESADO por sus horas de reloj.
 *
 * Es lo mismo que «líneas medidas ÷ horas», que es lo que mide la columna, y por eso el indicador
 * de arriba y la tabla no se contradicen. NO es `sku ÷ horas`: `sku` suma también las líneas de las
 * operaciones sin hora de asignación, y dividirlas por un reloj que no las incluye inflaría el ritmo.
 * Promediar las filas sin peso le daría a quien trabajó una hora el mismo peso que a quien trabajó diez.
 */
export function skuPorHoraDelPeriodo(rows: PickerStatRow[]): number {
  let lineas = 0, minutos = 0;
  for (const r of rows) {
    if (!(r.totalMinutes > 0)) continue;
    lineas += skuPorHora(r) * r.totalMinutes;
    minutos += r.totalMinutes;
  }
  return minutos > 0 ? lineas / minutos : 0;
}

export function unidadesPorOp(r: PickerStatRow): number {
  return r.ops ? r.units / r.ops : 0;
}

/** «1.651» */
export function miles(n: number): string {
  return Math.round(n).toLocaleString('es-CL');
}

/** «19 min», «1 h 5 min»; «—» sin dato. */
export function textoMinutos(min: number): string {
  if (!(min > 0)) return '—';
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

/**
 * «1:30» (un minuto y medio) o «0:45», como un cronómetro; «—» sin dato. Era «1,5 min», que se
 * lee como un minuto y cinco segundos.
 */
export function textoSegundos(seg: number): string {
  if (!(seg > 0)) return '—';
  const total = Math.round(seg);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * «132,2»: horas con un decimal a partir de los minutos; «—» sin dato. Una hora con decimal es como la jefatura lee
 * el tiempo. Estaba dentro de `VistaEstadisticas.tsx`; salió el 28/12/2026 porque la usan también las notas y las
 * tarjetas del teléfono.
 */
export function textoHoras(min: number): string {
  return min > 0 ? (min / 60).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—';
}

/** «Del 1 al 31 oct», «9 oct», «Del 28 sep al 3 oct». */
export function textoRango(desde: string, hasta: string): string {
  const f = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const a = f(desde), b = f(hasta);
  const mes = (d: Date) => d.toLocaleDateString('es-CL', { month: 'short' }).replace('.', '');
  if (desde === hasta) return `${b.getDate()} ${mes(b)}`;
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `Del ${a.getDate()} al ${b.getDate()} ${mes(b)}`;
  return `Del ${a.getDate()} ${mes(a)} al ${b.getDate()} ${mes(b)}`;
}
