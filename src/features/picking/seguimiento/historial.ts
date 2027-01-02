// Historial del día: cuentas de impresiones y etiquetas. Módulo puro.

import type { PrintRecord, PalletSlot, PickerGroup } from '../picking-types';
import { TIPO_LABEL } from '../picking-utils';

/** Las cajas (chocolate y congelados) se cuentan juntas, como en el diseño: «12 P · 4 B · 3 cajas». */
const ES_CAJA = new Set(['CH', 'CC', 'CN']);

export interface Conteo { P: number; B: number; cajas: number }

export const CONTEO_VACIO: Conteo = { P: 0, B: 0, cajas: 0 };

/**
 * La única cuenta de unidades del Historial: la usan el escritorio, el teléfono y la hoja impresa.
 * El contenedor suma como pallet (CLAUDE.md, «Los conteos salen de lo GUARDADO en Bodega») y las cajas
 * van aparte. Antes del 31/12/2026 el teléfono y la hoja contaban solo los `P` y los `B`: con un
 * pallet, un contenedor y una caja decían «1 P», y el escritorio «2 P · 1 caja».
 */
export function contar(slots: PalletSlot[]): Conteo {
  const c = { ...CONTEO_VACIO };
  for (const s of slots) {
    const t = s.tipo || 'P';
    if (t === 'B') c.B++;
    else if (ES_CAJA.has(t)) c.cajas++;
    else c.P++;
  }
  return c;
}

export function textoConteo(c: Conteo): string {
  const partes: string[] = [];
  if (c.P) partes.push(`${c.P} P`);
  if (c.B) partes.push(`${c.B} B`);
  if (c.cajas) partes.push(`${c.cajas} ${c.cajas === 1 ? 'caja' : 'cajas'}`);
  return partes.join(' · ');
}

/** Lo que se imprimió de un encargado: cuántas unidades y de qué tipos. */
export function unidadesImpresas(r: PrintRecord, porClave: Record<string, PalletSlot[]>): { conteo: Conteo; tipos: string[] } {
  const slots = porClave[r.state_key] ?? [];
  // Sin unidades guardadas queda el tipo que se anotó al imprimir.
  return { conteo: contar(slots), tipos: slots.length ? [...new Set(slots.map(s => s.tipo || 'P'))] : [r.tipo] };
}

/** «Pallet + Contenedor», para la hoja impresa. */
export function textoTipos(tipos: string[]): string {
  return tipos.map(t => TIPO_LABEL[t] ?? t).join(' + ');
}

export function slotsPorClave(slots: PalletSlot[]): Record<string, PalletSlot[]> {
  const m: Record<string, PalletSlot[]> = {};
  for (const s of slots) (m[s.state_key] ??= []).push(s);
  return m;
}

const NOMBRE_CONTENIDO: Record<string, string> = {
  comida: 'Comida', aseo: 'Aseo', hogar: 'Hogar', chocolate: 'Chocolates', chocolates: 'Chocolates', congelados: 'Congelados',
};

/** Contenido de lo impreso: las categorías de Odoo si están (hoy) o lo que dicen los pallets. */
export function contenidoDe(stateKey: string, grupos: PickerGroup[], slots: PalletSlot[]): string[] {
  const g = grupos.find(x => x.stateKey === stateKey);
  const deOdoo = g ? [...new Set(g.operations.flatMap(o => o.categories))].filter(Boolean) : [];
  if (deOdoo.length) return deOdoo;
  const s = new Set<string>();
  for (const p of slots) {
    for (const parte of String(p.contenido ?? '').split(/[-,\s]+/)) {
      const n = NOMBRE_CONTENIDO[parte.toLowerCase()];
      if (n) s.add(n);
    }
  }
  return [...s];
}

export interface ResumenHistorial {
  /** Encargados impresos: la base guarda UNA fila por encargado y día, no una por impresión. */
  impresiones: number;
  etiquetas: Conteo;
  /** Las veces de más: uno impreso cinco veces son cuatro reimpresiones. */
  reimpresiones: number;
  porTienda: { cod: string; conteo: Conteo; impresiones: number }[];
}

export function resumenHistorial(records: PrintRecord[], porClave: Record<string, PalletSlot[]>): ResumenHistorial {
  const etiquetas = { ...CONTEO_VACIO };
  const tiendas = new Map<string, { conteo: Conteo; impresiones: number }>();
  const contadas = new Set<string>();
  for (const r of records) {
    const cod = r.state_key.split('__')[0];
    const t = tiendas.get(cod) ?? { conteo: { ...CONTEO_VACIO }, impresiones: 0 };
    t.impresiones++;
    // Un encargado impreso dos veces tiene las mismas etiquetas: se cuentan una vez.
    if (!contadas.has(r.state_key)) {
      contadas.add(r.state_key);
      const c = contar(porClave[r.state_key] ?? []);
      for (const k of ['P', 'B', 'cajas'] as const) { t.conteo[k] += c[k]; etiquetas[k] += c[k]; }
    }
    tiendas.set(cod, t);
  }
  return {
    impresiones: records.length,
    etiquetas,
    // `print_count` es cuántas veces salió esa fila. Contar las filas con más de una decía
    // «Reimpresiones 1» de un encargado impreso cinco veces (31/12/2026).
    reimpresiones: records.reduce((n, r) => n + Math.max(0, (r.print_count ?? 1) - 1), 0),
    porTienda: [...tiendas.entries()].map(([cod, v]) => ({ cod, ...v })),
  };
}

export function totalConteo(c: Conteo): number {
  return c.P + c.B + c.cajas;
}
