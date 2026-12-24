// Las tandas «no validadas a tiempo»: las que estuvieron abiertas más que el tope. Módulo puro.
//
// ── PARA QUÉ (24/12/2026) ─────────────────────────────────────────────────────────────────────
//
// Pedido del coordinador sobre la revisión de Estadísticas: ver quién se olvidó de validar y cuántas
// veces, sin que ese tiempo le ensucie la productividad. Una tanda abierta más de 7 h suma sus SKU y
// unidades, pero no su tiempo (`tandasDeTrabajo.ts`), y además queda en esta lista con la persona, la
// cuenta, el área, la tienda, cuándo se asignó y cuándo se validó, cuánto quedó abierta y si quedó de
// un día para otro.
//
// Sus SKU y unidades se cargan al día de VALIDACIÓN, como todo Estadísticas y como Odoo (decidido el
// mismo día). Por eso la lista lleva las dos fechas: se ve que el trabajo fue el día anterior.
//
// Los pedidos sin tanda no entran: Estadísticas pide a Odoo solo los que tienen tanda.

import { fechaChileDe } from '@/lib/fechaChile';
import type { Especialidad } from './especialidad';
import type { OperacionCruda } from './rendimiento';
import { lapsosDeTandas, minutosDeLapso, TOPE_TANDA_MINUTOS } from './tandasDeTrabajo';

export interface TandaNoValidada {
  /** El nombre de la tanda en Odoo (`BATCH/DT/77842`). */
  tanda: string;
  /** Las cuentas de Odoo de sus pedidos. Casi siempre una. */
  cuentas: string[];
  /** Las personas a las que se cargaron sus pedidos, o la cuenta si no se supo quién. */
  personas: string[];
  /** Seco, chocolates o congelados. `null` si sus pedidos dijeran cosas distintas (no pasa: ver `especialidad.ts`). */
  especialidad: Especialidad | null;
  /** Los códigos de tienda de sus pedidos. */
  tiendas: string[];
  /** Cuándo se asignó (la más temprana) y cuándo se validó (la más tardía), en ISO UTC. */
  asignada: string;
  validada: string;
  /** Cuánto quedó abierta, en minutos truncados como el reloj. */
  minutos: number;
  /** Se asignó un día de Chile y se validó otro. */
  cruzaDia: boolean;
  /** SKU y unidades de sus pedidos, con el peso de cada parte: un pedido repartido cuenta una vez. */
  sku: number;
  unidades: number;
}

const unDecimal = (n: number) => Math.round(n * 10) / 10;

/** Las tandas que pasaron el tope, de la más vieja a la más nueva. */
export function tandasNoValidadasATiempo(
  ops: readonly OperacionCruda[], topeMinutos = TOPE_TANDA_MINUTOS,
): TandaNoValidada[] {
  const lapsos = lapsosDeTandas(ops);
  const porTanda = new Map<string, OperacionCruda[]>();
  for (const o of ops) {
    const t = (o.tanda ?? '').trim();
    const lapso = t ? lapsos.get(t) : undefined;
    if (!lapso || minutosDeLapso(lapso) <= topeMinutos) continue;
    const lista = porTanda.get(t) ?? [];
    lista.push(o);
    porTanda.set(t, lista);
  }
  const out: TandaNoValidada[] = [];
  for (const [tanda, lista] of porTanda) {
    const lapso = lapsos.get(tanda)!;
    const especialidades = new Set(lista.map(o => o.especialidad).filter((e): e is Especialidad => !!e));
    out.push({
      tanda,
      cuentas: [...new Set(lista.map(o => o.userName).filter(Boolean))].sort(),
      personas: [...new Set(lista.map(o => (o.persona ?? '').trim() || o.userName).filter(Boolean))].sort(),
      especialidad: especialidades.size === 1 ? [...especialidades][0] : null,
      tiendas: [...new Set(lista.map(o => (o.cod ?? '').trim()).filter(Boolean))].sort(),
      asignada: new Date(lapso.desde).toISOString(),
      validada: new Date(lapso.hasta).toISOString(),
      minutos: minutosDeLapso(lapso),
      cruzaDia: fechaChileDe(lapso.desde) !== fechaChileDe(lapso.hasta),
      sku: unDecimal(lista.reduce((s, o) => s + o.lines * (o.peso ?? 1), 0)),
      unidades: unDecimal(lista.reduce((s, o) => s + o.units * (o.peso ?? 1), 0)),
    });
  }
  return out.sort((a, b) => a.asignada.localeCompare(b.asignada));
}
