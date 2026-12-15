// Cómo imprime Picking las etiquetas: una por hoja, a página completa. Módulo puro: un texto.
//
// ── SOLO SE ESTIRA EL CUERPO (10/12/2026) ─────────────────────────────────────────────────────
//
// La regla que hace que la etiqueta llene la hoja estiraba TODO bloque hijo directo de la etiqueta
// (`.picking-label>div`). Se escribió cuando la etiqueta tenía uno solo: el cuerpo. Desde que existe
// la banda de APERTURA —un segundo bloque, arriba de todo—, la banda también se estiraba: se llevaba
// media hoja, su título quedaba centrado arriba y el código de barras se caía fuera del papel. Lo
// mostró la etiqueta P-1 de 65POF, «Apertura Comida 2», el 10/12/2026. A los distintivos «Adelanto» y
// «Auditado» les pasaba lo mismo: también son hijos directos y salían con el alto de la hoja.
//
// Ahora la regla nombra al cuerpo por su clase, y la banda y los distintivos conservan su tamaño.

/** La clase del cuerpo de la etiqueta en `BarcodeCard`: lo único que la impresión estira. */
export const CLASE_CUERPO_ETIQUETA = 'picking-label-cuerpo';

/** La hoja de estilos de impresión de Picking. Va tal cual en un `<style>`. */
export const CSS_IMPRESION_ETIQUETAS =
  '@media print{' +
  '@page{size:landscape;margin:0}' +
  'html,body{width:100%;height:100%;margin:0;padding:0}' +
  // El portal renderiza #picking-print-root como hijo directo de body.
  // body>* oculta todo; el selector de ID tiene mayor especificidad y gana.
  'body>*{display:none!important}' +
  '#picking-print-root{display:block!important;width:100%;height:auto}' +
  // LOS FONDOS TIENEN QUE IMPRIMIRSE.
  // El navegador los descarta por defecto, y eso dejaba el rotulo del TIPO de tienda —texto
  // BLANCO sobre fondo negro— casi invisible en el papel: se veia una sombra gris clarita.
  // Lo enseño una etiqueta impresa de 41ANA el 07/10/2026; la ZONA se salvo porque usa borde.
  // Los chips de contenido («Hogar») tambien perdian su recuadro, aunque ahi el texto es
  // oscuro y se leia igual. Esta propiedad ya se usaba en el calendario, por lo mismo.
  '.picking-label,.picking-label *{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}' +
  '.picking-label{display:flex!important;flex-direction:column!important;' +
  'width:100vw!important;height:100vh!important;max-width:100vw!important;' +
  'border-radius:0!important;margin:0!important;border:none!important;' +
  'padding:8mm!important;box-sizing:border-box!important;' +
  'break-after:page;page-break-after:always;overflow:hidden}' +
  // Solo el CUERPO se estira a la hoja: ver la cabecera de este archivo.
  '.picking-label>.picking-label-cuerpo{flex:1!important;display:flex!important;flex-direction:column!important;' +
  'height:100%!important;min-height:0!important;padding:0!important}' +
  '.picking-label:last-child{break-after:avoid;page-break-after:avoid}}';
