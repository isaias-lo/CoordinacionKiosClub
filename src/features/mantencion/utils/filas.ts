// De la fila de la base (snake_case) a lo que viaja a la pantalla (camelCase). Módulo puro.
//
// Los valores que la base restringe con `check` igual se revisan acá: si mañana alguien agrega un
// estado en SQL y no en `tipos.ts`, la pantalla recibe `pendiente` en vez de un texto que no sabe
// pintar, y el desajuste queda a la vista en un test en vez de en un celular.

import {
  ESTADOS_SOLICITUD, URGENCIAS, TIPOS_COMENTARIO, ORIGENES, MOTIVOS_ESPERA,
  type ComentarioMant, type EstadoSolicitud, type FotoMant, type SolicitudMant, type Urgencia,
  type TipoComentario, type Origen, type MotivoEspera, type PiezaMant,
} from '../tipos';
import type { VisitaMant } from './visitaTienda';

export interface FilaSolicitud {
  id: string;
  codigo_tienda: string;
  categoria: string | null;
  descripcion: string;
  urgencia: string | null;
  estado: string;
  origen: string;
  duplicada_de: string | null;
  espera_motivo: string | null;
  espera_desde: string | null;
  espera_nota: string | null;
  creada_por_nombre: string | null;
  created_at: string;
  /** sql/2026-12-27_mantencion_tienda_retira.sql */
  retirada_en: string | null;
}

/** Las columnas de `FilaSolicitud`, para el `select` de las rutas. Una sola lista: ver el test. */
export const COLUMNAS_SOLICITUD = 'id, codigo_tienda, categoria, descripcion, urgencia, estado, origen, '
  + 'duplicada_de, espera_motivo, espera_desde, espera_nota, creada_por_nombre, created_at, retirada_en';

export interface FilaPieza {
  id: number;
  solicitud_id: string;
  alto_cm: number | null;
  ancho_cm: number | null;
  cantidad: number;
  ganchos: number;
  sin_medida: boolean;
  fabricada_en: string | null;
}

export const COLUMNAS_PIEZA = 'id, solicitud_id, alto_cm, ancho_cm, cantidad, ganchos, sin_medida, fabricada_en';

export interface FilaComentario {
  id: number;
  solicitud_id: string;
  tipo: string;
  texto: string;
  autor_nombre: string | null;
  created_at: string;
}

const de = <T extends string>(lista: readonly T[], v: unknown): T | null =>
  (lista as readonly string[]).includes(v as string) ? (v as T) : null;

export function comentarioDeFila(f: FilaComentario): ComentarioMant | null {
  const tipo = de<TipoComentario>(TIPOS_COMENTARIO, f.tipo);
  if (!tipo) return null;
  return {
    id: f.id, solicitudId: f.solicitud_id, tipo, texto: f.texto,
    autorNombre: f.autor_nombre ?? null, creadoEn: f.created_at,
  };
}

export function piezaDeFila(f: FilaPieza): PiezaMant {
  const entero = (v: unknown, min: number): number | null => {
    const n = Number(v);
    return v != null && Number.isInteger(n) && n >= min ? n : null;
  };
  return {
    id: f.id,
    altoCm: entero(f.alto_cm, 1),
    anchoCm: entero(f.ancho_cm, 1),
    cantidad: entero(f.cantidad, 1) ?? 1,
    ganchos: entero(f.ganchos, 0) ?? 0,
    sinMedida: !!f.sin_medida,
    fabricadaEn: f.fabricada_en ?? null,
  };
}

export function solicitudDeFila(
  f: FilaSolicitud,
  extra: {
    nombreTienda?: string; fotos?: FotoMant[]; comentarios?: ComentarioMant[]; piezas?: PiezaMant[];
    /** Sale de la bitácora, no de la fila: ver `editadasDe` en lib/mantencionCarga.ts. */
    editadaEn?: string | null;
    /** Sale de las rutas: ver `visitasDe` en lib/mantencionCarga.ts. */
    visita?: VisitaMant | null;
  } = {},
): SolicitudMant {
  const motivo = de<MotivoEspera>(MOTIVOS_ESPERA, f.espera_motivo);
  return {
    id: f.id,
    codigoTienda: f.codigo_tienda,
    nombreTienda: extra.nombreTienda || f.codigo_tienda,
    categoria: f.categoria?.trim() ? f.categoria.trim() : null,
    descripcion: f.descripcion,
    urgencia: de<Urgencia>(URGENCIAS, f.urgencia),
    estado: de<EstadoSolicitud>(ESTADOS_SOLICITUD, f.estado) ?? 'pendiente',
    origen: de<Origen>(ORIGENES, f.origen) ?? 'app',
    duplicadaDe: f.duplicada_de ?? null,
    // Un motivo que la pantalla no conoce no deja la solicitud «en espera» a medias: sin motivo,
    // tampoco hay fecha ni nota.
    esperaMotivo: motivo,
    esperaDesde: motivo ? f.espera_desde ?? null : null,
    esperaNota: motivo && f.espera_nota?.trim() ? f.espera_nota.trim() : null,
    creadaPorNombre: f.creada_por_nombre ?? null,
    creadaEn: f.created_at,
    editadaEn: extra.editadaEn ?? null,
    visita: extra.visita ?? null,
    retiradaEn: f.retirada_en ?? null,
    fotos: extra.fotos ?? [],
    comentarios: extra.comentarios ?? [],
    piezas: extra.piezas ?? [],
  };
}
