// Formato de la planilla «Mantención KiosClub — Registro» como el mockup aprobado (tablero 8,
// 09/12/2026): letra Inter; títulos con color por grupo —gris, los datos de la solicitud; ámbar, la
// espera; verde, el taller; gris claro punteado, lo de la Fase 2 que todavía se llena a mano—;
// colores de urgencia; y las listas desplegables al día con lo que escribe la app.
//
//   npx tsx scripts/formato-hoja-mantencion.mts                 (paso en seco: dice qué haría)
//   npx tsx scripts/formato-hoja-mantencion.mts --escribir
//   npx tsx scripts/formato-hoja-mantencion.mts <otroId> --escribir   (una copia de prueba)
//
// Se corre UNA vez, al lanzar la copia (o si se recrea una pestaña). Por eso no vive en la app:
// repetirlo en cada sincronización pisaría los colores que Jesús ponga a mano.
//
// Qué hace, además del formato:
//   · renombra «Supervisor» → «Ingresada por» y «Espera material» → «En espera por» (la app acepta
//     los dos: ver ALIAS en `hojaRegistro.ts`);
//   · las listas de Estado, Origen y En espera por eran de antes de la app y marcaban como inválido
//     «Unida a otra», «Visita», «Planilla» y los cinco motivos de espera;
//   · reemplaza las reglas de color condicional de Solicitudes y Taller (al 09/12 no había ninguna).
// Una columna que no es de la app se deja como está.

import fs from 'node:fs';
import { google } from 'googleapis';

const env = Object.fromEntries(
  fs.readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n').map(l => {
    const m = l.match(/^([A-Z_0-9]+)=(.*)$/);
    return m ? [m[1], m[2].replace(/[\r\n]/g, '').trim().replace(/^["']|["']$/g, '')] : null;
  }).filter(Boolean) as [string, string][],
);
for (const [k, v] of Object.entries(env)) if (process.env[k] === undefined) process.env[k] = v;

const { ID_HOJA_MANTENCION } = await import('../src/features/mantencion/utils/hojaRegistro');
const escribir = process.argv.includes('--escribir');
const ID = process.argv.slice(2).find(a => !a.startsWith('--')) ?? ID_HOJA_MANTENCION;
const auth = new google.auth.GoogleAuth({
  credentials: JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? '{}'),
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const gs = google.sheets({ version: 'v4', auth });

type Grupo = 'solicitud' | 'espera' | 'taller' | 'fase2';
type Def = Record<string, [Grupo, number, string?]>;

const hex = (h: string) => ({ red: parseInt(h.slice(1, 3), 16) / 255, green: parseInt(h.slice(3, 5), 16) / 255, blue: parseInt(h.slice(5, 7), 16) / 255 });
const GRUPO: Record<Grupo, { bg: string; fg: string; borde: string; estilo: string }> = {
  solicitud: { bg: '#E4E8ED', fg: '#37424E', borde: '#C9D1DA', estilo: 'SOLID' },
  espera:    { bg: '#FFF1CC', fg: '#7A4B00', borde: '#E0B84D', estilo: 'SOLID' },
  taller:    { bg: '#E1F3E8', fg: '#1B5E3A', borde: '#8CC9A4', estilo: 'SOLID' },
  fase2:     { bg: '#F7F9FB', fg: '#4A5663', borde: '#8A96A3', estilo: 'DASHED' },
};
const SOL: Def = {
  'ID solicitud': ['solicitud', 110, 'CLIP'], 'Fecha de ingreso': ['solicitud', 125], 'Código de tienda': ['solicitud', 95],
  'Tienda': ['solicitud', 150], 'Zona': ['solicitud', 85], 'Ingresada por': ['solicitud', 130], 'Categoría': ['solicitud', 150],
  'Descripción': ['solicitud', 320, 'WRAP'], 'Urgencia': ['solicitud', 105], 'Estado': ['solicitud', 110], 'Origen': ['solicitud', 90],
  'Fecha programada': ['fase2', 110], 'Técnicos': ['fase2', 110], 'Fecha de precierre': ['fase2', 110], 'Fecha de cierre': ['fase2', 110],
  'En espera por': ['espera', 170], 'Duplicada de': ['solicitud', 110, 'CLIP'], 'Fotos en Drive': ['fase2', 110],
  'En espera desde': ['espera', 110], 'Nota de la espera': ['espera', 220, 'WRAP'], 'Piezas para el taller': ['taller', 230, 'WRAP'],
  'Actualizada': ['solicitud', 125],
};
const TAL: Def = {
  'ID pieza': ['taller', 70], 'ID solicitud': ['taller', 110, 'CLIP'], 'Tienda': ['taller', 150], 'Alto (cm)': ['taller', 80],
  'Ancho (cm)': ['taller', 85], 'Cantidad': ['taller', 80], 'Ganchos': ['taller', 75], 'Sin medida': ['taller', 90],
  'Fabricada el': ['taller', 125], 'Estado de la solicitud': ['taller', 150], 'Actualizada': ['taller', 125],
};
const RENOMBRAR: Record<string, string> = { 'Supervisor': 'Ingresada por', 'Espera material': 'En espera por' };
const LISTAS: Record<string, string[]> = {
  'Urgencia': ['Sin clasificar', 'Leve', 'Media', 'Urgente'],
  'Estado': ['Pendiente', 'Programada', 'En ejecución', 'Por cerrar', 'Cerrada', 'No resuelta', 'Descartada', 'Unida a otra'],
  'Origen': ['App', 'WhatsApp', 'Visita', 'Planilla'],
  'En espera por': ['Material', 'Compra de Adquisiciones', 'Aprobación', 'Proveedor externo', 'Permiso o patente'],
};
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

const meta = await gs.spreadsheets.get({ spreadsheetId: ID, fields: 'sheets(properties(title,sheetId,gridProperties),conditionalFormats)' });
const pest = Object.fromEntries((meta.data.sheets ?? []).map(s => [s.properties?.title ?? '', s]));
for (const h of ['Solicitudes', 'Taller']) {
  if (!pest[h]) throw new Error(`Falta la pestaña «${h}»: primero «Reescribir la hoja» en Ajustes, que la crea.`);
}

async function encabezados(hoja: string): Promise<string[]> {
  const r = await gs.spreadsheets.values.get({ spreadsheetId: ID, range: `'${hoja}'!1:1` });
  return (r.data.values?.[0] ?? []).map(String);
}

// 1. Títulos de antes → nuevos (la app acepta los dos).
const encSol = await encabezados('Solicitudes');
for (const [i, h] of encSol.entries()) {
  const nuevo = Object.entries(RENOMBRAR).find(([v]) => norm(v) === norm(h))?.[1];
  if (nuevo) {
    const col = String.fromCharCode(65 + i);
    if (escribir) {
      await gs.spreadsheets.values.update({ spreadsheetId: ID, range: `'Solicitudes'!${col}1`, valueInputOption: 'RAW', requestBody: { values: [[nuevo]] } });
    }
    console.log(`${escribir ? 'renombrada' : 'renombraría'} ${col}1: «${h}» → «${nuevo}»`);
    encSol[i] = nuevo;
  }
}
const encTal = await encabezados('Taller');

function formato(hoja: string, enc: string[], def: Def, tabColor: string) {
  const p = pest[hoja].properties!;
  const grid = p.gridProperties!;
  const sheetId = p.sheetId!;
  const filas = grid.rowCount!;
  const cols = grid.columnCount!;
  const req: object[] = [];
  // Viejas reglas condicionales fuera (de atrás para adelante).
  for (let i = (pest[hoja].conditionalFormats ?? []).length - 1; i >= 0; i--) req.push({ deleteConditionalFormatRule: { sheetId, index: i } });
  req.push({ updateSheetProperties: { properties: { sheetId, tabColorStyle: { rgbColor: hex(tabColor) }, gridProperties: { frozenRowCount: 1 } }, fields: 'tabColorStyle,gridProperties.frozenRowCount' } });
  // Toda la hoja: Inter 10, letra oscura, arriba.
  req.push({ repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: filas, startColumnIndex: 0, endColumnIndex: cols },
    cell: { userEnteredFormat: { textFormat: { fontFamily: 'Inter', fontSize: 10, foregroundColorStyle: { rgbColor: hex('#17212B') } }, verticalAlignment: 'TOP' } },
    fields: 'userEnteredFormat(textFormat.fontFamily,textFormat.fontSize,textFormat.foregroundColorStyle,verticalAlignment)' } });
  req.push({ updateDimensionProperties: { range: { sheetId, dimension: 'ROWS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 40 }, fields: 'pixelSize' } });
  enc.forEach((h, i) => {
    const d = Object.entries(def).find(([k]) => norm(k) === norm(h))?.[1];
    if (!d) { console.log(`  ${hoja}: «${h}» no es de la app, se deja como está`); return; }
    const [grupo, ancho, ajuste] = d;
    const g = GRUPO[grupo];
    const borde = { style: g.estilo, colorStyle: { rgbColor: hex(g.borde) } };
    req.push({ repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: i, endColumnIndex: i + 1 },
      cell: { userEnteredFormat: { backgroundColorStyle: { rgbColor: hex(g.bg) }, textFormat: { fontFamily: 'Inter', fontSize: 10, bold: true, foregroundColorStyle: { rgbColor: hex(g.fg) } },
        verticalAlignment: 'MIDDLE', wrapStrategy: 'WRAP', borders: { top: borde, bottom: borde, left: borde, right: borde } } },
      fields: 'userEnteredFormat(backgroundColorStyle,textFormat,verticalAlignment,wrapStrategy,borders)' } });
    if (grupo === 'fase2') {
      req.push({ repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: filas, startColumnIndex: i, endColumnIndex: i + 1 },
        cell: { userEnteredFormat: { backgroundColorStyle: { rgbColor: hex(g.bg) } } }, fields: 'userEnteredFormat.backgroundColorStyle' } });
    }
    req.push({ repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: filas, startColumnIndex: i, endColumnIndex: i + 1 },
      cell: { userEnteredFormat: { wrapStrategy: ajuste ?? 'OVERFLOW_CELL' } }, fields: 'userEnteredFormat.wrapStrategy' } });
    req.push({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: i, endIndex: i + 1 }, properties: { pixelSize: ancho }, fields: 'pixelSize' } });
  });
  return { req, sheetId, filas };
}

const col = (enc: string[], nombre: string) => enc.findIndex(h => norm(h) === norm(nombre));
const regla = (sheetId: number, filas: number, c: number, condicion: object, fmt: object) => ({ addConditionalFormatRule: { index: 0, rule: {
  ranges: [{ sheetId, startRowIndex: 1, endRowIndex: filas, startColumnIndex: c, endColumnIndex: c + 1 }],
  booleanRule: { condition: condicion, format: fmt } } } });
const igual = (v: string) => ({ type: 'TEXT_EQ', values: [{ userEnteredValue: v }] });
const color = (bg: string | null, fg: string, extra: object = {}) => ({ ...(bg ? { backgroundColorStyle: { rgbColor: hex(bg) } } : {}), textFormat: { foregroundColorStyle: { rgbColor: hex(fg) }, ...extra } });

const s = formato('Solicitudes', encSol, SOL, '#17212B');
const cU = col(encSol, 'Urgencia'); const cE = col(encSol, 'Estado');
if (cU >= 0) {
  s.req.push(regla(s.sheetId, s.filas, cU, igual('Urgente'), color('#FDECEA', '#B42318', { bold: true })));
  s.req.push(regla(s.sheetId, s.filas, cU, igual('Media'), color('#FFF1CC', '#7A4B00')));
  s.req.push(regla(s.sheetId, s.filas, cU, igual('Leve'), color('#E1F3E8', '#1B5E3A')));
  s.req.push(regla(s.sheetId, s.filas, cU, igual('Sin clasificar'), color(null, '#7A4B00', { italic: true })));
}
if (cE >= 0) for (const v of ['Descartada', 'Unida a otra']) s.req.push(regla(s.sheetId, s.filas, cE, igual(v), color(null, '#8A96A3')));
for (const [nombre, lista] of Object.entries(LISTAS)) {
  const c = col(encSol, nombre);
  if (c < 0) continue;
  s.req.push({ setDataValidation: { range: { sheetId: s.sheetId, startRowIndex: 1, endRowIndex: s.filas, startColumnIndex: c, endColumnIndex: c + 1 },
    rule: { condition: { type: 'ONE_OF_LIST', values: lista.map(v => ({ userEnteredValue: v })) }, strict: true, showCustomUi: true } } });
}

const t = formato('Taller', encTal, TAL, '#1B5E3A');
const cF = col(encTal, 'Fabricada el'); const cS = col(encTal, 'Estado de la solicitud');
if (cF >= 0) t.req.push(regla(t.sheetId, t.filas, cF, { type: 'NOT_BLANK' }, color('#E1F3E8', '#1B5E3A', { bold: true })));
if (cS >= 0) for (const v of ['Descartada', 'Unida a otra']) t.req.push(regla(t.sheetId, t.filas, cS, igual(v), color(null, '#8A96A3')));

if (!escribir) {
  console.log(`Paso en seco: ${s.req.length} cambios en Solicitudes y ${t.req.length} en Taller. Con --escribir se aplican.`);
} else {
  await gs.spreadsheets.batchUpdate({ spreadsheetId: ID, requestBody: { requests: [...s.req, ...t.req] } });
  console.log(`Formato aplicado: ${s.req.length} cambios en Solicitudes, ${t.req.length} en Taller.`);
}
