// Lo que dice cada baldosa del Mosaico de «Hoy», en palabras. Puro y testeable.
//
// La baldosa no calcula nada nuevo: el estado y el avance salen de `listaTiendas.ts` igual que
// en la fila. Acá solo se decide cómo se leen: «Faltan 2 P · 1 B» mientras se pesa, «Todo
// pesado» cuando falta marcarla, y «✓ 2 pallets» cuando la tienda está lista.
//
// Antes decía «3/5 pallets · 1/2 b.»: lo que HAY. Para saber qué ir a buscar había que restar de
// cabeza, y en una baldosa de 116 px eran dos o tres líneas con abreviaturas (17 dic).

import type { AvanceTienda } from './unidadVisual';
import { textoFaltan, type EstadoLista, type Faltantes } from './listaTiendas';

const NOMBRE: Record<string, { uno: string; varios: string }> = {
  pallet:     { uno: 'pallet', varios: 'pallets' },
  contenedor: { uno: 'cont.',  varios: 'cont.' },
  bulto:      { uno: 'b.',     varios: 'b.' },
  chocolate:  { uno: 'ch.',    varios: 'ch.' },
};

const nombre = (clase: string, n: number) => {
  const e = NOMBRE[clase] ?? { uno: clase, varios: clase };
  return n === 1 ? e.uno : e.varios;
};

export const ESTADO_BALDOSA: Record<EstadoLista, string> = {
  lista: 'lista',
  cerrar: 'por cerrar',
  curso: 'pesando',
  pendiente: 'sin empezar',
};

/** Adquisiciones y web/retiro: no se pesan, pero existen y hay que verlas. */
export function agregadosBaldosa(a?: { adquisicion: number; webRetiro: number }): string[] {
  if (!a) return [];
  return [
    a.adquisicion > 0 ? `${a.adquisicion} adq.` : '',
    a.webRetiro > 0 ? `${a.webRetiro} web` : '',
  ].filter(Boolean);
}

/**
 * «Faltan 2 P · 1 B», «Todo pesado», o «✓ 2 pallets» si está lista. `faltan` son las unidades de
 * Picking sin guardar en Bodega; sin ese dato (o si no falta nada en una tienda a medias) se
 * vuelve al «3/5 pallets» de antes, que al menos no miente.
 */
export function detalleBaldosa(estado: EstadoLista, avance: AvanceTienda, faltan?: Faltantes | null): string {
  if (estado === 'cerrar') return 'Todo pesado';
  const falta = estado === 'lista' ? null : textoFaltan(faltan);
  if (falta) return falta;
  if (avance.porTipo.length === 0) return estado === 'lista' ? '✓ Lista' : 'Sin unidades';
  if (estado === 'lista') {
    return '✓ ' + avance.porTipo.map(t => `${t.total} ${nombre(t.clase, t.total)}`).join(' · ');
  }
  return avance.porTipo.map(t => `${t.pesadas}/${t.total} ${nombre(t.clase, t.total)}`).join(' · ');
}

/** Cuánto del anillo va lleno, de 0 a 100. Lista y por cerrar siempre van completos. */
export function pctAnillo(estado: EstadoLista, avance: AvanceTienda): number {
  if (estado === 'lista' || estado === 'cerrar') return 100;
  if (avance.total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((avance.pesadas / avance.total) * 100)));
}

/**
 * El anillo de adentro: los movimientos de Odoo hechos, de 0 a 100. `null` si la tienda no tiene
 * movimientos (no se dibuja). Con «Odoo 3/5» escrito no se veía de un vistazo qué tiendas
 * terminaron en Odoo; el anillo lleno sí.
 */
export function pctOdoo(odoo?: { done: number; total: number }): number | null {
  if (!odoo || odoo.total <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((odoo.done / odoo.total) * 100)));
}

/** Lo que lee un lector de pantalla: nombre, estado y avance, más lo que hay que ir a mirar. */
export function ariaBaldosa(t: {
  nombre: string;
  cod: string;
  estado: EstadoLista;
  avance: AvanceTienda;
  faltan?: Faltantes | null;
  chip: string;
  conGuia: boolean;
  agregados?: { adquisicion: number; webRetiro: number };
  odoo?: { done: number; total: number };
}): string {
  const partes = [
    `${t.nombre} (${t.cod})`,
    ESTADO_BALDOSA[t.estado],
    t.avance.total > 0 ? `${t.avance.pesadas} de ${t.avance.total} pesadas` : 'sin unidades',
    detalleBaldosa(t.estado, t.avance, t.faltan).replace('✓ ', ''),
  ];
  if (t.chip.toLowerCase() !== ESTADO_BALDOSA[t.estado]) partes.push(t.chip);
  if (t.conGuia) partes.push('con guía');
  partes.push(...agregadosBaldosa(t.agregados));
  if (t.odoo && t.odoo.total > 0) partes.push(`Odoo ${t.odoo.done} de ${t.odoo.total}`);
  return partes.join(', ');
}
