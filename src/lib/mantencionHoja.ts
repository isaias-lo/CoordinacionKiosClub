// Copia de Mantención a la planilla «Mantención KiosClub — Registro». Solo servidor.
//
// Qué va en cada columna y qué celdas cambiar lo decide `features/mantencion/utils/hojaRegistro.ts`
// (puro, con tests); acá solo se lee la base y la hoja, y se escribe.
//
// ── CUÁNDO SE COPIA ───────────────────────────────────────────────────────────────────────────
//
// Después de cada cambio que la hoja muestra (crear, clasificar, espera, descartar, unir, una pieza
// medida o fabricada; y desde la Fase 2, publicar o borrar una ruta, lo que marca el técnico, el
// cierre y los materiales), con `after()`: la respuesta al celular no espera a Google. Y a pedido, con
// «Reescribir la hoja» en Ajustes, que además sirve de carga inicial.
//
// Cada vez se sincroniza TODO, no solo la solicitud que cambió: la base manda, y lo que no llegó
// la vez anterior (Google caído, sin permiso) se pone al día en la siguiente. Una falla nunca
// tumba la solicitud: ya está guardada en la base antes de llegar acá.
//
// ── PERMISO ───────────────────────────────────────────────────────────────────────────────────
//
// La cuenta de servicio es `fileOrganizer` de la planilla (unidad compartida), medido el 09/12/2026
// con la API de Drive: puede escribir y crear pestañas («Taller»; desde el 11/12, «Rutas» y «Materiales»).

import { after } from 'next/server';
import { google, type sheets_v4 } from 'googleapis';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseServer } from '@/lib/supabaseServer';
import { fmtFechaHoraChile } from '@/lib/fechaChile';
import type { ZonaRuteo } from '@/lib/sectores';
import { etiquetaZona, etiquetaZonaDeTienda } from '@/features/mantencion/utils/zonaTienda';
import { COLUMNAS_PIEZA, COLUMNAS_SOLICITUD, type FilaPieza, type FilaSolicitud } from '@/features/mantencion/utils/filas';
import {
  COLUMNAS_MATERIAL, COLUMNAS_PARADA, COLUMNAS_RUTA, COLUMNAS_TRABAJO,
  type FilaMaterial, type FilaParada, type FilaRuta, type FilaTrabajo,
} from '@/features/mantencion/utils/filasRuta';
import { urlRutaGoogle } from '@/features/mantencion/utils/rutas';
import {
  COLUMNAS_MATERIALES, COLUMNAS_RUTAS, COLUMNAS_SOLICITUDES, COLUMNAS_TALLER, COLUMNAS_VISITAS, HOJA_MATERIALES, HOJA_RUTAS,
  HOJA_SOLICITUDES, HOJA_TALLER, HOJA_VISITAS, ID_HOJA_MANTENCION, estadoRutaHoja, faltaEnGrilla, letraColumna, planHoja,
  rangosDeEscrituras, registroMaterial, registroParada, registroPieza, registroSolicitud, registroVisita, titulosQueFaltan,
  type Grilla, type Registro, type ResultadoHoja, type ResultadoPestana, type Tienda,
} from '@/features/mantencion/utils/hojaRegistro';

/** Un documento fijo, como la planilla de auditoría; la variable permite apuntar a una copia. */
const HOJA_ID = process.env.GOOGLE_MANTENCION_SPREADSHEET_ID ?? ID_HOJA_MANTENCION;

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

async function todas<T>(
  pedir: (desde: number, hasta: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
  nombre: string,
): Promise<T[]> {
  const out: T[] = [];
  for (let desde = 0; ; desde += TRAMO) {
    const { data, error } = await pedir(desde, desde + TRAMO - 1);
    if (error) throw new Error(`${nombre}: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < TRAMO) return out;
  }
}

/**
 * Todas las tiendas y lugares, activos o no: una solicitud de una tienda que cerró igual tiene que
 * mostrar su nombre. Mismas etiquetas de zona que `tiendasDe` en `mantencionServer.ts`.
 */
async function catalogo(sb: SupabaseClient): Promise<Map<string, Tienda>> {
  const [tiendas, lugares] = await Promise.all([
    sb.from('tiendas').select('codigo, nombre, sector_comuna, lat, lon'),
    sb.from('mant_lugares').select('codigo, nombre, zona'),
  ]);
  if (tiendas.error) throw new Error(`tiendas: ${tiendas.error.message}`);
  if (lugares.error) throw new Error(`mant_lugares: ${lugares.error.message}`);
  const m = new Map<string, Tienda>();
  for (const t of tiendas.data ?? []) {
    m.set(t.codigo as string, {
      nombre: (t.nombre as string | null)?.trim() || (t.codigo as string),
      zona: etiquetaZonaDeTienda(t.sector_comuna as string | null, t.lat as number | null),
      lat: (t.lat as number | null) ?? null,
      lon: (t.lon as number | null) ?? null,
    });
  }
  for (const l of lugares.data ?? []) {
    m.set(l.codigo as string, {
      nombre: (l.nombre as string | null)?.trim() || (l.codigo as string),
      zona: etiquetaZona((l.zona as ZonaRuteo | null) ?? 'santiago') || 'Sin zona',
    });
  }
  return m;
}

interface Pestana { sheetId: number; grilla: Grilla }

async function leerPestanas(gs: sheets_v4.Sheets): Promise<Map<string, Pestana>> {
  const meta = await gs.spreadsheets.get({
    spreadsheetId: HOJA_ID, fields: 'sheets.properties(title,sheetId,gridProperties(rowCount,columnCount))',
  });
  return new Map((meta.data.sheets ?? []).map(s => [s.properties?.title ?? '', {
    sheetId: s.properties?.sheetId ?? 0,
    grilla: { filas: s.properties?.gridProperties?.rowCount ?? 0, columnas: s.properties?.gridProperties?.columnCount ?? 0 },
  }]));
}

/** Las pestañas existen; si no, se crean (la de «Taller» es nueva). */
async function asegurarPestanas(gs: sheets_v4.Sheets, nombres: readonly string[]): Promise<Map<string, Pestana>> {
  const hay = await leerPestanas(gs);
  const faltan = nombres.filter(n => !hay.has(n));
  if (!faltan.length) return hay;
  await gs.spreadsheets.batchUpdate({
    spreadsheetId: HOJA_ID,
    requestBody: { requests: faltan.map(title => ({ addSheet: { properties: { title } } })) },
  });
  return leerPestanas(gs);
}

/**
 * Una pestaña nace con una grilla fija (la de Solicitudes, 18 columnas y 1000 filas) y Google
 * rechaza escribir fuera de ella: los títulos nuevos (S a V) fallaban así en la prueba del 09/12.
 */
async function ampliarGrilla(gs: sheets_v4.Sheets, p: Pestana, necesita: Grilla): Promise<void> {
  const falta = faltaEnGrilla(p.grilla, necesita);
  const requests: sheets_v4.Schema$Request[] = [];
  if (falta.columnas) requests.push({ appendDimension: { sheetId: p.sheetId, dimension: 'COLUMNS', length: falta.columnas } });
  if (falta.filas) requests.push({ appendDimension: { sheetId: p.sheetId, dimension: 'ROWS', length: falta.filas } });
  if (!requests.length) return;
  await gs.spreadsheets.batchUpdate({ spreadsheetId: HOJA_ID, requestBody: { requests } });
}

/** Lee una pestaña, agrega los títulos que falten al final y escribe solo las celdas distintas. */
async function sincronizarPestana(
  gs: sheets_v4.Sheets, hoja: string, pestana: Pestana, canonicas: readonly string[], clave: string,
  registros: Registro[], ahora: string,
): Promise<ResultadoPestana> {
  const r = await gs.spreadsheets.values.get({
    spreadsheetId: HOJA_ID, range: `'${hoja}'`, valueRenderOption: 'FORMATTED_VALUE',
  });
  const valores = (r.data.values ?? []) as unknown[][];
  const encabezados = (valores[0] ?? []).map(v => String(v ?? ''));
  const filas = valores.slice(1);

  // Primero se calcula todo, después se amplía la grilla si hace falta, y recién ahí se escribe.
  const titulosNuevos = titulosQueFaltan(encabezados, canonicas);
  // Después del último título escrito: si Jesús agregó columnas suyas al final, no se pisan.
  let ultimo = encabezados.length - 1;
  while (ultimo >= 0 && !encabezados[ultimo].trim()) ultimo--;
  const desde = ultimo + 1;
  if (titulosNuevos.length) {
    encabezados.length = desde;
    encabezados.push(...titulosNuevos);
  }
  const plan = planHoja({ encabezados, filas, canonicas, clave, registros, ahora });

  await ampliarGrilla(gs, pestana, {
    columnas: Math.max(encabezados.length, ...plan.escrituras.map(e => e.columna + 1)),
    filas: Math.max(1, ...plan.escrituras.map(e => e.fila)),
  });

  if (titulosNuevos.length) {
    await gs.spreadsheets.values.update({
      spreadsheetId: HOJA_ID,
      range: `'${hoja}'!${letraColumna(desde)}1:${letraColumna(desde + titulosNuevos.length - 1)}1`,
      valueInputOption: 'RAW',
      requestBody: { values: [titulosNuevos] },
    });
  }
  if (plan.escrituras.length) {
    await gs.spreadsheets.values.batchUpdate({
      spreadsheetId: HOJA_ID,
      // RAW: una descripción que empieza con «=» o «-» no se vuelve fórmula, y una fecha queda
      // escrita tal cual se compara la próxima vez.
      requestBody: { valueInputOption: 'RAW', data: rangosDeEscrituras(hoja, plan.escrituras) },
    });
  }
  return { agregadas: plan.agregadas, actualizadas: plan.actualizadas, titulosNuevos };
}

/** Deja «Solicitudes», «Taller», «Rutas», «Visitas» y «Materiales» iguales a la base. «Lista de compra» se calcula sola. */
export async function sincronizarHojaMantencion(sb: SupabaseClient = supabaseServer()): Promise<ResultadoHoja> {
  const [solicitudes, piezas, tiendas] = await Promise.all([
    todas<FilaSolicitud>((d, h) => sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD)
      .order('created_at', { ascending: true }).order('id', { ascending: true }).range(d, h), 'mant_solicitudes'),
    todas<FilaPieza>((d, h) => sb.from('mant_piezas').select(COLUMNAS_PIEZA)
      .order('id', { ascending: true }).range(d, h), 'mant_piezas'),
    catalogo(sb),
  ]);
  // Fase 2. Sin rango de fechas a propósito: la hoja es el REGISTRO completo, como «Solicitudes».
  const [rutas, paradas, trabajos, materiales] = await Promise.all([
    todas<FilaRuta>((d, h) => sb.from('mant_rutas').select(COLUMNAS_RUTA).order('fecha').order('id').range(d, h), 'mant_rutas'),
    todas<FilaParada>((d, h) => sb.from('mant_paradas').select(COLUMNAS_PARADA).order('id').range(d, h), 'mant_paradas'),
    todas<FilaTrabajo>((d, h) => sb.from('mant_trabajos').select(COLUMNAS_TRABAJO).order('id').range(d, h), 'mant_trabajos'),
    todas<FilaMaterial>((d, h) => sb.from('mant_materiales').select(COLUMNAS_MATERIAL).order('id').range(d, h), 'mant_materiales'),
  ]);

  const piezasDe = new Map<string, FilaPieza[]>();
  for (const p of piezas) piezasDe.set(p.solicitud_id, [...(piezasDe.get(p.solicitud_id) ?? []), p]);
  const solicitudDe = new Map(solicitudes.map(s => [s.id, s]));

  const gs = cliente();
  const pestanas = await asegurarPestanas(gs, [HOJA_SOLICITUDES, HOJA_TALLER, HOJA_RUTAS, HOJA_VISITAS, HOJA_MATERIALES]);
  const ahora = fmtFechaHoraChile(new Date());

  const regSolicitudes = solicitudes.map(s => registroSolicitud(s, piezasDe.get(s.id) ?? [], tiendas.get(s.codigo_tienda)));
  const regPiezas = piezas.map(p => {
    const s = solicitudDe.get(p.solicitud_id);
    return registroPieza(p, s, s ? tiendas.get(s.codigo_tienda) : undefined);
  });

  const rutaDe = new Map(rutas.map(r => [r.id, r]));
  const tiendaDe = (s: FilaSolicitud | undefined) => (s ? tiendas.get(s.codigo_tienda) : undefined);
  const trabajosDe = new Map<number, FilaTrabajo[]>();
  for (const t of trabajos) trabajosDe.set(t.parada_id, [...(trabajosDe.get(t.parada_id) ?? []), t]);
  const paradasDe = new Map<string, FilaParada[]>();
  for (const p of paradas) paradasDe.set(p.ruta_id, [...(paradasDe.get(p.ruta_id) ?? []), p]);
  const usadosDe = new Map<number, Array<{ material: string; cantidad: number }>>();
  for (const m of materiales) {
    if (m.tipo === 'usado' && m.trabajo_id != null) usadosDe.set(m.trabajo_id, [...(usadosDe.get(m.trabajo_id) ?? []), m]);
  }
  const paraEstado = (p: FilaParada) => ({ llegadaEn: p.llegada_en, trabajos: (trabajosDe.get(p.id) ?? []).map(t => ({ resultado: t.resultado as 'listo' | 'no_se_pudo' | null })) });

  // «Rutas»: una fila por parada, por fecha de ruta y orden de parada (se lee como un diario).
  const regParadas = [...paradas]
    .sort((a, b) => (rutaDe.get(a.ruta_id)?.fecha ?? '').localeCompare(rutaDe.get(b.ruta_id)?.fecha ?? '')
      || a.ruta_id.localeCompare(b.ruta_id) || a.orden - b.orden)
    .map(p => {
      const deLaRuta = (paradasDe.get(p.ruta_id) ?? []).sort((a, b) => a.orden - b.orden);
      const ubicadas = deLaRuta.map(x => tiendas.get(x.codigo_tienda)).filter((t): t is Tienda & { lat: number; lon: number } => t?.lat != null && t?.lon != null);
      const titulos = (trabajosDe.get(p.id) ?? []).map(t => solicitudDe.get(t.solicitud_id)?.descripcion ?? t.solicitud_id);
      return registroParada(p, rutaDe.get(p.ruta_id), estadoRutaHoja(deLaRuta.map(paraEstado)), urlRutaGoogle(ubicadas), titulos, tiendas.get(p.codigo_tienda));
    });
  // «Visitas»: solo las ya marcadas por el técnico.
  const paradaDe = new Map(paradas.map(p => [p.id, p]));
  const regVisitas = trabajos
    .map(t => {
      const s = solicitudDe.get(t.solicitud_id);
      return registroVisita(t, rutaDe.get(paradaDe.get(t.parada_id)?.ruta_id ?? ''), s, usadosDe.get(t.id) ?? [], tiendaDe(s));
    })
    .filter((r): r is Registro => r !== null);
  // «Materiales»: lo que faltó.
  const regMateriales = materiales
    .map(m => { const s = solicitudDe.get(m.solicitud_id); return registroMaterial(m, s, tiendaDe(s)); })
    .filter((r): r is Registro => r !== null);

  // Una después de la otra: si la primera falla, la segunda no corre con una hoja a medias.
  const resSolicitudes = await sincronizarPestana(
    gs, HOJA_SOLICITUDES, pestanas.get(HOJA_SOLICITUDES)!, COLUMNAS_SOLICITUDES, 'ID solicitud', regSolicitudes, ahora);
  const resTaller = await sincronizarPestana(
    gs, HOJA_TALLER, pestanas.get(HOJA_TALLER)!, COLUMNAS_TALLER, 'ID pieza', regPiezas, ahora);
  const resRutas = await sincronizarPestana(
    gs, HOJA_RUTAS, pestanas.get(HOJA_RUTAS)!, COLUMNAS_RUTAS, 'ID parada', regParadas, ahora);
  const resVisitas = await sincronizarPestana(
    gs, HOJA_VISITAS, pestanas.get(HOJA_VISITAS)!, COLUMNAS_VISITAS, 'ID visita', regVisitas, ahora);
  const resMateriales = await sincronizarPestana(
    gs, HOJA_MATERIALES, pestanas.get(HOJA_MATERIALES)!, COLUMNAS_MATERIALES, 'ID material', regMateriales, ahora);
  return { solicitudes: resSolicitudes, taller: resTaller, rutas: resRutas, visitas: resVisitas, materiales: resMateriales };
}

/**
 * Programa la copia para después de responder. Una falla queda en el log y nada más: la solicitud
 * ya está en la base, y la próxima copia —o «Reescribir la hoja»— la pone al día.
 */
export function copiarAHojaDespues(origen: string): void {
  try {
    after(async () => {
      try { await sincronizarHojaMantencion(); }
      catch (e) { console.error(`[mantencion hoja] tras ${origen}:`, e); }
    });
  } catch (e) {
    // Fuera de una petición (tests, scripts) `after` lanza: no hay nada que programar.
    console.error(`[mantencion hoja] no se pudo programar tras ${origen}:`, e);
  }
}
