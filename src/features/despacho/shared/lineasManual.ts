// Las líneas del Manual de Bodega —una por tienda— desde `despacho_sesion`. Módulo puro.
//
// Vivía dentro de `CalManualSheet`. Salió de ahí el 19/12/2026 para que el Reporte del día de la
// Planilla arme EXACTAMENTE las mismas líneas que Bodega: «Copiar tiendas por tipo» en el Reporte
// y «Copiar todo» en Bodega › Manual / Calendario tienen que pegar el mismo texto. Ver
// `tiendasPorTipo.ts`.

import type { SesionRow } from '@/lib/despachoSesion';
import { getTiendaSantiagoByCod } from '@/features/despacho/santiago/data/tiendasSantiago';
import { combinarFilas } from '@/features/despacho/rutas/utils/conteosPorFuente';
import { filasParaManual, type ManualGrupo, type ManualLine } from './manualText';

/** Fila de despacho_sesion (data global del día) → línea del Manual, con su grupo. */
export function rowToLine(r: SesionRow): ManualLine {
  const cod = r.tienda_cod;
  const g: ManualGrupo = r.fuente === 'regiones'
    ? 'fal'
    : (getTiendaSantiagoByCod(cod)?.region === 'VR' ? 'costa' : 'rm');
  return { cod, g, p: r.pallets, b: r.bultos, c: r.contenedores, ch: r.chocolates ?? 0 };
}

/**
 * Una línea por tienda, ordenadas por código.
 *
 * Una tienda puede tener una fila por espejo ('santiago' y 'regiones'): indexar solo por código
 * hacía que una pisara a la otra y faltaran pallets/bultos. Igual que el Enrutador, se combinan
 * por tienda (máximo por campo, `combinarFilas`). Congelados no entra: ver `filasParaManual`.
 *
 * `encima` son las filas de la pantalla abierta en Bodega: reemplazan SOLO la fila de su propio
 * espejo, para que lo recién cargado se vea sin esperar a la base.
 *
 * El orden por código es para que dos copias del mismo día salgan iguales: antes dependía del
 * orden en que la base devolvía las filas.
 */
export function lineasDeSesion(filas: readonly SesionRow[], encima: readonly SesionRow[] = []): ManualLine[] {
  const porTienda = new Map<string, Map<string, SesionRow>>();
  const poner = (r: SesionRow) => {
    const m = porTienda.get(r.tienda_cod) ?? new Map<string, SesionRow>();
    m.set(String(r.fuente ?? ''), r);
    porTienda.set(r.tienda_cod, m);
  };
  for (const r of filasParaManual([...filas])) poner(r);
  for (const r of encima) poner(r);
  const out: ManualLine[] = [];
  for (const m of porTienda.values()) {
    const fila = combinarFilas(m.values());
    if (fila) out.push(rowToLine(fila));
  }
  return out.sort((a, b) => a.cod.localeCompare(b.cod));
}
