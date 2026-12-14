// Informe de kilometraje de los camiones propios: la parte pura (sin red ni UI).
//
// Lo que hace es lo mismo que hacía a mano la planilla «Informe KM Camiones RGZJ70, RWVD46»
// (despachocd, pestañas DETALLE <patente>): una fila por patente, fecha y vuelta, con las tiendas
// en orden, los pallets y bultos, y los kilómetros estimados. Las reglas se sacaron comparando con
// las 19 filas del 28/09 al 16/10/2026 que ya tenía la planilla, y con ellas salen IGUALES al metro:
//
//   · La fuente es CONTROL DESPACHO, la hoja que el Enrutador escribe al cerrar cada camión
//     (`buildControlRows` en rutas/utils/vueltaRegistro.ts): [fecha, día, cod, pallets, bultos,
//     patente 1ª vuelta, patente 2ª vuelta]. La columna de la patente decide la vuelta.
//   · Las tiendas van en el orden de las filas de la hoja, que es el orden en que el camión las
//     tenía al cerrarse.
//   · «KM línea recta» es el recorrido completo en línea recta: CD → 1ª tienda → … → última → CD,
//     con el GPS de `tiendas`. Ida y vuelta, no solo ida: el viaje a 30PHU sola da 18,256 km, el
//     doble de los 9,128 que hay del CD a la tienda.
//   · «KM estimados» = línea recta × factor vial (1,30), «Costo» = KM estimados × tarifa ($500).
//     Las dos están en RESUMEN!B13 y B14 de la planilla, «editables»; por eso llegan como parámetro.
//   · Bultos ya incluye los chocolates: así los escribe CONTROL DESPACHO.

export const ID_HOJA_INFORME_KM = '1cqJLVF62x_PXXWzm_AgAzIgUUcIOxW6y9HBlNhK-I1U';

/** Las patentes que cubre el informe, como lo pidió quien lo encargó (pestaña RESUMEN, B6). */
export const PATENTES_INFORME_KM = ['RGZJ70', 'RWVD46'] as const;

export interface ParametrosKm {
  /** Juan Elías 1701, Recoleta. RESUMEN!B11:B12. */
  cd: { lat: number; lon: number };
  /** Ruta real / línea recta. RESUMEN!B13. */
  factor: number;
  /** Pesos por km estimado. RESUMEN!B14. */
  tarifa: number;
}

export const PARAMETROS_KM: ParametrosKm = { cd: { lat: -33.405, lon: -70.645 }, factor: 1.3, tarifa: 500 };

/** Una fila de CONTROL DESPACHO ya leída. */
export interface FilaControl {
  fecha: string;   // YYYY-MM-DD
  cod: string;
  pallets: number;
  bultos: number;
  v1: string;      // patente de la 1ª vuelta ('' si no hay)
  v2: string;      // patente de la 2ª vuelta
}

export interface TiendaGps { nombre: string; lat: number | null; lon: number | null }

export interface Viaje {
  fecha: string;            // YYYY-MM-DD
  dia: string;              // Lunes, Martes…
  patente: string;
  vuelta: 1 | 2;
  tiendas: string[];        // códigos, en orden
  detalleTiendas: string;   // «20CTC (Costanera Center), 19SUB (Subcentro)»
  paradas: number;
  pallets: number;
  bultos: number;
  /** null si alguna tienda no tiene GPS: no se inventa una distancia. */
  kmLineaRecta: number | null;
  kmEstimados: number | null;
  costo: number | null;
  /** Tiendas del viaje sin GPS en `tiendas` (por eso el km queda en blanco). */
  sinGps: string[];
  transportista: string;
}

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export function diaSemana(fechaISO: string): string {
  // A mediodía y en UTC: la fecha sola se lee como medianoche UTC y en Chile caería el día anterior.
  return DIAS[new Date(`${fechaISO}T12:00:00Z`).getUTCDay()];
}

/** Distancia en línea recta (haversine, radio 6371 km). */
export function distanciaKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** CD → cada punto en orden → CD. */
export function kmRecorrido(cd: { lat: number; lon: number }, puntos: { lat: number; lon: number }[]): number {
  if (!puntos.length) return 0;
  const ruta = [cd, ...puntos, cd];
  let km = 0;
  for (let i = 0; i < ruta.length - 1; i++) km += distanciaKm(ruta[i], ruta[i + 1]);
  return km;
}

export function normPatente(p: unknown): string {
  return String(p ?? '').trim().toUpperCase().replace(/[\s-]/g, '');
}

/**
 * Código canónico de una tienda. Las filas viejas de CONTROL DESPACHO (jun-jul 2026) traen el
 * código sin número —«SMB» por «34SMB»—; la hoja lo resuelve con su columna «Cód. normalizado».
 * Si el sufijo no identifica una sola tienda, se deja como vino.
 */
export function normalizarCod(cod: string, catalogo: ReadonlyMap<string, TiendaGps>): string {
  const c = cod.trim().toUpperCase();
  if (catalogo.has(c)) return c;
  const candidatos = [...catalogo.keys()].filter(k => k.replace(/^\d+/, '') === c);
  return candidatos.length === 1 ? candidatos[0] : c;
}

/** «14/12/2026», «2026-12-14» o una fecha serial de Sheets → «2026-12-14». '' si no se entiende. */
export function fechaDeCelda(v: unknown): string {
  if (typeof v === 'number' && Number.isFinite(v)) {
    // Serial de Sheets: días desde el 30/12/1899.
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v ?? '').trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return '';
}

function numero(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = Number(String(v ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

/** Filas crudas de CONTROL DESPACHO!A:G (con o sin encabezado) → filas con fecha válida. */
export function leerFilasControl(valores: unknown[][]): FilaControl[] {
  const out: FilaControl[] = [];
  for (const r of valores) {
    const fecha = fechaDeCelda(r[0]);
    const cod = String(r[2] ?? '').trim();
    if (!fecha || !cod) continue; // encabezado o fila vacía
    out.push({ fecha, cod, pallets: numero(r[3]), bultos: numero(r[4]), v1: normPatente(r[5]), v2: normPatente(r[6]) });
  }
  return out;
}

export function textoTransportista(transporte: string | null | undefined): string {
  const t = (transporte ?? '').trim();
  return t ? `Según sistema: ${t}` : 'Sin transportista registrado en el sistema';
}

export interface OpcionesViajes {
  patentes: readonly string[];
  /** Rango INCLUSIVO, YYYY-MM-DD. Los dos topes son obligatorios: hay filas con fechas imposibles. */
  desde: string;
  hasta: string;
  tiendas: ReadonlyMap<string, TiendaGps>;
  /** `${fecha}|${patente}` → transporte según la base. */
  transporte: ReadonlyMap<string, string>;
  parametros?: ParametrosKm;
}

export function armarViajes(filas: readonly FilaControl[], o: OpcionesViajes): Viaje[] {
  const p = o.parametros ?? PARAMETROS_KM;
  const patentes = new Set(o.patentes.map(normPatente));
  const grupos = new Map<string, { fecha: string; patente: string; vuelta: 1 | 2; ts: { cod: string; p: number; b: number }[] }>();

  for (const f of filas) {
    if (f.fecha < o.desde || f.fecha > o.hasta) continue;
    for (const [vuelta, pat] of [[1, f.v1], [2, f.v2]] as const) {
      if (!pat || !patentes.has(pat)) continue;
      const k = `${f.fecha}|${pat}|${vuelta}`;
      const g = grupos.get(k) ?? { fecha: f.fecha, patente: pat, vuelta, ts: [] };
      const cod = normalizarCod(f.cod, o.tiendas);
      // La hoja hace upsert por fecha::cod, pero una fila repetida a mano no debe contar doble.
      if (!g.ts.some(t => t.cod === cod)) g.ts.push({ cod, p: f.pallets, b: f.bultos });
      grupos.set(k, g);
    }
  }

  const viajes: Viaje[] = [];
  for (const g of grupos.values()) {
    const sinGps = g.ts.filter(t => {
      const s = o.tiendas.get(t.cod);
      return !s || s.lat == null || s.lon == null;
    }).map(t => t.cod);
    const km = sinGps.length
      ? null
      : kmRecorrido(p.cd, g.ts.map(t => {
          const s = o.tiendas.get(t.cod)!;
          return { lat: s.lat!, lon: s.lon! };
        }));
    const kmLineaRecta = km == null ? null : Math.round(km * 1000) / 1000;
    const kmEstimados = kmLineaRecta == null ? null : kmLineaRecta * p.factor;
    viajes.push({
      fecha: g.fecha,
      dia: diaSemana(g.fecha),
      patente: g.patente,
      vuelta: g.vuelta,
      tiendas: g.ts.map(t => t.cod),
      detalleTiendas: g.ts.map(t => `${t.cod} (${o.tiendas.get(t.cod)?.nombre ?? t.cod})`).join(', '),
      paradas: g.ts.length,
      pallets: g.ts.reduce((a, t) => a + t.p, 0),
      bultos: g.ts.reduce((a, t) => a + t.b, 0),
      kmLineaRecta,
      kmEstimados,
      costo: kmEstimados == null ? null : kmEstimados * p.tarifa,
      sinGps,
      transportista: textoTransportista(o.transporte.get(`${g.fecha}|${g.patente}`)),
    });
  }

  return viajes.sort((a, b) =>
    a.fecha.localeCompare(b.fecha) || a.patente.localeCompare(b.patente) || a.vuelta - b.vuelta);
}

export interface TotalesKm {
  viajes: number;
  dias: number;
  paradas: number;
  pallets: number;
  bultos: number;
  kmEstimados: number;
  costo: number;
}

export function totalesKm(viajes: readonly Viaje[]): TotalesKm {
  return {
    viajes: viajes.length,
    dias: new Set(viajes.map(v => v.fecha)).size,
    paradas: viajes.reduce((a, v) => a + v.paradas, 0),
    pallets: viajes.reduce((a, v) => a + v.pallets, 0),
    bultos: viajes.reduce((a, v) => a + v.bultos, 0),
    kmEstimados: viajes.reduce((a, v) => a + (v.kmEstimados ?? 0), 0),
    costo: viajes.reduce((a, v) => a + (v.costo ?? 0), 0),
  };
}
