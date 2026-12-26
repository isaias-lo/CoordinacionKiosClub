// Quién arma cada SECCIÓN de una cuenta de Odoo, y desde cuándo. Módulo puro: lo usan Picking, la
// Planilla, Estadísticas (en el servidor), `/api/pickers-personas` y Ajustes › Pickers y apoyos,
// para que todos digan lo mismo. La tabla es `cuenta_duenos` (`sql/2026-12-24_duenos_por_seccion.sql`).
//
// ── EL CASO (21-23/12/2026) ───────────────────────────────────────────────────────────────────
//
// `picker_canonical_names` guarda UN dueño por cuenta, el mismo para Seco y Congelados y sin fecha.
// Del 21 al 23/12 «Movimiento interno» se usó en los dos lados, y las 144 cajas de Congelados que
// se armaron con ella salieron con «Josue Suazo» en la etiqueta: era el dueño de la cuenta y nadie
// escribió otro nombre. Además, cambiar el dueño regía hacia atrás en todo lo que no estaba
// registrado: el 30/11 Pickers 1 cambió de manos y noviembre completo se iba con la persona nueva
// (ver la cabecera de `seguimiento/atribucion.ts`).
//
// ── LA REGLA ──────────────────────────────────────────────────────────────────────────────────
//
// Cada cambio dice: desde `desde`, la sección `seccion` de la cuenta la arma `persona`. En un día:
//
//   1. El cambio vigente de ESA sección —el de `desde` más reciente que no pase el día—, si nombra
//      a alguien.
//   2. Si la sección quedó vacía a propósito (`persona` = ''), la persona de la OTRA sección ese día.
//      Es «Dejar vacía · usa a Joe Idrovo» en la maqueta.
//   3. Si las dos están vacías, nadie: la cuenta está libre ese día.
//
// Una cuenta SIN ninguna fila no se configuró por sección y sigue con su dueño de siempre
// (`picker_canonical_names`). Una configurada se rige solo por sus filas: si con las dos vacías
// cayera al dueño de siempre, no podría decir «antes no tenía a nadie», y como ese nombre cambia en
// cuanto un cambio empieza a regir, lo de antes se iría con la persona nueva. Le pasaría a «Mario
// Patiño», que estuvo sin dueño hasta el 21/12/2026.
//
// ── POR QUÉ EL PRIMER CAMBIO FIJA LAS DOS SECCIONES ───────────────────────────────────────────
//
// Sin filas, una cuenta rige por su dueño de siempre, que no tiene fecha. Si el primer cambio
// guardara solo su fila, todo lo anterior seguiría leyendo `picker_canonical_names`, y ese nombre
// cambia en cuanto el cambio empieza a regir (ver `nombresPorSincronizar`): lo de antes se iría con
// la persona nueva, que es justo lo que «vale desde» tiene que impedir. Por eso el primer cambio de
// una cuenta guarda también una fila «desde siempre» para cada sección, con quien la armaba hasta
// ahí (`filasParaGuardar`). Así, además, elegir a alguien para Congelados en una cuenta de Seco no
// se lleva también el lado de Seco.
//
// ── DÓNDE ENTRA ───────────────────────────────────────────────────────────────────────────────
//
// Es el último escalón de «tanda > tarjeta > dueño» (`planilla/nombrePorTanda.ts`): lo anotado en
// Picking o en la Planilla sigue mandando. Y en Estadísticas, el registro de olas sigue mandando:
// esto solo rige lo que todavía no se registró (`seguimiento/atribucion.ts`, vía «cuenta»).

import { buscadorDeNombres, claveDeCuenta } from '../seguimiento/nombreDeCuenta';
import { claveDeNombre, type Elegible } from './personasPicking';

export type SeccionDueno = 'seco' | 'congelados';

export const SECCIONES_DUENO: readonly SeccionDueno[] = ['seco', 'congelados'];

/** La fecha de las filas «desde siempre»: quien armaba cada sección antes del primer cambio. */
export const DESDE_SIEMPRE = '2000-01-01';

/** Cuántos días hacia atrás y hacia adelante se acepta un «vale desde». */
export const VENTANA_DIAS = 62;

/** A partir de esta hora, «vale desde» trae marcada la opción «Mañana»: se decide la tarde anterior. */
export const HORA_MANANA = 14;

/** Una fila de `cuenta_duenos`. */
export interface CambioDueno {
  /** `claveDeCuenta`: «control interno», aunque Odoo diga «Control Interno». */
  cuenta: string;
  seccion: SeccionDueno;
  /** El nombre como se muestra. Vacío: usa a la persona de la otra sección. */
  persona: string;
  /** `YYYY-MM-DD`. */
  desde: string;
  creadoPor?: string | null;
  /** ISO, de `created_at`. Desempata dos cambios del mismo día (no debería haberlos: hay UNIQUE). */
  creadoEn?: string | null;
}

/** Por qué se llegó a esa persona: su sección, la otra sección, o el dueño de siempre. */
export type ViaDueno = 'seccion' | 'otra' | 'cuenta';

export interface DuenoResuelto {
  /** `''` si la cuenta no tiene a nadie: quien llama decide qué mostrar. */
  persona: string;
  via: ViaDueno;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** ¿Es un día `YYYY-MM-DD` que existe? «2026-02-30» no. */
export function esDiaValido(dia: string): boolean {
  if (!ISO.test(dia ?? '')) return false;
  const [y, m, d] = dia.split('-').map(Number);
  const f = new Date(Date.UTC(y, m - 1, d));
  return f.getUTCFullYear() === y && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** `dia` corrido `n` días. Sin horas: no le afecta el horario de verano. */
export function correrDia(dia: string, n: number): string {
  const [y, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function otraSeccion(s: SeccionDueno): SeccionDueno {
  return s === 'seco' ? 'congelados' : 'seco';
}

/** La sección de una pestaña o de una unidad: Congelados o todo lo demás. */
export function seccionDeLado(esCongelados: boolean): SeccionDueno {
  return esCongelados ? 'congelados' : 'seco';
}

/** ¿Es una fila «desde siempre»? */
export function esDesdeSiempre(c: Pick<CambioDueno, 'desde'>): boolean {
  return c.desde <= DESDE_SIEMPRE;
}

type Indice = Map<string, Map<SeccionDueno, CambioDueno[]>>;

/** Los cambios agrupados por cuenta y sección, cada lista de la más vieja a la más nueva. */
function indexar(historial: readonly CambioDueno[]): Indice {
  const idx: Indice = new Map();
  for (const h of historial) {
    if (!h || !esDiaValido(h.desde) || !SECCIONES_DUENO.includes(h.seccion)) continue;
    const c = claveDeCuenta(h.cuenta ?? '');
    if (!c) continue;
    let porSeccion = idx.get(c);
    if (!porSeccion) { porSeccion = new Map(); idx.set(c, porSeccion); }
    const lista = porSeccion.get(h.seccion) ?? [];
    lista.push({ ...h, cuenta: c, persona: (h.persona ?? '').trim() });
    porSeccion.set(h.seccion, lista);
  }
  for (const porSeccion of idx.values()) {
    for (const lista of porSeccion.values()) {
      lista.sort((a, b) => a.desde.localeCompare(b.desde) || (a.creadoEn ?? '').localeCompare(b.creadoEn ?? ''));
    }
  }
  return idx;
}

function vigenteEn(lista: readonly CambioDueno[] | undefined, dia: string): CambioDueno | null {
  if (!lista) return null;
  let mejor: CambioDueno | null = null;
  for (const h of lista) {
    if (h.desde > dia) break;
    mejor = h;
  }
  return mejor;
}

/** El cambio que rige en un día para una cuenta y sección, o `null` si nunca se eligió. */
export function cambioVigente(
  historial: readonly CambioDueno[], cuenta: string, seccion: SeccionDueno, dia: string,
): CambioDueno | null {
  return vigenteEn(indexar(historial).get(claveDeCuenta(cuenta))?.get(seccion), dia);
}

/**
 * Un buscador del dueño de cada cuenta por sección y día. Se arma una vez: Estadísticas lo llama
 * miles de veces en un mes. `canonicos` es `picker_canonical_names` (`key → display_name`).
 */
export function resolvedorDeDuenos(
  historial: readonly CambioDueno[],
  canonicos?: Readonly<Record<string, string>>,
): (cuenta: string, seccion: SeccionDueno, dia: string) => DuenoResuelto {
  const idx = indexar(historial);
  const deSiempre = buscadorDeNombres(canonicos);
  return (cuenta, seccion, dia) => {
    const porSeccion = idx.get(claveDeCuenta(cuenta ?? ''));
    if (!porSeccion) return { persona: deSiempre(cuenta ?? ''), via: 'cuenta' };
    const propia = vigenteEn(porSeccion.get(seccion), dia);
    if (propia?.persona) return { persona: propia.persona, via: 'seccion' };
    const otra = vigenteEn(porSeccion.get(otraSeccion(seccion)), dia);
    if (otra?.persona) return { persona: otra.persona, via: 'otra' };
    // Configurada y con las dos secciones vacías (o antes de su primera fila): nadie. Ver la cabecera.
    return { persona: '', via: 'seccion' };
  };
}

/** El dueño de una cuenta para una sección en un día. Para muchas consultas, `resolvedorDeDuenos`. */
export function duenoEn(
  historial: readonly CambioDueno[], canonicos: Readonly<Record<string, string>> | undefined,
  cuenta: string, seccion: SeccionDueno, dia: string,
): DuenoResuelto {
  return resolvedorDeDuenos(historial, canonicos)(cuenta, seccion, dia);
}

/**
 * ¿Ese día la cuenta tiene una persona en Seco y OTRA en Congelados? Con eso Estadísticas deja de
 * cruzar las filas de olas de un lado al otro (ver «UNA CUENTA CON UNA PERSONA EN CADA LADO» en
 * `seguimiento/atribucion.ts`). Una cuenta sin configurar, o con la misma persona en los dos lados,
 * no lo está: ahí todo sigue como antes.
 */
export function cuentaDivididaEn(
  resolver: (cuenta: string, seccion: SeccionDueno, dia: string) => DuenoResuelto,
): (cuenta: string, dia: string) => boolean {
  return (cuenta, dia) => {
    const seco = resolver(cuenta, 'seco', dia).persona.trim();
    const congelados = resolver(cuenta, 'congelados', dia).persona.trim();
    return !!seco && !!congelados && claveDeNombre(seco) !== claveDeNombre(congelados);
  };
}

// ── LA CELDA DE AJUSTES ───────────────────────────────────────────────────────────────────────

export interface CeldaDueno {
  /** Lo que rige hoy. */
  actual: DuenoResuelto;
  /** El cambio de ESTA sección que rige hoy, o `null` si la cuenta nunca se configuró por sección. */
  vigente: CambioDueno | null;
  /** Quién la armaba el día antes del cambio vigente, si era otra persona: «antes Josué Suazo». */
  antes: string | null;
  /** Un cambio ya guardado que empieza después de hoy: «desde el 24/12: Joe Idrovo». */
  proximo: CambioDueno | null;
}

/** Lo que muestra la celda de una sección en la fila de una cuenta. */
export function celdaDueno(
  historial: readonly CambioDueno[], canonicos: Readonly<Record<string, string>> | undefined,
  cuenta: string, seccion: SeccionDueno, hoy: string,
): CeldaDueno {
  const resolver = resolvedorDeDuenos(historial, canonicos);
  const lista = indexar(historial).get(claveDeCuenta(cuenta))?.get(seccion);
  const vigente = vigenteEn(lista, hoy);
  const actual = resolver(cuenta, seccion, hoy);
  let antes: string | null = null;
  if (vigente && !esDesdeSiempre(vigente)) {
    const previo = resolver(cuenta, seccion, correrDia(vigente.desde, -1)).persona;
    if (previo && claveDeNombre(previo) !== claveDeNombre(actual.persona)) antes = previo;
  }
  const proximo = (lista ?? []).find(h => h.desde > hoy) ?? null;
  return { actual, vigente, antes, proximo };
}

/** Un tramo del historial: quién armó la sección, entre qué días. */
export interface TramoDueno {
  /** `null`: desde siempre (antes del primer cambio). */
  desde: string | null;
  /** `null`: hasta hoy, o sin fin todavía. */
  hasta: string | null;
  persona: string;
  /** La sección quedó vacía y usó a la persona de la otra. */
  vacia: boolean;
  creadoPor: string | null;
  creadoEn: string | null;
}

/** El historial de una sección, del más nuevo al más viejo. Vacío si nunca se configuró. */
export function tramosDe(historial: readonly CambioDueno[], cuenta: string, seccion: SeccionDueno): TramoDueno[] {
  const lista = indexar(historial).get(claveDeCuenta(cuenta))?.get(seccion) ?? [];
  return lista.map((h, i) => ({
    desde: esDesdeSiempre(h) ? null : h.desde,
    hasta: i + 1 < lista.length ? correrDia(lista[i + 1].desde, -1) : null,
    persona: h.persona,
    vacia: !h.persona,
    creadoPor: h.creadoPor ?? null,
    creadoEn: h.creadoEn ?? null,
  })).reverse();
}

// ── GUARDAR UN CAMBIO ─────────────────────────────────────────────────────────────────────────

export interface PedidoDueno {
  cuenta: string;
  seccion: SeccionDueno;
  /** El nombre elegido, o `''` para dejar la sección vacía. */
  persona: string;
  desde: string;
}

export type ValidacionDueno =
  | { ok: true; cuenta: string; seccion: SeccionDueno; persona: string; desde: string }
  | { ok: false; motivo: string };

/**
 * ¿Se puede guardar este cambio? La persona tiene que estar en la lista —se elige, no se escribe—,
 * y se guarda con el nombre de la lista: dos grafías del mismo nombre son las que ya no se pueden
 * sumar en ninguna métrica (ver la cabecera de `personasPicking.ts`).
 */
export function validarCambioDueno(
  p: Partial<PedidoDueno>,
  ctx: { hoy: string; cuentas: readonly string[]; lista: readonly Elegible[] },
): ValidacionDueno {
  const cuenta = claveDeCuenta(String(p.cuenta ?? ''));
  if (!cuenta) return { ok: false, motivo: 'Falta la cuenta.' };
  if (!ctx.cuentas.some(c => claveDeCuenta(c) === cuenta)) return { ok: false, motivo: 'Esa cuenta no está en la lista.' };
  if (!SECCIONES_DUENO.includes(p.seccion as SeccionDueno)) return { ok: false, motivo: 'Sección desconocida.' };
  const desde = String(p.desde ?? '');
  if (!esDiaValido(desde)) return { ok: false, motivo: 'Elige desde qué día vale.' };
  if (desde < correrDia(ctx.hoy, -VENTANA_DIAS) || desde > correrDia(ctx.hoy, VENTANA_DIAS)) {
    return { ok: false, motivo: `El día tiene que estar a menos de ${VENTANA_DIAS} días de hoy.` };
  }
  const escrita = String(p.persona ?? '').trim();
  if (!escrita) return { ok: true, cuenta, seccion: p.seccion as SeccionDueno, persona: '', desde };
  const clave = claveDeNombre(escrita);
  const elegida = ctx.lista.find(e => e.clave === clave);
  if (!elegida) return { ok: false, motivo: `«${escrita}» no está en la lista: agrégala primero.` };
  return { ok: true, cuenta, seccion: p.seccion as SeccionDueno, persona: elegida.nombre, desde };
}

/**
 * Las filas que hay que guardar para un cambio ya validado: el cambio, y si es el primero de la
 * cuenta, una fila «desde siempre» por sección con quien la armaba hasta ahí (ver la cabecera).
 *
 * `canonicos` es `picker_canonical_names` ANTES del cambio.
 */
export function filasParaGuardar(
  historial: readonly CambioDueno[],
  canonicos: Readonly<Record<string, string>> | undefined,
  cambio: Omit<PedidoDueno, 'cuenta'> & { cuenta: string },
): Array<Pick<CambioDueno, 'cuenta' | 'seccion' | 'persona' | 'desde'>> {
  const cuenta = claveDeCuenta(cambio.cuenta);
  const filas: Array<Pick<CambioDueno, 'cuenta' | 'seccion' | 'persona' | 'desde'>> = [];
  const yaTiene = indexar(historial).get(cuenta);
  if (!yaTiene && cambio.desde > DESDE_SIEMPRE) {
    const deSiempre = buscadorDeNombres(canonicos)(cambio.cuenta);
    for (const s of SECCIONES_DUENO) filas.push({ cuenta, seccion: s, persona: deSiempre, desde: DESDE_SIEMPRE });
  }
  filas.push({ cuenta, seccion: cambio.seccion, persona: cambio.persona.trim(), desde: cambio.desde });
  return filas;
}

/**
 * El cambio que hace la pantalla de siempre —la del teléfono y `/api/picker-canonical-names`—, que
 * conoce UN dueño por cuenta: rige para las dos secciones desde hoy. Sin esto, un nombre cambiado ahí
 * en una cuenta configurada por sección se aceptaba y no se aplicaba, que es la peor forma de fallar.
 */
export function cambioDeLaPantallaDeSiempre(cuenta: string, persona: string, hoy: string): PedidoDueno[] {
  return SECCIONES_DUENO.map(seccion => ({ cuenta: claveDeCuenta(cuenta), seccion, persona: persona.trim(), desde: hoy }));
}

/**
 * Las cuentas cuyo `display_name` ya no es el de hoy: un cambio con «vale desde» empezó a regir.
 * `picker_canonical_names` sigue siendo lo que leen la auditoría, la lista de personas y la pantalla
 * del teléfono, y tiene que decir quién arma Seco hoy (o Congelados, si Seco está vacía). Solo
 * cuentas configuradas por sección: las demás no se tocan.
 */
export function nombresPorSincronizar(
  historial: readonly CambioDueno[],
  canonicos: Readonly<Record<string, string>>,
  hoy: string,
): Array<{ key: string; antes: string; ahora: string }> {
  const idx = indexar(historial);
  const resolver = resolvedorDeDuenos(historial, canonicos);
  const out: Array<{ key: string; antes: string; ahora: string }> = [];
  for (const [key, antes] of Object.entries(canonicos)) {
    if (!idx.has(claveDeCuenta(key))) continue;
    const r = resolver(key, 'seco', hoy);
    if (r.via === 'cuenta') continue;
    // Sin nadie hoy, la pistola queda «sin asignar», que es un estado normal (`nombresDePicker.ts`).
    if (r.persona !== (antes ?? '')) out.push({ key, antes: antes ?? '', ahora: r.persona });
  }
  return out;
}

/** La opción marcada de «vale desde»: hoy antes de las 14:00 y mañana después. */
export function valeDesdePorDefecto(hoy: string, hora: number): string {
  return hora < HORA_MANANA ? hoy : correrDia(hoy, 1);
}

/** «2026-12-24» → «24/12». */
export function diaCorto(dia: string): string {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}
