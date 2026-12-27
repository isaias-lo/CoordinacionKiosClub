// La ayuda «¿Cómo funciona?» de cada pantalla de Mantención. Módulo puro: textos y reglas, sin UI.
//
// Mockup aprobado el 09/12/2026 (tablero 9, «Ayuda en cada pantalla»): tres pasos por pantalla,
// escritos con las MISMAS palabras de sus botones, y un recorrido de la solicitud que marca dónde
// está uno. Si un botón cambia de nombre, su paso de acá tiene que cambiar con él: una ayuda que
// nombra un botón que no existe confunde más que no tener ayuda.
//
// ── ABIERTA LA PRIMERA VEZ, Y SE RECUERDA POR PERSONA Y PANTALLA ──────────────────────────────
//
// La primera vez que alguien abre una pantalla, la ayuda aparece abierta. «Entendido» la cierra y
// eso se guarda en el dispositivo con una clave por persona y por pantalla: Jesús que ya entendió
// el Tablero sigue viendo abierta la de Taller, y un supervisor que presta el celular no le cierra
// la ayuda al otro. Volver a abrirla con «¿Cómo funciona?» es de esa vez: no borra lo guardado.
//
// ── POR QUÉ HAY DOS AJUSTES AL MOCKUP ─────────────────────────────────────────────────────────
//
// Al pasarlo al código se contrastó cada frase con la regla que describe:
//   · Tablero: el aviso ROJO es por urgentes o por muchas sin programar; una muy antigua da
//     ÁMBAR (ver `alertas.ts`). El mockup decía «rojo… o una muy antigua».
//   · En espera: los motivos son cinco (`MOTIVOS_ESPERA`); el mockup omitía «Material».

export const PANTALLAS_AYUDA = ['tablero', 'revisar', 'armar', 'hoy', 'cerrar', 'espera', 'taller', 'materiales', 'visita', 'mis', 'nueva', 'tecnico'] as const;
export type PantallaAyuda = (typeof PANTALLAS_AYUDA)[number];

export interface AyudaDePantalla {
  /** El nombre que la pantalla muestra (la pestaña o el título). */
  titulo: string;
  pasos: readonly [string, string, string];
  /** En qué etapa del recorrido está esta pantalla (1 a 5). */
  etapa: number;
  /** Las dos pantallas que son desvíos del Tablero, no una etapa propia. */
  rama?: 'espera' | 'taller';
}

export const AYUDA: Record<PantallaAyuda, AyudaDePantalla> = {
  tablero: {
    titulo: 'Tablero', etapa: 3, pasos: [
      'Cada tarjeta es una tienda con sus solicitudes abiertas. Arriba van las que más piden atención: urgentes, muchas sin fecha o una muy antigua.',
      'Toca «Ver solicitudes» para abrir una tienda y decidir sobre cada solicitud.',
      'Rojo: tiene urgentes o muchas sin programar. Ámbar: muchas abiertas o una muy antigua. Los límites se cambian en Ajustes.',
    ],
  },
  revisar: {
    titulo: 'Por revisar', etapa: 2, pasos: [
      'Todo lo nuevo llega acá. Elige la urgencia: Leve, Media o Urgente. Al clasificarla, pasa al Tablero.',
      '¿Falta información? «Preguntar a la tienda»: le aparece arriba de su pantalla y su respuesta llega a esta tarjeta.',
      'Si dos parecen la misma (misma tienda y categoría), «Unir con la original» o «No es duplicado».',
    ],
  },
  // Fase 2: textos del mockup aprobado el 11/12/2026 (tablero 10).
  armar: {
    titulo: 'Armar ruta', etapa: 4, pasos: [
      'A la izquierda, las tiendas con trabajo en el orden del Tablero. «Agregar» (o tocar su punto gris en el mapa) la suma como parada.',
      'Elige quién va (uno o varios, si salen juntos) y qué día. Ordena con las flechas o con «Ordenar por cercanía». En cada parada puedes desmarcar trabajos que no van.',
      '«Publicar ruta»: lo marcado pasa a Programada y la tienda ve la fecha. Lo desmarcado sigue en el Tablero.',
    ],
  },
  hoy: {
    titulo: 'Rutas de hoy', etapa: 4, pasos: [
      'Cada ruta del día con su avance. Elige una para ver sus paradas y su mapa; con ‹ › cambias de día.',
      'El estado lo pone el técnico desde su celular: «Llegué», «Listo» o «No se pudo», con el motivo.',
      'Mientras el técnico no empiece, puedes «Borrar ruta»: sus trabajos vuelven al Tablero.',
    ],
  },
  cerrar: {
    titulo: 'Por cerrar', etapa: 5, pasos: [
      'Lo que el técnico marcó «Listo», con la foto de la tienda al lado de la del después y lo que dice.',
      'Si está bien, «Cerrar solicitud»: la tienda la ve Cerrada. Solo tú cierras.',
      'Si falta algo, «Devolver al técnico» con una nota: vuelve al Tablero para otra ruta. La nota no la ve la tienda.',
    ],
  },
  materiales: {
    titulo: 'Materiales', etapa: 3, rama: 'espera', pasos: [
      'Lo que faltó en terreno, con la tienda y el trabajo al que pertenece.',
      'Avánzalo: Por pedir → Pedido → Llegó.',
      'Mientras falta, el trabajo está En espera · Material. Cuando llega lo último que faltaba, vuelve solo al Tablero.',
    ],
  },
  // El técnico, en el celular (tablero 11).
  tecnico: {
    titulo: 'Mi ruta de hoy', etapa: 4, pasos: [
      'Arriba va tu siguiente parada: «Cómo llegar» abre Google Maps y «Llamar a la tienda» marca su teléfono.',
      'Al llegar, toca «Llegué». En cada trabajo: «Listo» (una frase y la foto del después) o «No se pudo» con el motivo. Al terminar, pasa sola a la siguiente.',
      'Sin señal también funciona: queda guardado en el celular y se envía solo.',
    ],
  },
  espera: {
    titulo: 'En espera', etapa: 3, rama: 'espera', pasos: [
      'Lo que hoy no depende de Mantención: material, una compra, una aprobación, un proveedor o un permiso.',
      'Mientras espera, no suma a las alertas de su tienda.',
      'Se pone en espera desde la tarjeta: «Poner en espera» → motivo → «Confirmar espera». «Quitar espera» la devuelve al Tablero.',
    ],
  },
  taller: {
    titulo: 'Taller', etapa: 3, rama: 'taller', pasos: [
      'Las piezas que fabrica el taller (ranurados y pallets), con su medida y cantidad.',
      'Si a una le falta la medida, «Preguntar la medida a la tienda»; con la respuesta, «Anotar medida».',
      'Cuando esté lista, «Marcar fabricada». Lo de Ruta Sur y Ruta Norte se envía; lo demás va en la visita.',
    ],
  },
  visita: {
    titulo: 'Ingresar visita', etapa: 1, pasos: [
      'Para cuando recorres una tienda y anotas varias cosas. Busca el lugar escribiendo su código o nombre: «LP» trae Luis Pasteur.',
      'Una línea por trabajo. Para ti la foto es opcional.',
      'Quedan a tu nombre, marcadas «en visita», y aparecen en Por revisar.',
    ],
  },
  mis: {
    titulo: 'Mantención', etapa: 0, pasos: [
      'Toca una tienda para ver sus pedidos y en qué va cada uno: Recibido, En ruta, En tu tienda o Arreglado. Arriba quedan las que tienen una pregunta de Mantención.',
      'Mientras un pedido está «Recibido» lo puedes corregir o retirar. Cuando ya está en una ruta, agrega una aclaración: el técnico la ve.',
      'Para pedir un arreglo nuevo, toca «Pedir un arreglo».',
    ],
  },
  nueva: {
    titulo: 'Pedir un arreglo', etapa: 1, pasos: [
      'Primero saca una foto (hasta 5): es lo que más le sirve al técnico.',
      'Cuenta qué pasa y dónde. La tienda ya viene elegida si entraste desde ella; la categoría es opcional. Si es un ranurado o un pallet, da alto × ancho y la cantidad.',
      'La urgencia la decide Mantención. Sin señal, queda guardado en el celular y se envía solo.',
    ],
  },
};

export function esPantallaAyuda(x: unknown): x is PantallaAyuda {
  return typeof x === 'string' && (PANTALLAS_AYUDA as readonly string[]).includes(x);
}

// ── EL RECORRIDO DE UNA SOLICITUD ─────────────────────────────────────────────────────────────

export interface Etapa {
  titulo: string;
  quien: string;
  texto: string;
  /** Todavía no existe: llega con el panel de los técnicos. */
  fase2?: boolean;
  /** El Tablero tiene dos desvíos: En espera y Taller. */
  ramas?: boolean;
}

export const ETAPAS: readonly Etapa[] = [
  { titulo: 'Pide la tienda', quien: 'supervisor · o Jesús, por WhatsApp o en visita', texto: 'Nueva solicitud con foto y descripción. Sin señal, se guarda en el celular.' },
  { titulo: 'Por revisar', quien: 'Jesús', texto: 'Clasifica la urgencia, pregunta a la tienda si falta algo y une los duplicados.' },
  { titulo: 'Tablero', quien: 'Jesús', texto: 'Queda pendiente en su tienda, ordenada por lo que más requiere acción.', ramas: true },
  { titulo: 'Técnico en ruta', quien: 'Jesús arma la ruta · el técnico la sigue', texto: 'Visita la tienda y marca «Listo» con foto, o «No se pudo» con lo que faltó.' },
  { titulo: 'Cierre', quien: 'Jesús', texto: 'En «Por cerrar» revisa la foto del después y cierra, o devuelve con una nota. La tienda la ve «Cerrada».' },
];

export interface EtapaDelRecorrido extends Etapa {
  n: number;
  /** La pantalla actual ES esta etapa. */
  aqui: boolean;
  /** La pantalla actual es uno de los desvíos de esta etapa (y cuál). */
  ramaAqui: 'espera' | 'taller' | null;
}

/**
 * Las cinco etapas con la marca «Estás aquí» puesta donde corresponde a `pantalla`.
 *
 * «Mis solicitudes» (etapa 0) no marca ninguna: es la vista de la tienda sobre TODO el recorrido,
 * no un punto de él. En espera y Taller marcan su desvío, no la etapa del Tablero.
 */
export function recorrido(pantalla: PantallaAyuda): EtapaDelRecorrido[] {
  const a = AYUDA[pantalla];
  return ETAPAS.map((e, i) => {
    const n = i + 1;
    const enEtapa = a.etapa === n;
    return { ...e, n, aqui: enEtapa && !a.rama, ramaAqui: enEtapa && a.rama ? a.rama : null };
  });
}

// ── LO QUE SE GUARDA EN EL DISPOSITIVO ────────────────────────────────────────────────────────

/** El valor guardado cuando alguien tocó «Entendido». */
export const AYUDA_CERRADA = 'cerrada';

/**
 * La clave de `localStorage` para una persona y una pantalla. Sin persona —no debería pasar en
 * pantallas con sesión— se usa una clave común en vez de no guardar nada.
 */
export function claveAyuda(usuario: string | null | undefined, pantalla: PantallaAyuda): string {
  const quien = (usuario ?? '').trim() || 'sin-sesion';
  return `kc_mant_ayuda_v1:${quien}:${pantalla}`;
}

/**
 * Si la ayuda arranca abierta según lo guardado. Nada guardado = primera vez = abierta. Un valor
 * que no se reconoce también abre: ante la duda, se muestra la ayuda.
 */
export function ayudaAbierta(guardado: string | null | undefined): boolean {
  return guardado !== AYUDA_CERRADA;
}
