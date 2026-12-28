// La lista de tiendas de Bodega, en filas. Lo que decide cada fila, sin React.
//
// Una tienda está en uno de cuatro estados, y son los mismos que los filtros de arriba:
//
//     lista       → alguien la marcó Terminada.
//     cerrar      → todo lo que Picking imprimió está pesado, pero nadie la marcó todavía.
//     curso       → tiene al menos una unidad cargada y le falta algo.
//     pendiente   → no tiene nada cargado todavía.
//
// "Lista" sale de la marca manual y no de "todo pesado" a propósito: Picking puede seguir
// imprimiendo pallets para una tienda que parecía completa, y solo Bodega sabe cuándo cerró.
//
// Pero si Picking imprime algo DESPUÉS de la marca, la tienda deja de estar lista: el anillo
// salía lleno y verde con un pallet sin pesar adentro (7 oct). Ahora vuelve a «curso», con su
// avance real y el aviso «1 nuevo de Picking». La marca no se borra sola: reabrirla es de Bodega.
//
// «Por cerrar» (17 dic) no cambia eso: no marca nada sola, solo dice en voz alta lo que antes no
// se veía. FLORIDA con 5 de 5 pesados salía igual que una tienda a medias («en curso», anillo azul)
// y el botón Terminar estaba en el menú ⋯. Ahora la tienda pide que alguien la cierre.

import type { AvanceTienda, AvanceTipo, ClaseUnidad } from './unidadVisual';

export type EstadoLista = 'lista' | 'cerrar' | 'curso' | 'pendiente';
export type FiltroLista = 'todas' | EstadoLista;

type Pesable = Exclude<ClaseUnidad, 'agregado'>;
export type ConteoPesable = Record<Pesable, number>;

/**
 * `faltan` son las unidades de Picking sin guardar en Bodega (`unidadesSinGuardar(...).total`) y
 * `sinPesar`, las guardadas con peso 0. Sin `faltan` no se puede saber si está todo, y la tienda
 * nunca sale «por cerrar».
 */
export function estadoLista(t: { cargadas: number; terminada: boolean; nuevas?: number; faltan?: number; sinPesar?: number }): EstadoLista {
  if (t.terminada) return (t.nuevas ?? 0) > 0 ? 'curso' : 'lista';
  if (t.cargadas <= 0) return 'pendiente';
  if (t.faltan === 0 && (t.sinPesar ?? 0) === 0) return 'cerrar';
  return 'curso';
}

/** Lo que le falta a una tienda, por tipo. Es la forma de `ConteoSinGuardar`. */
export interface Faltantes { P: number; B: number; C: number; CH: number; total: number }

/** «Faltan 2 P · 1 B», «Falta 1 CH». `null` si no falta nada. */
export function textoFaltan(f?: Faltantes | null): string | null {
  if (!f || f.total <= 0) return null;
  const partes = (['P', 'C', 'B', 'CH'] as const).filter(k => f[k] > 0).map(k => `${f[k]} ${k}`);
  return `${f.total === 1 ? 'Falta' : 'Faltan'} ${partes.join(' · ')}`;
}

/**
 * La próxima tienda de hoy a la que le falta algo de Picking, empezando después de `actual` y dando
 * la vuelta. `null` si a ninguna le falta nada. Es el «Siguiente» al pie de una tienda pesada: sin
 * esto, había que volver a la lista y buscar a cuál entrar.
 */
export function siguienteConFaltantes<T>(tiendas: readonly T[], actual: string, clave: (t: T) => string, faltan: (t: T) => number): T | null {
  const i = tiendas.findIndex(t => clave(t) === actual);
  for (let k = 1; k <= tiendas.length; k++) {
    const t = tiendas[(i + k + tiendas.length) % tiendas.length];
    if (clave(t) !== actual && faltan(t) > 0) return t;
  }
  return null;
}

/** En qué orden salen los grupos de «Hoy»: primero lo que pide una mano, al final lo cerrado. */
export const ORDEN_GRUPOS: readonly EstadoLista[] = ['cerrar', 'curso', 'pendiente', 'lista'];

export const TITULO_GRUPO: Record<EstadoLista, { titulo: string; ayuda: string }> = {
  cerrar:    { titulo: 'Por cerrar',  ayuda: 'todo pesado, falta marcarla lista' },
  curso:     { titulo: 'Pesando',     ayuda: 'lo que le falta a cada una' },
  pendiente: { titulo: 'Sin empezar', ayuda: 'nada pesado todavía' },
  lista:     { titulo: 'Listas',      ayuda: 'marcadas por Bodega' },
};

/**
 * Las tiendas de «Hoy» en grupos, en el orden de `ORDEN_GRUPOS`. Dentro de cada grupo se respeta
 * el orden en que llegaron (el del calendario). Los grupos vacíos no salen.
 */
export function gruposHoy<T>(tiendas: readonly T[], estadoDe: (t: T) => EstadoLista): { estado: EstadoLista; tiendas: T[] }[] {
  const por = new Map<EstadoLista, T[]>(ORDEN_GRUPOS.map(e => [e, []]));
  for (const t of tiendas) por.get(estadoDe(t))!.push(t);
  return ORDEN_GRUPOS.map(estado => ({ estado, tiendas: por.get(estado)! })).filter(g => g.tiendas.length > 0);
}

/** Lo que Picking dejó sin guardar en una tienda TERMINADA: llegó después de cerrarla. */
export function nuevasTrasTerminar(terminada: boolean, sinGuardar: number): number {
  return terminada ? Math.max(0, sinGuardar) : 0;
}

const ORDEN: Pesable[] = ['pallet', 'contenedor', 'bulto', 'chocolate'];

/**
 * El avance de una fila: por tipo, cuántas unidades están cargadas sobre cuántas lleva la tienda.
 * El total suma las que Picking ya imprimió y Bodega todavía no cargó (las insignias punteadas
 * de antes), así «P 4/5» dice de una vez cuántos pallets hay y cuántos faltan.
 */
export function avanceFila(cargadas: ConteoPesable, faltan: ConteoPesable): AvanceTienda {
  const porTipo: AvanceTipo[] = [];
  let pesadas = 0;
  let total = 0;
  for (const clase of ORDEN) {
    const c = Math.max(0, cargadas[clase] || 0);
    const t = c + Math.max(0, faltan[clase] || 0);
    if (t === 0) continue;
    porTipo.push({ clase, pesadas: c, total: t });
    pesadas += c;
    total += t;
  }
  return { pesadas, total, porTipo };
}

/**
 * El avance de la baldosa desde lo guardado y lo que se espera de cada tipo: lo que Picking imprimió o,
 * sin Picking, lo que espera el despacho o el calendario. Era la cuenta que cada `TiendaGridCard` (RM/Costa
 * y Nacional) hacía por su lado; desde el 28/12/2026 la usan ellas y la «Tabla del día», así la tabla
 * nunca dice otra cosa que la baldosa.
 */
export function avanceDeConteos(guardadas: ConteoPesable, esperadas: Partial<ConteoPesable>): AvanceTienda {
  const falta = (k: Pesable) => Math.max(0, (esperadas[k] ?? 0) - (guardadas[k] || 0));
  return avanceFila(guardadas, { pallet: falta('pallet'), bulto: falta('bulto'), contenedor: falta('contenedor'), chocolate: falta('chocolate') });
}

/**
 * Nacional: sin nada de Picking y sin nada guardado, la estimación del calendario (`preset`) hace de lo
 * esperado, para que una tienda sin empezar diga «P 0/4». Era la regla de su `TiendaGridCard`; vive acá
 * para que la «Tabla del día» la use igual. Solo pallets y bultos, como la tenía.
 */
export function esperadasConEstimacion(
  esperadas: ConteoPesable, itemsGuardados: number, estimacion?: { pallets: number; bultos: number } | null,
): ConteoPesable {
  const nadaDePicking = !esperadas.pallet && !esperadas.bulto && !esperadas.contenedor && !esperadas.chocolate;
  if (nadaDePicking && estimacion && itemsGuardados === 0) {
    return { pallet: estimacion.pallets, bulto: estimacion.bultos, contenedor: 0, chocolate: 0 };
  }
  return esperadas;
}

export interface ResumenDia {
  total: number;
  lista: number;
  cerrar: number;
  curso: number;
  pendiente: number;
}

export function resumenDia(estados: readonly EstadoLista[]): ResumenDia {
  const r: ResumenDia = { total: estados.length, lista: 0, cerrar: 0, curso: 0, pendiente: 0 };
  for (const e of estados) r[e]++;
  return r;
}

export function pasaFiltro(estado: EstadoLista, filtro: FiltroLista): boolean {
  return filtro === 'todas' || filtro === estado;
}

/** Un filtro que se quedó sin tiendas no deja la lista vacía: vuelve a mostrar todas. */
export function filtroVigente(filtro: FiltroLista, r: ResumenDia): FiltroLista {
  return filtro !== 'todas' && r[filtro] === 0 ? 'todas' : filtro;
}

export type TonoChip = 'ok' | 'aviso' | 'cerrar' | 'curso' | 'apagado';

/**
 * La etiqueta de estado de una fila. Lo que hay que ir a mirar gana:
 *   1. unidades que Picking imprimió después de marcarla terminada;
 *   2. unidades guardadas sin pesar (la excepción que hay que perseguir);
 *   3. terminada sin guía (antes, la tarjeta ámbar);
 *   4. el estado del día.
 */
export function chipFila(t: { estado: EstadoLista; sinPesar: number; conGuia: boolean; nuevas?: number }): { texto: string; tono: TonoChip } {
  const n = t.nuevas ?? 0;
  if (n > 0) return { texto: `${n} nueva${n === 1 ? '' : 's'} de Picking`, tono: 'aviso' };
  if (t.sinPesar > 0) return { texto: `${t.sinPesar} sin pesar`, tono: 'aviso' };
  if (t.estado === 'lista') return t.conGuia ? { texto: 'Lista', tono: 'ok' } : { texto: 'Falta guía', tono: 'aviso' };
  if (t.estado === 'cerrar') return { texto: 'Por cerrar', tono: 'cerrar' };
  if (t.estado === 'curso') return { texto: 'Pesando', tono: 'curso' };
  return { texto: 'Sin empezar', tono: 'apagado' };
}

const NOMBRE_UNIDAD: Record<string, [string, string]> = {
  P: ['pallet', 'pallets'], B: ['bulto', 'bultos'], C: ['contenedor', 'contenedores'], CH: ['chocolate', 'chocolates'],
};

/**
 * «6 pallets, 1 bulto, 1 chocolate»: lo que lee el lector de pantalla en vez de «6 P, 1 B, 1 CH».
 * Una letra desconocida se deja como viene.
 */
export function textoUnidadesDelDia(unidades: readonly { letra: string; n: number }[]): string {
  return unidades
    .filter(u => u.n > 0)
    .map(u => {
      const nombre = NOMBRE_UNIDAD[u.letra];
      return `${u.n} ${nombre ? nombre[u.n === 1 ? 0 : 1] : u.letra}`;
    })
    .join(', ');
}

/**
 * El estado de una tienda en el Resumen del día, en palabras (tanda 4, 18 dic). Antes decía
 * «En curso» para todo lo no terminado: una tienda con todo pesado y una sin empezar se veían
 * igual. Ahora dice lo mismo que la lista y, si está pesando, lo que le falta.
 */
export function chipResumen(estado: EstadoLista, faltan?: Faltantes | null): { texto: string; tono: TonoChip } {
  if (estado === 'lista') return { texto: '✓ Lista', tono: 'ok' };
  if (estado === 'cerrar') return { texto: 'Por cerrar', tono: 'cerrar' };
  if (estado === 'curso') return { texto: textoFaltan(faltan) ?? 'Pesando', tono: 'curso' };
  return { texto: 'Sin empezar', tono: 'apagado' };
}
