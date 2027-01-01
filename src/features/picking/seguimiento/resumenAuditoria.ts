// Las auditorías de un período, por persona: cuántas, cuántas líneas y cuánto tiempo. Módulo puro.
// Mockup aprobado el 11/12/2026 (sección 8, «Estadísticas › Auditoría»).
//
// ── POR QUÉ VAN APARTE ────────────────────────────────────────────────────────────────────────
//
// Una auditoría no es picking: `picking_stats_range` la excluye (`esAuditoria`) para no inflarle
// las unidades a quien audita, y no suma en Seco, Chocolates ni Congelados, ni en el bono. Pero el
// coordinador necesita ver cuánto tarda cada uno auditando (pedido del 11/12/2026), así que tiene
// su propio chip, con su propia cuenta.
//
// ── EL TIEMPO ES LA UNIÓN ─────────────────────────────────────────────────────────────────────
//
// Cada auditoría va desde su asignación —la de Odoo o la creación de su tanda, `horaDeAsignacion`—
// hasta su validación. Dos de la misma tanda corren a la vez: Bryan Montecinos auditó Chocolates 1
// y 2 de 65POF juntas, de 14:53 a 15:35 del 11/12. Sumarlas daría 1 h 26 por 43 minutos de trabajo.
// Por eso el tiempo de cada persona es la UNIÓN de sus lapsos, igual que la planilla del jefe mide
// a los pickers. Medido del 01 al 11/12/2026: 55 h 08 de unión contra 77 h 14 de suma.
//
// Un lapso negativo o de 10 horas o más no es una auditoría, es un dato roto: cuenta en
// auditorías y líneas, no en tiempo. Lo mismo una sin hora de inicio (no pasó por una tanda).

import { categoriaDeOrigin } from '@/features/despacho/shared/aperturaOdoo';
import { movimientoDeApertura } from '@/features/despacho/shared/aperturaEnEtiqueta';
import { resolveStoreCode } from '@/features/picking/picking-utils';
import { fechaChileDe, odooDateToISO } from '@/lib/fechaChile';
import { fechaDeOrigen } from '../planilla/auditores';

/** Lo máximo que se acepta como el lapso de una auditoría. */
const TOPE_MINUTOS = 600;

/** Lo más largo que acepta `auditoria_stats` (`api/odoo/route.ts`), con su misma resta: `hasta - desde`. */
export const MAX_DIAS_AUDITORIA = 62;

/**
 * ¿El período es más largo de lo que trae Auditoría? Se mira antes de pedir: el servidor contesta
 * «Período inválido», que no dice qué tiene de malo ni qué hacer (31/12/2026).
 */
export function pasaDelMaximo(desde: string, hasta: string): boolean {
  return (Date.parse(hasta) - Date.parse(desde)) / 86_400_000 > MAX_DIAS_AUDITORIA;
}

/** Una auditoría validada, como llega de Odoo, con la hora de asignación ya resuelta. */
export interface FilaAuditoriaOdoo {
  ref: string;
  origin: string;
  /** La cuenta de Odoo de quien la validó. */
  cuenta: string;
  /** `horaDeAsignacion`: la de Odoo o la creación de su tanda. Naive UTC. */
  asignadoEn: string | null;
  validadoEn: string | null;
  lineas: number;
  toLocation: string;
  partner: string;
}

/** Lo que necesita el resumen de una auditoría. */
export interface AuditoriaParaResumen {
  ref: string;
  persona: string;
  cuenta: string;
  inicio: string | null;
  fin: string | null;
  lineas: number;
  cod: string;
  /** «Comida 4» en una apertura, o la sección. */
  movimiento: string;
  /** El día de los movimientos que audita (el de su origen), o `null` si el origen no lo dice. */
  diaOrigen: string | null;
}

/** La llave de una corrección de «¿Quién auditó?»: día de los movimientos, tienda, sección, cuenta. */
export interface ClaveCorreccion { dia: string; cod: string; seccion: string; cuenta: string }

/**
 * De Odoo a lo que resume `resumenDeAuditorias`. El nombre es el corregido en «¿Quién auditó?» si
 * lo hay —con la misma llave que la Planilla—, y si no el de la cuenta.
 */
export function paraResumen(
  f: FilaAuditoriaOdoo,
  nombreDe: (cuenta: string) => string,
  corregida: (clave: ClaveCorreccion) => string | null,
): AuditoriaParaResumen {
  const cod = resolveStoreCode({ toLocation: f.toLocation, origin: f.origin, partner: f.partner }) ?? '';
  const seccion = categoriaDeOrigin(f.origin) ?? '';
  const diaOrigen = fechaDeOrigen(f.origin);
  const cuenta = f.cuenta.trim();
  const corregido = diaOrigen && cod && seccion ? corregida({ dia: diaOrigen, cod, seccion, cuenta }) : null;
  return {
    ref: f.ref, cuenta, persona: corregido ?? (nombreDe(cuenta) || cuenta),
    inicio: f.asignadoEn, fin: f.validadoEn, lineas: f.lineas || 0, cod,
    movimiento: movimientoDeApertura(f.origin)?.texto ?? seccion,
    diaOrigen,
  };
}

const ms = (odoo: string) => new Date(odooDateToISO(odoo) ?? '').getTime();

/** Los minutos de una auditoría, o `null` si no se pueden medir (ver la cabecera). */
export function minutosDe(inicio: string | null, fin: string | null): number | null {
  if (!inicio || !fin) return null;
  const min = (ms(fin) - ms(inicio)) / 60000;
  return Number.isFinite(min) && min >= 0 && min < TOPE_MINUTOS ? Math.round(min) : null;
}

/** Los minutos de la unión de unos lapsos `[inicio, fin]` en milisegundos. */
export function minutosDeLaUnion(lapsos: ReadonlyArray<readonly [number, number]>): number {
  const orden = [...lapsos].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let desde: number | null = null;
  let hasta = 0;
  for (const [a, b] of orden) {
    if (desde === null || a > hasta) {
      if (desde !== null) total += hasta - desde;
      desde = a;
      hasta = b;
    } else if (b > hasta) {
      hasta = b;
    }
  }
  if (desde !== null) total += hasta - desde;
  return Math.round(total / 60000);
}

/** Una auditoría en el detalle de una persona. */
export interface DetalleAuditoria {
  ref: string;
  /** El día en que se validó, en Chile. */
  dia: string;
  cod: string;
  movimiento: string;
  diaOrigen: string | null;
  inicio: string | null;
  fin: string | null;
  minutos: number | null;
  lineas: number;
}

export interface ResumenPersona {
  persona: string;
  auditorias: number;
  lineas: number;
  /** La unión de sus lapsos. */
  minutos: number;
  /** El promedio de lo que duró cada auditoría medible. */
  promedio: number | null;
  /** Las líneas de las auditorías medibles por hora de la unión. */
  lineasPorHora: number | null;
  detalle: DetalleAuditoria[];
}

export interface ResumenAuditoria {
  auditorias: number;
  lineas: number;
  /** La suma de la unión de cada persona. */
  minutos: number;
  lineasPorHora: number | null;
  personas: ResumenPersona[];
}

const porHora = (lineas: number, minutos: number) => (minutos > 0 ? Math.round(lineas / (minutos / 60)) : null);

/** Ver la cabecera. Las personas, de la que más auditó a la que menos. */
export function resumenDeAuditorias(items: readonly AuditoriaParaResumen[]): ResumenAuditoria {
  const porPersona = new Map<string, AuditoriaParaResumen[]>();
  for (const a of items) {
    const xs = porPersona.get(a.persona);
    if (xs) xs.push(a); else porPersona.set(a.persona, [a]);
  }
  const personas: ResumenPersona[] = [...porPersona].map(([persona, xs]) => {
    const detalle = xs.map(a => ({
      ref: a.ref, dia: a.fin ? fechaChileDe(odooDateToISO(a.fin) ?? '') : '', cod: a.cod, movimiento: a.movimiento,
      diaOrigen: a.diaOrigen, inicio: a.inicio, fin: a.fin, minutos: minutosDe(a.inicio, a.fin), lineas: a.lineas,
    })).sort((x, y) => String(x.fin ?? '').localeCompare(String(y.fin ?? '')));
    const medibles = detalle.filter(d => d.minutos !== null);
    const minutos = minutosDeLaUnion(medibles.map(d => [ms(d.inicio as string), ms(d.fin as string)] as const));
    const lineasMedibles = medibles.reduce((t, d) => t + d.lineas, 0);
    return {
      persona, auditorias: xs.length, lineas: xs.reduce((t, a) => t + a.lineas, 0), minutos,
      promedio: medibles.length ? Math.round(medibles.reduce((t, d) => t + (d.minutos ?? 0), 0) / medibles.length) : null,
      lineasPorHora: porHora(lineasMedibles, minutos), detalle,
    };
  }).sort((a, b) => b.auditorias - a.auditorias || b.lineas - a.lineas || a.persona.localeCompare(b.persona));
  const minutos = personas.reduce((t, p) => t + p.minutos, 0);
  const lineasMedibles = personas.reduce((t, p) => t + p.detalle.filter(d => d.minutos !== null).reduce((u, d) => u + d.lineas, 0), 0);
  return {
    auditorias: items.length, lineas: personas.reduce((t, p) => t + p.lineas, 0), minutos,
    lineasPorHora: porHora(lineasMedibles, minutos), personas,
  };
}
