// El campo invisible que recibe la pistola cuando no hay dónde escribir. Puro: sin DOM ni React.
//
// ── QUÉ PASA ───────────────────────────────────────────────────────────────────────────────────
//
// Isaias, 15/12/2026: «cuando estás en una tienda terminada y pistoleas otro pallet o producto que
// no está hecho, no te lleva de forma automática».
//
// El lector de Bodega (`useLectorBodega`) escucha el teclado de la ventana entera, así que con la
// pistola configurada como TECLADO lee aunque no haya ningún campo con cursor. Pero hay handhelds
// que traen otro modo de salida («Entrada de enfoque» / «Focus input»): el código no llega como
// teclas sino que el sistema lo PEGA en el campo que tiene el cursor. Sin un campo con cursor, no
// llega nada a la página: ni pitido ni aviso. Ya pasó el 10/12/2026 con una pistola nueva que
// «solo leía con un campo enfocado».
//
// En una tienda abierta casi siempre hay un campo con cursor: el salto deja el cursor en Peso. La
// tienda TERMINADA es justo la que no tiene ninguno: su `<fieldset disabled>` apaga todos los
// campos, el foco cae en `<body>` o en el título, y la siguiente lectura se pierde.
//
// ── EL ARREGLO ─────────────────────────────────────────────────────────────────────────────────
//
// Un campo invisible, con `inputmode="none"` para que no abra el teclado en pantalla, toma el cursor
// cuando no lo tiene un campo que escribe. Lo que el sistema pegue ahí pasa por el lector como
// cualquier otra lectura (ver `campoDeEscaneo`), y el lector lo deja vacío.
//
// Solo en Android táctil: es donde vive la handheld. Con mouse un campo enfocado se come la barra
// espaciadora y las flechas (desplazar la página), y en iPhone no hay pistola.
//
// No le quita el cursor a nada que lo necesite: un campo que escribe, una lista desplegable o un
// diálogo (las confirmaciones manejan Escape y Tab con el foco adentro).

/** Marca del campo invisible. El lector lo trata como campo de escaneo. */
export const ATRIBUTO_RECEPTOR = 'data-receptor-lector';

/** Cuánto esperar tras un cambio de foco antes de mirar: deja terminar el toque, el cierre del
 *  teclado huérfano (`useTecladoHuerfano`, 50 ms) y el salto a la tarjeta. */
export const ESPERA_FOCO_MS = 150;

/** Lo que importa del elemento que tiene el foco. `null` = nada (o `<body>`). */
export interface FocoVisto {
  /** Es el propio receptor. */
  esReceptor: boolean;
  /** Un campo donde se escribe (abre teclado), o una lista desplegable. */
  escribe: boolean;
  /** Está dentro de un diálogo. */
  enDialogo: boolean;
}

export interface EstadoReceptor {
  /** Android con pantalla táctil. */
  handheld: boolean;
  /** La página se ve (no está en segundo plano). */
  visible: boolean;
  foco: FocoVisto | null;
}

/** ¿El receptor debe tomar el cursor ahora? */
export function receptorDebeTomarFoco({ handheld, visible, foco }: EstadoReceptor): boolean {
  if (!handheld || !visible) return false;
  if (!foco) return true;
  if (foco.esReceptor || foco.escribe || foco.enDialogo) return false;
  // Un botón, el título de la tienda, un enlace: no escriben, y la pistola no tendría dónde pegar.
  return true;
}

/** ¿Es la handheld? Android con dedo como puntero principal. */
export function esHandheld(userAgent: string, punteroGrueso: boolean): boolean {
  return punteroGrueso && /Android/i.test(userAgent);
}
