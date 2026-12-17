// PREDICCIÓN DE PALLETS (prueba, 17/12/2026): cuántos pallets debería tener cada tienda según el
// VOLUMEN de lo que Odoo dice que se movió, comparado con los pallets que Bodega guardó.
// Puro: no toca Odoo, ni la base, ni la pantalla.
//
// POR QUÉ VOLUMEN Y NO PESO. Medido del 15/10 al 14/12 sobre lo guardado en Bodega: un pallet de
// Comida pesa 184 a 564 kg (p10–p90), uno de Hogar o Aseo unos 140 kg. Hogar y Aseo se llenan por
// volumen, no por peso. La pantalla muestra las dos estimaciones lado a lado para ver si el
// volumen de verdad le gana al peso, en vez de suponerlo.
//
// POR QUÉ DOS GRUPOS Y NO CUATRO TIPOS. Bodega arma Hogar y Aseo juntos («Hogar-Aseo» es la carga
// más común después de Comida), así que no hay cómo saber cuántos pallets fueron de cada uno. Se
// calibra Comida por un lado y Hogar+Aseo por otro. Chocolate queda FUERA: sale casi siempre en
// bultos CH (2.370 bultos contra 188 pallets en esos dos meses) y se cuenta aparte.
//
// LOS CONTEOS SALEN DE LO GUARDADO EN BODEGA (regla del repositorio): un pallet unido cuenta una
// vez, que es lo que sale del CD. No se recuenta desde Picking.

import { tiendaDeDestino, tipoDeOrigen } from '../../shared/cruceDePesos';

export const GRUPOS = ['comida', 'hogarAseo'] as const;
export type Grupo = typeof GRUPOS[number];

/** Un movimiento de Odoo con su volumen ya sumado por el servidor. */
export interface MovimientoVolumen {
  ref: string;
  /** `origin` — "Abastecimiento Comida 24SPP 29/09/2026". */
  origen: string;
  /** Destino — "24SPP" o "24SPP/Entrada". */
  destino: string;
  /** `total_weight`, kg. */
  kg: number;
  /** Σ cantidad × volumen del producto, en la unidad de volumen de Odoo (m³ por defecto). */
  volumen: number;
  /** Líneas (`stock.move`) del movimiento. */
  lineas: number;
  /** Líneas cuyo producto no tiene volumen cargado en Odoo: su volumen cuenta como 0. */
  lineasSinVolumen: number;
}

/** Una fila guardada por Bodega (despacho_rm / despacho_regiones, fuente bodega_*). */
export interface UnidadBodega {
  cod: string;
  /** "Pallet", "Bulto", "Bulto CH"… */
  tipo: string;
  /** "Comida", "Hogar-Aseo", "Comida-Hogar-Aseo", "Chocolate"… */
  carga: string;
}

/** A qué grupo va un pallet de Bodega según su carga. `mixto` = Comida junto con Hogar o Aseo. */
export function grupoDeCarga(carga: string): Grupo | 'mixto' | 'chocolate' | null {
  const partes = String(carga ?? '').toLowerCase().split(/[-\s,+/]+/).filter(Boolean);
  if (!partes.length) return null;
  const tiene = (p: string) => partes.some(x => x.startsWith(p));
  const comida = tiene('comida');
  const hogarAseo = tiene('hogar') || tiene('aseo');
  if (comida && hogarAseo) return 'mixto';
  if (comida) return 'comida';
  if (hogarAseo) return 'hogarAseo';
  if (tiene('chocolate')) return 'chocolate';
  return null;
}

const ceros = (): Record<Grupo, number> => ({ comida: 0, hogarAseo: 0 });

export interface FilaPrediccion {
  codigo: string;
  kg: Record<Grupo, number>;
  volumen: Record<Grupo, number>;
  lineas: number;
  lineasSinVolumen: number;
  /** Pallets que Bodega guardó, por grupo. Los mixtos solo cuentan en `realTotal`. */
  real: Record<Grupo, number> & { mixto: number };
  /** Pallets reales sin chocolate. */
  realTotal: number;
  palletsChocolate: number;
  bultosChocolate: number;
  /** Odoo trajo movimientos de esta tienda. */
  conOdoo: boolean;
  /** Bodega guardó algo de esta tienda. */
  conBodega: boolean;
}

/**
 * Junta Odoo y Bodega por tienda. Cada movimiento se suma una vez aunque venga repetido (la
 * trampa de 31TLC del 29/09, ver `armarCruce`). Las tiendas salen por código.
 */
export function armarFilas(
  movimientos: MovimientoVolumen[], bodega: UnidadBodega[], codigosValidos: Set<string>,
): FilaPrediccion[] {
  const filas = new Map<string, FilaPrediccion>();
  const fila = (cod: string) => {
    let f = filas.get(cod);
    if (!f) {
      f = {
        codigo: cod, kg: ceros(), volumen: ceros(), lineas: 0, lineasSinVolumen: 0,
        real: { ...ceros(), mixto: 0 }, realTotal: 0, palletsChocolate: 0, bultosChocolate: 0,
        conOdoo: false, conBodega: false,
      };
      filas.set(cod, f);
    }
    return f;
  };

  const vistos = new Set<string>();
  for (const m of movimientos) {
    const tipo = tipoDeOrigen(m.origen);
    const cod = tiendaDeDestino(m.destino, codigosValidos);
    if (!tipo || !cod || tipo === 'chocolate') continue;
    const ref = String(m.ref ?? '').trim();
    if (ref) {
      if (vistos.has(`${cod}|${ref}`)) continue;
      vistos.add(`${cod}|${ref}`);
    }
    const g: Grupo = tipo === 'comida' ? 'comida' : 'hogarAseo';
    const f = fila(cod);
    f.conOdoo = true;
    f.kg[g] += Number(m.kg) || 0;
    f.volumen[g] += Number(m.volumen) || 0;
    f.lineas += Number(m.lineas) || 0;
    f.lineasSinVolumen += Number(m.lineasSinVolumen) || 0;
  }

  for (const u of bodega) {
    const cod = String(u.cod ?? '').trim().toUpperCase();
    if (!codigosValidos.has(cod)) continue;
    const grupo = grupoDeCarga(u.carga);
    const tipo = String(u.tipo ?? '').trim().toLowerCase();
    const f = fila(cod);
    f.conBodega = true;
    if (tipo === 'pallet') {
      if (grupo === 'chocolate') f.palletsChocolate += 1;
      else if (grupo) { f.real[grupo] += 1; f.realTotal += 1; }
    } else if (tipo === 'bulto ch') {
      f.bultosChocolate += 1;
    }
  }

  return [...filas.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, 'es'));
}

/** Cuánto carga un pallet de cada grupo: en volumen y en kilos. */
export interface Capacidad { volumen: Record<Grupo, number>; kg: Record<Grupo, number> }

/**
 * Lo que cargó un pallet de cada grupo en estos datos: Σ volumen ÷ Σ pallets reales del grupo.
 *
 * Solo usa tiendas SIN pallets mixtos y con Odoo y Bodega a la vez: un pallet Comida-Hogar-Aseo no
 * se puede repartir entre los grupos, y una tienda que Bodega no pesó (o que Odoo no trae) daría
 * una capacidad falsa. `null` en el grupo que no tiene con qué medirse.
 */
export function capacidadObservada(filas: FilaPrediccion[]): {
  volumen: Record<Grupo, number | null>; kg: Record<Grupo, number | null>; tiendas: number;
} {
  const vol = ceros(), kg = ceros(), pal = ceros();
  let tiendas = 0;
  for (const f of filas) {
    if (!f.conOdoo || !f.conBodega || f.real.mixto > 0) continue;
    tiendas += 1;
    for (const g of GRUPOS) {
      if (f.real[g] <= 0) continue;
      vol[g] += f.volumen[g]; kg[g] += f.kg[g]; pal[g] += f.real[g];
    }
  }
  const div = (a: number, b: number) => (b > 0 && a > 0 ? a / b : null);
  return {
    volumen: { comida: div(vol.comida, pal.comida), hogarAseo: div(vol.hogarAseo, pal.hogarAseo) },
    kg: { comida: div(kg.comida, pal.comida), hogarAseo: div(kg.hogarAseo, pal.hogarAseo) },
    tiendas,
  };
}

/**
 * Pallets estimados de una tienda: la suma de los grupos, redondeada al entero más cercano, y al
 * menos 1 si hay algo que mandar. Se suman las fracciones ANTES de redondear porque Bodega junta
 * los restos de Comida y de Hogar-Aseo en un mismo pallet mixto.
 */
export function palletsEstimados(cantidad: Record<Grupo, number>, porPallet: Record<Grupo, number>): number {
  let suma = 0;
  for (const g of GRUPOS) {
    if (cantidad[g] > 0 && porPallet[g] > 0) suma += cantidad[g] / porPallet[g];
  }
  if (suma <= 0) return 0;
  return Math.max(1, Math.round(suma));
}

export interface ErrorEstimacion { tiendas: number; errorMedio: number; exactas: number; dentroDeUno: number }

/** Qué tan lejos queda una estimación de lo que Bodega guardó, sobre las tiendas con las dos cosas. */
export function medirError(filas: FilaPrediccion[], estimar: (f: FilaPrediccion) => number): ErrorEstimacion {
  let n = 0, abs = 0, exactas = 0, uno = 0;
  for (const f of filas) {
    if (!f.conOdoo || !f.conBodega || f.realTotal <= 0) continue;
    const d = Math.abs(estimar(f) - f.realTotal);
    n += 1; abs += d;
    if (d === 0) exactas += 1;
    if (d <= 1) uno += 1;
  }
  return { tiendas: n, errorMedio: n ? abs / n : 0, exactas, dentroDeUno: uno };
}

/** % de líneas cuyo producto tiene volumen en Odoo. `null` sin líneas. */
export function coberturaVolumen(filas: FilaPrediccion[]): number | null {
  let lineas = 0, sin = 0;
  for (const f of filas) { lineas += f.lineas; sin += f.lineasSinVolumen; }
  return lineas > 0 ? ((lineas - sin) / lineas) * 100 : null;
}

/**
 * Volumen de un movimiento a partir de sus líneas. `cantidad` va en la unidad del PRODUCTO
 * (`product_qty` de Odoo, no `product_uom_qty`, que va en la unidad de la línea: una caja de 12
 * contada como 1 daría la doceava parte del volumen sin ningún aviso).
 */
export function volumenDeLineas(
  lineas: Array<{ productoId: number | null; cantidad: number }>,
  volumenDe: Map<number, number>,
): { volumen: number; lineas: number; lineasSinVolumen: number } {
  let volumen = 0, sin = 0;
  for (const l of lineas) {
    const v = l.productoId == null ? 0 : (volumenDe.get(l.productoId) ?? 0);
    const q = Number(l.cantidad) || 0;
    if (v > 0) volumen += v * Math.max(0, q);
    else sin += 1;
  }
  return { volumen, lineas: lineas.length, lineasSinVolumen: sin };
}
