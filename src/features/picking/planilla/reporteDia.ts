// El REPORTE DEL DÍA de la Planilla: cuánto se hizo, cuánto falta y cuántos pallets salieron de
// Picking, para mandárselo a la jefatura durante el día. Módulo puro: entran los datos, salen las
// cuentas, el texto para WhatsApp y la hoja para imprimir.
//
// ── EL PEDIDO ──────────────────────────────────────────────────────────────────────────────────
//
// 19/12/2026, mockup aprobado: un botón junto a la barra amarilla («50 por asignar en 13 tiendas»)
// que arme un reporte completo —movimientos hechos, en curso y por asignar; por tipo, contando
// urgencias, aperturas, agregados (Cheaf incluido), extras y solicitudes; por sección; tiendas;
// auditorías, y los pallets que salen de Picking—, con «Copiar para WhatsApp» e «Imprimir o PDF».
// En el texto va solo el total de tiendas con pendientes; la lista, en pantalla y en el PDF.
//
// v2, aprobada el mismo 19/12: el texto para WhatsApp en tres partes —el resumen en una cita arriba,
// un bloque por tipo (Urgencia, Abastecimiento, Apertura) con sus tiendas, movimientos y unidades, y
// el resto abajo—, y la pestaña «Tiendas por tipo» del cuadro, que copia el mismo texto que Bodega ›
// Manual / Calendario (`despacho/shared/tiendasPorTipo.ts`). Hasta 3 tiendas con pendientes se
// nombran en el resumen; más que eso, cuántas.
//
// El mockup traía una línea «⏳ 1 esperando stock» (el resto `confirmed` de 48BRU Hogar). No va: a
// este reporte llegan solo los movimientos `done` y `assigned`, el mismo recorte de la hoja y de la
// barra (ver `PlanillaTab`), así que un resto sin stock no está en ninguno de los tres.
//
// ── PERSONAS EN CURSO Y DE QUÉ SON LAS UNIDADES (30/12/2026) ───────────────────────────────────
//
// Pedido del coordinador, propuesta aprobada ese día: una persona puede tener dos o más movimientos en curso, así que
// al lado de «en curso» va cuántas PERSONAS distintas los tienen —mismos movimientos, sin Congelados ni agregados—. Y
// en el texto copiado las unidades dicen de qué son (Pallets, Bultos, Chocolates y lo demás si hay, como «Pallets
// desde Picking» del cuadro), en el resumen y en cada tipo, con las pesadas. Antes decía solo «97 unidades».

// ── LAS MISMAS REGLAS QUE LA PANTALLA ─────────────────────────────────────────────────────────
//
// «Por asignar» es un movimiento sin nombre de picker, la regla de `avanceAsignacion`, y el número
// grande sale de esa misma función: el reporte no puede decir 44 donde la barra dice 50. Los
// movimientos son los del día completo, sin el filtro de la pantalla, por lo mismo que la barra.

import { SECCIONES, type MovimientoPlanilla, type SeccionPlanilla } from './armarPlanilla';
import { avanceAsignacion } from './avanceAsignacion';
import { ORDEN_TIPOS, tipoDe, type TipoMovimiento } from './tipoMovimiento';
import type { EstadoTienda } from './estadoTienda';
import type { ExtraPlanilla, ExtrasDelDia } from './extrasPlanilla';
import { tipoPrincipal, tiposDesdeMovimientos } from '@/features/despacho/shared/tiendasPorTipo';
import { claveDePersona } from '@/features/picking/seguimiento/respaldoProductividad';
import { slotPesado } from '@/features/despacho/shared/sinPesar';

/** Cuántos de cada estado, y cuántas líneas (registros de Odoo) suman. */
export interface Conteo {
  hechos: number;
  enCurso: number;
  porAsignar: number;
  total: number;
  lineas: number;
}

/** Las unidades armadas en Picking ese día, por tipo, y cuántas ya pasaron por la balanza. */
export interface PalletsDelDia {
  pallets: number;
  bultos: number;
  chocolates: number;
  contenedores: number;
  congelados: number;
  otros: number;
  total: number;
  pesados: number;
}

export type TipoExtraReporte = 'Agregados' | 'Extra' | 'Solicitudes';

export interface ReporteDia {
  /** «sábado 19/12». */
  dia: string;
  /** «sáb 19/12», el del encabezado del texto para WhatsApp. */
  diaCorto: string;
  /** «11:31»: de cuándo son los datos. */
  hora: string;
  /** `personasEnCurso`: cuántas personas distintas tienen los movimientos en curso. */
  movimientos: Conteo & { asignados: number; pct: number; tiendasPorAsignar: number; personasEnCurso: number };
  /**
   * `pallets`: las unidades de Picking de las tiendas de ese tipo, por tipo de unidad; una tienda con dos tipos
   * cuenta en el primero según la hoja (`tipoPrincipal`). `null` si no se pudieron leer los pallets.
   */
  porTipo: Array<{ tipo: TipoMovimiento; conteo: Conteo; tiendas: string[]; pallets: PalletsDelDia | null }>;
  extras: Array<{ tipo: TipoExtraReporte; conteo: Conteo }>;
  /** Cuántos de los agregados son de Cheaf. */
  cheaf: number;
  porSeccion: Array<{ seccion: SeccionPlanilla; conteo: Conteo }>;
  tiendas: { total: number; listas: number; enCurso: number; sinEmpezar: number };
  auditorias: { validadas: number; enCurso: number };
  /** `null` si no se pudieron leer: el resto del reporte sale igual. */
  pallets: PalletsDelDia | null;
  /** Las tiendas con algo por asignar, con sus secciones y cuántos. */
  pendientes: Array<{ cod: string; secciones: SeccionPlanilla[]; n: number; tipos: TipoMovimiento[] }>;
}

export interface DatosReporte {
  /** `YYYY-MM-DD`. */
  fecha: string;
  hora: string;
  /** Los movimientos del día que llegaron a la hoja, los mismos que cuenta la barra. */
  movimientos: readonly MovimientoPlanilla[];
  extras: ExtrasDelDia;
  estados: Readonly<Record<EstadoTienda, number>>;
  auditorias: { validadas: number; enCurso: number };
  pallets: PalletsDelDia | null;
  /** Las unidades de Picking de cada tienda, contadas por tipo (las mismas que cuenta `pallets`). */
  palletsPorTienda?: Readonly<Record<string, PalletsDelDia>> | null;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** «sábado 19/12» de `2026-12-19`. Por UTC para que el día no dependa del huso del equipo. */
export function diaDelReporte(fechaISO: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fechaISO ?? '').trim());
  if (!m) return String(fechaISO ?? '');
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${DIAS[d.getUTCDay()]} ${m[3]}/${m[2]}`;
}

const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** «sáb 19/12» de `2026-12-19`, para el encabezado de los textos de WhatsApp. */
export function diaCorto(fechaISO: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fechaISO ?? '').trim());
  if (!m) return String(fechaISO ?? '');
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${DIAS_CORTOS[d.getUTCDay()]} ${m[3]}/${m[2]}`;
}

/** «11:31» en hora de Chile. */
export function horaDelReporte(d: Date): string {
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(d);
}

/** Las unidades de `picking_pallets` del día, contadas. */
export function contarPalletsDelDia(filas: readonly { tipo: string | null; peso_kg: number | string | null }[]): PalletsDelDia {
  const p: PalletsDelDia = { pallets: 0, bultos: 0, chocolates: 0, contenedores: 0, congelados: 0, otros: 0, total: 0, pesados: 0 };
  for (const f of filas) {
    const t = String(f.tipo ?? '').trim().toUpperCase();
    if (t === 'P') p.pallets++;
    else if (t === 'B') p.bultos++;
    else if (t === 'CH') p.chocolates++;
    else if (t === 'C') p.contenedores++;
    else if (t === 'CC' || t === 'CN') p.congelados++;
    else p.otros++;
    p.total++;
    if (slotPesado(f.peso_kg)) p.pesados++;
  }
  return p;
}

const vacio = (): Conteo => ({ hechos: 0, enCurso: 0, porAsignar: 0, total: 0, lineas: 0 });
const sinPallets = (): PalletsDelDia => ({ pallets: 0, bultos: 0, chocolates: 0, contenedores: 0, congelados: 0, otros: 0, total: 0, pesados: 0 });

/** Suma dos conteos de unidades. */
function sumarPallets(a: PalletsDelDia, b: PalletsDelDia): PalletsDelDia {
  return { pallets: a.pallets + b.pallets, bultos: a.bultos + b.bultos, chocolates: a.chocolates + b.chocolates,
    contenedores: a.contenedores + b.contenedores, congelados: a.congelados + b.congelados, otros: a.otros + b.otros,
    total: a.total + b.total, pesados: a.pesados + b.pesados };
}

/**
 * Las unidades de `picking_pallets` contadas por tienda: lo que necesita cada bloque por tipo del texto.
 */
export function palletsPorTienda(
  filas: readonly { store_cod: string; tipo: string | null; peso_kg: number | string | null }[],
): Record<string, PalletsDelDia> {
  const por = new Map<string, Array<{ tipo: string | null; peso_kg: number | string | null }>>();
  for (const f of filas) por.set(f.store_cod, [...(por.get(f.store_cod) ?? []), f]);
  return Object.fromEntries([...por].map(([cod, xs]) => [cod, contarPalletsDelDia(xs)]));
}

/**
 * Cuántas personas distintas tienen movimientos en curso: con nombre y sin validar, la misma regla que cuenta «en
 * curso» (`sumar`). «Juan (Apoyo)» y «juan» son la misma persona (`claveDePersona`). Dos personas en una cuenta sin
 * nombre por tanda cuentan como una: la Planilla muestra a la dueña de la cuenta.
 */
export function personasEnCurso(movimientos: readonly { picker?: string; estado: string }[]): number {
  const claves = new Set<string>();
  for (const m of movimientos) {
    const p = (m.picker ?? '').trim();
    if (p && m.estado !== 'done') claves.add(claveDePersona(p));
  }
  claves.delete('');
  return claves.size;
}

/** Suma un movimiento a un conteo con la regla de la barra: sin nombre, por asignar. */
function sumar(c: Conteo, x: { picker?: string; estado: string; registros?: number }): void {
  if (!(x.picker ?? '').trim()) c.porAsignar++;
  else if (x.estado === 'done') c.hechos++;
  else c.enCurso++;
  c.total++;
  c.lineas += Number(x.registros) || 0;
}

const TIPO_EXTRA: Record<'Agregado' | 'Extra' | 'Solicitud', TipoExtraReporte> = {
  Agregado: 'Agregados', Extra: 'Extra', Solicitud: 'Solicitudes',
};

/** El reporte, con las cuentas hechas. */
export function armarReporte(d: DatosReporte): ReporteDia {
  const total = vacio();
  const porTipo = new Map<TipoMovimiento, { conteo: Conteo; tiendas: Set<string> }>(
    ORDEN_TIPOS.map(t => [t, { conteo: vacio(), tiendas: new Set<string>() }]));
  const porSeccion = new Map<SeccionPlanilla, Conteo>(SECCIONES.map(s => [s, vacio()]));
  const pendientes = new Map<string, { secciones: Set<SeccionPlanilla>; n: number; tipos: Set<TipoMovimiento> }>();
  for (const m of d.movimientos) {
    sumar(total, m);
    const t = porTipo.get(tipoDe(m));
    if (t) { sumar(t.conteo, m); t.tiendas.add(m.cod); }
    const s = porSeccion.get(m.seccion);
    if (s) sumar(s, m);
    if (!(m.picker ?? '').trim()) {
      const p = pendientes.get(m.cod) ?? { secciones: new Set(), n: 0, tipos: new Set() };
      p.secciones.add(m.seccion); p.n++; p.tipos.add(tipoDe(m));
      pendientes.set(m.cod, p);
    }
  }
  const avance = avanceAsignacion(d.movimientos);

  const extras = new Map<TipoExtraReporte, Conteo>([['Agregados', vacio()], ['Extra', vacio()], ['Solicitudes', vacio()]]);
  let cheaf = 0;
  const todos: ExtraPlanilla[] = [...[...d.extras.porTienda.values()].flat(), ...d.extras.fueraDelDia];
  for (const x of todos) {
    if (x.tipo === 'Abastecimiento') continue;   // movimiento de sección de una tienda que hoy no despacha
    const c = extras.get(TIPO_EXTRA[x.tipo]);
    if (!c) continue;
    sumar(c, x);
    if (x.tipo === 'Agregado' && /cheaf/i.test(`${x.etiqueta} ${x.origin}`)) cheaf++;
  }

  // Las unidades de cada tipo: las de sus tiendas, cada tienda en su tipo principal.
  const tiposTienda = tiposDesdeMovimientos(d.movimientos);
  const palletsTipo = new Map<TipoMovimiento, PalletsDelDia>();
  for (const [cod, u] of Object.entries(d.palletsPorTienda ?? {})) {
    const t = tipoPrincipal(tiposTienda[cod]);
    if (t) palletsTipo.set(t, sumarPallets(palletsTipo.get(t) ?? sinPallets(), u));
  }

  const e = d.estados;
  return {
    dia: diaDelReporte(d.fecha),
    diaCorto: diaCorto(d.fecha),
    hora: d.hora,
    movimientos: { ...total, asignados: avance.asignados, pct: avance.pct, tiendasPorAsignar: avance.tiendas,
                   personasEnCurso: personasEnCurso(d.movimientos) },
    porTipo: ORDEN_TIPOS.map(tipo => {
      const t = porTipo.get(tipo)!;
      return { tipo, conteo: t.conteo, tiendas: [...t.tiendas].sort(),
               pallets: d.palletsPorTienda ? (palletsTipo.get(tipo) ?? sinPallets()) : null };
    }),
    extras: [...extras].map(([tipo, conteo]) => ({ tipo, conteo })),
    cheaf,
    porSeccion: SECCIONES.map(seccion => ({ seccion, conteo: porSeccion.get(seccion)! })),
    tiendas: { total: e.lista + e['en-curso'] + e['sin-empezar'], listas: e.lista, enCurso: e['en-curso'], sinEmpezar: e['sin-empezar'] },
    auditorias: d.auditorias,
    pallets: d.pallets,
    pendientes: [...pendientes].sort(([a], [b]) => a.localeCompare(b)).map(([cod, p]) => ({
      cod, n: p.n,
      secciones: SECCIONES.filter(s => p.secciones.has(s)),
      tipos: ORDEN_TIPOS.filter(t => p.tipos.has(t)),
    })),
  };
}

/** «1 lista», «8 listas». */
const n = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`;

/** «44 de 64», o «0» si no hubo. */
function hechosDe(c: Conteo): string {
  return c.total === 0 ? '0' : `${c.hechos} de ${c.total}`;
}

/** Las tiendas de un tipo, cortas: hasta tres por nombre, más que eso, cuántas. */
function tiendasCorto(cods: readonly string[]): string {
  return cods.length <= 3 ? cods.join(', ') : `${cods.length} tiendas`;
}

/**
 * «97 unidades: Pallets 24 · Bultos 7 · Chocolates 61 · Otros 5»: el total y de qué son. Sin ninguna, solo «0 unidades»:
 * tres ceros no dicen nada.
 */
export function unidadesDesglosadas(p: PalletsDelDia): string {
  const total = `${p.total} ${p.total === 1 ? 'unidad' : 'unidades'}`;
  return p.total === 0 ? total : `${total}: ${partesPallets(p).join(' · ')}`;
}

/** «Pallets 24 · Bultos 7 · Chocolates 61»: los tres de siempre, y los demás solo si hubo. */
export function partesPallets(p: PalletsDelDia): string[] {
  const partes = [`Pallets ${p.pallets}`, `Bultos ${p.bultos}`, `Chocolates ${p.chocolates}`];
  if (p.contenedores) partes.push(`Contenedores ${p.contenedores}`);
  if (p.congelados) partes.push(`Congelados ${p.congelados}`);
  if (p.otros) partes.push(`Otros ${p.otros}`);
  return partes;
}

const ROTULO_TIPO: Record<TipoMovimiento, string> = {
  Urgencia: '🚨 URGENCIA', Abastecimiento: 'ABASTECIMIENTO', Apertura: 'APERTURA',
};

/** La línea de pendientes de un tipo, «⏳ 2 en curso · 21 por asignar», o `null` si no falta nada. */
function faltaDe(c: Conteo): string | null {
  const partes = [c.enCurso && `${c.enCurso} en curso`, c.porAsignar && `${c.porAsignar} por asignar`].filter(Boolean);
  return partes.length ? `⏳ ${partes.join(' · ')}` : null;
}

/**
 * El texto para pegar en WhatsApp o en un correo. Los asteriscos son la negrita de WhatsApp y
 * «> » la cita: arriba va el resumen, que es lo que se alcanza a leer sin abrir el mensaje.
 */
export function textoReporte(r: ReporteDia): string {
  const m = r.movimientos;
  const ag = r.extras.find(x => x.tipo === 'Agregados')!.conteo;
  const ex = r.extras.find(x => x.tipo === 'Extra')!.conteo;
  const so = r.extras.find(x => x.tipo === 'Solicitudes')!.conteo;

  const resumen: string[] = [];
  if (m.total === 0) {
    resumen.push('*Sin movimientos del día*');
  } else {
    resumen.push(`*${n(m.total, 'movimiento', 'movimientos')} · ${m.pct}% asignado*`);
    resumen.push(`Hechos ${m.hechos} · En curso ${m.enCurso}`
      + (m.enCurso > 0 ? ` · ${n(m.personasEnCurso, 'persona', 'personas')} en curso` : ''));
    if (m.porAsignar === 0) {
      resumen.push('Nada por asignar ✅');
    } else {
      const cods = r.pendientes.map(p => p.cod);
      resumen.push(cods.length <= 3
        ? `Por asignar ${m.porAsignar}: ${cods.join(', ')}`
        : `Por asignar ${m.porAsignar}, en ${cods.length} tiendas`);
      const secs = r.porSeccion.filter(s => s.conteo.porAsignar > 0);
      if (secs.length) resumen.push(secs.map(s => `${s.seccion} ${s.conteo.porAsignar}`).join(' · '));
    }
  }
  if (r.pallets) {
    const p = r.pallets;
    resumen.push(p.total === 0 ? '*0 unidades*' : `*${p.total} ${p.total === 1 ? 'unidad' : 'unidades'}:* ${partesPallets(p).join(' · ')}`);
    if (p.total > 0) resumen.push(`Pesadas en Bodega: ${p.pesados} de ${p.total}`);
  }
  if (r.tiendas.total) {
    resumen.push(`*${r.tiendas.listas} de ${n(r.tiendas.total, 'tienda', 'tiendas')}* ${r.tiendas.listas === 1 ? 'lista' : 'listas'}`);
  }

  const l: string[] = [`*REPORTE PICKING · ${r.diaCorto} · ${r.hora}*`, '', ...resumen.map(x => `> ${x}`), ''];
  for (const t of r.porTipo) {
    const c = t.conteo;
    if (!c.total) continue;
    const quienes = t.tipo === 'Apertura' ? tiendasCorto(t.tiendas) : n(t.tiendas.length, 'tienda', 'tiendas');
    l.push(`*${ROTULO_TIPO[t.tipo]} · ${quienes}*`,
      `${c.hechos} de ${c.total} ${c.total === 1 ? 'hecho' : 'hechos'}${c.hechos === c.total ? ' ✅' : ''}`);
    if (t.pallets) {
      const pesadas = t.pallets.pesados > 0 ? ` · ${n(t.pallets.pesados, 'pesada', 'pesadas')}` : '';
      l.push(unidadesDesglosadas(t.pallets) + pesadas);
    }
    const falta = faltaDe(c);
    if (falta) l.push(falta);
    l.push('');
  }
  l.push('*AGREGADOS Y SOLICITUDES*',
    `Agregados ${hechosDe(ag)} (Cheaf ${r.cheaf})`,
    `Solicitudes ${hechosDe(so)} · Extra ${hechosDe(ex)}`, '',
    '*AUDITORÍAS*',
    `${n(r.auditorias.validadas, 'validada', 'validadas')} · ${r.auditorias.enCurso} en curso`);
  return l.join('\n');
}

const esc = (s: string | number) => String(s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** La hoja para imprimir o guardar en PDF: lo mismo de la pantalla, en blanco y negro. */
export function htmlReporte(r: ReporteDia): string {
  const filaConteo = (nombre: string, c: Conteo, fuerte = false) =>
    `<tr${fuerte ? ' class="tot"' : ''}><td>${nombre}</td><td class="n">${c.hechos}</td><td class="n">${c.enCurso}</td>`
    + `<td class="n">${c.porAsignar}</td><td class="n">${c.total}</td><td class="n">${c.lineas.toLocaleString('es-CL')}</td></tr>`;
  const cab = '<tr><th>Tipo</th><th class="n">Hechos</th><th class="n">En curso</th><th class="n">Por asignar</th><th class="n">Total</th><th class="n">Líneas</th></tr>';
  const tipos = r.porTipo.map(t => filaConteo(esc(t.tipo) + (t.tipo === 'Apertura' && t.tiendas.length ? ` · ${esc(tiendasCorto(t.tiendas))}` : ''), t.conteo)).join('')
    + r.extras.map(x => filaConteo(esc(x.tipo === 'Agregados' ? 'Agregados (Cheaf incluido)' : x.tipo), x.conteo)).join('');
  const totalTipos: Conteo = [...r.porTipo.map(t => t.conteo), ...r.extras.map(x => x.conteo)].reduce((a, c) => ({
    hechos: a.hechos + c.hechos, enCurso: a.enCurso + c.enCurso, porAsignar: a.porAsignar + c.porAsignar,
    total: a.total + c.total, lineas: a.lineas + c.lineas }), vacio());
  const secciones = r.porSeccion.map(s => filaConteo(esc(s.seccion), s.conteo)).join('');
  const m = r.movimientos;
  const pendientes = r.pendientes.length
    ? '<ul class="pend">' + r.pendientes.map(p => `<li><b>${esc(p.cod)}</b> ${esc(p.tipos.includes('Apertura') && p.tipos.length === 1 ? 'Apertura: ' : '')}${esc(p.secciones.join(', '))} <span class="n">${p.n}</span></li>`).join('') + '</ul>'
    : '<p>Nada por asignar.</p>';
  const pallets = r.pallets
    ? `<p><b>${r.pallets.total}</b> unidades: ${esc(partesPallets(r.pallets).join(' · '))}. Ya pesadas en Bodega: <b>${r.pallets.pesados}</b>.</p>`
    : '<p>No se pudieron leer los pallets de Picking.</p>';
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Reporte ${esc(r.dia)} ${esc(r.hora)}</title><style>
  @page { size: letter portrait; margin: 12mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font-family: Barlow, system-ui, sans-serif; color: #111827; font-size: 12px; }
  h1 { font-size: 20px; margin: 0; } h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; margin: 16px 0 6px; }
  .cab { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111827; padding-bottom: 6px; }
  .cifras { display: flex; gap: 28px; } .cifras div { display: flex; flex-direction: column; } .cifras b { font-size: 22px; }
  table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #9CA3AF; padding: 3px 6px; text-align: left; }
  th { background: #E5E7EB; font-size: 10px; text-transform: uppercase; } .n { text-align: right; font-variant-numeric: tabular-nums; }
  tr.tot td { font-weight: 800; background: #F3F4F6; }
  ul.pend { columns: 2; margin: 0; padding-left: 16px; } ul.pend li { break-inside: avoid; padding: 1px 0; }
  </style></head><body>
  <div class="cab"><h1>Reporte del día · ${esc(r.dia)} · ${esc(r.hora)}</h1><span>Kios Club · CD Recoleta</span></div>
  <h2>Movimientos</h2>
  <div class="cifras"><div><b>${m.total}</b>del día</div><div><b>${m.hechos}</b>hechos</div><div><b>${m.enCurso}</b>en curso</div>
    <div><b>${m.personasEnCurso}</b>${m.personasEnCurso === 1 ? 'persona' : 'personas'} en curso</div>
    <div><b>${m.porAsignar}</b>por asignar${m.tiendasPorAsignar ? ` · ${m.tiendasPorAsignar} tiendas` : ''}</div><div><b>${m.pct}%</b>asignado (${m.asignados} de ${m.total})</div></div>
  <h2>Por tipo</h2><table>${cab}${tipos}${filaConteo('Total', totalTipos, true)}</table>
  <h2>Por sección</h2><table>${cab.replace('Tipo', 'Sección')}${secciones}</table>
  <h2>Tiendas</h2><p>${r.tiendas.total} del día: <b>${r.tiendas.listas}</b> ${r.tiendas.listas === 1 ? 'lista' : 'listas'} · <b>${r.tiendas.enCurso}</b> en curso · <b>${r.tiendas.sinEmpezar}</b> sin empezar.</p>
  <h2>Auditorías</h2><p><b>${r.auditorias.validadas}</b> ${r.auditorias.validadas === 1 ? 'validada' : 'validadas'} · <b>${r.auditorias.enCurso}</b> en curso.</p>
  <h2>Pallets desde Picking</h2>${pallets}
  <h2>Con movimientos por asignar${r.pendientes.length ? ` (${r.pendientes.length} tiendas)` : ''}</h2>${pendientes}
  </body></html>`;
}
