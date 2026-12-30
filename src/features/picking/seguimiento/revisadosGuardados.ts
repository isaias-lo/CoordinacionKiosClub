// Dónde se guarda lo que se dio por revisado en «Revisión» (30/12/2026). Puro y testeable.
//
// En el EQUIPO (`localStorage`), no en una base ni en el respaldo: darlo por revisado es una decisión de quien mira,
// no un dato compartido, y así no toca nada de nadie. La contra es que lo marcado en el computador no sale marcado en
// el teléfono. Se guardan las firmas (`firmaDeDia` en `revisionDelPeriodo.ts`), con tope: las más viejas se van
// primero, y una firma vieja que se va solo hace que ese aviso vuelva a aparecer.

export const CLAVE_REVISADOS = 'estadisticas_revision_revisados';
export const TOPE_REVISADOS = 500;

/** Lo guardado, como conjunto. Cualquier cosa que no sea una lista de textos se ignora: nada revisado. */
export function leerRevisados(crudo: string | null | undefined): Set<string> {
  try {
    const j: unknown = JSON.parse(crudo ?? '[]');
    return new Set(Array.isArray(j) ? j.filter((x): x is string => typeof x === 'string' && x !== '') : []);
  } catch {
    return new Set();
  }
}

/** Lo que se guarda: las últimas `TOPE_REVISADOS`, en el orden en que se marcaron. */
export function textoRevisados(revisados: Iterable<string>, tope = TOPE_REVISADOS): string {
  const xs = [...revisados];
  return JSON.stringify(xs.slice(Math.max(0, xs.length - tope)));
}

/** Suma firmas al final; una que ya estaba pasa al final, como recién marcada. */
export function conRevisadas(revisados: ReadonlySet<string>, nuevas: readonly string[]): Set<string> {
  const out = new Set(revisados);
  for (const f of nuevas) { out.delete(f); out.add(f); }
  return out;
}
