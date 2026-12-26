// «Armar ruta» (Fase 2, tablero 10): qué tiendas se ofrecen, con qué trabajos, qué días, y el
// cuerpo que se manda al publicar. Módulo puro: la pantalla junta estado y llama a esto.

import type { SolicitudMant, TiendaMant } from '../tipos';
import type { FichaTienda } from './tablero';
import { textoPieza } from './piezas';
import { motivoParaNoRutear, type Punto, type PublicarRuta } from './rutas';

const PESO_URGENCIA: Record<string, number> = { urgente: 0, media: 1, leve: 2 };

/** Una tienda que se puede sumar a la ruta, con los trabajos que se pueden programar. */
export interface Candidata {
  codigo: string;
  nombre: string;
  zona: string;
  lat: number;
  lon: number;
  /** Urgentes primero; dentro de cada urgencia, las más antiguas primero. */
  trabajos: SolicitudMant[];
  urgentes: number;
  diasMasAntigua: number;
  /** Lo ya fabricado en Taller que hay que llevar, o null. */
  lleva: string | null;
}

/** Las piezas del taller ya fabricadas de una solicitud, para llevarlas: «2 piezas de 120 × 90 cm». */
export function llevaDeSolicitud(s: SolicitudMant): string | null {
  const hechas = s.piezas.filter(p => p.fabricadaEn);
  return hechas.length ? hechas.map(textoPieza).join(' y ') : null;
}

/**
 * Las tiendas que se pueden sumar, en el MISMO orden del Tablero (`fichas` ya viene ordenado por
 * prioridad), con solo los trabajos que se pueden programar (ver `motivoParaNoRutear`). Una tienda
 * sin ningún trabajo programable no aparece.
 */
export function candidatasParaRuta(
  fichas: readonly FichaTienda[],
  solicitudes: readonly SolicitudMant[],
  tiendas: readonly TiendaMant[],
): Candidata[] {
  const porCodigo = new Map(tiendas.map(t => [t.codigo.toUpperCase(), t]));
  const porTienda = new Map<string, SolicitudMant[]>();
  for (const s of solicitudes) {
    const t = porCodigo.get(s.codigoTienda.toUpperCase());
    const ubicada = t?.lat != null && t?.lon != null;
    if (motivoParaNoRutear(s, t?.zona, ubicada)) continue;
    const k = s.codigoTienda.toUpperCase();
    porTienda.set(k, [...(porTienda.get(k) ?? []), s]);
  }
  const out: Candidata[] = [];
  for (const f of fichas) {
    const k = f.codigoTienda.toUpperCase();
    const trabajos = porTienda.get(k);
    const t = porCodigo.get(k);
    if (!trabajos?.length || t?.lat == null || t?.lon == null) continue;
    trabajos.sort((a, b) => (PESO_URGENCIA[a.urgencia ?? 'leve'] - PESO_URGENCIA[b.urgencia ?? 'leve'])
      || a.creadaEn.localeCompare(b.creadaEn));
    const llevas = trabajos.map(llevaDeSolicitud).filter((x): x is string => !!x);
    out.push({
      codigo: t.codigo, nombre: t.nombre, zona: t.zona, lat: t.lat, lon: t.lon, trabajos,
      urgentes: trabajos.filter(s => s.urgencia === 'urgente').length,
      diasMasAntigua: f.diasMasAntigua,
      lleva: llevas.length ? llevas.join(' y ') : null,
    });
  }
  return out;
}

/** «2 trabajos · 1 urgente · la más antigua: 9 días». */
export function resumenCandidata(c: Pick<Candidata, 'trabajos' | 'urgentes' | 'diasMasAntigua'>): string {
  const partes = [`${c.trabajos.length} ${c.trabajos.length === 1 ? 'trabajo' : 'trabajos'}`];
  if (c.urgentes) partes.push(`${c.urgentes} ${c.urgentes === 1 ? 'urgente' : 'urgentes'}`);
  partes.push(`la más antigua: ${c.diasMasAntigua} ${c.diasMasAntigua === 1 ? 'día' : 'días'}`);
  return partes.join(' · ');
}

/**
 * Por qué hay trabajo que NO aparece para rutear, para decirlo debajo de la lista en vez de que
 * Jesús lo busque: lo que está en espera, lo de Ruta Sur / Ruta Norte (se envía) y lo que todavía
 * está en «Por revisar».
 */
export function fueraDeLaLista(solicitudes: readonly SolicitudMant[], tiendas: readonly TiendaMant[]) {
  const porCodigo = new Map(tiendas.map(t => [t.codigo.toUpperCase(), t]));
  const cuenta = { enEspera: 0, seEnvia: 0, porRevisar: 0, sinUbicacion: 0 };
  for (const s of solicitudes) {
    const t = porCodigo.get(s.codigoTienda.toUpperCase());
    const m = motivoParaNoRutear(s, t?.zona, t?.lat != null && t?.lon != null);
    if (!m) continue;
    if (m.includes('espera')) cuenta.enEspera++;
    else if (m.includes('no se visita')) cuenta.seEnvia++;
    else if (m.includes('clasificar')) cuenta.porRevisar++;
    else if (m.includes('ubicación')) cuenta.sinUbicacion++;
  }
  return cuenta;
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const sumar = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const diaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/**
 * «Hoy, dom 20», «Mañana, lun 21» o «Mié 23», contado desde `hoy`. Sirve también para un domingo:
 * `opcionesDeDia` los salta, pero «Rutas de hoy» tiene que poder decir «Hoy» igual.
 */
export function etiquetaDeDia(fecha: string, hoy: string): string {
  const dia = `${DIAS[diaSemana(fecha)]} ${Number(fecha.slice(8, 10))}`;
  if (fecha === hoy) return `Hoy, ${dia}`;
  if (fecha === sumar(hoy, 1)) return `Mañana, ${dia}`;
  return dia.charAt(0).toUpperCase() + dia.slice(1);
}

/**
 * Los días que se ofrecen: hoy, mañana y los siguientes hasta completar `cuantos`, sin domingos.
 * `hoy` es la fecha de Chile (`fechaChile()`), nunca `todayISO()`.
 */
export function opcionesDeDia(hoy: string, cuantos = 6): Array<{ fecha: string; texto: string }> {
  const out: Array<{ fecha: string; texto: string }> = [];
  for (let i = 0; out.length < cuantos && i < cuantos + 3; i++) {
    const f = sumar(hoy, i);
    if (diaSemana(f) === 0) continue;
    out.push({ fecha: f, texto: etiquetaDeDia(f, hoy) });
  }
  return out;
}

/** El estado de la pantalla → lo que se publica. Una parada sin trabajos marcados no va. */
export function cuerpoDePublicacion(
  fecha: string,
  tecnicoIds: readonly string[],
  paradas: ReadonlyArray<{ codigo: string; trabajos: readonly string[] }>,
  fuera: ReadonlySet<string>,
): PublicarRuta {
  return {
    fecha,
    tecnicoIds: [...tecnicoIds],
    paradas: paradas
      .map(p => ({ codigoTienda: p.codigo, solicitudIds: p.trabajos.filter(id => !fuera.has(id)) }))
      .filter(p => p.solicitudIds.length > 0),
  };
}

/**
 * Proyecta lat/lon a porcentajes de un cuadrado, con margen, sin deformar: la longitud se corrige
 * por el coseno de la latitud y el eje más corto se agranda hasta igualar al otro.
 */
export function proyeccion(puntos: readonly Punto[]): (p: Punto) => { x: number; y: number } {
  const lats = puntos.map(p => p.lat);
  const lons = puntos.map(p => p.lon);
  const latC = (Math.max(...lats) + Math.min(...lats)) / 2;
  const lonC = (Math.max(...lons) + Math.min(...lons)) / 2;
  const k = Math.cos((latC * Math.PI) / 180);
  const alto = Math.max(...lats) - Math.min(...lats);
  const ancho = (Math.max(...lons) - Math.min(...lons)) * k;
  const lado = Math.max(alto, ancho, 0.02) * 1.25;
  return p => ({ x: 50 + (((p.lon - lonC) * k) / lado) * 100, y: 50 - ((p.lat - latC) / lado) * 100 });
}

/** Km y minutos de manejo de una ruta completa, según Google. */
export interface Manejo { km: number; minutos: number }

/**
 * Suma los tramos que devuelve Directions (metros y segundos) a km con un decimal y minutos
 * enteros. Un tramo sin dato cuenta cero: mejor un total un poco corto que ninguno.
 */
export function manejoDeTramos(tramos: ReadonlyArray<{ distance?: { value?: number }; duration?: { value?: number } }>): Manejo {
  const metros = tramos.reduce((s, t) => s + (t.distance?.value ?? 0), 0);
  const segundos = tramos.reduce((s, t) => s + (t.duration?.value ?? 0), 0);
  return { km: Math.round(metros / 100) / 10, minutos: Math.round(segundos / 60) };
}

/** «18,4 km · 42 min de manejo» / «31 km · 1 h 12 min de manejo». */
export function textoManejo(m: Manejo): string {
  const km = Number.isInteger(m.km) ? String(m.km) : m.km.toFixed(1).replace('.', ',');
  const h = Math.floor(m.minutos / 60);
  const min = m.minutos % 60;
  const tiempo = h ? `${h} h${min ? ` ${min} min` : ''}` : `${min} min`;
  return `${km} km · ${tiempo} de manejo`;
}
