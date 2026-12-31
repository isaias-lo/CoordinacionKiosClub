// Las pestañas de FÓRMULAS del respaldo: «Todo», «Días hábiles», «Bono», «Bono del equipo» y «Léeme». Módulo puro: arma
// lo que se escribe; `lib/respaldoSheet.ts` lo escribe UNA vez, cuando la pestaña no existe, para no
// pisar lo que la jefatura cambie después (los parámetros del bono, quién es indefinido, la hora real
// de salida de un día especial).
//
// ── POR QUÉ FÓRMULAS (aprobado el 26/12/2026) ──────────────────────────────────────────────────
//
// «Todo» y «Bono» son fórmulas para que la jefatura y el analista vean cómo se calcula y opinen: la
// app escribe los datos («Resumen diario», «Días hábiles») y las fórmulas hacen la cuenta.
//
// ── LAS COLUMNAS DE «RESUMEN DIARIO», POR NOMBRE ───────────────────────────────────────────────
//
// Las fórmulas apuntan a la letra que cada columna tiene AL CREARLAS, buscada por su nombre
// (`columnaDe`). Si después alguien mueve una columna en la hoja, Sheets corre las referencias solo.
//
// ── LA HOJA ESTÁ EN es_ES ──────────────────────────────────────────────────────────────────────
//
// Medido el 26/12/2026: el respaldo y la hoja de olas están en `es_ES` (coma decimal), así que los
// argumentos van con «;», como las fórmulas de la hoja de Mario. Los nombres de función van en inglés,
// que es como la API los devuelve. No se escribe ningún decimal en una fórmula: 9,5 h es `19/2`.
// Si la hoja cambiara a una configuración con punto decimal, `paraLocale` pasa los «;» a «,».

import { fmtHoraChile, odooDateToISO } from '@/lib/fechaChile';
import { claveDeEncabezado } from './respaldoProductividad';

export type Celda = string | number;

/**
 * En el orden en que se crean: «Bono» usa «Todo» y «Días hábiles», y «Bono del equipo» usa «Bono»: tienen que existir
 * antes. Una pestaña nueva en esta lista se crea sola en la próxima copia al respaldo (`completarPlanilla`), sin tocar
 * las que ya están.
 */
export const PESTANAS_DE_FORMULAS = ['Todo', 'Días hábiles', 'Bono', 'Bono del equipo', 'Léeme'] as const;
export type PestanaDeFormulas = typeof PESTANAS_DE_FORMULAS[number];

/** Lo que se escribe en una pestaña nueva, desde A1. */
export interface Contenido {
  valores: Celda[][];
  /** Celdas a combinar: fila y columnas `[desde, hasta)`, todo desde 0. */
  combinar?: Array<{ fila: number; desde: number; hasta: number }>;
  /** Filas en negrita (desde 0). */
  negrita?: number[];
  /** Filas fijas arriba. */
  fijas?: number;
  /** Listas desplegables: filas y columnas `[desde, hasta)`, todo desde 0. Solo se puede elegir un valor de la lista. */
  validaciones?: Array<{ filaDesde: number; filaHasta: number; colDesde: number; colHasta: number; valores: string[]; ayuda: string }>;
}

/** 0 → A, 25 → Z, 26 → AA. */
export function letra(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** La letra de la columna de «Resumen diario» que se llama así, sin importar acentos ni mayúsculas. */
export function columnaDe(encabezados: readonly string[], nombre: string): string {
  const i = encabezados.findIndex(h => claveDeEncabezado(h) === claveDeEncabezado(nombre));
  if (i < 0) throw new Error(`«Resumen diario» no tiene la columna «${nombre}».`);
  return letra(i);
}

/** La fórmula para la configuración de la hoja: con coma decimal va tal cual; con punto, «;» → «,». */
export function paraLocale(formula: string, locale: string): string {
  let comaDecimal = true;
  try { comaDecimal = new Intl.NumberFormat(locale.replace('_', '-')).format(1.5).includes(','); } catch { /* es_ES */ }
  if (comaDecimal || !formula.startsWith('=')) return formula;
  let out = '';
  let enTexto = false;
  for (const ch of formula) {
    if (ch === '"') enTexto = !enTexto;
    out += !enTexto && ch === ';' ? ',' : ch;
  }
  return out;
}

// ── «Todo»: cada persona una sola vez, con lo de cada área ────────────────────────────────────

/** Cuántas personas caben: en diciembre fueron 30 cuentas. */
export const FILAS_DE_PERSONAS = 100;
/** La primera fila de personas en «Todo» (desde 1, como la hoja). */
export const PRIMERA_FILA_TODO = 4;

export function contenidoTodo(encResumen: readonly string[]): Contenido {
  const RD = "'Resumen diario'";
  const col = (nombre: string) => { const l = columnaDe(encResumen, nombre); return `${RD}!$${l}$2:$${l}`; };
  const fecha = col('Fecha'), clave = col('Clave'), area = col('Área'), persona = col('Persona');
  const sku = col('SKU'), uOdoo = col('Unidades Odoo'), horas = col('Horas reales');
  const uHoja = col('Unidades hoja'), nv = col('No validadas a tiempo');
  const enRango = `${fecha};">="&$B$1;${fecha};"<="&$D$1`;

  const valores: Celda[][] = [
    // Desde el 24/12/2026 (la marcha blanca); a partir de enero, el mes en curso solo. Con `TO_DATE`: `MAX`
    // devuelve el número sin formato y la hoja mostraba «46380» en vez de la fecha (visto el 26/12/2026).
    ['Desde', '=TO_DATE(MAX(DATE(2026;12;24);EOMONTH(TODAY();-1)+1))', 'Hasta', '=TO_DATE(EOMONTH(B1;0))',
      'Cambia «Desde» y «Hasta» para ver otro período. Todo sale de «Resumen diario».'],
    ['', 'Seco', '', '', 'Chocolates', '', '', 'Congelados', '', '', 'Total'],
    ['Persona', 'SKU', 'Unidades', 'Horas', 'SKU', 'Unidades', 'Horas', 'SKU', 'Unidades', 'Horas',
      'SKU total', 'Unidades total', 'Horas total', 'SKU / h', 'Días', 'Unidades hoja', 'No validadas a tiempo', 'Clave'],
  ];
  for (let i = 0; i < FILAS_DE_PERSONAS; i++) {
    const n = PRIMERA_FILA_TODO + i;
    const k = `$R${n}`;
    const si = (f: string) => `=IF(${k}="";"";${f})`;
    const suma = (columna: string, enArea?: string) =>
      `SUMIFS(${columna};${clave};${k}${enArea ? `;${area};"${enArea}"` : ''};${enRango})`;
    valores.push([
      // El nombre como se escribe en el resumen, sin «(Apoyo)».
      si(`REGEXREPLACE(INDEX(FILTER(${persona};${clave}=${k});1);"\\s*\\(Apoyo\\)\\s*$";"")`),
      si(suma(sku, 'Seco')), si(suma(uOdoo, 'Seco')), si(suma(horas, 'Seco')),
      si(suma(sku, 'Chocolates')), si(suma(uOdoo, 'Chocolates')), si(suma(horas, 'Chocolates')),
      si(suma(sku, 'Congelados')), si(suma(uOdoo, 'Congelados')), si(suma(horas, 'Congelados')),
      si(`B${n}+E${n}+H${n}`), si(`C${n}+F${n}+I${n}`), si(`D${n}+G${n}+J${n}`),
      si(`IF(M${n}=0;"";ROUND(K${n}/M${n};1))`),
      si(`COUNTUNIQUEIFS(${fecha};${clave};${k};${enRango})`),
      si(suma(uHoja)), si(suma(nv)),
      // La lista de personas: una fórmula que se derrama hacia abajo. Las de abajo, vacías.
      i === 0 ? `=IFERROR(SORT(UNIQUE(FILTER(${clave};${fecha}>=$B$1;${fecha}<=$D$1;${clave}<>"")));"")` : '',
    ]);
  }
  return {
    valores,
    combinar: [{ fila: 1, desde: 1, hasta: 4 }, { fila: 1, desde: 4, hasta: 7 }, { fila: 1, desde: 7, hasta: 10 }, { fila: 1, desde: 10, hasta: 17 }],
    negrita: [0, 1, 2],
    fijas: 3,
  };
}

// ── «Días hábiles»: feriados y días especiales ────────────────────────────────────────────────

/**
 * Los feriados nacionales de Chile del 08/12/2026 a fines de 2027, con la regla de la ley: San Pedro
 * y San Pablo y el Encuentro de Dos Mundos se corren al lunes (ley 19.668), el de los Pueblos
 * Indígenas es el día del solsticio (ley 21.357). Los que caen en fin de semana no cambian los días
 * hábiles, pero están para que la lista se lea completa. Se confirma con la lista oficial cada
 * diciembre (lo dice «Léeme»).
 */
export const FERIADOS_CHILE: ReadonlyArray<{ fecha: string; nombre: string }> = [
  { fecha: '2026-12-08', nombre: 'Inmaculada Concepción' },
  { fecha: '2026-12-25', nombre: 'Navidad' },
  { fecha: '2027-01-01', nombre: 'Año Nuevo' },
  { fecha: '2027-03-26', nombre: 'Viernes Santo' },
  { fecha: '2027-03-27', nombre: 'Sábado Santo' },
  { fecha: '2027-05-01', nombre: 'Día del Trabajo' },
  { fecha: '2027-05-21', nombre: 'Glorias Navales' },
  { fecha: '2027-06-21', nombre: 'Día de los Pueblos Indígenas (solsticio)' },
  { fecha: '2027-06-28', nombre: 'San Pedro y San Pablo (el 29 cae martes: se corre al lunes)' },
  { fecha: '2027-07-16', nombre: 'Virgen del Carmen' },
  { fecha: '2027-08-15', nombre: 'Asunción de la Virgen' },
  { fecha: '2027-09-18', nombre: 'Independencia Nacional' },
  { fecha: '2027-09-19', nombre: 'Glorias del Ejército' },
  { fecha: '2027-10-11', nombre: 'Encuentro de Dos Mundos (el 12 cae martes: se corre al lunes)' },
  { fecha: '2027-10-31', nombre: 'Día de las Iglesias Evangélicas y Protestantes' },
  { fecha: '2027-11-01', nombre: 'Todos los Santos' },
  { fecha: '2027-12-08', nombre: 'Inmaculada Concepción' },
  { fecha: '2027-12-25', nombre: 'Navidad' },
];

/** Los días especiales decididos el 26/12/2026: el 24/12 (se salió cerca de las 14:00) y el 31/12. */
export const DIAS_ESPECIALES: ReadonlyArray<{ fecha: string; nombre: string }> = [
  { fecha: '2026-12-24', nombre: 'Nochebuena: se salió temprano' },
  { fecha: '2026-12-31', nombre: 'Fin de año: la hora real se confirma ese día' },
];

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const diaDeLaSemana = (fecha: string) => DIAS[new Date(`${fecha}T12:00:00Z`).getUTCDay()];

/** Filas vacías con fórmulas, para que la jefatura agregue un día sin tener que escribirlas. */
export const FILAS_LIBRES_DIAS = 40;

export const ENCABEZADO_DIAS = ['Fecha', 'Día', 'Feriado', 'Especial', 'Qué es', 'Último validado',
  'Hora de salida', 'Horas trabajadas', 'Horas del turno', 'Vale'];

/**
 * Las fórmulas de una fila de «Días hábiles» (desde 1, como la hoja).
 *
 * - Horas trabajadas, en un día especial: de las 8:00 a la hora de salida, menos 1 h de colación si
 *   se salió después de las 14:00. El 24/12, de 8:00 a 14:00, son 6 h, como el ejemplo del
 *   coordinador.
 * - Horas del turno sin colación: lunes 9,5, martes a jueves 8,5, viernes 7.
 * - Vale: un feriado 0; un día especial, horas trabajadas ÷ horas del turno (decisión del 26/12); un
 *   día especial sin hora de salida todavía, 1.
 */
export function formulasDeDia(r: number): [string, string, string] {
  return [
    `=IF(D${r}<>"Sí";"";IF(G${r}="";"";MAX(0;(G${r}-TIME(8;0;0))*24-IF(G${r}>TIME(14;0;0);1;0))))`,
    `=IF(A${r}="";"";CHOOSE(WEEKDAY(A${r};2);19/2;17/2;17/2;17/2;7;0;0))`,
    `=IF(A${r}="";"";IF(C${r}="Sí";0;IF(D${r}="Sí";IF(OR(H${r}="";I${r}=0);1;MIN(1;ROUND(H${r}/I${r};2)));1)))`,
  ];
}

export function contenidoDiasHabiles(): Contenido {
  const dias = [
    ...FERIADOS_CHILE.map(f => ({ ...f, feriado: true })),
    ...DIAS_ESPECIALES.map(e => ({ ...e, feriado: false })),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const valores: Celda[][] = [ENCABEZADO_DIAS];
  dias.forEach((d, i) => {
    const r = i + 2;
    valores.push([d.fecha, diaDeLaSemana(d.fecha), d.feriado ? 'Sí' : '', d.feriado ? '' : 'Sí', d.nombre, '', '', ...formulasDeDia(r)]);
  });
  for (let i = 0; i < FILAS_LIBRES_DIAS; i++) {
    const r = dias.length + 2 + i;
    valores.push(['', '', '', '', '', '', '', ...formulasDeDia(r)]);
  }
  return { valores, negrita: [0], fijas: 1 };
}

// ── «Bono»: las fórmulas de la hoja de Mario, con la meta de 6 h 30 por día hábil ─────────────

/** La fila del encabezado de la tabla del bono (desde 1) y la primera persona. */
export const FILA_ENCABEZADO_BONO = 13;
export const PRIMERA_FILA_BONO = FILA_ENCABEZADO_BONO + 1;

export function contenidoBono(): Contenido {
  const ultima = PRIMERA_FILA_BONO + FILAS_DE_PERSONAS - 1;
  const t = (c: string) => `${c}${PRIMERA_FILA_BONO}:${c}${ultima}`;
  const DH = "'Días hábiles'";
  const valores: Celda[][] = [
    ['Desde', "=TO_DATE('Todo'!B1)", 'Hasta', "=TO_DATE('Todo'!D1)"],
    ['$ por punto', 2, 'como la hoja de Mario (B1)'],
    ['Tope por persona', '', 'vacío = sin tope, como la hoja de Mario (G2)'],
    ['Meta: horas por día hábil', 6.5, 'decidido el 24/12/2026; vacaciones y licencias no se descuentan (26/12)'],
    ['Días hábiles',
      `=NETWORKDAYS(B1;D1;IFERROR(FILTER(${DH}!A2:A;${DH}!C2:C="Sí");DATE(1900;1;1)))`
      + `-SUMPRODUCT((${DH}!A2:A>=B1)*(${DH}!A2:A<=D1)*(${DH}!D2:D="Sí")*(1-IFERROR(${DH}!J2:J*1;1)))`,
      'lunes a viernes, menos feriados; un día especial vale su parte («Días hábiles»)'],
    ['Meta de horas', '=B4*B5', 'en la hoja de Mario son 145 h fijas (D1)'],
    ['Mínimo de unidades', `=IFERROR(PERCENTILE(FILTER(${t('E')};${t('B')}="Seco";${t('D')}="Sí";${t('E')}>0);1/5);0)`,
      'percentil 20 de los de Seco que terminan el mes, como la hoja; no aplica a «Congelados- Chocolate»'],
    ['Objetivo (CPH)', `=IFERROR(AVERAGE(FILTER(${t('I')};${t('B')}="Seco";${t('I')}>0));0)`,
      'promedio de los CPH de Seco, contando a todos'],
    ['Factor ritmo: piso', 0.75, 'como la hoja (D3)'],
    ['Factor ritmo: tope', 10, 'como la hoja (D2)'],
    ['Peso de las horas', 0.6, 'como la hoja (F2); la base es el resto'],
    [],
    ['Persona', 'Bloque', 'Indefinido', 'Termina mes', 'Unidades hoja', 'Horas reales', 'Cumplimiento horas',
      'Factor horas', 'CPH', 'Factor ritmo', 'Puntos', 'Cumple mínimo', 'Bono propuesto', '', '',
      'Persona', 'Indefinido', 'Termina mes', 'Bloque'],
  ];
  for (let i = 0; i < FILAS_DE_PERSONAS; i++) {
    const n = PRIMERA_FILA_BONO + i;
    const m = PRIMERA_FILA_TODO + i;
    const si = (f: string) => `=IF($A${n}="";"";${f})`;
    // Lo que la jefatura escribe a la derecha, buscado por nombre: así no se desalinea si cambia la lista.
    const deLaJefatura = (c: number) => `IFERROR(VLOOKUP($A${n};$P$${PRIMERA_FILA_BONO}:$S$${ultima};${c};FALSE);"")`;
    valores.push([
      `=IF('Todo'!A${m}="";"";'Todo'!A${m})`,
      si(`IF(${deLaJefatura(4)}<>"";${deLaJefatura(4)};IF('Todo'!G${m}+'Todo'!J${m}>'Todo'!D${m};"Congelados- Chocolate";"Seco"))`),
      si(deLaJefatura(2)),
      si(deLaJefatura(3)),
      si(`'Todo'!P${m}`),
      si(`'Todo'!M${m}`),
      si(`IF($B$6>0;MIN(F${n}/$B$6;1);0)`),
      si(`(1-$B$11)+$B$11*G${n}`),
      si(`IF(F${n}>0;E${n}/F${n};0)`),
      si(`IF($B$8>0;MAX($B$9;MIN($B$10;I${n}/$B$8));$B$9)`),
      si(`E${n}*J${n}*H${n}`),
      // El mínimo es de Seco: en la hoja de Mario, el bloque «Congelados- Chocolate» tiene «Si» escrito a
      // mano en «Cumplimiento min» (filas 38 a 41, leído el 26/12/2026), no la fórmula del mínimo.
      si(`IF(B${n}="Congelados- Chocolate";"Sí";IF(E${n}>=$B$7;"Sí";"No"))`),
      // Congelados- Chocolate cobra unidades × $, sin factores, como en la hoja.
      si(`IF(AND(C${n}="Sí";D${n}="Sí";L${n}="Sí");IF($B$3="";IF(B${n}="Congelados- Chocolate";E${n};K${n})*$B$2;`
        + `MIN(IF(B${n}="Congelados- Chocolate";E${n};K${n})*$B$2;$B$3));0)`),
    ]);
  }
  return {
    valores, negrita: [FILA_ENCABEZADO_BONO - 1], fijas: FILA_ENCABEZADO_BONO,
    // «Indefinido» y «Termina mes» (Q y R): solo «Sí» o «No». Las fórmulas comparan con «Sí» con tilde, y la hoja
    // de Mario usa «Si» sin tilde: escrito así, esa persona quedaba sin bono y sin ningún aviso (29/12/2026).
    validaciones: [{ filaDesde: PRIMERA_FILA_BONO - 1, filaHasta: ultima, colDesde: 16, colHasta: 18,
      valores: ['Sí', 'No'], ayuda: 'Elige Sí o No. Solo cuenta «Sí» con tilde.' }],
  };
}

// ── «Bono del equipo»: lo que se imprime (30/12/2026) ──────────────────────────────────────────
//
// «Bono» lista a todos los que pickearon: el 30/12 eran 46, y unos 19 de otras áreas, practicantes o apoyos. Pedido del
// coordinador: al imprimir, solo su equipo, quien tiene «Sí» en «Indefinido» o en «Termina mes»; los demás no se borran.
// «Bono» no se toca: la app lo escribe una sola vez y sus fórmulas cuentan a todos (el objetivo de CPH es el promedio de
// todos los de Seco). Esta pestaña muestra solo sus filas del equipo, Seco primero y por unidades, como la hoja de Mario.

/** La fila del encabezado de «Bono del equipo» (desde 1); debajo, la tabla que se derrama. */
export const FILA_ENCABEZADO_EQUIPO = 5;

export function contenidoBonoDelEquipo(): Contenido {
  const ultima = PRIMERA_FILA_BONO + FILAS_DE_PERSONAS - 1;
  const col = (c: string) => `Bono!${c}${PRIMERA_FILA_BONO}:${c}${ultima}`;
  const encabezado = contenidoBono().valores[FILA_ENCABEZADO_BONO - 1].slice(0, 13);
  return {
    valores: [
      ['Desde', '=TO_DATE(Bono!B1)', 'Hasta', '=TO_DATE(Bono!D1)',
        'Solo el equipo: quien tiene «Sí» en Indefinido o en Termina mes (pestaña «Bono», columnas Q y R). Los demás siguen en «Bono» y en «Todo».'],
      ['Meta de horas', '=Bono!B6', 'Días hábiles', '=Bono!B5'],
      ['Objetivo (CPH)', '=Bono!B8', 'Mínimo de unidades', '=Bono!B7', 'el objetivo es el promedio de todos los de Seco, como en «Bono»'],
      [],
      encabezado,
      [`=IFERROR(SORT(FILTER(Bono!A${PRIMERA_FILA_BONO}:M${ultima};(${col('C')}="Sí")+(${col('D')}="Sí"));2;FALSE;5;FALSE);`
        + '"Nadie tiene todavía «Sí» en Indefinido ni en Termina mes: márcalos en «Bono», columnas Q y R.")'],
    ],
    negrita: [FILA_ENCABEZADO_EQUIPO - 1],
    fijas: FILA_ENCABEZADO_EQUIPO,
  };
}

// ── Las personas de «Bono» en la columna P (29/12/2026) ────────────────────────────────────────
//
// A la derecha de «Bono» la jefatura marca, por nombre, quién es indefinido y quién termina el mes (P, Q, R y S).
// La columna A se llena sola (es una fórmula sobre «Todo»), pero la P no puede ser fórmula: si la lista cambiara de
// orden, los «Sí» de Q y R quedarían al lado de otra persona. Pedido del coordinador el 29/12/2026: que al copiar al
// respaldo las personas nuevas lleguen solas a la P, y él solo marque Q y R.

/**
 * Las personas de la columna A que todavía no están en la P, en el orden de A, y la fila (desde 1) donde escribirlas:
 * después de la última P con algo. Nunca borra, reordena ni rellena huecos: así lo marcado en Q, R y S sigue pegado a
 * su nombre. Se compara sin distinguir mayúsculas y con los espacios tal cual, como el VLOOKUP de las columnas C y D.
 * Lo que no cabe antes de `ultimaFila` sale en `sinLugar`.
 */
export function personasParaAgregar(
  enA: readonly unknown[], enP: readonly unknown[], ultimaFila = PRIMERA_FILA_BONO + FILAS_DE_PERSONAS - 1,
): { nombres: string[]; desdeFila: number; sinLugar: number } {
  const texto = (v: unknown) => (typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v));
  const clave = (s: string) => s.toLocaleLowerCase('es');
  const yaEstan = new Set(enP.map(texto).filter(s => s.trim() !== '').map(clave));
  const nuevos: string[] = [];
  for (const s of enA.map(texto)) {
    if (s.trim() === '' || yaEstan.has(clave(s))) continue;
    yaEstan.add(clave(s));
    nuevos.push(s);
  }
  let ultimaUsada = -1;
  enP.forEach((v, i) => { if (texto(v).trim() !== '') ultimaUsada = i; });
  const desdeFila = PRIMERA_FILA_BONO + ultimaUsada + 1;
  const lugar = Math.max(0, ultimaFila - desdeFila + 1);
  return { nombres: nuevos.slice(0, lugar), desdeFila, sinLugar: Math.max(0, nuevos.length - lugar) };
}

// ── «Léeme» ───────────────────────────────────────────────────────────────────────────────────

export const LEEME: ReadonlyArray<readonly [string, string, string]> = [
  ['Palabra', 'Qué es', 'De dónde sale'],
  ['SKU', 'Cada producto distinto de un movimiento. Un SKU que va a 30 tiendas cuenta 30; uno que Odoo partió en dos líneas del mismo movimiento cuenta 1.', 'Odoo: los productos de las líneas validadas (desde el 30/12/2026; antes, las líneas).'],
  ['Unidades Odoo', 'Las que salieron al validar, no las pedidas: si pidieron 50 y salieron 45, cuenta 45.', 'Odoo.'],
  ['Unidades hoja', 'Las unidades como las cuenta la hoja del bono: cada pack cerrado vale 1.', 'La regla de la hoja: lista de materiales, packs antes que masters.'],
  ['Horas reales', 'La unión de las tandas de la persona: cada minuto cuenta una vez aunque tenga varias tandas abiertas. Las tandas abiertas más de 7 h no suman tiempo.', 'Odoo: asignación y validación de cada tanda.'],
  ['No validadas a tiempo', 'Tandas que quedaron abiertas más de 7 h: sus SKU y unidades suman el día en que se validaron; su tiempo no.', 'Odoo; decisión del coordinador, 24/12/2026.'],
  ['Cómo se atribuyó', 'Lo anotado en Picking o en la Planilla, el registro de olas, la única persona en la cuenta ese día, un reparto o el dueño de la cuenta.', 'Picking, la hoja de olas y Ajustes.'],
  ['Clave', 'La persona sin tildes, mayúsculas ni «(Apoyo)»: con eso «Todo» junta a cada persona una sola vez.', 'La app.'],
  ['Todo', 'Cada persona una sola vez, con SKU, unidades y horas de cada área y los totales. Las horas de cada área se suman: si alguien tuvo tandas de dos áreas abiertas a la vez, ese rato cuenta en las dos (en diciembre fue el 0,5 % de las horas).', 'Fórmulas sobre «Resumen diario».'],
  ['Meta de horas', '6 h 30 por cada día hábil del mes, igual para todos: las vacaciones y licencias no se descuentan. Enero 2027: 20 días, 130 h. Reemplaza las 145 h fijas.', 'Decisiones del coordinador, 24 y 26/12/2026.'],
  ['Las 145 h', 'Las horas del mes en la hoja de Mario. Un número escrito a mano, sin cálculo conocido: 6,9 h por día en 21 días hábiles.', 'Hoja «Bono Picking», celda D1, «Hora Mensuales».'],
  ['Turno', 'Lunes de 8:00 a 18:30, martes a jueves de 8:00 a 17:30 y viernes de 8:00 a 16:00, con 1 h de colación. Sin colación: 42 h por semana, 8,4 h por día hábil, unas 182 h al mes.', 'Horario del CD.'],
  ['Por qué 6 h 30', 'Apenas sobre lo que se pickea de verdad (6,35 h por jornada completa) y justo el promedio de quien viene todos los días: las 11 cuentas de Seco con los 16 días hábiles del 1 al 23/12 hicieron 6,50 h por día hábil.', 'Odoo, 1 al 23/12/2026, con las horas como las cuenta la app.'],
  ['Días hábiles', 'Lunes a viernes, menos los feriados de la pestaña «Días hábiles». Un día especial vale su parte del turno. Sábados y feriados trabajados: las horas suman, los días no.', 'Pestaña «Días hábiles».'],
  ['Día especial', '«Sí» en «Especial». La salida es el último movimiento validado del día más 45 minutos (el 24/12: cerca de las 13:15, salida 14:00); si fue otra, la jefatura la escribe en «Hora de salida» y la app ya no la toca. Vale = horas trabajadas ÷ horas del turno de ese día; si se salió después de las 14:00 se descuenta 1 h de colación.', 'Decisión del coordinador, 26/12/2026.'],
  ['Feriados', 'Cargados con la ley para 2026 y 2027. Algunos cambian de fecha cada año: confirmar con la lista oficial cada diciembre y agregar los que falten.', 'Ley de feriados de Chile.'],
  ['La fórmula', 'Meta = 6,5 × días hábiles · Cumplimiento = MIN(horas ÷ meta ; 1) · Factor horas = 0,4 + 0,6 × cumplimiento · Puntos = unidades hoja × factor ritmo × factor horas.', 'Las columnas J a N de la hoja de Mario, con la meta en vez de D1.'],
  ['Congelados- Chocolate', 'Se paga por unidades × $2, sin factores: la meta de horas no le cambia nada.', 'Hoja de Mario, su propio bloque.'],
  ['Personas del bono', 'A la derecha de «Bono», en P, la app agrega sola a cada persona nueva; la jefatura marca en Q (indefinido) y R (termina el mes) «Sí» o «No» de la lista: solo cuenta «Sí» con tilde. En S, el bloque solo si hace falta; sin bloque escrito, va al de más horas. Si a alguien se le vence el contrato no se borra: se marca «No» en «Termina mes».', 'La jefatura, como en la hoja de Mario.'],
  ['Bono del equipo', 'Lo que se imprime: las filas de «Bono» de quien tiene «Sí» en Indefinido o en Termina mes, Seco primero y por unidades. Los demás no se borran: siguen en «Bono» y en «Todo».', 'Fórmulas sobre «Bono»; pedido del coordinador, 30/12/2026.'],
  ['Control', 'Un día por fila: lo copiado, cuánto de lo atribuido es seguro y lo dudoso. «Revisar» si hubo movimientos puestos al dueño de la cuenta, una cuenta con dos personas o alguien sin fila en la hoja del bono.', 'La app, cada vez que copia.'],
  ['Cierre nocturno', 'Cada noche, cerca de las 23:15, la app vuelve a copiar hoy y los dos días anteriores: lo que se valida tarde entra igual.', 'La app.'],
];

export function contenidoLeeme(): Contenido {
  return { valores: LEEME.map(f => [...f]), negrita: [0], fijas: 1 };
}

// ── Los días especiales: último movimiento validado + 45 minutos ──────────────────────────────

/** El último movimiento validado del día, como lo manda Odoo, o `null`. */
export function ultimoValidado(pedidos: ReadonlyArray<{ validadoEn: string | null }>): string | null {
  let max: string | null = null;
  let maxMs = -Infinity;
  for (const p of pedidos) {
    const iso = odooDateToISO(p.validadoEn ?? null);
    const ms = iso ? Date.parse(iso) : NaN;
    if (!Number.isNaN(ms) && ms > maxMs) { maxMs = ms; max = p.validadoEn; }
  }
  return max;
}

/** La hora de Chile («13:15») de una hora de Odoo, o vacío. */
export function horaChileDeOdoo(crudo: string | null | undefined): string {
  const iso = odooDateToISO(crudo ?? null);
  if (!iso) return '';
  const h = fmtHoraChile(iso);
  return /^\d{1,2}:\d{2}/.test(h) ? h.slice(0, 5).padStart(5, '0') : '';
}

/** La hora de Chile del último validado de cada día que se copia: lo que necesita `cambiosDiasEspeciales`. */
export function ultimosPorDia(
  dias: ReadonlyArray<readonly [string, ReadonlyArray<{ validadoEn: string | null }>]>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const [fecha, pedidos] of dias) {
    const hora = horaChileDeOdoo(ultimoValidado(pedidos));
    if (hora) out.set(fecha, hora);
  }
  return out;
}

/** «13:15» + 45 → «14:00». Pasada la medianoche, vuelve a empezar. */
export function sumarMinutos(hhmm: string, minutos: number): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim());
  if (!m) return '';
  const total = ((Number(m[1]) * 60 + Number(m[2]) + minutos) % 1440 + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** «24/12/2026», «2026-12-24» o el serial de Sheets → «2026-12-24»; si no se entiende, vacío. */
export function isoDeCelda(v: unknown): string {
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86_400_000)).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

/** La salida que pone la app: el último validado más 45 minutos (decisión del 26/12/2026). */
export const MINUTOS_DESPUES_DEL_ULTIMO = 45;

export interface CambioDiaEspecial {
  /** La fila de la hoja, desde 1. */
  fila: number;
  ultimo: string;
  /** Solo si la hora de salida es de la app: la que escribió la jefatura no se toca. */
  salida?: string;
}

/**
 * Qué escribir en «Último validado» y «Hora de salida» de los días especiales de los que hay dato.
 * `filas` son las columnas A:G desde la fila 2; `ultimos`, la hora de Chile del último validado por día.
 *
 * La hora de salida es de la app si está vacía o si es justo la que la app habría puesto con el último
 * validado anterior; cualquier otra la escribió la jefatura, y se respeta.
 */
export function cambiosDiasEspeciales(
  filas: ReadonlyArray<ReadonlyArray<unknown>>, ultimos: ReadonlyMap<string, string>,
): CambioDiaEspecial[] {
  const out: CambioDiaEspecial[] = [];
  filas.forEach((f, i) => {
    if (String(f[3] ?? '').trim().toLowerCase() !== 'sí') return;
    const ultimo = ultimos.get(isoDeCelda(f[0]));
    if (!ultimo) return;
    const antes = String(f[5] ?? '').trim().slice(0, 5);
    const salidaActual = String(f[6] ?? '').trim().slice(0, 5);
    const esDeLaApp = salidaActual === '' || (antes !== '' && salidaActual === sumarMinutos(antes, MINUTOS_DESPUES_DEL_ULTIMO));
    const salida = esDeLaApp ? sumarMinutos(ultimo, MINUTOS_DESPUES_DEL_ULTIMO) : undefined;
    if (ultimo === antes && (salida === undefined || salida === salidaActual)) return;
    out.push({ fila: i + 2, ultimo, ...(salida !== undefined ? { salida } : {}) });
  });
  return out;
}
