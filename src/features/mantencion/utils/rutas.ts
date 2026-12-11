// Las rutas de Mantención (Fase 2): qué se puede programar, el orden de las paradas, el mapa y lo
// que cambia en la solicitud cuando el técnico o Jesús hacen algo. Módulo puro: datos entran, datos
// salen. Mockup aprobado el 11/12/2026 (tableros 10 y 11); tablas en sql/2026-12-11_mantencion_fase2.sql.
//
// ── EL ESTADO DE LA SOLICITUD, PASO A PASO ────────────────────────────────────────────────────
//
//   publicar la ruta          → programada
//   el técnico toca «Llegué»  → en_ejecucion   (solo las de esa parada que estaban programadas)
//   «Listo»                   → por_cerrar     (le llega a Jesús en «Por cerrar»)
//   «No se pudo»              → no_resuelta    (vuelve al Tablero para otra ruta)
//        … por falta de material: además queda En espera · Material hasta que llegue
//   Jesús «Cerrar solicitud»  → cerrada
//   Jesús «Devolver»          → no_resuelta    (con su nota, para la próxima ruta)
//
// `no_resuelta` ya cuenta como «sin programar» en el Tablero (ver `esSinProgramar`): no hace falta
// nada más para que vuelva a aparecer entre lo que hay que programar.
//
// ── QUÉ SE PUEDE PROGRAMAR ────────────────────────────────────────────────────────────────────
//
// Abierta, no unida a otra, ya clasificada (lo sin clasificar está en «Por revisar»), sin espera,
// en `pendiente` o `no_resuelta`, y de una tienda que se visita: Ruta Sur y Ruta Norte no se
// visitan (sus piezas se envían, ver `comoLlega`), y un lugar sin coordenadas no tiene dónde ir
// en el mapa.

import { z } from 'zod';
import type { MotivoEspera, SolicitudMant } from '../tipos';
import { esTrabajoAbierto, estaEnEspera } from './tablero';

// ── Tipos ─────────────────────────────────────────────────────────────────────────────────────

export const MOTIVOS_NO_SE_PUDO = ['material', 'sin_acceso', 'tiempo', 'especialista', 'otro'] as const;
export type MotivoNoSePudo = (typeof MOTIVOS_NO_SE_PUDO)[number];

/** Las mismas palabras de los botones del técnico (tablero 11). */
export const ETIQUETA_NO_SE_PUDO: Record<MotivoNoSePudo, string> = {
  material: 'Falta material',
  sin_acceso: 'Tienda cerrada o sin acceso',
  tiempo: 'No alcanzó el tiempo',
  especialista: 'Necesita otro especialista',
  otro: 'Otro',
};

export const ESTADOS_MATERIAL = ['por_pedir', 'pedido', 'llego'] as const;
export type EstadoMaterial = (typeof ESTADOS_MATERIAL)[number];

export interface Punto { lat: number; lon: number }

/** El CD, de donde salen y adonde vuelven las rutas. El mismo del Enrutador (`CD_INICIAL`). */
export const CD: Punto = { lat: -33.412581, lon: -70.632438 };

// ── Qué se puede programar ────────────────────────────────────────────────────────────────────

/** Zonas que no se visitan: lo de ahí se fabrica y se envía. */
const ZONAS_SIN_VISITA = ['Ruta Sur', 'Ruta Norte'];

/**
 * Por qué esta solicitud no puede ir en una ruta, o `null` si puede. `zona` es la etiqueta de
 * Mantención de su tienda; `tieneUbicacion`, si la tienda tiene coordenadas.
 */
export function motivoParaNoRutear(
  s: SolicitudMant,
  zona: string | null | undefined,
  tieneUbicacion: boolean,
): string | null {
  if (!esTrabajoAbierto(s)) return 'ya no está abierta';
  if (!s.urgencia) return 'falta clasificarla (está en «Por revisar»)';
  if (estaEnEspera(s)) return 'está en espera';
  if (s.estado !== 'pendiente' && s.estado !== 'no_resuelta') return 'ya está en una ruta';
  if (zona && ZONAS_SIN_VISITA.includes(zona)) return `${zona} no se visita: sus piezas se envían`;
  if (!tieneUbicacion) return 'la tienda no tiene ubicación en el mapa';
  return null;
}

// ── Distancias, orden y Google Maps ───────────────────────────────────────────────────────────

/** Kilómetros en línea recta (haversine). Solo para ORDENAR: el manejo real lo calcula Google. */
export function kmEntre(a: Punto, b: Punto): number {
  const R = 6371;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * «Ordenar por cercanía»: desde el origen, siempre a la más cercana que falte (vecino más
 * cercano). No es el óptimo, y no pretende serlo: con 3 a 6 paradas por día da un orden razonable
 * que Jesús corrige con las flechas. Empates: queda primero la que ya iba antes.
 */
export function ordenarPorCercania<T extends Punto>(origen: Punto, paradas: readonly T[]): T[] {
  const quedan = [...paradas];
  const orden: T[] = [];
  let desde = origen;
  while (quedan.length) {
    let mejor = 0;
    for (let i = 1; i < quedan.length; i++) {
      if (kmEntre(desde, quedan[i]) < kmEntre(desde, quedan[mejor])) mejor = i;
    }
    const [p] = quedan.splice(mejor, 1);
    orden.push(p);
    desde = p;
  }
  return orden;
}

const coord = (p: Punto) => `${p.lat},${p.lon}`;

/** Toda la ruta en Google Maps: sale del CD, pasa por las paradas en orden y vuelve al CD. */
export function urlRutaGoogle(paradas: readonly Punto[], origen: Punto = CD): string {
  if (!paradas.length) return `https://www.google.com/maps/search/?api=1&query=${coord(origen)}`;
  const q = new URLSearchParams({
    api: '1', origin: coord(origen), destination: coord(origen),
    waypoints: paradas.map(coord).join('|'), travelmode: 'driving',
  });
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}

/** «Cómo llegar» a una parada, desde donde esté el técnico. */
export function urlComoLlegar(destino: Punto): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${coord(destino)}&travelmode=driving`;
}

// ── Estado de una parada y avance de la ruta ──────────────────────────────────────────────────

export type EstadoParada = 'pendiente' | 'en_tienda' | 'lista' | 'no_se_pudo';

export interface ParadaParaEstado {
  llegadaEn: string | null;
  trabajos: ReadonlyArray<{ resultado: 'listo' | 'no_se_pudo' | null }>;
}

/**
 * Cómo va una parada. Hecha cuando todos sus trabajos tienen resultado; si alguno no se pudo, la
 * parada se pinta «no se pudo» (rojo en el mapa de Jesús), aunque otro haya quedado listo: es lo
 * que hay que mirar.
 */
export function estadoParada(p: ParadaParaEstado): EstadoParada {
  const hechos = p.trabajos.filter(t => t.resultado !== null);
  if (p.trabajos.length > 0 && hechos.length === p.trabajos.length) {
    return hechos.some(t => t.resultado === 'no_se_pudo') ? 'no_se_pudo' : 'lista';
  }
  return p.llegadaEn ? 'en_tienda' : 'pendiente';
}

/** «2 de 4 paradas hechas»: hecha = lista o no se pudo. */
export function avanceRuta(paradas: readonly ParadaParaEstado[]): { hechas: number; total: number } {
  const hechas = paradas.filter(p => {
    const e = estadoParada(p);
    return e === 'lista' || e === 'no_se_pudo';
  }).length;
  return { hechas, total: paradas.length };
}

// ── Lo que manda cada uno ─────────────────────────────────────────────────────────────────────

const fechaISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida');
const material = z.object({
  material: z.string().trim().min(1, 'Falta el material').max(120),
  cantidad: z.number().int().min(1).max(999),
});

/** Jesús publica una ruta. */
export const PublicarRutaSchema = z.object({
  fecha: fechaISO,
  tecnicoIds: z.array(z.string().uuid()).min(1, 'Elige quién va').max(5),
  paradas: z.array(z.object({
    codigoTienda: z.string().trim().min(1).max(20),
    solicitudIds: z.array(z.string().uuid()).min(1, 'Una parada sin trabajos no va'),
  })).min(1, 'La ruta no tiene paradas').max(20),
});
export type PublicarRuta = z.infer<typeof PublicarRutaSchema>;

/** Lo que marca el técnico. `clientOpId`: el mismo envío reintentado sin señal no se anota dos veces. */
export const AccionTecnicoSchema = z.discriminatedUnion('accion', [
  z.object({ accion: z.literal('llegue'), paradaId: z.number().int().positive() }),
  z.object({
    accion: z.literal('listo'), trabajoId: z.number().int().positive(),
    texto: z.string().trim().min(1, 'Cuenta qué hiciste').max(2000),
    fotos: z.array(z.string().min(1)).min(1, 'Falta la foto del después').max(3),
    usados: z.array(material).max(20).default([]),
    clientOpId: z.string().trim().min(1).max(100),
  }),
  z.object({
    accion: z.literal('no_se_pudo'), trabajoId: z.number().int().positive(),
    motivo: z.enum(MOTIVOS_NO_SE_PUDO),
    texto: z.string().trim().min(1, 'Cuéntale a Jesús qué pasó').max(2000),
    faltan: z.array(material).max(20).default([]),
    clientOpId: z.string().trim().min(1).max(100),
  }).refine(a => a.motivo !== 'material' || a.faltan.length > 0, {
    message: 'Anota qué material falta', path: ['faltan'],
  }),
]);
export type AccionTecnico = z.infer<typeof AccionTecnicoSchema>;

/** Lo que decide Jesús sobre un trabajo listo. */
export const CierreSchema = z.discriminatedUnion('accion', [
  z.object({ accion: z.literal('cerrar'), trabajoId: z.number().int().positive() }),
  z.object({
    accion: z.literal('devolver'), trabajoId: z.number().int().positive(),
    nota: z.string().trim().min(1, 'Escribe qué falta').max(1000),
  }),
]);
export type Cierre = z.infer<typeof CierreSchema>;

// ── Reglas para publicar ──────────────────────────────────────────────────────────────────────

export interface TiendaParaRuta { codigo: string; zona: string; lat: number | null; lon: number | null }

/**
 * Por qué no se puede publicar esta ruta, o `null` si se puede. `hoy` es la fecha de Chile
 * (`fechaChile()`), nunca `todayISO()`: esa rueda a UTC cerca de las 20:00.
 */
export function motivoParaNoPublicar(
  ruta: PublicarRuta,
  solicitudes: ReadonlyMap<string, SolicitudMant>,
  tiendas: ReadonlyMap<string, TiendaParaRuta>,
  hoy: string,
): string | null {
  if (ruta.fecha < hoy) return 'La fecha ya pasó';
  if (new Set(ruta.tecnicoIds).size !== ruta.tecnicoIds.length) return 'Un técnico está repetido';
  const codigos = ruta.paradas.map(p => p.codigoTienda.toUpperCase());
  if (new Set(codigos).size !== codigos.length) return 'Una tienda está dos veces en la ruta';
  const vistas = new Set<string>();
  for (const p of ruta.paradas) {
    const t = tiendas.get(p.codigoTienda.toUpperCase());
    if (!t) return `La tienda ${p.codigoTienda} no existe`;
    for (const id of p.solicitudIds) {
      if (vistas.has(id)) return 'Un trabajo está dos veces en la ruta';
      vistas.add(id);
      const s = solicitudes.get(id);
      if (!s) return 'Uno de los trabajos ya no existe';
      if (s.codigoTienda.toUpperCase() !== t.codigo.toUpperCase()) {
        return `«${s.descripcion.slice(0, 40)}» no es de ${t.codigo}`;
      }
      const no = motivoParaNoRutear(s, t.zona, t.lat != null && t.lon != null);
      if (no) return `«${s.descripcion.slice(0, 40)}»: ${no}`;
    }
  }
  return null;
}

// ── Lo que cambia en la solicitud ─────────────────────────────────────────────────────────────

export interface Efecto {
  cambios: Record<string, unknown>;
  eventos: Array<{ campo: string; anterior: string | null; nuevo: string | null }>;
}

const cambioDeEstado = (s: SolicitudMant, nuevo: string): Efecto => ({
  cambios: { estado: nuevo },
  eventos: [{ campo: 'estado', anterior: s.estado, nuevo }],
});

/** Publicar: queda programada. */
export function efectoDePublicar(s: SolicitudMant): Efecto {
  return cambioDeEstado(s, 'programada');
}

/** «Llegué»: lo que estaba programado pasa a en ejecución; lo demás no se toca. */
export function efectoDeLlegada(s: SolicitudMant): Efecto | null {
  return s.estado === 'programada' ? cambioDeEstado(s, 'en_ejecucion') : null;
}

/** Texto de la espera por material: «Falta: foco LED 50 W ×1, tarugos ×4». */
export function notaDeFaltantes(faltan: ReadonlyArray<{ material: string; cantidad: number }>): string {
  return `Falta: ${faltan.map(f => `${f.material.trim()} ×${f.cantidad}`).join(', ')}`.slice(0, 300);
}

/** El resultado del técnico sobre la solicitud. */
export function efectoDeResultado(
  a: Extract<AccionTecnico, { accion: 'listo' | 'no_se_pudo' }>,
  s: SolicitudMant,
  ahora: Date = new Date(),
): Efecto {
  if (a.accion === 'listo') return cambioDeEstado(s, 'por_cerrar');
  const e = cambioDeEstado(s, 'no_resuelta');
  if (a.motivo === 'material') {
    const motivo: MotivoEspera = 'material';
    e.cambios.espera_motivo = motivo;
    e.cambios.espera_desde = s.esperaDesde ?? ahora.toISOString();
    e.cambios.espera_nota = notaDeFaltantes(a.faltan);
    e.eventos.push({ campo: 'espera', anterior: s.esperaMotivo, nuevo: motivo });
  }
  return e;
}

/** El cierre de Jesús: cerrada, o de vuelta a programar. */
export function efectoDeCierre(c: Cierre, s: SolicitudMant): Efecto {
  return cambioDeEstado(s, c.accion === 'cerrar' ? 'cerrada' : 'no_resuelta');
}

/**
 * Al marcar «Llegó» un material: si ya llegó TODO lo que faltaba para esa solicitud y sigue en
 * espera por material, sale de la espera y vuelve al Tablero. Si falta otra cosa, sigue esperando.
 */
export function efectoDeMaterialQueLlego(
  s: SolicitudMant,
  faltantes: ReadonlyArray<{ id: number; estado: EstadoMaterial }>,
  idQueLlego: number,
): Efecto | null {
  if (s.esperaMotivo !== 'material') return null;
  const todoLlego = faltantes.every(m => m.id === idQueLlego || m.estado === 'llego');
  if (!todoLlego) return null;
  return {
    cambios: { espera_motivo: null, espera_desde: null, espera_nota: null },
    eventos: [{ campo: 'espera', anterior: 'material', nuevo: null }],
  };
}

/** Una ruta se puede borrar mientras el técnico no haya empezado: nadie llegó ni marcó nada. */
export function sePuedeBorrarRuta(paradas: readonly ParadaParaEstado[]): boolean {
  return paradas.every(p => !p.llegadaEn && p.trabajos.every(t => t.resultado === null));
}

/**
 * Al borrar una ruta, lo que quedó programado vuelve a `pendiente`, y con eso al Tablero. (Si venía
 * de `no_resuelta`, la bitácora guarda esa historia; para el Tablero las dos son «sin programar».)
 */
export function efectoDeQuitarDeRuta(s: SolicitudMant): Efecto | null {
  return s.estado === 'programada' ? cambioDeEstado(s, 'pendiente') : null;
}
