// Las llamadas del navegador a /api/mantencion. La sesión viaja en la cookie (ver apiAuth).
//
// `no-store` en todo: una lista cacheada se ve idéntica a una al día, y en Mantención eso es una
// pregunta que la tienda no ve o una solicitud que «no llegó» (ver el mismo caso en backlogV2.ts).

import type {
  ComentarioMant, ContextoMant, MaterialMant, PorCerrar, RutaMant, SolicitudMant, TecnicoMant,
} from './tipos';
import type { AccionTecnico, Cierre, EstadoMaterial, PublicarRuta } from './utils/rutas';
import type { CuerpoSolicitud } from './colaMantencion';
import type { ConfigMant, ParDescartado } from './utils/tablero';
import type { AccionSolicitud } from './utils/acciones';
import type { AccionTienda } from './utils/pedidoTienda';
import type { CambioPieza } from './utils/piezas';
import type { ResultadoHoja } from './utils/hojaRegistro';

async function leer<T>(res: Response): Promise<T> {
  let json: unknown = null;
  try { json = await res.json(); } catch { /* sin cuerpo */ }
  if (!res.ok) {
    const msg = (json as { error?: string } | null)?.error ?? `Error ${res.status}`;
    throw new ErrorApi(msg, res.status);
  }
  return json as T;
}

export class ErrorApi extends Error {
  constructor(mensaje: string, readonly status: number) { super(mensaje); }
}

export async function traerContexto(): Promise<ContextoMant> {
  return leer<ContextoMant>(await fetch('/api/mantencion/contexto', { cache: 'no-store' }));
}

export async function traerSolicitudes(tienda?: string): Promise<SolicitudMant[]> {
  const q = tienda ? `?tienda=${encodeURIComponent(tienda)}` : '';
  const r = await leer<{ solicitudes: SolicitudMant[] }>(
    await fetch(`/api/mantencion/solicitudes${q}`, { cache: 'no-store' }));
  return r.solicitudes;
}

/**
 * Crea una solicitud. Distingue las dos fallas porque la pantalla hace cosas distintas con cada una:
 *
 *  · `red`: no llegó (sin señal, servidor caído, sesión vencida). Va a la cola y sale sola.
 *  · `rechazo`: llegó y el servidor dijo que está mal. Encolarla sería reintentar para siempre
 *    algo que nunca va a pasar; hay que mostrar el motivo y que la persona lo corrija.
 */
export async function crearSolicitud(cuerpo: CuerpoSolicitud):
  Promise<{ ok: true; id: string } | { ok: false; red: boolean; error: string }> {
  let res: Response;
  try {
    res = await fetch('/api/mantencion/solicitudes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
    });
  } catch {
    return { ok: false, red: true, error: 'Sin conexión' };
  }
  try {
    const r = await leer<{ id: string }>(res);
    return { ok: true, id: r.id };
  } catch (e) {
    const status = e instanceof ErrorApi ? e.status : 0;
    const definitivo = status >= 400 && status < 500 && ![401, 408, 425, 429].includes(status);
    return { ok: false, red: !definitivo, error: e instanceof Error ? e.message : 'Error' };
  }
}

export async function comentar(
  solicitudId: string, tipo: ComentarioMant['tipo'], texto: string,
): Promise<ComentarioMant> {
  const r = await leer<{ comentario: ComentarioMant }>(await fetch('/api/mantencion/comentarios', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ solicitudId, tipo, texto }),
  }));
  return r.comentario;
}

/** La tienda corrige o retira un pedido suyo, solo mientras está «Recibido» (ver `pedidoTienda.ts`). */
export async function cambiarPedido(
  solicitudId: string, accion: AccionTienda,
): Promise<{ editadaEn: string | null; retiradaEn: string | null }> {
  return leer(await fetch(`/api/mantencion/solicitudes/${encodeURIComponent(solicitudId)}/tienda`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(accion),
  }));
}

/* ── Panel de Mantención ──────────────────────────────────────────────────────────────────── */

export interface DatosPanel { solicitudes: SolicitudMant[]; paresDescartados: ParDescartado[] }

export async function traerPanel(): Promise<DatosPanel> {
  const r = await leer<Partial<DatosPanel>>(await fetch('/api/mantencion/solicitudes', { cache: 'no-store' }));
  return { solicitudes: r.solicitudes ?? [], paresDescartados: r.paresDescartados ?? [] };
}

export async function decidir(solicitudId: string, accion: AccionSolicitud): Promise<void> {
  await leer<{ ok: true }>(await fetch(`/api/mantencion/solicitudes/${encodeURIComponent(solicitudId)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(accion),
  }));
}

/** Marcar una pieza del taller como fabricada, o anotarle la medida que faltaba. */
export async function cambiarPieza(cambio: CambioPieza): Promise<void> {
  await leer<{ ok: true }>(await fetch('/api/mantencion/piezas', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cambio),
  }));
}

export interface CategoriaMant { id: number; nombre: string; activa: boolean; orden: number }
export interface DatosAjustes {
  config: ConfigMant;
  actualizado: { en: string; por: string | null } | null;
  categorias: CategoriaMant[];
}

/** «Reescribir la hoja»: copia todo a la planilla de Mantención y dice qué cambió. */
export async function reescribirHoja(): Promise<ResultadoHoja> {
  return leer<ResultadoHoja>(await fetch('/api/mantencion/hoja', { method: 'POST' }));
}

export async function traerAjustes(): Promise<DatosAjustes> {
  return leer<DatosAjustes>(await fetch('/api/mantencion/ajustes', { cache: 'no-store' }));
}

export async function guardarAjustes(config: ConfigMant): Promise<ConfigMant> {
  const r = await leer<{ config: ConfigMant }>(await fetch('/api/mantencion/ajustes', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config),
  }));
  return r.config;
}

export async function agregarCategoria(nombre: string): Promise<CategoriaMant> {
  const r = await leer<{ categoria: CategoriaMant }>(await fetch('/api/mantencion/categorias', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre }),
  }));
  return r.categoria;
}

export async function cambiarCategoria(id: number, activa: boolean): Promise<void> {
  await leer<{ ok: true }>(await fetch('/api/mantencion/categorias', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, activa }),
  }));
}

// ── Fase 2: rutas, técnicos, cierres y materiales ──────────────────────────────────────────────

const json = (method: string, cuerpo: unknown): RequestInit => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
});

export interface DatosRutas {
  rutas: RutaMant[];
  desde: string;
  hasta: string;
  /** Solo para el técnico: las solicitudes de sus trabajos. */
  solicitudes?: SolicitudMant[];
  /** Solo para Mantención: la descripción de cada trabajo, por id de solicitud. */
  descripciones?: Record<string, string>;
  /** Solo para el técnico: el teléfono de Mantención («☎ Jesús»), o null si no está puesto. */
  telefonoMantencion?: string | null;
}

export async function traerRutas(rango: { desde?: string; hasta?: string } = {}): Promise<DatosRutas> {
  const q = new URLSearchParams();
  if (rango.desde) q.set('desde', rango.desde);
  if (rango.hasta) q.set('hasta', rango.hasta);
  return leer<DatosRutas>(await fetch(`/api/mantencion/rutas?${q.toString()}`, { cache: 'no-store' }));
}

export async function traerTecnicos(): Promise<TecnicoMant[]> {
  return (await leer<{ tecnicos: TecnicoMant[] }>(await fetch('/api/mantencion/tecnicos', { cache: 'no-store' }))).tecnicos;
}

export async function publicarRuta(ruta: PublicarRuta): Promise<{ id: string }> {
  return leer<{ id: string }>(await fetch('/api/mantencion/rutas', json('POST', ruta)));
}

export async function borrarRuta(id: string): Promise<void> {
  await leer<{ ok: true }>(await fetch(`/api/mantencion/rutas/${encodeURIComponent(id)}`, { method: 'DELETE' }));
}

/**
 * Lo que marca el técnico. Igual que `crearSolicitud`, distingue «no llegó» (va a la cola y sale
 * sola al volver la señal) de «llegó y el servidor dijo que no» (hay que mostrar el motivo).
 */
export async function marcarEnRuta(accion: AccionTecnico):
  Promise<{ ok: true } | { ok: false; red: boolean; error: string }> {
  let res: Response;
  try {
    res = await fetch('/api/mantencion/rutas/accion', json('POST', accion));
  } catch {
    return { ok: false, red: true, error: 'Sin conexión' };
  }
  try {
    await leer<{ ok: true }>(res);
    return { ok: true };
  } catch (e) {
    const status = e instanceof ErrorApi ? e.status : 0;
    const definitivo = status >= 400 && status < 500 && ![401, 408, 425, 429].includes(status);
    return { ok: false, red: !definitivo, error: e instanceof Error ? e.message : 'Error' };
  }
}

export async function traerPorCerrar(): Promise<PorCerrar[]> {
  return (await leer<{ porCerrar: PorCerrar[] }>(await fetch('/api/mantencion/cierres', { cache: 'no-store' }))).porCerrar;
}

export async function cerrarTrabajo(cierre: Cierre): Promise<void> {
  await leer<{ ok: true }>(await fetch('/api/mantencion/cierres', json('POST', cierre)));
}

export interface DatosMateriales {
  materiales: MaterialMant[];
  solicitudes: Array<{ id: string; codigoTienda: string; nombreTienda: string; descripcion: string }>;
}

export async function traerMateriales(): Promise<DatosMateriales> {
  return leer<DatosMateriales>(await fetch('/api/mantencion/materiales', { cache: 'no-store' }));
}

export async function cambiarMaterial(id: number, estado: EstadoMaterial): Promise<void> {
  await leer<{ ok: true }>(await fetch('/api/mantencion/materiales', json('PATCH', { id, estado })));
}

// ── Ajustes › Equipo (tablero 16) ──────────────────────────────────────────────────────────────

export interface DatosEquipo {
  supervisores: Array<{ id: string; nombre: string; correo: string | null }>;
  tecnicos: Array<{ id: string; nombre: string; correo: string | null; ultimaRuta: string | null }>;
  asignaciones: Array<{ supervisorId: string; codigoTienda: string }>;
  tiendas: Array<{ codigo: string; nombre: string }>;
  telefonoMantencion: string | null;
}

export async function traerEquipo(): Promise<DatosEquipo> {
  return leer<DatosEquipo>(await fetch('/api/mantencion/equipo', { cache: 'no-store' }));
}

export async function asignarTienda(supervisorId: string, codigoTienda: string): Promise<void> {
  await leer<{ ok: true }>(await fetch('/api/mantencion/equipo', json('POST', { supervisorId, codigoTienda })));
}

export async function quitarTienda(supervisorId: string, codigoTienda: string): Promise<void> {
  await leer<{ ok: true }>(await fetch('/api/mantencion/equipo', json('DELETE', { supervisorId, codigoTienda })));
}

/** Guarda el teléfono que ven los técnicos; vacío lo borra. Devuelve cómo quedó guardado. */
export async function guardarTelefonoMantencion(telefono: string): Promise<string | null> {
  return (await leer<{ telefonoMantencion: string | null }>(await fetch('/api/mantencion/equipo', json('PATCH', { telefono })))).telefonoMantencion;
}
