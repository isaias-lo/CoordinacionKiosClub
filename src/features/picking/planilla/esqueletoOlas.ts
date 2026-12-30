// Armar el bloque de un día en la hoja PICKING de «Abastecimiento por Olas». Módulo puro.
//
// ── POR QUÉ AHORA SÍ SE CREAN FILAS ───────────────────────────────────────────────────────────
//
// `registroOlas.ts` deliberadamente NO crea filas: llena la F y la S de un esqueleto que alguien
// armó antes del turno. Eso valía mientras una persona lo precargara. Dejó de valer el 06/11/2026,
// cuando se limpiaron los días duplicados y se decidió que de ahí en adelante el esqueleto lo
// arma el sistema. Sin esto, desde el miércoles 11/11 el botón no tendría dónde escribir.
//
// El riesgo que motivó aquella decisión sigue vivo y se cubre de otra forma: **antes de crear se
// busca el día**. Si ya existe se rellena y no se crea nada. Duplicar un día no daría error —el
// `XLOOKUP` del bono se queda con la primera coincidencia— daría un número mal, que es peor.
//
// ── LA FORMA DEL BLOQUE, MEDIDA EN LA HOJA ────────────────────────────────────────────────────
//
// Tres filas por tienda, y el código de tienda SOLO en la primera de cada grupo:
//
//     A            B        C
//     06/11/2026   51SER    COMIDA
//     06/11/2026            ASEO            ← B vacía a propósito
//     06/11/2026            HOGAR
//     06/11/2026   39PSB    COMIDA
//     …
//     06/11/2026            CHOCOLATES      ← al final, sin tienda: son del día entero
//     06/11/2026            CONGELADOS
//
// Los lunes y los miércoles cierra una fila más, la de Falabella Full, que nadie llena. No es un
// resto: la hoja la tiene desde el 23/07/2026 y el coordinador pidió que siga. Ver
// `FALABELLA_EN_HOJA` y `FALABELLA_DIAS`, que es donde está medido qué días la llevan.
//
// **Tres es el mínimo, no un número fijo, desde el 21/11/2026.** Cuando dos personas hacen la
// misma sección de una tienda, esa sección lleva una fila por cada una, juntas, y el código sigue
// solo en la primera fila de la tienda:
//
//     18/11/2026   62PLD    COMIDA      SEBASTHIAN CORTEZ   Adquisiciones
//     18/11/2026            COMIDA      MARCELO VERGARA     Pickers 7      ← la fila de más
//     18/11/2026            ASEO        SEBASTHIAN CORTEZ   Adquisiciones
//     18/11/2026            HOGAR       SEBASTHIAN CORTEZ   Adquisiciones
//
// Pasa en el 1,2% de las celdas y suma 17 filas en todo noviembre. El porqué, lo medido y la
// regla exacta de quién cuenta como «otra persona» están en `parejasCelda.ts`, que es la misma
// lista que usa el registro para saber qué escribir en cada fila.
//
// Las secciones se escriben con la grafía que la hoja ya usa, **espacio final de «ASEO »
// incluido**. Ese espacio NO se limpia: es una sola grafía con una verruga, y tocarla no gana
// nada. Lo de Falabella era otra cosa —dos grafías distintas peleando por la misma fila— y por
// eso sí se unificó el 12/11/2026, una vez medido que nada aguas abajo lee la columna C: ninguna
// fórmula de las 8 hojas la referencia, no hay tablas dinámicas en toda la planilla y el filtro
// de PICKING no tiene criterios. Ver la cabecera de `FALABELLA_EN_HOJA`.
//
// ── EL COLOR ALTERNA MIRANDO AL DÍA ANTERIOR ──────────────────────────────────────────────────
//
// Cada día va en cian o amarillo, alternados, para separarlos de un vistazo. La regla NO es por
// número par o impar de la fecha: eso se rompe al cambiar de mes, donde el 31 y el 1 son los dos
// impares y saldrían dos días del mismo color seguidos. La regla es la que usa una persona:
// mirar de qué color es el día de arriba y poner el otro.

import type { MovimientoPlanilla } from './armarPlanilla';
import { parejasDeCelda } from './parejasCelda';

/** Los dos colores que la hoja alterna, leídos de ella el 06/11/2026. */
export const CIAN = '#00FFFF';
export const AMARILLO = '#FFFF00';

/** La grafía EXACTA de cada sección en la columna C. Ver la cabecera sobre el espacio final. */
export const SECCION_EN_HOJA: Record<string, string> = {
  Comida: 'COMIDA',
  Aseo: 'ASEO ',
  Hogar: 'HOGAR',
  Chocolates: 'CHOCOLATES',
};

/** La grafía de la fila de Falabella Full que esta planilla ESCRIBE, desde el 12/11/2026.
 *
 *  **Es una fila que nadie llena, y existe igual.** Falabella Full se abastece desde el CD, pero
 *  ese trabajo no se paga por esta planilla: el renglón está para que el bloque lo tenga, no para
 *  cobrar.
 *
 *  ── POR QUÉ SE UNIFICÓ, Y POR QUÉ RECIÉN AHORA ───────────────────────────────────────────────
 *
 *  La hoja traía DOS grafías, medidas el 10/11/2026 sobre las 45 filas con «fala» en la columna C
 *  desde el 23/07/2026:
 *
 *      |Fala full|        16 filas · 16 de 16 LUNES               · 0 con nombre en F
 *      |falabella full|   29 filas · 14 mié, 12 jue, 2 mar, 1 vie · 1 con nombre («Apoyo picking»)
 *
 *  Se reproducían tal cual porque **no se sabía** qué tabla dinámica o filtro de esa planilla
 *  compara la columna C en crudo. El 12/11/2026 se midió y el desconocido se cerró: ninguna
 *  fórmula de las 8 hojas lee `PICKING!C` —la única que toca esa hoja es el XLOOKUP del bono, que
 *  mira T y F—, no hay **ninguna** tabla dinámica en toda la planilla, y el filtro de PICKING no
 *  tiene criterios puestos. Nada aguas abajo depende de ese texto.
 *
 *  Unificada va en MAYÚSCULA porque es la regla que la hoja ya tiene: COMIDA, ASEO , HOGAR,
 *  CHOCOLATES y CONGELADOS. Las dos de Falabella eran las únicas que se salían. Ojo que «ASEO »
 *  conserva su espacio final: ese no se tocó, porque es un caso distinto —una sola grafía con una
 *  verruga, no dos grafías en pelea—.
 *
 *  **Por qué solo lunes y miércoles.** El jueves existió 12 veces seguidas y se cortó el
 *  08/10/2026 — los 4 jueves siguientes no la tienen. El martes son 2 filas (29/09 y 06/10) y el
 *  viernes 1 (02/10), las tres en esa misma ventana de dos semanas. Lo que está vivo hoy son los
 *  lunes —16 de 16, sin faltar uno— y los miércoles —14 de 15, y los últimos 4 seguidos—.
 *
 *  El coordinador pidió el 10/11/2026 que la fila siga existiendo vacía «como hasta ahora», y el
 *  12/11/2026 que las dos grafías se unifiquen. */
export const FALABELLA_EN_HOJA = 'FALABELLA FULL';

/** Los días de la semana que llevan la fila (0 = domingo). Medido, no supuesto: ver arriba. */
export const FALABELLA_DIAS: ReadonlySet<number> = new Set([1, 3]);

/** Las grafías que quedaron ESCRITAS en la hoja antes del 12/11/2026.
 *
 *  Siguen vivas en 45 filas históricas y hay que seguir reconociéndolas: si el registro dejara de
 *  saltearlas, avisaría «sección desconocida» sobre cada lunes y cada miércoles anterior a la
 *  unificación. Escribir una sola grafía y reconocer tres no es una inconsistencia: es la única
 *  forma de cambiar el texto sin reescribir la historia de una planilla compartida. */
export const FALABELLA_GRAFIAS_VIEJAS: readonly string[] = ['Fala full', 'falabella full'];

/** Todas las grafías de Falabella que hay que reconocer: la que se escribe y las dos viejas. */
const ES_FALABELLA: ReadonlySet<string> = new Set([FALABELLA_EN_HOJA, ...FALABELLA_GRAFIAS_VIEJAS]);

/** Las tres secciones que llevan una fila por tienda. Chocolates va aparte, por persona. */
const POR_TIENDA = ['Comida', 'Aseo', 'Hogar'] as const;

/** Cuántas filas de CONGELADOS se dejan en blanco al final de cada día.
 *
 *  **Dos, SIEMPRE — y el número no es del formato: es la gente.** Congelados lo hacen dos
 *  personas, que se reparten TODAS las tiendas del calendario de ese día según quién vino. Por
 *  eso van dos filas y no una por tienda: la unidad no es la tienda, es la persona.
 *
 *  Hasta el 09/11/2026 acá decía «dos, que es lo que la hoja viene teniendo». Eso describía la
 *  hoja sin explicarla, y dejaba la puerta abierta a «mejorarlo» haciendo que el número siguiera
 *  la asistencia. **No hay que hacerlo.** Confirmado por el coordinador y comprobado contra la
 *  hoja el 09/11/2026, 17 días seguidos del 19/10 al 10/11:
 *
 *      17 de 17 días → 2 filas de CONGELADOS
 *      26/10 y 05/11 → 2 filas, UN solo nombre (faltó uno de los dos)
 *
 *  Cuando falta uno se dejan igual los dos recuadros. Quitar el segundo perdería el lugar donde
 *  va quien cubre — ver abajo.
 *
 *  Se crean en blanco. Hasta el 30/12/2026 las completaba una persona, porque esta planilla no
 *  registraba congelados; desde ese día «Registrar en olas» las llena con lo de la vista
 *  Congelados, una persona por fila (`personasDeCongelados` en `registroOlas.ts`). No crearlas
 *  obligaría a insertar filas al medio después, que es peor.
 *
 *  **Qué se completa a mano:** la columna F lleva el nombre de la persona y la S siempre
 *  «Mario Patiño». Eso NO es el nombre de un turno: es la **cuenta de Odoo** del congelado,
 *  igual que «Pickers 2» es una cuenta. La usan Joe Idrovo y Haisemberg Garmendia, y en toda la
 *  historia de la hoja esos son los dos únicos nombres que aparecieron en esa F — 39 y 35 veces,
 *  contados el 10/11/2026. Así que la S vacía que deja este esqueleto no es un olvido: es lo que
 *  una persona llena, igual que el nombre.
 *
 *  ── EL RECUADRO VACÍO ES DE QUIEN CUBRE, NO UN HUECO ─────────────────────────────────────────
 *
 *  Hasta el 10/11/2026 acá decía que la fila del que falta «queda entera en blanco», y que ese
 *  blanco era el registro de que ese día fue uno solo. **Era una lectura equivocada del dato.**
 *  Cruzando la hoja contra Odoo ese día:
 *
 *      26/10  hoja: solo Joe   ← en blanco    Odoo: Mario Patiño 16 · Pickers 16: **12**
 *      05/11  hoja: solo Joe   ← en blanco    Odoo: Mario Patiño 25 · Pickers 16: **14**
 *
 *  Los dos únicos días con un recuadro vacío son exactamente los dos días que Christian Flores
 *  (Pickers 16) hizo MÁS congelados. No fue «trabajó uno solo»: faltó uno de los dos y Flores
 *  cubrió. Sus 26 operaciones de esos dos días no quedaron escritas en ningún lado — ni ahí, ni
 *  en sus filas de seco, porque esta planilla descarta los movimientos de congelados.
 *
 *  **Desde el 10/11/2026, por decisión del coordinador: el que cubre va en el recuadro vacío**,
 *  con su nombre en F y «Mario Patiño» en S, que es la cuenta con la que pickea. No hace falta
 *  nada de código: la estructura ya era esa, solo que nunca se había puesto un tercer nombre. */
const FILAS_CONGELADOS = 2;

/** Una fila del bloque a crear. */
export interface FilaNueva {
  /** Columna B. Vacía en todas menos la primera de cada grupo de tienda. */
  tienda: string;
  /** Columna C, con la grafía exacta de la hoja. */
  seccion: string;
}

/**
 * El color que le toca a un día, mirando el del día anterior.
 *
 * Sin color anterior —el primer día de la hoja, o una lectura que falló— arranca en cian, que es
 * el que la hoja venía usando para los días impares. Es una convención, no un dato: lo que
 * importa es que dos días seguidos nunca compartan color.
 */
export function colorAlternado(anterior: string | null | undefined): string {
  if (!anterior) return CIAN;
  return anterior.toUpperCase() === AMARILLO ? CIAN : AMARILLO;
}

/**
 * El día de la semana de una fecha `YYYY-MM-DD`, 0 = domingo. `null` si no es una fecha.
 *
 * Va por `Date.UTC` y `getUTCDay()` **a propósito**. `new Date('2026-11-11').getDay()` devuelve
 * martes en Chile: la cadena se lee como medianoche UTC y el `getDay()` local la corre tres horas
 * atrás. Un off-by-one de un día acá pondría la fila del lunes en el bloque del domingo, y sería
 * invisible — la fila saldría igual, solo el día equivocado.
 */
export function diaDeSemana(fechaISO: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((fechaISO ?? '').trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  // Un «2026-13-45» pasa el formato y `Date.UTC` lo **rueda** a otro mes sin avisar: devolvería un
  // día de la semana perfectamente plausible para una fecha que no existe. El viaje de ida y
  // vuelta es lo único que lo atrapa.
  if (d.toISOString().slice(0, 10) !== m[0]) return null;
  return d.getUTCDay();
}

/** La fila de Falabella Full si el día la lleva, o `null`. Una sola grafía desde el 12/11/2026. */
export function filaFalabella(fechaISO: string): string | null {
  const d = diaDeSemana(fechaISO);
  return d != null && FALABELLA_DIAS.has(d) ? FALABELLA_EN_HOJA : null;
}

/**
 * Las filas del bloque de un día.
 *
 * `cods` son las tiendas del día **en el orden del calendario**, que es el mismo que la planilla
 * muestra. `movimientos` dice cuántas filas lleva cada sección: una por cada par persona-cuenta
 * que la hizo (ver `parejasCelda.ts`), y en chocolates una por persona del día entero.
 *
 * Cada sección de cada tienda lleva **al menos una fila**, tenga carga o no: una tienda del día
 * sin fila no se puede llenar después sin insertar en el medio, y en la hoja las tiendas sin carga
 * están igual, con sus tres filas vacías. Las filas de más de una sección van juntas, debajo de la
 * primera de esa sección.
 */
export function filasEsqueleto(
  cods: string[], movimientos: MovimientoPlanilla[], fechaISO: string,
): FilaNueva[] {
  const filas: FilaNueva[] = [];

  const vistas = new Set<string>();
  for (const cod of cods) {
    if (vistas.has(cod)) continue;   // el calendario puede repetir un adelanto
    vistas.add(cod);
    let primera = true;
    for (const s of POR_TIENDA) {
      const cuantas = Math.max(1, parejasDeCelda(movimientos, cod, s).length);
      for (let i = 0; i < cuantas; i++) {
        filas.push({ tienda: primera ? cod : '', seccion: SECCION_EN_HOJA[s] });
        primera = false;
      }
    }
  }

  // Chocolates: una fila por persona distinta del día. Si nadie hizo, igual va una, para que la
  // fila exista y se pueda completar a mano.
  const personas = new Set<string>();
  for (const m of movimientos) {
    if (m.seccion !== 'Chocolates') continue;
    if (m.estado !== 'done' && m.estado !== 'assigned') continue;
    const p = (m.picker ?? '').trim();
    if (p) personas.add(p);
  }
  const cuantosChoc = Math.max(1, personas.size);
  for (let i = 0; i < cuantosChoc; i++) {
    filas.push({ tienda: '', seccion: SECCION_EN_HOJA.Chocolates });
  }

  for (let i = 0; i < FILAS_CONGELADOS; i++) {
    filas.push({ tienda: '', seccion: 'CONGELADOS' });
  }

  // Falabella Full al cierre. La posición dentro del bloque no importa —en la hoja sale última el
  // 04/11 y metida ENTRE dos filas de chocolates el 09/11—, así que va al final, que es donde no
  // corre nada de lo que ya estaba.
  const fala = filaFalabella(fechaISO);
  if (fala) filas.push({ tienda: '', seccion: fala });

  return filas;
}

/** Un tramo de filas de la columna B que va combinado, en índices 0-based dentro del bloque. */
export interface GrupoTienda {
  /** Primera fila del grupo, la que lleva el código. */
  desde: number;
  /** Última fila del grupo, inclusive. */
  hasta: number;
}

/**
 * Qué tramos de la columna B hay que combinar: uno por tienda, sobre sus secciones.
 *
 * ── POR QUÉ HACE FALTA CALCULARLOS ────────────────────────────────────────────────────────────
 *
 * La hoja viene prearmada hasta la fila ~42.999 con la columna B combinada **cada tres filas, de
 * corrido**, desde un ancla fija. Esa rejilla no sirve: un bloque no mide un múltiplo de tres
 * —después de las tiendas vienen las de chocolates, las dos de congelados y, los lunes y
 * miércoles, la de Falabella Full— así que cada día empieza corrido respecto del anterior.
 * Medido el 19/11/2026: el bloque del 18 terminó en la fila 36.904 y el del 19 arrancó en la
 * 36.905, que cae en mitad del grupo prearmado 36.903–36.905.
 *
 * Así que las combinaciones se ponen sobre los grupos REALES, calculados acá.
 *
 * ── DÓNDE TERMINA UN GRUPO ────────────────────────────────────────────────────────────────────
 *
 * Un grupo arranca en una fila con código de tienda y sigue mientras las siguientes vengan sin
 * código. Pero **se corta antes de una sección que no es de tienda**: chocolates, congelados y
 * Falabella Full también vienen con la columna B vacía, y sin este corte quedarían absorbidas por
 * la última tienda del día — su recuadro se estiraría seis filas de más.
 *
 * Un grupo de una sola fila no se devuelve: combinar una celda consigo misma no es nada, y la API
 * de Sheets lo rechaza.
 */
export function gruposDeTienda(filas: readonly FilaNueva[]): GrupoTienda[] {
  const propias = new Set<string>(POR_TIENDA.map(s => SECCION_EN_HOJA[s]));
  const grupos: GrupoTienda[] = [];
  let actual: GrupoTienda | null = null;

  const cerrar = () => {
    if (actual && actual.hasta > actual.desde) grupos.push(actual);
    actual = null;
  };

  filas.forEach((f, i) => {
    if (!propias.has(f.seccion)) { cerrar(); return; }
    if (f.tienda.trim()) { cerrar(); actual = { desde: i, hasta: i }; return; }
    if (actual) actual.hasta = i;
    // Una sección de tienda sin código y sin grupo abierto no puede pertenecer a nadie: se deja
    // sin combinar en vez de colgarla del grupo anterior, que sería inventarle una tienda.
  });
  cerrar();

  return grupos;
}

/** Una combinación ya existente en la hoja, en filas 0-based con el final EXCLUSIVO, que es como
 *  las devuelve la API de Sheets. */
export interface CombinacionExistente {
  startRowIndex: number;
  /** Exclusivo: una combinación de las filas 1 a 3 llega como `{start: 0, end: 3}`. */
  endRowIndex: number;
}

/**
 * Hasta dónde hay que estirar el `unmergeCells` para no partir ninguna combinación por la mitad.
 *
 * ── EL BUG QUE ESTO ARREGLA ───────────────────────────────────────────────────────────────────
 *
 * `unmergeCells` **exige que el rango no cruce una combinación por la mitad**. No la recorta: si
 * el rango empieza o termina dentro de una, la llamada entera falla con 400 y el bloque no se
 * crea. El 20/11/2026 el registro del día murió con «No se pudo crear el día en la planilla de
 * olas» por exactamente esto, en el primer día que corrió el arreglo del #821.
 *
 * La rejilla prearmada de la hoja combina la columna B **cada tres filas desde un ancla fija**, y
 * un bloque casi nunca mide un múltiplo de tres: 3 por tienda, más las de chocolates, más las dos
 * de congelados, más la de Falabella los lunes y miércoles. Medido el 20/11/2026: el bloque
 * arrancaba en la fila 36.999 —que sí calzaba con el inicio de la combinación 36.999–37.001— y
 * terminaba en la 37.078, que es la **segunda** fila de la combinación 37.077–37.079. Ahí se
 * partía.
 *
 * Que el inicio calzara ese día fue casualidad: con otro largo de bloque se parte del otro lado.
 * Por eso se miran los dos extremos y no solo el final.
 *
 * ── POR QUÉ ESTIRAR Y NO SOLTAR UNA POR UNA ───────────────────────────────────────────────────
 *
 * Soltar cada combinación con su propio rango también funcionaría, pero son ~30 por bloque y la
 * rejilla llega hasta la fila ~42.999: una petición con 30 `unmergeCells` donde hoy va una. Un
 * solo rango estirado hace lo mismo en una.
 *
 * Lo que se suelta de más son **como mucho dos filas a cada lado**, siempre de la rejilla
 * prearmada y siempre con la columna B vacía. Hacia abajo es territorio virgen. Hacia arriba
 * solo puede alcanzar la cola del bloque anterior, que son filas de CONGELADOS —sin código de
 * tienda, así que nunca están combinadas por nosotros—. Las combinaciones que este módulo pone
 * (`gruposDeTienda`) terminan dentro de su propio bloque y no cruzan el borde.
 */
export function rangoASoltar(
  desde: number, hasta: number, combinaciones: readonly CombinacionExistente[],
): { startRowIndex: number; endRowIndex: number } {
  // `desde`/`hasta` vienen 1-based y con el final inclusivo, que es como se habla de las filas de
  // la hoja. El rango de la API es 0-based con el final exclusivo.
  let inicio = desde - 1;
  let fin = hasta;

  for (const m of combinaciones) {
    if (!Number.isFinite(m?.startRowIndex) || !Number.isFinite(m?.endRowIndex)) continue;
    if (m.endRowIndex <= m.startRowIndex) continue;           // una combinación vacía no existe
    if (m.endRowIndex <= inicio || m.startRowIndex >= fin) continue;   // no toca el bloque
    if (m.startRowIndex < inicio) inicio = m.startRowIndex;
    if (m.endRowIndex > fin) fin = m.endRowIndex;
  }

  return { startRowIndex: inicio, endRowIndex: fin };
}

/**
 * Las tres fórmulas de una fila, con su número ya puesto.
 *
 * Son las que la hoja tiene en todas sus filas y de las que cuelga el cruce del bono. Crear una
 * fila sin ellas dejaría ese día fuera del cálculo sin ningún error visible:
 *
 * - **T** `=CONCATENATE(A;S)` — la llave con que `Tiempo Picking` busca el nombre de la persona.
 * - **U** mira la fila de ARRIBA cuando la tienda está en blanco, que es como arrastra el código
 *   por el grupo. Por eso `filaAnterior` importa: en la primera fila del bloque apunta a la
 *   última del bloque previo, igual que en el resto de la hoja.
 * - **X** `=W-V`, la duración.
 */
export function formulasDe(fila: number): { T: string; U: string; X: string } {
  return {
    T: `=CONCATENATE(A${fila};S${fila})`,
    U: `=IF($A${fila}="";"";IF($B${fila}<>"";REGEXREPLACE($B${fila};"^\\d+";"");U${fila - 1}))`,
    X: `=W${fila}-V${fila}`,
  };
}

/** Un resumen en palabras de lo que se va a crear, para el cuadro de confirmación. */
export function describirEsqueleto(filas: FilaNueva[]): string {
  const tiendas = filas.filter(f => f.tienda).length;
  const choc = filas.filter(f => f.seccion === SECCION_EN_HOJA.Chocolates).length;
  const cong = filas.filter(f => f.seccion === 'CONGELADOS').length;
  const fala = filas.some(f => ES_FALABELLA.has(f.seccion));
  // Las filas de tienda que pasan de tres por tienda. Sin nombrarlas, la cuenta del resumen no
  // cerraría: «29 tiendas × 3» son 87 y el bloque tendría 88.
  const deTienda = new Set<string>(POR_TIENDA.map(s => SECCION_EN_HOJA[s]));
  const extra = filas.filter(f => deTienda.has(f.seccion)).length - tiendas * POR_TIENDA.length;
  return `${filas.length} filas: ${tiendas} ${tiendas === 1 ? 'tienda' : 'tiendas'} × 3 secciones, ` +
         (extra > 0
           ? `${extra} ${extra === 1 ? 'fila' : 'filas'} de más donde dos personas hicieron la misma sección, `
           : '') +
         `${choc} de chocolates y ${cong} de congelados en blanco` +
         (fala ? ', más la de Falabella Full' : '');
}

/** Las secciones que la hoja tiene y esta planilla **no** llena: las completa una persona, o
 *  nadie. `registroOlas` las saltea en silencio.
 *
 *  Acá vivía `SECCIONES_CONOCIDAS`, y **nadie la importaba**: la lista de lo que se saltea estaba
 *  escrita a mano dentro de `registroOlas`, con «CONGELADOS» literal. Por eso «Fala full» caía en
 *  la rama de sección desconocida y sacaba un aviso falso en cada registro de lunes o miércoles —
 *  comprobado el 10/11/2026 contra el bloque del 09/11, que ya la tenía. Un export que nadie usa
 *  no es documentación: es una copia que se puede separar de la que manda. */
export const SECCIONES_A_MANO: readonly string[] = ['CONGELADOS', ...ES_FALABELLA];
