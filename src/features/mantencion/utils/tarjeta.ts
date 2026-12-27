// Lo que la tarjeta de gestión muestra en su cabecera: la etiqueta de estado (que también pinta la
// barra de color del borde izquierdo), de dónde vino y qué decir cuando no hay foto. Mockup
// aprobado «6 · Por revisar: una tarjeta por solicitud» (09/12/2026): en «Por revisar» las tarjetas
// no se distinguían una de otra, por eso cada una lleva barra, cabecera y pie.

import { ETIQUETA_MOTIVO, type Origen, type SolicitudMant, type Urgencia } from '../tipos';
import { esAbierta, estadoParaTienda, type Tono } from './conversacion';

const URGENCIA: Record<Urgencia, { texto: string; tono: Tono }> = {
  leve:    { texto: 'Leve',    tono: 'verde' },
  media:   { texto: 'Media',   tono: 'ambar' },
  urgente: { texto: 'Urgente', tono: 'rojo' },
};

export function etiquetaUrgencia(u: Urgencia): { texto: string; tono: Tono } {
  return URGENCIA[u];
}

/**
 * Una sola etiqueta por tarjeta, la que más pesa. El orden importa: una unida a otra queda
 * `descartada` en la base, pero no es lo mismo (ver `estadoParaTienda`); y una en espera puede
 * tener urgencia, pero lo que Jesús necesita ver primero es que está parada.
 */
export function estadoDeTarjeta(s: SolicitudMant): { texto: string; tono: Tono } {
  if (s.duplicadaDe) return { texto: 'Unida a otra', tono: 'gris' };
  // Queda `descartada`, pero no la descartó Mantención: ver `utils/pedidoTienda.ts`.
  if (s.retiradaEn) return { texto: 'Retirado por la tienda', tono: 'gris' };
  if (!esAbierta(s.estado)) return estadoParaTienda(s.estado);
  if (s.esperaMotivo) return { texto: `En espera · ${ETIQUETA_MOTIVO[s.esperaMotivo].texto}`, tono: 'gris' };
  if (s.urgencia) return URGENCIA[s.urgencia];
  return { texto: 'Sin clasificar', tono: 'ambar' };
}

const ORIGEN: Record<Origen, string> = {
  app: 'por la app',
  whatsapp: 'por WhatsApp',
  visita: 'en visita',
  planilla: 'de la planilla',
};

export function textoOrigen(origen: Origen): string {
  return ORIGEN[origen] ?? '';
}

/** Una solicitud de la app siempre trae foto; si no la tiene, se dice por qué. */
export function textoSinFoto(origen: Origen): string {
  if (origen === 'visita') return 'Sin foto: se ingresó en una visita';
  if (origen === 'whatsapp') return 'Sin foto: llegó por WhatsApp';
  if (origen === 'planilla') return 'Sin foto: viene de la planilla';
  return 'Sin foto';
}

/** «+1 foto», «+3 fotos»; nada si hay una sola. */
export function textoMasFotos(total: number): string | null {
  const resto = total - 1;
  if (resto <= 0) return null;
  return `+${resto} ${resto === 1 ? 'foto' : 'fotos'}`;
}

/** Anterior / siguiente en el visor: da la vuelta en los dos extremos. */
export function otraFoto(actual: number, total: number, paso: 1 | -1): number {
  if (total <= 0) return 0;
  return (((actual + paso) % total) + total) % total;
}
