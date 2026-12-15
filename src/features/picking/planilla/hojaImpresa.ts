// Las hojas que se imprimen desde Seguimiento › Planilla: la PLANILLA (una fila por tienda) y el
// DETALLE (una fila por movimiento). Módulo puro: entran los datos, sale el HTML de la ventana de
// impresión.
//
// Vivía al final de `components/PlanillaTab.tsx`. Se movió acá sin cambios de fondo para poder
// probarla: vitest no puede abrir los `.tsx` de este repositorio (`jsx: preserve`), y la hoja
// impresa es justo lo que se firma y se entrega. Lo único nuevo al moverla son las filas
// intercaladas de la Planilla y su nota al pie (mockup aprobado el 02/12/2026).

import { SECCIONES, porAsignacion, type MovimientoPlanilla, type Planilla } from './armarPlanilla';
import { claveCelda, type AuditorCelda } from './auditores';
import { marcaBackorder } from './backorders';
import { duracionMinutos, formatearDuracion, horaChile } from './horasPlanilla';
import { COLOR_ZONA } from './zonaPlanilla';

/** Escapa lo que va al HTML de impresión: los nombres y los códigos vienen de Odoo. */
function esc(s: string | number): string {
  return String(s).replace(/[&<>"]/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] as string));
}

/** En papel los nombres se abrevian: «Cristobal Labra» → «C. Labra». */
function corto(s: string): string {
  const p = s.trim().split(/\s+/);
  return p.length < 2 ? s : `${p[0][0]}. ${p.slice(1).join(' ')}`;
}

const CSS_IMPRESION = `
  @page { size: letter landscape; margin: 10mm; }
  /* Sin print-color-adjust, Chrome no imprime fondos a menos que se marque «Gráficos de fondo» en
     el cuadro de impresión: la franja de las filas, el gris de «sin carga» y el color de cada zona
     saldrían en blanco sin ningún aviso. */
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font-family: Barlow, system-ui, sans-serif; color: #111827; }
  /* table-layout fixed: las columnas obedecen su ancho y un nombre largo se parte en dos líneas
     en vez de empujar la tabla fuera del margen. La cuenta está en htmlPlanilla. */
  table { width: 100%; border-collapse: collapse; font-size: 10px; table-layout: fixed; }
  th, td { border: 1px solid #9CA3AF; padding: 1px 4px; text-align: left; vertical-align: top; }
  th { background: #DBEAFE; font-size: 7.5px; font-weight: 800; text-transform: uppercase;
       letter-spacing: .03em; border-color: #111827; }
  .der { text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
  .cod { font-family: ui-monospace, monospace; font-weight: 700; }
  /* Filas intercaladas, una blanca y una gris suave, para seguir cada tienda con la vista a lo
     largo de las 14 columnas. Pedido y aprobado por el coordinador sobre el mockup el 02/12/2026.
     La franja va por CLASE en la fila y no con :nth-child: así no se corre si algún día entra a la
     tabla una fila que no es una tienda. La celda de la tienda no la toma: su color de zona va en
     línea y le gana. */
  tr.par > td { background: #ECEFF3; }
  /* «Sin carga» pasa a un gris más oscuro que la franja: con el #E5E7EB de antes, en una fila par
     no se distinguía de una celda con carga. Más específica que la franja, gana también ahí. */
  td.nada, tr.par > td.nada { background: #D3D7DD; }
  /* Para escribir a mano: se deja más alta que una celda de texto y con el rótulo en gris, para
     que se lea como «esto lo completás vos» y no como un dato que el sistema no trajo. */
  td.aud { height: 15px; }
  th.aud { color: #4B5563; background: #EEF2F7; }
  /* Las palabras largas se parten antes que desbordar: con el layout fijo, el ancho manda. */
  /* Partir palabras tiene sentido en un nombre; en un número es un defecto: «10» se leía
     «1 0». Por eso la regla vive SOLO en las columnas de nombre, y las de número llevan
     nowrap para que no se partan pase lo que pase. */
  td.nom, td.aud { overflow-wrap: anywhere; }
  td.idx, td.cod, td.der { white-space: nowrap; }
  /* Un encabezado que no entre se RECORTA en su celda en vez de pisar la columna vecina: un
     recorte se ve y se arregla, una línea pisada parece un defecto de impresión. */
  th { overflow: hidden; white-space: nowrap; }
  .cab { display: flex; align-items: flex-end; justify-content: space-between;
         border-bottom: 2px solid #111827; padding-bottom: 5px; margin-bottom: 7px; }
  .firmas { display: flex; gap: 22px; margin-top: 12px; }
  .firma { width: 180px; }
  .firma .linea { height: 22px; border-bottom: 1px solid #111827; }
  .firma .rot { font-size: 8px; font-weight: 700; text-transform: uppercase;
                letter-spacing: .06em; margin-top: 2px; }
  /* Una hoja filtrada se firma igual que una completa: si no dice que le faltan tiendas, el
     que la recibe no tiene cómo saberlo. Por eso el aviso es una banda y no una nota al pie. */
  .recorte { background: #FEF3C7; border: 1.5px solid #D97706; border-radius: 3px;
             padding: 3px 7px; margin-bottom: 7px; font-size: 9.5px; letter-spacing: .02em; }
`;

const DIAS = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];

/**
 * «viernes 13 de noviembre». Para los avisos, donde la fecha tiene que leerse de un vistazo:
 * «2026-11-13» obliga a traducir mentalmente qué día de la semana fue, y es justo el dato que
 * dice si ese día se trabajó.
 *
 * Mediodía para que el día no se corra por zona horaria, igual que en `cabecera`.
 */
export function textoFechaLarga(fechaISO: string): string {
  const d = new Date(fechaISO + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return fechaISO;
  return d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
}

function cabecera(fecha: string, titulo: string, resumen: string, recorte = ''): string {
  // Mediodía para que el día no se corra por zona horaria, igual que `bandaApertura.ts`.
  const d = new Date(fecha + 'T12:00:00');
  const dia = DIAS[d.getDay()] ?? '';
  const largo = d.toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<div class="cab">
    <div><strong style="font-size:22px;letter-spacing:.04em">${esc(dia)}</strong>
      <span style="font-size:13px;margin-left:10px">${esc(largo)} · ${esc(titulo)}</span></div>
    <div style="text-align:right;font-size:9.5px">
      <div style="font-weight:700;text-transform:uppercase;letter-spacing:.07em">Kios Club · CD Recoleta</div>
      <div>${esc(resumen)}</div></div>
  </div>
  ${recorte ? `<div class="recorte"><strong>HOJA PARCIAL</strong> · solo ${esc(recorte)} ·
    no es el día completo</div>` : ''}`;
}

/** La nota de la hoja de la Planilla. La franja y el gris oscuro de «sin carga» se explican acá:
 *  quien recibe la hoja no vio el mockup. */
export const NOTA_PLANILLA = `Una fila por tienda, intercaladas en blanco y gris suave para seguir
  cada una con la vista. Cuando una sección tiene dos movimientos van apilados en la misma celda.
  El color de la tienda es su zona, el mismo del calendario impreso. Las celdas en gris oscuro no
  llevan carga. <strong>↳4</strong> = esa línea es el resto de un movimiento que ya se validó con
  4 registros; Odoo lo creó solo al validar, no es trabajo sin empezar.`;

/** La nota del Detalle: la de siempre. La franja no llegó a esta hoja. */
const NOTA_DETALLE = `Una fila por tienda. Cuando una sección tiene
  dos movimientos van apilados en la misma celda. El color de la tienda es su zona, el mismo del
  calendario impreso. Las celdas en gris no llevan carga.
  <strong>↳4</strong> = esa línea es el resto de un movimiento que ya se validó con 4 registros;
  Odoo lo creó solo al validar, no es trabajo sin empezar.`;

function firmas(nota: string): string {
  return `<div class="firmas">
  <div style="flex:1;font-size:8.5px;line-height:1.45">${nota}</div>
  <div class="firma"><div class="linea"></div><div class="rot">Supervisor de Picking</div></div>
  <div class="firma"><div class="linea"></div><div class="rot">Coordinador</div></div>
</div>`;
}

/** La hoja horizontal de la vista PLANILLA. */
/**
 * La hoja que se imprime y se firma.
 *
 * ── POR QUÉ `table-layout: fixed` Y ANCHOS EXPLÍCITOS ─────────────────────────────────────────
 *
 * Con el layout automático, un nombre largo ensancha su columna y empuja la tabla fuera del
 * margen: la hoja sale cortada y nadie se entera hasta que está impresa. Con `fixed` las columnas
 * obedecen el ancho declarado y el peor caso es un nombre en dos líneas.
 *
 * La cuenta, para que se pueda rehacer si cambia algo (carta apaisada, margen de 10 mm):
 *
 *     ancho útil .................................... 980 px
 *     fijas: # 26 + Tienda 50 + 4 secciones × 40 .... 236 px
 *     quedan para las 8 columnas de nombre .......... 744 px → 93 px cada una
 *     lo más largo que puede caer ahí:
 *       «↳118 B. Montecinos», 18 caracteres .........  ~76 px
 *
 * Medido el 16/11/2026 contra `picker_canonical_names`: las 31 cuentas tienen nombres de DOS
 * palabras, y el más largo abreviado son 13 caracteres («B. Montecinos», «D. Echeverria»).
 *
 * Desde el 02/12/2026 un apoyo lleva « (Apoyo)» detrás —«M. Castillo (Apoyo)», 19 caracteres,
 * ~80 px—, igual que en la etiqueta del pallet. Cabe; uno más largo pasa a dos líneas, que es el
 * peor caso que ya estaba aceptado arriba.
 *
 * ── DE DÓNDE SALE CADA ANCHO (y los dos que estuvieron mal) ──────────────────────────────────
 *
 * Ninguno es redondo: los tres se midieron contra lo que de verdad va adentro.
 *
 *   #        26 px  Dos dígitos a 7,5 px. Estuvo en 18 y el «10» se partía en «1 / 0»: con 8 px
 *                   de relleno quedaban 10 px de texto, y en la ventana de impresión **Barlow no
 *                   está cargada**, así que el sistema usa una fuente más ancha que la medida.
 *   Tienda   50 px  «41ANA» en monoespaciada ocupa ~38 px.
 *   Sección  40 px  No lo manda el número sino el ENCABEZADO: «COMIDA» son 6 letras a 7,5 px en
 *                   negrita mayúscula, ~32 px + 8 de relleno. Estuvo en 30 y el rótulo se salía
 *                   por encima de la línea de la columna vecina.
 *
 * Los dos defectos son de la misma causa: antes de fijar el ancho, la tabla se ensanchaba sola
 * para que todo entrara, y al fijarlo esos dos casos dejaron de caber. Por eso ahora los
 * encabezados llevan `overflow: hidden`: si alguien cambia una etiqueta por una más larga, se
 * recorta en su celda en vez de pisar a la vecina.
 *
 * ── LA COLUMNA «AUDITOR» ──────────────────────────────────────────────────────────────────────
 *
 * Hasta el 19/11/2026 iba VACÍA a propósito, y el motivo escrito acá era: «el sistema no tiene de
 * dónde sacarla — en Odoo no hay un auditor por movimiento». **Esa premisa resultó falsa.** Al
 * auditar, Odoo crea un movimiento gemelo del original con la palabra AUDITORIA delante del
 * origen y el auditor como responsable; el origen dice tienda, sección y fecha. Ver
 * `planilla/auditores.ts`, donde está medido.
 *
 * Así que ahora imprime **lo que haya al momento de dar clic**, y lo que todavía no se auditó
 * sigue saliendo en blanco para escribir a mano. Importa cuándo se imprime: el 19/11/2026 las
 * auditorías se cerraron entre las 13:12 y las 19:07, así que una hoja de media mañana sale casi
 * toda en blanco y una del cierre, casi toda llena. Decisión del coordinador, 19/11/2026.
 */
export function htmlPlanilla(p: Planilla, fecha: string,
                      auditores: ReadonlyMap<string, AuditorCelda[]>, recorte = ''): string {
  const th = ['<th style="width:26px">#</th>', '<th style="width:50px">Tienda</th>'];
  for (const s of SECCIONES) {
    th.push(`<th class="der" style="width:40px">${esc(s === 'Chocolates' ? 'Choc.' : s)}</th>`);
    th.push('<th>Usuario</th>');
    th.push('<th class="aud">Auditor</th>');
  }

  const trs = p.filas.map((f, i) => {
    const c = COLOR_ZONA[f.zona];
    const tds = [
      `<td class="idx" style="text-align:center;font-size:7.5px;color:#6B7280">${i + 1}</td>`,
      `<td class="cod" style="background:${c.bg};color:${c.text};border-left:3px solid ${c.border}">${esc(f.cod)}</td>`,
    ];
    for (const s of SECCIONES) {
      const celda = f.celdas[s];
      const clase = celda.length === 0 ? 'nada' : '';
      tds.push(`<td class="der ${clase}">${celda.map(x => esc(x.registros)).join('<br>')}</td>`);
      tds.push(`<td class="nom ${clase}" style="font-size:9px">${
        celda.map(x => {
          // La marca ↳4 va ANTES del nombre: en papel la columna es angosta y lo primero que se
          // lee tiene que ser que esta línea quedó de otra.
          const m = x.backorderDe ? esc(marcaBackorder(x.backorderDe)) + ' ' : '';
          // «(Apoyo)» lo pone el dato, igual que en la etiqueta del pallet. A olas va solo el nombre.
          return m + esc(x.picker ? corto(x.picker) + (x.apoyo ? ' (Apoyo)' : '') : x.backorderDe ? '' : '—');
        }).join('<br>')}</td>`);
      // Lo que ya se auditó sale impreso; lo que no, en blanco para escribir a mano. Una sección
      // sin carga lleva el mismo gris que su «Usuario»: no hay nada que auditar ahí y pedir una
      // firma sobre una celda vacía confunde.
      const quienes = auditores.get(claveCelda(f.cod, s)) ?? [];
      tds.push(`<td class="aud ${clase}" style="font-size:8px">${
        quienes.map(a => esc(corto(a.nombre))).join('<br>')}</td>`);
    }
    return `<tr${i % 2 ? ' class="par"' : ''}>` + tds.join('') + '</tr>';
  });

  const tot = ['<td></td>', '<td style="font-size:8px;font-weight:800">TOTAL</td>'];
  for (const s of SECCIONES) {
    tot.push(`<td class="der">${p.totales[s]}</td>`);
    tot.push('<td></td>');
    tot.push('<td class="aud"></td>');
  }

  const conCarga = p.filas.filter(f => !f.sinCarga).length;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
    <title>Planilla ${esc(fecha)}</title><style>${CSS_IMPRESION}</style></head><body>
    ${cabecera(fecha, 'Abastecimiento Seco', `${p.filas.length} tiendas · ${conCarga} con carga`, recorte)}
    <table><thead><tr>${th.join('')}</tr></thead><tbody>${trs.join('')}
      <tr style="background:#E8EDF3">${tot.join('')}</tr></tbody></table>
    ${firmas(NOTA_PLANILLA)}</body></html>`;
}

/** La lista con horas de la vista DETALLE. */
export function htmlDetalle(movs: MovimientoPlanilla[], fecha: string, recorte = ''): string {
  const trs = [...movs].sort(porAsignacion).map(m => `<tr>
      <td class="cod">${esc(m.cod)}</td>
      <td>${esc(m.seccion)}</td>
      <td>${m.backorderDe ? esc(marcaBackorder(m.backorderDe)) + ' ' : ''}${esc(m.picker ? m.picker + (m.apoyo ? ' (Apoyo)' : '') : m.backorderDe ? '' : '—')}</td>
      <td class="der">${m.registros}</td>
      <td>${esc(horaChile(m.asignadoEn) || '—')}</td>
      <td>${esc(horaChile(m.validadoEn) || '—')}</td>
      <td class="der">${esc(formatearDuracion(duracionMinutos(m.asignadoEn, m.validadoEn)))}</td>
    </tr>`);
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
    <title>Detalle ${esc(fecha)}</title><style>${CSS_IMPRESION}</style></head><body>
    ${cabecera(fecha, 'Abastecimiento Seco · detalle', `${movs.length} movimientos`, recorte)}
    <table><thead><tr><th>Tienda</th><th>Sección</th><th>Usuario</th><th class="der">Registros</th>
      <th>Inicio</th><th>Validado</th><th class="der">Duración</th></tr></thead>
      <tbody>${trs.join('')}</tbody></table>
    ${firmas(NOTA_DETALLE)}</body></html>`;
}
