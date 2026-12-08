import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/apiAuth';
import { google } from 'googleapis';
import { supabaseServer } from '@/lib/supabaseServer';
import { pickFaltantesIdx, faltanteId } from '@/features/despacho/rutas/utils/registroFaltantes';
import { esRespaldoEnrutador, reconciliarRespaldo, aplicarRuteoAFila, aplicarRuteoARecord, type FilaRespaldo } from '@/features/despacho/rutas/utils/reconciliarRespaldo';
import { alinearFila, columnasQueFaltan, encabezadoCompleto, indicesDeEncabezado, leerColumna } from '@/features/despacho/shared/hojaDespacho';
import { letraDeColumna } from '@/features/despacho/shared/hojaCrucePesos';
import { clavesConPatente } from './asignacion';
import { paraMirror, camposDescartados, idsRepetidos } from './mirror';
import { resolverChoques, textoRenombres, unidadDe, unirDuenas, type Renombre } from './idsSinChoque';
import { planRuteoCongelados } from '@/features/despacho/congelados/utils/ruteoControlCong';

const SPREADSHEET_ID = process.env.GOOGLE_SPREADSHEET_ID || '16UHW1UoeX1egZ5WK2CzbaVYy6_INyIqTY3cxdkySuHU';

const ALLOWED_SHEETS = new Set(['DESPACHO REGIONES', 'DESPACHO RM', 'DESPACHO CONGELADOS', 'RECEPCIÓN TIENDA', 'HISTORIAL', 'CONTROL DESPACHO', 'CONTROL DESPACHO CONG.']);

// ── Caché de sheetId por nombre de hoja (se llena una vez por proceso) ──────────
// Evita llamar spreadsheets.get en cada request; se invalida solo si el proceso reinicia.
const sheetIdCache: Record<string, number> = {};

/**
 * Obtiene el sheetId (número interno) de una hoja por su nombre.
 * Resultado cacheado en memoria — una sola llamada a la API por nombre por proceso.
 */
async function getSheetId(gs: ReturnType<typeof google.sheets>, sheetName: string): Promise<number | null> {
  if (sheetIdCache[sheetName] !== undefined) return sheetIdCache[sheetName];
  const meta = await gs.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ID,
    fields: 'sheets.properties',
  });
  for (const s of meta.data.sheets ?? []) {
    const p = s.properties;
    if (p?.title && p.sheetId !== undefined && p.sheetId !== null) {
      sheetIdCache[p.title] = p.sheetId;
    }
  }
  return sheetIdCache[sheetName] ?? null;
}

/**
 * Parsea un rango A1 devuelto por spreadsheets.values.append (p.ej. "HISTORIAL!A100:L105")
 * y devuelve { startRow, endRow } en base 0 (para GridRange).
 * Retorna null si el rango no puede parsearse.
 */
function parseUpdatedRange(updatedRange: string | null | undefined): { startRow: number; endRow: number } | null {
  if (!updatedRange) return null;
  // Formato: "NombreHoja!A100:L105" o "NombreHoja!A100"
  const match = updatedRange.match(/!(?:[A-Z]+)(\d+)(?::[A-Z]+(\d+))?/);
  if (!match) return null;
  const startRow = parseInt(match[1]) - 1; // A1 notation → 0-indexed
  const endRow   = match[2] ? parseInt(match[2]) : startRow + 1; // 0-indexed exclusive
  if (isNaN(startRow) || isNaN(endRow)) return null;
  return { startRow, endRow };
}

/**
 * Aplica formato de fecha (DD/MM/YYYY) a la columna especificada en el rango de filas recién
 * agregadas. Esto evita que Google Sheets muestre el número serial (p.ej. 46206) en vez
 * de la fecha legible cuando se hace append con valueInputOption USER_ENTERED.
 *
 * Google Sheets interpreta "03/07/2026" como fecha y la convierte al serial 46206.
 * El serial es correcto internamente, pero sin formato de fecha en la celda aparece como número.
 * La solución es aplicar un numberFormat { type: 'DATE', pattern: 'dd/mm/yyyy' } post-append.
 *
 * @param gs          Instancia de Sheets autenticada
 * @param sheetName   Nombre de la hoja (para obtener su sheetId)
 * @param updatedRange Rango devuelto por el append (A1 notation), p.ej. "HISTORIAL!A100:L105"
 * @param colIndex    Índice 0 de la columna de fecha (0 = col A)
 */
async function applyDateFormat(
  gs: ReturnType<typeof google.sheets>,
  sheetName: string,
  updatedRange: string | null | undefined,
  colIndex: number,
): Promise<void> {
  const sheetId = await getSheetId(gs, sheetName);
  if (sheetId === null) return;
  const rows = parseUpdatedRange(updatedRange);
  if (!rows) return;
  await gs.spreadsheets.batchUpdate({
    spreadsheetId: SPREADSHEET_ID,
    requestBody: {
      requests: [{
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: rows.startRow,
            endRowIndex:   rows.endRow,
            startColumnIndex: colIndex,
            endColumnIndex:   colIndex + 1,
          },
          cell: {
            userEnteredFormat: {
              numberFormat: { type: 'DATE', pattern: 'dd/mm/yyyy' },
            },
          },
          fields: 'userEnteredFormat.numberFormat',
        },
      }],
    },
  });
}

/**
 * Escribe filas en una hoja de DESPACHO colocando cada valor en la columna que lleva su NOMBRE.
 *
 * Las filas llegan en el orden canónico de `COLUMNAS_DESPACHO` —así las arma `buildRows` y así
 * viajan por todo el código— y acá, en el último paso, se acomodan al encabezado REAL. Por eso el
 * coordinador puede mover una columna de lugar, insertar una propia en el medio o renombrarla con
 * un alias conocido, y el sistema la sigue encontrando. Ver `hojaDespacho.ts`.
 *
 * Si falta alguna columna del sistema se agrega AL FINAL del encabezado antes de escribir: una
 * columna nueva se estrena sola, sin que nadie la cree a mano y sin que el día quede sin su dato.
 */
async function appendPorNombre(
  gs: ReturnType<typeof google.sheets>, sheet: string, encabezado: string[],
  filas: (string | number)[][],
): Promise<{ updatedRange?: string | null; encabezado: string[] }> {
  let cabecera = encabezado;
  const faltan = columnasQueFaltan(cabecera);
  if (faltan.length > 0) {
    cabecera = encabezadoCompleto(cabecera);
    await gs.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID,
      range: `${sheet}!A1`,
      valueInputOption: 'RAW',
      requestBody: { values: [cabecera] },
    });
  }
  const res = await gs.spreadsheets.values.append({
    spreadsheetId:    SPREADSHEET_ID,
    range:            `${sheet}!A1`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody:      { values: filas.map(f => alinearFila(cabecera, f)) },
  });
  return { updatedRange: res.data.updates?.updatedRange, encabezado: cabecera };
}

function getCredentials() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no configurado');
  const clean = raw.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  return JSON.parse(clean);
}

async function getAuth() {
  return new google.auth.GoogleAuth({
    credentials: getCredentials(),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
}

function n(v: string | number): number | null {
  if (typeof v === 'number') return v;
  const parsed = parseFloat(String(v));
  return isNaN(parsed) ? null : parsed;
}

function parseSheetDate(s: string): string | null {
  const [dd, mm, yyyy] = String(s).split('/');
  if (!dd || !mm || !yyyy) return null;
  return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
}

// DESPACHO RM/REGIONES — 26 cols A:Z + AA=PIONETA1 + AB=PIONETA2 + AC=FECHA_ARMADO + AD=CÓDIGO
function toRmRecord(row: (string | number)[]) {
  return {
    id:               String(row[0]  ?? ''),
    fecha:            String(row[1]  ?? ''),
    cod:              String(row[2]  ?? ''),
    tienda:           String(row[3]  ?? ''),
    tipo:             String(row[4]  ?? ''),
    regimen:          String(row[5]  ?? ''),
    transporte:       String(row[6]  ?? ''),
    patente:          String(row[7]  ?? ''),
    carga:            String(row[8]  ?? ''),
    region:           String(row[9]  ?? ''),
    comuna:           String(row[10] ?? ''),
    tipo_comuna:      String(row[11] ?? ''),
    peso_kg:          n(row[12] ?? ''),
    alto:             n(row[13] ?? ''),
    largo:            n(row[14] ?? ''),
    ancho:            n(row[15] ?? ''),
    peso_v:           n(row[16] ?? ''),
    ventana:          String(row[17] ?? ''),
    estado:           String(row[18] ?? ''),
    n_pallet_bulto:   String(row[19] ?? ''),
    fecha_llegada:    String(row[20] ?? ''),
    conductor:        String(row[21] ?? ''),
    ruta:             String(row[22] ?? ''),
    supervisor:       String(row[23] ?? ''),
    guia:             String(row[24] ?? ''),
    valor:            n(row[25] ?? ''),
    fecha_armado:     row[28] ? parseSheetDate(String(row[28])) : null,
    picking_slot_id:  row[29] ? Number(row[29]) || null : null,  // col AD = #488 (id del pallet). El canonical va en `id` (col A).
    // Estrenadas el 14/10/2026. La fila llega SIEMPRE en el orden canónico de `COLUMNAS_DESPACHO`;
    // dónde terminan en la hoja lo decide el nombre, al escribir. Ver `hojaDespacho.ts`.
    referencia:       String(row[30] ?? ''),
    batch:            String(row[31] ?? ''),
    seguimiento: 'Registrado',
  };
}

function toRegionesRecord(row: (string | number)[]) {
  return {
    id:               String(row[0]  ?? ''),
    fecha:            String(row[1]  ?? ''),
    cod:              String(row[2]  ?? ''),
    tienda:           String(row[3]  ?? ''),
    tipo:             String(row[4]  ?? ''),
    regimen:          String(row[5]  ?? ''),
    transporte:       String(row[6]  ?? ''),
    patente:          String(row[7]  ?? ''),
    carga:            String(row[8]  ?? ''),
    region:           String(row[9]  ?? ''),
    comuna:           String(row[10] ?? ''),
    tipo_comuna:      String(row[11] ?? ''),
    peso_kg:          n(row[12] ?? ''),
    alto:             n(row[13] ?? ''),
    largo:            n(row[14] ?? ''),
    ancho:            n(row[15] ?? ''),
    peso_v:           n(row[16] ?? ''),
    ventana:          String(row[17] ?? ''),
    estado:           String(row[18] ?? ''),
    n_pallet_bulto:   String(row[19] ?? ''),
    fecha_llegada:    String(row[20] ?? ''),
    conductor:        String(row[21] ?? ''),
    ruta:             String(row[22] ?? ''),
    supervisor:       String(row[23] ?? ''),
    guia:             String(row[24] ?? ''),
    valor:            n(row[25] ?? ''),
    fecha_armado:     row[28] ? parseSheetDate(String(row[28])) : null,
    picking_slot_id:  row[29] ? Number(row[29]) || null : null,  // col AD = #488 (id del pallet). El canonical va en `id` (col A).
    // Estrenadas el 14/10/2026. La fila llega SIEMPRE en el orden canónico de `COLUMNAS_DESPACHO`;
    // dónde terminan en la hoja lo decide el nombre, al escribir. Ver `hojaDespacho.ts`.
    referencia:       String(row[30] ?? ''),
    batch:            String(row[31] ?? ''),
    seguimiento: 'Registrado',
  };
}

/**
 * Los ids con que se escribe un lote de Bodega, sin pisar filas de OTRA unidad. Devuelve las filas
 * (hoja) y los registros (base) ya con esos ids, en el mismo orden. Ver `idsSinChoque.ts`.
 */
async function apartarIdsAjenos<T extends { id: string }>(
  sb: ReturnType<typeof supabaseServer>, tabla: string,
  rows: (string | number)[][], records: T[], duenasEnHoja: [string, number | null][],
): Promise<{ filas: (string | number)[][]; registros: T[]; renombres: Renombre[] }> {
  const idsQueLlegan = [...new Set(rows.map(r => String(r[0] ?? '')).filter(Boolean))];
  const { data: duenasEnBase, error } = idsQueLlegan.length
    ? await sb.from(tabla).select('id, picking_slot_id').in('id', idsQueLlegan)
    : { data: [], error: null };
  if (error) console.error(`[sheets-write] dueños de los ids en ${tabla}:`, error.message);
  const { ids, renombres } = resolverChoques(
    rows.map(r => ({ id: String(r[0] ?? ''), slot: unidadDe(r[29]) })),   // col AD = CÓDIGO (#488)
    unirDuenas((duenasEnBase ?? []) as { id: string; picking_slot_id: unknown }[], duenasEnHoja),
  );
  if (renombres.length) console.warn(`[sheets-write] ID DE OTRA UNIDAD, no se pisa: ${textoRenombres(renombres)}`);
  return {
    filas:     rows.map((r, i) => (ids[i] === String(r[0] ?? '') ? r : [ids[i], ...r.slice(1)])),
    registros: records.map((rec, i) => (ids[i] === rec.id ? rec : { ...rec, id: ids[i] })),
    renombres,
  };
}

/**
 * Actualiza la fila `id` solo si es de esa unidad (o no tiene unidad). Devuelve el problema, o
 * `null` si se escribió. Es la segunda puerta de `apartarIdsAjenos`: entre la lectura y esta
 * escritura otro registro pudo tomar el id, y una fila ajena no se pisa nunca.
 */
async function actualizarSoloSiEsDeLaUnidad(
  sb: ReturnType<typeof supabaseServer>, tabla: string, id: string, slot: number | null,
  cambios: Record<string, unknown>,
): Promise<string | null> {
  let q = sb.from(tabla).update(cambios).eq('id', id);
  if (slot !== null) q = q.or(`picking_slot_id.is.null,picking_slot_id.eq.${slot}`);
  const { data, error } = await q.select('id');
  if (error) return error.message;
  if (slot !== null && (data ?? []).length === 0) return `la fila es de otra unidad; la ${slot} no se escribió`;
  return null;
}

export async function POST(request: NextRequest) {
  if (!await verifyAuth(request))
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  try {
    const body = await request.json() as { sheet: string; rows?: (string | number)[][]; fuente?: string; action?: string; items?: unknown[]; tabla?: string; soloPatente?: boolean };
    const { sheet, rows = [], fuente, action } = body;

    // `body.fuente` ('bodega_rm', 'enrutador', …) sí se escribe: la columna existe desde la
    // migración add_fuente_a_despacho_rm_regiones. Antes no, y por eso el espejo entero fallaba.
    //
    // Los errores del espejo se juntan acá y VUELVEN en la respuesta. Antes solo iban a console.error
    // y el cliente veía "✓ Registrado" aunque la base no hubiera recibido nada.
    const mirrorErrores: string[] = [];
    // DOS FILAS CON EL MISMO ID NO PUEDEN PASAR CALLADAS. La hoja las agrega a las dos y la base se
    // queda con una: una unidad desaparece sin que nadie se entere. Ver `idsRepetidos`. En Bodega y
    // congelados, si las dos filas son de unidades distintas, `apartarIdsAjenos` escribe la segunda
    // con otro id; el aviso queda igual, porque dice que el desempate del cliente no corrió.
    const repetidos = idsRepetidos(rows);
    if (repetidos.length) {
      const detalle = repetidos.map(r => `${r.id} ×${r.veces}`).join(', ');
      console.error(`[sheets-write] IDS REPETIDOS en el lote: ${detalle}`);
      mirrorErrores.push(`ids repetidos en el lote: ${detalle}`);
    }
    const avisarDescartes = (muestra?: Record<string, unknown>) => {
      const sobran = muestra ? camposDescartados(muestra) : [];
      if (sobran.length) console.warn(`[sheets-write] campos ignorados (no existen en la tabla): ${sobran.join(', ')}`);
    };

    if (!ALLOWED_SHEETS.has(sheet)) {
      return NextResponse.json({ error: `Hoja no permitida: ${sheet}` }, { status: 400 });
    }
    // rows vacío solo es error cuando no es una acción especial
    if (!action && (!Array.isArray(rows) || rows.length === 0)) {
      return NextResponse.json({ error: 'rows vacío' }, { status: 400 });
    }

    const auth = await getAuth();
    const gs   = google.sheets({ version: 'v4', auth });

    // ── DESPACHO RM: update-pionetas — batchUpdate AA:AB por cod+fecha ──
    if (sheet === 'DESPACHO RM' && body.action === 'update-pionetas') {
      const items = body.items as { cods: string[]; fecha: string; p1: string; p2: string }[];
      if (!Array.isArray(items) || items.length === 0) {
        return NextResponse.json({ ok: true, updated: 0 });
      }
      const readRes = await gs.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range:         'DESPACHO RM!A:C',
      });
      const sheetRows = readRes.data.values ?? [];
      const rowMap = new Map<string, number>();
      for (let i = 1; i < sheetRows.length; i++) {
        const r = sheetRows[i];
        if (r?.[1] && r?.[2]) rowMap.set(`${r[1]}::${r[2]}`, i + 1);
      }
      const updateData: { range: string; values: string[][] }[] = [];
      for (const item of items) {
        for (const cod of item.cods) {
          const rowNum = rowMap.get(`${item.fecha}::${cod}`);
          if (!rowNum) continue;
          updateData.push({ range: `DESPACHO RM!AA${rowNum}:AB${rowNum}`, values: [[item.p1, item.p2]] });
        }
      }
      if (updateData.length > 0) {
        await gs.spreadsheets.values.batchUpdate({
          spreadsheetId: SPREADSHEET_ID,
          requestBody:   { valueInputOption: 'USER_ENTERED', data: updateData },
        });
      }
      return NextResponse.json({ ok: true, updated: updateData.length });
    }

    // ── DESPACHO RM / REGIONES: split enrutador vs bodega paths ──────
    if (sheet === 'DESPACHO RM' || sheet === 'DESPACHO REGIONES') {
      const sb      = supabaseServer();
      const table   = sheet === 'DESPACHO RM' ? 'despacho_rm' : 'despacho_regiones';
      const records = sheet === 'DESPACHO RM'
        ? rows.map(toRmRecord)
        : rows.map(toRegionesRecord);

      // Enrutador sends no dimension data; Bodega (Santiago / Regiones) sends dimensions.
      const hasDims = records.some(r => (r as Record<string,unknown>).peso_kg !== null);

      if (!hasDims) {
        // ── Enrutador path: UPDATE existing rows — no append ──────────
        // Santiago/Bodega already wrote the rows with P-prefix IDs.
        // We find those rows by (fecha, cod) and update only routing columns:
        // G=transporte, H=patente, S=estado, V=conductor, W=ruta, X=supervisor

        // 1. Read sheet to map (fecha::cod) → sheet row numbers (1-indexed)
        const readRes = await gs.spreadsheets.values.get({
          spreadsheetId: SPREADSHEET_ID,
          range:         `${sheet}!A:AZ`,
        });
        const sheetRows = readRes.data.values || [];
        // La fila 1 es el encabezado REAL: desde acá todo se ubica por nombre. Ver `hojaDespacho`.
        const cabecera  = (sheetRows[0] ?? []).map(c => String(c ?? ''));

        const rowMap = new Map<string, number[]>();
        for (let i = 0; i < sheetRows.length; i++) {
          const r = sheetRows[i];
          if (!r) continue;
          const fechaFila = leerColumna(cabecera, r, 'FECHA');
          const codFila   = leerColumna(cabecera, r, 'COD');
          if (!fechaFila || !codFila) continue;
          // Skip header-like rows (fecha column should look like DD/MM/YYYY)
          if (!/^\d{2}\/\d{2}\/\d{4}$/.test(fechaFila)) continue;
          const key = `${fechaFila}::${codFila}`;
          if (!rowMap.has(key)) rowMap.set(key, []);
          rowMap.get(key)!.push(i + 1); // Sheets rows are 1-indexed
        }

        // 2. Build batchUpdate for matching rows
        const updateData: { range: string; values: string[][] }[] = [];
        const seenSheets = new Set<string>();

        for (const r of records) {
          const key = `${r.fecha}::${r.cod}`;
          if (seenSheets.has(key)) continue;
          seenSheets.add(key);
          const rm = r as Record<string, string | null>;
          for (const rowNum of rowMap.get(key) ?? []) {
            // Una celda por columna, ubicada por NOMBRE. Antes eran rangos con letra fija
            // (`G:H`, `S`, `V:X`): mover una columna de lugar escribía el ruteo encima de otra
            // cosa, sin dar error. Ver `hojaDespacho.ts`.
            for (const [columna, valor] of [
              ['TRANSPORTE', rm.transporte], ['PATENTE', rm.patente], ['ESTADO', rm.estado],
              ['CONDUCTOR', rm.conductor],   ['RUTA', rm.ruta],       ['SUPERVISOR', rm.supervisor],
            ] as const) {
              const i = indicesDeEncabezado(cabecera)[columna];
              if (i === undefined) continue;      // la hoja no tiene esa columna
              updateData.push({ range: `${sheet}!${letraDeColumna(i)}${rowNum}`, values: [[valor ?? '']] });
            }
          }
        }

        if (updateData.length > 0) {
          await gs.spreadsheets.values.batchUpdate({
            spreadsheetId: SPREADSHEET_ID,
            requestBody:   { valueInputOption: 'USER_ENTERED', data: updateData },
          });
        }

        // 3. Mirror to Supabase — UPDATE by (fecha, cod)
        const seenSupa = new Set<string>();
        for (const r of records) {
          const key = `${r.fecha}::${r.cod}`;
          if (seenSupa.has(key)) continue;
          seenSupa.add(key);
          const rm = r as Record<string, unknown>;
          const { error } = await sb.from(table)
            .update({ conductor: rm.conductor, ruta: rm.ruta, supervisor: rm.supervisor,
                      transporte: rm.transporte, patente: rm.patente, estado: rm.estado, ventana: rm.ventana })
            .eq('fecha', r.fecha)
            .eq('cod', r.cod)
            .eq('conductor_modificado', false);
          if (error) console.error(`[sheets-write] Supabase update ${table}:`, error.message);
        }

        // ── Tiendas ruteadas SIN fila previa (no pasaron por Bodega) → APPEND ─────────
        // Antes se descartaban en silencio (el enrutador es update-only). Ahora se agregan
        // con los datos de ruteo (idempotente: id determinista por fecha+cod; al re-registrar
        // la fila ya existe y cae en el update de arriba). Se devuelven los cods agregados
        // para que el cliente avise ("sin datos de Bodega").
        const faltaIdx = pickFaltantesIdx(
          records.map(r => { const rr = r as Record<string, string | null>; return { fecha: rr.fecha, cod: rr.cod }; }),
          new Set(rowMap.keys()),
        );
        const appended: string[] = [];
        if (faltaIdx.length > 0) {
          const faltaRows: (string | number)[][] = [];
          const faltaRecords: Record<string, unknown>[] = [];
          for (const i of faltaIdx) {
            const rec   = records[i] as Record<string, unknown>;
            const genId = faltanteId(String(rec.fecha ?? ''), String(rec.cod ?? ''));
            const row   = [...rows[i]];
            if (!row[0]) row[0] = genId;
            faltaRows.push(row);
            faltaRecords.push({ ...rec, id: rec.id || genId });
            appended.push(String(rec.cod ?? ''));
          }
          const puesto = await appendPorNombre(gs, sheet, cabecera, faltaRows);
          // Fix: USER_ENTERED convierte "DD/MM/YYYY" a serial de fecha (p.ej. 46206). La columna
          // de la fecha se busca por NOMBRE: si alguien la movió, el formato la sigue.
          const colFecha = indicesDeEncabezado(puesto.encabezado)['FECHA'];
          if (colFecha !== undefined) await applyDateFormat(gs, sheet, puesto.updatedRange, colFecha);
          const limpios = faltaRecords.map(r => paraMirror(fuente ? { ...r, fuente } : r));
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { error } = await sb.from(table).upsert(limpios as any[], { onConflict: 'id' });
          if (error) { console.error(`[sheets-write] Supabase upsert faltantes ${table}:`, error.message); mirrorErrores.push(`upsert faltantes: ${error.message}`); }
        }

        // Asignar patente = tienda lista para salir → avanzar seguimiento Registrado → Pendiente.
        // Antes el mirror a Supabase escribía patente/estado pero NO tocaba `seguimiento`, así que
        // una tienda asignada a un vehículo seguía en "Registrado" en el panel. Guard: solo toca
        // 'Registrado' → nunca regresa Recibido/Diferencia/En camino/Entregado.
        const asignadas = clavesConPatente(records);
        for (const { fecha, cod } of asignadas) {
          const { error } = await sb.from(table).update({ seguimiento: 'Pendiente' })
            .eq('fecha', fecha).eq('cod', cod).eq('seguimiento', 'Registrado');
          if (error) console.error(`[sheets-write] Supabase seguimiento ${table}:`, error.message);
        }

        return NextResponse.json({ ok: true, updated: updateData.length > 0 ? seenSheets.size : 0, appended });

      } else {
        // ── Bodega path: append filas nuevas (idempotente por id) + RECONCILIAR el respaldo ──
        // Si el Enrutador cerró el camión ANTES de que Bodega registrara, dejó filas de respaldo
        // (ids R…/ENR-…: con ruteo pero sin dimensiones). Las filas por-pallet de Bodega HEREDAN
        // ese ruteo y el respaldo se ELIMINA — si no, quedan dos juegos de filas para el mismo
        // despacho (el bug de "registros dobles").
        const readRes = await gs.spreadsheets.values.get({
          spreadsheetId: SPREADSHEET_ID,
          range:         `${sheet}!A:AZ`,
        });
        const sheetRows  = readRes.data.values || [];
        // La fila 1 es el encabezado REAL: a partir de acá todo se ubica por nombre de columna.
        const cabecera   = (sheetRows[0] ?? []).map(c => String(c ?? ''));
        const sheetIdSet = new Set<string>();
        // De qué unidad es cada id que ya está en la hoja (columna CÓDIGO). Ver `idsSinChoque.ts`.
        const duenasEnHoja: [string, number | null][] = [];
        const respaldo: FilaRespaldo[] = [];
        for (let i = 0; i < sheetRows.length; i++) {
          const r = sheetRows[i]; if (!r) continue;
          const id = String(r[0] ?? '');
          if (id) {
            sheetIdSet.add(id);
            duenasEnHoja.push([id, unidadDe(leerColumna(cabecera, r, 'CÓDIGO'))]);
          }
          if (!/^\d{2}\/\d{2}\/\d{4}$/.test(leerColumna(cabecera, r, 'FECHA'))) continue; // solo filas de datos
          if (!esRespaldoEnrutador(id)) continue;
          respaldo.push({
            fila: i + 1, id, fecha: leerColumna(cabecera, r, 'FECHA'), cod: leerColumna(cabecera, r, 'COD'),
            // Por NOMBRE: si alguien movió TRANSPORTE o ESTADO de lugar, el ruteo se sigue
            // heredando. Con índices fijos se heredaba lo que hubiera en esa posición.
            transporte: leerColumna(cabecera, r, 'TRANSPORTE'), patente: leerColumna(cabecera, r, 'PATENTE'),
            estado: leerColumna(cabecera, r, 'ESTADO'), conductor: leerColumna(cabecera, r, 'CONDUCTOR'),
            ruta: leerColumna(cabecera, r, 'RUTA'), supervisor: leerColumna(cabecera, r, 'SUPERVISOR'),
          });
        }

        // UNA FILA NUNCA PISA LA DE OTRA UNIDAD. Si el id que trae una fila ya es de otra unidad —en
        // la base o en la hoja—, se escribe como `${id}-${unidad}`. Antes se ACTUALIZABA la fila
        // ajena con este peso: el 10/11 y el 17/11 se perdieron así 31 pallets. Ver `idsSinChoque.ts`.
        const { filas, registros, renombres } = await apartarIdsAjenos(sb, table, rows, records, duenasEnHoja);

        const claves = new Set(registros.map(r => `${(r as Record<string, unknown>).fecha}::${(r as Record<string, unknown>).cod}`));
        const { ruteoPorClave, filasABorrar, idsABorrar } = reconciliarRespaldo(claves, respaldo);

        // Heredar el ruteo del respaldo en las filas (hoja) y records (Supabase) de Bodega.
        const rutRow = (row: (string | number)[]) => {
          const rt = ruteoPorClave.get(`${row[1]}::${row[2]}`);
          return rt ? aplicarRuteoAFila(row, rt) : row;
        };
        const rutRec = <T extends Record<string, unknown>>(rec: T) => {
          const rt = ruteoPorClave.get(`${rec.fecha}::${rec.cod}`);
          return rt ? aplicarRuteoARecord(rec, rt) : rec;
        };

        // Append SOLO filas nuevas (idempotente por id), ya con el ruteo heredado.
        const newSheetRows = filas.filter(r => !sheetIdSet.has(String(r[0]))).map(rutRow);
        if (newSheetRows.length > 0) {
          await appendPorNombre(gs, sheet, cabecera, newSheetRows);
        }

        // Borrar de la HOJA las filas de respaldo (deleteDimension, ya vienen en orden descendente).
        if (filasABorrar.length > 0) {
          const sid = await getSheetId(gs, sheet);
          if (sid !== null) {
            await gs.spreadsheets.batchUpdate({
              spreadsheetId: SPREADSHEET_ID,
              requestBody: { requests: filasABorrar.map(fila => ({
                deleteDimension: { range: { sheetId: sid, dimension: 'ROWS', startIndex: fila - 1, endIndex: fila } },
              })) },
            });
          }
        }
        // Borrar de Supabase las filas de respaldo (su info ya está en las P…).
        if (idsABorrar.length > 0) {
          const { error } = await sb.from(table).delete().in('id', idsABorrar);
          if (error) console.error(`[sheets-write] Supabase delete respaldo ${table}:`, error.message);
        }

        const enriched = registros.map(r => rutRec(r as Record<string, unknown>));
        const ids = enriched.map(r => r.id as string);
        const { data: existing } = await sb.from(table).select('id').in('id', ids);
        const existingIds = new Set((existing ?? []).map((e: { id: string }) => e.id));
        const newRecords      = enriched.filter(r => !existingIds.has(r.id as string));
        const existingRecords = enriched.filter(r =>  existingIds.has(r.id as string));

        if (newRecords.length) {
          avisarDescartes(newRecords[0]);
          const limpios = newRecords.map(r => paraMirror(fuente ? { ...r, fuente } : r));
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { error } = await sb.from(table).insert(limpios as any[]);
          if (error) { console.error(`[sheets-write] Supabase insert ${table}:`, error.message); mirrorErrores.push(`insert: ${error.message}`); }
        }

        for (const rm of existingRecords) {
          // El ruteo (transporte/patente/ruta/conductor/supervisor) es dominio del Enrutador: al
          // re-registrar Bodega NO se toca, para no pisar lo que dejó el cierre del camión.
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const updateObj: Record<string, any> = {
            tipo: rm.tipo, carga: rm.carga, regimen: rm.regimen, tipo_comuna: rm.tipo_comuna,
            peso_kg: rm.peso_kg, alto: rm.alto, largo: rm.largo, ancho: rm.ancho, peso_v: rm.peso_v,
            ventana: rm.ventana, n_pallet_bulto: rm.n_pallet_bulto,
            ...(rm.fecha_armado    !== null && rm.fecha_armado    !== undefined && { fecha_armado:    rm.fecha_armado }),
            ...(rm.picking_slot_id !== null && rm.picking_slot_id !== undefined && { picking_slot_id: rm.picking_slot_id }),
          };
          if (fuente) updateObj.fuente = fuente;
          const ajena = await actualizarSoloSiEsDeLaUnidad(sb, table, rm.id as string, unidadDe(rm.picking_slot_id), paraMirror(updateObj));
          if (ajena) { console.error(`[sheets-write] Supabase update ${table}:`, ajena); mirrorErrores.push(`update ${rm.id}: ${ajena}`); }
        }

        return NextResponse.json({ ok: true, written: rows.length, respaldoReconciliado: idsABorrar.length, renombrados: renombres.length, mirrorErrores });
      }
    }

    // ── DESPACHO CONGELADOS: bodega de congelados. SIEMPRE append+mirror (sin dims),
    //    con la tabla destino EXPLÍCITA (body.tabla) porque una sola hoja alimenta
    //    despacho_rm (RM/Costa) o despacho_regiones (Nacional) según el sub-tab. ──
    if (sheet === 'DESPACHO CONGELADOS') {
      const sb = supabaseServer();
      const tabla = body.tabla;
      if (tabla !== 'despacho_rm' && tabla !== 'despacho_regiones') {
        return NextResponse.json({ error: 'tabla inválida para DESPACHO CONGELADOS (debe ser despacho_rm o despacho_regiones)' }, { status: 400 });
      }
      const recordsCrudos = tabla === 'despacho_rm' ? rows.map(toRmRecord) : rows.map(toRegionesRecord);
      // La misma regla que Bodega: una fila no pisa la de otra unidad. Acá solo con la base: esta
      // hoja se lee nada más por id. Ver `idsSinChoque.ts`.
      const { filas: filasCong, registros: records, renombres: renombresCong } =
        await apartarIdsAjenos(sb, tabla, rows, recordsCrudos, []);

      // Append SOLO filas nuevas a la hoja (idempotente por id en col A).
      const idColRes = await gs.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: 'DESPACHO CONGELADOS!A:A' });
      const sheetIdSet = new Set<string>((idColRes.data.values || []).map(r => String(r?.[0] ?? '')).filter(Boolean));
      const newSheetRows = filasCong.filter(r => !sheetIdSet.has(String(r[0])));
      if (newSheetRows.length > 0) {
        const appRes = await gs.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_ID, range: 'DESPACHO CONGELADOS!A1',
          valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS',
          requestBody: { values: newSheetRows },
        });
        // La fecha va en col B (índice 1); aplicar formato de fecha post-append.
        await applyDateFormat(gs, 'DESPACHO CONGELADOS', appRes.data.updates?.updatedRange, 1);
      }

      const fuenteCong = fuente ?? 'bodega_congelados';
      // Mirror a Supabase (tabla por región).
      const ids = records.map(r => r.id);
      const { data: existing } = await sb.from(tabla).select('id').in('id', ids);
      const existingIds = new Set((existing ?? []).map((e: { id: string }) => e.id));
      const newRecords = records.filter(r => !existingIds.has(r.id));
      const existingRecords = records.filter(r => existingIds.has(r.id));
      if (newRecords.length) {
        avisarDescartes(newRecords[0]);
        const limpios = newRecords.map(r => paraMirror({ ...r, fuente: fuenteCong }));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error } = await sb.from(tabla).insert(limpios as any[]);
        if (error) { console.error('[sheets-write] Supabase insert congelados', tabla, error.message); mirrorErrores.push(`insert congelados: ${error.message}`); }
      }
      for (const r of existingRecords) {
        const rm = r as Record<string, unknown>;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const updateObj: Record<string, any> = {
          tipo: rm.tipo, carga: rm.carga, regimen: rm.regimen,
          ventana: rm.ventana, estado: rm.estado, n_pallet_bulto: rm.n_pallet_bulto,
          fuente: fuenteCong,
          ...(rm.fecha_armado    !== null && rm.fecha_armado    !== undefined && { fecha_armado:    rm.fecha_armado }),
          ...(rm.picking_slot_id !== null && rm.picking_slot_id !== undefined && { picking_slot_id: rm.picking_slot_id }),
          // Re-registrar una caja ya registrada también actualiza su peso (si ahora lo tiene).
          ...(rm.peso_kg !== null && rm.peso_kg !== undefined && { peso_kg: rm.peso_kg }),
        };
        const ajena = await actualizarSoloSiEsDeLaUnidad(sb, tabla, r.id, unidadDe(rm.picking_slot_id), paraMirror(updateObj));
        if (ajena) { console.error('[sheets-write] Supabase update congelados', tabla, ajena); mirrorErrores.push(`update congelados ${r.id}: ${ajena}`); }
      }
      return NextResponse.json({ ok: true, written: rows.length, renombrados: renombresCong.length, mirrorErrores });
    }

    // ── CONTROL DESPACHO CONG.: resumen por tienda del despacho de congelados ──────────
    //    Upsert por (Fecha Despacho, Tienda): una tienda aparece UNA vez por día de despacho.
    //    Si vuelve a llegar, se actualizan cajas y patente sobre la fila que ya está, en vez de
    //    dejar dos filas para la misma tienda y el mismo día.
    //    Layout posicional A..J — ver congelados/utils/controlCongelados.ts.
    if (sheet === 'CONTROL DESPACHO CONG.') {
      const HOJA = 'CONTROL DESPACHO CONG.';
      const leidas = await gs.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `${HOJA}!A:J` });
      const existentes = (leidas.data.values ?? []) as unknown[][];

      // ── Cierre de camión: toca UNA celda, la patente (col H) ──────────────────────
      // El Enrutador conoce el TOTAL de cajas pero no el desglose CC/CN — `pushCounts` guarda
      // `b: cajas` y nada más. Escribir la fila entera desde acá dejaría 22LGN como CC 0 · CN 13
      // en vez de CC 12 · CN 1: el total sobrevive y el desglose se pierde. Las cajas son de
      // Bodega. (Es lo mismo que hace el CONTROL DESPACHO del seco.)
      if (body.soloPatente) {
        const plan = planRuteoCongelados(existentes, rows);
        if (plan.updates.length) {
          await gs.spreadsheets.values.batchUpdate({
            spreadsheetId: SPREADSHEET_ID,
            requestBody: {
              valueInputOption: 'USER_ENTERED',
              data: plan.updates.map(u => ({ range: `${HOJA}!H${u.fila}`, values: [[u.patente]] })),
            },
          });
        }
        // Rutear carga que nunca se registró es un problema real, no un detalle de escritura.
        if (plan.sinFila.length) console.warn(`[sheets-write] ${HOJA}: ruteadas sin registrar:`, plan.sinFila);
        return NextResponse.json({ ok: true, actualizadas: plan.updates.length, sinFila: plan.sinFila });
      }

      // ── Registro de Bodega: la fila completa ──────────────────────────────────────
      //    Upsert por (Fecha Despacho, Tienda): una tienda aparece UNA vez por día de despacho.
      //    Layout posicional A..J — ver congelados/utils/controlCongelados.ts.
      const filaPorClave = new Map<string, number>();
      for (let i = 1; i < existentes.length; i++) {
        const f = existentes[i];
        if (f?.[1] && f?.[3]) filaPorClave.set(`${String(f[1]).trim()}::${String(f[3]).trim().toUpperCase()}`, i + 1);
      }

      const updates: { range: string; values: (string | number)[][] }[] = [];
      const nuevas:  (string | number)[][] = [];
      for (const row of rows) {
        const clave = `${String(row[1] ?? '').trim()}::${String(row[3] ?? '').trim().toUpperCase()}`;
        const fila  = filaPorClave.get(clave);
        if (fila) {
          // Conservar la patente que ya estuviera puesta: el registro no la conoce y mandarla
          // vacía borraría el ruteo de un camión ya cerrado.
          const patenteActual = String(existentes[fila - 1]?.[7] ?? '');
          const conPatente = [...row];
          if (!String(conPatente[7] ?? '') && patenteActual) conPatente[7] = patenteActual;
          updates.push({ range: `${HOJA}!A${fila}:J${fila}`, values: [conPatente] });
        } else {
          nuevas.push(row);
        }
      }

      if (updates.length) {
        await gs.spreadsheets.values.batchUpdate({
          spreadsheetId: SPREADSHEET_ID,
          requestBody: { valueInputOption: 'USER_ENTERED', data: updates },
        });
      }
      if (nuevas.length) {
        const res = await gs.spreadsheets.values.append({
          spreadsheetId: SPREADSHEET_ID, range: `${HOJA}!A1`,
          valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS',
          requestBody: { values: nuevas },
        });
        // Las DOS fechas (col A armado, col B despacho) necesitan formato, o Sheets las muestra
        // como el número de serie.
        await applyDateFormat(gs, HOJA, res.data.updates?.updatedRange, 0);
        await applyDateFormat(gs, HOJA, res.data.updates?.updatedRange, 1);
      }
      return NextResponse.json({ ok: true, written: rows.length, actualizadas: updates.length, nuevas: nuevas.length });
    }

    // ── CONTROL DESPACHO: upsert by fecha::cod, update patente columns ──
    if (sheet === 'CONTROL DESPACHO') {
      const readRes = await gs.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range:         'CONTROL DESPACHO!A:G',
      });
      const sheetRows = readRes.data.values ?? [];
      const rowMap = new Map<string, number>();
      for (let i = 1; i < sheetRows.length; i++) {
        const r = sheetRows[i];
        if (r?.[0] && r?.[2]) rowMap.set(`${r[0]}::${r[2]}`, i + 1);
      }
      const updateData: { range: string; values: (string | number)[][] }[] = [];
      const newRows: (string | number)[][] = [];
      for (const row of rows) {
        const key = `${row[0]}::${row[2]}`;
        const v1  = row[5] != null ? String(row[5]) : '';
        const v2  = row[6] != null ? String(row[6]) : '';
        const existingRowNum = rowMap.get(key);
        if (existingRowNum) {
          if (v1) updateData.push({ range: `CONTROL DESPACHO!F${existingRowNum}`, values: [[v1]] });
          if (v2) updateData.push({ range: `CONTROL DESPACHO!G${existingRowNum}`, values: [[v2]] });
        } else {
          newRows.push(row);
        }
      }
      if (updateData.length > 0) {
        await gs.spreadsheets.values.batchUpdate({
          spreadsheetId: SPREADSHEET_ID,
          requestBody:   { valueInputOption: 'USER_ENTERED', data: updateData },
        });
      }
      if (newRows.length > 0) {
        const appendRes = await gs.spreadsheets.values.append({
          spreadsheetId:    SPREADSHEET_ID,
          range:            'CONTROL DESPACHO!A1',
          valueInputOption: 'USER_ENTERED',
          insertDataOption: 'INSERT_ROWS',
          requestBody:      { values: newRows },
        });
        // Fix: USER_ENTERED convierte "DD/MM/YYYY" a serial de fecha (p.ej. 46206).
        // Aplicar formato de fecha en col A de las filas recién insertadas.
        await applyDateFormat(gs, 'CONTROL DESPACHO', appendRes.data.updates?.updatedRange, 0);
      }
      return NextResponse.json({ ok: true, updated: updateData.length, appended: newRows.length });
    }

    // ── Other allowed sheets (HISTORIAL, RECEPCIÓN TIENDA, etc.) — always append ──
    const otherAppendRes = await gs.spreadsheets.values.append({
      spreadsheetId:    SPREADSHEET_ID,
      range:            `${sheet}!A1`,
      valueInputOption: 'USER_ENTERED',
      insertDataOption: 'INSERT_ROWS',
      requestBody:      { values: rows },
    });

    // Fix: USER_ENTERED convierte "DD/MM/YYYY" a serial de fecha (p.ej. 46206).
    // HISTORIAL escribe fechaDDMM en col A (índice 0). Aplicar formato de fecha post-append.
    if (sheet === 'HISTORIAL') {
      await applyDateFormat(gs, 'HISTORIAL', otherAppendRes.data.updates?.updatedRange, 0);
    }

    return NextResponse.json({ ok: true, written: rows.length });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[sheets-write]', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
