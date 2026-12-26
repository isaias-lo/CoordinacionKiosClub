// Filas de la base (snake_case) → las formas de la app (camelCase), para las rutas de la Fase 2.
// Módulo puro: la API trae las filas y esto las arma. Ver sql/2026-12-11_mantencion_fase2.sql.

import type { MaterialMant, ParadaMant, RutaMant, TrabajoMant } from '../tipos';
import { ESTADOS_MATERIAL, MOTIVOS_NO_SE_PUDO, type EstadoMaterial, type MotivoNoSePudo } from './rutas';

export interface FilaRuta {
  id: string;
  fecha: string;
  tecnico_ids: string[];
  tecnico_nombres: string[];
  creada_por_nombre: string | null;
  created_at: string;
}
export const COLUMNAS_RUTA = 'id, fecha, tecnico_ids, tecnico_nombres, creada_por_nombre, created_at';

export interface FilaParada {
  id: number;
  ruta_id: string;
  orden: number;
  codigo_tienda: string;
  llegada_en: string | null;
}
export const COLUMNAS_PARADA = 'id, ruta_id, orden, codigo_tienda, llegada_en';

export interface FilaTrabajo {
  id: number;
  parada_id: number;
  solicitud_id: string;
  resultado: string | null;
  motivo: string | null;
  texto: string | null;
  resultado_en: string | null;
  resultado_por_nombre: string | null;
  cierre: string | null;
  cierre_nota: string | null;
  cierre_en: string | null;
}
export const COLUMNAS_TRABAJO =
  'id, parada_id, solicitud_id, resultado, motivo, texto, resultado_en, resultado_por_nombre, cierre, cierre_nota, cierre_en';

export interface FilaMaterial {
  id: number;
  solicitud_id: string;
  trabajo_id: number | null;
  tipo: string;
  material: string;
  cantidad: number;
  estado: string | null;
  reportado_por_nombre: string | null;
  created_at: string;
  /** Cuándo pasó a «Pedido» y a «Llegó» (sql/2026-12-11_mantencion_materiales_fechas.sql). */
  pedido_en?: string | null;
  llego_en?: string | null;
}
export const COLUMNAS_MATERIAL =
  'id, solicitud_id, trabajo_id, tipo, material, cantidad, estado, reportado_por_nombre, created_at, pedido_en, llego_en';

/** Lo que la ruta necesita de cada tienda: nombre y dónde está. */
export interface LugarRuta { nombre: string; direccion: string | null; lat: number | null; lon: number | null; telefono?: string | null }

const uno = <T extends string>(v: string | null, validos: readonly T[]): T | null =>
  v !== null && (validos as readonly string[]).includes(v) ? (v as T) : null;

export function trabajoDeFila(f: FilaTrabajo): TrabajoMant {
  return {
    id: f.id,
    solicitudId: f.solicitud_id,
    resultado: uno(f.resultado, ['listo', 'no_se_pudo'] as const),
    motivo: uno<MotivoNoSePudo>(f.motivo, MOTIVOS_NO_SE_PUDO),
    texto: f.texto,
    resultadoEn: f.resultado_en,
    resultadoPorNombre: f.resultado_por_nombre,
    cierre: uno(f.cierre, ['cerrada', 'devuelta'] as const),
    cierreNota: f.cierre_nota,
    cierreEn: f.cierre_en,
  };
}

export function materialDeFila(f: FilaMaterial): MaterialMant {
  return {
    id: f.id,
    solicitudId: f.solicitud_id,
    trabajoId: f.trabajo_id,
    tipo: f.tipo === 'usado' ? 'usado' : 'falta',
    material: f.material,
    cantidad: f.cantidad,
    estado: uno<EstadoMaterial>(f.estado, ESTADOS_MATERIAL),
    reportadoPorNombre: f.reportado_por_nombre,
    createdAt: f.created_at,
  };
}

/**
 * Arma las rutas con sus paradas (en orden) y los trabajos de cada parada. Una parada o un trabajo
 * de otra ruta se ignora; una tienda que no está en `lugares` queda con su código como nombre y
 * sin coordenadas (en el mapa no se dibuja, pero en la lista sí aparece: no se esconde trabajo).
 */
export function rutasDeFilas(
  rutas: readonly FilaRuta[],
  paradas: readonly FilaParada[],
  trabajos: readonly FilaTrabajo[],
  lugares: ReadonlyMap<string, LugarRuta>,
): RutaMant[] {
  const trabajosPorParada = new Map<number, TrabajoMant[]>();
  for (const t of trabajos) {
    const l = trabajosPorParada.get(t.parada_id) ?? [];
    l.push(trabajoDeFila(t));
    trabajosPorParada.set(t.parada_id, l);
  }
  const paradasPorRuta = new Map<string, ParadaMant[]>();
  for (const p of paradas) {
    const lugar = lugares.get(p.codigo_tienda.toUpperCase());
    const l = paradasPorRuta.get(p.ruta_id) ?? [];
    l.push({
      id: p.id, orden: p.orden, codigoTienda: p.codigo_tienda,
      nombreTienda: lugar?.nombre ?? p.codigo_tienda, direccion: lugar?.direccion ?? null,
      lat: lugar?.lat ?? null, lon: lugar?.lon ?? null, telefono: lugar?.telefono ?? null, llegadaEn: p.llegada_en,
      trabajos: (trabajosPorParada.get(p.id) ?? []).sort((a, b) => a.id - b.id),
    });
    paradasPorRuta.set(p.ruta_id, l);
  }
  return rutas.map(r => ({
    id: r.id,
    fecha: r.fecha,
    tecnicos: r.tecnico_ids.map((id, i) => ({ id, nombre: r.tecnico_nombres[i] ?? 'Técnico' })),
    creadaPorNombre: r.creada_por_nombre,
    createdAt: r.created_at,
    paradas: (paradasPorRuta.get(r.id) ?? []).sort((a, b) => a.orden - b.orden),
  })).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.createdAt.localeCompare(b.createdAt));
}

/** Días hacia atrás y hacia adelante que trae «Rutas» si no se pide otra cosa. */
export const DIAS_ATRAS = 7;
export const DIAS_ADELANTE = 30;
/** El rango más largo que se acepta: toda consulta lleva tope (CLAUDE.md, regla 2). */
export const MAX_DIAS_RANGO = 92;

const sumarDias = (iso: string, dias: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
const esFecha = (v: string | null | undefined): v is string =>
  !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));

/**
 * El rango de fechas de rutas a traer. Sin parámetros: de `hoy - 7` a `hoy + 30`. Un `desde` o
 * `hasta` que no es fecha se ignora; uno al revés se da vuelta; uno demasiado largo se corta a
 * `MAX_DIAS_RANGO` contando desde `desde`. `hoy` es la fecha de Chile.
 */
export function rangoDeRutas(
  desde: string | null | undefined,
  hasta: string | null | undefined,
  hoy: string,
): { desde: string; hasta: string } {
  let d = esFecha(desde) ? desde : sumarDias(hoy, -DIAS_ATRAS);
  let h = esFecha(hasta) ? hasta : (esFecha(desde) ? sumarDias(d, DIAS_ATRAS + DIAS_ADELANTE) : sumarDias(hoy, DIAS_ADELANTE));
  if (h < d) [d, h] = [h, d];
  const tope = sumarDias(d, MAX_DIAS_RANGO);
  if (h > tope) h = tope;
  return { desde: d, hasta: h };
}
