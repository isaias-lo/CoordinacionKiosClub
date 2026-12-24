/**
 * Sacar del despacho la unidad que se acaba de borrar en Picking.
 *
 * Existe por 51SER el 2026-09-11: un pallet ya registrado por Bodega se borró en Picking a las
 * 13:26 y su fila de 177 kg siguió en el registro — el camión salió con un pallet en el papel que
 * no existía. La limpieza ya se intentaba, pero fallaba por tres lados:
 *
 *  1. Solo miraba `despacho_rm`. 51SER es Nacional, que vive en `despacho_regiones`.
 *  2. Buscaba por `picking_slot_id`, una columna que estaba vacía en 107 de 118 filas del día (y en
 *     el 100% de los días anteriores) porque la sincronización desde la planilla no la copiaba.
 *     Eso se arregla en `sync-despacho/parseRows.ts`.
 *  3. No tocaba la planilla. Aunque la fila desapareciera de la base, la sincronización siguiente
 *     la reinserta (hace upsert con `ignoreDuplicates`: todo id que esté en la hoja y no en la base
 *     vuelve). Borrar en la base sin borrar en la hoja no borra nada de forma estable.
 *
 * La consulta a la base es la que decide: si la unidad no tiene fila de despacho —el caso normal,
 * una unidad que se borra antes de que Bodega la registre— no se llama a Google.
 *
 * ── EL MISMO NÚMERO NO ES LA MISMA UNIDAD (18/12/2026) ─────────────────────────────────────────
 *
 * Buscar por `picking_slot_id` a secas borraba HISTORIA. Las filas de mayo a septiembre vinieron
 * del proyecto viejo con su `picking_slot_id` de allá (2 a 15.479), y los pallets nuevos usan esos
 * mismos números desde el 28/09. El «−» de Picking sobre el pallet 11.200 de 61RIO borraba también
 * `CH213PIE02092026CH`, una fila de 13PIE del 01/09, de la base Y de la planilla.
 *
 * Medido el 18/12: de los 358 borrados hechos por esta ruta, solo 1 conservaba su fila migrada;
 * en los otros 3.195 borrados (los de Bodega, que no pasan por acá) la conservaba el 41,3%.
 *
 * Por eso ahora se borra solo lo que es DE la unidad: misma tienda y creado después del pallet
 * (`filasDeLaUnidad`). Es la misma vara que usa `pesadoSinRegistrar.ts` para no contar esas
 * filas como registradas.
 */

import { google } from 'googleapis';

const SPREADSHEET_ID = process.env.GOOGLE_SPREADSHEET_ID || '16UHW1UoeX1egZ5WK2CzbaVYy6_INyIqTY3cxdkySuHU';

/** Las dos bodegas: tabla espejo ↔ hoja de la planilla. */
const DESTINOS = [
  { tabla: 'despacho_rm',       hoja: 'DESPACHO RM' },
  { tabla: 'despacho_regiones', hoja: 'DESPACHO REGIONES' },
] as const;

/**
 * Números de fila (1-indexados, **de mayor a menor**) cuya celda de la columna A está en `ids`.
 *
 * De mayor a menor porque borrar una fila corre hacia arriba a las de abajo: al revés, el segundo
 * borrado se llevaría la fila equivocada. La fila 1 es el encabezado y nunca entra.
 */
export function filasPorId(colA: (string | number | null | undefined)[], ids: Set<string>): number[] {
  const filas: number[] = [];
  for (let i = 1; i < colA.length; i++) {
    if (ids.has(String(colA[i] ?? '').trim())) filas.push(i + 1);
  }
  return filas.sort((a, b) => b - a);
}

function getCredentials() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no configurado');
  const clean = raw.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  return JSON.parse(clean);
}

/** Borra de la hoja las filas cuyos ids se indican. Nunca lanza: devuelve cuántas borró. */
async function borrarFilasDeLaHoja(hoja: string, ids: Set<string>): Promise<number> {
  try {
    const auth = new google.auth.GoogleAuth({
      credentials: getCredentials(),
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    const gs = google.sheets({ version: 'v4', auth });
    // Solo la columna A: alcanza para ubicar las filas y evita traerse la hoja entera.
    const res  = await gs.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `${hoja}!A:A` });
    const colA = (res.data.values ?? []).map(f => f?.[0]);
    const filas = filasPorId(colA, ids);
    if (!filas.length) return 0;

    const meta = await gs.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID, fields: 'sheets.properties' });
    const sid  = (meta.data.sheets ?? []).find(s => s.properties?.title === hoja)?.properties?.sheetId;
    if (sid === undefined || sid === null) return 0;

    await gs.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_ID,
      requestBody: { requests: filas.map(fila => ({
        deleteDimension: { range: { sheetId: sid, dimension: 'ROWS', startIndex: fila - 1, endIndex: fila } },
      })) },
    });
    return filas.length;
  } catch (err) {
    // Que Google esté caído no puede impedir borrar la unidad: se avisa y se sigue.
    console.error(`[limpiarDespacho] ${hoja}:`, err);
    return 0;
  }
}

/** Lo que hace falta de la unidad que se borra, leído de `picking_pallets` ANTES de borrarla. */
export interface UnidadQueSeBorra {
  id: number;
  store_cod: string | null;
  /** Cuándo se creó el pallet (ISO). */
  created_at: string | null;
}

/** Una fila de `despacho_*` que apunta a la unidad por `picking_slot_id`. */
export interface FilaQueApunta {
  id: string;
  cod: string | null;
  created_at: string | null;
}

/** Relojes distintos, no meses distintos: la fila que escribe Picking nace segundos después del pallet. */
const HOLGURA_MS = 24 * 60 * 60 * 1000;

const tiendaNormal = (cod: string | null | undefined) => String(cod ?? '').normalize('NFC').trim().toUpperCase();

/**
 * De las filas que apuntan a la unidad por `picking_slot_id`, los ids de las que SON de ella:
 * misma tienda y creadas después del pallet (con un día de holgura).
 *
 * Sin fecha o sin tienda no se puede saber, y entonces NO se borra: una fila de más en el registro
 * se ve en el cruce y se saca; una fila histórica borrada de la base y de la planilla no vuelve.
 */
export function filasDeLaUnidad(filas: readonly FilaQueApunta[], unidad: UnidadQueSeBorra): string[] {
  const tienda = tiendaNormal(unidad.store_cod);
  const nacio = Date.parse(unidad.created_at ?? '');
  if (!tienda || Number.isNaN(nacio)) return [];
  const desde = nacio - HOLGURA_MS;
  return filas
    .filter(f => {
      const creada = Date.parse(f.created_at ?? '');
      return tiendaNormal(f.cod) === tienda && !Number.isNaN(creada) && creada >= desde;
    })
    .map(f => String(f.id))
    .filter(Boolean);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Cliente de Supabase con service-role (supabaseServer()). */
type Sb = { from: (t: string) => any };

/**
 * Quita del registro de despacho (base + planilla) las filas de esa unidad de Picking — solo las
 * que son de ella (`filasDeLaUnidad`), no todas las que comparten su número.
 * Devuelve cuántas quitó de cada lado, para poder avisar si la planilla quedó atrás.
 */
export async function sacarUnidadDelDespacho(sb: Sb, unidad: UnidadQueSeBorra): Promise<{ base: number; hoja: number }> {
  let base = 0, hoja = 0;
  for (const destino of DESTINOS) {
    const { data, error: errSel } = await sb.from(destino.tabla)
      .select('id, cod, created_at').eq('picking_slot_id', unidad.id);
    if (errSel) { console.error(`[limpiarDespacho] select ${destino.tabla}:`, errSel.message); continue; }
    const filas = (data ?? []) as FilaQueApunta[];
    const ids = filasDeLaUnidad(filas, unidad);
    if (filas.length > ids.length) {
      // Se dice: son filas de otra unidad con el mismo número (en la práctica, historia migrada).
      const ajenas = filas.map(f => String(f.id)).filter(id => !ids.includes(id));
      console.warn(`[limpiarDespacho] unidad ${unidad.id}: ${ajenas.length} fila(s) de ${destino.tabla} con su número que no son de ella, no se tocan: ${ajenas.join(', ')}`);
    }
    if (!ids.length) continue;

    // Por id Y por número: el id dice cuál, el número asegura que siga siendo de esta unidad.
    const { error } = await sb.from(destino.tabla).delete().in('id', ids).eq('picking_slot_id', unidad.id);
    if (error) { console.error(`[limpiarDespacho] delete ${destino.tabla}:`, error.message); continue; }
    base += ids.length;
    hoja += await borrarFilasDeLaHoja(destino.hoja, new Set(ids));
  }
  return { base, hoja };
}
