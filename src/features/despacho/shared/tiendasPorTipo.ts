// «Tiendas por tipo»: la lista del Manual de Bodega —una línea por tienda con lo GUARDADO en
// Bodega— separada por el tipo de los movimientos de cada tienda ese día: Urgencia,
// Abastecimiento, Apertura. Es el texto que se copia para WhatsApp desde Bodega › Manual /
// Calendario («Copiar todo») y desde el Reporte del día de la Planilla («Copiar tiendas por
// tipo»): las dos pantallas llaman a `textoTiendasPorTipo`, así que no pueden diferir. Módulo puro.
//
// ── EL PEDIDO ──────────────────────────────────────────────────────────────────────────────────
//
// 19/12/2026, el primer día con urgencias: el coordinador tenía la lista de Bodega y tuvo que
// preguntar qué tiendas eran de urgencia y cuáles de abastecimiento. Mockup aprobado ese día, con
// un ajuste suyo: la línea SIN el nombre de la tienda y el aviso de alto separado con «·».
//
//     *🚨 URGENCIA: 38P - 56B - 16 TIENDAS*
//     01TPS: 4P - 3B - 1CH · ⚠ 1 alto
//     13PIE: 3P - 1B - 2CH
//
// ── CADA LÍNEA DE TIENDA EMPIEZA IGUAL QUE ANTES ──────────────────────────────────────────────
//
// Este texto también se pega en el Enrutador (modo Manual), y `parseManual` (RutasScreen) lo lee
// línea por línea con una regex anclada al INICIO: «COD: 4P - 3B». Lo que va después de las
// cantidades lo ignora; lo que va ANTES —un nombre, una viñeta, un emoji— hace que esa tienda se
// caiga con «formato incorrecto». Por eso los títulos de bloque van en su propia línea, y la marca
// de otro tipo y el aviso de alto, al final.
//
// ── QUÉ TIPO TIENE UNA TIENDA ─────────────────────────────────────────────────────────────────
//
// El de sus movimientos de sección del día (`isAbastecimientoOp`), sin auditorías ni congelados
// —el Manual es la Bodega de seco— y solo `done` o `assigned`: lo mismo que entra a la Planilla,
// que deja fuera los restos `confirmed` (el 05/11 había 92 en Odoo y 15 en pantalla).
//
// Una tienda con dos tipos el mismo día va en el bloque del primero según la hoja (Urgencia,
// Abastecimiento, Apertura) y lleva la marca de los otros: «· + abast.». No se reparte entre
// bloques porque Bodega guarda los conteos por tienda, no por movimiento.
//
// ── CUÁNDO VAN LOS BLOQUES ────────────────────────────────────────────────────────────────────
//
// Solo si hay urgencias o aperturas. Un día de puro abastecimiento —o sin Odoo— queda como
// siempre: la lista sin títulos. Con bloques, las tiendas sin movimiento de sección ese día van al
// final, en «OTRAS».

import { ORDEN_TIPOS, tipoDeMovimiento, type TipoMovimiento } from '@/features/picking/planilla/tipoMovimiento';
import { esOpCongelados, isAbastecimientoOp, resolveStoreCode } from '@/features/picking/picking-utils';
import { partsOf, lineaTotal, type ManualLine } from './manualText';
import { etiquetaAviso, lineasPesaje, type ResumenPesaje } from './manualPesaje';

/** Los tipos de cada tienda en el día, en el orden de la hoja. */
export type TiposPorTienda = Readonly<Record<string, readonly TipoMovimiento[]>>;

type Tot = { p: number; b: number; c: number; ch: number };
type Aviso = { cerca: number; excede: number };
type Agregados = { a: number; w: number };

function anotar(acc: Map<string, Set<TipoMovimiento>>, cod: string, tipo: TipoMovimiento): void {
  const s = acc.get(cod) ?? new Set<TipoMovimiento>();
  s.add(tipo);
  acc.set(cod, s);
}

function enOrden(acc: Map<string, Set<TipoMovimiento>>): Record<string, TipoMovimiento[]> {
  const out: Record<string, TipoMovimiento[]> = {};
  for (const [cod, s] of acc) out[cod] = ORDEN_TIPOS.filter(t => s.has(t));
  return out;
}

/**
 * Los tipos de cada tienda desde los movimientos de Odoo del día, como los devuelve la acción
 * `picking_today_operations` de `/api/odoo` (la misma lectura cacheada del semáforo de Bodega).
 */
export function tiposDesdePickings(
  pickings: readonly { origin?: string | null; state?: string | null; toLocation?: string; partner?: string }[],
): Record<string, TipoMovimiento[]> {
  const acc = new Map<string, Set<TipoMovimiento>>();
  for (const p of pickings) {
    const origin = String(p.origin ?? '');
    if (!isAbastecimientoOp(origin) || /^\s*AUDI/i.test(origin) || esOpCongelados(origin)) continue;
    if (p.state !== 'done' && p.state !== 'assigned') continue;
    const cod = resolveStoreCode({ origin, toLocation: p.toLocation, partner: p.partner });
    if (cod) anotar(acc, cod, tipoDeMovimiento(origin));
  }
  return enOrden(acc);
}

/**
 * Los tipos de cada tienda desde los movimientos que ya están en la Planilla. Uno sin tipo —una
 * línea agregada a mano— es un abastecimiento, la misma regla que `tipoDe`.
 */
export function tiposDesdeMovimientos(
  movs: readonly { cod: string; tipo?: TipoMovimiento | null }[],
): Record<string, TipoMovimiento[]> {
  const acc = new Map<string, Set<TipoMovimiento>>();
  for (const m of movs) if (m.cod) anotar(acc, m.cod, m.tipo ?? 'Abastecimiento');
  return enOrden(acc);
}

/** El tipo con que se agrupa una tienda: el primero según la hoja. `null` si no tiene ninguno. */
export function tipoPrincipal(tipos: readonly TipoMovimiento[] | undefined): TipoMovimiento | null {
  return ORDEN_TIPOS.find(t => tipos?.includes(t)) ?? null;
}

const MARCA: Record<TipoMovimiento, string> = { Urgencia: '+ urgencia', Abastecimiento: '+ abast.', Apertura: '+ apertura' };

/** «+ abast.»: los otros tipos de una tienda que va en el bloque del primero. `''` si tiene uno. */
export function marcaOtrosTipos(tipos: readonly TipoMovimiento[] | undefined): string {
  const principal = tipoPrincipal(tipos);
  return ORDEN_TIPOS.filter(t => t !== principal && tipos?.includes(t)).map(t => MARCA[t]).join(' ');
}

const ROTULO: Record<TipoMovimiento, string> = { Urgencia: '🚨 URGENCIA', Abastecimiento: 'ABASTECIMIENTO', Apertura: 'APERTURA' };

/** El título de un bloque. Las tiendas sin movimiento de sección ese día van en «OTRAS». */
export function rotuloDe(tipo: TipoMovimiento | null): string {
  return tipo ? ROTULO[tipo] : 'OTRAS';
}

export interface GrupoTiendas {
  tipo: TipoMovimiento | null;
  lineas: ManualLine[];
}

/** Las tiendas en bloques, en el orden de la hoja y «OTRAS» al final. Los bloques vacíos no van. */
export function agruparPorTipo(lineas: readonly ManualLine[], tipos: TiposPorTienda): GrupoTiendas[] {
  const orden: (TipoMovimiento | null)[] = [...ORDEN_TIPOS, null];
  const grupos = orden.map(tipo => ({ tipo, lineas: [] as ManualLine[] }));
  for (const l of lineas) grupos[orden.indexOf(tipoPrincipal(tipos[l.cod]))].lineas.push(l);
  return grupos.filter(g => g.lineas.length > 0);
}

/** ¿Lleva títulos de bloque? Solo si hay urgencias o aperturas: ver la cabecera. */
export function llevaBloques(grupos: readonly GrupoTiendas[]): boolean {
  return grupos.some(g => g.tipo === 'Urgencia' || g.tipo === 'Apertura');
}

/** Lo que suman unas líneas, para el subtotal de un bloque o el TOTAL. */
export function totalDe(lineas: readonly ManualLine[]): Tot {
  return lineas.reduce((a, l) => ({ p: a.p + l.p, b: a.b + l.b, c: a.c + l.c, ch: a.ch + l.ch }),
    { p: 0, b: 0, c: 0, ch: 0 });
}

function agregadosDe(lineas: readonly ManualLine[], agregados: Readonly<Record<string, Agregados>>): Agregados {
  return lineas.reduce((a, l) => ({ a: a.a + (agregados[l.cod]?.a ?? 0), w: a.w + (agregados[l.cod]?.w ?? 0) }),
    { a: 0, w: 0 });
}

/** «01TPS: 4P - 3B - 1CH · ⚠ 1 alto»; con otro tipo, «… · + abast. · ⚠ 1 alto». */
export function lineaTienda(
  l: ManualLine,
  extra: { aviso?: Aviso; agregados?: Agregados; tipos?: readonly TipoMovimiento[] } = {},
): string {
  const marca = marcaOtrosTipos(extra.tipos);
  const alto = extra.aviso && extra.aviso.cerca + extra.aviso.excede > 0 ? ` · ${etiquetaAviso(extra.aviso)}` : '';
  return `${l.cod}: ${partsOf(l.p, l.b, l.c, l.ch, extra.agregados?.a ?? 0, extra.agregados?.w ?? 0)}${marca ? ` · ${marca}` : ''}${alto}`;
}

/** El subtotal de un bloque, en el formato del TOTAL: «🚨 URGENCIA: 38P - 56B - 16 TIENDAS». */
export function lineaSubtotal(g: GrupoTiendas, agregados: Readonly<Record<string, Agregados>> = {}): string {
  return lineaTotal(totalDe(g.lineas), g.lineas.length, agregadosDe(g.lineas, agregados), rotuloDe(g.tipo));
}

export interface DatosTiendasPorTipo {
  /** Las tiendas CON carga (`buildManualText(...).withItems`), en el orden en que se muestran. */
  lineas: readonly ManualLine[];
  avisos: Readonly<Record<string, Aviso>>;
  agregados?: Readonly<Record<string, Agregados>>;
  resumen: ResumenPesaje;
  tipos: TiposPorTienda;
  /** «sáb 19/12» y «18:01». Sin los dos no va el encabezado. */
  dia?: string;
  hora?: string;
}

/**
 * El texto para pegar en WhatsApp: encabezado, las tiendas —en bloques si corresponde—, el TOTAL y
 * el pesaje por tipo. Los asteriscos son la negrita de WhatsApp. Sin tiendas no hay nada que copiar.
 */
export function textoTiendasPorTipo(d: DatosTiendasPorTipo): string {
  if (!d.lineas.length) return '';
  const agregados = d.agregados ?? {};
  const grupos = agruparPorTipo(d.lineas, d.tipos);
  const bloques = llevaBloques(grupos);
  const out: string[] = [];
  if (d.dia && d.hora) out.push(`*BODEGA · ${d.dia} · ${d.hora}*`, '');
  for (const g of bloques ? grupos : [{ tipo: null, lineas: [...d.lineas] }]) {
    if (bloques) out.push(`*${lineaSubtotal(g, agregados)}*`);
    for (const l of g.lineas) {
      out.push(lineaTienda(l, { aviso: d.avisos[l.cod], agregados: agregados[l.cod], tipos: d.tipos[l.cod] }));
    }
    out.push('');
  }
  out.push(lineaTotal(totalDe(d.lineas), d.lineas.length, { a: d.resumen.a, w: d.resumen.w }), ...lineasPesaje(d.resumen));
  return out.join('\n');
}
