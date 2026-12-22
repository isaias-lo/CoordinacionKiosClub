// Los movimientos de APERTURA de una tienda, agrupados por el día en que Abastecimiento los dejó.
// PURO.
//
// ── QUÉ ES UNA APERTURA Y POR QUÉ NO ENCAJA ───────────────────────────────────────────────────
//
// Una tienda que abre recibe su primera carga días antes de existir en el calendario. Abastecimiento
// la sube con la fecha en que la preparó, no con la del día en que Bodega la va a armar: 62PLD se
// armó el sábado 31 con movimientos del viernes 30, y 63CAL tuvo tres lotes entre el 27 y el 28.
//
// Para el resto de la operación el día de Odoo y el día de Bodega son el mismo, y por eso la
// consulta pide uno solo. Acá no, y de ahí sale todo lo demás.
//
// ── LAS DOS REGLAS QUE NO SE NEGOCIAN ─────────────────────────────────────────────────────────
//
// 1. **Un día, nunca un rango.** 63CAL lo prueba: tiene movimientos del 27 y del 28, y parte de
//    ellos ya procesados. Un rango los juntaría en una sola lista y nadie podría distinguir cuál
//    lote está pendiente. Por eso esto AGRUPA en vez de sumar: devuelve los días por separado y
//    quien decide elige uno.
//
// 2. **Solo lo Preparado.** Lo procesado y lo cancelado no entra, y ese filtro vive en la consulta
//    a Odoo, no acá. Lo que llega a esta función ya pasó por él.
//
// Y hay un tercer motivo para no mirar «todo lo pendiente de días anteriores» sin más: el 31/10
// había 17 movimientos NORMALES rezagados, de quince tiendas del calendario. Son residuos que
// nunca se prepararon, y aparecerían mezclados con la apertura si el filtro fuera solo la fecha.

/** La categoría que Abastecimiento le pone al movimiento. */
export const CATEGORIAS_ABASTECIMIENTO = ['Comida', 'Aseo', 'Hogar', 'Chocolates', 'Congelados'] as const;

/**
 * ¿Este movimiento es de una apertura?
 *
 * Por el texto que escribe Abastecimiento, que es el único lugar donde esa condición existe: Odoo
 * no tiene un campo para decirlo. Si algún día cambian la palabra, esto deja de encontrarlos — y
 * por eso la pantalla conserva SIEMPRE la opción de elegir el día a mano.
 */
export function esApertura(origin: string | null | undefined): boolean {
  return /apertura/i.test(String(origin ?? ''));
}

/**
 * ¿Este movimiento es una AUDITORÍA y no trabajo de picking?
 *
 * Cuando alguien audita una tienda, Odoo crea un movimiento gemelo del original —las mismas
 * líneas, la misma tienda, la misma sección— con el nombre del auditor como responsable. No es
 * trabajo de picking y no puede contarse como tal.
 *
 * ── POR QUÉ NO ALCANZA CON EL FILTRO DE ODOO ──────────────────────────────────────────────────
 *
 * Las consultas ya piden `['origin', 'not ilike', 'AUDITORIA']`. Pero ese filtro compara contra
 * UNA palabra escrita a mano, y el 19/11/2026 apareció `99REC/DT/153399`:
 *
 *     «AUDIOTORIA Abastecimiento Comida 53VAL 19/11/2026»   ← la T y la O cambiadas de lugar
 *
 * El `not ilike` no lo vio. Resultado: 53VAL Comida quedó con DOS responsables —Pickers 16, que
 * pickeó las 89 líneas, y Movimiento interno, que las auditó— y el registro de olas saltó la fila
 * entera («se deja a mano»), que es lo correcto cuando hay dos personas, pero el segundo nunca
 * debió estar ahí. En el mismo período hubo **1 errata entre 714** movimientos de auditoría: no es
 * frecuente, y por eso duele — pasa cada tanto y nunca se parece a un error.
 *
 * ── LA REGLA ──────────────────────────────────────────────────────────────────────────────────
 *
 * Se acepta cualquier cosa entre `AUDI` y `ORIA`: cubre AUDITORIA, AUDIOTORIA, AUDITORÍA y
 * AUDIORIA. Los acentos se sacan antes de comparar, así que la tilde no cambia nada.
 *
 * No se vuelve más permisiva a propósito. Una regla del tipo «empieza con AUDI» también dejaría
 * fuera un día a un movimiento legítimo que empezara así, y descartar trabajo real es peor que
 * dejar pasar una auditoría: lo primero le quita unidades a una persona en silencio; lo segundo
 * salta una fila y lo informa.
 *
 * El filtro de Odoo se queda donde está: baja el volumen de la consulta. Este es el segundo
 * cerrojo, el que no depende de cómo se escribió la palabra.
 */
export function esAuditoria(origin: string | null | undefined): boolean {
  const limpio = String(origin ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  return /AUDI[A-Z]{0,3}ORIA/i.test(limpio);
}

/**
 * La categoría de un movimiento, sea de apertura o no.
 *
 * Existe porque el mapa de Picking busca `'Abastecimiento Comida'` con las dos palabras PEGADAS, y
 * una apertura dice `'Abastecimiento Apertura Comida'`: con «Apertura» en medio no coincidía
 * ninguna, así que los 16 movimientos de 62PLD salían sin categoría.
 *
 * ── «URGENCIA» VALE LO MISMO QUE «ABASTECIMIENTO» (19/12/2026) ────────────────────────────────
 *
 * Ese día Abastecimiento creó 59 movimientos «Urgencia Comida - 20CTC 19/12/2026»: 15 tiendas por
 * Comida, Hogar, Aseo y Chocolates, del mismo tipo «Despacho Tiendas», en tandas y con picker. Sin
 * «Abastecimiento» en el origen no tenían sección: Picking no los mostraba, la Planilla les ponía
 * «Solicitud» (o nada, si no tenían tanda) y no iban a olas. El coordinador decidió tratarlos como
 * un abastecimiento más. Esta es la regla que leen la Planilla, olas, Picking, el avance de Bodega,
 * las auditorías y Estadísticas: por eso se cambia acá y no en cada uno.
 */
export function categoriaDeOrigin(origin: string | null | undefined): string | null {
  const m = /(?:Abastecimiento|Urgencia)\s+(?:Apertura\s+)?(Comida|Aseo|Hogar|Chocolates?|Congelados)/i
    .exec(String(origin ?? ''));
  if (!m) return null;
  const cruda = m[1].toLowerCase();
  if (cruda.startsWith('chocolate')) return 'Chocolates';
  return cruda.charAt(0).toUpperCase() + cruda.slice(1);
}

/**
 * El nombre de un abastecimiento que NO es de una sección: «Abastecimiento Calcetines 06MQH
 * 22/12/2026» → «Calcetines». `null` si el origen es de una sección (Comida, Aseo, Hogar,
 * Chocolates, Congelados, con o sin «Apertura»), un Extra, o no empieza con «Abastecimiento».
 *
 * ── POR QUÉ EXISTE (22/12/2026) ───────────────────────────────────────────────────────────────
 *
 * Ese día Abastecimiento creó 26 «Abastecimiento Calcetines <tienda>» (calcetines y exhibidores,
 * categoría Vestuario, 25 tiendas). Sin sección en el origen, la Planilla los ponía como
 * «Solicitud», y solo si ya tenían tanda. En diciembre pasaba lo mismo con «Abastecimiento Cheaf
 * Comida» (18 hechos) y «Abastecimiento CANDYBOX Chocolates» (7). El coordinador pidió verlos
 * «como los Cheaf y los agregados»: son agregados que llegan con otra redacción.
 *
 * Cheaf se llama siempre «Cheaf», como en `etiquetaAgregado`. Lo que va a Meli, Walmart o la Web
 * también empieza con «Abastecimiento», pero su destino no es una tienda: lo descarta quien llama.
 */
export function etiquetaAbastecimientoEspecial(origin: string | null | undefined): string | null {
  const o = String(origin ?? '');
  if (!/^\s*abastecimiento\b/i.test(o) || categoriaDeOrigin(o) !== null) return null;
  if (/^\s*abastecimiento\s+(?:extra|apertura)\b/i.test(o)) return null;
  const resto = o
    .replace(/^\s*abastecimiento\s*/i, '')
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b.*$/, '')                       // la fecha y lo que sigue
    .replace(/(?<![A-Za-zÑñ0-9])\d{2}[A-ZÑ]{2,4}\d?(?![A-Za-zÑñ0-9]).*$/, '') // el código de tienda y lo que sigue
    .replace(/[\s\-–·:]+$/, '')
    .replace(/^de\s+/i, '')
    .trim();
  if (!resto) return null;
  if (/cheaf/i.test(resto)) return 'Cheaf';
  return resto.charAt(0).toUpperCase() + resto.slice(1);
}

/** Un movimiento de Odoo con su día de Chile ya resuelto. */
export interface MovimientoApertura {
  /** La referencia de Odoo, p. ej. `99REC/DT/145375`. */
  ref: string;
  origin: string;
  /** El día de Chile del `scheduled_date`, en `YYYY-MM-DD`. */
  dia: string;
}

/** Lo que hay preparado en UN día, listo para mostrarse. */
export interface DiaDeApertura {
  dia: string;
  total: number;
  /** Las categorías con su cuenta, de mayor a menor. Para el desglose del aviso. */
  porCategoria: { categoria: string; n: number }[];
  refs: string[];
}

/**
 * Los días que tienen movimientos de apertura preparados, del más reciente al más viejo.
 *
 * Devolver una LISTA y no un total es la regla 1 hecha código: quien llama elige un día, y los
 * demás quedan a la vista por si hace falta otro. Nunca se suman entre sí.
 */
export function agruparAperturas(movs: readonly MovimientoApertura[]): DiaDeApertura[] {
  const porDia = new Map<string, MovimientoApertura[]>();
  for (const m of movs) {
    const dia = String(m?.dia ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) continue;
    porDia.set(dia, [...(porDia.get(dia) ?? []), m]);
  }

  const out: DiaDeApertura[] = [];
  for (const [dia, lista] of porDia) {
    const cuenta = new Map<string, number>();
    for (const m of lista) {
      const cat = categoriaDeOrigin(m.origin) ?? 'Otros';
      cuenta.set(cat, (cuenta.get(cat) ?? 0) + 1);
    }
    out.push({
      dia,
      total: lista.length,
      // Mayor primero; a igual cuenta, el orden en que Abastecimiento nombra las categorías, para
      // que dos días con la misma carga se lean igual y no bailen entre una consulta y otra.
      porCategoria: [...cuenta.entries()]
        .map(([categoria, n]) => ({ categoria, n }))
        .sort((a, b) => b.n - a.n || orden(a.categoria) - orden(b.categoria)),
      refs: lista.map(m => m.ref),
    });
  }
  return out.sort((a, b) => b.dia.localeCompare(a.dia));
}

function orden(cat: string): number {
  const i = (CATEGORIAS_ABASTECIMIENTO as readonly string[]).indexOf(cat);
  return i === -1 ? CATEGORIAS_ABASTECIMIENTO.length : i;
}

/**
 * El día que la pantalla propone: el MÁS RECIENTE con movimientos preparados.
 *
 * El más reciente y no el que más tiene: si Abastecimiento volvió a cargar, la segunda carga es la
 * que vale — es lo que pasó con 63CAL, cuyo lote del 28 reemplaza al del 27.
 */
export function diaPropuesto(dias: readonly DiaDeApertura[]): DiaDeApertura | null {
  return dias.length ? dias[0] : null;
}

/** «7 Comida · 5 Hogar · 2 Aseo · 2 Chocolates», para el aviso. */
export function desgloseEnPalabras(dia: DiaDeApertura | null | undefined): string {
  if (!dia?.porCategoria?.length) return '';
  return dia.porCategoria.map(c => `${c.n} ${c.categoria}`).join(' · ');
}
