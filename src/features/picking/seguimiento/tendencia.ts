// ¿El rendimiento de cada persona sube o baja? Módulo puro: entran dos períodos, sale la
// comparación.
//
// ── QUÉ MÉTRICA MIDE «RENDIMIENTO» ────────────────────────────────────────────────────────────
//
// **SKU por hora**, la misma con la que se ordena la tabla. Lo decidió el coordinador el
// 01/12/2026 sobre el mockup: si la tabla ordena por una medida y la flecha mide otra, se
// contradicen —alguien sube de puesto y su flecha dice que bajó—.
//
// Hasta entonces medía el CPH (unidades por hora), con un argumento que vale la pena dejar
// escrito: es la métrica con la que la planilla «Abastecimiento por Olas» calcula el bono
// (`CPH_Real = unidades / tiempo`), y medir una cosa en pantalla y pagar por otra es la forma más
// rápida de que nadie crea en la pantalla. Se cambió igual por dos cosas medidas en noviembre de
// 2026, en seco, con 23 personas de al menos 5 días de 2 horas o más:
//
//   - Una persona varía de un día a otro un 16% en SKU por hora y un 42% en unidades por hora. La
//     u/h del día correlaciona 0,89 con las unidades por SKU que le tocaron, y los SKU por hora
//     0,18: una flecha en u/h se mueve por el surtido de las tiendas, no por la persona.
//   - El CPH de esta pantalla nunca fue el de la hoja: sus unidades no son las de Odoo y su tiempo
//     suma las tandas en vez de unirlas. El orden que da la hoja no se parece al de acá.
//
// La columna U / HORA sigue en la tabla para quien quiera mirar el número del bono. Los minutos
// por pedido sí dependen del tamaño de lo que le tocó a cada uno: van como contexto.
//
// ── POR QUÉ HAY UN UMBRAL, Y POR QUÉ HAY UN MÍNIMO ────────────────────────────────────────────
//
// **Umbral.** Sin él, absolutamente nadie queda «igual»: un 0,4% de diferencia se dibujaría como
// una flecha hacia abajo y el tablero se llenaría de alarmas que no significan nada. Por defecto
// 5%: debajo de eso es ruido de cuántas tiendas grandes le tocaron a cada uno esa semana.
//
// **Mínimo de operaciones.** Comparar un período de 2 operaciones contra otro de 30 no mide a la
// persona, mide la muestra. Debajo del mínimo la fila sale como `sin-datos` y lo dice, en vez de
// mostrar un −60% que alguien va a leer como un problema de desempeño.
//
// Las dos reglas son configurables porque el valor correcto depende del período que se mire, pero
// tienen un valor por defecto para que nadie tenga que elegirlo para usar la pantalla.
//
// ── LOS PERÍODOS LOS ELIGE QUIEN LLAMA ────────────────────────────────────────────────────────
//
// Este módulo no sabe qué es «el período anterior»: recibe dos listas ya calculadas. La pantalla
// pide el mismo largo inmediatamente antes (siete días contra los siete previos) y, para un mes, los
// mismos días del mes anterior: ver `periodoAnterior`.

import type { RendimientoPicker } from './rendimiento';
import { skuPorHora } from './estadisticas';

export type Direccion = 'sube' | 'baja' | 'igual' | 'nuevo' | 'sin-datos';

export interface Tendencia {
  nombre: string;
  /** Su fila en el período que se está mirando, o `null` si no trabajó. */
  actual: RendimientoPicker | null;
  /** Su fila en el período anterior, o `null` si no trabajó entonces. */
  previo: RendimientoPicker | null;
  /** Variación de los SKU por hora, en por ciento. `null` cuando no se puede calcular. */
  delta: number | null;
  direccion: Direccion;
  /** Por qué la dirección es `sin-datos`. Se muestra: un guion sin explicación no sirve. */
  motivo?: string;
}

export interface OpcionesTendencia {
  /** Variación en por ciento por debajo de la cual se considera que no cambió. */
  umbralPct?: number;
  /** Operaciones medidas mínimas en CADA período para poder comparar. */
  minimoOps?: number;
}

/** Menos de 5 % de diferencia se considera igual. La usa también la flecha del bono (`flechaBono.ts`). */
export const UMBRAL_TENDENCIA = 5;
const MINIMO_POR_DEFECTO = 3;

/**
 * Compara dos períodos, persona por persona.
 *
 * Devuelve una fila por cada persona que aparece en CUALQUIERA de los dos: quien dejó de
 * trabajar también es información, y si solo se listaran los del período actual desaparecería
 * de la vista sin que nadie lo note.
 *
 * El orden es por volumen del período actual, de mayor a menor, y los que no trabajaron ahora
 * van al final. Alfabético pondría primero a quien hizo tres operaciones.
 */
export function compararPeriodos(
  actual: RendimientoPicker[],
  previo: RendimientoPicker[],
  opciones: OpcionesTendencia = {},
): Tendencia[] {
  const umbral = opciones.umbralPct ?? UMBRAL_TENDENCIA;
  const minimo = opciones.minimoOps ?? MINIMO_POR_DEFECTO;

  const porNombre = new Map<string, { a: RendimientoPicker | null; p: RendimientoPicker | null }>();
  for (const f of actual) porNombre.set(f.name, { a: f, p: null });
  for (const f of previo) {
    const e = porNombre.get(f.name);
    if (e) e.p = f; else porNombre.set(f.name, { a: null, p: f });
  }

  const filas: Tendencia[] = [];
  for (const [nombre, { a, p }] of porNombre) {
    filas.push({ nombre, actual: a, previo: p, ...direccionDe(a, p, umbral, minimo) });
  }

  return filas.sort((x, y) => (y.actual?.units ?? -1) - (x.actual?.units ?? -1)
    || x.nombre.localeCompare(y.nombre));
}

function direccionDe(
  a: RendimientoPicker | null, p: RendimientoPicker | null, umbral: number, minimo: number,
): { delta: number | null; direccion: Direccion; motivo?: string } {
  if (!a) return { delta: null, direccion: 'sin-datos', motivo: 'no trabajó en este período' };
  if (!p) return { delta: null, direccion: 'nuevo', motivo: 'no trabajó en el período anterior' };

  // Pocas operaciones medidas: el número existiría pero mediría la muestra, no a la persona.
  if (a.opsMedidas < minimo || p.opsMedidas < minimo) {
    return { delta: null, direccion: 'sin-datos',
             motivo: `muy pocas operaciones con hora (${p.opsMedidas} antes, ${a.opsMedidas} ahora)` };
  }
  // Un ritmo de 0 como base haría una división por cero; y con 0 ahora, la caída es total pero el
  // porcentaje no significa nada.
  const antes = skuPorHora(p), ahora = skuPorHora(a);
  if (antes <= 0) {
    return { delta: null, direccion: 'sin-datos', motivo: 'el período anterior no tiene ritmo medido' };
  }

  const delta = ((ahora - antes) / antes) * 100;
  const redondeado = Math.round(delta * 10) / 10;
  if (Math.abs(redondeado) < umbral) return { delta: redondeado, direccion: 'igual' };
  return { delta: redondeado, direccion: redondeado > 0 ? 'sube' : 'baja' };
}

/**
 * «+17,7%», «-7,5%», «+1%»: la variación como se lee en Chile, con coma. Se mostraba el número de JavaScript tal
 * cual («+17.7%»), con punto (28/12/2026). La usan la columna, las tarjetas del teléfono y la hoja impresa.
 */
export function textoDelta(delta: number): string {
  return `${delta > 0 ? '+' : ''}${delta.toLocaleString('es-CL')}%`;
}

/** Cuántas personas hay en cada dirección, para el resumen de arriba. */
export function resumen(filas: Tendencia[]): Record<Direccion, number> {
  const r: Record<Direccion, number> = { sube: 0, baja: 0, igual: 0, nuevo: 0, 'sin-datos': 0 };
  for (const f of filas) r[f.direccion]++;
  return r;
}

/**
 * El período anterior, del MISMO largo —salvo un mes, que va contra el mes anterior—.
 *
 * Siete días contra los siete previos. Comparar contra un período de otro largo compararía
 * también el tamaño de la muestra, no solo el ritmo.
 *
 * Con menos de una semana se retrocede una semana ENTERA y no el largo del período: el mismo
 * largo, pero también los mismos días. Retrocediendo solo el largo, «Hoy» un lunes se comparaba
 * con un domingo sin picking —no salía tendencia— y «Esta semana» de lunes a sábado con el
 * martes a domingo anterior.
 *
 * Un MES se compara con los mismos días del mes anterior, no con los días justo antes. Lo pidió el
 * coordinador el 03/12/2026 («en ese mismo periodo pero del mes anterior»; mockup aprobado el
 * 04/12): el 15/12, diciembre hasta hoy va contra el 01 al 15 de noviembre —cómo va el mes contra
 * el anterior—, y noviembre entero contra octubre entero, aunque tengan distinto largo.
 *
 * Es un mes si empieza el día 1, dura una semana o más y termina dentro de ese mes o, como la hoja
 * del bono, el día 1 del siguiente: 01/11 → 01/12 contra 01/10 → 01/11. Uno más largo,
 * 01/10 → 30/11, contra «el mismo período del mes anterior» se pisaría consigo mismo —octubre
 * estaría en los dos—, así que sigue la regla del largo. Los primeros seis días del mes siguen la
 * regla de la semana: el 01/12 contra el domingo 01/11 no daría nada.
 *
 * Las fechas son `YYYY-MM-DD` y los dos extremos entran. Se cuenta en UTC a propósito: son días
 * de calendario, no instantes, así que el huso no participa.
 */
export function periodoAnterior(desde: string, hasta: string): { desde: string; hasta: string } {
  const d = Date.parse(desde + 'T00:00:00Z');
  const h = Date.parse(hasta + 'T00:00:00Z');
  const UN_DIA = 86_400_000;
  const largo = Math.round((h - d) / UN_DIA) + 1;   // ambos extremos incluidos
  if (largo >= 7 && desde.slice(8, 10) === '01' && hasta <= primeroDelMesSiguiente(desde)) {
    return mismosDiasDelMesAnterior(desde, hasta);
  }
  const salto = largo < 7 ? 7 : largo;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { desde: iso(d - salto * UN_DIA), hasta: iso(h - salto * UN_DIA) };
}

/**
 * Los mismos días, un mes antes. El fin se corre un mes y no pasa del último día de ese mes —30/03
 * contra el 28/02—, y si el período terminaba justo a fin de mes, el anterior también: noviembre
 * entero contra octubre entero.
 */
function mismosDiasDelMesAnterior(desde: string, hasta: string): { desde: string; hasta: string } {
  const [yd, md] = desde.split('-').map(Number);
  const [yh, mh, dh] = hasta.split('-').map(Number);
  /** El último día del mes `m` (1 a 12). */
  const ultimoDia = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const atras = (y: number, m: number): [number, number] => (m === 1 ? [y - 1, 12] : [y, m - 1]);
  const [ya, ma] = atras(yd, md);
  const [yb, mb] = atras(yh, mh);
  const dia = dh === ultimoDia(yh, mh) ? ultimoDia(yb, mb) : Math.min(dh, ultimoDia(yb, mb));
  const p2 = (n: number) => String(n).padStart(2, '0');
  return { desde: `${ya}-${p2(ma)}-01`, hasta: `${yb}-${p2(mb)}-${p2(dia)}` };
}

/**
 * Si las filas del período anterior guardadas junto a un período son las que hoy le corresponden.
 * El cache de Estadísticas sobrevive a un deploy: guardado con la regla de antes (el mes contra
 * los días justo antes), mostraría una comparación que la explicación de la pantalla ya no
 * describe. Sin las fechas guardadas —un cache anterior a ellas— tampoco se puede saber: no vale.
 */
export function previoVigente(c: {
  desde?: string; hasta?: string; previoDesde?: string; previoHasta?: string;
}): boolean {
  if (!c.desde || !c.hasta || !c.previoDesde || !c.previoHasta) return false;
  const p = periodoAnterior(c.desde, c.hasta);
  return p.desde === c.previoDesde && p.hasta === c.previoHasta;
}

/**
 * Si los dos períodos cuentan igual el SKU y las unidades como la hoja (31/12/2026).
 *
 * Con las líneas de Odoo, el SKU son los productos distintos de cada movimiento y hay unidades como la hoja; sin ellas
 * —la consulta falló, o un cache de antes del 30/12/2026—, el SKU son líneas y no hay unidades como la hoja. Si falló
 * en UNO solo de los dos períodos, la flecha compararía dos formas de contar, no a la persona: no se muestra. Se mira en
 * las filas y no en lo que dijo la carga, para que valga también con lo guardado antes de este cambio.
 */
export function comparables(
  actual: readonly { unidadesHoja?: number }[], previo: readonly { unidadesHoja?: number }[],
): boolean {
  if (actual.length === 0 || previo.length === 0) return true;
  const conLineas = (xs: readonly { unidadesHoja?: number }[]) => xs.some(r => typeof r.unidadesHoja === 'number');
  return conLineas(actual) === conLineas(previo);
}

/**
 * Las filas del período anterior contra las que se compara la tabla que se está mirando.
 *
 * Con un chip puesto (Seco, Chocolates, Congelados), la tabla muestra las filas calculadas DENTRO
 * de esa especialidad, así que el período anterior tiene que ser el de la MISMA especialidad.
 * Hasta el 09/12/2026 se comparaba siempre contra el total: con «Seco», el seco de diciembre contra
 * seco + chocolates + congelados de noviembre. Medido sobre «Este mes» ese día: 6 de 40 filas de
 * Seco tenían otra flecha. Cristobal Labra salía ▲ +6,3% y seco contra seco es +3%, «igual»;
 * Valentina Conejera y Diego Farr, que hacen sobre todo congelados, salían ▼ y en seco suben.
 *
 * Devuelve `null` —sin flecha— cuando no hay con qué comparar bien: sin período anterior, o un
 * cache guardado antes de este cambio, que no trae el anterior por especialidad. Volver a la
 * comparación contra el total sería volver a mostrar una flecha equivocada; «Actualizar» la trae.
 *
 * Una especialidad que vino VACÍA en el período anterior es otra cosa: nadie la hizo, y todos
 * salen «nuevo», que es lo cierto.
 */
export function previoDelChip<F>(
  esp: string,
  previoTodas: F[] | null,
  porEspecialidadPrevio: Record<string, F[]> | null | undefined,
): F[] | null {
  if (esp === 'todas') return previoTodas;
  if (!previoTodas || !porEspecialidadPrevio) return null;
  return porEspecialidadPrevio[esp] ?? null;
}

/** El día 1 del mes que sigue al de `fecha` (`YYYY-MM-DD`). */
function primeroDelMesSiguiente(fecha: string): string {
  const [y, m] = fecha.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}
