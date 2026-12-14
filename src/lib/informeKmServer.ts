// Informe de KM de los camiones propios, del lado del servidor: lee CONTROL DESPACHO, el GPS de las
// tiendas y el transportista, y arma los viajes con `features/despacho/registros/utils/informeKm.ts`
// (puro, con tests). Acá no se decide nada: solo se lee.
//
// También mira la planilla del informe («Informe KM Camiones RGZJ70, RWVD46», de despachocd) para
// dos cosas: los parámetros editables de RESUMEN (factor vial y tarifa, que la planilla dice que se
// pueden cambiar) y hasta qué fecha llegan sus pestañas DETALLE. Si la cuenta de servicio no tiene
// acceso a esa planilla, el informe igual sale con los parámetros por defecto y lo dice.

import { google, type sheets_v4 } from 'googleapis';
import { supabaseServer } from '@/lib/supabaseServer';
import {
  estadoDePestana, HOJA_POR_DIA, HOJA_RESUMEN, hojaDetalle, planEscrituraInformeKm, type EstadoPestana,
} from '@/features/despacho/registros/utils/escrituraInformeKm';
import {
  armarViajes, fechaDeCelda, ID_HOJA_INFORME_KM, leerFilasControl, normPatente, PARAMETROS_KM,
  PATENTES_INFORME_KM, type ParametrosKm, type TiendaGps, type Viaje,
} from '@/features/despacho/registros/utils/informeKm';

const ID_BASE = process.env.GOOGLE_SPREADSHEET_ID || '16UHW1UoeX1egZ5WK2CzbaVYy6_INyIqTY3cxdkySuHU';
const ID_INFORME = process.env.GOOGLE_INFORME_KM_SPREADSHEET_ID || ID_HOJA_INFORME_KM;

/** PostgREST corta en ~1000 filas: se pide de a tramos. */
const TRAMO = 1000;

function cliente(): sheets_v4.Sheets {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no configurado');
  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(raw) as { client_email: string; private_key: string },
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return google.sheets({ version: 'v4', auth });
}

async function catalogoTiendas(): Promise<Map<string, TiendaGps>> {
  const { data, error } = await supabaseServer().from('tiendas').select('codigo, nombre, lat, lon');
  if (error) throw new Error(`tiendas: ${error.message}`);
  const m = new Map<string, TiendaGps>();
  for (const t of data ?? []) {
    m.set(String(t.codigo).trim().toUpperCase(), {
      nombre: (t.nombre as string | null)?.trim() || String(t.codigo),
      lat: (t.lat as number | null) ?? null,
      lon: (t.lon as number | null) ?? null,
    });
  }
  return m;
}

/**
 * `${fecha ISO}|${patente}` → transporte, desde despacho_rm y despacho_regiones (un viaje a Talca
 * queda en la segunda). `fecha` en esas tablas es TEXTO dd/mm/aaaa, así que no se puede acotar por
 * rango en la consulta: se acota por patente, que son pocas, y el rango lo pone `armarViajes`.
 */
async function transportePorViaje(patentes: readonly string[]): Promise<Map<string, string>> {
  const sb = supabaseServer();
  const variantes = [...new Set(patentes.flatMap(p => [p, p.toLowerCase()]))];
  const m = new Map<string, string>();
  for (const tabla of ['despacho_rm', 'despacho_regiones'] as const) {
    for (let desde = 0; ; desde += TRAMO) {
      const { data, error } = await sb.from(tabla).select('fecha, patente, transporte')
        .in('patente', variantes).order('id').range(desde, desde + TRAMO - 1);
      if (error) throw new Error(`${tabla}: ${error.message}`);
      for (const r of data ?? []) {
        const t = String(r.transporte ?? '').trim();
        const k = `${fechaDeCelda(r.fecha)}|${normPatente(r.patente)}`;
        if (t && !m.has(k)) m.set(k, t);
      }
      if (!data || data.length < TRAMO) break;
    }
  }
  return m;
}

export interface EstadoHojaInforme {
  acceso: boolean;
  /** Última fecha con fila en cada pestaña DETALLE <patente>, YYYY-MM-DD. */
  ultimaFecha: Record<string, string | null>;
  error?: string;
}

async function leerHojaInforme(gs: sheets_v4.Sheets): Promise<{ parametros: ParametrosKm; estado: EstadoHojaInforme }> {
  try {
    const res = await gs.spreadsheets.values.batchGet({
      spreadsheetId: ID_INFORME,
      ranges: ['RESUMEN!B11:B14', ...PATENTES_INFORME_KM.map(p => `'DETALLE ${p}'!A3:A`)],
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    });
    const [resumen, ...detalles] = res.data.valueRanges ?? [];
    const v = (resumen?.values ?? []).map(r => Number(r?.[0]));
    const ok = (n: number | undefined) => typeof n === 'number' && Number.isFinite(n) && n !== 0;
    const parametros: ParametrosKm = {
      cd: { lat: ok(v[0]) ? v[0] : PARAMETROS_KM.cd.lat, lon: ok(v[1]) ? v[1] : PARAMETROS_KM.cd.lon },
      factor: ok(v[2]) ? v[2] : PARAMETROS_KM.factor,
      tarifa: ok(v[3]) ? v[3] : PARAMETROS_KM.tarifa,
    };
    const ultimaFecha: Record<string, string | null> = {};
    PATENTES_INFORME_KM.forEach((p, i) => {
      const fechas = (detalles[i]?.values ?? []).map(r => fechaDeCelda(r?.[0])).filter(Boolean).sort();
      ultimaFecha[p] = fechas.at(-1) ?? null;
    });
    return { parametros, estado: { acceso: true, ultimaFecha } };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[informe-km] no se pudo leer la planilla del informe', msg);
    return {
      parametros: PARAMETROS_KM,
      estado: { acceso: false, ultimaFecha: Object.fromEntries(PATENTES_INFORME_KM.map(p => [p, null])), error: msg },
    };
  }
}

export interface InformeKm {
  viajes: Viaje[];
  parametros: ParametrosKm;
  hoja: EstadoHojaInforme;
  urlHoja: string;
}

export async function construirInformeKm(desde: string, hasta: string): Promise<InformeKm> {
  const gs = cliente();
  const [control, tiendas, transporte, hoja] = await Promise.all([
    gs.spreadsheets.values.get({
      spreadsheetId: ID_BASE,
      range: 'CONTROL DESPACHO!A:G',
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    }),
    catalogoTiendas(),
    transportePorViaje(PATENTES_INFORME_KM),
    leerHojaInforme(gs),
  ]);
  const filas = leerFilasControl((control.data.values ?? []) as unknown[][]);
  const viajes = armarViajes(filas, {
    patentes: PATENTES_INFORME_KM, desde, hasta, tiendas, transporte, parametros: hoja.parametros,
  });
  return {
    viajes,
    parametros: hoja.parametros,
    hoja: hoja.estado,
    urlHoja: `https://docs.google.com/spreadsheets/d/${ID_INFORME}/edit`,
  };
}

export interface ResultadoEscrituraKm {
  viajesNuevos: number;
  diasNuevos: number;
  hasta: string;
}

/**
 * Pone al día la planilla del informe hasta `hasta` (inclusive). Agrega solo lo posterior a la
 * última fecha de cada pestaña, así que repetirlo no duplica. Reglas en `escrituraInformeKm.ts`.
 */
export async function escribirInformeKm(hasta: string): Promise<ResultadoEscrituraKm> {
  const gs = cliente();
  const pestanas = [...PATENTES_INFORME_KM.map(hojaDetalle), HOJA_POR_DIA];
  const [meta, colA] = await Promise.all([
    gs.spreadsheets.get({ spreadsheetId: ID_INFORME, fields: 'sheets.properties(title,sheetId)' }),
    gs.spreadsheets.values.batchGet({
      spreadsheetId: ID_INFORME,
      ranges: pestanas.map(h => `'${h}'!A:A`),
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    }),
  ]);
  const idDe = new Map((meta.data.sheets ?? []).map(s => [s.properties?.title ?? '', s.properties?.sheetId ?? -1]));
  const estados: Record<string, EstadoPestana> = {};
  pestanas.forEach((h, i) => {
    if (!idDe.has(h)) throw new Error(`La planilla no tiene la pestaña «${h}»`);
    try {
      estados[h] = estadoDePestana((colA.data.valueRanges?.[i]?.values ?? []) as unknown[][], fechaDeCelda);
    } catch (e) {
      throw new Error(`«${h}»: ${e instanceof Error ? e.message : String(e)}`);
    }
  });

  // Desde la fecha más vieja que alguna pestaña todavía no tiene; el plan filtra el resto.
  const ultimas = pestanas.map(h => estados[h].ultimaFecha ?? '2026-01-01').sort();
  const desde = ultimas[0];
  const informe = await construirInformeKm(desde, hasta);
  const plan = planEscrituraInformeKm({
    viajes: informe.viajes,
    patentes: PATENTES_INFORME_KM,
    detalle: Object.fromEntries(PATENTES_INFORME_KM.map(p => [p, estados[hojaDetalle(p)]])),
    porDia: estados[HOJA_POR_DIA],
    factor: informe.parametros.factor,
  });

  if (plan.inserciones.length) {
    await gs.spreadsheets.batchUpdate({
      spreadsheetId: ID_INFORME,
      requestBody: {
        requests: plan.inserciones.map(ins => ({
          insertDimension: {
            range: { sheetId: idDe.get(ins.hoja)!, dimension: 'ROWS', startIndex: ins.desdeFila - 1, endIndex: ins.desdeFila - 1 + ins.filas.length },
            inheritFromBefore: true,
          },
        })),
      },
    });
  }

  const hoy = new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: 'short', year: 'numeric' })
    .replace(/\./g, '').replace(/ /g, '-');
  await gs.spreadsheets.values.batchUpdate({
    spreadsheetId: ID_INFORME,
    requestBody: {
      valueInputOption: 'USER_ENTERED',
      data: [
        ...plan.inserciones.map(ins => ({
          range: `'${ins.hoja}'!A${ins.desdeFila}`,
          values: ins.filas,
        })),
        ...plan.formulas.map(f => ({ range: f.rango, values: [[f.valor]] })),
        // «Actualizado:» es texto («19-oct-2026»): con el apóstrofo Sheets no lo convierte en fecha.
        { range: `${HOJA_RESUMEN}!B8`, values: [[`'${hoy}`]] },
      ],
    },
  });

  const diasNuevos = plan.inserciones.find(i => i.hoja === HOJA_POR_DIA)?.filas.length ?? 0;
  return { viajesNuevos: plan.viajesNuevos, diasNuevos, hasta };
}
