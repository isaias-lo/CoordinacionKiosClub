// La pestaña de las tiendas del panel, en lista (tablero 18, aprobado el 26/12/2026). Módulo puro.
//
// Responde a tres observaciones de Jesús del 24/12:
//   · «orden por urgencias o por cantidad»: cuatro órdenes. Prioridad es el de siempre
//     (`prioridad.ts`) y sigue siendo el primero.
//   · «formato lista»: una fila por tienda con abiertas, urgentes, la más antigua y «qué pasa», que
//     se abre y muestra cada pedido con quién lo ingresó y en qué está.
//   · «los tickets no muestran quién lo hizo»: la última cerrada de la tienda dice quién la hizo
//     (sale de la visita, ver `visitaTienda.ts`).

import { ETIQUETA_MOTIVO, type SolicitudMant } from '../tipos';
import { haceCuanto } from './conversacion';
import { tituloDeSolicitud } from './formulario';
import { faltaMedida } from './piezas';
import { contar } from './plural';
import { esSinProgramar, esTrabajoAbierto, estaEnEspera, type FichaTienda } from './tablero';
import { textoOrigen } from './tarjeta';
import { delDia, diaDeInstante, diaParaTienda, listaDeNombres } from './visitaTienda';

export const ORDENES = ['prioridad', 'urgencias', 'cantidad', 'antiguedad'] as const;
export type OrdenTiendas = (typeof ORDENES)[number];

export const ORDEN: Record<OrdenTiendas, { texto: string; explica: string }> = {
  prioridad:  { texto: 'Prioridad',  explica: 'Como siempre: primero las alertas rojas, después las ámbar.' },
  urgencias:  { texto: 'Urgencias',  explica: 'Más urgentes primero; si empatan, la que lleva más días esperando.' },
  cantidad:   { texto: 'Cantidad',   explica: 'Más pedidos abiertos primero; si empatan, la que lleva más días esperando.' },
  antiguedad: { texto: 'Antigüedad', explica: 'La que lleva más días esperando primero.' },
};

export function esOrden(x: unknown): x is OrdenTiendas {
  return typeof x === 'string' && (ORDENES as readonly string[]).includes(x);
}

/**
 * Las fichas en el orden elegido. Llegan ya por prioridad (`fichasDelTablero`); en los otros
 * órdenes, la prioridad desempata al final, para que dos tiendas iguales no salten de lugar en
 * cada refresco.
 */
export function ordenarFichas<T extends Pick<FichaTienda, 'urgentes' | 'abiertas' | 'diasMasAntigua'>>(
  fichas: readonly T[],
  orden: OrdenTiendas,
): T[] {
  const conIndice = fichas.map((f, i) => ({ f, i }));
  const cmp: Record<OrdenTiendas, (a: T, b: T) => number> = {
    prioridad: () => 0,
    urgencias: (a, b) => b.urgentes - a.urgentes || b.diasMasAntigua - a.diasMasAntigua,
    cantidad: (a, b) => b.abiertas - a.abiertas || b.diasMasAntigua - a.diasMasAntigua,
    antiguedad: (a, b) => b.diasMasAntigua - a.diasMasAntigua || b.abiertas - a.abiertas,
  };
  return conIndice.sort((a, b) => cmp[orden](a.f, b.f) || a.i - b.i).map(x => x.f);
}

const enRuta = (s: SolicitudMant) => s.estado === 'programada' || s.estado === 'en_ejecucion';
const mayuscula = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/**
 * Qué pasa en la tienda, en una línea: lo que más pide acción primero, y como mucho dos cosas.
 *
 * Una urgente sin programar le gana a todo. Una urgente que ya va en una ruta se dice así, para que
 * no parezca pendiente («La urgente ya va en la ruta del lunes 28»).
 */
export function quePasa(
  f: Pick<FichaTienda, 'diasMasAntigua' | 'porRevisar'>,
  solicitudes: readonly SolicitudMant[],
  hoy: string,
  diasAntiguedad: number,
): string {
  const abiertas = solicitudes.filter(esTrabajoAbierto);
  const urgSinProgramar = abiertas.filter(s => s.urgencia === 'urgente' && esSinProgramar(s)).length;
  // Las sin clasificar (`porRevisar`) también están sin programar: se cuentan una vez, como «por revisar».
  const noUrgSinProgramar = abiertas.filter(s => esSinProgramar(s) && s.urgencia !== 'urgente').length;
  const restoSinProgramar = Math.max(0, noUrgSinProgramar - f.porRevisar);
  const esperan = abiertas.filter(estaEnEspera);
  const sinMedida = abiertas.flatMap(s => s.piezas).filter(p => !p.fabricadaEn && faltaMedida(p))
    .reduce((n, p) => n + p.cantidad, 0);
  const urgEnRuta = abiertas.filter(s => s.urgencia === 'urgente' && enRuta(s));
  const programadas = abiertas.filter(enRuta);

  const partes: string[] = [];
  if (urgSinProgramar) partes.push(`${contar(urgSinProgramar, 'urgente')} sin programar`);
  if (f.porRevisar) partes.push(`${f.porRevisar} por revisar`);
  if (restoSinProgramar) {
    partes.push(f.diasMasAntigua >= diasAntiguedad
      ? `${restoSinProgramar} sin programar · la más antigua lleva ${contar(f.diasMasAntigua, 'día')}`
      : `${restoSinProgramar} sin programar`);
  }
  if (sinMedida) partes.push(`falta la medida de ${contar(sinMedida, 'pieza')} (taller)`);
  if (esperan.length) {
    const motivos = [...new Set(esperan.map(s => ETIQUETA_MOTIVO[s.esperaMotivo!].texto.toLowerCase()))].join(', ');
    partes.push(`${esperan.length} en espera (${motivos})`);
  }
  if (!urgSinProgramar && urgEnRuta.length) {
    const fecha = urgEnRuta.map(s => s.visita?.fecha).filter((x): x is string => !!x).sort()[0];
    const cuando = fecha ? ` ${delDia(fecha, hoy)}` : '';
    partes.push(urgEnRuta.length === 1
      ? `la urgente ya va en la ruta${cuando}`
      : `las ${urgEnRuta.length} urgentes ya van en ruta`);
  } else if (!partes.length && programadas.length) {
    partes.push(`${programadas.length} en ruta`);
  }
  if (!partes.length) return mayuscula(contar(abiertas.length, 'abierta'));
  return mayuscula(partes.slice(0, 2).join(' · '));
}

/** Cada pedido de la tienda abierta en la lista: urgencia, texto, quién lo ingresó y en qué está. */
export interface LineaPedido {
  id: string;
  urgencia: SolicitudMant['urgencia'];
  texto: string;
  quien: string;
  estado: string;
}

/** «En ruta lun 28», «En espera: material», «Taller: falta la medida», «Sin programar». */
export function estadoEnLista(s: SolicitudMant, hoy: string): string {
  if (s.estado === 'programada') {
    const dia = s.visita?.fecha ? diaParaTienda(s.visita.fecha, hoy) : '';
    return dia ? `En ruta ${dia}` : 'En ruta';
  }
  if (s.estado === 'en_ejecucion') return 'El técnico está en la tienda';
  if (s.estado === 'por_cerrar') return 'Por cerrar';
  if (s.esperaMotivo) return `En espera: ${ETIQUETA_MOTIVO[s.esperaMotivo].texto.toLowerCase()}`;
  if (s.piezas.some(p => !p.fabricadaEn && faltaMedida(p))) return 'Taller: falta la medida';
  if (s.estado === 'no_resuelta') return 'No se pudo: reprogramar';
  if (!s.urgencia) return 'Sin clasificar';
  return 'Sin programar';
}

export function lineaDePedido(s: SolicitudMant, hoy: string, ahora: Date = new Date()): LineaPedido {
  const quien = s.creadaPorNombre?.trim();
  return {
    id: s.id,
    urgencia: s.urgencia,
    texto: tituloDeSolicitud(s.descripcion, 70),
    quien: [quien ? `Ingresó ${quien}` : 'Ingresó la tienda', textoOrigen(s.origen), haceCuanto(s.creadaEn, ahora)]
      .filter(Boolean).join(' · '),
    estado: estadoEnLista(s, hoy),
  };
}

/** Quién hizo el trabajo y cuándo, si hubo visita: «Lo hizo Pedro Rojas el 19/12». */
export function textoLoHizo(s: Pick<SolicitudMant, 'estado' | 'visita'>, hoy: string): string | null {
  if (s.estado !== 'cerrada' && s.estado !== 'por_cerrar') return null;
  const v = s.visita;
  if (!v) return null;
  const quien = v.resultadoPorNombre || listaDeNombres(v.tecnicos);
  if (!quien) return null;
  const cuando = v.resultadoEn ? diaDeInstante(v.resultadoEn, hoy) : diaParaTienda(v.fecha, hoy);
  return `Lo hizo ${quien}${cuando ? ` ${cuando}` : ''}`;
}

/** La última cerrada de la tienda y quién la hizo, o «Sin cierres» si no hay ninguna cargada. */
export function ultimaCerrada(solicitudes: readonly SolicitudMant[], hoy: string): string {
  const cerradas = solicitudes.filter(s => s.estado === 'cerrada' && !s.duplicadaDe);
  if (!cerradas.length) return 'Sin cierres';
  const cuando = (s: SolicitudMant) => s.visita?.cierreEn ?? s.visita?.resultadoEn ?? s.creadaEn;
  const u = [...cerradas].sort((a, b) => cuando(b).localeCompare(cuando(a)))[0];
  const hizo = textoLoHizo(u, hoy);
  return `Última cerrada: ${tituloDeSolicitud(u.descripcion, 60)}${hizo ? ` · ${hizo.charAt(0).toLowerCase()}${hizo.slice(1)}` : ''}`;
}

// ── La canasta «+ A la ruta» ─────────────────────────────────────────────────────────────────

/** Tope de tiendas que viajan en la dirección: una ruta admite 50 paradas (`mant_paradas.orden`). */
const MAX_CANASTA = 50;

/** `?paradas=05LP,41VIN` → los códigos, sin repetir ni vacíos. */
export function leerCanasta(param: string | null | undefined): string[] {
  if (!param) return [];
  return [...new Set(param.split(',').map(c => c.trim()).filter(Boolean))].slice(0, MAX_CANASTA);
}

/**
 * Qué tiendas de la canasta entran a la ruta y cuáles no: solo van las que tienen trabajo para
 * programar (las candidatas de «Armar ruta»). Las otras se dicen, en vez de desaparecer: una
 * tienda con todo en espera o ya en otra ruta se eligió por algo, y hay que saber por qué no está.
 */
export function repartirCanasta(
  codigos: readonly string[],
  candidatas: ReadonlyArray<{ codigo: string }>,
): { van: string[]; noVan: string[] } {
  const porCodigo = new Map(candidatas.map(c => [c.codigo.toUpperCase(), c.codigo]));
  const van: string[] = [];
  const noVan: string[] = [];
  for (const c of codigos) {
    const real = porCodigo.get(c.toUpperCase());
    if (real) { if (!van.includes(real)) van.push(real); } else noVan.push(c);
  }
  return { van, noVan };
}
