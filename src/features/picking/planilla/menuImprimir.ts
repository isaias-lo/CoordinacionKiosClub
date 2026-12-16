// De qué lado del botón «Imprimir» abre su menú (Seguimiento › Planilla). Módulo puro.
//
// El botón no tiene un lugar fijo: la barra de la Planilla envuelve según el ancho de la ventana,
// así que en una pantalla ancha queda hacia la derecha y en una angosta puede bajar al principio de
// la segunda línea. Un menú anclado siempre al borde derecho del botón se sale de la pantalla por
// la izquierda en el segundo caso; anclado al izquierdo, por la derecha en el primero.

/** `right`: el menú se alinea al borde derecho del botón y crece hacia la izquierda. `left`, al revés. */
export type LadoDelMenu = 'right' | 'left';

/**
 * Hacia la izquierda si entra, que es como lo muestra el mockup (sección 10, 15/12/2026); si no,
 * hacia la derecha. Si no entra de ningún lado se queda en `right`: el menú mide 350 px y esta
 * vista se usa en pantallas mucho más anchas.
 */
export function alineacionDelMenu(botonIzq: number, botonDer: number, anchoMenu: number,
                                  anchoVentana: number, margen = 8): LadoDelMenu {
  if (botonDer - anchoMenu >= margen) return 'right';
  if (botonIzq + anchoMenu <= anchoVentana - margen) return 'left';
  return 'right';
}
