// «Imprimir lo que se ve»: la misma tabla de Estadísticas, con la especialidad, el período y el orden que estén
// puestos. Módulo puro: entran los textos ya armados por la pantalla, sale la hoja HTML.
//
// Hasta el 28/12/2026, «Imprimir» sacaba otra tabla: las columnas de antes del rediseño, en orden alfabético y
// siempre «Todas». El coordinador aprobó que se imprima lo mismo que se está mirando (maqueta «Bodega y
// Estadísticas», https://claude.ai/artifact/SFxhUGNP1taLkmSifUVzSg).

import { escapeHtml } from '@/lib/escapeHtml';

export interface CeldaImpresa {
  valor: string;
  /** Lo que va debajo, en ámbar: «como la hoja 227», «Tiempo Picking 94,7». */
  notas?: string[];
}

export interface FilaImpresa {
  /** `null` = sin puesto (pocas operaciones): va abajo, separada. */
  puesto: number | null;
  nombre: string;
  /** La cuenta de Odoo y de dónde salió el nombre. */
  detalle?: string;
  celdas: CeldaImpresa[];
  /** La flecha contra el período anterior, si se está mostrando. */
  vs?: string;
}

export interface HojaImpresa {
  /** «Seco», «Todas», … */
  titulo: string;
  /** «01/11 → 30/11». */
  periodo: string;
  /** «28/12 13:40». */
  generado: string;
  encabezados: string[];
  filas: FilaImpresa[];
  total: CeldaImpresa[];
  /** «▲3 ▼1 =2». Solo si la tabla tiene la columna contra el período anterior. */
  vsTotal?: string;
  /** Lo que la pantalla avisa arriba de la tabla y también tiene que ir en el papel. */
  notas?: string[];
}

const celda = (c: CeldaImpresa) =>
  `<td class="r">${escapeHtml(c.valor)}${(c.notas ?? []).map(n => `<span class="nota">${escapeHtml(n)}</span>`).join('')}</td>`;

export function htmlParaImprimir(h: HojaImpresa): string {
  const conVs = h.filas.some(f => f.vs !== undefined);
  const columnas = 2 + h.encabezados.length + (conVs ? 1 : 0);
  const fila = (f: FilaImpresa) => `<tr${f.puesto === null ? ' class="sin"' : ''}>
<td class="p">${f.puesto ?? ''}</td><td class="nom">${escapeHtml(f.nombre)}${f.detalle ? `<span class="det">${escapeHtml(f.detalle)}</span>` : ''}</td>
${f.celdas.map(celda).join('')}${conVs ? `<td class="r">${escapeHtml(f.vs ?? '—')}</td>` : ''}</tr>`;
  const conPuesto = h.filas.filter(f => f.puesto !== null);
  const sinPuesto = h.filas.filter(f => f.puesto === null);
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Estadísticas de pickers · ${escapeHtml(h.titulo)} · ${escapeHtml(h.periodo)}</title>
<style>
@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,-apple-system,sans-serif;font-size:11.5px;color:#111}
header{display:flex;align-items:flex-end;justify-content:space-between;margin-bottom:10px;padding-bottom:8px;border-bottom:2px solid #1E293B}
h1{font-size:18px;font-weight:800;color:#1E293B}.sub{font-size:12px;color:#555;margin-top:2px}.meta{font-size:10.5px;color:#777;text-align:right}
.notas{margin:0 0 8px;font-size:10.5px;color:#92400E}
table{width:100%;border-collapse:collapse}
th{background:#1E293B;color:#fff;padding:6px 7px;font-weight:600;text-align:right;white-space:nowrap;font-size:10.5px}
th.l{text-align:left}td{padding:5px 7px;border-bottom:1px solid #E2E8F0;vertical-align:top}
td.r{text-align:right;font-variant-numeric:tabular-nums}td.p{width:26px;color:#475569;font-weight:700}
td.nom{font-weight:600}.det{display:block;font-weight:400;font-size:10px;color:#64748B}
.nota{display:block;font-size:9.5px;color:#B45309}
tr.sep td{background:#F1F5F9;color:#475569;font-size:10.5px}tr.sin td{color:#475569}
tr.tot td{background:#F1F5F9;font-weight:700;border-top:2px solid #CBD5E1}
footer{margin-top:8px;font-size:9.5px;color:#888;text-align:right}
.imprimir{margin-top:12px;padding:8px 20px;background:#1E293B;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer}
@media print{.imprimir{display:none}}
</style></head><body>
<header><div><h1>Estadísticas de pickers · ${escapeHtml(h.titulo)}</h1><div class="sub">${escapeHtml(h.periodo)} · desde Odoo</div></div>
<div class="meta">Generado el ${escapeHtml(h.generado)}<br>${conPuesto.length + sinPuesto.length} personas</div></header>
${(h.notas ?? []).map(n => `<p class="notas">${escapeHtml(n)}</p>`).join('')}
<table><thead><tr><th class="l">#</th><th class="l">Persona</th>${h.encabezados.map(e => `<th>${escapeHtml(e)}</th>`).join('')}${conVs ? '<th>VS. PERÍODO ANTERIOR</th>' : ''}</tr></thead>
<tbody>${conPuesto.map(fila).join('')}${sinPuesto.length ? `<tr class="sep"><td colspan="${columnas}">Con pocas operaciones, sin puesto</td></tr>${sinPuesto.map(fila).join('')}` : ''}
<tr class="tot"><td></td><td>Total / promedio</td>${h.total.map(celda).join('')}${conVs ? `<td class="r">${escapeHtml(h.vsTotal ?? '')}</td>` : ''}</tr></tbody></table>
<footer>KiosClub · Seguimiento › Estadísticas</footer>
<button class="imprimir" onclick="window.print()">Imprimir</button>
</body></html>`;
}
