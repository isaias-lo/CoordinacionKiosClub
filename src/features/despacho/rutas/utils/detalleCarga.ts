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
// ── DÍAS PASADOS Y 2ª VUELTA (16 dic 2026) ─────────────────────────────────────────────────────
//
// Isaias: «me sale en la lupa productos sin peso "en picking", lo que es de segunda vuelta». La 2ª
// vuelta mira el día de ORIGEN, y el estado de Bodega de un día pasado se descarta: el 16 dic las
// filas `santiago` del 12, 14 y 15 quedaron en `{_handled}`. Sin nada guardado, todo lo de Picking
// caía en «sin guardar», sin peso. Pero lo guardado sí quedó en el REGISTRO (`despacho_rm` /
// `despacho_regiones`, por `fecha_armado`), unidad por unidad y con su peso. Así que, para una
// tienda sin nada en el estado de Bodega, las unidades salen del registro (`unidadesDeRegistro`).
// El registro no tiene el nombre del producto escaneado: eso solo vive en el estado del día.
// Además, Congelados (CC/CN) no va en este tablero de seco, y lo de Picking lleva su peso si lo tiene.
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
  /** Kilos que Picking ya anotó, si los tiene. */
  peso?: number;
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
  peso_kg?: number | string | null;
}

/** Fila del registro de despacho (`despacho_rm` / `despacho_regiones`) de seco. */
export interface FilaRegistroDetalle {
  cod?: string | null;
  /** 'Pallet', 'Bulto', 'Bulto CH', 'Web / retiro', 'Adquisición'. */
  tipo?: string | null;
  /** 'Comida', 'Hogar-Aseo', 'Chocolate'; vacío en un pallet web. */
  carga?: string | null;
  peso_kg?: number | string | null;
  /** «P1», «B2», «CH3». */
  n_pallet_bulto?: string | null;
  picking_slot_id?: number | string | null;
  created_at?: string | null;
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

/**
 * Las unidades de UNA tienda según el registro. Una misma unidad puede estar dos veces (se volvió a
 * registrar con otra `fecha`, p. ej. 02SCL del 12 dic): queda la última por número.
 */
export function unidadesDeRegistro(filas: FilaRegistroDetalle[]): UnidadDetalle[] {
  const porNumero = new Map<string, FilaRegistroDetalle>();
  for (const f of filas) {
    const n = String(f.n_pallet_bulto ?? '').trim();
    const llave = n || `#${porNumero.size}`;
    const antes = porNumero.get(llave);
    if (!antes || String(f.created_at ?? '') >= String(antes.created_at ?? '')) porNumero.set(llave, f);
  }
  const out: UnidadDetalle[] = [];
  for (const f of porNumero.values()) {
    const tipo = String(f.tipo ?? '').trim();
    const t = tipo.toLowerCase();
    const agregado = etiquetaAgregado(tipo);
    const clase: ClaseUnidad | null = agregado ? 'agregado'
      : t === 'pallet' ? 'pallet'
      : t === 'bulto ch' || t === 'chocolate' ? 'chocolate'
      : t === 'bulto' ? 'bulto'
      : t === 'contenedor' ? 'contenedor'
      : null;
    if (!clase) continue;
    const carga = String(f.carga ?? '').trim();
    const web = clase === 'pallet' && !carga;
    const peso = Number(f.peso_kg) > 0 ? Number(f.peso_kg) : 0;
    const slot = Number(f.picking_slot_id) || 0;
    out.push({
      clase,
      etiqueta: String(f.n_pallet_bulto ?? '').trim(),
      contenido: agregado ?? (clase === 'chocolate' ? 'Chocolate' : web ? 'Web' : nombreContenido(carga)),
      peso,
      sinPesar: clase !== 'agregado' && !web && peso <= 0,
      web,
      ...(slot ? { pickingSlotId: slot } : {}),
    });
  }
  return ordenarUnidades(out);
}

/** Cajas de Congelados: van en su propio tablero, no en el de seco. */
const TIPOS_CONGELADO = new Set(['CC', 'CN']);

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
  /** Registro de seco del mismo día de armado: respaldo para tiendas sin estado de Bodega. */
  registro?: FilaRegistroDetalle[];
  norm: (cod: string) => string;
  codDeNombre: (nombre: string) => string | undefined;
}): Record<string, DetalleTienda> {
  const { santiago, regiones, picking, registro = [], norm, codDeNombre } = args;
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

  // Tiendas que el estado de Bodega ya no tiene (día pasado): lo que quedó en el registro.
  const registroPorTienda = new Map<string, FilaRegistroDetalle[]>();
  for (const f of registro) {
    if (!f.cod) continue;
    const cod = norm(f.cod);
    const l = registroPorTienda.get(cod);
    if (l) l.push(f); else registroPorTienda.set(cod, [f]);
  }
  for (const [cod, filas] of registroPorTienda) {
    if (out[cod]?.unidades.length) continue;
    const d = de(cod);
    for (const u of unidadesDeRegistro(filas)) {
      if (u.pickingSlotId) guardados.add(u.pickingSlotId);
      d.unidades.push(u);
    }
  }

  for (const f of picking) {
    if (!f.store_cod || (f.id && guardados.has(f.id))) continue;
    if (TIPOS_CONGELADO.has(String(f.tipo ?? '').trim().toUpperCase())) continue;
    const c = claseDePicking(String(f.tipo ?? ''));
    if (!c) continue;
    const contenido = c.clase === 'pallet' || c.clase === 'contenedor' || (c.clase === 'bulto' && c.texto === 'Bulto')
      ? (f.contenido ? nombreContenido(f.contenido) : undefined)
      : undefined;
    const peso = Number(f.peso_kg) > 0 ? Number(f.peso_kg) : 0;
    de(norm(f.store_cod)).sinGuardar.push({
      clase: c.clase, texto: c.texto, ...(contenido ? { contenido } : {}), ...(peso ? { peso } : {}),
    });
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
