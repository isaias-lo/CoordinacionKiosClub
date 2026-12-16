// Lo que lleva cada tienda, unidad por unidad, para la lupa del tablero de Despacho (15 dic 2026).
//
// Isaias pidió que en cada tienda se pueda ver «el detalle de lo que lleva: pallet de qué tipo, y
// qué bulto si es hogar (con su nombre del producto si fue registrado con código de barra) o si es
// web, o chocolate».
//
// ── DE DÓNDE SALE ───────────────────────────────────────────────────────────────────────────────
//
// De lo GUARDADO en Bodega (CLAUDE.md: «Los conteos salen de lo GUARDADO en Bodega, no de
// Picking»). Es el estado de cada espejo en `shared_session_state`, que es lo único que tiene el
// nombre del producto escaneado, el contenido por unidad, el pallet web y lo juntado:
//   - RM/Costa (`santiago`): `items[cod]`, con el ENVASE en `tipo` ('Pallet') y el contenido en
//     `contenido` ('Hogar-Aseo').
//   - Nacional (`regiones`): `dispatch[nombre]`, con el envase en `pkg` ('pallet', 'box') y el
//     CONTENIDO en `tipo` ('hogar'). La llave es el nombre de la tienda, no el código.
// Lo que Picking ya imprimió y Bodega todavía no guarda va aparte, como «en Picking, sin guardar»:
// es un anticipo, no carga.
//
// Solo para mirar: nada de esto entra a la capacidad del camión, al registro ni al manifiesto.

import { nombreContenido } from '../../shared/contenidoCarga';
import { etiquetaAgregado } from '../../shared/adquisicion';
import { esSinPesar } from '../../shared/sinPesar';
import type { Juntado } from '../../shared/juntados';

export type ClaseUnidad = 'pallet' | 'bulto' | 'chocolate' | 'contenedor' | 'agregado';

export interface UnidadDetalle {
  clase: ClaseUnidad;
  /** «P1», «1B», «CH2». */
  etiqueta: string;
  /** «Comida · Hogar», o la etiqueta del agregado («Adquisición», «Web / retiro»). */
  contenido: string;
  /** Kilos netos; 0 si no tiene. */
  peso: number;
  /** Está esperando que alguien la pese. */
  sinPesar: boolean;
  /** Pallet web: sale sin pesar a propósito. */
  web: boolean;
  /** Nombre del producto si el bulto se pesó escaneando su código de barras. */
  producto?: string;
  /** «+2 CH · +1 B · 3 pallets unidos», si se le juntó algo. */
  dentro?: string;
  pickingSlotId?: number;
}

/** Una unidad que Picking ya tiene y Bodega todavía no guardó. */
export interface UnidadSinGuardar {
  clase: ClaseUnidad;
  /** «Pallet», «Caja negra», «Web / retiro»… */
  texto: string;
  contenido?: string;
}

export interface DetalleTienda {
  unidades: UnidadDetalle[];
  sinGuardar: UnidadSinGuardar[];
}

/** Ítem guardado de cualquiera de los dos espejos. Se aceptan los dos nombres de cada campo. */
export interface ItemBodega {
  tipo?: string | null;
  pkg?: string | null;
  contenido?: string | null;
  orden?: string | null;
  peso?: number | null;
  palletWeb?: boolean | null;
  producto?: string | null;
  pickingSlotId?: number | null;
  unidos?: number | null;
  juntado?: Juntado | null;
}

/** Fila de `/api/picking-pallets?date=` (solo activas). */
export interface FilaPickingDetalle {
  id?: number | null;
  store_cod?: string | null;
  tipo?: string | null;
  contenido?: string | null;
}

const ORDEN_CLASE: Record<ClaseUnidad, number> = { pallet: 0, contenedor: 1, bulto: 2, chocolate: 3, agregado: 4 };

/** El envase, venga de `tipo` (RM/Costa) o de `pkg` (Nacional). */
function claseDe(envase: string): ClaseUnidad | null {
  const e = envase.trim().toLowerCase();
  if (etiquetaAgregado(e)) return 'agregado';
  if (e === 'pallet') return 'pallet';
  if (e === 'bulto' || e === 'box') return 'bulto';
  if (e === 'chocolate') return 'chocolate';
  if (e === 'contenedor') return 'contenedor';
  return null;
}

function textoDentro(item: ItemBodega): string | undefined {
  const j = item.juntado;
  const partes: string[] = [];
  const unidos = Math.max(j?.partes?.length ?? 0, (item.unidos ?? 0) > 0 ? (item.unidos ?? 0) + 1 : 0);
  if (unidos > 1) partes.push(`${unidos} unidos`);
  if ((j?.CH ?? 0) > 0) partes.push(`+${j!.CH} CH`);
  if ((j?.B ?? 0) > 0) partes.push(`+${j!.B} B`);
  return partes.length ? partes.join(' · ') : undefined;
}

/**
 * Una unidad guardada, de cualquiera de los dos espejos, o `null` si no se reconoce el envase.
 * `espejo` dice dónde está el envase: en RM/Costa es `tipo`; en Nacional, `pkg`.
 */
export function unidadDeItem(item: ItemBodega, espejo: 'santiago' | 'regiones'): UnidadDetalle | null {
  const envase = espejo === 'santiago' ? item.tipo : item.pkg;
  const clase = claseDe(String(envase ?? ''));
  if (!clase) return null;
  const contenidoCrudo = espejo === 'santiago' ? item.contenido : item.tipo;
  const contenido = clase === 'agregado'
    ? (etiquetaAgregado(envase) ?? '')
    : clase === 'chocolate' ? 'Chocolate' : nombreContenido(String(contenidoCrudo ?? ''));
  const producto = item.producto?.trim() || undefined;
  const web = item.palletWeb === true;
  return {
    clase,
    etiqueta: String(item.orden ?? '').trim(),
    contenido,
    peso: Number(item.peso) > 0 ? Number(item.peso) : 0,
    sinPesar: esSinPesar({ peso: item.peso, tipo: envase, pkg: envase, palletWeb: item.palletWeb }),
    web,
    ...(producto ? { producto } : {}),
    ...(textoDentro(item) ? { dentro: textoDentro(item) } : {}),
    ...(item.pickingSlotId ? { pickingSlotId: item.pickingSlotId } : {}),
  };
}

function claseDePicking(tipo: string): { clase: ClaseUnidad; texto: string } | null {
  switch (tipo.trim().toUpperCase()) {
    case 'P':  return { clase: 'pallet', texto: 'Pallet' };
    case 'B':  return { clase: 'bulto', texto: 'Bulto' };
    case 'CH': return { clase: 'chocolate', texto: 'Chocolate' };
    case 'C':  return { clase: 'contenedor', texto: 'Contenedor' };
    case 'CC': return { clase: 'bulto', texto: 'Caja cartón' };
    case 'CN': return { clase: 'bulto', texto: 'Caja negra' };
    case 'A':  return { clase: 'agregado', texto: 'Adquisición' };
    case 'W':  return { clase: 'agregado', texto: 'Web / retiro' };
    default:   return null;
  }
}

/** Ordena pallets, contenedores, bultos, chocolates y agregados; dentro de cada uno por número. */
export function ordenarUnidades(us: UnidadDetalle[]): UnidadDetalle[] {
  const num = (e: string) => Number(e.replace(/\D/g, '')) || 0;
  return [...us].sort((a, b) =>
    ORDEN_CLASE[a.clase] - ORDEN_CLASE[b.clase] || num(a.etiqueta) - num(b.etiqueta) || a.etiqueta.localeCompare(b.etiqueta));
}

function arreglos(obj: unknown): [string, ItemBodega[]][] {
  if (!obj || typeof obj !== 'object') return [];
  return Object.entries(obj as Record<string, unknown>)
    .filter((e): e is [string, ItemBodega[]] => Array.isArray(e[1]));
}

/**
 * El detalle de todas las tiendas del día.
 *
 * @param santiago  `state` de la fila `santiago` (o null).
 * @param regiones  `state` de la fila `regiones` (o null).
 * @param picking   filas activas de Picking del mismo día.
 * @param norm      normalizador de códigos del Enrutador, para que la llave calce con el tablero.
 * @param codDeNombre  código de una tienda de Nacional por su nombre (la llave de `dispatch`).
 */
export function detallesPorTienda(args: {
  santiago: unknown;
  regiones: unknown;
  picking: FilaPickingDetalle[];
  norm: (cod: string) => string;
  codDeNombre: (nombre: string) => string | undefined;
}): Record<string, DetalleTienda> {
  const { santiago, regiones, picking, norm, codDeNombre } = args;
  const out: Record<string, DetalleTienda> = {};
  const de = (cod: string) => (out[cod] ??= { unidades: [], sinGuardar: [] });
  const guardados = new Set<number>();

  // Nacional: la llave es el nombre. El código sale del slot de Picking de cualquiera de sus
  // unidades (es el dato más firme) y, si no hay, del catálogo.
  const codDeSlot = new Map<number, string>();
  for (const f of picking) if (f.id && f.store_cod) codDeSlot.set(f.id, f.store_cod);

  const agregar = (cod: string, items: ItemBodega[], espejo: 'santiago' | 'regiones') => {
    const d = de(norm(cod));
    for (const it of items) {
      if (it?.pickingSlotId) guardados.add(it.pickingSlotId);
      const u = unidadDeItem(it, espejo);
      if (u) d.unidades.push(u);
    }
  };

  const s = (santiago as { items?: unknown } | null)?.items;
  for (const [cod, items] of arreglos(s)) agregar(cod, items, 'santiago');

  const r = (regiones as { dispatch?: unknown } | null)?.dispatch;
  for (const [nombre, items] of arreglos(r)) {
    const porSlot = items.map(i => (i?.pickingSlotId ? codDeSlot.get(i.pickingSlotId) : undefined)).find(Boolean);
    const cod = porSlot ?? codDeNombre(nombre);
    if (cod) agregar(cod, items, 'regiones');
  }

  for (const f of picking) {
    if (!f.store_cod || (f.id && guardados.has(f.id))) continue;
    const c = claseDePicking(String(f.tipo ?? ''));
    if (!c) continue;
    const contenido = c.clase === 'pallet' || c.clase === 'contenedor' || (c.clase === 'bulto' && c.texto === 'Bulto')
      ? (f.contenido ? nombreContenido(f.contenido) : undefined)
      : undefined;
    de(norm(f.store_cod)).sinGuardar.push({ clase: c.clase, texto: c.texto, ...(contenido ? { contenido } : {}) });
  }

  for (const d of Object.values(out)) {
    d.unidades = ordenarUnidades(d.unidades);
    d.sinGuardar.sort((a, b) => ORDEN_CLASE[a.clase] - ORDEN_CLASE[b.clase]);
  }
  return out;
}

/** Totales para la cabecera del panel: «3 P · 2 B · 4 CH · 1 C». */
export function resumenDetalle(d: DetalleTienda): { clase: ClaseUnidad; n: number }[] {
  const n: Record<ClaseUnidad, number> = { pallet: 0, contenedor: 0, bulto: 0, chocolate: 0, agregado: 0 };
  for (const u of d.unidades) n[u.clase] += 1;
  return (Object.keys(ORDEN_CLASE) as ClaseUnidad[]).filter(c => n[c] > 0).map(c => ({ clase: c, n: n[c] }));
}
