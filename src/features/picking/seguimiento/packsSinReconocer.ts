// Los packs que la hoja del bono no reconoce, para la tarjeta de «Revisión». Módulo puro.
//
// Maqueta aprobada el 30/12/2026 (https://claude.ai/artifact/TVZJA2R2Kg25N3RuGoohmZ). La hoja reconoce un pack por
// la letra final del código interno del producto pack: P (pack) o M (master), ver `tipoDePack`. Uno con otro código
// —o sin código— cuenta de a una unidad. El 30/12, el de Chupa Chups (FCARCHP051, termina en número) sumó 68.019
// unidades de más en diciembre.
//
// La lista se arma sola desde la lista de materiales de Odoo, la misma de `unidadesComoLaHoja.ts`:
//   1. Listas de un componente que juntan más de una unidad (`packsDeListas`): son packs.
//   2. El código del producto pack no termina en P ni en M, o no tiene.
//   3. Fuera las porciones de Skoop: el código del suelto lleva «SKP» (FCHOM&MSKP021). No son cajas: eran 16.
//   4. «Sin efecto» si el suelto ya tiene otro pack bien codificado del mismo tamaño: el error no cambia el conteo
//      (Mtn Dew, que ya tiene su 12 con P).
// Cuánto se movió y cuánto se contó de más en el período sale de las mismas líneas con que Estadísticas cuenta las
// unidades como la hoja (`usoDePacks` en `picking_stats_range`).

import {
  tipoDePack, unidadesDeLinea, type LineaMovida, type PackDeProducto, type TablaDePacks, type TamanosPorProducto,
} from './unidadesComoLaHoja';

export interface PackSinReconocer {
  /** El producto suelto (el componente de la lista). */
  productoId: number;
  n: number;
  codigoPack: string | null;
  nombrePack: string;
  codigoSuelto: string | null;
  /** Qué tiene mal el código, dicho corto: «sin código», «termina en número», «el código es «x»». */
  motivo: string;
  /** El suelto ya tiene un pack del mismo tamaño que la hoja sí reconoce. */
  sinEfecto: boolean;
  /** El último movimiento de Picking validado del suelto, ISO; `null` si nunca. */
  ultimaVez: string | null;
}

/** Lo del período: movimientos, unidades de Odoo y las que la hoja contó de más. */
export interface UsoDelPack {
  movs: number;
  unidades: number;
  deMas: number;
}

export type EstadoDelPack = 'uno' | 'ok' | 'quieto';

/**
 * Por suelto de un pack que la hoja no reconoce: movimientos, unidades de Odoo y cuántas contó la hoja de más, con las
 * MISMAS líneas con que `picking_stats_range` cuenta las unidades como la hoja. «De más» es lo de la hoja menos lo
 * que contaría con todos los packs reconocidos.
 */
export function usoDePacksSinReconocer(
  packs: readonly PackDeProducto[], lineas: readonly LineaMovida[], tabla: TablaDePacks,
): Record<string, UsoDelPack> {
  const sueltos = new Set(packs.filter(p => tipoDePack(p.codigoPack) === null).map(p => p.productoId));
  const acc = new Map<number, { movs: Set<number>; unidades: number; deMas: number }>();
  for (const l of lineas) {
    if (!sueltos.has(l.product_id)) continue;
    const a = acc.get(l.product_id) ?? { movs: new Set<number>(), unidades: 0, deMas: 0 };
    a.movs.add(l.picking_id);
    a.unidades += l.quantity;
    a.deMas += unidadesDeLinea(l.quantity, tabla.comoLaHoja.get(l.product_id) ?? [])
      - unidadesDeLinea(l.quantity, tabla.todos.get(l.product_id) ?? []);
    acc.set(l.product_id, a);
  }
  const out: Record<string, UsoDelPack> = {};
  for (const [id, a] of acc) out[String(id)] = { movs: a.movs.size, unidades: Math.round(a.unidades), deMas: Math.round(a.deMas) };
  return out;
}

/** Qué tiene mal el código del producto pack. */
export function motivoDelCodigo(codigo: string | null): string {
  const c = (codigo ?? '').trim();
  if (!c) return 'sin código';
  const ultima = c.slice(-1);
  if (/\d/.test(ultima)) return 'termina en número';
  if (c.length <= 2 || !/\d/.test(c)) return `el código es «${c}»`;
  return `termina en «${ultima}»`;
}

/** Las porciones de Skoop no son cajas: su suelto lleva «SKP». */
export const esSkoop = (codigoSuelto: string | null) => /SKP/i.test(codigoSuelto ?? '');

/**
 * Los packs de la lista de materiales que la hoja no reconoce, con lo que hace falta para mostrarlos.
 * `info` trae código y nombre de cada producto (suelto) y `plantillas` los de cada producto pack.
 */
export function packsParaRevisar(
  packs: readonly PackDeProducto[],
  info: ReadonlyMap<number, { codigo: string | null; nombre: string }>,
  plantillas: ReadonlyMap<number, { codigo: string | null; nombre: string }>,
  comoLaHoja: TamanosPorProducto,
  ultimaVez: ReadonlyMap<number, string>,
): PackSinReconocer[] {
  const out: PackSinReconocer[] = [];
  for (const p of packs) {
    if (tipoDePack(p.codigoPack) !== null) continue;
    const suelto = info.get(p.productoId);
    const codigoSuelto = suelto?.codigo ?? null;
    if (esSkoop(codigoSuelto)) continue;
    const pack = typeof p.plantilla === 'number' ? plantillas.get(p.plantilla) : undefined;
    out.push({
      productoId: p.productoId, n: p.n, codigoPack: p.codigoPack, codigoSuelto,
      nombrePack: pack?.nombre || suelto?.nombre || `Producto ${p.productoId}`,
      motivo: motivoDelCodigo(p.codigoPack),
      sinEfecto: (comoLaHoja.get(p.productoId) ?? []).includes(p.n),
      ultimaVez: ultimaVez.get(p.productoId) ?? null,
    });
  }
  return out;
}

export function estadoDelPack(p: PackSinReconocer, uso: UsoDelPack | undefined): EstadoDelPack {
  if (p.sinEfecto) return 'ok';
  return uso && uso.movs > 0 ? 'uno' : 'quieto';
}

/** Primero los que más contaron de más; después los sin efecto; al final los quietos, por nombre. */
export function ordenarPacks(
  lista: readonly PackSinReconocer[], uso: ReadonlyMap<number, UsoDelPack>,
): PackSinReconocer[] {
  const peso = { uno: 0, ok: 1, quieto: 2 } as const;
  return [...lista].sort((a, b) =>
    peso[estadoDelPack(a, uso.get(a.productoId))] - peso[estadoDelPack(b, uso.get(b.productoId))]
    || (uso.get(b.productoId)?.deMas ?? 0) - (uso.get(a.productoId)?.deMas ?? 0)
    || a.nombrePack.localeCompare(b.nombrePack));
}

const fechaCorta = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const mil = (n: number) => Math.round(n).toLocaleString('es-CL');

/**
 * El texto de «Copiar lista»: para mandárselo a quien corrige los productos en Odoo. Por pack, el código y el
 * nombre, de cuántas unidades es y de qué suelto, qué tiene mal y cuánto se contó de más.
 */
export function textoParaCopiar(
  lista: readonly PackSinReconocer[], uso: ReadonlyMap<number, UsoDelPack>, periodo: string, hoy: string,
): string {
  const ordenados = ordenarPacks(lista, uso);
  const lineas = [
    'Packs con el código mal escrito en Odoo (la hoja del bono no los reconoce como pack)',
    `Revisado el ${fechaCorta(hoy)}, movimientos de ${periodo}. Arreglo: un código interno que termine en P (pack) `
      + 'o M (master) en el producto pack.',
    '',
  ];
  const conEfecto = ordenados.filter(p => !p.sinEfecto);
  conEfecto.forEach((p, i) => {
    const u = uso.get(p.productoId);
    const mov = u && u.movs > 0
      ? `${u.movs} movimientos en el período, ${mil(u.deMas)} u de más`
      : `sin movimiento en el período${p.ultimaVez ? `; el último, el ${fechaCorta(p.ultimaVez)}` : ''}`;
    lineas.push(`${i + 1}. ${p.codigoPack ?? 'SIN CÓDIGO'} — ${p.nombrePack} — pack de ${p.n} de `
      + `${p.codigoSuelto ?? '(suelto sin código)'} — ${p.motivo} — ${mov}`);
  });
  const sin = ordenados.filter(p => p.sinEfecto);
  if (sin.length > 0) {
    lineas.push('', 'Sin efecto en el conteo, pero conviene corregirlo igual:');
    for (const p of sin) lineas.push(`· ${p.codigoPack ?? 'SIN CÓDIGO'} — ${p.nombrePack} — el suelto ya tiene un pack de ${p.n} que sí se reconoce`);
  }
  return lineas.join('\n');
}
