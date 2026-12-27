// Qué escribe la app en la planilla «Mantención KiosClub — Registro» y en qué celdas. Módulo puro:
// la lectura y la escritura de Google están en `lib/mantencionHoja.ts`. Mockup aprobado
// «8 · Hoja Mantención KiosClub — Registro» (09/12/2026).
//
// ── POR NOMBRE DE COLUMNA ─────────────────────────────────────────────────────────────────────
//
// Como DESPACHO desde el #737: cada valor va a la columna que lleva su título, no a una letra.
// Jesús puede mover columnas, pintarlas o agregar las suyas en medio. Dos títulos cambiaron de
// nombre en la propuesta («Supervisor» → «Ingresada por», «Espera material» → «En espera por») y
// los viejos siguen sirviendo: están en `ALIAS`.
//
// ── SOLO SE ESCRIBE LO QUE CAMBIÓ, Y SOLO EN COLUMNAS DE LA APP ───────────────────────────────
//
// Cada sincronización compara lo que hay en la hoja con lo que dice la base y escribe celda por
// celda lo distinto. Una columna que no es de la app no se toca nunca, ni siquiera con un vacío:
// en Sheets un vacío escrito también borra.
//
// ── LA FASE 2 LLENA LAS PESTAÑAS QUE LA HOJA YA TRAÍA ─────────────────────────────────────────
//
// La planilla nació con «Rutas» (una fila por parada), «Visitas» (una por visita del técnico, con la
// decisión de Jesús), «Materiales» y «Lista de compra» (fórmulas: no se escribe). La app llena
// ESAS columnas con las palabras EXACTAS de sus listas desplegables, que son estrictas: Resultado
// «Precierre» / «No resuelta», Decisión «Cerrada» / «Devuelta», Estado «Por pedir» / «Pedido» /
// «Recibido», Estado de la ruta «Publicada» / «En curso» / «Terminada». Revisado en la hoja el
// 11/12/2026. Lo único que se agrega al final es lo que falta para encontrar cada fila («ID parada»,
// «ID visita») y lo que la hoja no tenía dónde poner («Materiales usados», «Actualizada»).
//
// «Lista de compra» suma con una fórmula las filas de «Materiales» con Estado = «Por pedir», mirando
// las columnas D (Material), E (Cantidad) y F (Estado) por POSICIÓN: esas tres no se mueven.

import { normalizeHeader } from '@/lib/sheetRow';
import { fmtFechaChile, fmtFechaHoraChile } from '@/lib/fechaChile';
import type { FilaPieza, FilaSolicitud } from './filas';
import type { FilaMaterial, FilaParada, FilaRuta, FilaTrabajo } from './filasRuta';
import { ETIQUETA_NO_SE_PUDO, MOTIVOS_NO_SE_PUDO, estadoParada, type MotivoNoSePudo, type ParadaParaEstado } from './rutas';
import { ETIQUETA_MOTIVO, MOTIVOS_ESPERA, type MotivoEspera } from '../tipos';
import { contar } from './plural';

/** La planilla de siempre; el servidor puede apuntar a una copia con GOOGLE_MANTENCION_SPREADSHEET_ID. */
export const ID_HOJA_MANTENCION = '1XW1GyqI5ru_-mSLE9WhF8KK2YFT7s0WAxacJQi2Vze4';
export const URL_HOJA_MANTENCION = `https://docs.google.com/spreadsheets/d/${ID_HOJA_MANTENCION}/edit`;

export const HOJA_SOLICITUDES = 'Solicitudes';
export const HOJA_TALLER = 'Taller';
export const HOJA_RUTAS = 'Rutas';
export const HOJA_VISITAS = 'Visitas';
export const HOJA_MATERIALES = 'Materiales';

export const COLUMNAS_SOLICITUDES = [
  'ID solicitud', 'Fecha de ingreso', 'Código de tienda', 'Tienda', 'Zona', 'Ingresada por',
  'Categoría', 'Descripción', 'Urgencia', 'Estado', 'Origen', 'En espera por', 'En espera desde',
  'Nota de la espera', 'Duplicada de', 'Piezas para el taller', 'Actualizada',
] as const;

export const COLUMNAS_TALLER = [
  'ID pieza', 'ID solicitud', 'Tienda', 'Alto (cm)', 'Ancho (cm)', 'Cantidad', 'Ganchos',
  'Sin medida', 'Fabricada el', 'Estado de la solicitud', 'Actualizada',
] as const;

/** Fase 2 · «Rutas»: una fila por parada. «ID parada» va al final: es la llave de la fila. */
export const COLUMNAS_RUTAS = [
  'ID ruta', 'Fecha', 'Parada N°', 'Código de tienda', 'Tienda', 'Técnicos', 'Solicitudes en la parada',
  'Estado de la ruta', 'Enlace a Google Maps', 'ID parada', 'Actualizada',
] as const;

/**
 * Fase 2 · «Visitas»: una fila por visita YA MARCADA por el técnico (precierre o no resuelta). La
 * que todavía no se hace está en «Rutas». «Fotos en Drive» es de la Fase 3: no es de la app.
 */
export const COLUMNAS_VISITAS = [
  'ID solicitud', 'Tienda', 'Fecha de la visita', 'Técnico', 'Resultado', 'Motivo', 'Descripción del técnico',
  'Decisión de Jesús', 'Fecha de la decisión', 'Comentario de Jesús', 'ID visita', 'Materiales usados', 'Actualizada',
] as const;

/** Fase 2 · «Materiales»: lo que faltó en terreno. «Nota» es de Jesús: no es de la app. */
export const COLUMNAS_MATERIALES = [
  'ID material', 'ID solicitud', 'Tienda', 'Material', 'Cantidad', 'Estado', 'Reportado por',
  'Fecha de reporte', 'Fecha de pedido', 'Fecha de recepción', 'Actualizada',
] as const;

/** Títulos de antes que siguen valiendo para la misma columna. */
export const ALIAS: Record<string, readonly string[]> = {
  'Ingresada por': ['Supervisor'],
  'En espera por': ['Espera material'],
};

/** La columna que dice cuándo la app escribió la fila: cambia solo si cambió otra cosa. */
export const COLUMNA_ACTUALIZADA = 'Actualizada';

export type Valor = string | number;
export type Registro = Record<string, Valor>;

/** `lat`/`lon`: para el enlace de la ruta en «Rutas». Los lugares de Mantención no traen. */
export interface Tienda { nombre: string; zona: string; lat?: number | null; lon?: number | null }

const ESTADO: Record<string, string> = {
  pendiente: 'Pendiente', programada: 'Programada', en_ejecucion: 'En ejecución', por_cerrar: 'Por cerrar',
  cerrada: 'Cerrada', no_resuelta: 'No resuelta', descartada: 'Descartada',
};
const URGENCIA: Record<string, string> = { leve: 'Leve', media: 'Media', urgente: 'Urgente' };
const ORIGEN: Record<string, string> = { app: 'App', whatsapp: 'WhatsApp', visita: 'Visita', planilla: 'Planilla' };

/** Una unida a otra queda `descartada` en la base, pero no es lo mismo (ver `estadoParaTienda`). */
export function textoEstado(s: Pick<FilaSolicitud, 'estado' | 'duplicada_de'> & { retirada_en?: string | null }): string {
  if (s.duplicada_de) return 'Unida a otra';
  if (s.retirada_en) return 'Retirada por la tienda';
  return ESTADO[s.estado] ?? s.estado;
}

const fecha = (v: string | null | undefined) => (v ? fmtFechaChile(v) : '');
const fechaHora = (v: string | null | undefined) => (v ? fmtFechaHoraChile(v) : '');

/** «2 × 128 × 82 cm · fabricada»; varias, separadas por «;». */
export function textoPiezasHoja(piezas: readonly FilaPieza[]): string {
  return [...piezas].sort((a, b) => a.id - b.id).map(p => {
    const medida = p.sin_medida || !p.alto_cm || !p.ancho_cm
      ? `${p.cantidad} × falta la medida`
      : `${p.cantidad} × ${p.alto_cm} × ${p.ancho_cm} cm`;
    const ganchos = p.ganchos > 0 ? `, ${contar(p.ganchos, 'gancho')}` : '';
    const listo = p.fabricada_en ? (p.cantidad === 1 ? 'fabricada' : 'fabricadas') : 'por fabricar';
    return `${medida}${ganchos} · ${listo}`;
  }).join('; ');
}

function motivo(v: string | null): MotivoEspera | null {
  return (MOTIVOS_ESPERA as readonly string[]).includes(v ?? '') ? (v as MotivoEspera) : null;
}

/** La fila de una solicitud, sin «Actualizada» (esa la pone `planHoja` si algo cambió). */
export function registroSolicitud(s: FilaSolicitud, piezas: readonly FilaPieza[], tienda?: Tienda): Registro {
  const m = motivo(s.espera_motivo);
  return {
    'ID solicitud': s.id,
    'Fecha de ingreso': fechaHora(s.created_at),
    'Código de tienda': s.codigo_tienda,
    'Tienda': tienda?.nombre ?? s.codigo_tienda,
    'Zona': tienda?.zona ?? '',
    'Ingresada por': s.creada_por_nombre?.trim() ?? '',
    'Categoría': s.categoria?.trim() ?? '',
    'Descripción': s.descripcion,
    'Urgencia': s.urgencia ? URGENCIA[s.urgencia] ?? s.urgencia : 'Sin clasificar',
    'Estado': textoEstado(s),
    'Origen': ORIGEN[s.origen] ?? s.origen,
    // Sin motivo válido no hay espera, ni fecha ni nota: igual que en la pantalla (`solicitudDeFila`).
    'En espera por': m ? ETIQUETA_MOTIVO[m].texto : '',
    'En espera desde': m ? fecha(s.espera_desde) : '',
    'Nota de la espera': m ? s.espera_nota?.trim() ?? '' : '',
    'Duplicada de': s.duplicada_de ?? '',
    'Piezas para el taller': textoPiezasHoja(piezas),
  };
}

/** La fila de una pieza. El estado de su solicitud, para no contar como pendiente una descartada. */
export function registroPieza(p: FilaPieza, s: FilaSolicitud | undefined, tienda?: Tienda): Registro {
  return {
    'ID pieza': String(p.id),
    'ID solicitud': p.solicitud_id,
    'Tienda': tienda?.nombre ?? s?.codigo_tienda ?? '',
    'Alto (cm)': p.sin_medida || p.alto_cm == null ? '' : p.alto_cm,
    'Ancho (cm)': p.sin_medida || p.ancho_cm == null ? '' : p.ancho_cm,
    'Cantidad': p.cantidad,
    'Ganchos': p.ganchos,
    'Sin medida': p.sin_medida ? 'Sí' : 'No',
    'Fabricada el': fechaHora(p.fabricada_en),
    'Estado de la solicitud': s ? textoEstado(s) : '',
  };
}

// Las palabras de las listas desplegables de la hoja (estrictas). «No alcanzó el tiempo» no está en
// la de Motivo: va como «Otro motivo» y el motivo real, al comienzo de la descripción.
const RESULTADO_HOJA: Record<string, string> = { listo: 'Precierre', no_se_pudo: 'No resuelta' };
const MOTIVO_HOJA: Record<MotivoNoSePudo, string> = {
  material: 'Falta material', sin_acceso: 'Sin acceso al lugar', especialista: 'Requiere especialista',
  tiempo: 'Otro motivo', otro: 'Otro motivo',
};
const DECISION_HOJA: Record<string, string> = { cerrada: 'Cerrada', devuelta: 'Devuelta' };
const ESTADO_MATERIAL_HOJA: Record<string, string> = { por_pedir: 'Por pedir', pedido: 'Pedido', llego: 'Recibido' };

/** Estado de una ruta con las palabras de la hoja: nadie empezó, alguien empezó, todo hecho. */
export function estadoRutaHoja(paradas: ReadonlyArray<ParadaParaEstado>): string {
  const hecha = (p: ParadaParaEstado) => { const e = estadoParada(p); return e === 'lista' || e === 'no_se_pudo'; };
  if (paradas.length && paradas.every(hecha)) return 'Terminada';
  if (paradas.some(p => p.llegadaEn || p.trabajos.some(t => t.resultado))) return 'En curso';
  return 'Publicada';
}

/** Una parada de una ruta. Estado y enlace son de la ruta entera: se repiten en sus paradas. */
export function registroParada(
  p: FilaParada, ruta: FilaRuta | undefined, estadoRuta: string, enlace: string,
  trabajos: ReadonlyArray<string>, tienda?: { nombre: string },
): Registro {
  return {
    'ID ruta': p.ruta_id,
    'Fecha': ruta ? fecha(`${ruta.fecha}T12:00:00Z`) : '',
    'Parada N°': p.orden,
    'Código de tienda': p.codigo_tienda,
    'Tienda': tienda?.nombre ?? p.codigo_tienda,
    'Técnicos': ruta ? ruta.tecnico_nombres.join(', ') : '',
    'Solicitudes en la parada': trabajos.join('; '),
    'Estado de la ruta': estadoRuta,
    'Enlace a Google Maps': enlace,
    'ID parada': String(p.id),
  };
}

/** Una visita ya marcada; null si el técnico todavía no la marca (esa va solo en «Rutas»). */
export function registroVisita(
  t: FilaTrabajo, ruta: FilaRuta | undefined, s: FilaSolicitud | undefined,
  usados: ReadonlyArray<{ material: string; cantidad: number }>, tienda?: { nombre: string },
): Registro | null {
  if (!t.resultado) return null;
  const motivo = t.motivo && (MOTIVOS_NO_SE_PUDO as readonly string[]).includes(t.motivo) ? (t.motivo as MotivoNoSePudo) : null;
  const prefijo = motivo === 'tiempo' ? `${ETIQUETA_NO_SE_PUDO.tiempo}. ` : '';
  return {
    'ID solicitud': t.solicitud_id,
    'Tienda': tienda?.nombre ?? s?.codigo_tienda ?? '',
    'Fecha de la visita': ruta ? fecha(`${ruta.fecha}T12:00:00Z`) : fecha(t.resultado_en),
    'Técnico': t.resultado_por_nombre ?? (ruta ? ruta.tecnico_nombres.join(', ') : ''),
    'Resultado': RESULTADO_HOJA[t.resultado] ?? '',
    'Motivo': motivo ? MOTIVO_HOJA[motivo] : '',
    'Descripción del técnico': `${prefijo}${t.texto ?? ''}`.trim(),
    'Decisión de Jesús': t.cierre ? DECISION_HOJA[t.cierre] ?? '' : '',
    'Fecha de la decisión': fechaHora(t.cierre_en),
    'Comentario de Jesús': t.cierre_nota ?? '',
    'ID visita': String(t.id),
    'Materiales usados': usados.map(m => `${m.material} ×${m.cantidad}`).join(', '),
  };
}

/** Un material que faltó; null si es de los usados («Materiales» es lo que hay que conseguir). */
export function registroMaterial(m: FilaMaterial, s: FilaSolicitud | undefined, tienda?: { nombre: string }): Registro | null {
  if (m.tipo !== 'falta') return null;
  return {
    'ID material': String(m.id),
    'ID solicitud': m.solicitud_id,
    'Tienda': tienda?.nombre ?? s?.codigo_tienda ?? '',
    'Material': m.material,
    'Cantidad': m.cantidad,
    'Estado': m.estado ? ESTADO_MATERIAL_HOJA[m.estado] ?? '' : '',
    'Reportado por': m.reportado_por_nombre ?? '',
    'Fecha de reporte': fechaHora(m.created_at),
    'Fecha de pedido': fechaHora(m.pedido_en),
    'Fecha de recepción': fechaHora(m.llego_en),
  };
}

/**
 * En qué columna está cada título de la app (0 = A), mirando también los nombres viejos.
 * Si un título aparece dos veces, vale el primero.
 */
export function columnasDeLaApp(
  encabezados: readonly string[], canonicas: readonly string[], alias: Record<string, readonly string[]> = ALIAS,
): Map<string, number> {
  const porNombre = new Map<string, number>();
  encabezados.forEach((h, i) => {
    const n = normalizeHeader(h);
    if (n && !porNombre.has(n)) porNombre.set(n, i);
  });
  const out = new Map<string, number>();
  for (const c of canonicas) {
    const nombres = [c, ...(alias[c] ?? [])].map(normalizeHeader);
    const i = nombres.map(n => porNombre.get(n)).find(x => x !== undefined);
    if (i !== undefined) out.set(c, i);
  }
  return out;
}

/** Los títulos de la app que faltan en la hoja; se agregan al final, en este orden. */
export function titulosQueFaltan(
  encabezados: readonly string[], canonicas: readonly string[], alias: Record<string, readonly string[]> = ALIAS,
): string[] {
  const hay = columnasDeLaApp(encabezados, canonicas, alias);
  return canonicas.filter(c => !hay.has(c));
}

/** Una celda que hay que escribir. `fila` como en la hoja (la 1 es la de títulos). */
export interface Escritura { fila: number; columna: number; valor: Valor }

export interface PlanHoja { escrituras: Escritura[]; agregadas: number; actualizadas: number }

const texto = (v: unknown) => (v == null ? '' : String(v)).trim();

/**
 * Qué celdas cambiar para que la hoja diga lo mismo que la base.
 *
 * - `filas`: lo que hay hoy de la fila 2 para abajo, como lo muestra la hoja.
 * - `clave`: la columna que identifica la fila («ID solicitud», «ID pieza»).
 * - `ahora`: lo que va en «Actualizada» de las filas que cambian.
 *
 * Lanza si la hoja no tiene la columna `clave`: sin ella cada sincronización agregaría todo de nuevo.
 */
export function planHoja(
  { encabezados, filas, canonicas, clave, registros, ahora, alias = ALIAS }:
  {
    encabezados: readonly string[]; filas: readonly (readonly unknown[])[]; canonicas: readonly string[];
    clave: string; registros: readonly Registro[]; ahora: string; alias?: Record<string, readonly string[]>;
  },
): PlanHoja {
  const col = columnasDeLaApp(encabezados, canonicas, alias);
  const colClave = col.get(clave);
  if (colClave === undefined) throw new Error(`La hoja no tiene la columna «${clave}»`);
  const colActualizada = col.get(COLUMNA_ACTUALIZADA);

  const filaDe = new Map<string, number>();
  let ultima = 1;
  filas.forEach((r, i) => {
    const fila = i + 2;
    if ((r ?? []).some(c => texto(c) !== '')) ultima = fila;
    const k = texto(r?.[colClave]);
    if (k && !filaDe.has(k)) filaDe.set(k, fila);
  });

  const escrituras: Escritura[] = [];
  let agregadas = 0;
  let actualizadas = 0;
  for (const reg of registros) {
    const k = texto(reg[clave]);
    if (!k) continue;
    const existente = filaDe.get(k);
    const fila = existente ?? ++ultima;
    if (existente === undefined) filaDe.set(k, fila);
    const actual = existente !== undefined ? filas[existente - 2] ?? [] : [];

    const deLaFila: Escritura[] = [];
    for (const [nombre, valor] of Object.entries(reg)) {
      if (nombre === COLUMNA_ACTUALIZADA) continue;
      const c = col.get(nombre);
      if (c === undefined) continue;
      if (texto(actual[c]) !== texto(valor)) deLaFila.push({ fila, columna: c, valor });
    }
    if (deLaFila.length === 0) continue;
    if (colActualizada !== undefined) deLaFila.push({ fila, columna: colActualizada, valor: ahora });
    escrituras.push(...deLaFila);
    if (existente === undefined) agregadas++; else actualizadas++;
  }
  return { escrituras, agregadas, actualizadas };
}

export interface Grilla { filas: number; columnas: number }

/** Cuántas filas y columnas agregar a la grilla para que quepa lo que se va a escribir. */
export function faltaEnGrilla(hay: Grilla, necesita: Grilla): Grilla {
  return { filas: Math.max(0, necesita.filas - hay.filas), columnas: Math.max(0, necesita.columnas - hay.columnas) };
}

/** 0 → A, 25 → Z, 26 → AA. */
export function letraColumna(i: number): string {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * Las escrituras agrupadas en rangos A1: una por tramo de columnas seguidas de una misma fila.
 * Así una columna propia en medio queda fuera del rango y no se pisa.
 */
export function rangosDeEscrituras(hoja: string, escrituras: readonly Escritura[]): { range: string; values: Valor[][] }[] {
  const porFila = new Map<number, Escritura[]>();
  for (const e of escrituras) porFila.set(e.fila, [...(porFila.get(e.fila) ?? []), e]);
  const out: { range: string; values: Valor[][] }[] = [];
  for (const fila of [...porFila.keys()].sort((a, b) => a - b)) {
    const celdas = [...porFila.get(fila)!].sort((a, b) => a.columna - b.columna);
    let tramo: Escritura[] = [];
    const cerrar = () => {
      if (!tramo.length) return;
      const desde = letraColumna(tramo[0].columna);
      const hasta = letraColumna(tramo[tramo.length - 1].columna);
      out.push({ range: `'${hoja}'!${desde}${fila}:${hasta}${fila}`, values: [tramo.map(t => t.valor)] });
      tramo = [];
    };
    for (const c of celdas) {
      if (tramo.length && c.columna !== tramo[tramo.length - 1].columna + 1) cerrar();
      tramo.push(c);
    }
    cerrar();
  }
  return out;
}

export interface ResultadoPestana { agregadas: number; actualizadas: number; titulosNuevos: string[] }
export interface ResultadoHoja {
  solicitudes: ResultadoPestana;
  taller: ResultadoPestana;
  rutas: ResultadoPestana;
  visitas: ResultadoPestana;
  materiales: ResultadoPestana;
}

const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Lo que dice Ajustes después de «Reescribir la hoja». */
export function resumenHoja(r: ResultadoHoja): string {
  const partes: string[] = [];
  const s = r.solicitudes;
  const t = r.taller;
  if (s.agregadas) partes.push(cuenta(s.agregadas, 'solicitud nueva', 'solicitudes nuevas'));
  if (s.actualizadas) partes.push(cuenta(s.actualizadas, 'solicitud al día', 'solicitudes al día'));
  if (t.agregadas) partes.push(cuenta(t.agregadas, 'pieza nueva en Taller', 'piezas nuevas en Taller'));
  if (t.actualizadas) partes.push(cuenta(t.actualizadas, 'pieza al día en Taller', 'piezas al día en Taller'));
  const ru = r.rutas;
  const vi = r.visitas;
  const ma = r.materiales;
  if (ru.agregadas) partes.push(cuenta(ru.agregadas, 'parada nueva en Rutas', 'paradas nuevas en Rutas'));
  if (ru.actualizadas) partes.push(cuenta(ru.actualizadas, 'parada al día en Rutas', 'paradas al día en Rutas'));
  if (vi.agregadas) partes.push(cuenta(vi.agregadas, 'visita nueva', 'visitas nuevas'));
  if (vi.actualizadas) partes.push(cuenta(vi.actualizadas, 'visita al día', 'visitas al día'));
  if (ma.agregadas) partes.push(cuenta(ma.agregadas, 'material nuevo', 'materiales nuevos'));
  if (ma.actualizadas) partes.push(cuenta(ma.actualizadas, 'material al día', 'materiales al día'));
  const titulos = [...s.titulosNuevos, ...t.titulosNuevos, ...ru.titulosNuevos, ...vi.titulosNuevos, ...ma.titulosNuevos];
  if (titulos.length) partes.push(`${cuenta(titulos.length, 'columna agregada', 'columnas agregadas')} al final`);
  return partes.length ? `Listo: ${partes.join(', ')}.` : 'La hoja ya estaba al día: no hubo nada que cambiar.';
}
