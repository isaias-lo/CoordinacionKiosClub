// Una persona, un nombre en toda la respuesta de Estadísticas. Módulo puro.
//
// El 17/12/2026 una persona salió en dos filas porque en la hoja de olas estaba escrita en minúsculas. Juntarla en
// cada lista por separado no alcanza: la tabla, las áreas, el detalle y las pestañas se cruzan por el nombre exacto, y
// cada una podía quedarse con una escritura distinta. Por eso se elige UNA vez, sobre todo lo que trajo el período.
//
// Solo junta lo que se escribe igual salvo tildes, mayúsculas, espacios y «(Apoyo)» (`claveDePersona`). Un apellido
// escrito de otra forma NO se junta: eso lo tiene que confirmar una persona.

import { claveDePersona } from './respaldoProductividad';

/**
 * De cualquier escritura de un nombre a la que se muestra: la de Ajustes si está, y si no la que más aparece.
 * `nombres` son los del período, repetidos las veces que aparecen.
 */
export function unSoloNombre(nombres: Iterable<string>, deAjustes: Iterable<string> = []): (nombre: string) => string {
  const veces = new Map<string, Map<string, number>>();
  for (const n of nombres) {
    const k = claveDePersona(n);
    if (!k) continue;
    const m = veces.get(k) ?? new Map<string, number>();
    m.set(n, (m.get(n) ?? 0) + 1);
    veces.set(k, m);
  }
  const elegido = new Map<string, string>();
  for (const [k, m] of veces) {
    elegido.set(k, [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]);
  }
  for (const n of deAjustes) {
    const k = claveDePersona(n);
    if (k && elegido.has(k)) elegido.set(k, n.trim());
  }
  return (nombre: string) => elegido.get(claveDePersona(nombre)) ?? nombre;
}
