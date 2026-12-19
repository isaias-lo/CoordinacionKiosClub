// Las ÁREAS de los apoyos: la lista, el orden, crear una nueva y la gente agrupada por área. Puro.
//
// ── EL PEDIDO ──────────────────────────────────────────────────────────────────────────────────
//
// 19/12/2026, mockup aprobado: en Ajustes › Pickers y apoyos la lista salía de corrido —el área de
// cada uno se veía solo abriendo su selector—, faltaba «Movimiento interno» y no se podía crear un
// área. La lista estaba fija en tres lugares: este código, la ruta del servidor y una regla de la
// base. Desde `sql/2026-12-19_areas_apoyo.sql` vive en la tabla `areas_apoyo`.

import { claveDeNombre, type Elegible } from './personasPicking';

/** Una fila de `areas_apoyo`. */
export interface FilaArea {
  nombre: string;
  /** Menor primero. «Otra» va con 999 para quedar al final. */
  orden: number | null;
}

/** Los nombres en su orden: por `orden` y, a igual orden, alfabético. */
export function ordenarAreas(filas: readonly FilaArea[]): string[] {
  return [...filas]
    .sort((a, b) => (a.orden ?? 500) - (b.orden ?? 500) || a.nombre.localeCompare(b.nombre, 'es'))
    .map(f => f.nombre);
}

/** El orden para un área nueva: después de las que hay, pero antes de «Otra», que va al final. */
export function siguienteOrden(filas: readonly FilaArea[]): number {
  const usados = filas.filter(f => claveDeNombre(f.nombre) !== 'otra').map(f => f.orden ?? 0);
  return (usados.length ? Math.max(...usados) : 0) + 10;
}

/** Cuántas letras hay que cambiar para pasar de una palabra a la otra. */
function distancia(a: string, b: string): number {
  const previa = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previa[0];
    previa[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const arriba = previa[j];
      previa[j] = Math.min(previa[j] + 1, previa[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = arriba;
    }
  }
  return previa[b.length];
}

export type ValidacionArea =
  | { ok: true; nombre: string }
  | { ok: false; motivo: string; existente?: string };

/**
 * Lo que se escribió para un área nueva, o por qué no.
 *
 * Una que ya existe con otra grafía no se crea: «inventarios», «Inventario » o «Inventraio» son
 * Inventario. Dos áreas casi iguales parten a la misma gente en dos grupos y nadie se da cuenta.
 */
export function validarAreaNueva(texto: string, existentes: readonly string[]): ValidacionArea {
  const limpio = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (claveDeNombre(limpio).replace(/ /g, '').length < 2) return { ok: false, motivo: 'Escribe el nombre del área.' };
  if (limpio.length > 40) return { ok: false, motivo: 'Máximo 40 letras.' };
  const nombre = limpio.charAt(0).toUpperCase() + limpio.slice(1);
  const clave = claveDeNombre(nombre);
  for (const e of existentes) {
    const ce = claveDeNombre(e);
    const plural = ce + 's' === clave || clave + 's' === ce || ce + 'es' === clave || clave + 'es' === ce;
    const casi = Math.min(ce.length, clave.length) >= 5 && distancia(ce, clave) <= 1;
    if (ce === clave || plural || casi) return { ok: false, motivo: `Ya está: ${e}.`, existente: e };
  }
  return { ok: true, nombre };
}

/** Un grupo de la lista: un área y su gente. `area` es `null` para «Sin área». */
export interface GrupoArea {
  area: string | null;
  personas: Elegible[];
}

/**
 * La gente agrupada por área, en el orden de `areas`, con «Sin área» al final.
 *
 * Las áreas sin nadie también salen: es donde se ve que existen y desde donde se quitan. «Sin área»
 * sale solo si tiene a alguien. Una persona con un área que no está en la lista —una que se quitó
 * por otro camino— sale en un grupo con ese nombre: nadie desaparece de la lista por su área.
 */
export function agruparPorArea(personas: readonly Elegible[], areas: readonly string[]): GrupoArea[] {
  const porNombre = (a: Elegible, b: Elegible) => a.nombre.localeCompare(b.nombre, 'es');
  const grupos: GrupoArea[] = areas.map(area => ({ area, personas: [] }));
  const indice = new Map(areas.map((a, i) => [a, i]));
  const sinArea: Elegible[] = [];
  for (const p of personas) {
    if (!p.area) { sinArea.push(p); continue; }
    let i = indice.get(p.area);
    if (i === undefined) {
      i = grupos.length;
      indice.set(p.area, i);
      grupos.push({ area: p.area, personas: [] });
    }
    grupos[i].personas.push(p);
  }
  for (const g of grupos) g.personas.sort(porNombre);
  if (sinArea.length) grupos.push({ area: null, personas: sinArea.sort(porNombre) });
  return grupos;
}
