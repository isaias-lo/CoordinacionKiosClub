// Las piezas que fabrica el taller: ranurados y pallets, con sus medidas. Módulo puro.
//
// ── POR QUÉ EXISTE ────────────────────────────────────────────────────────────────────────────
//
// En la planilla de Jesús (1.568 tareas, medida el 30/11/2026) casi 1 de cada 4 es una pieza de
// taller, y la medida viaja escrita dentro del texto («RANURADO 2.10 ALTO X 0.16 ANCHO»), en la
// columna de notas, o falta («FALTA MEDIDA»). Su pestaña TALLER la arma con una expresión regular
// sobre ese texto. Acá la medida es un dato: alto, ancho, cantidad y ganchos.
//
// ── CENTÍMETROS ENTEROS ───────────────────────────────────────────────────────────────────────
//
// Un campo con decimales en el celular ya mordió en Bodega: `353,7` se guardó como `3537` (la coma
// se descartó). En centímetros no hace falta decimal, y un texto que no sea un entero se rechaza en
// vez de adivinarse.
//
// ── SIN MEDIDA NO ES UN ERROR ─────────────────────────────────────────────────────────────────
//
// La tienda puede no tenerla. Entonces la pieza queda `sinMedida` y aparece en «Falta medida»: Jesús
// la pregunta y la anota. Una solicitud de la categoría del taller que llega SIN piezas —desde la
// cola offline de una versión vieja, por ejemplo— igual crea una pieza sin medida, para que no
// desaparezca de la lista del taller.

import { z } from 'zod';
import { CATEGORIA_TALLER, type PiezaMant, type SolicitudMant, type TiendaMant } from '../tipos';
import { normalizarCategoria } from './duplicados';
import { esTrabajoAbierto } from './tablero';
import { contar } from './plural';

export const MAX_PIEZAS = 10;
const centimetros = z.number().int().min(1).max(1000);
const cantidad = z.number().int().min(1).max(50);
const ganchos = z.number().int().min(0).max(1000);

export const PiezaEntradaSchema = z.object({
  altoCm: centimetros.nullable().optional(),
  anchoCm: centimetros.nullable().optional(),
  cantidad: cantidad.default(1),
  ganchos: ganchos.default(0),
  sinMedida: z.boolean().default(false),
}).refine(
  p => p.sinMedida || (p.altoCm != null && p.anchoCm != null),
  { message: 'Cada pieza necesita alto y ancho, o marcar que no hay medida' },
);

/** Lo que manda la pantalla (los valores por defecto se pueden omitir). */
export type PiezaEntrada = z.input<typeof PiezaEntradaSchema>;
/** Lo que queda después de validar. */
export type PiezaValida = z.output<typeof PiezaEntradaSchema>;

/** ¿Las solicitudes de esta categoría son piezas del taller? Sin distinguir mayúsculas ni tildes. */
export function esCategoriaTaller(categoria: string | null | undefined): boolean {
  return normalizarCategoria(categoria) === normalizarCategoria(CATEGORIA_TALLER);
}

/**
 * Las piezas que se guardan con una solicitud nueva.
 *
 * Las que mandó la pantalla, limpias (una sin medida no guarda medidas a medias). Si no mandó
 * ninguna y la categoría es la del taller, una sin medida: ver la cabecera.
 */
export function piezasParaGuardar(
  categoria: string | null | undefined,
  piezas: readonly PiezaValida[] = [],
): PiezaValida[] {
  if (piezas.length) {
    return piezas.map(p => (p.sinMedida ? { ...p, altoCm: null, anchoCm: null } : p));
  }
  if (esCategoriaTaller(categoria)) {
    return [{ altoCm: null, anchoCm: null, cantidad: 1, ganchos: 0, sinMedida: true }];
  }
  return [];
}

/** Un entero de centímetros escrito en el celular, o `null` si no lo es. Ver la cabecera. */
export function leerCentimetros(texto: string): number | null {
  const t = String(texto ?? '').trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 1000 ? n : null;
}

type ConMedida = Pick<PiezaMant, 'altoCm' | 'anchoCm' | 'cantidad' | 'ganchos' | 'sinMedida'>;

export function faltaMedida(p: ConMedida): boolean {
  return p.sinMedida || p.altoCm == null || p.anchoCm == null;
}

/** «2 piezas de 128 × 82 cm, con 80 ganchos», o «Falta la medida». */
export function textoPieza(p: ConMedida): string {
  if (faltaMedida(p)) return p.cantidad > 1 ? `${p.cantidad} piezas · falta la medida` : 'Falta la medida';
  const base = `${p.cantidad} ${p.cantidad === 1 ? 'pieza' : 'piezas'} de ${p.altoCm} × ${p.anchoCm} cm`;
  return p.ganchos > 0 ? `${base}, con ${contar(p.ganchos, 'gancho')}` : base;
}

/** Lo de Ruta Sur y Ruta Norte se fabrica y se manda; no se visita (planilla: «DESPACHO R»). */
export function comoLlega(zona: string): string {
  return zona === 'Ruta Sur' || zona === 'Ruta Norte' ? 'Se envía a regiones' : 'En la visita';
}

export interface FilaTaller {
  pieza: PiezaMant;
  solicitud: SolicitudMant;
  zona: string;
}

const ORDEN_ZONA = ['RM', 'Costa', 'Ruta Sur', 'Ruta Norte'];
const ordenZona = (z: string) => { const i = ORDEN_ZONA.indexOf(z); return i < 0 ? ORDEN_ZONA.length : i; };

/**
 * La lista del taller, en tres grupos: por fabricar, falta la medida y ya fabricadas.
 *
 * Solo de solicitudes abiertas: si la solicitud se descartó o se unió a otra, su pieza ya no se
 * fabrica. Ordenadas por zona (como sale la cuadrilla), tienda y antigüedad.
 */
export function piezasDelTaller(
  solicitudes: readonly SolicitudMant[],
  tiendas: readonly TiendaMant[],
): { porFabricar: FilaTaller[]; faltaMedida: FilaTaller[]; fabricadas: FilaTaller[] } {
  const zonaDe = new Map(tiendas.map(t => [t.codigo.toUpperCase(), t.zona]));
  const filas: FilaTaller[] = [];
  for (const s of solicitudes) {
    if (!esTrabajoAbierto(s)) continue;
    for (const pieza of s.piezas ?? []) {
      filas.push({ pieza, solicitud: s, zona: zonaDe.get(s.codigoTienda.toUpperCase()) ?? 'Sin zona' });
    }
  }
  filas.sort((a, b) => ordenZona(a.zona) - ordenZona(b.zona)
    || a.solicitud.nombreTienda.localeCompare(b.solicitud.nombreTienda, 'es')
    || a.solicitud.creadaEn.localeCompare(b.solicitud.creadaEn)
    || a.pieza.id - b.pieza.id);
  return {
    porFabricar: filas.filter(f => !f.pieza.fabricadaEn && !faltaMedida(f.pieza)),
    faltaMedida: filas.filter(f => !f.pieza.fabricadaEn && faltaMedida(f.pieza)),
    fabricadas: filas.filter(f => !!f.pieza.fabricadaEn),
  };
}

/* ── Lo que Mantención cambia de una pieza ────────────────────────────────────────────────────── */

export const CambioPiezaSchema = z.discriminatedUnion('accion', [
  /** El taller la terminó (o se desmarca un error). */
  z.object({ accion: z.literal('fabricada'), id: z.number().int().positive(), fabricada: z.boolean() }),
  /** La medida que faltaba, ya preguntada a la tienda. */
  z.object({
    accion: z.literal('medir'), id: z.number().int().positive(),
    altoCm: centimetros, anchoCm: centimetros, cantidad, ganchos: ganchos.default(0),
  }),
]);
export type CambioPieza = z.infer<typeof CambioPiezaSchema>;

/** Por qué no se puede hacer este cambio, o `null` si se puede. */
export function motivoParaNoPieza(c: CambioPieza, pieza: PiezaMant, solicitud: SolicitudMant): string | null {
  if (!esTrabajoAbierto(solicitud)) return 'La solicitud ya no está abierta';
  if (c.accion === 'fabricada' && c.fabricada && faltaMedida(pieza)) {
    return 'Falta la medida: anótala antes de marcarla fabricada';
  }
  if (c.accion === 'medir' && pieza.fabricadaEn) return 'Esa pieza ya está fabricada';
  return null;
}

/** Lo que cambia en la fila de `mant_piezas` y la línea que queda en la bitácora de la solicitud. */
export function efectoCambioPieza(
  c: CambioPieza,
  pieza: PiezaMant,
  personaId: string,
  ahora: Date = new Date(),
): { cambios: Record<string, unknown>; evento: { campo: string; anterior: string | null; nuevo: string | null } } {
  if (c.accion === 'fabricada') {
    return c.fabricada
      ? { cambios: { fabricada_en: ahora.toISOString(), fabricada_por: personaId },
          evento: { campo: 'pieza_fabricada', anterior: null, nuevo: textoPieza(pieza) } }
      : { cambios: { fabricada_en: null, fabricada_por: null },
          evento: { campo: 'pieza_fabricada', anterior: textoPieza(pieza), nuevo: null } };
  }
  const nueva = { altoCm: c.altoCm, anchoCm: c.anchoCm, cantidad: c.cantidad, ganchos: c.ganchos, sinMedida: false };
  return {
    cambios: { alto_cm: c.altoCm, ancho_cm: c.anchoCm, cantidad: c.cantidad, ganchos: c.ganchos, sin_medida: false },
    evento: { campo: 'pieza_medida', anterior: textoPieza(pieza), nuevo: textoPieza(nueva) },
  };
}

/* ── Los campos de la pantalla ──────────────────────────────────────────────────────────────── */

/** Lo que la persona escribe: texto en las medidas, para no adivinar comas (ver la cabecera). */
export interface CamposPieza {
  alto: string;
  ancho: string;
  cantidad: number;
  ganchos: string;
  sinMedida: boolean;
}

export const CAMPOS_PIEZA_VACIOS: CamposPieza = { alto: '', ancho: '', cantidad: 1, ganchos: '', sinMedida: false };

/**
 * De los campos a una pieza lista para enviar, o qué falta.
 *
 * Los ganchos son opcionales: vacío es 0, pero un texto que no es un entero no se ignora en
 * silencio (`12,5` ganchos es un error de tipeo, no cero ganchos).
 */
export function piezaDesdeCampos(c: CamposPieza):
  { ok: true; pieza: PiezaValida } | { ok: false; falta: string } {
  const cant = Math.min(50, Math.max(1, Math.trunc(Number(c.cantidad) || 1)));
  const ganchosTxt = c.ganchos.trim();
  const g = ganchosTxt === '' ? 0 : (/^\d{1,4}$/.test(ganchosTxt) ? Number(ganchosTxt) : null);
  if (g === null || g > 1000) return { ok: false, falta: 'los ganchos, como número entero' };
  if (c.sinMedida) return { ok: true, pieza: { altoCm: null, anchoCm: null, cantidad: cant, ganchos: g, sinMedida: true } };
  const alto = leerCentimetros(c.alto);
  const ancho = leerCentimetros(c.ancho);
  if (alto === null || ancho === null) return { ok: false, falta: 'el alto y el ancho en centímetros (o marcar que no los tienes)' };
  return { ok: true, pieza: { altoCm: alto, anchoCm: ancho, cantidad: cant, ganchos: g, sinMedida: false } };
}
