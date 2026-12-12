// De las auditorías de Odoo a la planilla «Auditorias_KIOSCLUB». Módulo puro: sin red ni UI.
// Decide QUÉ se escribe y DÓNDE; no escribe nada. La lectura y la escritura están en
// `lib/auditoriaSheet.ts`, y quien junta las dos cosas es `lib/registroAuditoria.ts`.
//
// ── LA PLANILLA, LEÍDA EL 02/12/2026 ──────────────────────────────────────────────────────────
//
// Es de otro equipo (dueño: analistadeoperaciones). Dos hojas importan:
//
//     DOCUMENTOS_ODOO  A ID_Movimiento   valor          ← se escribe
//                      B Fecha           ARRAYFORMULA   (sale de D; escribir ahí la rompe)
//                      C Referencia      valor          ← se escribe
//                      D Origen          valor          ← se escribe
//                      E «Pickers»       valor          ← se escribe: la CUENTA de la auditoría
//                      F Tienda, G Mov.  fórmula por fila, precargadas hasta la 5.102
//
//     MOVIMIENTOS      espejo POR POSICIÓN de la anterior: B2 = ARRAYFORMULA(DOCUMENTOS_ODOO!C2:C).
//                      A, C, D, E, H y L son fórmulas. A mano: F, G, I, J y K.
//                      J Picker   validación estricta contra Operarios!A   ← se escribe
//                      K Auditor  validación estricta contra Operarios!B   ← se escribe
//
// ── POR QUÉ SOLO SE AGREGA AL FINAL Y SE ESCRIBE VERIFICANDO LA REFERENCIA ────────────────────
//
// MOVIMIENTOS copia DOCUMENTOS fila por fila, pero sus columnas a mano (F..K) son valores sueltos.
// Si alguien insertara o reordenara filas en DOCUMENTOS, B..E de MOVIMIENTOS se correrían y F..K
// NO: cada auditor quedaría al lado de la auditoría equivocada, sin ningún error. Por eso:
//
//   - las filas nuevas van SIEMPRE debajo de la última ocupada, nunca en medio;
//   - J y K se escriben buscando la fila por su REFERENCIA (la B de MOVIMIENTOS), no por la
//     posición que se calculó antes;
//   - y nunca se pisa una celda que ya tiene algo: puede ser una corrección hecha a propósito.
//
// ── K ES PLATA ────────────────────────────────────────────────────────────────────────────────
//
//     BD_B!D = XLOOKUP(referencia; MOVIMIENTOS!B:B; MOVIMIENTOS!K:K)
//     B (bono de auditores) = SUMIFS(BD_B!F:F; BD_B!D:D; nombre; …)  → $1,5 por unidad
//
// El bono suma por el texto EXACTO de K. «JOSUÉ SUAZO» no suma en la fila «JOSUE SUAZO». Por eso
// K se escribe siempre con un texto copiado de la lista Operarios!B —y, si hay dos grafías, la que
// usa la hoja del bono—, nunca con el nombre como lo tenemos nosotros.
//
// ── DE DÓNDE SALE CADA NOMBRE ─────────────────────────────────────────────────────────────────
//
// K (auditor): el dueño de la cuenta de la auditoría en `picker_canonical_names`, siempre que el
// registro de olas de ese día no muestre la cuenta en manos de otra persona. Medido sobre
// 01/09 → 20/11/2026: donde esta regla da un nombre, coincide con lo que escribió el equipo en
// 1.091 de 1.116 filas. De las 25 restantes, 18 son de la cuenta «Calidad» en septiembre —cuando
// su dueño era otro— y 7 son préstamos sueltos (Diego Farr con la cuenta de Diego, por ejemplo).
//
// J (picker): quien hizo esa tienda y sección ese día según el registro de olas. Medido en
// noviembre: coincide con el equipo en 111 de 117, y en las 6 restantes olas coincide con la cuenta
// del movimiento original en Odoo.
//
// Lo que no se puede resolver sin adivinar —dos personas en la misma celda, una cuenta sin dueño,
// un nombre que no está en la lista— NO se escribe: se devuelve como aviso para completarlo a mano.

import { fechaChileDe, odooDateToISO } from '@/lib/fechaChile';
import { fechaDeOrigen } from './auditores';
import { categoriaDeOrigin } from '@/features/despacho/shared/aperturaOdoo';
import { movimientoDeApertura } from '@/features/despacho/shared/aperturaEnEtiqueta';
import { correccionPara, indiceCorrecciones, type CorreccionAuditor } from './correccionAuditor';
import { tiendaDeCadaFila, type FilaHoja } from './registroOlas';

// ── Tipos ──────────────────────────────────────────────────────────────────────────────────────

/** Una auditoría tal como llega de Odoo (`stock.picking`). */
export interface AuditoriaOdoo {
  /** `name`, p. ej. «99REC/DT/157499». */
  ref: string;
  origin: string;
  /** `state` de Odoo. */
  estado: string;
  /** `user_id[1]`: la cuenta con que se auditó. `''` si no tiene. */
  cuenta: string;
  /** `create_date` tal como lo da Odoo: UTC sin zona, «YYYY-MM-DD HH:MM:SS». */
  creadaEl: string;
  /** `date_done`, igual que `creadaEl`; `null` si no se validó. Ver `delRegistro`. */
  validadaEl?: string | null;
  /** Las líneas (`move_line_ids`): sin ninguna no hay nada que auditar. Ver `porValidar`. */
  lineas?: number;
}

/** Una fila de la hoja PICKING de olas, con su fecha (lo que devuelve `leerRegistro`). */
export type FilaOlas = FilaHoja & { fecha: string };

/** Una fila de `picker_canonical_names`. */
export interface CuentaConNombre {
  key: string;
  display_name: string | null;
  nombre_olas: string | null;
  /** El nombre de esa persona en la planilla de auditoría, si difiere del nuestro. */
  nombre_auditoria: string | null;
}

/** Una fila ya ocupada de DOCUMENTOS_ODOO. */
export interface FilaDocumentos {
  fila: number;
  /** Columna C. */
  ref: string;
  /** Columna E: la cuenta, como la cargó quien la escribió. */
  cuenta: string;
}

/** Una fila de MOVIMIENTOS. `ref` es lo que muestra su B (el espejo de DOCUMENTOS C). */
export interface FilaMovimientos {
  fila: number;
  ref: string;
  J: string;
  K: string;
}

/** Una fila a agregar al final de DOCUMENTOS_ODOO. */
export interface Alta {
  fila: number;
  /** ID_Movimiento. */
  A: string;
  /** Referencia de Odoo. */
  C: string;
  /** Origen, con los espacios dobles colapsados. */
  D: string;
  /** La cuenta de la auditoría. */
  E: string;
  /** La fecha del origen, `YYYY-MM-DD`. Para mostrar; no se escribe. */
  fecha: string;
}

/** Una celda de MOVIMIENTOS a escribir. Solo J o K: ver la cabecera. */
export interface EscrituraMovimientos {
  fila: number;
  columna: 'J' | 'K';
  valor: string;
  ref: string;
}

export type TipoAviso =
  | 'origen-sin-forma'        // no se le puede armar el ID: va a mano
  | 'fecha-imposible'         // el origen dice una fecha futura (pasó: «30/07/2028»)
  | 'sin-filas-con-formula'   // la hoja no tiene fórmulas de F/G donde iría la fila
  | 'filas-ocupadas'          // MOVIMIENTOS ya tiene datos donde caería la fila nueva
  | 'referencia-duplicada'    // la misma referencia en dos filas de MOVIMIENTOS
  | 'cuenta-distinta'         // la cuenta de la hoja no es la de Odoo hoy
  | 'sin-picker'              // J no se pudo resolver
  | 'sin-auditor'             // K no se pudo resolver
  | 'sin-validar';            // en Odoo todavía no se valida: entra cuando se valide

export interface Aviso {
  tipo: TipoAviso;
  ref?: string;
  detalle: string;
}

/** Por qué un nombre quedó sin resolver. Va al aviso tal cual. */
export type Resuelto = { nombre: string; corregido?: boolean } | { motivo: string };

// ── Qué entra en la planilla ──────────────────────────────────────────────────────────────────

/**
 * ¿Esta auditoría va en la planilla?
 *
 * La regla sale de lo que el equipo cargó: de 4.393 filas, las 4.393 son `99REC/DT/` (el despacho
 * a tiendas de Bodega Recoleta), todas `done`, y su origen EMPIEZA con la palabra de auditoría,
 * escrita de cualquier forma (AUDITORIA, auditoria, AUDIOTORIA, AUDITOARIA).
 *
 * Que EMPIECE importa: «Ajuste por Mala validación de Auditoria», «DEVOLUCION POR MERMA AL
 * AUDITAR» o «PEGADOS AUDITORIA …» la nombran pero no son auditorías, y el equipo nunca las cargó.
 * Tampoco los traslados de tienda (`43CUR/INT/…`) que Control Interno marca como auditoría: son
 * ajustes en la tienda, no la auditoría del CD.
 */
export function entraEnLaPlanilla(a: Pick<AuditoriaOdoo, 'ref' | 'estado' | 'origin'>): boolean {
  return esAuditoriaDelCD(a) && a.estado === 'done';
}

/** Una auditoría del CD —`99REC/DT/` y el origen que EMPIEZA con la palabra—, validada o no. */
function esAuditoriaDelCD(a: Pick<AuditoriaOdoo, 'ref' | 'origin'>): boolean {
  return a.ref.startsWith('99REC/DT/') && /^\s*AUD[A-ZÁÉÍÓÚ]*\s/i.test(a.origin ?? '');
}

/**
 * Una auditoría del CD que todavía no se valida en Odoo. Las canceladas no: no van a entrar nunca.
 *
 * Tampoco el RESTO que Odoo crea al validar una auditoría con diferencias: nace sin responsable, con
 * el mismo origen y sin líneas, y nadie tiene que hacerlo. El 11/12/2026, en 65POF, el aviso pedía
 * esperar «Comida 6» y «Aseo 2», que ya estaban validadas: eran los restos 160151 y 160165 de la
 * 160096 y la 160070, y en Odoo no se veían porque no están en ninguna tanda.
 *
 * Ni una SIN LÍNEAS: Odoo la tiene «En espera» porque no reservó nada, y nadie la está haciendo. Fue
 * la «Comida 2» 160081 del mismo 65POF, una repetida que Mario Patiño creó a las 08:39 junto a la
 * verdadera (160074, validada a las 11:05). Sin el dato de las líneas se cuenta como antes.
 */
export function porValidar(a: Pick<AuditoriaOdoo, 'ref' | 'estado' | 'origin' | 'cuenta' | 'lineas'>): boolean {
  return esAuditoriaDelCD(a) && a.estado !== 'done' && a.estado !== 'cancel' && !!a.cuenta?.trim()
    && (a.lineas ?? 1) > 0;
}

/**
 * El origen como lo escribe una persona al copiarlo de Odoo: espacios simples y sin bordes.
 *
 * Odoo a veces lo guarda con dos espacios seguidos («Aseo  27MCH»). Las 22 filas de la hoja con ese
 * caso lo tienen con UNO —es lo que muestra la pantalla de Odoo— y ninguna fila de la hoja tiene
 * espacios dobles. Las fórmulas de B, F y G funcionan igual de las dos formas.
 */
export function origenParaHoja(origin: string): string {
  return (origin ?? '').replace(/\s+/g, ' ').trim();
}

/** Sin tildes y con la Ñ como N: así escribe el equipo el ID («23PEN», nunca «23PEÑ»). */
function sinTildes(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * La tienda del origen, igual que la fórmula de DOCUMENTOS_ODOO!F: el código pegado a la fecha.
 * Sale sin espacio interior («13PIE»), que es como va en el ID.
 */
export function tiendaDelOrigen(origin: string): string | null {
  const m = /([0-9]{2}\s*[A-Za-zÑñ0-9]+)\s+[0-9]{2}\/[0-9]{2}\/[0-9]{4}/.exec(origin ?? '');
  return m ? m[1].replace(/\s+/g, '').toUpperCase() : null;
}

/**
 * La sección del origen, igual que la fórmula de DOCUMENTOS_ODOO!G: la palabra que sigue a
 * «Abastecimiento», en mayúscula. Distingue mayúsculas a propósito, como REGEXEXTRACT: si la
 * fórmula no la encuentra, el ID tampoco debe inventarla.
 */
export function seccionDelOrigen(origin: string): string | null {
  const m = /Abastecimiento\s+([^ ]+)/.exec(origin ?? '');
  return m ? m[1].toUpperCase() : null;
}

/**
 * El ID_Movimiento: `MOV-AAAAMMDD-TIENDA-SECCIÓN-NÚMERO`.
 *
 * Reproduce lo que hace el equipo a mano. Medido el 03/12/2026 sobre las 4.393 filas: la regla da
 * el mismo ID en todas las de origen normal; las que no calzan son de origen raro (aperturas con
 * «/Entrada», «Auditoria Comida …» sin «Abastecimiento») o errores de tipeo del ID. A esas se les
 * devuelve `null` y van a mano: un ID mal armado ensucia DETALLE_ERRORES, que se arma desde él.
 */
export function idMovimiento(ref: string, origin: string): string | null {
  const o = origenParaHoja(origin);
  const fecha = fechaDeOrigen(o);
  const tienda = tiendaDelOrigen(o);
  const seccion = seccionDelOrigen(o);
  const numero = /(\d+)\s*$/.exec(ref ?? '')?.[1];
  if (!fecha || !tienda || !seccion || !numero) return null;
  return `MOV-${fecha.replace(/-/g, '')}-${sinTildes(tienda)}-${sinTildes(seccion)}-${numero}`;
}

/** El número de la referencia, para ordenar: «99REC/DT/157499» → 157499. */
function numeroDe(ref: string): number {
  return Number(/(\d+)\s*$/.exec(ref)?.[1] ?? 0);
}

/** El día de Chile en que se creó la auditoría: es el día en que alguien usó esa cuenta. */
export function diaDeLaAuditoria(a: Pick<AuditoriaOdoo, 'creadaEl'>): string {
  const iso = odooDateToISO(a.creadaEl);
  return iso ? fechaChileDe(iso) : '';
}

// ── Las filas nuevas de DOCUMENTOS_ODOO ───────────────────────────────────────────────────────

/** Lo que hace falta saber de la hoja para poder agregar filas. */
export interface ColaDocumentos {
  /** La última fila con algo en A, C, D o E. Las nuevas van desde la siguiente. */
  ultimaFila: number;
  /** ¿La fila tiene las fórmulas de F y G? Sin ellas, Tienda y Movimiento quedarían vacíos. */
  tieneFormulas: (fila: number) => boolean;
  /** ¿MOVIMIENTOS ya tiene algo escrito a mano en esa fila? */
  movimientosOcupada: (fila: number) => boolean;
}

/**
 * Las auditorías que faltan en DOCUMENTOS_ODOO, con la fila donde va cada una.
 *
 * Van ordenadas por la fecha del origen y, dentro del día, por número de referencia —el orden en
 * que se crearon, que es el orden en que el auditor recorrió las tiendas—.
 *
 * Si alguna de las filas de destino no tiene fórmulas o ya tiene algo en MOVIMIENTOS, no se agrega
 * NINGUNA: agregar media tanda dejaría el atraso partido en dos y difícil de seguir.
 */
export function planAltas(
  auditorias: readonly AuditoriaOdoo[],
  enHoja: ReadonlySet<string>,
  cola: ColaDocumentos,
  hoy: string,
): { altas: Alta[]; avisos: Aviso[] } {
  const avisos: Aviso[] = [];
  const vistas = new Set<string>();
  const sinValidar = new Map<string, AuditoriaOdoo>();
  const candidatas: Array<Omit<Alta, 'fila'>> = [];

  for (const a of auditorias) {
    const ref = a.ref.trim();
    if (porValidar(a) && !enHoja.has(ref)) sinValidar.set(ref, a);
    if (!entraEnLaPlanilla(a) || enHoja.has(ref) || vistas.has(ref)) continue;
    vistas.add(ref);

    const D = origenParaHoja(a.origin);
    const fecha = fechaDeOrigen(D);
    const A = idMovimiento(ref, D);
    if (!fecha || !A) {
      avisos.push({ tipo: 'origen-sin-forma', ref,
        detalle: `${ref}: el origen «${D}» no tiene la forma de siempre (tienda, sección y fecha). ` +
                 'Va a mano.' });
      continue;
    }
    if (fecha > hoy) {
      avisos.push({ tipo: 'fecha-imposible', ref,
        detalle: `${ref}: el origen dice ${fecha.split('-').reverse().join('/')}, una fecha que todavía ` +
                 'no llega. Seguramente es un error de tipeo en Odoo. Va a mano.' });
      continue;
    }
    candidatas.push({ A, C: ref, D, E: a.cuenta.trim(), fecha });
  }

  avisos.push(...avisosSinValidar([...sinValidar.values()]));

  candidatas.sort((x, y) => x.fecha.localeCompare(y.fecha) || numeroDe(x.C) - numeroDe(y.C));
  const altas = candidatas.map((c, i) => ({ ...c, fila: cola.ultimaFila + 1 + i }));

  const sinFormula = altas.filter(a => !cola.tieneFormulas(a.fila)).map(a => a.fila);
  if (sinFormula.length) {
    return { altas: [], avisos: [...avisos, { tipo: 'sin-filas-con-formula',
      detalle: `Las filas ${tramos(sinFormula)} de DOCUMENTOS_ODOO no tienen las fórmulas de Tienda y ` +
               'Movimiento (F y G). Hay que extenderlas antes de agregar; no se agregó nada.' }] };
  }
  const ocupadas = altas.filter(a => cola.movimientosOcupada(a.fila)).map(a => a.fila);
  if (ocupadas.length) {
    return { altas: [], avisos: [...avisos, { tipo: 'filas-ocupadas',
      detalle: `MOVIMIENTOS ya tiene datos escritos en las filas ${tramos(ocupadas)}, donde caerían ` +
               'las auditorías nuevas: quedarían al lado de datos que no son suyos. No se agregó nada.' }] };
  }
  return { altas, avisos };
}

/**
 * El aviso de las auditorías que todavía no se validan en Odoo: una línea por tienda y día.
 *
 * Una auditoría sin validar no entra en la planilla —ver `entraEnLaPlanilla`—, y antes no entraba
 * en silencio. El 09/12/2026 el coordinador abrió el registro para la apertura de 66OSO y no aparecía
 * ninguna: las 15 estaban sin validar. Texto aprobado por él ese día:
 *
 *     66OSO · apertura del 08/12: 2 auditorías todavía sin validar en Odoo (Hogar 2 y Chocolates 1).
 *     Se agregan cuando se validen: vuelve a registrar.
 *
 * En una apertura cada auditoría se nombra por su movimiento («Hogar 2»); en un día normal, por su
 * sección («Comida»).
 */
export function avisosSinValidar(pendientes: readonly AuditoriaOdoo[]): Aviso[] {
  const grupos = new Map<string, { tienda: string; fecha: string; apertura: boolean; de: AuditoriaOdoo[] }>();
  for (const a of pendientes) {
    const o = origenParaHoja(a.origin);
    const tienda = tiendaDelOrigen(o) ?? a.ref.trim();
    const fecha = fechaDeOrigen(o) ?? '';
    const apertura = /apertura/i.test(o);
    const k = `${fecha}|${tienda}|${apertura}`;
    const g = grupos.get(k) ?? { tienda, fecha, apertura, de: [] };
    g.de.push(a);
    grupos.set(k, g);
  }
  return [...grupos.values()]
    .sort((x, y) => x.fecha.localeCompare(y.fecha) || x.tienda.localeCompare(y.tienda))
    .map(g => {
      const n = g.de.length;
      const cuales = [...g.de].sort((x, y) => numeroDe(x.ref) - numeroDe(y.ref)).map(a => queMovimiento(a.origin));
      const dia = g.fecha ? `${g.fecha.slice(8, 10)}/${g.fecha.slice(5, 7)}` : '';
      const cuando = g.apertura && dia ? `apertura del ${dia}` : dia;
      return {
        tipo: 'sin-validar' as const,
        detalle: `${g.tienda}${cuando ? ` · ${cuando}` : ''}: ${n} ${n === 1 ? 'auditoría' : 'auditorías'} todavía sin ` +
                 `validar en Odoo (${enLista(cuales)}). ` +
                 `${n === 1 ? 'Se agrega cuando se valide' : 'Se agregan cuando se validen'}: vuelve a registrar.`,
      };
    });
}

/** «Hogar 2» en una apertura; «Comida» en un día normal. */
function queMovimiento(origin: string): string {
  return movimientoDeApertura(origin)?.texto ?? categoriaDeOrigin(origin)
    ?? seccionDelOrigen(origenParaHoja(origin)) ?? 'sin sección';
}

/** «A», «A y B», «A, B y C». */
function enLista(xs: readonly string[]): string {
  return xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;
}

/**
 * Los avisos de `planAltas` que se siguen mostrando DESPUÉS de escribir. Al confirmar, J y K se
 * recalculan sobre la hoja releída y sus avisos se reemplazan; estos no dependen de eso.
 * `sin-validar` va acá: después de registrar sigue siendo cierto que esas faltan.
 */
export const AVISOS_QUE_QUEDAN_AL_ESCRIBIR: readonly TipoAviso[] = [
  'origen-sin-forma', 'fecha-imposible', 'sin-filas-con-formula', 'filas-ocupadas', 'sin-validar',
];

/** «4395-4397, 4401» */
function tramos(filas: number[]): string {
  const t: Array<[number, number]> = [];
  for (const f of [...filas].sort((a, b) => a - b)) {
    const u = t[t.length - 1];
    if (u && u[1] === f - 1) u[1] = f; else t.push([f, f]);
  }
  return t.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ');
}

// ── El registro de olas, indexado ─────────────────────────────────────────────────────────────

/** La clave para comparar dos grafías: sin tildes, en mayúscula, con espacios simples. */
export function clave(s: string | null | undefined): string {
  return sinTildes(String(s ?? '')).toUpperCase().replace(/\s+/g, ' ').trim();
}

const POR_TIENDA = new Set(['COMIDA', 'ASEO', 'HOGAR']);

export interface IndiceOlas {
  /** `fecha|TIENDA|SECCIÓN` → las personas registradas en esa celda. */
  porCelda: Map<string, string[]>;
  /** `fecha|CUENTA` → las personas que usaron esa cuenta ese día. */
  porCuenta: Map<string, string[]>;
}

function agregar(m: Map<string, string[]>, k: string, nombre: string): void {
  const l = m.get(k) ?? [];
  if (!l.some(x => clave(x) === clave(nombre))) l.push(nombre);
  m.set(k, l);
}

/**
 * Indexa las filas de olas de varios días.
 *
 * La tienda se arrastra con `tiendaDeCadaFila` —la hoja la pone solo en la primera fila de cada
 * grupo— y DÍA POR DÍA: si se arrastrara de corrido, la primera tienda de un día heredaría la
 * última del anterior. Esa función ya deja fuera chocolates y congelados, que no son de una tienda.
 */
export function indiceOlas(filas: readonly FilaOlas[]): IndiceOlas {
  const porCelda = new Map<string, string[]>();
  const porCuenta = new Map<string, string[]>();
  const porDia = new Map<string, FilaOlas[]>();
  for (const f of filas) (porDia.get(f.fecha) ?? porDia.set(f.fecha, []).get(f.fecha)!).push(f);

  for (const [fecha, delDia] of porDia) {
    const tiendas = tiendaDeCadaFila(delDia);
    for (const f of delDia) {
      const nombre = f.pistolero.trim() ? f.pistolero : '';
      if (!nombre) continue;
      if (f.usuario.trim()) agregar(porCuenta, `${fecha}|${clave(f.usuario)}`, nombre);
      const tienda = tiendas.get(f.fila);
      const seccion = clave(f.seccion);
      if (tienda && POR_TIENDA.has(seccion)) {
        agregar(porCelda, `${fecha}|${clave(tienda).replace(/\s/g, '')}|${seccion}`, nombre);
      }
    }
  }
  return { porCelda, porCuenta };
}

// ── Nombres: de la persona al texto exacto de la lista ────────────────────────────────────────

/**
 * Las grafías posibles de una persona, en orden de preferencia.
 *
 * Primero `nombre_auditoria` de su cuenta —el texto que la planilla de auditoría espera cuando
 * difiere del nuestro: «NIKOL VELAZCO» para Ariana Nikol Velazco—, después el nombre tal como
 * vino y al final los otros nombres que tenemos de esa misma persona.
 */
export function grafiasDe(persona: string, cuentas: readonly CuentaConNombre[]): string[] {
  const k = clave(persona);
  const suyas = cuentas.filter(c => clave(c.display_name) === k || clave(c.nombre_olas) === k);
  const out: string[] = [];
  for (const s of [
    ...suyas.map(c => c.nombre_auditoria), persona,
    ...suyas.map(c => c.display_name), ...suyas.map(c => c.nombre_olas),
  ]) {
    if (s && s.trim() && !out.includes(s)) out.push(s);
  }
  return out;
}

/**
 * El texto EXACTO de la lista que corresponde a alguna de las grafías, o `null`.
 *
 * Compara sin tildes, mayúsculas ni espacios, pero devuelve el texto de la lista con sus verrugas
 * («CRISTOBAL » con el espacio): es lo que la validación de la columna acepta. Si la lista tiene
 * dos grafías de la misma persona («JOSUE SUAZO» y «JOSUÉ SUAZO»), gana la que está en
 * `preferidos` —la hoja del bono—, porque es la que suma; sin eso, la primera de la lista.
 */
export function enLaLista(
  grafias: readonly string[], lista: readonly string[], preferidos: readonly string[] = [],
): string | null {
  for (const g of grafias) {
    const k = clave(g);
    if (!k) continue;
    const iguales = [...new Set(lista.filter(x => clave(x) === k))];
    if (iguales.length === 0) continue;
    return iguales.find(x => preferidos.includes(x)) ?? iguales[0];
  }
  return null;
}

/** El dueño de una cuenta según `picker_canonical_names`, o `null`. */
function duenoDe(cuenta: string, cuentas: readonly CuentaConNombre[]): string | null {
  const c = cuentas.find(x => clave(x.key) === clave(cuenta));
  const n = c?.display_name?.trim() || c?.nombre_olas?.trim() || '';
  return n || null;
}

/** Quién pickeó la celda auditada (columna J). */
export function pickerDe(
  a: AuditoriaOdoo, olas: IndiceOlas, cuentas: readonly CuentaConNombre[], listaA: readonly string[],
): Resuelto {
  const fecha = fechaDeOrigen(a.origin);
  const tienda = tiendaDelOrigen(origenParaHoja(a.origin));
  const seccion = clave(seccionDelOrigen(origenParaHoja(a.origin)));
  if (!fecha || !tienda) return { motivo: 'el origen no dice tienda y fecha' };
  if (!POR_TIENDA.has(seccion)) return { motivo: `la sección «${seccion}» no tiene fila por tienda en olas` };

  const personas = olas.porCelda.get(`${fecha}|${clave(tienda)}|${seccion}`) ?? [];
  if (personas.length === 0) return { motivo: 'esa tienda y sección no están registradas en olas' };
  if (personas.length > 1) return { motivo: `en olas la hicieron varias personas: ${personas.join(', ')}` };

  const nombre = enLaLista(grafiasDe(personas[0], cuentas), listaA);
  return nombre ? { nombre }
    : { motivo: `«${personas[0].trim()}» no está en la lista de pickers (Operarios, columna A)` };
}

/**
 * Quién auditó (columna K): el dueño de la cuenta, siempre que el registro de olas no diga otra cosa.
 *
 * Se piden las DOS fuentes y se escribe solo si no se contradicen. La primera versión tomaba a
 * quien olas mostraba usando la cuenta ese día aunque no fuera el dueño, y medido sobre
 * 01/09 → 20/11/2026 eso falló justo en las cuentas de equipo: «Control Interno» figuraba en olas a
 * nombre de Francisca Farías los días en que auditaron Geraldine Guerra y Mildred Jazpe. Con
 * cuentas así no hay cómo saber quién tenía el teclado, y una celda vacía que alguien completa es
 * mejor que un nombre que desvía un bono.
 *
 * Que olas NO muestre la cuenta ese día es lo normal para quien solo audita, y ahí vale el dueño.
 */
export function auditorDe(
  a: AuditoriaOdoo, olas: IndiceOlas, cuentas: readonly CuentaConNombre[],
  listaB: readonly string[], delBono: readonly string[],
  /** Quién auditó según la Planilla («¿Quién auditó?»). Si viene, manda: ver `correccionAuditor.ts`. */
  corregida: string | null = null,
): Resuelto {
  const cuenta = a.cuenta.trim();
  if (!cuenta) return { motivo: 'la auditoría no tiene responsable en Odoo' };

  // Lo que eligió una persona en la Planilla le gana al dueño de la cuenta y a la pista de olas:
  // es justamente para cuando la cuenta la usó otro. Igual se escribe con el texto de la lista.
  if (corregida && corregida.trim()) {
    const elegido = enLaLista(grafiasDe(corregida, cuentas), listaB, delBono);
    return elegido ? { nombre: elegido, corregido: true }
      : { motivo: `«${corregida.trim()}», elegido en la Planilla, no está en la lista de auditores (Operarios, columna B)` };
  }

  const persona = duenoDe(cuenta, cuentas);
  if (!persona) return { motivo: `la cuenta «${cuenta}» no tiene dueño en Ajustes` };

  const usaron = olas.porCuenta.get(`${diaDeLaAuditoria(a)}|${clave(cuenta)}`) ?? [];
  if (usaron.length > 1) {
    return { motivo: `ese día la cuenta «${cuenta}» la usaron varias personas: ${usaron.join(', ')}` };
  }
  if (usaron.length === 1 && !grafiasDe(persona, cuentas).some(g => clave(g) === clave(usaron[0]))) {
    return { motivo: `la cuenta «${cuenta}» es de ${persona}, pero ese día en olas la usó ${usaron[0].trim()}` };
  }

  const nombre = enLaLista(grafiasDe(persona, cuentas), listaB, delBono);
  return nombre ? { nombre }
    : { motivo: `«${persona.trim()}» (cuenta ${cuenta}) no está en la lista de auditores (Operarios, columna B)` };
}

// ── J y K en MOVIMIENTOS ──────────────────────────────────────────────────────────────────────

/** Lo que se propone para una referencia. `null` = no se pudo resolver. */
export interface Propuesta {
  J: Resuelto;
  K: Resuelto;
  /** La cuenta de Odoo hoy. Si la hoja tiene otra, K no se escribe. */
  cuenta: string;
}

/**
 * Las celdas J y K a escribir en MOVIMIENTOS.
 *
 * Se recorre MOVIMIENTOS por su columna B —la referencia que la fila muestra HOY— y no por la
 * posición calculada antes: es lo que garantiza que el nombre cae al lado de su auditoría aunque
 * alguien haya movido filas entremedio.
 *
 * Solo se escriben celdas VACÍAS. La única excepción es un auditor corregido en la Planilla sobre
 * una K que ya tiene otro nombre, y solo con `reemplazar` (decisión del 04/12/2026): sin eso sale en
 * `reemplazos` para que la vista previa lo muestre y se confirme aparte. Una referencia que aparece
 * en dos filas se salta entera: no hay forma de saber cuál de las dos es la buena.
 */
export function planMovimientos(
  filas: readonly FilaMovimientos[],
  propuestas: ReadonlyMap<string, Propuesta>,
  cuentaEnHoja: ReadonlyMap<string, string>,
  opciones: OpcionesRegistro = {},
): { escrituras: EscrituraMovimientos[]; avisos: Aviso[]; reemplazos: Reemplazo[] } {
  const escrituras: EscrituraMovimientos[] = [];
  const avisos: Aviso[] = [];
  const reemplazos: Reemplazo[] = [];

  const veces = new Map<string, number>();
  for (const f of filas) if (f.ref) veces.set(f.ref, (veces.get(f.ref) ?? 0) + 1);

  for (const f of filas) {
    const p = propuestas.get(f.ref);
    if (!p) continue;
    if ((veces.get(f.ref) ?? 0) > 1) {
      avisos.push({ tipo: 'referencia-duplicada', ref: f.ref,
        detalle: `${f.ref} está en ${veces.get(f.ref)} filas de MOVIMIENTOS: no se escribe en ninguna.` });
      continue;
    }

    if (!f.J.trim()) {
      if ('nombre' in p.J) escrituras.push({ fila: f.fila, columna: 'J', valor: p.J.nombre, ref: f.ref });
      else avisos.push({ tipo: 'sin-picker', ref: f.ref, detalle: `Fila ${f.fila} · ${f.ref}: ${p.J.motivo}.` });
    }

    const enHoja = cuentaEnHoja.get(f.ref);
    const cuentaNoCalza = enHoja !== undefined && !!enHoja.trim() && clave(enHoja) !== clave(p.cuenta);
    if (f.K.trim()) {
      // Ya tiene nombre. Solo se ofrece cambiarlo si en la Planilla se eligió a OTRA persona, y se
      // escribe solo si quien registra lo confirma (`reemplazar`): decisión del 04/12/2026.
      if ('nombre' in p.K && p.K.corregido && !cuentaNoCalza && clave(f.K) !== clave(p.K.nombre)) {
        reemplazos.push({ fila: f.fila, ref: f.ref, antes: f.K, despues: p.K.nombre });
        if (opciones.reemplazar) escrituras.push({ fila: f.fila, columna: 'K', valor: p.K.nombre, ref: f.ref });
      }
    } else {
      if (cuentaNoCalza) {
        avisos.push({ tipo: 'cuenta-distinta', ref: f.ref,
          detalle: `Fila ${f.fila} · ${f.ref}: la hoja dice «${enHoja}» y Odoo hoy dice «${p.cuenta}». ` +
                   'No se adivina cuál vale.' });
      } else if ('nombre' in p.K) {
        escrituras.push({ fila: f.fila, columna: 'K', valor: p.K.nombre, ref: f.ref });
      } else {
        avisos.push({ tipo: 'sin-auditor', ref: f.ref, detalle: `Fila ${f.fila} · ${f.ref}: ${p.K.motivo}.` });
      }
    }
  }
  return { escrituras, avisos, reemplazos };
}

/** Lo que cambia cómo se escribe. */
export interface OpcionesRegistro {
  /** Escribir también los auditores corregidos en la Planilla sobre celdas que ya tenían otro. */
  reemplazar?: boolean;
}

/** Una celda K que ya tiene un nombre y que en la Planilla se corrigió a otra persona. */
export interface Reemplazo {
  fila: number;
  ref: string;
  antes: string;
  despues: string;
}

/** Las propuestas de J y K para cada auditoría que va en la planilla. */
export function propuestas(
  auditorias: readonly AuditoriaOdoo[], olas: IndiceOlas, cuentas: readonly CuentaConNombre[],
  listaA: readonly string[], listaB: readonly string[], delBono: readonly string[],
  correcciones: ReadonlyMap<string, string> = new Map(),
): Map<string, Propuesta> {
  const out = new Map<string, Propuesta>();
  for (const a of auditorias) {
    if (!entraEnLaPlanilla(a)) continue;
    // La llave es la misma que arma la Planilla: día del origen, tienda, la sección como la lee
    // `categoriaDeOrigin` (así una apertura «Apertura Comida 7» cae en Comida, igual que allá) y
    // la cuenta.
    const o = origenParaHoja(a.origin);
    const corregida = correccionPara(correcciones, fechaDeOrigen(o) ?? '', tiendaDelOrigen(o) ?? '',
      categoriaDeOrigin(o) ?? '', a.cuenta);
    out.set(a.ref.trim(), {
      J: pickerDe(a, olas, cuentas, listaA),
      K: auditorDe(a, olas, cuentas, listaB, delBono, corregida),
      cuenta: a.cuenta.trim(),
    });
  }
  return out;
}

/**
 * MOVIMIENTOS como va a quedar después de agregar las filas nuevas: sus B muestran la referencia
 * y J y K están vacías. Sirve para la VISTA PREVIA. Al confirmar no se usa: se vuelve a leer la
 * hoja después de escribir DOCUMENTOS, y J y K se calculan sobre lo leído.
 */
export function conAltas(filas: readonly FilaMovimientos[], altas: readonly Alta[]): FilaMovimientos[] {
  return [...filas, ...altas.map(a => ({ fila: a.fila, ref: a.C, J: '', K: '' }))];
}

/**
 * ¿Cada fila nueva muestra en MOVIMIENTOS la referencia que se le escribió?
 *
 * Es el control entre los dos pasos. Si DOCUMENTOS se escribió pero el espejo no la refleja donde
 * debía —alguien ordenó la hoja en el medio, o la fórmula de B2 cambió—, escribir J y K por
 * posición sería poner nombres al lado de otra auditoría. Devuelve las que no calzan.
 */
export function altasQueNoCalzan(altas: readonly Alta[], filas: readonly FilaMovimientos[]): Alta[] {
  const porFila = new Map(filas.map(f => [f.fila, f.ref]));
  return altas.filter(a => porFila.get(a.fila) !== a.C);
}

// ── El plan completo ──────────────────────────────────────────────────────────────────────────

/** Las auditorías cuyo ORIGEN cae entre `desde` y `hasta`, ambos incluidos. */
export function delRango(auditorias: readonly AuditoriaOdoo[], desde: string, hasta: string): AuditoriaOdoo[] {
  return auditorias.filter(a => {
    const f = fechaDeOrigen(a.origin);
    return !!f && f >= desde && f <= hasta;
  });
}

/**
 * Las auditorías que entran al registrar de `desde` a `hasta`.
 *
 * Las de ORIGEN en el rango, como siempre (`delRango`), y además las CREADAS en el rango con un
 * origen anterior. Son las aperturas: se auditan días después de pickearlas y el origen sigue
 * diciendo el día de la apertura —61RIO 3 días después, 62PLD 11, 63CAL 15, 66OSO 1—. El cuadro abre
 * en el día de la planilla, y con la regla de antes, registrar el 09/12/2026 no encontraba ninguna
 * de las 15 auditorías de 66OSO creadas ese día: su origen dice 08/12. Había que saber cambiar la
 * fecha del cuadro.
 *
 * No duplica nada: lo que ya está en la hoja se salta por su referencia (`planAltas`). Registrar el
 * 08/12 y después el 09/12 agrega cada auditoría una sola vez.
 *
 * Lo anterior al primer día del botón NO entra aunque se haya creado después: eso lo completa a mano
 * la persona encargada, y el registro escribe en toda celda vacía (ver `PRIMER_DIA_DEL_BOTON`).
 */
export function delRegistro(auditorias: readonly AuditoriaOdoo[], desde: string, hasta: string): AuditoriaOdoo[] {
  return auditorias.filter(a => {
    const f = fechaDeOrigen(a.origin);
    if (!f) return false;
    if (f >= desde && f <= hasta) return true;            // su origen está en el rango
    if (f > hasta || f < PRIMER_DIA_DEL_BOTON) return false;
    // Origen anterior: entra si se CREÓ o se VALIDÓ en el rango. Solo con la creación se perdía la
    // que se crea la tarde de la apertura y se valida al día siguiente: la Comida 1 de 65POF
    // (159927) se creó el jueves 10/12 a las 17:18 y se validó el viernes a las 10:22. Registrando
    // el jueves todavía no estaba validada, y registrando el viernes no entraba: se cargaron 15 de
    // 16. La que ya está en la hoja no se vuelve a cargar, así que entrar por los dos días no duplica.
    const creada = diaDeLaAuditoria(a);
    const validada = a.validadaEl ? fechaChileDe(odooDateToISO(a.validadaEl) ?? '') : '';
    return (creada >= desde && creada <= hasta) || (!!validada && validada >= desde && validada <= hasta);
  });
}

/**
 * De qué días hay que leer olas y correcciones para registrar `auditorias`.
 *
 * Desde el ORIGEN más antiguo —quién pickeó (J) y lo corregido en «¿Quién auditó?» son del día de la
 * celda auditada— hasta la CREACIÓN más reciente —quién usaba la cuenta ese día (K)—. Con las
 * aperturas, las dos puntas pueden quedar fuera del rango pedido (ver `delRegistro`).
 */
export function diasDeLectura(
  auditorias: readonly AuditoriaOdoo[], desde: string, hasta: string,
): { desde: string; hasta: string } {
  let d = desde, h = hasta;
  for (const a of auditorias) {
    const f = fechaDeOrigen(a.origin);
    if (f && f < d) d = f;
    const c = diaDeLaAuditoria(a);
    if (c && c > h) h = c;
  }
  return { desde: d, hasta: h };
}

/** Lo que el registro necesita, ya leído. */
export interface DatosRegistro {
  /** Las auditorías de Odoo del rango (por fecha del origen). */
  auditorias: AuditoriaOdoo[];
  documentos: FilaDocumentos[];
  cola: ColaDocumentos;
  movimientos: FilaMovimientos[];
  olas: FilaOlas[];
  cuentas: CuentaConNombre[];
  listaPickers: string[];
  listaAuditores: string[];
  delBono: string[];
  /** Los auditores corregidos en la Planilla para esos días. */
  correcciones?: CorreccionAuditor[];
}

export interface PlanAuditoria {
  altas: Alta[];
  escrituras: EscrituraMovimientos[];
  avisos: Aviso[];
  propuestas: Map<string, Propuesta>;
  /** Celdas K con otro nombre que se corrigieron en la Planilla. Ver `OpcionesRegistro`. */
  reemplazos: Reemplazo[];
}

/**
 * Todo lo que se va a escribir, sin escribir nada.
 *
 * Es lo que muestra la vista previa y lo primero que hace la confirmación. Al confirmar, J y K se
 * vuelven a calcular con `planMovimientos` sobre MOVIMIENTOS RELEÍDA después de agregar las filas:
 * acá se calculan sobre la hoja SIMULADA (`conAltas`), que es lo que corresponde mostrar antes.
 */
export function armarPlan(d: DatosRegistro, hoy: string, opciones: OpcionesRegistro = {}): PlanAuditoria {
  const enHoja = new Set(d.documentos.map(f => f.ref));
  const { altas, avisos: avisosAltas } = planAltas(d.auditorias, enHoja, d.cola, hoy);
  const indice = indiceOlas(d.olas);
  const props = propuestas(d.auditorias, indice, d.cuentas, d.listaPickers, d.listaAuditores, d.delBono,
    indiceCorrecciones(d.correcciones ?? []));
  const { escrituras, avisos, reemplazos } = planMovimientos(
    conAltas(d.movimientos, altas), props, cuentaEnHoja(d.documentos, altas), opciones);
  return { altas, escrituras, avisos: [...avisosAltas, ...avisos], propuestas: props, reemplazos };
}

/** La cuenta que muestra la hoja para cada referencia (columna E), contando las filas nuevas. */
export function cuentaEnHoja(documentos: readonly FilaDocumentos[], altas: readonly Alta[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const f of documentos) m.set(f.ref, f.cuenta);
  for (const a of altas) m.set(a.C, a.E);
  return m;
}

// ── Desde cuándo se usa el botón ──────────────────────────────────────────────────────────────

/**
 * El primer día que se registra con el botón.
 *
 * Decidido por el coordinador el 03/12/2026: el atraso hasta el 02/12 se cargó una vez con el
 * cargador (filas 4395-4744) y lo que quedó pendiente de esos días lo completa a mano la persona
 * encargada. Del 03/12 en adelante, el botón. El tope existe para que nadie, sin querer, le llene
 * celdas viejas que ella está revisando a mano: el registro escribe en TODA celda vacía del rango.
 */
export const PRIMER_DIA_DEL_BOTON = '2026-12-03';

// ── Lo que muestra la vista previa, fila por fila ─────────────────────────────────────────────

/** Una celda de J o K tal como la va a ver quien confirma. */
export type CeldaVista =
  | { estado: 'nuevo'; valor: string; corregido?: boolean }   // la escribe el registro
  | { estado: 'ya-estaba'; valor: string }                    // ya tenía algo y no se toca
  | { estado: 'pendiente'; motivo: string }                   // queda vacía: la completa una persona
  // ya tenía otro nombre y en la Planilla se corrigió: se cambia solo si se confirma
  | { estado: 'reemplazo'; antes: string; valor: string; aplicado: boolean };

export interface FilaVista {
  fila: number;
  ref: string;
  tienda: string;
  /** «Comida», «Aseo», «Hogar»… como se lee, no en mayúscula. */
  seccion: string;
  cuenta: string;
  /** `true` si la fila se agrega ahora a DOCUMENTOS_ODOO. */
  nueva: boolean;
  J: CeldaVista;
  K: CeldaVista;
}

/** «HOGAR» → «Hogar». */
function comoSeLee(s: string | null): string {
  const t = (s ?? '').toLowerCase();
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

/** Quita el «Fila 4732 · 99REC/DT/157499: » del aviso: en la tabla eso ya está en su columna. */
function motivoDe(detalle: string): string {
  return detalle.replace(/^Fila \d+ · \S+: /, '').replace(/\.$/, '');
}

/**
 * Las filas que el registro toca, para mostrarlas en una tabla: las nuevas y las ya cargadas en
 * las que se escribe algo o queda algo pendiente. Las ya completas no salen: no hay nada que mirar.
 */
export function filasVista(plan: PlanAuditoria, d: DatosRegistro): FilaVista[] {
  const escrita = new Map(plan.escrituras.map(e => [`${e.fila}|${e.columna}`, e.valor]));
  const pendiente = new Map<string, string>();
  for (const a of plan.avisos) {
    if (!a.ref || (a.tipo !== 'sin-picker' && a.tipo !== 'sin-auditor')) continue;
    pendiente.set(`${a.ref}|${a.tipo === 'sin-picker' ? 'J' : 'K'}`, motivoDe(a.detalle));
  }
  const origen = new Map(d.auditorias.map(a => [a.ref.trim(), origenParaHoja(a.origin)]));
  const enMov = new Map(d.movimientos.map(m => [m.fila, m]));
  const cuentaDe = cuentaEnHoja(d.documentos, plan.altas);

  const reemplazo = new Map(plan.reemplazos.map(r => [r.fila, r]));
  const celda = (fila: number, ref: string, col: 'J' | 'K', previo: string): CeldaVista => {
    const r = col === 'K' ? reemplazo.get(fila) : undefined;
    if (r) return { estado: 'reemplazo', antes: r.antes, valor: r.despues, aplicado: escrita.has(`${fila}|K`) };
    const v = escrita.get(`${fila}|${col}`);
    const k = plan.propuestas.get(ref)?.K;
    if (v !== undefined) return { estado: 'nuevo', valor: v, ...(col === 'K' && k && 'nombre' in k && k.corregido ? { corregido: true } : {}) };
    if (previo.trim()) return { estado: 'ya-estaba', valor: previo };
    return { estado: 'pendiente', motivo: pendiente.get(`${ref}|${col}`) ?? 'sin dato' };
  };

  const out: FilaVista[] = [];
  const nuevas = new Set(plan.altas.map(a => a.fila));
  for (const a of plan.altas) {
    out.push({
      fila: a.fila, ref: a.C, nueva: true, cuenta: a.E,
      tienda: tiendaDelOrigen(a.D) ?? '', seccion: comoSeLee(seccionDelOrigen(a.D)),
      J: celda(a.fila, a.C, 'J', ''), K: celda(a.fila, a.C, 'K', ''),
    });
  }
  // Las ya cargadas: solo las del rango (tienen propuesta) que no están completas.
  for (const m of d.movimientos) {
    if (nuevas.has(m.fila) || !plan.propuestas.has(m.ref)) continue;
    if (m.J.trim() && m.K.trim() && !reemplazo.has(m.fila)) continue;
    const o = origen.get(m.ref) ?? '';
    out.push({
      fila: m.fila, ref: m.ref, nueva: false, cuenta: cuentaDe.get(m.ref) ?? '',
      tienda: tiendaDelOrigen(o) ?? '', seccion: comoSeLee(seccionDelOrigen(o)),
      J: celda(m.fila, m.ref, 'J', enMov.get(m.fila)?.J ?? ''),
      K: celda(m.fila, m.ref, 'K', enMov.get(m.fila)?.K ?? ''),
    });
  }
  return out.sort((x, y) => x.fila - y.fila);
}
