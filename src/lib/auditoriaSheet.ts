// Leer y escribir la planilla «Auditorias_KIOSCLUB».
//
// Es otra planilla de otro equipo, como la de olas: tiene su propio id y su dueño es
// analistadeoperaciones. Las reglas de qué se escribe están en
// `features/picking/planilla/registroAuditoria.ts`; acá solo se lee y se escribe.
//
// ── LA CUENTA DE SERVICIO NECESITA PERMISO DE EDITOR ──────────────────────────────────────────
//
// Medido el 03/12/2026 con la API de Drive: `canEdit=false` y `canComment=false` —solo lectura—.
// Hasta que la compartan como Editor, la vista previa funciona y la escritura devuelve 403, que
// `SinPermisoEnAuditoria` traduce a un mensaje que dice qué hacer.
//
// ── SOLO SE TOCAN SEIS COLUMNAS ───────────────────────────────────────────────────────────────
//
// DOCUMENTOS_ODOO A, C, D y E (la B es un ARRAYFORMULA: un valor ahí lo rompe para TODA la hoja) y
// MOVIMIENTOS J y K. Las hojas Operarios, BD_B, B y Productos están protegidas por su dueño y no se
// escriben nunca. Las funciones de escritura lo verifican sobre lo que reciben: es la última
// barrera antes de la API.

import { google } from 'googleapis';
import { nombresDelBono } from '@/features/picking/planilla/nombresDelBono';
import type {
  Alta, EscrituraMovimientos, FilaDocumentos, FilaMovimientos,
} from '@/features/picking/planilla/registroAuditoria';

/** El id de la planilla. Con valor por defecto por lo mismo que la de olas: es un documento fijo. */
const AUDITORIA_ID = process.env.GOOGLE_AUDITORIA_SPREADSHEET_ID
  ?? '1-Rp3RBrVwEX3aOPVACYdAjS6W1SQvNvGMk27Vjy9Gn0';

const DOC = 'DOCUMENTOS_ODOO';
const MOV = 'MOVIMIENTOS';

export class SinPermisoEnAuditoria extends Error {
  constructor(public correo: string) {
    super(`La cuenta ${correo} puede leer la planilla de auditoría pero no escribirla. ` +
          'Hay que compartirle el documento como Editor.');
    this.name = 'SinPermisoEnAuditoria';
  }
}

function credenciales(): { client_email: string; private_key: string } {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no configurado');
  return JSON.parse(raw) as { client_email: string; private_key: string };
}

export function correoDeServicio(): string {
  try { return credenciales().client_email; } catch { return '(cuenta no configurada)'; }
}

function cliente(soloLectura: boolean) {
  const auth = new google.auth.GoogleAuth({
    credentials: credenciales(),
    scopes: [soloLectura
      ? 'https://www.googleapis.com/auth/spreadsheets.readonly'
      : 'https://www.googleapis.com/auth/spreadsheets'],
  });
  return google.sheets({ version: 'v4', auth });
}

const texto = (v: unknown) => String(v ?? '');
const conFormula = (v: unknown) => texto(v).startsWith('=');

/** Todo lo que el registro necesita saber de la planilla, leído de una vez. */
export interface PlanillaAuditoria {
  documentos: FilaDocumentos[];
  /** La última fila de DOCUMENTOS_ODOO con algo en A, C, D o E. */
  ultimaFila: number;
  /** Filas de DOCUMENTOS_ODOO que tienen las fórmulas de F y G. */
  conFormulas: Set<number>;
  movimientos: FilaMovimientos[];
  /** Filas de MOVIMIENTOS con algo escrito a mano (F, G, I, J, K o de la M en adelante). */
  movimientosOcupadas: Set<number>;
  /** Operarios!A: la lista que valida J. */
  listaPickers: string[];
  /** Operarios!B: la lista que valida K. */
  listaAuditores: string[];
  /** Los nombres de la hoja B (bono de auditores), con sus espacios. */
  delBono: string[];
}

/**
 * Lee la planilla en dos pedidos: uno con lo que se ve (valores) y otro con las fórmulas de F y G
 * de DOCUMENTOS, que es lo único que se necesita como fórmula.
 *
 * Se trae la hoja entera y no un tramo: son ~4.400 filas, y J y K se escriben buscando la fila por
 * su referencia, así que hace falta verlas todas para saber que una referencia no está dos veces.
 */
export async function leerPlanillaAuditoria(): Promise<PlanillaAuditoria> {
  const gs = cliente(true);
  const [valores, formulas] = await Promise.all([
    gs.spreadsheets.values.batchGet({
      spreadsheetId: AUDITORIA_ID,
      // La hoja del bono se llama «B», a secas: entre comillas, para que no se lea como columna.
      ranges: [`${DOC}!A2:E`, `${MOV}!A2:Z`, 'Operarios!A2:B', "'B'!A:A"],
      valueRenderOption: 'FORMATTED_VALUE',
    }),
    gs.spreadsheets.values.get({
      spreadsheetId: AUDITORIA_ID, range: `${DOC}!F2:G`, valueRenderOption: 'FORMULA',
    }),
  ]);
  const [doc, mov, ops, bono] = (valores.data.valueRanges ?? []).map(v => v.values ?? []);

  const documentos: FilaDocumentos[] = [];
  let ultimaFila = 1;
  (doc ?? []).forEach((r, i) => {
    const fila = i + 2;
    if ([0, 2, 3, 4].some(c => texto(r?.[c]).trim())) ultimaFila = fila;
    const ref = texto(r?.[2]).trim();
    if (ref) documentos.push({ fila, ref, cuenta: texto(r?.[4]) });
  });

  const conFormulas = new Set<number>();
  (formulas.data.values ?? []).forEach((r, i) => {
    if (conFormula(r?.[0]) && conFormula(r?.[1])) conFormulas.add(i + 2);
  });

  // Columnas a mano de MOVIMIENTOS: F(5), G(6), I(8), J(9), K(10) y de la M(12) en adelante. Las
  // demás son fórmulas que muestran algo en cuanto B tiene una referencia.
  const A_MANO = [5, 6, 8, 9, 10];
  const movimientos: FilaMovimientos[] = [];
  const movimientosOcupadas = new Set<number>();
  (mov ?? []).forEach((r, i) => {
    const fila = i + 2;
    const ref = texto(r?.[1]).trim();
    if (ref) movimientos.push({ fila, ref, J: texto(r?.[9]), K: texto(r?.[10]) });
    const aMano = A_MANO.some(c => texto(r?.[c]).trim()) || (r ?? []).slice(12).some(c => texto(c).trim());
    if (aMano) movimientosOcupadas.add(fila);
  });

  const listaPickers = (ops ?? []).map(r => texto(r?.[0])).filter(s => s.trim());
  const listaAuditores = (ops ?? []).map(r => texto(r?.[1])).filter(s => s.trim());

  return {
    documentos, ultimaFila, conFormulas, movimientos, movimientosOcupadas,
    listaPickers, listaAuditores, delBono: nombresDelBono(bono ?? []),
  };
}

/** Solo MOVIMIENTOS, para el control entre agregar filas y escribir J y K. */
export async function leerMovimientos(): Promise<FilaMovimientos[]> {
  const r = await cliente(true).spreadsheets.values.get({
    spreadsheetId: AUDITORIA_ID, range: `${MOV}!A2:K`, valueRenderOption: 'FORMATTED_VALUE',
  });
  const out: FilaMovimientos[] = [];
  (r.data.values ?? []).forEach((f, i) => {
    const ref = texto(f?.[1]).trim();
    if (ref) out.push({ fila: i + 2, ref, J: texto(f?.[9]), K: texto(f?.[10]) });
  });
  return out;
}

function traducir403(e: unknown): never {
  const codigo = (e as { code?: number; status?: number })?.code ?? (e as { status?: number })?.status;
  if (codigo === 403) throw new SinPermisoEnAuditoria(correoDeServicio());
  throw e;
}

/**
 * Escribe las filas nuevas de DOCUMENTOS_ODOO: A y C..E de cada una, en RAW.
 *
 * Dos rangos por fila y no uno de A a E: la B es el ARRAYFORMULA de la fecha, y un rango que la
 * cruce le escribiría un vacío encima — que en Sheets también cuenta como valor y rompe la fórmula
 * de toda la columna con un #REF!.
 *
 * RAW y no USER_ENTERED: el origen es texto, y con USER_ENTERED un «02/12/2026» suelto podría
 * convertirse en fecha. Antes de escribir se vuelve a comprobar que las filas sigan vacías: si
 * alguien cargó algo entre la vista previa y la confirmación, no se pisa.
 */
export async function escribirAltas(altas: readonly Alta[]): Promise<number> {
  if (altas.length === 0) return 0;
  const gs = cliente(false);

  const desde = Math.min(...altas.map(a => a.fila));
  const hasta = Math.max(...altas.map(a => a.fila));
  const ahora = await gs.spreadsheets.values.get({
    spreadsheetId: AUDITORIA_ID, range: `${DOC}!A${desde}:E${hasta}`,
    valueRenderOption: 'FORMATTED_VALUE',
  }).catch(traducir403);
  const ocupadas = (ahora.data.values ?? [])
    .map((r, i) => ({ fila: desde + i, algo: [0, 2, 3, 4].some(c => texto(r?.[c]).trim()) }))
    .filter(x => x.algo).map(x => x.fila);
  if (ocupadas.length) {
    throw new Error(`Las filas ${ocupadas.join(', ')} de ${DOC} ya no están vacías: alguien cargó ` +
                    'algo después de la vista previa. No se escribió nada; hay que volver a mirar.');
  }

  try {
    const r = await gs.spreadsheets.values.batchUpdate({
      spreadsheetId: AUDITORIA_ID,
      requestBody: {
        valueInputOption: 'RAW',
        data: altas.flatMap(a => [
          { range: `${DOC}!A${a.fila}`, values: [[a.A]] },
          { range: `${DOC}!C${a.fila}:E${a.fila}`, values: [[a.C, a.D, a.E]] },
        ]),
      },
    });
    return r.data.totalUpdatedCells ?? 0;
  } catch (e) {
    return traducir403(e);
  }
}

/** Escribe J y K en MOVIMIENTOS. Rechaza cualquier otra columna. */
export async function escribirMovimientos(escrituras: readonly EscrituraMovimientos[]): Promise<number> {
  if (escrituras.length === 0) return 0;
  const otras = escrituras.filter(e => e.columna !== 'J' && e.columna !== 'K');
  if (otras.length) {
    throw new Error(`Intento de escribir en MOVIMIENTOS fuera de J y K: ${[...new Set(otras.map(e => e.columna))].join(', ')}`);
  }
  try {
    const r = await cliente(false).spreadsheets.values.batchUpdate({
      spreadsheetId: AUDITORIA_ID,
      requestBody: {
        valueInputOption: 'RAW',
        data: escrituras.map(e => ({ range: `${MOV}!${e.columna}${e.fila}`, values: [[e.valor]] })),
      },
    });
    return r.data.totalUpdatedCells ?? 0;
  } catch (e) {
    return traducir403(e);
  }
}
