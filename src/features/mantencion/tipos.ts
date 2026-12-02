// Las formas que viajan entre la API de Mantención y las pantallas. Las columnas de la base están
// en sql/2026-11-19_mantencion_fase1.sql; acá van en camelCase, como el resto de la app.

export const ESTADOS_SOLICITUD = [
  'pendiente', 'programada', 'en_ejecucion', 'por_cerrar', 'cerrada', 'no_resuelta', 'descartada',
] as const;
export type EstadoSolicitud = (typeof ESTADOS_SOLICITUD)[number];

export const URGENCIAS = ['leve', 'media', 'urgente'] as const;
export type Urgencia = (typeof URGENCIAS)[number];

/**
 * De dónde vino la solicitud. `visita`: Jesús la anotó recorriendo la tienda, varias de una vez.
 * `planilla`: traída de la planilla «PENDIENTES MANTENCIÓN» que usaba antes de la app.
 */
export const ORIGENES = ['app', 'whatsapp', 'visita', 'planilla'] as const;
export type Origen = (typeof ORIGENES)[number];

/**
 * Por qué una solicitud está en espera: lo que hoy no depende de Mantención. Salen de las notas de
 * la planilla de Jesús («compra Adquisiciones», «después de tener patente definitiva»…).
 */
export const MOTIVOS_ESPERA = ['material', 'compra', 'aprobacion', 'proveedor', 'permiso'] as const;
export type MotivoEspera = (typeof MOTIVOS_ESPERA)[number];

export const ETIQUETA_MOTIVO: Record<MotivoEspera, { texto: string; ejemplo: string }> = {
  material:   { texto: 'Material',                ejemplo: 'falta una pieza o insumo' },
  compra:     { texto: 'Compra de Adquisiciones', ejemplo: 'la compra la hace otra área' },
  aprobacion: { texto: 'Aprobación',              ejemplo: 'alguien tiene que autorizarlo' },
  proveedor:  { texto: 'Proveedor externo',       ejemplo: 'lo hace un tercero' },
  permiso:    { texto: 'Permiso o patente',       ejemplo: 'depende de un trámite' },
};

/** La categoría cuyas solicitudes son piezas que fabrica el taller (ranurados, pallets). */
export const CATEGORIA_TALLER = 'Ranurados y pallets';

/** Una pieza que fabrica el taller. Sin medida = la tienda no la tenía y hay que preguntarla. */
export interface PiezaMant {
  id: number;
  altoCm: number | null;
  anchoCm: number | null;
  cantidad: number;
  ganchos: number;
  sinMedida: boolean;
  fabricadaEn: string | null;
}

export const TIPOS_COMENTARIO = ['pregunta', 'respuesta', 'nota_mantencion'] as const;
export type TipoComentario = (typeof TIPOS_COMENTARIO)[number];

export interface ComentarioMant {
  id: number;
  solicitudId: string;
  tipo: TipoComentario;
  texto: string;
  autorNombre: string | null;
  creadoEn: string;
}

export interface FotoMant {
  id: number;
  tipo: 'antes' | 'despues';
  /** URL firmada, vence en una hora. `null` si no se pudo firmar. */
  url: string | null;
}

export interface SolicitudMant {
  id: string;
  codigoTienda: string;
  nombreTienda: string;
  categoria: string | null;
  descripcion: string;
  /** `null` = sin clasificar: solo Mantención la clasifica. */
  urgencia: Urgencia | null;
  estado: EstadoSolicitud;
  origen: Origen;
  duplicadaDe: string | null;
  /** `null` = no está en espera. */
  esperaMotivo: MotivoEspera | null;
  esperaDesde: string | null;
  esperaNota: string | null;
  creadaPorNombre: string | null;
  creadaEn: string;
  fotos: FotoMant[];
  comentarios: ComentarioMant[];
  piezas: PiezaMant[];
}

export interface TiendaMant {
  codigo: string;
  nombre: string;
  /** Etiqueta de Mantención: RM, Costa, Ruta Sur, Ruta Norte o «Sin zona». */
  zona: string;
}

/** Lo que cada pantalla necesita saber de quién la abre. */
export interface ContextoMant {
  tiendas: TiendaMant[];
  categorias: string[];
  veTodo: boolean;
}
