// «Por cerrar» y «Materiales» (Fase 2, tablero 10). Módulo puro.
//
// ── EL AVISO DE ATRASO ES «MÁS QUE», COMO LAS ALERTAS ──────────────────────────────────────────
//
// `dias_aviso_precierre` (Ajustes, hoy 3) dice «aviso si un precierre lleva MÁS de estos días».
// Con 3, uno de 3 días no avisa y uno de 4 sí: el mismo criterio que `alertas.ts`, para que Jesús
// no tenga que recordar dos reglas distintas para lo mismo.

import type { MaterialMant, PorCerrar } from '../tipos';
import { diasDesde } from './tablero';
import { contar } from './plural';
import type { EstadoMaterial } from './rutas';

/** «Lleva 4 días esperando tu cierre…», o null si todavía está dentro del plazo. */
export function avisoDeCierre(resultadoEn: string | null, umbral: number, ahora: Date = new Date()): string | null {
  if (!resultadoEn) return null;
  const dias = diasDesde(resultadoEn, ahora);
  if (dias <= umbral) return null;
  return `Lleva ${contar(dias, 'día')} esperando tu cierre (el aviso sale después de ${umbral}; se cambia en Ajustes).`;
}

/** Los que más esperan, primero. */
export function ordenarPorCerrar(items: readonly PorCerrar[]): PorCerrar[] {
  return [...items].sort((a, b) => (a.trabajo.resultadoEn ?? '').localeCompare(b.trabajo.resultadoEn ?? ''));
}

export const ETIQUETA_ESTADO_MATERIAL: Record<EstadoMaterial, string> = {
  por_pedir: 'Por pedir',
  pedido: 'Pedido',
  llego: 'Llegó',
};

/**
 * Lo que falta, separado en lo que todavía hay que mover (por pedir, pedido) y lo que ya llegó.
 * Dentro de cada grupo, lo más antiguo primero: es lo que más tiempo tiene un trabajo esperando.
 */
export function gruposDeMateriales(materiales: readonly MaterialMant[]): { pendientes: MaterialMant[]; llegados: MaterialMant[] } {
  const faltan = materiales.filter(m => m.tipo === 'falta');
  const porFecha = (a: MaterialMant, b: MaterialMant) => a.createdAt.localeCompare(b.createdAt);
  const peso: Record<string, number> = { por_pedir: 0, pedido: 1 };
  return {
    pendientes: faltan.filter(m => m.estado !== 'llego').sort((a, b) => (peso[a.estado ?? 'por_pedir'] - peso[b.estado ?? 'por_pedir']) || porFecha(a, b)),
    llegados: faltan.filter(m => m.estado === 'llego').sort(porFecha),
  };
}

/**
 * Las fechas que van con cada estado de un material (para «Fecha de pedido» y «Fecha de recepción»
 * de la hoja). Volver atrás borra lo que ya no es cierto: si se marcó «Llegó» por error y se vuelve
 * a «Pedido», no llegó. Pasar a «Pedido» de nuevo conserva la primera fecha de pedido.
 */
export function fechasDeEstadoMaterial(
  estado: EstadoMaterial,
  antes: { pedidoEn: string | null; llegoEn: string | null },
  ahora: Date = new Date(),
): { pedido_en: string | null; llego_en: string | null } {
  const iso = ahora.toISOString();
  if (estado === 'por_pedir') return { pedido_en: null, llego_en: null };
  if (estado === 'pedido') return { pedido_en: antes.pedidoEn ?? iso, llego_en: null };
  return { pedido_en: antes.pedidoEn, llego_en: antes.llegoEn ?? iso };
}

/** «Foco LED 50 W ×1, tarugos ×4» */
export function textoMateriales(lista: ReadonlyArray<{ material: string; cantidad: number }>): string {
  return lista.map(m => `${m.material} ×${m.cantidad}`).join(', ');
}
