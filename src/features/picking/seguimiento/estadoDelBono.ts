// Qué decir en la pestaña del bono cuando no hay tabla, y cuándo NO se puede imprimir. Módulo puro.
//
// ── POR QUÉ (31/12/2026) ──────────────────────────────────────────────────────────────────────
//
// Sin tabla la pestaña decía siempre «Faltan las unidades como la hoja… Actualizar datos»: cargando, con Odoo caído o en
// un mes que recién empieza. Ahora dice lo que pasa de verdad.
//
// Y la hoja impresa se pega en Etiquetado, a la vista de todos. Con las unidades sin llegar salía con 0 unidades y CPH 0
// para cada persona; sin poder leer el respaldo, con TODOS los que pickearon —también otras áreas— y el pie «Nadie está
// marcado todavía», que era falso. En esos casos no se imprime, y el motivo va escrito al lado del botón: un botón
// apagado con el motivo solo en el `title` no se entiende en una tablet.

import type { ErrorEnPalabras } from './cargaDeEstadisticas';
import type { EstadoCarga } from './useHojaDelBono';

export type EstadoDelBono =
  | { clase: 'listo' }
  | { clase: 'cargando' | 'error' | 'sin-trabajo' | 'sin-unidades' | 'sin-cargar'; titulo: string; detalle: string };

export function estadoDelBono(e: {
  cargando: boolean;
  /** Hay una carga de Odoo en pantalla, aunque sea la anterior. */
  hayDatos: boolean;
  /** Odoo no está disponible: su aviso. */
  sinOdoo: { titulo: string; detalle: string } | null;
  falla: Pick<ErrorEnPalabras, 'titulo' | 'detalle'> | null;
  /** Cuántas filas trajo Odoo en el período. */
  filas: number;
  conUnidadesHoja: boolean;
  /** «enero». */
  mes: string;
  /** El mes todavía no termina. */
  enCurso: boolean;
}): EstadoDelBono {
  if (e.hayDatos && e.filas > 0 && e.conUnidadesHoja) return { clase: 'listo' };
  if (e.cargando) return { clase: 'cargando', titulo: 'Cargando…', detalle: 'Trayendo el mes desde Odoo.' };
  if (e.hayDatos && e.filas === 0) return {
    clase: 'sin-trabajo',
    titulo: e.enCurso ? `Todavía no hay trabajo validado en ${e.mes}` : `No hay trabajo validado en ${e.mes}`,
    detalle: e.enCurso ? 'Aparece cuando se valida la primera tanda del mes.' : 'Odoo no devolvió ningún movimiento de ese mes.',
  };
  if (e.hayDatos) return {
    clase: 'sin-unidades', titulo: 'No llegaron las unidades como la hoja.',
    detalle: 'Sin ellas no hay CPH. «Actualizar datos» las vuelve a pedir.',
  };
  if (e.sinOdoo) return { clase: 'error', ...e.sinOdoo };
  if (e.falla) return { clase: 'error', titulo: e.falla.titulo, detalle: e.falla.detalle };
  return { clase: 'sin-cargar', titulo: 'Sin datos cargados', detalle: 'Toca «Cargar datos» para traer el mes desde Odoo.' };
}

/** Por qué no se puede imprimir la hoja de Etiquetado, para mostrar al lado del botón. `null` = se puede. */
export function porQueNoSeImprime(e: {
  /** Lo que se mira es un mes calendario, como el bono. */
  esMes: boolean;
  estado: EstadoDelBono;
  /** Las marcas de la jefatura en el respaldo. */
  marcas: EstadoCarga;
}): string | null {
  if (!e.esMes) return 'La hoja de Etiquetado es del mes entero: abre el mes para imprimirla.';
  if (e.estado.clase === 'cargando') return 'Se puede imprimir cuando terminen de cargar los datos.';
  if (e.estado.clase === 'sin-unidades') return 'No se puede imprimir: no llegaron las unidades como la hoja, y saldrían todos con 0.';
  if (e.estado.clase !== 'listo') return 'No hay datos del mes para imprimir.';
  if (e.marcas === 'cargando') return 'Se puede imprimir cuando terminen de leerse las marcas del respaldo.';
  if (e.marcas === 'error') return 'No se puede imprimir: no se pudo leer el respaldo, y no se sabe quién es del equipo ni quién es de Auditoría.';
  return null;
}
