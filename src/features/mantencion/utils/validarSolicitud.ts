// Qué es una solicitud válida, con zod. Igual que `src/lib/schemas.ts`.
//
// ── VALIDA EL SERVIDOR, AUNQUE LA PANTALLA YA LO HAGA ─────────────────────────────────────────
//
// La pantalla del supervisor no deja enviar sin descripción ni sin foto, pero eso es comodidad,
// no una garantía: la solicitud también entra por la cola offline, y lo que se encoló con una
// versión vieja de la aplicación puede subir días después. La regla tiene que vivir donde se
// escribe en la base.
//
// ── LA TIENDA TIENE QUE SER SUYA ──────────────────────────────────────────────────────────────
//
// Eso NO se puede comprobar con un schema: hace falta la lista de tiendas del usuario, que sale
// de `mant_supervisor_tiendas`. Por eso va aparte, en `tiendaPermitida`, y la ruta de API llama a
// las dos. Meterlo en el schema obligaría a construirlo por usuario en cada petición.
//
// ── DE 1 A 5 FOTOS ────────────────────────────────────────────────────────────────────────────
//
// Al menos una porque una solicitud sin foto obliga a Jesús a ir a ver qué pasa. Cinco como tope
// porque son fotos de celular que van a un bucket privado, y el límite evita que una solicitud
// sola se lleve el espacio de un mes.
//
// La excepción es `origen = visita`: la anota el propio Jesús parado frente al problema, varias de
// una vez (el 27% de su planilla llega así). Ahí la foto es opcional. El supervisor no puede usar
// ese origen: la ruta de API se lo fuerza a `app`, y con eso vuelve a necesitar la foto.

import { z } from 'zod';
import { MAX_PIEZAS, PiezaEntradaSchema } from './piezas';

/** De 1 a 5 fotos: ver la cabecera. */
export const MIN_FOTOS = 1;
export const MAX_FOTOS = 5;

const textoLimpio = (max: number) =>
  z.string().trim().min(1).max(max);

export const SolicitudMantencionSchema = z.object({
  codigoTienda: textoLimpio(20),
  /** Opcional y texto libre: hay lista sugerida, pero el supervisor puede escribir otra. */
  categoria: z.string().trim().max(60).optional().or(z.literal('')),
  descripcion: z.string().trim()
    .min(1, 'Contá qué pasa')
    .max(2000, 'La descripción es demasiado larga'),
  /**
   * Las fotos como data URL: viajan dentro de la solicitud y las sube el servidor (ver
   * `fotos.ts`). Acá solo se cuentan; tipo y peso los revisa `leerFotos`.
   */
  fotos: z.array(z.string().trim().min(1))
    .max(MAX_FOTOS, `Máximo ${MAX_FOTOS} fotos`),
  /** Idempotencia de la cola offline y de cada línea de una visita. */
  clientOpId: z.string().trim().min(1).max(100).optional(),
  origen: z.enum(['app', 'whatsapp', 'visita']).default('app'),
  /** Las piezas del taller, con sus medidas (ver `piezas.ts`). */
  piezas: z.array(PiezaEntradaSchema).max(MAX_PIEZAS, `Máximo ${MAX_PIEZAS} piezas`).default([]),
}).superRefine((s, ctx) => {
  if (s.origen !== 'visita' && s.fotos.length < MIN_FOTOS) {
    ctx.addIssue({ code: 'custom', path: ['fotos'], message: 'Agregá al menos una foto' });
  }
});

export type SolicitudMantencion = z.infer<typeof SolicitudMantencionSchema>;

/**
 * ¿Esta tienda es de este supervisor?
 *
 * Va aparte del schema porque depende de un dato de la base. Se compara sin mayúsculas ni
 * espacios: el código puede llegar de un desplegable o de una cola vieja.
 */
export function tiendaPermitida(
  codigoTienda: string,
  misTiendas: readonly string[],
): boolean {
  const cod = String(codigoTienda ?? '').trim().toUpperCase();
  if (!cod) return false;
  return misTiendas.some(t => String(t ?? '').trim().toUpperCase() === cod);
}

/** El resultado de validar: o los datos limpios, o la lista de problemas en castellano. */
export type Validacion =
  | { ok: true; datos: SolicitudMantencion }
  | { ok: false; errores: string[] };

/**
 * Valida una solicitud entera: el schema y la pertenencia de la tienda.
 *
 * Devuelve TODOS los problemas y no el primero: en un celular, arreglar uno y que aparezca el
 * siguiente es la forma más rápida de que alguien abandone el formulario.
 */
export function validarSolicitud(
  entrada: unknown,
  misTiendas: readonly string[],
): Validacion {
  const r = SolicitudMantencionSchema.safeParse(entrada);
  if (!r.success) {
    return { ok: false, errores: r.error.issues.map(i => i.message) };
  }
  if (!tiendaPermitida(r.data.codigoTienda, misTiendas)) {
    return { ok: false, errores: ['Esa tienda no está entre las tuyas'] };
  }
  return { ok: true, datos: r.data };
}
