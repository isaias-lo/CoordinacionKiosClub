// «Imprimir lo que se ve» desde la pestaña «Como la hoja del bono»: la misma tabla, solo con el equipo (30/12/2026).
// Módulo puro: entra la tabla ya calculada (`tablaBono`), sale la hoja HTML.
//
// Hasta el 30/12/2026, el botón imprimía la tabla de «Rendimiento» aunque se estuviera mirando el bono. Ahora, en esa
// pestaña, imprime el bono, y solo a quien tiene «Sí» en «Indefinido» o en «Termina mes» (pedido del coordinador: los
// de otras áreas no van en el papel; sus números siguen en pantalla, en «Todo» y en «Bono» del respaldo). Igual que
// la pantalla, sin puntos ni monto: siguen en la hoja, para la jefatura (decisión del 30/12/2026).

import { escapeHtml } from '@/lib/escapeHtml';
import { partirPorEquipo, TEXTO_DEL_AVISO, textoVsAnterior, type Bloque, type FilaBono, type TablaBono } from './bonoComoLaHoja';
import { miles } from './estadisticas';

export interface HojaDelBono {
  tabla: TablaBono;
  /** «diciembre 2026». */
  mes: string;
  desde: string;
  hasta: string;
  /** «30/12 18:40». */
  generado: string;
}

const dec = (n: number, d = 1) => n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (n: number) => `${Math.round(n * 100)} %`;
const corta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const td = (valor: string, notas: string[] = []) =>
  `<td class="r">${escapeHtml(valor)}${notas.map(n => `<span class="nota">${escapeHtml(n)}</span>`).join('')}</td>`;

function bloque(titulo: string, xs: FilaBono[], b: Bloque, objetivo: number): string {
  if (xs.length === 0) return '';
  const seco = b === 'Seco';
  const U = xs.reduce((t, f) => t + f.unidades, 0), H = xs.reduce((t, f) => t + f.horas, 0);
  const enc = ['Unidades hoja', 'Aporte', 'Horas reales', ...(seco ? ['Cumpl. horas'] : []), 'CPH', ...(seco ? ['Mínimo'] : []),
    'Vs. anterior'];
  const filas = xs.map((f, i) => `<tr><td class="p">${i + 1}</td><td class="nom">${escapeHtml(f.persona)}</td>
${td(miles(f.unidades))}${td(`${U > 0 ? dec((f.unidades / U) * 100) : '0'} %`)}${td(dec(f.horas, 2))}
${seco ? td(pct(f.cumplimiento), [`a la fecha ${pct(f.aLaFecha)}`, `factor ${dec(f.factorHoras, 2)}`]) : ''}
${td(miles(f.cph), seco ? [`×${dec(f.factorRitmo, 2)}`] : [])}${seco ? td(f.cumpleMinimo ? 'Sí' : 'No') : ''}${td(textoVsAnterior(f))}
<td class="av">${escapeHtml(f.avisos.map(a => TEXTO_DEL_AVISO[a]).join(' · '))}</td></tr>`).join('');
  const total = `<tr class="tot"><td></td><td>Total</td>${td(miles(U))}${td('100 %')}${td(dec(H, 2))}${seco ? '<td></td>' : ''}
${td(H > 0 ? dec(U / H) : '—', seco ? [`objetivo ${dec(objetivo)}`] : [])}${seco ? '<td></td>' : ''}<td></td><td></td></tr>`;
  return `<h2>${escapeHtml(titulo)} <span>${xs.length} ${xs.length === 1 ? 'persona' : 'personas'}</span></h2>
<table><thead><tr><th class="l">#</th><th class="l">Persona</th>${enc.map(e => `<th>${escapeHtml(e)}</th>`).join('')}<th class="l">Qué mirar</th></tr></thead>
<tbody>${filas}${total}</tbody></table>`;
}

export function htmlDelBono(h: HojaDelBono): string {
  const t = h.tabla;
  const { equipo, fuera } = partirPorEquipo(t);
  const seco = equipo.filter(f => f.bloque === 'Seco');
  const cong = equipo.filter(f => f.bloque === 'Congelados- Chocolate');
  const quien = t.conEquipo
    ? `Solo el equipo: quien tiene «Sí» en Indefinido o en Termina mes.${fuera.length > 0
      ? ` ${fuera.length} ${fuera.length === 1 ? 'persona queda' : 'personas quedan'} fuera de esta hoja (otras áreas, practicantes o apoyos): sus números siguen en la app y en «Todo» del respaldo.`
      : ''}`
    : 'Nadie tiene todavía «Sí» en Indefinido ni en Termina mes: salen todos. Al marcarlos en «Bono» del respaldo, sale solo el equipo.';
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Bono · ${escapeHtml(h.mes)} · solo el equipo</title>
<style>
@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,-apple-system,sans-serif;font-size:11.5px;color:#111}
header{display:flex;align-items:flex-end;justify-content:space-between;margin-bottom:8px;padding-bottom:8px;border-bottom:2px solid #1E293B}
h1{font-size:18px;font-weight:800;color:#1E293B}.sub{font-size:12px;color:#555;margin-top:2px}.meta{font-size:10.5px;color:#777;text-align:right}
.reglas{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:10.5px;color:#334155;margin-bottom:4px}
.quien{font-size:10.5px;color:#475569;margin-bottom:10px}
h2{font-size:13px;color:#1E293B;margin:12px 0 4px}h2 span{font-weight:400;color:#64748B;font-size:11px}
table{width:100%;border-collapse:collapse;break-inside:auto}tr{break-inside:avoid}
th{background:#1E293B;color:#fff;padding:6px 7px;font-weight:600;text-align:right;white-space:nowrap;font-size:10.5px}
th.l{text-align:left}td{padding:5px 7px;border-bottom:1px solid #E2E8F0;vertical-align:top}
td.r{text-align:right;font-variant-numeric:tabular-nums}td.p{width:26px;color:#475569;font-weight:700}
td.nom{font-weight:600}td.av{font-size:10px;color:#92400E}.nota{display:block;font-size:9.5px;color:#64748B}
tr.tot td{background:#F1F5F9;font-weight:700;border-top:2px solid #CBD5E1}
footer{margin-top:10px;font-size:9.5px;color:#888;text-align:right}
.imprimir{margin-top:12px;padding:8px 20px;background:#1E293B;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer}
@media print{.imprimir{display:none}}
</style></head><body>
<header><div><h1>Bono · ${escapeHtml(h.mes)}</h1><div class="sub">${escapeHtml(corta(h.desde))} → ${escapeHtml(corta(h.hasta))} · como la hoja del bono, desde Odoo</div></div>
<div class="meta">Generado el ${escapeHtml(h.generado)}<br>${equipo.length} ${equipo.length === 1 ? 'persona' : 'personas'}</div></header>
<div class="reglas"><span><b>Meta:</b> 6 h 30 × ${escapeHtml(dec(t.diasHabiles, 2))} días hábiles = ${escapeHtml(dec(t.meta))} h</span>
<span><b>Objetivo CPH:</b> ${escapeHtml(dec(t.objetivo))}, el promedio de Seco</span>
<span><b>Mínimo:</b> ${escapeHtml(miles(t.minimo))} u, percentil 20 de Seco que termina el mes</span></div>
<p class="quien">${escapeHtml(quien)}</p>
${bloque('Bloque principal · Seco', seco, 'Seco', t.objetivo)}
${bloque('Congelados- Chocolate', cong, 'Congelados- Chocolate', t.objetivo)}
<footer>Sin puntos ni monto: están en la hoja «Bono» del respaldo. KiosClub · Seguimiento › Estadísticas</footer>
<button class="imprimir" onclick="window.print()">Imprimir</button>
</body></html>`;
}
