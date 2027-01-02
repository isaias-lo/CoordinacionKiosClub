// La hoja impresa del bono: UNA página carta horizontal, la que se muestra en Etiquetado (31/12/2026). Módulo puro: entra
// la tabla ya calculada (`tablaBono`), sale la hoja HTML.
//
// ── POR QUÉ UNA SOLA ──────────────────────────────────────────────────────────────────────────
//
// Hasta el 31/12/2026 había dos: esta (A4, sin pedidos ni SKU; con un mes entero daba 3 páginas) y la pestaña «Bono del
// equipo» del respaldo (#984), que todavía no se había creado. El coordinador aprobó una sola, a la vista de todos en
// Etiquetado: maqueta https://claude.ai/artifact/CmsUbdZ993yhnff4d3vRzL. «Bono del equipo» salió de `planillaFormulas.ts`.
//
// ── QUÉ LLEVA ─────────────────────────────────────────────────────────────────────────────────
//
//   · Solo el equipo: quien tiene «Sí» en «Indefinido» o en «Termina mes» (`partirPorEquipo`, del #984).
//   · Tres recuadros, Seco, Chocolate y Congelados, ordenados por unidades (31/12/2026: cada uno se compara con los de
//     su área). Chocolate y Congelados son un solo bloque del bono —se paga por unidades y la meta de horas no le cambia
//     nada—, así que en esos dos no van «cumple horas» ni «factor horas». Cada persona del bloque va al área donde tuvo
//     más horas en el período (`areaImpresa`); quien trabajó en las dos sale una vez, con todo lo suyo.
//   · Pedidos y SKU (productos por movimiento, #985), unidades como la hoja, aporte, horas, cumple horas, factor horas y
//     CPH, con el total de cada bloque. Los números son los de la pantalla: aquí no se calcula nada nuevo.
//   · Sin puntos, sin montos y sin «Qué mirar»: se muestra a todos (decisión del 30/12/2026).
//   · En gris, quien la jefatura marcó como Auditoría (columna T de «Bono»). Sin marca, nadie va en gris.
//   · Se lee en blanco y negro: los fondos se fuerzan al imprimir y la fila gris también tiene el texto en cursiva.

import { escapeHtml } from '@/lib/escapeHtml';
import { fechaChileDe } from '@/lib/fechaChile';
import { partirPorEquipo, type FilaBono, type TablaBono } from './bonoComoLaHoja';
import { miles } from './estadisticas';
import { fechaHoraCorta } from './listaNoValidadas';

export interface HojaDelBono {
  tabla: TablaBono;
  /** «diciembre 2026». */
  mes: string;
  desde: string;
  hasta: string;
  /**
   * Hasta qué día llegan los datos (31/12/2026). `desde` y `hasta` son el mes entero, que es contra lo que se mide la meta;
   * a mitad de mes el encabezado decía «Del 1 al 31» sobre números que llegaban al 15.
   */
  datosHasta: string;
  /** «30/12 18:40». */
  generado: string;
  /** Cuándo se pidieron los datos a Odoo (ISO). Se puede imprimir hoy lo que se cargó ayer. */
  cargadoEn: string;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dec = (n: number, d = 1) => n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (n: number) => `${Math.round(n * 100)} %`;

/** «Del 1 al 31 de diciembre de 2026», o con los dos meses si el período los cruza. */
export function periodoLargo(desde: string, hasta: string): string {
  const [a1, m1, d1] = desde.split('-').map(Number), [a2, m2, d2] = hasta.split('-').map(Number);
  if (!a1 || !a2) return '';
  if (desde === hasta) return `${d2} de ${MESES[m2 - 1]} de ${a2}`;
  if (a1 === a2 && m1 === m2) return `Del ${d1} al ${d2} de ${MESES[m2 - 1]} de ${a2}`;
  return `Del ${d1} de ${MESES[m1 - 1]}${a1 !== a2 ? ` de ${a1}` : ''} al ${d2} de ${MESES[m2 - 1]} de ${a2}`;
}

/**
 * El período del encabezado. Con el mes sin terminar, hasta donde llegan los datos, y lo dice. Cargado el ÚLTIMO día
 * también: a las 10:00 del 31 decía «Del 1 al 31» a secas y se leía como el mes cerrado (31/12/2026).
 */
export function periodoImpreso(desde: string, hasta: string, datosHasta: string, cargadoEn: string): string {
  const dia = fechaChileDe(cargadoEn);
  const notas = [
    datosHasta < hasta ? 'mes en curso' : '',
    dia && dia <= hasta ? `datos hasta el ${fechaHoraCorta(cargadoEn)}` : '',
  ].filter(Boolean).join(', ');
  return `${periodoLargo(desde, datosHasta < hasta ? datosHasta : hasta)}${notas ? ` (${notas})` : ''}`;
}

function bloque(titulo: string, xs: FilaBono[], conHoras: boolean): string {
  if (xs.length === 0) return '';
  const U = xs.reduce((t, f) => t + f.unidades, 0), H = xs.reduce((t, f) => t + f.horas, 0);
  const P = xs.reduce((t, f) => t + f.pedidos, 0), S = xs.reduce((t, f) => t + f.sku, 0);
  const prom = (k: 'cumplimiento' | 'factorHoras') => xs.reduce((t, f) => t + f[k], 0) / xs.length;
  const raya = '<td class="c">–</td>';
  const fila = (f: FilaBono, i: number) => `<tr${f.deAuditoria ? ' class="aud"' : ''}><td class="c">${i + 1}</td><td class="l">${escapeHtml(f.persona)}</td>`
    + `<td>${miles(f.pedidos)}</td><td>${miles(f.sku)}</td><td class="b">${miles(f.unidades)}</td>`
    + `<td>${U > 0 ? dec((f.unidades / U) * 100) : '0'} %</td><td>${dec(f.horas)}</td>`
    + (conHoras ? `<td>${pct(f.cumplimiento)}</td><td>${pct(f.factorHoras)}</td>` : raya + raya)
    + `<td class="b">${miles(f.cph)}</td></tr>`;
  const total = `<tr class="t"><td></td><td class="l">Total</td><td>${miles(P)}</td><td>${miles(S)}</td><td>${miles(U)}</td><td>100 %</td>`
    + `<td>${dec(H)}</td>${conHoras ? `<td>${pct(prom('cumplimiento'))}</td><td>${pct(prom('factorHoras'))}</td>` : raya + raya}`
    + `<td>${H > 0 ? miles(U / H) : '–'}</td></tr>`;
  return `<h2>${escapeHtml(titulo)} <span>${xs.length} ${xs.length === 1 ? 'persona' : 'personas'}</span></h2>
<table><colgroup><col style="width:4%"><col style="width:24%">${'<col style="width:9%">'.repeat(8)}</colgroup>
<tr class="h"><th>#</th><th class="l">Persona</th><th>Pedidos</th><th>SKU</th><th>Unidades</th><th>Aporte</th><th>Horas</th><th>Cumple h</th><th>Factor h</th><th>CPH</th></tr>
${xs.map(fila).join('\n')}
${total}</table>`;
}

export function htmlDelBono(h: HojaDelBono): string {
  const t = h.tabla;
  const { equipo } = partirPorEquipo(t);
  const de = (a: FilaBono['areaImpresa']) => equipo.filter(f => f.areaImpresa === a);
  const conGris = equipo.some(f => f.deAuditoria);
  const periodo = periodoImpreso(h.desde, h.hasta, h.datosHasta, h.cargadoEn);
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Productividad de Picking · ${escapeHtml(h.mes)}</title>
<style>
@page{size:Letter landscape;margin:7mm 11mm}*{box-sizing:border-box;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Inter,Arial,sans-serif;font-size:9.2pt;color:#111}
.top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.6pt solid #111;padding-bottom:2mm}
h1{font-size:16pt}.p{font-size:10pt;color:#333}.k{font-size:9pt;text-align:right;color:#222;line-height:1.4}
h2{font-size:11pt;margin:1.8mm 0 .7mm}h2 span{font-weight:400;font-size:9pt;color:#444}
table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:.5pt solid #9AA3AF;padding:.22mm 2mm;text-align:right;font-variant-numeric:tabular-nums}
.h th{background:#1E293B;color:#fff;font-size:8.8pt;border-color:#1E293B}.l{text-align:left}.c{text-align:center;color:#444}.b{font-weight:700}
.aud td{background:#E3E6EB;font-style:italic}.t td{background:#1E293B;color:#fff;font-weight:700;border-color:#1E293B}
.f{display:flex;justify-content:space-between;gap:8mm;font-size:8pt;color:#333;margin-top:2mm;line-height:1.4}
.imprimir{margin-top:12px;padding:8px 20px;background:#1E293B;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer}
@media screen{body{padding:16px;max-width:1100px;margin:auto}}@media print{.imprimir{display:none}}
</style></head><body>
<div class="top"><div><h1>Productividad de Picking</h1><div class="p">${escapeHtml(periodo)}</div></div>
<div class="k">Meta de horas: <b>${dec(t.meta)} h</b> (6 h 30 por día hábil)<br>Mínimo de unidades: <b>${miles(t.minimo)}</b> · CPH objetivo: <b>${miles(t.objetivo)}</b></div></div>
${bloque('Seco', de('Seco'), true)}
${bloque('Chocolate', de('Chocolate'), false)}
${bloque('Congelados', de('Congelados'), false)}
<div class="f"><div><b>Pedidos:</b> movimientos de tienda preparados. <b>SKU:</b> cada producto una vez por pedido. <b>Cumple h y Factor h:</b> horas contra la meta, solo en Seco. <b>Unidades:</b> cada pack cerrado cuenta como 1. <b>CPH:</b> unidades por hora de trabajo.${conGris ? ' En gris, equipo de Auditoría.' : ''} Ordenado de mayor a menor en unidades.${t.conEquipo ? '' : ' Nadie está marcado todavía como del equipo: salen todos.'}</div><div style="white-space:nowrap">Generado el ${escapeHtml(h.generado)}<br>Datos de Odoo al ${escapeHtml(fechaHoraCorta(h.cargadoEn))}</div></div>
<button class="imprimir" onclick="window.print()">Imprimir</button>
</body></html>`;
}
