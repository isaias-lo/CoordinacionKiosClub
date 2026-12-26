// Escribir el respaldo de productividad en «Productividad pickers · Respaldo».
//
// La planilla es de la app: se creó el 21/11/2026 y el coordinador aprobó sus cuatro pestañas el
// 22/11. Está en la Mi unidad de despachocd@ y compartida como Editora con la cuenta de servicio,
// que es la ÚNICA credencial de Google del código —no pickingcd@—. Qué se escribe lo decide
// `features/picking/seguimiento/respaldoProductividad.ts`; acá solo se lee, se borra el día y se
// escribe.
//
// ── EL ORDEN, POR PESTAÑA ─────────────────────────────────────────────────────────────────────
//
//   1. Se lee el encabezado: se escribe por NOMBRE de columna, así la hoja se puede reordenar.
//   2. Se borran las filas que ya son de esa fecha: registrar dos veces el mismo día no duplica.
//   3. Se agregan las filas nuevas al final, con `USER_ENTERED`: así la fecha, las horas y los
//      números quedan como fecha, hora y número, y no como texto.
//   4. Se pintan con el color del día y se ordena todo por fecha (un día re-registrado no queda
//      al final, después de los siguientes).
//
// Desde el 26/12/2026 (planilla nueva), antes del paso 1: si la pestaña no existe se crea con sus
// columnas, y si existe se ponen sus encabezados al día —los nombres nuevos en su lugar, lo que falta
// al final— en la MISMA pasada en que se escribe. Y se pueden escribir varios días de una vez: el
// cierre nocturno copia tres, con una sola pasada por pestaña (así son unas 18 escrituras y no 54, y
// Sheets permite 60 por minuto).

import { google, type sheets_v4 } from 'googleapis';
import { aColorSheets } from '@/lib/coloresZona';
import {
  COLUMNAS, PESTANAS, alinear, claveDeEncabezado, colorDeFecha, columnasQueFaltan, encabezadosAlDia,
  tramosDeLasFechas, tramosPorFecha, type FilaRespaldo, type PestanaRespaldo,
} from '@/features/picking/seguimiento/respaldoProductividad';

/** El id de la planilla. Con valor por defecto, como la de olas: es un documento fijo. */
const RESPALDO_ID = process.env.GOOGLE_RESPALDO_PRODUCTIVIDAD_ID
  ?? '1dD9B-kjRmCzjHBTNPV749T65x3UAGtfu7wU1x-oNB60';

export const URL_RESPALDO = `https://docs.google.com/spreadsheets/d/${RESPALDO_ID}/edit`;

export class SinPermisoEnRespaldo extends Error {
  constructor(public correo: string) {
    super(`La cuenta ${correo} no puede escribir «Productividad pickers · Respaldo». ` +
          'Hay que compartirle la planilla como Editor.');
    this.name = 'SinPermisoEnRespaldo';
  }
}

function credenciales(): { client_email: string; private_key: string } {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no configurado');
  return JSON.parse(raw) as { client_email: string; private_key: string };
}

function correoDeServicio(): string {
  try { return credenciales().client_email; } catch { return '(cuenta no configurada)'; }
}

function cliente() {
  const auth = new google.auth.GoogleAuth({
    credentials: credenciales(),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return google.sheets({ version: 'v4', auth });
}

/** El nombre de la pestaña citado para un rango A1: `'Resumen diario'!1:1`. */
const rango = (titulo: string, a1: string) => `'${titulo.replace(/'/g, "''")}'!${a1}`;

/** 0 → A, 25 → Z, 26 → AA. */
function letra(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Las filas que ocupa un `updatedRange` como «'Seco'!A12:N40»: `[11, 40)`. */
function filasDelRango(r: string): { desde: number; hasta: number } | null {
  const m = /!\$?[A-Z]+\$?(\d+)(?::\$?[A-Z]+\$?(\d+))?$/.exec(r);
  if (!m) return null;
  const desde = Number(m[1]) - 1;
  return { desde, hasta: m[2] ? Number(m[2]) : desde + 1 };
}

export interface ResultadoPestana {
  /** Filas escritas. */
  escritas: number;
  /** Filas que ya había de ese día y se borraron antes de escribir. */
  reemplazadas: number;
  /** Columnas que la app escribe y la hoja no tiene: no se escriben, se avisan. */
  faltan: string[];
}

/**
 * Escribe uno o varios días en las pestañas que traiga `porPestana`. Una falla corta todo y se
 * informa: un respaldo a medias que dice estar completo es peor que uno que dice «no se pudo».
 *
 * Solo se borran los días de `fechas`: un día que no se pudo calcular no se pasa, y así no se borra
 * lo que ya estaba escrito de él.
 */
export async function escribirRespaldo(
  fechas: string | readonly string[],
  porPestana: Readonly<Partial<Record<PestanaRespaldo, readonly FilaRespaldo[]>>>,
): Promise<Partial<Record<PestanaRespaldo, ResultadoPestana>>> {
  const dias = typeof fechas === 'string' ? [fechas] : [...fechas];
  const sheets = cliente();
  try {
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: RESPALDO_ID, fields: 'sheets(properties(sheetId,title,gridProperties(columnCount)))',
    });
    const hojas = new Map((meta.data.sheets ?? []).map(s => [claveDeEncabezado(s.properties?.title ?? ''), s.properties]));
    const res: Partial<Record<PestanaRespaldo, ResultadoPestana>> = {};

    for (const pestana of PESTANAS) {
      const filas = porPestana[pestana];
      if (filas === undefined) continue;

      // 0. La pestaña. «No validadas a tiempo» y «Control» nacieron el 26/12/2026: la primera vez se
      //    crean, con el encabezado fijo.
      let props = hojas.get(claveDeEncabezado(pestana));
      if (!props?.title || props.sheetId === null || props.sheetId === undefined) {
        const creada = await sheets.spreadsheets.batchUpdate({
          spreadsheetId: RESPALDO_ID,
          requestBody: { requests: [{ addSheet: { properties: {
            title: pestana, gridProperties: { frozenRowCount: 1, columnCount: Math.max(26, COLUMNAS[pestana].length) },
          } } }] },
        });
        const nueva = creada.data.replies?.[0]?.addSheet?.properties;
        if (!nueva?.title || nueva.sheetId === null || nueva.sheetId === undefined) {
          throw new Error(`No se pudo crear la pestaña «${pestana}» en la planilla del respaldo.`);
        }
        props = nueva;
        hojas.set(claveDeEncabezado(pestana), nueva);
      }
      const titulo = props.title as string;
      const sheetId = props.sheetId as number;

      // 1. El encabezado, al día: «SKU» en vez de «Productos» en su lugar, lo que falta al final.
      const enc = await sheets.spreadsheets.values.get({ spreadsheetId: RESPALDO_ID, range: rango(titulo, '1:1') });
      const actuales = (enc.data.values?.[0] ?? []).map(v => String(v ?? ''));
      const { encabezados, cambio } = encabezadosAlDia(actuales, pestana);
      if (cambio) {
        const columnas = props.gridProperties?.columnCount ?? 26;
        const previos: sheets_v4.Schema$Request[] = [];
        if (encabezados.length > columnas) {
          previos.push({ appendDimension: { sheetId, dimension: 'COLUMNS', length: encabezados.length - columnas } });
        }
        if (actuales.length === 0) {
          previos.push({
            repeatCell: {
              range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
              cell: { userEnteredFormat: { textFormat: { bold: true } } },
              fields: 'userEnteredFormat.textFormat.bold',
            },
          });
        }
        if (previos.length > 0) {
          await sheets.spreadsheets.batchUpdate({ spreadsheetId: RESPALDO_ID, requestBody: { requests: previos } });
        }
        await sheets.spreadsheets.values.update({
          spreadsheetId: RESPALDO_ID, range: rango(titulo, `A1:${letra(encabezados.length - 1)}1`),
          valueInputOption: 'RAW', requestBody: { values: [encabezados] },
        });
      }
      const iFecha = encabezados.findIndex(h => claveDeEncabezado(h) === 'fecha');
      if (iFecha < 0) throw new Error(`La pestaña «${titulo}» no tiene la columna «Fecha».`);

      // 2. Lo que ya había de esos días. Sin formato: una fecha llega como su serial.
      const col = letra(iFecha);
      const leida = await sheets.spreadsheets.values.get({
        spreadsheetId: RESPALDO_ID, range: rango(titulo, `${col}:${col}`), majorDimension: 'COLUMNS',
        valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER',
      });
      const tramos = tramosDeLasFechas(leida.data.values?.[0] ?? [], dias);
      if (tramos.length > 0) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId: RESPALDO_ID,
          requestBody: { requests: tramos.map(t => ({
            deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: t.desde, endIndex: t.hasta } },
          })) },
        });
      }

      // 3. Las filas nuevas, al final.
      if (filas.length > 0) {
        const agregado = await sheets.spreadsheets.values.append({
          spreadsheetId: RESPALDO_ID, range: rango(titulo, 'A1'),
          valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS',
          requestBody: { values: filas.map(f => alinear(encabezados, f)) },
        });

        // 4. El color de cada día y el orden por fecha.
        const pedidos: sheets_v4.Schema$Request[] = [];
        const donde = filasDelRango(agregado.data.updates?.updatedRange ?? '');
        if (donde) {
          for (const t of tramosPorFecha(filas)) {
            pedidos.push({
              repeatCell: {
                range: { sheetId, startRowIndex: donde.desde + t.desde, endRowIndex: donde.desde + t.hasta,
                         startColumnIndex: 0, endColumnIndex: encabezados.length },
                cell: { userEnteredFormat: { backgroundColor: aColorSheets(colorDeFecha(t.fecha)) } },
                fields: 'userEnteredFormat.backgroundColor',
              },
            });
          }
        }
        pedidos.push({
          sortRange: {
            range: { sheetId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: encabezados.length },
            sortSpecs: [{ dimensionIndex: iFecha, sortOrder: 'ASCENDING' }],
          },
        });
        await sheets.spreadsheets.batchUpdate({ spreadsheetId: RESPALDO_ID, requestBody: { requests: pedidos } });
      }

      res[pestana] = {
        escritas: filas.length,
        reemplazadas: tramos.reduce((t, x) => t + x.hasta - x.desde, 0),
        faltan: columnasQueFaltan(encabezados, filas),
      };
    }
    return res;
  } catch (e) {
    const codigo = (e as { code?: number; status?: number })?.code ?? (e as { status?: number })?.status;
    if (codigo === 403) throw new SinPermisoEnRespaldo(correoDeServicio());
    throw e;
  }
}
