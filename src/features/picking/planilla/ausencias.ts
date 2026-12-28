// Quién no vuelve hoy, marcado desde el aviso «sin tanda» de la Planilla. Módulo puro.
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// El aviso «sin tanda» (`alertasDePicking.ts`) no puede saber que alguien salió: el 28/12/2026 Cristian Flores
// (Pickers 16, Chocolates) se fue a una cita médica a media mañana, y como en Chocolates seguía habiendo trabajo
// por asignar, la franja lo dejó en rojo hasta el final del turno. El coordinador aprobó, sobre la maqueta
// (https://claude.ai/artifact/4UQf6ycsaA7Pe3EztnftDo):
//
//   - tocar el nombre en el aviso y marcar «No vuelve hoy» o «Vuelve a las…», con un motivo;
//   - motivos fijos, y otros que se escriben a mano y quedan para la próxima vez;
//   - que pueda marcar cualquiera que abre la Planilla, y que quede quién lo hizo;
//   - que no toque horas ni bono (las horas salen de las tandas).
//
// Y no aprobó contar lo que la cuenta valida fuera de la Planilla (Mercado Libre): en el área no lo ven.
//
// ── CUÁNDO VALE UNA MARCA ─────────────────────────────────────────────────────────────────────
//
// Una marca guarda `desde`: la última validación que mostraba el aviso al marcar. Vale mientras el aviso siga
// siendo por ESA validación. Si la cuenta valida algo después, volvió a trabajar: la marca ya no apaga nada y,
// si después queda otra vez sin tanda, el aviso sale como cualquier otro. Así no hace falta borrar nada a mano.
//
// «Vuelve a las 13:00» apaga el aviso hasta esa hora. Si a esa hora sigue sin tanda, vuelve el aviso y dice
// «volvía a las 13:00».

import type { AlertasDePicking, SinTanda } from './alertasDePicking';

/** Los motivos de siempre. Los demás se escriben a mano y aparecen después como opción (`motivosParaElegir`). */
export const MOTIVOS_FIJOS = ['Cita médica', 'Permiso', 'Salió temprano', 'Otra tarea'] as const;

/** Cuántos motivos escritos a mano se ofrecen, los más recientes primero. */
const MAX_MOTIVOS_PROPIOS = 6;
export const MAX_LARGO_MOTIVO = 60;

export interface Ausencia {
  id: number;
  /** El día de la Planilla, YYYY-MM-DD (Chile). */
  fecha: string;
  /** La cuenta de Odoo del aviso, p. ej. «Pickers 16». */
  cuenta: string;
  /** El nombre que mostraba el aviso al marcar. */
  persona: string;
  /** Hasta cuándo, en milisegundos. `null` = no vuelve hoy. */
  vuelveA: number | null;
  motivo: string;
  /** La última validación que mostraba el aviso al marcar, en milisegundos. Ver la cabecera. */
  desde: number;
  marcadoPor: string;
  /** Cuándo se marcó, en milisegundos. */
  marcadoEn: number;
}

/** Una fila de `planilla_ausencias` → `Ausencia`. `null` si viene incompleta. */
export function ausenciaDeFila(r: Record<string, unknown>): Ausencia | null {
  const ms = (v: unknown) => (v == null || v === '' ? null : Date.parse(String(v)));
  const desde = ms(r.desde), marcadoEn = ms(r.marcado_en), vuelveA = ms(r.vuelve_a);
  const id = Number(r.id);
  if (!Number.isFinite(id) || desde === null || Number.isNaN(desde) || marcadoEn === null || Number.isNaN(marcadoEn)) return null;
  if (vuelveA !== null && Number.isNaN(vuelveA)) return null;
  return {
    id, fecha: String(r.fecha ?? ''), cuenta: String(r.cuenta ?? ''), persona: String(r.persona ?? ''),
    vuelveA, motivo: String(r.motivo ?? ''), desde, marcadoPor: String(r.marcado_por ?? ''), marcadoEn,
  };
}

/** Los motivos para elegir: los fijos y, detrás, los escritos a mano más recientes, sin repetir. */
export function motivosParaElegir(usados: readonly string[]): string[] {
  const vistos = new Set<string>(MOTIVOS_FIJOS.map(m => m.toLowerCase()));
  const propios: string[] = [];
  for (const u of usados) {
    const m = u.trim();
    if (!m || vistos.has(m.toLowerCase())) continue;
    vistos.add(m.toLowerCase());
    propios.push(m);
    if (propios.length >= MAX_MOTIVOS_PROPIOS) break;
  }
  return [...MOTIVOS_FIJOS, ...propios];
}

/**
 * Las horas de «Vuelve a las…»: la primera media hora que está al menos 30 minutos adelante, y después +30 min,
 * +1 h 30 y +2 h 30 (a las 11:54: 12:30, 13:00, 14:00, 15:00). Chile está siempre a una hora entera de UTC, así
 * que redondear a la media hora en UTC es redondear en Chile.
 */
export function opcionesDeVuelta(ahoraMs: number): number[] {
  const paso = 30 * 60_000;
  const primera = Math.ceil((ahoraMs + paso) / paso) * paso;
  return [primera, primera + paso, primera + 3 * paso, primera + 5 * paso];
}

export interface PedidoAusencia {
  fecha: string;
  cuenta: string;
  persona: string;
  vuelveA: number | null;
  motivo: string;
  desde: number;
}

/** Lo que llega para guardar, revisado. La pantalla y el servidor usan la misma. */
export function validarAusencia(p: Partial<Record<keyof PedidoAusencia, unknown>>, ahoraMs: number):
  { ok: true; pedido: PedidoAusencia } | { ok: false; motivo: string } {
  const fecha = String(p.fecha ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, motivo: 'Falta el día' };
  const cuenta = String(p.cuenta ?? '').trim();
  if (!cuenta || cuenta.length > 80) return { ok: false, motivo: 'Falta la cuenta' };
  const persona = String(p.persona ?? '').trim() || cuenta;
  const motivo = String(p.motivo ?? '').trim();
  if (!motivo) return { ok: false, motivo: 'Falta el motivo' };
  if (motivo.length > MAX_LARGO_MOTIVO) return { ok: false, motivo: `El motivo puede tener hasta ${MAX_LARGO_MOTIVO} letras` };
  const desde = Number(p.desde);
  if (!Number.isFinite(desde) || desde <= 0 || desde > ahoraMs + 60_000) return { ok: false, motivo: 'Falta desde cuándo está sin tanda' };
  let vuelveA: number | null = null;
  if (p.vuelveA != null) {
    vuelveA = Number(p.vuelveA);
    if (!Number.isFinite(vuelveA) || vuelveA <= ahoraMs) return { ok: false, motivo: 'La hora de vuelta ya pasó' };
    if (vuelveA > ahoraMs + 16 * 3_600_000) return { ok: false, motivo: 'La hora de vuelta tiene que ser de hoy' };
  }
  return { ok: true, pedido: { fecha, cuenta, persona: persona.slice(0, 120), vuelveA, motivo, desde } };
}

export type SinTandaConVuelta = SinTanda & { /** Tenía «Vuelve a las…» y la hora ya pasó. */ volviaA?: number };

/** Las alertas después de las marcas: lo que dibuja la franja. */
export type AlertasConAusencias = Omit<AlertasDePicking, 'sinTanda'> & { sinTanda: SinTandaConVuelta[] };

export interface FueraDelAviso {
  sinTanda: SinTanda;
  ausencia: Ausencia;
}

/**
 * Los avisos «sin tanda» después de las marcas: los que siguen en rojo (con «volvía a las…» si la hora de vuelta
 * ya pasó) y los que salen del aviso por una marca. Las tandas de más de 2 h 30 no cambian.
 */
export function aplicarAusencias(alertas: AlertasDePicking, ausencias: readonly Ausencia[], ahoraMs: number):
  { alertas: AlertasConAusencias; fuera: FueraDelAviso[] } {
  const sinTanda: SinTandaConVuelta[] = [];
  const fuera: FueraDelAviso[] = [];
  for (const s of alertas.sinTanda) {
    // La más reciente de esa cuenta que sigue valiendo para ESTE hueco (ver la cabecera).
    const marca = ausencias
      .filter(a => a.cuenta === s.cuenta && s.validadaEn <= a.desde)
      .sort((a, b) => b.marcadoEn - a.marcadoEn)[0];
    if (!marca) { sinTanda.push(s); continue; }
    if (marca.vuelveA === null || marca.vuelveA > ahoraMs) fuera.push({ sinTanda: s, ausencia: marca });
    else sinTanda.push({ ...s, volviaA: marca.vuelveA });
  }
  return { alertas: { ...alertas, sinTanda }, fuera };
}

/** «13:05» en Chile. */
export const horaDeChile = (ms: number) =>
  new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);

/** «Cita médica» → «cita médica» en medio de una frase. Solo la primera letra: un motivo escrito a mano puede tener nombres. */
const enFrase = (m: string) => m.charAt(0).toLowerCase() + m.slice(1);

/** Lo que dice la línea gris: «cita médica · no vuelve hoy · marcado a las 11:56 por …». */
export function textoAusencia(a: Ausencia): string {
  const que = a.vuelveA === null ? 'no vuelve hoy' : `vuelve a las ${horaDeChile(a.vuelveA)}`;
  return `${enFrase(a.motivo)} · ${que} · marcado a las ${horaDeChile(a.marcadoEn)}${a.marcadoPor ? ` por ${a.marcadoPor}` : ''}`;
}

/** Para «Control» del respaldo (decidido el 28/12): «Cristian Flores · no vuelve desde las 11:54 · cita médica». */
export function lineaDeControl(a: Ausencia): string {
  const que = a.vuelveA === null ? `no vuelve desde las ${horaDeChile(a.marcadoEn)}` : `fuera de ${horaDeChile(a.marcadoEn)} a ${horaDeChile(a.vuelveA)}`;
  return `${a.persona} · ${que} · ${enFrase(a.motivo)}`;
}
