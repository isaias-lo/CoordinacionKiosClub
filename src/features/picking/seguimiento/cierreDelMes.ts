// «Cerrar el mes» en el respaldo: qué se puede cerrar, cómo se llama la pestaña y a quién se saca de la P. Puro.
//
// ── POR QUÉ (pedido y aprobado por el coordinador el 29/12/2026) ──────────────────────────────────────────────
//
// «Bono» calcula con el período que esté puesto en «Todo» y con lo marcado en P a S. Si después de pagar un mes
// se cambian las marcas o el período, el cálculo de ese mes cambia. Al cerrarlo, la app copia «Bono» tal como quedó
// —solo valores— a «Bono Picking · históricos», una pestaña por mes, y recién después saca de la P a quienes
// quedaron en «No» en «Termina mes»: los que se fueron, para que la lista no crezca sin fin.
//
//   · Solo un mes completo (del 1 al último día) y ya terminado: así no se puede cerrar a medias ni por error.
//   · Una vez por mes: si la pestaña ya existe, no se pisa.
//   · Los históricos son para consultar: la app no los lee.
//
// Se saca a todos los «No» y no solo a los que faltan en la A del mes nuevo, porque al cerrar la A todavía muestra
// el mes que se cierra. Si alguno vuelve, `personasParaAgregar` lo agrega de nuevo a la P, sin marcas.

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
  'noviembre', 'diciembre'];

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** El último día del mes de una fecha ISO: '2026-12-…' → '2026-12-31'. */
export function ultimoDelMes(iso: string): string {
  const [, a, m] = ISO.exec(iso) ?? [];
  const dia = new Date(Date.UTC(Number(a), Number(m), 0)).getUTCDate();
  return `${a}-${m}-${String(dia).padStart(2, '0')}`;
}

/** La pestaña de los históricos para el mes que empieza en `desde`: '2026-12-01' → 'dic 2026'. */
export function nombreDePestana(desde: string): string {
  return `${MESES[Number(desde.slice(5, 7)) - 1]} ${desde.slice(0, 4)}`;
}

/** «diciembre 2026», para decirlo en pantalla. */
export function nombreDelMes(desde: string): string {
  return `${MESES_LARGOS[Number(desde.slice(5, 7)) - 1]} ${desde.slice(0, 4)}`;
}

export interface RevisionDeCierre {
  puede: boolean;
  /** Por qué no, en palabras para la pantalla. */
  motivo?: string;
  /** La pestaña que se crearía, aunque no se pueda (para decir cuál ya existe). */
  pestana: string;
}

/**
 * ¿Se puede cerrar el período que tiene «Bono»? `desde` y `hasta` en ISO (los de «Todo»), `hoy` en ISO de Chile,
 * `pestanas` = las que ya tienen los históricos.
 */
export function revisarCierre(p: { desde: string; hasta: string; hoy: string; pestanas: readonly string[] }): RevisionDeCierre {
  const { desde, hasta, hoy } = p;
  if (!ISO.test(desde) || !ISO.test(hasta)) {
    return { puede: false, pestana: '', motivo: 'No pude leer el período de «Todo» (Desde y Hasta).' };
  }
  const pestana = nombreDePestana(desde);
  if (!desde.endsWith('-01') || hasta !== ultimoDelMes(desde)) {
    return { puede: false, pestana, motivo: `El período de «Todo» va del ${dm(desde)} al ${dm(hasta)}: no es un mes completo. `
      + 'Para cerrar, ponlo del 1 al último día del mes.' };
  }
  if (hoy <= hasta) {
    return { puede: false, pestana, motivo: `${nombreDelMes(desde)} todavía no termina: se puede cerrar desde el día siguiente al ${dm(hasta)}.` };
  }
  const clave = (s: string) => s.trim().toLocaleLowerCase('es');
  if (p.pestanas.some(t => clave(t) === clave(pestana))) {
    return { puede: false, pestana, motivo: `«${pestana}» ya está en los históricos: ese mes ya se cerró.` };
  }
  return { puede: true, pestana };
}

/** Una celda de Sheets con el valor tal cual: un texto que empieza con «=» queda como texto, no como fórmula. */
export interface CeldaCopiada { userEnteredValue?: { numberValue?: number; boolValue?: boolean; stringValue?: string } }

/**
 * Los valores leídos de «Bono» como filas de celdas, para crear la pestaña y llenarla en UNA sola llamada: si algo
 * falla no queda una pestaña a medias que después bloquee el reintento («ya se cerró»).
 */
export function aCeldas(valores: ReadonlyArray<ReadonlyArray<unknown>>): Array<{ values: CeldaCopiada[] }> {
  return valores.map(fila => ({
    values: fila.map((v): CeldaCopiada => {
      if (typeof v === 'number' && Number.isFinite(v)) return { userEnteredValue: { numberValue: v } };
      if (typeof v === 'boolean') return { userEnteredValue: { boolValue: v } };
      if (v === null || v === undefined || v === '') return {};
      return { userEnteredValue: { stringValue: String(v) } };
    }),
  }));
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/**
 * Las filas P a S de «Bono» después de cerrar: sin las de «No» en «Termina mes» (R), en el mismo orden y juntas
 * arriba, para que Q, R y S sigan pegadas a su nombre. Las filas vacías también se van. `sacar` son los nombres que
 * salen, para decirlos antes de confirmar.
 */
export function filasDeLaP(ps: ReadonlyArray<ReadonlyArray<unknown>>): { quedan: string[][]; sacar: string[] } {
  const texto = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  const quedan: string[][] = [];
  const sacar: string[] = [];
  for (const fila of ps) {
    const [p, q, r, s, t] = [0, 1, 2, 3, 4].map(i => texto(fila[i]));
    if (p.trim() === '') continue;
    if (sinTildes(r) === 'no') { sacar.push(p); continue; }
    // La T (Auditoría, 31/12/2026) va con su fila: si se quedara quieta, al juntar las filas quedaría al lado de otra persona.
    quedan.push([p, q, r, s, t]);
  }
  return { quedan, sacar };
}
