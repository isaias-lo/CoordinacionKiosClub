// Leer y escribir la hoja PICKING de «Abastecimiento por Olas».
//
// Es una planilla DISTINTA de la del sistema: `GOOGLE_SPREADSHEET_ID` apunta a «Base de Datos
// Despacho/Recepcion», y esta es otra, de otro equipo. Por eso tiene su propio id.
//
// ── LA CUENTA DE SERVICIO NECESITA PERMISO DE EDITOR ──────────────────────────────────────────
//
// Medido el 06/11/2026 con la API de Drive: sobre esta planilla la cuenta tiene `canEdit=false`
// —solo lectura—, mientras que sobre la del sistema tiene `canEdit=true`. Hasta que alguien la
// comparta como **Editor**, la lectura y la vista previa funcionan y la escritura devuelve 403.
// `ESCRITURA_SIN_PERMISO` traduce ese 403 a un mensaje que dice qué hacer, en vez de dejar un
// «Error 403» que nadie sabe cómo resolver.
//
// ── SOLO SE TOCAN DOS COLUMNAS ────────────────────────────────────────────────────────────────
//
// F (Pistolero) y S (Usuario). Nunca A, B ni C —las pone quien arma el esqueleto antes del
// turno— ni T, U o X, que son fórmulas. `escribirCeldas` lo verifica sobre lo que recibe: es la
// última barrera antes de la API, y una llamada mal armada tiene que fallar acá y no escribir
// media hoja. Ver `registroOlas.ts` para el porqué de cada columna.

import { google } from 'googleapis';
import { formulasDe, gruposDeTienda, rangoASoltar }
  from '@/features/picking/planilla/esqueletoOlas';
import { fechaDeSerial, serialDeFecha, type Escritura, type FilaHoja }
  from '@/features/picking/planilla/registroOlas';
import { nombresDelBono } from '@/features/picking/planilla/nombresDelBono';

/**
 * El id de la planilla de olas.
 *
 * Va con valor por defecto en el código y no solo por entorno: es un documento fijo del negocio,
 * como lo son los nombres de las hojas. Sin el valor por defecto, olvidarse de la variable en
 * Vercel no daría un error visible — daría un botón que no encuentra el día y parece roto.
 */
const OLAS_ID = process.env.GOOGLE_OLAS_SPREADSHEET_ID
  ?? '1tVQ4L4Sdr7gdwZfo_AZ-qFjiyaKNHyybiWR1t2n38GM';

const HOJA = 'PICKING';

/** Las dos únicas columnas que este módulo escribe. */
const COLUMNAS_PERMITIDAS = new Set(['F', 'S']);

export class SinPermisoDeEscritura extends Error {
  constructor(public correo: string) {
    super(`La cuenta ${correo} puede leer la planilla de olas pero no escribirla. ` +
          'Hay que compartirle el documento como Editor.');
    this.name = 'SinPermisoDeEscritura';
  }
}

export class BloqueNoEncontrado extends Error {
  constructor(public fecha: string, public cercanas: string[]) {
    super(`No hay filas con fecha ${fecha} en la hoja ${HOJA}.`);
    this.name = 'BloqueNoEncontrado';
  }
}

function credenciales(): { client_email: string; private_key: string } {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no configurado');
  return JSON.parse(raw) as { client_email: string; private_key: string };
}

function cliente(soloLectura: boolean) {
  const credentials = credenciales();
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: [soloLectura
      ? 'https://www.googleapis.com/auth/spreadsheets.readonly'
      : 'https://www.googleapis.com/auth/spreadsheets'],
  });
  return google.sheets({ version: 'v4', auth });
}

/**
 * Los nombres de las filas de «Bono Picking», con sus espacios. Solo lectura.
 *
 * Es lo que decide con qué texto exacto se escribe a cada persona en PICKING!F: el bono suma por
 * ese texto y un espacio de diferencia lo deja en cero. Ver `planilla/nombresDelBono.ts`.
 */
export async function leerNombresDelBono(): Promise<string[]> {
  const r = await cliente(true).spreadsheets.values.get({
    spreadsheetId: OLAS_ID, range: "'Bono Picking'!A:A", valueRenderOption: 'FORMATTED_VALUE',
  });
  return nombresDelBono(r.data.values ?? []);
}

/** El correo de la cuenta de servicio, para poder decir a quién hay que darle permiso. */
export function correoDeServicio(): string {
  try { return credenciales().client_email; } catch { return '(cuenta no configurada)'; }
}

export interface BloqueDia {
  /** La primera y la última fila del bloque, 1-based, tal como las numera la hoja. */
  desde: number;
  hasta: number;
  filas: FilaHoja[];
}

/**
 * El bloque de filas de un día.
 *
 * Se hace en dos lecturas y no en una: la hoja tiene ~36.000 filas con datos y traerlas enteras
 * con sus 19 columnas sería varios megas en cada clic. La primera lectura trae SOLO la columna A
 * —los seriales— para ubicar el rango, y la segunda trae ese rango completo.
 *
 * Exige que el bloque sea contiguo. Si el mismo día apareciera en dos tramos separados, se toma
 * el primero y el resto queda sin registrar; por eso `desde`/`hasta` se devuelven y la pantalla
 * los muestra: un bloque de 3 filas cuando el día tiene 29 tiendas se ve a simple vista.
 */
export async function leerBloqueDia(fecha: string): Promise<BloqueDia> {
  const gs = cliente(true);
  const objetivo = serialDeFecha(fecha);

  const colA = await gs.spreadsheets.values.get({
    spreadsheetId: OLAS_ID, range: `${HOJA}!A:A`, valueRenderOption: 'UNFORMATTED_VALUE',
  });
  const seriales = (colA.data.values ?? []).map(f => Number(f?.[0]));

  let desde = -1, hasta = -1;
  for (let i = 0; i < seriales.length; i++) {
    if (seriales[i] !== objetivo) { if (desde >= 0) break; continue; }
    if (desde < 0) desde = i + 1;
    hasta = i + 1;
  }

  if (desde < 0) {
    // Qué fechas SÍ hay cerca del final, para que el aviso sea útil y no solo un «no está».
    const cercanas = [...new Set(seriales.slice(-200).map(fechaDeSerial).filter(Boolean) as string[])];
    throw new BloqueNoEncontrado(fecha, cercanas.slice(-4));
  }

  const r = await gs.spreadsheets.values.get({
    spreadsheetId: OLAS_ID, range: `${HOJA}!A${desde}:S${hasta}`,
    valueRenderOption: 'UNFORMATTED_VALUE',
  });
  const filas: FilaHoja[] = (r.data.values ?? []).map((f, i) => ({
    fila: desde + i,
    tienda: String(f?.[1] ?? ''),
    seccion: String(f?.[2] ?? ''),
    pistolero: String(f?.[5] ?? ''),
    usuario: String(f?.[18] ?? ''),
  }));

  return { desde, hasta, filas };
}

/**
 * Las filas de la hoja de un RANGO de días, cada una con su fecha. Solo lectura.
 *
 * Es lo que usa Estadísticas para saber quién usó cada cuenta cada día: ver
 * `seguimiento/atribucion.ts`. Hace las mismas dos lecturas que `leerBloqueDia` —la columna A para
 * ubicar el tramo y después el tramo— y filtra por fecha y no por posición: si un día quedó fuera
 * de orden más abajo, igual entra, y lo que haya en el medio de otra fecha se descarta.
 */
export async function leerRegistro(
  desde: string, hasta: string,
): Promise<Array<FilaHoja & { fecha: string }>> {
  const gs = cliente(true);
  const a = serialDeFecha(desde), b = serialDeFecha(hasta);

  const colA = await gs.spreadsheets.values.get({
    spreadsheetId: OLAS_ID, range: `${HOJA}!A:A`, valueRenderOption: 'UNFORMATTED_VALUE',
  });
  let ini = -1, fin = -1;
  (colA.data.values ?? []).forEach((f, i) => {
    const s = Number(f?.[0]);
    if (s >= a && s <= b) { if (ini < 0) ini = i + 1; fin = i + 1; }
  });
  if (ini < 0) return [];

  const r = await gs.spreadsheets.values.get({
    spreadsheetId: OLAS_ID, range: `${HOJA}!A${ini}:S${fin}`, valueRenderOption: 'UNFORMATTED_VALUE',
  });
  const out: Array<FilaHoja & { fecha: string }> = [];
  (r.data.values ?? []).forEach((f, i) => {
    const s = Number(f?.[0]);
    const fecha = s >= a && s <= b ? fechaDeSerial(s) : null;
    if (!fecha) return;
    out.push({
      fila: ini + i, fecha,
      tienda: String(f?.[1] ?? ''), seccion: String(f?.[2] ?? ''),
      pistolero: String(f?.[5] ?? ''), usuario: String(f?.[18] ?? ''),
    });
  });
  return out;
}

/**
 * Escribe las celdas de un plan. Devuelve cuántas se escribieron.
 *
 * Una celda por rango y no un rango por bloque: las filas a escribir no son contiguas —una
 * tienda sin carga deja su fila vacía en el medio— y un rango continuo pisaría esas celdas con
 * vacío. `batchUpdate` las manda todas en UNA llamada igual.
 *
 * `RAW` y no `USER_ENTERED`: los nombres son texto y punto. Con `USER_ENTERED`, un nombre que
 * empezara con `=` o `+` se interpretaría como fórmula.
 */
export async function escribirCeldas(escrituras: Escritura[]): Promise<number> {
  if (escrituras.length === 0) return 0;

  const invalidas = escrituras.filter(e => !COLUMNAS_PERMITIDAS.has(e.columna));
  if (invalidas.length) {
    throw new Error(`Intento de escribir en columnas que no son F ni S: ` +
      [...new Set(invalidas.map(e => e.columna))].join(', '));
  }

  const gs = cliente(false);
  try {
    const r = await gs.spreadsheets.values.batchUpdate({
      spreadsheetId: OLAS_ID,
      requestBody: {
        valueInputOption: 'RAW',
        data: escrituras.map(e => ({
          range: `${HOJA}!${e.columna}${e.fila}`,
          values: [[e.valor]],
        })),
      },
    });
    return r.data.totalUpdatedCells ?? 0;
  } catch (e) {
    const codigo = (e as { code?: number; status?: number })?.code
      ?? (e as { status?: number })?.status;
    if (codigo === 403) throw new SinPermisoDeEscritura(correoDeServicio());
    throw e;
  }
}

/** Lo que hace falta saber del final de la hoja para poder agregar un día. */
export interface ColaHoja {
  /** La última fila con datos. El bloque nuevo arranca en la siguiente. */
  ultimaFila: number;
  /** La primera fila del último bloque: se usa como molde de formato y de validación. */
  moldeFila: number;
  /** El color de fondo de ese último bloque, para alternar. `null` si no se pudo leer. */
  colorAnterior: string | null;
}

const aHex = (c?: { red?: number | null; green?: number | null; blue?: number | null } | null): string | null =>
  c ? '#' + [c.red, c.green, c.blue]
        .map(v => Math.round((v ?? 0) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
    : null;

/**
 * Dónde termina la hoja y de qué color es el último día.
 *
 * El molde es la PRIMERA fila del último bloque y no una cualquiera: de ahí se copian el formato
 * de fecha, los bordes y las listas desplegables de las columnas B, C, F, G y H. Una fila creada
 * sin eso se vería distinta y perdería los desplegables, que es con lo que se llena a mano.
 */
export async function leerColaHoja(): Promise<ColaHoja> {
  const gs = cliente(true);
  const colA = await gs.spreadsheets.values.get({
    spreadsheetId: OLAS_ID, range: `${HOJA}!A:A`, valueRenderOption: 'UNFORMATTED_VALUE',
  });
  const seriales = (colA.data.values ?? []).map(f => Number(f?.[0]));
  let ultimaFila = 0;
  for (let i = 0; i < seriales.length; i++) if (seriales[i]) ultimaFila = i + 1;
  if (!ultimaFila) throw new Error('La hoja PICKING no tiene ninguna fila con fecha');

  // Hacia atrás hasta que cambie el serial: ahí empieza el último bloque.
  const ultimo = seriales[ultimaFila - 1];
  let moldeFila = ultimaFila;
  while (moldeFila > 2 && seriales[moldeFila - 2] === ultimo) moldeFila--;

  const g = await gs.spreadsheets.get({
    spreadsheetId: OLAS_ID, ranges: [`${HOJA}!A${moldeFila}:A${moldeFila}`], includeGridData: true,
    fields: 'sheets.data.rowData.values.effectiveFormat.backgroundColor',
  });
  const color = aHex(g.data.sheets?.[0]?.data?.[0]?.rowData?.[0]?.values?.[0]
    ?.effectiveFormat?.backgroundColor);

  return { ultimaFila, moldeFila, colorAnterior: color };
}

/** El mismo error, o «sin permiso» si Sheets respondió 403. */
function conPermiso(e: unknown): unknown {
  const codigo = (e as { code?: number; status?: number })?.code ?? (e as { status?: number })?.status;
  return codigo === 403 ? new SinPermisoDeEscritura(correoDeServicio()) : e;
}

/** Filas que se agregan de una vez cuando el bloque ya no cabe: cerca de un mes de días. */
const FILAS_DE_RESERVA = 3000;

/**
 * Cuántas filas hay que agregarle a la hoja para que quepa un bloque que termina en `hasta`.
 *
 * La hoja no crece sola: escribir más abajo de su última fila es un error de Sheets, y ese día no se podría
 * registrar. El 31/12/2026 tenía 43.953 filas y los días iban por la 40.568, a unas 117 por día: se acababa a
 * principios de febrero de 2027. Si Sheets no dice cuántas tiene, no se agrega nada y se escribe como siempre.
 */
export function filasQueFaltan(filasDeLaHoja: number | null | undefined, hasta: number): number {
  if (!filasDeLaHoja || hasta <= filasDeLaHoja) return 0;
  return hasta - filasDeLaHoja + FILAS_DE_RESERVA;
}

/** Una fila del bloque a crear, ya con su contenido de A, B y C. */
export interface FilaACrear { tienda: string; seccion: string }

/**
 * Crea el bloque de un día al final de la hoja y devuelve en qué filas quedó.
 *
 * El orden importa y es este:
 *
 * 1. **Soltar las combinaciones** que hubiera en el rango, y **copiar formato y validación** de
 *    la fila molde. Son dos pegados distintos: `PASTE_FORMAT` no trae las listas desplegables,
 *    para eso está `PASTE_DATA_VALIDATION`. Sin esto las filas nuevas pierden los desplegables
 *    de B, C, F, G y H, que es con lo que se completa a mano.
 * 2. **Pintar el fondo** del color que toca, encima del que vino en el formato copiado.
 * 3. **Combinar la columna B** sobre las filas de cada tienda, que es lo que hace que el código
 *    se vea una vez, centrado sobre sus tres secciones. Ver abajo.
 * 4. **Escribir A, B y C** en RAW. La fecha va como NÚMERO DE SERIE y no como texto: la columna
 *    es numérica con formato de fecha, y un texto «11/11/2026» ahí se leería distinto según la
 *    configuración regional de la planilla — en una local en inglés, el 06/11 sería el 11 de
 *    junio.
 * 5. **Escribir las fórmulas** de T, U y X en USER_ENTERED, que es lo único que las interpreta
 *    como fórmula y no como texto.
 *
 * No se escribe nada entre D y S: esas quedan vacías, igual que en los días que arma una persona.
 *
 * ── POR QUÉ HAY QUE DESCOMBINAR Y VOLVER A COMBINAR ───────────────────────────────────────────
 *
 * La hoja viene prearmada hasta la fila ~42.999 con la columna B combinada **cada tres filas, de
 * corrido**. Esa rejilla no coincide con los bloques: un bloque no mide un múltiplo de tres —tras
 * las tiendas van las filas de chocolates, las dos de congelados y, lunes y miércoles, la de
 * Falabella Full— así que cada día arranca corrido respecto del anterior. Medido el 19/11/2026:
 * el bloque del 18 terminó en la 36.904 y el del 19 arrancó en la 36.905, que cae en mitad del
 * grupo prearmado 36.903–36.905.
 *
 * Por eso no alcanza con respetar lo que venga: hay que **soltar** lo que haya en el rango y
 * **poner** las combinaciones sobre los grupos reales, que los calcula `gruposDeTienda`.
 *
 * **El rango que se suelta no es el del bloque**, sino el que devuelve `rangoASoltar`: la API
 * rechaza con 400 un `unmergeCells` que parta una combinación por la mitad, y como el bloque casi
 * nunca mide un múltiplo de tres, sus bordes caen dentro de la rejilla. Eso tumbó el registro del
 * 20/11/2026 entero — ver la cabecera de `rangoASoltar`. Lo que se suelta de más son dos filas a
 * cada lado como mucho, de rejilla vacía.
 *
 * Hasta el 19/11/2026 esto no se hacía, y el pegado de formato —que copia una fila SOLA, sin
 * combinación— las borraba todas: el bloque de ese día quedó con las 94 filas sueltas y un
 * desplegable de tienda en cada una, donde los demás días tienen uno por tienda.
 */
export async function crearBloqueDia(
  fecha: string, filas: FilaACrear[], color: string, cola: ColaHoja,
): Promise<{ desde: number; hasta: number }> {
  if (filas.length === 0) throw new Error('No hay filas que crear');

  const gs = cliente(false);
  const desde = cola.ultimaFila + 1;
  const hasta = cola.ultimaFila + filas.length;
  const serial = serialDeFecha(fecha);

  const meta = await gs.spreadsheets.get({
    spreadsheetId: OLAS_ID, fields: 'sheets.properties(sheetId,title,gridProperties(rowCount))' });
  const hoja = meta.data.sheets?.find(s => s.properties?.title === HOJA);
  const sheetId = hoja?.properties?.sheetId;
  if (sheetId == null) throw new Error(`No encontré la hoja ${HOJA}`);
  const filasPorAgregar = filasQueFaltan(hoja?.properties?.gridProperties?.rowCount, hasta);

  const rango = (r0: number, r1: number, c0: number, c1: number) =>
    ({ sheetId, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 });
  const molde = rango(cola.moldeFila - 1, cola.moldeFila, 0, 25);   // A..Y
  const destino = rango(desde - 1, hasta, 0, 25);

  const rgb = (hex: string) => ({
    red: parseInt(hex.slice(1, 3), 16) / 255,
    green: parseInt(hex.slice(3, 5), 16) / 255,
    blue: parseInt(hex.slice(5, 7), 16) / 255,
  });

  if (filasPorAgregar > 0) {
    await gs.spreadsheets.batchUpdate({
      spreadsheetId: OLAS_ID,
      requestBody: { requests: [{ appendDimension: { sheetId, dimension: 'ROWS', length: filasPorAgregar } }] },
    }).catch((e: unknown) => { throw conPermiso(e); });
  }

  // Ya con filas suficientes: leer un rango que pasa del final de la hoja también es un error de Sheets.
  // Qué combinaciones toca el bloque. Pedir la hoja CON un rango acota la respuesta a las que lo
  // cruzan: sin el rango vendrían las ~14.000 de la rejilla entera.
  const conMerges = await gs.spreadsheets.get({
    spreadsheetId: OLAS_ID,
    ranges: [`${HOJA}!A${desde}:Y${hasta}`],
    fields: 'sheets.merges',
  });
  const tocadas = (conMerges.data.sheets?.[0]?.merges ?? [])
    .filter((m): m is { startRowIndex: number; endRowIndex: number } =>
      typeof m.startRowIndex === 'number' && typeof m.endRowIndex === 'number');
  const soltar = rangoASoltar(desde, hasta, tocadas);

  try {
    await gs.spreadsheets.batchUpdate({
      spreadsheetId: OLAS_ID,
      requestBody: { requests: [
        // Primero soltar: el pegado de formato de una fila sola ya las borraría, pero las que
        // empiezan antes del bloque sobrevivirían y se cruzarían con las nuevas.
        { unmergeCells: { range: rango(soltar.startRowIndex, soltar.endRowIndex, 0, 25) } },
        { copyPaste: { source: molde, destination: destino, pasteType: 'PASTE_FORMAT' } },
        { copyPaste: { source: molde, destination: destino, pasteType: 'PASTE_DATA_VALIDATION' } },
        { repeatCell: {
            range: destino,
            cell: { userEnteredFormat: { backgroundColor: rgb(color) } },
            fields: 'userEnteredFormat.backgroundColor',
        } },
      ] },
    });

    await gs.spreadsheets.values.batchUpdate({
      spreadsheetId: OLAS_ID,
      requestBody: {
        valueInputOption: 'RAW',
        data: [{
          range: `${HOJA}!A${desde}:C${hasta}`,
          values: filas.map(f => [serial, f.tienda, f.seccion]),
        }],
      },
    });

    await gs.spreadsheets.values.batchUpdate({
      spreadsheetId: OLAS_ID,
      requestBody: {
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: `${HOJA}!T${desde}:U${hasta}`,
            values: filas.map((_, i) => {
              const f = formulasDe(desde + i);
              return [f.T, f.U];
            }) },
          { range: `${HOJA}!X${desde}:X${hasta}`,
            values: filas.map((_, i) => [formulasDe(desde + i).X]) },
        ],
      },
    });

    // Combinar al FINAL, no antes de escribir: en una celda ya combinada solo existe la de arriba
    // a la izquierda, y escribir sobre las otras no se puede. Con el orden al revés el bloque se
    // crearía sin tiendas ni secciones.
    //
    // La columna B es la 1 (A es la 0). Las filas van 0-based y el final es exclusivo, así que un
    // grupo que va de `g.desde` a `g.hasta` dentro del bloque se escribe `[base+desde, base+hasta+1)`.
    const combinar = gruposDeTienda(filas).map(g => ({
      mergeCells: {
        range: rango(desde - 1 + g.desde, desde - 1 + g.hasta + 1, 1, 2),
        mergeType: 'MERGE_ALL' as const,
      },
    }));
    if (combinar.length) {
      await gs.spreadsheets.batchUpdate({
        spreadsheetId: OLAS_ID, requestBody: { requests: combinar },
      });
    }
  } catch (e) {
    const codigo = (e as { code?: number; status?: number })?.code
      ?? (e as { status?: number })?.status;
    if (codigo === 403) throw new SinPermisoDeEscritura(correoDeServicio());
    throw e;
  }

  return { desde, hasta };
}

/** Lo que la hoja tiene de un día, sin traerse el bloque entero. */
export interface ResumenDia {
  fecha: string;
  filas: number;
  conNombre: number;
  desde: number;
  hasta: number;
}

/**
 * Cuántas filas tiene cada día en la hoja y cuántas llevan nombre.
 *
 * Es para el aviso de días sin registrar, que pregunta por varios días a la vez. Se hace con UNA
 * lectura de dos columnas —A (la fecha) y F (el nombre)— en vez de un `leerBloqueDia` por día:
 * esa función hace dos lecturas cada vez y una de ellas trae la columna A entera, así que
 * preguntar por diez días costaría veinte lecturas de ~36.000 filas.
 *
 * Un día que no está en la hoja simplemente no sale en el resultado; quien llama distingue «no
 * está» de «está vacío», que son cosas distintas.
 */
export async function resumenPorDia(fechas: readonly string[]): Promise<ResumenDia[]> {
  const buscados = new Map<number, string>();
  for (const f of fechas) {
    const s = serialDeFecha(f);
    if (Number.isFinite(s)) buscados.set(s, f);
  }
  if (buscados.size === 0) return [];

  const gs = cliente(true);
  const r = await gs.spreadsheets.values.batchGet({
    spreadsheetId: OLAS_ID,
    ranges: [`${HOJA}!A:A`, `${HOJA}!F:F`],
    valueRenderOption: 'UNFORMATTED_VALUE',
  });
  const colA = r.data.valueRanges?.[0]?.values ?? [];
  const colF = r.data.valueRanges?.[1]?.values ?? [];

  const acum = new Map<string, ResumenDia>();
  for (let i = 0; i < colA.length; i++) {
    const fecha = buscados.get(Number(colA[i]?.[0]));
    if (!fecha) continue;
    const fila = i + 1;
    let a = acum.get(fecha);
    if (!a) { a = { fecha, filas: 0, conNombre: 0, desde: fila, hasta: fila }; acum.set(fecha, a); }
    a.filas++;
    a.hasta = fila;
    if (String(colF[i]?.[0] ?? '').trim()) a.conNombre++;
  }
  return [...acum.values()];
}
