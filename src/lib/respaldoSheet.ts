// Escribir el respaldo de productividad en «Productividad pickers · Respaldo».
//
// La planilla es de la app: se creó el 21/11/2026 y el coordinador aprobó sus cuatro pestañas el
// 22/11. Está en la Mi unidad de despachocd@ y compartida como Editora con la cuenta de servicio,
// que es la ÚNICA credencial de Google del código —no pickingcd@—. Qué se escribe lo decide
// `features/picking/seguimiento/respaldoProductividad.ts`; acá solo se lee, se escribe el día y se
// borra su copia anterior.
//
// ── EL ORDEN, POR PESTAÑA ─────────────────────────────────────────────────────────────────────
//
//   1. Se lee el encabezado: se escribe por NOMBRE de columna, así la hoja se puede reordenar.
//   2. Se agregan las filas nuevas al final, con `USER_ENTERED`: así la fecha, las horas y los
//      números quedan como fecha, hora y número, y no como texto.
//   3. DESPUÉS se borra la copia anterior de esos días, sin tocar lo recién escrito: registrar dos
//      veces el mismo día no duplica. Hasta el 28/12/2026 se borraba antes de escribir, y si la
//      escritura fallaba el día quedaba sin filas. Ahora, si falla la escritura, no se borró nada; y si
//      otra copia movió las filas entre medio (`bloqueIntacto`), no se borra y se avisa: mejor filas
//      repetidas, a la vista, que perder lo nuevo. La copia siguiente las limpia.
//   4. Se ordena todo por fecha (un día re-registrado no queda al final, después de los siguientes).
//   5. Se relee la columna «Fecha» y se pinta la pestaña entera POR BLOQUE: cada día toma el color
//      siguiente al de arriba (desde el 26/12/2026; antes iba por fecha par o impar, y una pestaña
//      sin un día en el medio dejaba dos días seguidos del mismo color). Se pinta todo y no solo lo
//      agregado: un día que entra en el medio corre el color de los de abajo.
//
// Desde el 26/12/2026 (planilla nueva), antes del paso 1: si la pestaña no existe se crea con sus
// columnas, y si existe se ponen sus encabezados al día —los nombres nuevos en su lugar, lo que falta
// al final— en la MISMA pasada en que se escribe. Y se pueden escribir varios días de una vez: el
// cierre nocturno copia tres, con una sola pasada por pestaña (así son unas 24 escrituras y no 72, y
// Sheets permite 60 por minuto).

import { google, type sheets_v4 } from 'googleapis';
import { aColorSheets } from '@/lib/coloresZona';
import {
  COLUMNAS, PESTANAS, alinear, bloqueEscrito, bloqueIntacto, claveDeEncabezado, coloresPorBloque, columnasQueFaltan, corregidasAMano,
  encabezadosAlDia, tramosAReemplazar, type FilaRespaldo, type PestanaRespaldo,
} from '@/features/picking/seguimiento/respaldoProductividad';
import {
  FILAS_DE_PERSONAS, PESTANAS_DE_FORMULAS, PRIMERA_FILA_BONO, cambiosDiasEspeciales, contenidoBono, contenidoDiasHabiles,
  contenidoLeeme, contenidoTodo, isoDeCelda, personasParaAgregar,
  paraLocale, type Contenido, type PestanaDeFormulas,
} from '@/features/picking/seguimiento/planillaFormulas';
import { aCeldas, filasDeLaP, nombreDelMes, revisarCierre } from '@/features/picking/seguimiento/cierreDelMes';

/** El id de la planilla. Con valor por defecto, como la de olas: es un documento fijo. */
const RESPALDO_ID = process.env.GOOGLE_RESPALDO_PRODUCTIVIDAD_ID
  ?? '1dD9B-kjRmCzjHBTNPV749T65x3UAGtfu7wU1x-oNB60';

export const URL_RESPALDO = `https://docs.google.com/spreadsheets/d/${RESPALDO_ID}/edit`;

/** «Bono Picking · históricos»: una pestaña por mes cerrado, solo para consultar (la app no la lee). Está en la
 *  carpeta «Bono Picking» del Drive de pickingcd@, compartida con la cuenta de servicio como editor (29/12/2026). */
const HISTORICOS_ID = process.env.GOOGLE_BONO_HISTORICOS_ID ?? '12Si-IG6OdnFURFcq9cLnWLsry-2VHG3LeiN2Bwj6a4c';
export const URL_HISTORICOS = `https://docs.google.com/spreadsheets/d/${HISTORICOS_ID}/edit`;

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

/**
 * De esos días, los que tienen filas corregidas a mano en la hoja y cuántas. Volver a copiar reemplaza el día entero y
 * las borraría: el 21/12/2026 hay diez así. Se mira antes de copiar; ver `corregidasAMano`.
 */
export async function diasCorregidosAMano(dias: readonly string[]): Promise<Map<string, number>> {
  const sheets = cliente();
  const meta = await sheets.spreadsheets.get({ spreadsheetId: RESPALDO_ID, fields: 'sheets(properties(sheetId,title))' });
  const titulos = (meta.data.sheets ?? []).map(s => s.properties?.title ?? '').filter(t => CON_ATRIBUCION.has(claveDeEncabezado(t)));
  if (titulos.length === 0) return new Map();
  // En dos lecturas y no en una por columna: la copia tiene 60 segundos y Sheets cuenta las lecturas por minuto.
  const enc = await sheets.spreadsheets.values.batchGet({ spreadsheetId: RESPALDO_ID, ranges: titulos.map(t => rango(t, '1:1')) });
  const columnas = titulos.flatMap((t, k) => {
    const claves = (enc.data.valueRanges?.[k]?.values?.[0] ?? []).map(v => claveDeEncabezado(String(v ?? '')));
    const iFecha = claves.indexOf('fecha'), iComo = claves.indexOf(claveDeEncabezado('Cómo se atribuyó'));
    return iFecha < 0 || iComo < 0 ? [] : [[t, letra(iFecha)], [t, letra(iComo)]];
  });
  if (columnas.length === 0) return new Map();
  const leidas = await sheets.spreadsheets.values.batchGet({
    spreadsheetId: RESPALDO_ID, ranges: columnas.map(([t, c]) => rango(t, `${c}:${c}`)), majorDimension: 'COLUMNS',
    valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER',
  });
  const out = new Map<string, number>();
  for (let k = 0; k < columnas.length; k += 2) {
    const [fechas, como] = [k, k + 1].map(n => leidas.data.valueRanges?.[n]?.values?.[0] ?? []);
    for (const [dia, n] of corregidasAMano(fechas, como, dias)) out.set(dia, (out.get(dia) ?? 0) + n);
  }
  return out;
}

/** Las pestañas donde cada fila dice cómo se atribuyó. */
const CON_ATRIBUCION = new Set((['Seco', 'Chocolates', 'Congelados', 'Resumen diario'] as const).map(claveDeEncabezado));

export interface ResultadoPestana {
  /** Filas escritas. */
  escritas: number;
  /** Filas que ya había de ese día: la copia anterior, borrada después de escribir la nueva. */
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

      // La columna «Fecha», sin formato: una fecha llega como su serial.
      const col = letra(iFecha);
      const leerFechas = () => sheets.spreadsheets.values.get({
        spreadsheetId: RESPALDO_ID, range: rango(titulo, `${col}:${col}`), majorDimension: 'COLUMNS',
        valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER',
      });

      // 2. Las filas nuevas, al final, ANTES de tocar lo viejo. Sheets dice dónde las dejó.
      let escrito: { desde: number; hasta: number } | null = null;
      if (filas.length > 0) {
        const agregado = await sheets.spreadsheets.values.append({
          spreadsheetId: RESPALDO_ID, range: rango(titulo, 'A1'),
          valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS',
          requestBody: { values: filas.map(f => alinear(encabezados, f)) },
        });
        escrito = bloqueEscrito(agregado.data.updates?.updatedRange);
        if (!escrito) {
          throw new Error(`En «${titulo}» lo nuevo quedó escrito, pero Sheets no dijo dónde y la copia anterior de ` +
                          'ese día no se borró: puede haber filas repetidas. Vuelve a copiar el día.');
        }
      }

      // 3. La copia anterior de esos días, menos lo recién escrito. Se relee justo antes de borrar.
      const leida = await leerFechas();
      const columna = leida.data.values?.[0] ?? [];
      if (escrito && !bloqueIntacto(columna, dias, escrito)) {
        throw new Error(`En «${titulo}» lo nuevo quedó escrito, pero otra copia movió las filas al mismo tiempo y la ` +
                        'copia anterior de ese día no se borró: puede haber filas repetidas. Vuelve a copiar el día.');
      }
      const tramos = tramosAReemplazar(columna, dias, escrito);
      if (tramos.length > 0) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId: RESPALDO_ID,
          requestBody: { requests: tramos.map(t => ({
            deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: t.desde, endIndex: t.hasta } },
          })) },
        });
      }

      if (filas.length > 0) {
        // 4. El orden por fecha.
        await sheets.spreadsheets.batchUpdate({ spreadsheetId: RESPALDO_ID, requestBody: { requests: [{
          sortRange: {
            range: { sheetId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: encabezados.length },
            sortSpecs: [{ dimensionIndex: iFecha, sortOrder: 'ASCENDING' }],
          },
        }] } });
      }

      // 5. Los colores por bloque, sobre la pestaña ya ordenada. Se relee la columna en vez de calcular
      //    el orden acá: así se pinta lo que Sheets dejó, aunque haya filas escritas a mano.
      if (filas.length > 0 || tramos.length > 0) {
        const ordenada = await leerFechas();
        const pintar: sheets_v4.Schema$Request[] = coloresPorBloque(ordenada.data.values?.[0] ?? []).map(b => ({
          repeatCell: {
            range: { sheetId, startRowIndex: b.desde, endRowIndex: b.hasta, startColumnIndex: 0, endColumnIndex: encabezados.length },
            cell: { userEnteredFormat: { backgroundColor: aColorSheets(b.color) } },
            fields: 'userEnteredFormat.backgroundColor',
          },
        }));
        if (pintar.length > 0) {
          await sheets.spreadsheets.batchUpdate({ spreadsheetId: RESPALDO_ID, requestBody: { requests: pintar } });
        }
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

export interface PlanillaCompletada {
  /** Las pestañas de fórmulas que no existían y se crearon. */
  creadas: PestanaDeFormulas[];
  /** Cuántos días especiales recibieron su último validado (y su salida, si era de la app). */
  especiales: number;
  /** Cuántas personas nuevas se agregaron a la columna P de «Bono», y cuántas no cupieron. */
  personasAgregadas: number;
  personasSinLugar: number;
}

/**
 * Las pestañas de fórmulas y los días especiales (planilla nueva, aprobada el 26/12/2026).
 *
 * 1. Crea las que falten de «Todo», «Días hábiles», «Bono» y «Léeme», UNA vez y en ese orden: «Bono»
 *    usa a las dos primeras. Una que ya existe no se toca, para no pisar lo que la jefatura cambie (los
 *    parámetros, quién es indefinido, la hora real de salida). Para rehacer una, se borra la pestaña
 *    y la app la vuelve a crear en la copia siguiente.
 * 2. En los días especiales de los que hay dato escribe el último validado y, si la hora de salida es
 *    de la app, la salida: el último validado más 45 minutos. Ver `cambiosDiasEspeciales`.
 * 3. Agrega al final de la columna P de «Bono» las personas de la columna A que todavía no están, para que la
 *    jefatura solo marque «Indefinido» y «Termina mes». Nunca borra ni reordena. Ver `personasParaAgregar`.
 *
 * Va DESPUÉS de `escribirRespaldo`: «Todo» apunta a las columnas que esa pasada deja en «Resumen
 * diario» («Clave», «Unidades hoja»…).
 */
export async function completarPlanilla(ultimosPorDia: ReadonlyMap<string, string>): Promise<PlanillaCompletada> {
  const sheets = cliente();
  try {
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: RESPALDO_ID, fields: 'properties(locale),sheets(properties(sheetId,title))',
    });
    const locale = meta.data.properties?.locale ?? 'es_ES';
    const hay = new Set((meta.data.sheets ?? []).map(s => claveDeEncabezado(s.properties?.title ?? '')));
    const faltan = PESTANAS_DE_FORMULAS.filter(p => !hay.has(claveDeEncabezado(p)));

    if (faltan.length > 0) {
      const enc = await sheets.spreadsheets.values.get({ spreadsheetId: RESPALDO_ID, range: rango('Resumen diario', '1:1') });
      const encResumen = (enc.data.values?.[0] ?? []).map(v => String(v ?? ''));
      const contenidos: Record<PestanaDeFormulas, () => Contenido> = {
        'Todo': () => contenidoTodo(encResumen),
        'Días hábiles': contenidoDiasHabiles,
        'Bono': contenidoBono,
        'Léeme': contenidoLeeme,
      };
      for (const pestana of faltan) {
        const c = contenidos[pestana]();
        const ancho = Math.max(26, ...c.valores.map(f => f.length));
        const creada = await sheets.spreadsheets.batchUpdate({
          spreadsheetId: RESPALDO_ID,
          requestBody: { requests: [{ addSheet: { properties: {
            title: pestana, gridProperties: { frozenRowCount: c.fijas ?? 0, columnCount: ancho },
          } } }] },
        });
        const sheetId = creada.data.replies?.[0]?.addSheet?.properties?.sheetId;
        if (sheetId === null || sheetId === undefined) throw new Error(`No se pudo crear la pestaña «${pestana}».`);
        await sheets.spreadsheets.values.update({
          spreadsheetId: RESPALDO_ID, range: rango(pestana, 'A1'), valueInputOption: 'USER_ENTERED',
          requestBody: { values: c.valores.map(f => f.map(v => (typeof v === 'string' ? paraLocale(v, locale) : v))) },
        });
        const formato: sheets_v4.Schema$Request[] = [
          ...(c.combinar ?? []).map(m => ({ mergeCells: {
            range: { sheetId, startRowIndex: m.fila, endRowIndex: m.fila + 1, startColumnIndex: m.desde, endColumnIndex: m.hasta },
            mergeType: 'MERGE_ALL',
          } })),
          ...(c.negrita ?? []).map(f => ({ repeatCell: {
            range: { sheetId, startRowIndex: f, endRowIndex: f + 1 },
            cell: { userEnteredFormat: { textFormat: { bold: true } } },
            fields: 'userEnteredFormat.textFormat.bold',
          } })),
          ...(c.validaciones ?? []).map(v => ({ setDataValidation: {
            range: { sheetId, startRowIndex: v.filaDesde, endRowIndex: v.filaHasta, startColumnIndex: v.colDesde, endColumnIndex: v.colHasta },
            rule: {
              condition: { type: 'ONE_OF_LIST', values: v.valores.map(x => ({ userEnteredValue: x })) },
              strict: true, showCustomUi: true, inputMessage: v.ayuda,
            },
          } })),
        ];
        if (formato.length > 0) {
          await sheets.spreadsheets.batchUpdate({ spreadsheetId: RESPALDO_ID, requestBody: { requests: formato } });
        }
      }
    }

    // Los días especiales.
    let especiales = 0;
    if (ultimosPorDia.size > 0) {
      const leidas = await sheets.spreadsheets.values.get({
        spreadsheetId: RESPALDO_ID, range: rango('Días hábiles', 'A2:G'), valueRenderOption: 'FORMATTED_VALUE',
      });
      const cambios = cambiosDiasEspeciales(leidas.data.values ?? [], ultimosPorDia);
      if (cambios.length > 0) {
        await sheets.spreadsheets.values.batchUpdate({
          spreadsheetId: RESPALDO_ID,
          requestBody: {
            valueInputOption: 'USER_ENTERED',
            data: cambios.flatMap(c => [
              { range: rango('Días hábiles', `F${c.fila}`), values: [[c.ultimo]] },
              ...(c.salida !== undefined ? [{ range: rango('Días hábiles', `G${c.fila}`), values: [[c.salida]] }] : []),
            ]),
          },
        });
      }
      especiales = cambios.length;
    }

    // 3. Las personas nuevas de «Bono», al final de la P.
    const ultima = PRIMERA_FILA_BONO + FILAS_DE_PERSONAS - 1;
    const [enA, enP] = await Promise.all(['A', 'P'].map(col => sheets.spreadsheets.values.get({
      spreadsheetId: RESPALDO_ID, range: rango('Bono', `${col}${PRIMERA_FILA_BONO}:${col}${ultima}`), valueRenderOption: 'FORMATTED_VALUE',
    })));
    const plan = personasParaAgregar((enA.data.values ?? []).map(f => f[0]), (enP.data.values ?? []).map(f => f[0]), ultima);
    if (plan.nombres.length > 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: RESPALDO_ID, range: rango('Bono', `P${plan.desdeFila}:P${plan.desdeFila + plan.nombres.length - 1}`),
        valueInputOption: 'RAW', requestBody: { values: plan.nombres.map(n => [n]) },
      });
    }
    return { creadas: [...faltan], especiales, personasAgregadas: plan.nombres.length, personasSinLugar: plan.sinLugar };
  } catch (e) {
    const codigo = (e as { code?: number; status?: number })?.code ?? (e as { status?: number })?.status;
    if (codigo === 403) throw new SinPermisoEnRespaldo(correoDeServicio());
    throw e;
  }
}

// ── «Cerrar el mes» (29/12/2026) ───────────────────────────────────────────────────────────────────────────────
//
// Copia «Bono» tal como quedó, solo valores, a una pestaña nueva de «Bono Picking · históricos», y después saca de la
// P a los «No» en «Termina mes». Las reglas —mes completo y terminado, una vez por mes— están en `cierreDelMes.ts`.

export interface VistaDelCierre {
  puede: boolean;
  motivo?: string;
  pestana: string;
  /** «diciembre 2026». */
  mes: string;
  desde: string;
  hasta: string;
  /** Los que salen de la P al cerrar. */
  sacar: string[];
}

const ULTIMA_FILA_BONO = PRIMERA_FILA_BONO + FILAS_DE_PERSONAS - 1;

/** Lo que haría «Cerrar el mes» hoy, sin hacer nada. `hoy` en ISO de Chile. */
export async function vistaDelCierre(hoy: string): Promise<VistaDelCierre> {
  const sheets = cliente();
  const [periodo, ps, hist] = await Promise.all([
    sheets.spreadsheets.values.get({ spreadsheetId: RESPALDO_ID, range: rango('Bono', 'A1:D1'), valueRenderOption: 'UNFORMATTED_VALUE' }),
    sheets.spreadsheets.values.get({ spreadsheetId: RESPALDO_ID, range: rango('Bono', `P${PRIMERA_FILA_BONO}:T${ULTIMA_FILA_BONO}`) }),
    sheets.spreadsheets.get({ spreadsheetId: HISTORICOS_ID, fields: 'sheets.properties.title' }),
  ]);
  const fila = periodo.data.values?.[0] ?? [];
  const desde = isoDeCelda(fila[1]), hasta = isoDeCelda(fila[3]);
  const pestanas = (hist.data.sheets ?? []).map(t => t.properties?.title ?? '');
  const r = revisarCierre({ desde, hasta, hoy, pestanas });
  return { ...r, mes: desde ? nombreDelMes(desde) : '', desde, hasta, sacar: filasDeLaP(ps.data.values ?? []).sacar };
}

/**
 * Lo que las pestañas «Como la hoja del bono» y «Revisión» de Estadísticas leen del respaldo (30/12/2026), crudo:
 * las fechas como número de serie. Solo lee. Lo entiende `seguimiento/hojaDelBono.ts`.
 */
export interface HojaDelBonoCruda {
  periodo: unknown[];
  marcas: unknown[][];
  dias: unknown[][];
  control: unknown[][];
  resumen: unknown[][];
}

export async function leerHojaDelBono(): Promise<HojaDelBonoCruda> {
  const r = await cliente().spreadsheets.values.batchGet({
    spreadsheetId: RESPALDO_ID,
    valueRenderOption: 'UNFORMATTED_VALUE',
    ranges: [
      rango('Bono', 'A1:D1'),
      rango('Bono', `P${PRIMERA_FILA_BONO}:T${ULTIMA_FILA_BONO}`),
      rango('Días hábiles', 'A2:J400'),
      rango('Control', 'A1:L5000'),
      rango('Resumen diario', 'A1:Q40000'),
    ],
  });
  const v = (i: number) => (r.data.valueRanges?.[i]?.values ?? []) as unknown[][];
  return { periodo: v(0)[0] ?? [], marcas: v(1), dias: v(2), control: v(3), resumen: v(4) };
}

export interface MesCerrado { pestana: string; filas: number; sacados: string[]; url: string }

/**
 * Cierra el mes: vuelve a revisar todo en el servidor (no se confía en lo que vio la pantalla), copia «Bono» a la
 * pestaña nueva, la lee de vuelta y SOLO SI la copia calza saca de la P a los «No». `pestanaPedida` es la que mostró
 * la confirmación: si ya no coincide (alguien cambió el período entretanto), no se hace nada.
 */
export async function cerrarElMes(hoy: string, pestanaPedida: string, quien: string): Promise<MesCerrado> {
  const vista = await vistaDelCierre(hoy);
  if (!vista.puede) throw new Error(vista.motivo ?? 'No se puede cerrar el mes.');
  if (vista.pestana !== pestanaPedida) throw new Error('El período de «Bono» cambió desde que se abrió la confirmación: vuelve a abrirla.');
  const sheets = cliente();

  // 1. «Bono» como está, solo valores.
  const bono = await sheets.spreadsheets.values.get({
    spreadsheetId: RESPALDO_ID, range: rango('Bono', `A1:T${ULTIMA_FILA_BONO}`),
    valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'FORMATTED_STRING',
  });
  const valores = (bono.data.values ?? []).map(f => f.map(v => (v === null || v === undefined ? '' : v)));
  const personas = valores.slice(PRIMERA_FILA_BONO - 1).filter(f => String(f[0] ?? '').trim() !== '').length;

  // 2. La pestaña nueva de los históricos con la copia, el encabezado en negrita y una nota de cuándo y quién, en UNA
  //    sola llamada: o queda todo o no queda nada. El sheetId se elige aquí para poder llenarla en la misma llamada.
  const sheetId = 1 + Math.floor(Math.random() * 2_000_000_000);
  const cuando = new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago', hour12: false });
  const nota = `Copiado de «Bono» del respaldo el ${cuando} por ${quien}: ${vista.mes}, del ${vista.desde} al ${vista.hasta}.`;
  await sheets.spreadsheets.batchUpdate({ spreadsheetId: HISTORICOS_ID, requestBody: { requests: [
    { addSheet: { properties: { sheetId, title: vista.pestana, gridProperties: { frozenRowCount: PRIMERA_FILA_BONO - 1, columnCount: 22 } } } },
    { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, rows: aCeldas(valores), fields: 'userEnteredValue' } },
    { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 20 }, rows: aCeldas([[nota]]), fields: 'userEnteredValue' } },
    { repeatCell: {
      range: { sheetId, startRowIndex: PRIMERA_FILA_BONO - 2, endRowIndex: PRIMERA_FILA_BONO - 1 },
      cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold',
    } },
  ] } });

  // 3. Leerla de vuelta: sin la copia completa no se toca la P.
  const vuelta = await sheets.spreadsheets.values.get({ spreadsheetId: HISTORICOS_ID, range: rango(vista.pestana, `A${PRIMERA_FILA_BONO}:A${ULTIMA_FILA_BONO}`) });
  const copiadas = (vuelta.data.values ?? []).filter(f => String(f[0] ?? '').trim() !== '').length;
  if (copiadas !== personas) throw new Error(`La copia quedó con ${copiadas} personas de ${personas}: no se sacó a nadie de la P.`);

  // 4. Sacar de la P a los «No», juntando las que quedan arriba.
  const ps = await sheets.spreadsheets.values.get({ spreadsheetId: RESPALDO_ID, range: rango('Bono', `P${PRIMERA_FILA_BONO}:T${ULTIMA_FILA_BONO}`) });
  const { quedan, sacar } = filasDeLaP(ps.data.values ?? []);
  if (sacar.length > 0) {
    const vacias = Array.from({ length: FILAS_DE_PERSONAS - quedan.length }, () => ['', '', '', '', '']);
    await sheets.spreadsheets.values.update({
      spreadsheetId: RESPALDO_ID, range: rango('Bono', `P${PRIMERA_FILA_BONO}:T${ULTIMA_FILA_BONO}`),
      valueInputOption: 'RAW', requestBody: { values: [...quedan, ...vacias] },
    });
  }
  return { pestana: vista.pestana, filas: copiadas, sacados: sacar, url: URL_HISTORICOS };
}

