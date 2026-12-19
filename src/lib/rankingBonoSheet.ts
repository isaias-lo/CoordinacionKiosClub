// Escribe la planilla del ranking de bono. Qué va en cada pestaña lo decide
// `features/despacho/actividad/utils/rankingBonoSheet.ts`; acá solo se habla con Google.
//
// La planilla la elige un administrador en la pantalla (se guarda su id en `config_despacho`) y
// tiene que estar compartida como Editor con la cuenta de servicio, que es la única credencial de
// Google del código (ver `lib/respaldoSheet.ts`). Una cuenta de servicio no tiene Drive propio
// donde crear archivos, por eso la planilla la crea una persona y la app solo escribe en ella.
//
// Cada copia REESCRIBE las pestañas de la app enteras: se borran los valores, se escribe el
// encabezado y las filas, y se deja el filtro, la fila fija y los formatos. Las pestañas que la
// app no conoce no se tocan, así que se pueden agregar pestañas propias de análisis.

import { google, type sheets_v4 } from 'googleapis';
import type { PestanaBono } from '@/features/despacho/actividad/utils/rankingBonoSheet';

/** Claves en `config_despacho`. */
export const CLAVE_SHEET_BONO = 'bono_sheet_id';
export const CLAVE_SHEET_BONO_ULTIMA = 'bono_sheet_ultima';

export class SinPermisoEnPlanillaBono extends Error {
  constructor(public correo: string) {
    super(`La cuenta ${correo} no puede escribir la planilla del bono. Hay que compartírsela como Editor.`);
    this.name = 'SinPermisoEnPlanillaBono';
  }
}

function credenciales(): { client_email: string; private_key: string } {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no configurado');
  return JSON.parse(raw) as { client_email: string; private_key: string };
}

/** El correo al que hay que compartir la planilla. Null si no hay credencial configurada. */
export function correoDeServicioGoogle(): string | null {
  try { return credenciales().client_email; } catch { return null; }
}

export const urlDePlanilla = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

const rango = (titulo: string, a1: string) => `'${titulo.replace(/'/g, "''")}'!${a1}`;

const AZUL = { red: 0.102, green: 0.145, blue: 0.314 };   // navy de la app
const BLANCO = { red: 1, green: 1, blue: 1 };

/** Formatos de una pestaña ya escrita: encabezado, fila fija, filtro, fechas y anchos. */
function formatos(sheetId: number, p: PestanaBono, ancho: number, alto: number): sheets_v4.Schema$Request[] {
  const pedidos: sheets_v4.Schema$Request[] = [];
  const conEncabezado = p.encabezados.length > 0;
  pedidos.push({
    updateSheetProperties: {
      properties: { sheetId, gridProperties: { frozenRowCount: conEncabezado ? 1 : 0 } },
      fields: 'gridProperties.frozenRowCount',
    },
  });
  if (conEncabezado) {
    pedidos.push({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: ancho },
        cell: { userEnteredFormat: { backgroundColor: AZUL, textFormat: { bold: true, foregroundColor: BLANCO }, wrapStrategy: 'WRAP' } },
        fields: 'userEnteredFormat(backgroundColor,textFormat,wrapStrategy)',
      },
    });
    // `setBasicFilter` reemplaza el filtro que hubiera: si la tabla creció, el nuevo la cubre entera.
    pedidos.push({ setBasicFilter: { filter: { range: { sheetId, startRowIndex: 0, endRowIndex: alto, startColumnIndex: 0, endColumnIndex: ancho } } } });
    const conFormato = (cols: number[] | undefined, pattern: string) => {
      for (const c of cols ?? []) {
        pedidos.push({
          repeatCell: {
            range: { sheetId, startRowIndex: 1, endRowIndex: alto, startColumnIndex: c, endColumnIndex: c + 1 },
            cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern } } },
            fields: 'userEnteredFormat.numberFormat',
          },
        });
      }
    };
    conFormato(p.columnasFecha, 'yyyy-mm-dd');
    conFormato(p.columnasMes, 'yyyy-mm');
  } else {
    // Ficha («Cómo se cuenta»): la primera columna en negrita.
    pedidos.push({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: alto, startColumnIndex: 0, endColumnIndex: 1 },
        cell: { userEnteredFormat: { textFormat: { bold: true } } },
        fields: 'userEnteredFormat.textFormat.bold',
      },
    });
  }
  pedidos.push({ autoResizeDimensions: { dimensions: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: ancho } } });
  return pedidos;
}

export interface ResultadoCopia { titulo: string; filas: number }

/**
 * Reescribe las pestañas de la app en la planilla. Crea las que falten. Una falla corta la copia y
 * se informa entera: una planilla a medias que dice estar al día es peor que un error.
 */
export async function escribirPlanillaBono(spreadsheetId: string, pestanas: PestanaBono[]): Promise<ResultadoCopia[]> {
  let sheets: sheets_v4.Sheets;
  try {
    const auth = new google.auth.GoogleAuth({ credentials: credenciales(), scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
    sheets = google.sheets({ version: 'v4', auth });
  } catch (e) {
    throw e instanceof Error ? e : new Error(String(e));
  }
  try {
    const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets(properties(sheetId,title,gridProperties))' });
    const existentes = new Map((meta.data.sheets ?? []).map(s => [s.properties?.title ?? '', s.properties]));

    // 1. Las pestañas que falten, de una vez.
    const faltan = pestanas.filter(p => !existentes.has(p.titulo));
    if (faltan.length) {
      const r = await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: faltan.map(p => ({ addSheet: { properties: { title: p.titulo } } })) },
      });
      for (const rep of r.data.replies ?? []) {
        const props = rep.addSheet?.properties;
        if (props?.title) existentes.set(props.title, props);
      }
    }

    // 2. Que cada pestaña tenga columnas y filas suficientes (una nueva trae 26 × 1000).
    const tamanos: sheets_v4.Schema$Request[] = [];
    for (const p of pestanas) {
      const props = existentes.get(p.titulo)!;
      const ancho = Math.max(p.encabezados.length, ...p.filas.map(f => f.length), 1);
      const alto = p.filas.length + (p.encabezados.length ? 1 : 0) + 1;
      const g = props.gridProperties ?? {};
      if ((g.columnCount ?? 0) < ancho || (g.rowCount ?? 0) < alto) {
        tamanos.push({
          updateSheetProperties: {
            properties: { sheetId: props.sheetId!, gridProperties: { columnCount: Math.max(g.columnCount ?? 0, ancho), rowCount: Math.max(g.rowCount ?? 0, alto) } },
            fields: 'gridProperties(columnCount,rowCount)',
          },
        });
      }
    }
    if (tamanos.length) await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: tamanos } });

    // 3. Borrar y escribir. Los valores de todas las pestañas en dos llamadas.
    await sheets.spreadsheets.values.batchClear({ spreadsheetId, requestBody: { ranges: pestanas.map(p => rango(p.titulo, 'A:ZZ')) } });
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: 'USER_ENTERED',
        data: pestanas.map(p => ({
          range: rango(p.titulo, 'A1'),
          values: [...(p.encabezados.length ? [p.encabezados] : []), ...p.filas.map(f => f.map(c => c ?? ''))],
        })),
      },
    });

    // 4. Formatos, y «Cómo se cuenta» primera.
    const pedidos: sheets_v4.Schema$Request[] = [];
    pestanas.forEach((p, i) => {
      const sheetId = existentes.get(p.titulo)!.sheetId!;
      const ancho = Math.max(p.encabezados.length, ...p.filas.map(f => f.length), 1);
      const alto = p.filas.length + (p.encabezados.length ? 1 : 0);
      pedidos.push(...formatos(sheetId, p, ancho, Math.max(alto, 1)));
      pedidos.push({ updateSheetProperties: { properties: { sheetId, index: i }, fields: 'index' } });
    });
    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: pedidos } });

    return pestanas.map(p => ({ titulo: p.titulo, filas: p.filas.length }));
  } catch (e) {
    const codigo = (e as { code?: number })?.code ?? (e as { status?: number })?.status;
    if (codigo === 403 || codigo === 404) throw new SinPermisoEnPlanillaBono(correoDeServicioGoogle() ?? '(cuenta no configurada)');
    throw e;
  }
}
