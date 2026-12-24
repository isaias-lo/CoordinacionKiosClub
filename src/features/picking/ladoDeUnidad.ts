// Seco o Congelados: de qué lado es cada unidad y qué le toca a cada pestaña de Picking. PURO.
//
// ── EL CASO DEL 22 Y 23/12/2026 ───────────────────────────────────────────────────────────────
//
// Desde el 21/12 la cuenta «Movimiento interno» hace los dos lados: la tanda de Seco de Josué y la
// de Congelados de Joe. En tres tiendas le tocaron los dos el mismo día:
//
//     22/12  21NUC  Comida         (BATCH/DT/77523)  +  Congelados (77528)   →  su P4, 273 kg
//     22/12  58TAM  Hogar y Aseo   (BATCH/DT/77612)  +  Congelados (77623)   →  su P3, 112 kg
//     23/12  29CFL  Comida y Aseo  (BATCH/DT/77842)  +  Congelados (77792)   →  su P3 y su P4
//
// Los cuatro pallets se armaron en la pestaña Seco y nacieron con `section` y `contenido`
// «congelados». La tarjeta es UNA por tienda y cuenta (`state_key`), y el pallet nuevo miraba las
// operaciones de TODA la cuenta en la tienda: «si alguna es de Congelados, el pallet es de
// Congelados». Era una regla del 19/08, de cuando ninguna cuenta hacía los dos lados. Bodega Seco
// los escondió por ser de Congelados, y Bodega Congelados también, porque solo arma cajas. En 29CFL
// aparecieron recién al escanear las etiquetas.
//
// Y no era lo único que cruzaba. La misma tarjeta, en Seco con «Todas», contaba, numeraba,
// imprimía y renombraba también las cajas de Congelados de la cuenta; y en Congelados, sus pallets
// de Seco.
//
// ── LA REGLA: EL TIPO DECIDE EL LADO ──────────────────────────────────────────────────────────
//
// Congelados solo maneja cajas —Caja Cartón y Caja Negra— y Seco nunca las ofrece (ver
// `tiposDeUnidad`). Medido en la base el 23/12/2026: de 2.881 unidades marcadas de Congelados desde
// el 28/09, 2.877 son CC o CN, y las otras 4 son estos pallets. Por eso el tipo manda sobre
// `section`: solo una fila SIN tipo cae a la regla de Bodega (`esDeCongelados`).
//
// Una unidad NUEVA es del lado de la pestaña donde se arma, sin importar qué más haga la cuenta.

import {
  esDeCongelados, TIPOS_CONGELADOS, type UnidadParaClasificar,
} from '@/features/despacho/shared/unidadDeCongelados';
import {
  cargaDePalletNuevo, opEnSeccion, seccionDeGrupo, type OperacionConCategorias, type Seccion,
} from './picking-secciones';
import { categoriesToContenido } from './picking-utils';
import type { SectionFilter } from './picking-types';

export type Lado = 'seco' | 'congelados';

/** De qué lado es una unidad. El tipo manda; sin tipo, la regla de Bodega. */
export function ladoDeUnidad(u: UnidadParaClasificar | null | undefined): Lado {
  const tipo = String(u?.tipo ?? '').trim().toUpperCase();
  if ((TIPOS_CONGELADOS as readonly string[]).includes(tipo)) return 'congelados';
  if (tipo) return 'seco';
  return esDeCongelados(u) ? 'congelados' : 'seco';
}

/** ¿Esta unidad se ve, se cuenta y se imprime en esta pestaña? */
export function esDeLaPestana(u: UnidadParaClasificar | null | undefined, esTabCongelados: boolean): boolean {
  return (ladoDeUnidad(u) === 'congelados') === esTabCongelados;
}

/**
 * Las operaciones de Odoo de esta pestaña: en Congelados, las de Congelados; en Seco, todas las
 * demás. Es el mismo corte con que `filteredGroups` arma las tarjetas de cada pestaña ([P6]).
 */
export function opsDeLaPestana<T extends OperacionConCategorias>(ops: readonly T[], esTabCongelados: boolean): T[] {
  return ops.filter(o => opEnSeccion(o.categories, 'congelados') === esTabCongelados);
}

/**
 * ¿La cuenta tiene operaciones de los DOS lados en la tienda? Es cuando su tarjeta —una por tienda y
 * cuenta— la ven las dos pestañas. Ahí el nombre que se elige en una pestaña se guarda solo para sus
 * tandas y no como nombre de la tarjeta: si no, la otra pestaña lo tomaría como suyo antes que al
 * dueño de su sección (ver `ajustes/duenosPorSeccion.ts`).
 */
export function tieneLosDosLados(ops: readonly OperacionConCategorias[]): boolean {
  let deCongelados = false;
  let deSeco = false;
  for (const o of ops) {
    if (opEnSeccion(o.categories, 'congelados')) deCongelados = true;
    else deSeco = true;
    if (deCongelados && deSeco) return true;
  }
  return false;
}

/**
 * `contenido`, `section` y operaciones de una unidad NUEVA, según la pestaña donde se arma.
 *
 * - `opsDeLaPestana` son las de la cuenta en la tienda, completas DENTRO de la pestaña: sin
 *   recortar por la sección de Seco (el caso 41ANA, ver `categoriasDelGrupo`), pero sin las del
 *   otro lado.
 * - `categorias` es `categoriasDelGrupo(opsDeLaPestana, unidades de la pestaña)`.
 *
 * En Seco nunca sale «congelados», aunque la cuenta tenga una operación de Congelados en la tienda o
 * una tarjeta manual traiga un pallet mal marcado de antes. En Congelados siempre sale.
 */
export function unidadNuevaDeLaPestana<T extends OperacionConCategorias>(p: {
  esTabCongelados: boolean;
  sectionFilter: SectionFilter;
  seccionActiva: Seccion | null;
  opsDeLaPestana: readonly T[];
  categorias: readonly string[];
}): { contenido: string; section: string | null; ops: readonly T[] } {
  if (p.esTabCongelados) {
    return { contenido: 'congelados', section: 'congelados', ops: p.opsDeLaPestana };
  }
  const deSeco = p.categorias.filter(c => !/congelad/i.test(c));
  const carga = cargaDePalletNuevo(p.seccionActiva, p.opsDeLaPestana, categoriesToContenido(deSeco));
  return {
    // [Req 1] En Chocolates el pallet ES de chocolate, digan lo que digan las categorías del grupo.
    contenido: p.sectionFilter === 'chocolates' ? 'chocolate' : carga.contenido,
    // La sección del filtro activo; en «Todas», la del grupo (null si es mixto: solo suma en Todas).
    section: p.seccionActiva ?? seccionDeGrupo(deSeco),
    ops: carga.ops,
  };
}
