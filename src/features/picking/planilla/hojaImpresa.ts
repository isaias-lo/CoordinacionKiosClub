// Las hojas que se imprimen desde Seguimiento › Planilla: la de SECO (Comida, Aseo y Hogar, una fila
// por tienda), la de CHOCOLATES (vertical, con el peso a mano) y el DETALLE (una fila por
// movimiento). Módulo puro: entran los datos, sale el HTML de la ventana de impresión.
//
// Desde el 15/12/2026 ninguna lleva firmas: el coordinador no las ve necesarias. Al pie queda solo
// la nota que explica cómo leer la hoja.
//
// Vivía al final de `components/PlanillaTab.tsx`. Se movió acá sin cambios de fondo para poder
// probarla: vitest no puede abrir los `.tsx` de este repositorio (`jsx: preserve`), y la hoja
// impresa es justo lo que se firma y se entrega. Lo único nuevo al moverla son las filas
// intercaladas de la Planilla y su nota al pie (mockup aprobado el 02/12/2026).

import { SECCIONES, porAsignacion, type CeldaPlanilla, type FilaPlanilla, type MovimientoPlanilla,
         type Planilla, type SeccionPlanilla } from './armarPlanilla';
import { claveCelda, type AuditorCelda } from './auditores';
import { marcaBackorder } from './backorders';
import { duracionMinutos, formatearDuracion, horaChile } from './horasPlanilla';
import { COLOR_ZONA } from './zonaPlanilla';
import { auditoresDelBloque, bloquesPorTipo, textoDeTipo, tiendasConUrgencia, tipoDe,
         type TipoMovimiento } from './tipoMovimiento';

/** Escapa lo que va al HTML de impresión: los nombres y los códigos vienen de Odoo. */
function esc(s: string | number): string {
  return String(s).replace(/[&<>"]/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] as string));
}

/**
 * Lo que se lee en la columna del nombre: la marca ↳ si la línea es el resto de otro movimiento,
 * el nombre ENTERO y « AP» si fue un apoyo. Hasta el 27/12/2026 decía « (Apoyo)», como la etiqueta
 * del pallet, pero era lo que más partía nombres en dos líneas (27 de 71 líneas el 24/12/2026); «AP»
 * lo eligió el coordinador para la Planilla, en pantalla y en papel. La etiqueta sigue con «(Apoyo)».
 *
 * Hasta el 15/12/2026 el nombre se abreviaba («Cristobal Labra» → «C. Labra») porque la hoja
 * horizontal tenía 8 columnas de nombre de 93 px. Sin la de Chocolates, que pasó a su propia hoja,
 * son 6 de ~130 px y el nombre entra completo. Pedido del coordinador.
 *
 * Texto plano: se escapa al armar el HTML. El largo sirve para medir la columna de Chocolates.
 */
export function lineaDeNombre(c: Pick<CeldaPlanilla, 'picker' | 'backorderDe' | 'apoyo'>): string {
  // La marca ↳4 va ANTES del nombre: lo primero que se lee tiene que ser que esta línea quedó de
  // otra.
  const marca = c.backorderDe ? marcaBackorder(c.backorderDe) + ' ' : '';
  return marca + (c.picker ? c.picker + (c.apoyo ? ' AP' : '') : c.backorderDe ? '' : '—');
}

/** La línea del nombre ya en HTML: la de `lineaDeNombre`, con «AP» en un recuadro chico. */
function nombreEnHoja(c: Pick<CeldaPlanilla, 'picker' | 'backorderDe' | 'apoyo'>): string {
  const texto = esc(lineaDeNombre({ ...c, apoyo: false }));
  return c.apoyo && c.picker ? `${texto} <span class="ap">AP</span>` : texto;
}

/**
 * ¿La hoja lleva la columna Tipo? Solo si ese día hay urgencia o apertura (decidido el 27/12/2026).
 * Desde el 20/12 no hubo ninguna urgencia y la columna decía «Abastecimiento» en todas las filas:
 * 80 px que los nombres necesitan. Cuando hay, sale como se aprobó el 19/12: al lado de Zona, y la
 * urgencia en su propia fila.
 */
export function llevaTipo(tipos: ReadonlyArray<TipoMovimiento | null>): boolean {
  return tipos.some(t => t !== null && t !== 'Abastecimiento');
}

/** Carta apaisada: la hoja de Seco y el Detalle, como siempre. */
const PAGINA_HORIZONTAL = '@page { size: letter landscape; margin: 10mm; }';
/** Carta vertical: la de Chocolates, que es una lista angosta (pedido del coordinador, 15/12/2026). */
const PAGINA_VERTICAL = '@page { size: letter portrait; margin: 10mm; }';
/**
 * Si la hoja de Seco sale vertical igual, se achica completa en vez de partir los nombres. Pasó el
 * 27/12/2026: el PDF del 24/12, exportado desde Safari, salió en carta vertical (612 × 792) y cada
 * nombre se partió en dos y tres líneas. 0,75 ≈ 196 mm de ancho útil en vertical ÷ 259 mm en
 * horizontal. Chrome respeta `size` y la saca horizontal: ahí esto no se aplica.
 */
const SI_SALE_VERTICAL = '@media print and (orientation: portrait) { html { zoom: .75; } }';

const CSS_IMPRESION = `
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
  /* La zona en palabras, al lado del código (ver celdasDeTienda). Sin partir: «Ruta Norte» en
     dos líneas se lee como dos datos. */
  td.zona { font-size: 9px; white-space: nowrap; }
  /* El tipo de la fila (19/12/2026): URGENCIA en negrita, que es la que hay que ver en blanco y
     negro; Abastecimiento y Apertura, normales. Ver tipoMovimiento.ts. */
  td.tipo { font-size: 9px; white-space: nowrap; overflow: hidden; }
  td.tipo.urg { font-weight: 800; letter-spacing: .04em; }
  /* «AP» = apoyo (27/12/2026), en un recuadro chico: en blanco y negro se distingue del nombre sin
     el ancho que ocupaba la palabra entera. */
  .ap { font-size: 7px; font-weight: 800; letter-spacing: .05em; border: 1px solid #4B5563;
        border-radius: 2px; padding: 0 2px; white-space: nowrap; }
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
  .nota { margin-top: 12px; font-size: 8.5px; line-height: 1.45; }
  /* La hoja de Chocolates. Filas más altas que las de Seco porque el peso se escribe a mano, y la
     celda del peso siempre en blanco —también en las filas con franja— para que lo anotado se
     lea. El rótulo va en ámbar: es la única columna que el sistema no trae. */
  table.choc td { height: 19px; vertical-align: middle; }
  th.peso { background: #FEF3C7; color: #92400E; }
  td.peso, tr.par > td.peso { background: #FFFFFF; }
  /* Una hoja filtrada se entrega igual que una completa: si no dice que le faltan tiendas, el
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
export const NOTA_PLANILLA = `Una fila por tienda, intercaladas en blanco y gris suave para seguir cada una
  con la vista. Cuando una sección tiene dos movimientos van apilados en la misma celda. El color de
  la tienda es su zona, el mismo del calendario impreso; la columna Zona la dice en palabras, para
  cuando la hoja sale en blanco y negro. Las celdas en gris oscuro no llevan carga.
  <strong>AP</strong> = apoyo. <strong>↳4</strong> = esa línea es el resto de un movimiento que ya se
  validó con 4 registros; Odoo lo creó solo al validar, no es trabajo sin empezar.`;

/** Lo que se suma a cada nota los días con columna Tipo (`llevaTipo`). */
export const NOTA_TIPO = ` <strong>Tipo</strong>: URGENCIA si en Odoo el origen dice «Urgencia …»,
  Apertura en una apertura, Abastecimiento en lo demás. La columna sale solo los días con urgencia o
  apertura; una tienda con dos tipos sale en dos filas seguidas, con el mismo fondo.`;

/** La nota del Detalle: la de siempre. La franja no llegó a esta hoja. */
const NOTA_DETALLE = `Una fila por movimiento. <strong>AP</strong> = apoyo. Cuando una
  sección tiene dos movimientos van apilados en la misma celda. El color de la tienda es su zona,
  el mismo del calendario impreso. Las celdas en gris no llevan carga.
  <strong>↳4</strong> = esa línea es el resto de un movimiento que ya se validó con 4 registros;
  Odoo lo creó solo al validar, no es trabajo sin empezar.`;

/**
 * La nota al pie: cómo leer la hoja, para quien la recibe y no vio el mockup. Hasta el 15/12/2026
 * iba al lado de dos firmas, «Supervisor de Picking» y «Coordinador»; se sacaron porque el
 * coordinador no las ve necesarias. `ancho` la deja del ancho de una tabla angosta (Chocolates).
 */
function notaAlPie(nota: string, ancho?: number): string {
  return `<div class="nota"${ancho ? ` style="max-width:${ancho}px"` : ''}>${nota}</div>`;
}

/**
 * Las tres primeras celdas de una fila, iguales en las dos hojas: el número, el código con el color
 * de su zona y la zona en palabras.
 *
 * La zona en palabras es del 16/12/2026, pedido del coordinador: la hoja casi siempre se imprime en
 * blanco y negro, y ahí los cinco colores de zona salen casi del mismo gris. Los colores se quedan
 * —en pantalla y en una impresión a color se leen igual— y en papel manda la palabra. Son los
 * rótulos de la leyenda de la pantalla (`COLOR_ZONA`): Ruta Norte, Ruta Sur, Costa, Mall RM y
 * Stripcenter.
 */
/** La celda del tipo, al lado de la zona. Vacía cuando la tienda no tiene carga en esa hoja. */
function celdaTipo(tipo: TipoMovimiento | null): string {
  return `<td class="tipo${tipo === 'Urgencia' ? ' urg' : ''}">${esc(textoDeTipo(tipo))}</td>`;
}

function celdasDeTienda(f: FilaPlanilla, i: number): string {
  const c = COLOR_ZONA[f.zona];
  return `<td class="idx" style="text-align:center;font-size:7.5px;color:#6B7280">${i + 1}</td>`
    + `<td class="cod" style="background:${c.bg};color:${c.text};border-left:3px solid ${c.border}">${esc(f.cod)}</td>`
    + `<td class="zona">${esc(c.label)}</td>`;
}

/** Las secciones de la hoja de Seco: todas menos Chocolates, que sale en su propia hoja. */
export const SECCIONES_SECO: SeccionPlanilla[] = SECCIONES.filter(s => s !== 'Chocolates');

/** Cuántas tiendas tienen algo de Seco. Una tienda con solo chocolates sale en gris en esta hoja,
 *  así que contarla «con carga» contradiría lo que se ve. */
export function conCargaDeSeco(filas: readonly FilaPlanilla[]): number {
  return filas.filter(f => SECCIONES_SECO.some(s => f.celdas[s].length > 0)).length;
}

/**
 * La hoja de SECO: Comida, Aseo y Hogar, horizontal. Chocolates sale en su propia hoja
 * (`htmlChocolates`) desde el 15/12/2026: es otra área, y sus chicos necesitan su hoja.
 *
 * ── POR QUÉ `table-layout: fixed` Y ANCHOS EXPLÍCITOS ─────────────────────────────────────────
 *
 * Con el layout automático, un nombre largo ensancha su columna y empuja la tabla fuera del
 * margen: la hoja sale cortada y nadie se entera hasta que está impresa. Con `fixed` las columnas
 * obedecen el ancho declarado y el peor caso es un nombre en dos líneas.
 *
 * La cuenta, para que se pueda rehacer si cambia algo (carta apaisada, margen de 10 mm):
 *
 *     ancho útil .......................................... 980 px
 *     fijas: # 26 + Tienda 50 + Zona 64 + 3 × 40 ........... 260 px  (+ Tipo 80 si hay urgencia)
 *     quedan para las 6 columnas de nombre ................ 720 px → 120 px cada una (~107 con Tipo)
 *     lo más largo que cae ahí, con el nombre entero:
 *       «↳118 Ariana Nikol Velazco», 25 caracteres ........ ~115 px
 *
 * Hasta el 15/12/2026 eran 8 columnas de nombre de 93 px —también estaba Chocolates— y el nombre
 * se abreviaba («B. Montecinos», 13 caracteres, medido el 16/11/2026 contra
 * `picker_canonical_names`). Con Chocolates en su propia hoja cada columna ganó ~37 px y el nombre
 * va entero; el 16/12/2026 la columna Zona se llevó 64 px y cada una quedó en 120. Un apoyo lleva « AP» detrás (hasta el 27/12/2026, « (Apoyo)», que pasaba a dos
 * líneas) y entra en la misma línea.
 *
 * ── DE DÓNDE SALE CADA ANCHO (y los dos que estuvieron mal) ──────────────────────────────────
 *
 * Ninguno es redondo: los cuatro se midieron contra lo que de verdad va adentro.
 *
 *   #        26 px  Dos dígitos a 7,5 px. Estuvo en 18 y el «10» se partía en «1 / 0»: con 8 px
 *                   de relleno quedaban 10 px de texto, y en la ventana de impresión **Barlow no
 *                   está cargada**, así que el sistema usa una fuente más ancha que la medida.
 *   Tienda   50 px  «41ANA» en monoespaciada ocupa ~38 px.
 *   Zona     64 px  «Stripcenter», lo más largo que cae ahí, a 9 px: ~55 px + 8 de relleno.
 *   Tipo     80 px  «Abastecimiento», 14 letras a 9 px en la fuente del sistema: ~70 px + 8 de
 *                   relleno (19/12/2026). Con él cada columna de nombre baja de 120 a ~107 px: un
 *                   nombre largo pasa a dos líneas. Desde el 27/12/2026 sale solo los días con
 *                   urgencia o apertura (`llevaTipo`).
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
  // Una fila por tienda Y tipo (19/12/2026): la tienda con urgencia y abastecimiento el mismo día
  // sale dos veces, seguidas y con el mismo fondo. Ver `tipoMovimiento.ts`. La columna Tipo, solo si
  // ese día hay urgencia o apertura (`llevaTipo`).
  const bloques = bloquesPorTipo(p.filas, SECCIONES_SECO);
  const conTipo = llevaTipo(bloques.map(b => b.tipo));
  const th = ['<th style="width:26px">#</th>', '<th style="width:50px">Tienda</th>',
              '<th style="width:64px">Zona</th>', ...(conTipo ? ['<th style="width:80px">Tipo</th>'] : [])];
  for (const s of SECCIONES_SECO) {
    th.push(`<th class="der" style="width:40px">${esc(s)}</th>`);
    th.push('<th>Usuario</th>');
    th.push('<th class="aud">Auditor</th>');
  }

  const trs = bloques.map((b, i) => {
    const f = b.fila;
    const tds = [celdasDeTienda(f, i), ...(conTipo ? [celdaTipo(b.tipo)] : [])];
    for (const s of SECCIONES_SECO) {
      const celda = f.celdas[s];
      const clase = celda.length === 0 ? 'nada' : '';
      tds.push(`<td class="der ${clase}">${celda.map(x => esc(x.registros)).join('<br>')}</td>`);
      // «(Apoyo)» lo pone el dato, igual que en la etiqueta del pallet. A olas va solo el nombre.
      tds.push(`<td class="nom ${clase}" style="font-size:9px">${
        celda.map(nombreEnHoja).join('<br>')}</td>`);
      // Lo que ya se auditó sale impreso; lo que no, en blanco para escribir a mano. Una sección
      // sin carga lleva el mismo gris que su «Usuario»: no hay nada que auditar ahí y pedir una
      // firma sobre una celda vacía confunde. El auditor va entero y a 9 px, como el usuario:
      // a 8 px estaba porque iba abreviado en una columna de 93.
      const quienes = auditoresDelBloque(auditores.get(claveCelda(f.cod, s)) ?? [], b);
      tds.push(`<td class="aud ${clase}" style="font-size:9px">${
        quienes.map(a => esc(a.nombre)).join('<br>')}</td>`);
    }
    // La franja va por TIENDA: las dos filas de una tienda repetida llevan el mismo fondo.
    return `<tr${b.indiceTienda % 2 ? ' class="par"' : ''}>` + tds.join('') + '</tr>';
  });

  const tot = ['<td></td>', '<td style="font-size:8px;font-weight:800">TOTAL</td>', '<td></td>', ...(conTipo ? ['<td></td>'] : [])];
  for (const s of SECCIONES_SECO) {
    tot.push(`<td class="der">${p.totales[s]}</td>`);
    tot.push('<td></td>');
    tot.push('<td class="aud"></td>');
  }

  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
    <title>Planilla ${esc(fecha)}</title><style>${PAGINA_HORIZONTAL}${SI_SALE_VERTICAL}${CSS_IMPRESION}</style></head><body>
    ${cabecera(fecha, 'Abastecimiento Seco', `${p.filas.length} tiendas · ${conCargaDeSeco(p.filas)} con carga${conUrgencia(bloques)}`, recorte)}
    <table><thead><tr>${th.join('')}</tr></thead><tbody>${trs.join('')}
      <tr style="background:#E8EDF3">${tot.join('')}</tr></tbody></table>
    ${notaAlPie(conTipo ? NOTA_PLANILLA + NOTA_TIPO : NOTA_PLANILLA)}</body></html>`;
}

/** « · 3 con URGENCIA» para el encabezado, o nada si ese día no hubo. */
function conUrgencia(bloques: Parameters<typeof tiendasConUrgencia>[0]): string {
  const n = tiendasConUrgencia(bloques);
  return n > 0 ? ` · ${n} con URGENCIA` : '';
}

/** Las filas de la hoja de Chocolates: las tiendas que tienen carga de chocolates. */
export function filasConChocolates(filas: readonly FilaPlanilla[]): FilaPlanilla[] {
  return filas.filter(f => f.celdas.Chocolates.length > 0);
}

/**
 * El ancho, en px, de las columnas Picker y Auditor de la hoja de Chocolates.
 *
 * Mide lo que el nombre más largo que va a salir, con piso y techo. Pedido del coordinador sobre
 * el mockup el 15/12/2026: con la tabla a lo ancho de la hoja, las dos columnas de nombre se
 * llevaban todo el sobrante y quedaban enormes para nombres de dos palabras.
 *
 *   ~5,5 px por letra ... la letra de la tabla (10 px) en la fuente del sistema: la ventana de
 *                         impresión NO tiene Barlow cargada (ver `htmlPlanilla`). Sobra un poco a
 *                         propósito: mejor una columna holgada que un nombre partido.
 *   + 12 px ............. el relleno de la celda (4 + 4) y los bordes, con algo de aire.
 *   piso 110 px ......... una columna vacía —el auditor antes de auditar— tiene que dejar
 *                         escribir un nombre a mano.
 *   techo 220 px ........ un nombre fuera de lo común no se come la hoja: pasa a dos líneas.
 *
 * Las dos columnas llevan el mismo ancho, el del más largo de las dos, para que la hoja se lea
 * pareja. Con los nombres del lunes 14/12/2026 da 111 px («Valentina Conejera»).
 */
export function anchoColumnaNombre(textos: readonly string[]): number {
  const letras = textos.reduce((max, t) => Math.max(max, t.trim().length), 0);
  return Math.min(220, Math.max(110, Math.ceil(letras * 5.5 + 12)));
}

/** Lo que no cambia en el ancho de la hoja de Chocolates: # 26 + Tienda 50 + Zona 64 + Registros 62
 *  + Peso 76, y Tipo 80 los días con urgencia o apertura. Registros lleva 62 y no 40 como una
 *  sección de Seco porque lo manda su rótulo, «REGISTROS». Zona y Tipo, igual que en la de Seco (ver
 *  `htmlPlanilla`). */
const ANCHO_FIJO_CHOCOLATES = 26 + 50 + 64 + 62 + 76;
const ANCHO_TIPO = 80;

/** Lo que entra a lo ancho en carta vertical con 10 mm de margen. Con la columna Tipo (19/12/2026) las
 *  dos columnas de nombre ya no pueden llegar al techo de 220 de `anchoColumnaNombre`: pasarían el
 *  margen. Se recortan a lo que queda, y un nombre fuera de lo común pasa a dos líneas. */
const ANCHO_UTIL_VERTICAL = 740;

/** La nota de la hoja de Chocolates. */
export const NOTA_CHOCOLATES = `Una fila por tienda con chocolates. <strong>AP</strong> = apoyo. El color de
  la tienda es su zona, el mismo del calendario impreso; la columna Zona la dice en palabras, para cuando la hoja
  sale en blanco y negro. El <strong>peso</strong> se anota a mano, en kilos.
  Auditor en blanco: la tienda no estaba auditada al imprimir. <strong>↳4</strong> = esa línea es
  el resto de un movimiento que ya se validó con 4 registros; Odoo lo creó solo al validar.`;

/**
 * La hoja de CHOCOLATES: vertical, solo las tiendas con chocolates y una columna para anotar el
 * peso a mano. Pedido del coordinador el 15/12/2026: Chocolates es un área aparte y necesita su
 * propia hoja impresa.
 *
 * La tabla NO va a lo ancho de la hoja: mide lo que su contenido (ver `anchoColumnaNombre`). Sigue
 * con `table-layout: fixed` por la misma razón que la de Seco. El peso va en una casilla por
 * tienda, en blanco, y el del total también: lo escribe quien pesa.
 */
export function htmlChocolates(p: Planilla, fecha: string,
                               auditores: ReadonlyMap<string, AuditorCelda[]>, recorte = ''): string {
  const filas = filasConChocolates(p.filas);
  // Una fila por tienda y tipo, igual que la de Seco. Ver `tipoMovimiento.ts`.
  const bloques = bloquesPorTipo(filas, ['Chocolates']);
  const conTipo = llevaTipo(bloques.map(b => b.tipo));
  const fijo = ANCHO_FIJO_CHOCOLATES + (conTipo ? ANCHO_TIPO : 0);
  const auditoresDe = (f: FilaPlanilla) => auditores.get(claveCelda(f.cod, 'Chocolates')) ?? [];
  const ancho = Math.min(anchoColumnaNombre(filas.flatMap(f => [
    ...f.celdas.Chocolates.map(lineaDeNombre),
    ...auditoresDe(f).map(a => a.nombre),
  ])), Math.floor((ANCHO_UTIL_VERTICAL - fijo) / 2));
  const anchoTabla = fijo + 2 * ancho;

  const trs = bloques.map((b, i) => {
    const f = b.fila;
    const celda = f.celdas.Chocolates;
    return `<tr${b.indiceTienda % 2 ? ' class="par"' : ''}>`
      + celdasDeTienda(f, i) + (conTipo ? celdaTipo(b.tipo) : '')
      + `<td class="der">${celda.map(x => esc(x.registros)).join('<br>')}</td>`
      + `<td class="nom">${celda.map(nombreEnHoja).join('<br>')}</td>`
      + `<td class="aud">${auditoresDelBloque(auditoresDe(f), b).map(a => esc(a.nombre)).join('<br>')}</td>`
      + '<td class="peso"></td></tr>';
  });
  // Un día sin chocolates —o un filtro que los deja afuera— imprime la hoja igual, diciendo por
  // qué está vacía: una tabla sin filas parece un error de impresión.
  const vacia = filas.length === 0
    ? `<tr><td colspan="${conTipo ? 8 : 7}" style="text-align:center;color:#6B7280">Sin tiendas con chocolates</td></tr>`
    : '';

  const n = filas.length;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
    <title>Chocolates ${esc(fecha)}</title><style>${PAGINA_VERTICAL}${CSS_IMPRESION}</style></head><body>
    ${cabecera(fecha, 'Chocolates', `${n} tienda${n === 1 ? '' : 's'} · ${p.totales.Chocolates} registros${conUrgencia(bloques)}`, recorte)}
    <table class="choc" style="width:${anchoTabla}px"><thead><tr>
      <th style="width:26px">#</th><th style="width:50px">Tienda</th><th style="width:64px">Zona</th>
      ${conTipo ? '<th style="width:80px">Tipo</th>' : ''}<th class="der" style="width:62px">Registros</th>
      <th style="width:${ancho}px">Picker</th><th class="aud" style="width:${ancho}px">Auditor</th>
      <th class="peso der" style="width:76px">Peso (kg)</th></tr></thead>
      <tbody>${vacia}${trs.join('')}
      <tr style="background:#E8EDF3"><td></td><td style="font-size:8px;font-weight:800">TOTAL</td><td></td>${conTipo ? '<td></td>' : ''}
        <td class="der">${p.totales.Chocolates}</td><td></td><td class="aud"></td><td class="peso"></td></tr></tbody></table>
    ${notaAlPie(conTipo ? NOTA_CHOCOLATES + NOTA_TIPO : NOTA_CHOCOLATES, anchoTabla)}</body></html>`;
}

/** La lista con horas de la vista DETALLE. */
export function htmlDetalle(movs: MovimientoPlanilla[], fecha: string, recorte = ''): string {
  const conTipo = llevaTipo(movs.map(tipoDe));
  const trs = [...movs].sort(porAsignacion).map(m => `<tr>
      <td class="cod">${esc(m.cod)}</td>
      ${conTipo ? celdaTipo(tipoDe(m)) : ''}
      <td>${esc(m.seccion)}</td>
      <td>${m.backorderDe ? esc(marcaBackorder(m.backorderDe)) + ' ' : ''}${m.picker ? esc(m.picker) + (m.apoyo ? ' <span class="ap">AP</span>' : '') : m.backorderDe ? '' : '—'}</td>
      <td class="der">${m.registros}</td>
      <td>${esc(horaChile(m.asignadoEn) || '—')}</td>
      <td>${esc(horaChile(m.validadoEn) || '—')}</td>
      <td class="der">${esc(formatearDuracion(duracionMinutos(m.asignadoEn, m.validadoEn)))}</td>
    </tr>`);
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
    <title>Detalle ${esc(fecha)}</title><style>${PAGINA_HORIZONTAL}${CSS_IMPRESION}</style></head><body>
    ${cabecera(fecha, 'Abastecimiento Seco · detalle', `${movs.length} movimientos`, recorte)}
    <table><thead><tr><th>Tienda</th>${conTipo ? '<th>Tipo</th>' : ''}<th>Sección</th><th>Usuario</th><th class="der">Registros</th>
      <th>Inicio</th><th>Validado</th><th class="der">Duración</th></tr></thead>
      <tbody>${trs.join('')}</tbody></table>
    ${notaAlPie(conTipo ? NOTA_DETALLE + NOTA_TIPO : NOTA_DETALLE)}</body></html>`;
}
