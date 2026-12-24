/**
 * Singular o plural según la cantidad, para no mostrar «1 abiertas» ni «1 días».
 * El plural se pasa solo cuando no es el singular con una «s» al final: para «día» → «días» no
 * hace falta, para «lugar» → «lugares» sí.
 */
export function plural(n: number, singular: string, pluralForma = `${singular}s`): string {
  return n === 1 ? singular : pluralForma;
}

/** «1 abierta», «3 abiertas», «0 abiertas». */
export function contar(n: number, singular: string, pluralForma?: string): string {
  return `${n} ${plural(n, singular, pluralForma)}`;
}
