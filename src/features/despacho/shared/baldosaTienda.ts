// Lo que dice cada baldosa del Mosaico de «Hoy». Puro y testeable.
//
// La baldosa no decide el estado: sale de `listaTiendas.ts` igual que en la fila. Acá se decide
// cómo se leen las cantidades.
//
// ── UNA LÍNEA POR TIPO (28 dic) ────────────────────────────────────────────────────────────────
//
// Cada tipo en su renglón: «P 2/6 · faltan 4». El «2/6» es lo pesado sobre todo lo que lleva la
// tienda, y «faltan» es TODO lo que no está pesado: lo que Picking imprimió y Bodega no guardó, más
// lo guardado sin pesar.
//
// Del 17/12 al 28/12 la baldosa decía solo «Faltan 2 P · 1 B». Tenía su razón: con el «3/5
// pallets · 1/2 b.» de antes había que restar de cabeza para saber qué ir a buscar, y eran dos o
// tres líneas con abreviaturas. Pero se perdió el total: el jueves 24/12 la jefatura, en Bodega, no
// podía ver cuántos pallets había impreso Picking ni cuántos estaban pesados. Y la misma tarjeta se
// leía de dos formas: «Faltan 4 P» al lado de «2/2 pallets · 1/3 ch.» en la tienda de al lado. Con
// un renglón por tipo están las dos cosas, y todas las tarjetas se leen igual. Lo decidió el
// coordinador sobre la maqueta del 27/12.
//
// ── QUÉ CUENTA COMO PESADO ─────────────────────────────────────────────────────────────────────
//
// `avanceFila` cuenta lo GUARDADO, con peso o «sin pesar»: su `pesadas` son las guardadas. La
// baldosa le resta lo guardado sin pesar (`esSinPesar`, por tipo), así el anillo y el «2/6» dicen
// lo pesado de verdad. El total es lo guardado más lo de Picking sin guardar
// (`unidadesSinGuardar`), el mismo dato con que `estadoLista` decide «Por cerrar»: una tienda por
// cerrar nunca dice «faltan». Solo sin nada guardado y nada de Picking el total es lo que espera el
// despacho o el calendario, como antes: «P 0/4».

import type { AvanceTienda, AvanceTipo } from './unidadVisual';
import type { EstadoLista, Faltantes } from './listaTiendas';
import { contarPorClase, type ClaseEnvase } from './numeroCard';
import { esSinPesar } from './sinPesar';

type Clase = AvanceTipo['clase'];

/** El orden de las tarjetas: P, C, B, CH. */
const ORDEN: readonly Clase[] = ['pallet', 'contenedor', 'bulto', 'chocolate'];

/** La letra impresa en la etiqueta de Picking, que es también la clave de `Faltantes`. */
const LETRA: Record<Clase, 'P' | 'C' | 'B' | 'CH'> = { pallet: 'P', contenedor: 'C', bulto: 'B', chocolate: 'CH' };

const NOMBRE: Record<Clase, [string, string]> = {
  pallet: ['pallet', 'pallets'], contenedor: ['contenedor', 'contenedores'],
  bulto: ['bulto', 'bultos'], chocolate: ['chocolate', 'chocolates'],
};

export const ESTADO_BALDOSA: Record<EstadoLista, string> = {
  lista: 'lista',
  cerrar: 'por cerrar',
  curso: 'pesando',
  pendiente: 'sin empezar',
};

/** Lo guardado sin pesar, por tipo. */
export type SinPesarPorTipo = Partial<Record<Clase, number>>;

/**
 * Lo guardado sin pesar de una tienda, por tipo. Es la cuenta de los DOS espejos: cada uno pasa su
 * clasificador (`claseSantiago(i.tipo)` en RM/Costa, `claseNacional(i.pkg)` en Nacional), y
 * `esSinPesar` ya mira los dos campos. Adquisiciones y web/retiro no se pesan, así que no entran.
 */
export function contarSinPesar<T extends Parameters<typeof esSinPesar>[0]>(
  items: readonly T[], claseDe: (item: T) => ClaseEnvase,
): SinPesarPorTipo {
  return contarPorClase(items.filter(esSinPesar), claseDe);
}

/**
 * El avance de la baldosa, con `pesadas` = pesadas de verdad.
 *
 * `guardado` es el de `avanceFila` (guardadas y el total que espera Picking o el despacho);
 * `sinGuardar`, lo de Picking que Bodega no guardó. Sin ese dato se queda con el total de
 * `avanceFila`.
 */
export function avancePesado(guardado: AvanceTienda, sinPesar: SinPesarPorTipo, sinGuardar?: Faltantes | null): AvanceTienda {
  const nadaGuardado = guardado.porTipo.every(t => t.pesadas <= 0);
  const nadaDePicking = !sinGuardar || sinGuardar.total <= 0;
  const porTipo: AvanceTipo[] = [];
  for (const clase of ORDEN) {
    const t = guardado.porTipo.find(x => x.clase === clase);
    const guardadas = Math.max(0, t?.pesadas ?? 0);
    const total = !sinGuardar || (nadaGuardado && nadaDePicking)
      ? Math.max(guardadas, t?.total ?? 0)
      : guardadas + Math.max(0, sinGuardar[LETRA[clase]] ?? 0);
    if (total <= 0) continue;
    porTipo.push({ clase, pesadas: Math.max(0, guardadas - Math.max(0, sinPesar[clase] ?? 0)), total });
  }
  return {
    pesadas: porTipo.reduce((s, t) => s + t.pesadas, 0),
    total: porTipo.reduce((s, t) => s + t.total, 0),
    porTipo,
  };
}

export interface LineaBaldosa {
  clase: Clase;
  letra: 'P' | 'C' | 'B' | 'CH';
  pesadas: number;
  total: number;
  /** Todo lo que no está pesado: sin guardar más guardado sin pesar. */
  faltan: number;
}

/** Un renglón por tipo, en el orden de las tarjetas. Vacío si la tienda no tiene unidades. */
export function lineasBaldosa(a: AvanceTienda): LineaBaldosa[] {
  return a.porTipo.map(t => ({ clase: t.clase, letra: LETRA[t.clase], pesadas: t.pesadas, total: t.total, faltan: Math.max(0, t.total - t.pesadas) }));
}

/** «faltan 4», «falta 1», o «✓» si no falta nada. */
export function textoFalta(n: number): string {
  if (n <= 0) return '✓';
  return `${n === 1 ? 'falta' : 'faltan'} ${n}`;
}

/** Lo que dice la baldosa cuando la tienda no tiene ninguna unidad. */
export function sinLineas(estado: EstadoLista): string {
  return estado === 'lista' ? '✓ Lista' : 'Sin unidades';
}

/** Adquisiciones y web/retiro: no se pesan, pero existen y hay que verlas. */
export function agregadosBaldosa(a?: { adquisicion: number; webRetiro: number }): string[] {
  if (!a) return [];
  return [
    a.adquisicion > 0 ? `${a.adquisicion} adq.` : '',
    a.webRetiro > 0 ? `${a.webRetiro} web` : '',
  ].filter(Boolean);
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

/**
 * Lo que lee un lector de pantalla: nombre, estado, cada tipo con lo pesado y lo que falta, y lo
 * que hay que ir a mirar. `avance` es el de `avancePesado`.
 */
export function ariaBaldosa(t: {
  nombre: string;
  cod: string;
  estado: EstadoLista;
  avance: AvanceTienda;
  chip: string;
  conGuia: boolean;
  agregados?: { adquisicion: number; webRetiro: number };
  odoo?: { done: number; total: number };
}): string {
  const lineas = lineasBaldosa(t.avance);
  const partes = [
    `${t.nombre} (${t.cod})`,
    ESTADO_BALDOSA[t.estado],
    ...(lineas.length
      ? lineas.map(l => `${l.pesadas} de ${l.total} ${NOMBRE[l.clase][l.total === 1 ? 0 : 1]} ${l.total === 1 ? 'pesado' : 'pesados'}${l.faltan ? ` (${textoFalta(l.faltan)})` : ''}`)
      : [sinLineas(t.estado).replace('✓ ', '').toLowerCase()]),
  ];
  if (t.chip.toLowerCase() !== ESTADO_BALDOSA[t.estado]) partes.push(t.chip);
  if (t.conGuia) partes.push('con guía');
  partes.push(...agregadosBaldosa(t.agregados));
  if (t.odoo && t.odoo.total > 0) partes.push(`Odoo ${t.odoo.done} de ${t.odoo.total}`);
  return partes.join(', ');
}
