// La «Tabla del día» de Bodega. Puro y testeable.
//
// ── QUÉ ES (28 dic) ────────────────────────────────────────────────────────────────────────────
//
// Las tiendas de «Hoy» en filas, cada tipo con lo pesado sobre el total: los MISMOS números de su
// baldosa (`avancePesado`), en una pestaña al lado del Manual (`CalManualSheet`). La pidió el
// coordinador para la jefatura, que el jueves 24/12 estuvo en Bodega y no veía cuánto había impreso
// Picking ni cuánto estaba pesado.
//
// El Manual no cambia: él lo pega en WhatsApp, lo copia el Reporte del día de la Planilla y lo lee el
// Enrutador en modo Manual. La tabla es algo aparte, con su propio «Copiar tabla».
//
// ── EL TEXTO PARA WHATSAPP ─────────────────────────────────────────────────────────────────────
//
// Una tabla en letra fija (la forma B de la maqueta, elegida por el coordinador el 28/12):
//
//     *TABLA DEL DÍA · METROPOLITANA / COSTA · jue 24/12 · 11:05*
//     pesado / de Picking
//     ```|TIENDA|    P|  B|  CH|
//     |08RNC |  6/6|  -| 3/3|
//     |TOTAL |19/28|1/2|4/10|```
//     Por pesar · 9 P · 1 B · 6 CH
//
// Angosta a propósito: las columnas quedan alineadas solo mientras cada renglón cabe en la burbuja del
// teléfono. Por eso no lleva los nombres, y las columnas son solo las de los tipos que hay ese día.
//
// ── QUE EL ENRUTADOR NO LA LEA ─────────────────────────────────────────────────────────────────
//
// `parseManual` (RutasScreen) borra TODOS los espacios y toma como tienda la línea que empieza con
// «código: nP». Por retroceso, «13PIE…» se lee como «1» + «3P», y «Por pesar: 9 P» se leía como una
// tienda «Porpesar» (en la primera versión de la maqueta). Por eso cada renglón de la tabla empieza con
// «|» y el último va con «·»: pegada por error en el modo Manual, no carga ninguna tienda. Lo fija el test.

import { lineasBaldosa, type LineaBaldosa } from './baldosaTienda';
import type { AvanceTienda } from './unidadVisual';
import type { EstadoLista } from './listaTiendas';

type Letra = LineaBaldosa['letra'];

/** El orden de las baldosas: P, C, B, CH. */
const ORDEN: readonly Letra[] = ['P', 'C', 'B', 'CH'];

export interface FilaTablaDia {
  cod: string;
  nombre: string;
  estado: EstadoLista;
  /** Un renglón por tipo, como la baldosa. */
  lineas: LineaBaldosa[];
}

/** La fila de una tienda. `avance` es el de su baldosa (`avancePesado`). */
export function filaTablaDia(cod: string, nombre: string, estado: EstadoLista, avance: AvanceTienda): FilaTablaDia {
  return { cod, nombre, estado, lineas: lineasBaldosa(avance) };
}

/** Los tipos que tiene alguna tienda ese día, en el orden de las baldosas. */
export function tiposDeLaTabla(filas: readonly FilaTablaDia[]): Letra[] {
  const hay = new Set(filas.flatMap(f => f.lineas.map(l => l.letra)));
  return ORDEN.filter(l => hay.has(l));
}

export interface TotalTipo { pesadas: number; total: number; faltan: number }

/** El total del día por tipo. */
export function totalesTablaDia(filas: readonly FilaTablaDia[]): Partial<Record<Letra, TotalTipo>> {
  const out: Partial<Record<Letra, TotalTipo>> = {};
  for (const f of filas) for (const l of f.lineas) {
    const t = (out[l.letra] ??= { pesadas: 0, total: 0, faltan: 0 });
    t.pesadas += l.pesadas;
    t.total += l.total;
    t.faltan += l.faltan;
  }
  return out;
}

/** Lo que copia «Copiar tabla». Vacío si no hay tiendas. */
export function textoTablaDia(t: { filas: readonly FilaTablaDia[]; titulo: string; dia?: string; hora?: string }): string {
  if (!t.filas.length) return '';
  const encabezado = `*TABLA DEL DÍA · ${t.titulo}${t.dia ? ` · ${t.dia}` : ''}${t.hora ? ` · ${t.hora}` : ''}*`;
  const tipos = tiposDeLaTabla(t.filas);
  if (!tipos.length) return [encabezado, 'Sin unidades todavía'].join('\n');
  const tot = totalesTablaDia(t.filas);
  const celda = (x?: { pesadas: number; total: number }) => (x ? `${x.pesadas}/${x.total}` : '-');
  const renglones: [string, string[]][] = [
    ['TIENDA', [...tipos]],
    ...t.filas.map((f): [string, string[]] => [f.cod.replace(/\s+/g, ''), tipos.map(l => celda(f.lineas.find(x => x.letra === l)))]),
    ['TOTAL', tipos.map(l => celda(tot[l]))],
  ];
  const largo = (s: string) => [...s].length;
  const ancho0 = Math.max(...renglones.map(([c]) => largo(c)));
  const anchos = tipos.map((_, i) => Math.max(...renglones.map(([, cs]) => largo(cs[i]))));
  const tabla = renglones.map(([c, cs]) =>
    `|${c}${' '.repeat(ancho0 - largo(c))}|${cs.map((x, i) => ' '.repeat(anchos[i] - largo(x)) + x).join('|')}|`);
  // Los ``` pegados al primer y al último carácter: así WhatsApp los toma como letra fija en cualquier versión.
  tabla[0] = '```' + tabla[0];
  tabla[tabla.length - 1] += '```';
  const porPesar = tipos.filter(l => (tot[l]?.faltan ?? 0) > 0).map(l => `${tot[l]!.faltan} ${l}`);
  return [
    encabezado,
    'pesado / de Picking',
    ...tabla,
    porPesar.length ? `Por pesar · ${porPesar.join(' · ')}` : 'Todo pesado',
  ].join('\n');
}
