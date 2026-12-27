// Las formas que viajan entre la API de Mantención y las pantallas. Las columnas de la base están
// en sql/2026-11-19_mantencion_fase1.sql; acá van en camelCase, como el resto de la app.

import type { EstadoMaterial, MotivoNoSePudo } from './utils/rutas';
import type { VisitaMant } from './utils/visitaTienda';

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
  /**
   * Cuándo la tienda corrigió el texto por última vez (`null`/ausente = nunca). Sale de la
   * bitácora, donde también queda el texto anterior. Ver `utils/pedidoTienda.ts`.
   */
  editadaEn?: string | null;
  /** Cuándo la tienda la retiró. Va con `estado = 'descartada'`: «Retirado por la tienda». */
  retiradaEn?: string | null;
  /** La última visita de una ruta (día, técnicos, quién lo hizo). Ver `utils/visitaTienda.ts`. */
  visita?: VisitaMant | null;
  fotos: FotoMant[];
  comentarios: ComentarioMant[];
  piezas: PiezaMant[];
}

export interface TiendaMant {
  codigo: string;
  nombre: string;
  /** Etiqueta de Mantención: RM, Costa, Ruta Sur, Ruta Norte o «Sin zona». */
  zona: string;
  /** Dónde está, para el mapa de las rutas. Los lugares de Mantención (el CD) no traen. */
  lat?: number | null;
  lon?: number | null;
}

/** Lo que cada pantalla necesita saber de quién la abre. */
export interface ContextoMant {
  tiendas: TiendaMant[];
  categorias: string[];
  veTodo: boolean;
  /** El nombre de quien mira, para «lo ingresaste tú». */
  nombre?: string;
}

// ── Fase 2: rutas, técnicos y materiales (sql/2026-12-11_mantencion_fase2.sql) ─────────────────

export type ResultadoTrabajo = 'listo' | 'no_se_pudo';

/** Una solicitud en una visita. Una solicitud que vuelve a otra ruta tiene otro trabajo. */
export interface TrabajoMant {
  id: number;
  solicitudId: string;
  resultado: ResultadoTrabajo | null;
  motivo: MotivoNoSePudo | null;
  texto: string | null;
  resultadoEn: string | null;
  resultadoPorNombre: string | null;
  cierre: 'cerrada' | 'devuelta' | null;
  cierreNota: string | null;
  cierreEn: string | null;
}

export interface ParadaMant {
  id: number;
  orden: number;
  codigoTienda: string;
  nombreTienda: string;
  direccion: string | null;
  lat: number | null;
  lon: number | null;
  /** Para «Llamar a la tienda», ya listo para `tel:` (ver `telefono.ts`). Null si no hay uno que sirva. */
  telefono: string | null;
  llegadaEn: string | null;
  trabajos: TrabajoMant[];
}

/** Uno o varios técnicos: si van juntos o separados lo decide Jesús en cada ruta. */
export interface RutaMant {
  id: string;
  fecha: string;
  tecnicos: TecnicoMant[];
  creadaPorNombre: string | null;
  createdAt: string;
  paradas: ParadaMant[];
}

export interface TecnicoMant { id: string; nombre: string }

export interface MaterialMant {
  id: number;
  solicitudId: string;
  trabajoId: number | null;
  tipo: 'falta' | 'usado';
  material: string;
  cantidad: number;
  estado: EstadoMaterial | null;
  reportadoPorNombre: string | null;
  createdAt: string;
}

/** Un trabajo que el técnico dio por listo y espera el cierre de Jesús («Por cerrar»). */
export interface PorCerrar {
  trabajo: TrabajoMant;
  solicitud: SolicitudMant;
  /** Las fotos del después de ESTA visita (no las de una visita anterior que se devolvió). */
  fotosDespues: FotoMant[];
  /** Lo que el técnico dice que usó. */
  usados: Array<{ material: string; cantidad: number }>;
  fecha: string;
  tecnicos: string[];
}
