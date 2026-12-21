// ¿Lo que voy a subir ya está en el servidor, igual? Puro y testeable.
//
// ── POR QUÉ (21/12/2026, corte por cuota de Supabase) ──────────────────────────────────────────
//
// Cada cambio de Bodega se subía una vez por equipo, no una vez. Medido el 21/12 en los logs: un
// pallet guardado a las 17:10:50 produjo OCHO escrituras idénticas de 16 KB en 12 segundos, desde
// cuatro equipos. Cada una se reparte por Realtime a todos los demás.
//
// `syncBase.ts` ya describe esa tormenta y su corta-ecos, pero el corta-ecos seguía sin cortar por
// otro motivo: `state` es `jsonb`, y Postgres guarda los campos de cada ítem en SU orden, no en el
// que se los mandaron. El mismo pallet vuelve con las claves en otro orden, la comparación de
// textos da distinto, el equipo «adopta» lo que ya tenía y lo vuelve a subir.
//
// No se cambia `serializarBase`: el merge compara ítems contra esa base con `JSON.stringify`, así
// que ordenarle las claves le haría ver cambios que nadie hizo. Esto es una comparación aparte,
// solo para decidir si hace falta subir.
//
// Ante cualquier duda dice que NO está: subir de más cuesta tráfico, no subir pierde trabajo.

interface EstadoCompartido {
  registrado?: unknown; registros?: unknown; decisiones?: unknown;
  fechaDespacho?: unknown; borrados?: unknown;
}

function ordenado(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ordenado);
  if (!v || typeof v !== 'object') return v;
  const src = v as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(src).sort()) out[k] = ordenado(src[k]);
  return out;
}

/**
 * Huella de TODO lo que se comparte, sin importar el orden de las claves. `contenido` es lo propio
 * de cada espejo (`{ dispatch, pdfData }` o `{ step, regimen, items }`). `sessionDate` y `pushedAt`
 * quedan fuera: cambian en cada subida.
 */
export function huellaCompartida(contenido: Record<string, unknown>, e: EstadoCompartido): string {
  return JSON.stringify(ordenado({
    ...contenido,
    registrado: e.registrado === true,
    registros: e.registros ?? {},
    decisiones: e.decisiones ?? {},
    fechaDespacho: e.fechaDespacho || null,
    // El orden de las lápidas no significa nada: cada equipo las aprende en otro orden.
    borrados: Array.isArray(e.borrados) ? [...new Set(e.borrados.map(String))].sort() : [],
  }));
}

/** Huella del estado de Nacional. */
export const huellaNacional = (s: EstadoCompartido & { dispatch?: unknown; pdfData?: unknown }): string =>
  huellaCompartida({ dispatch: s.dispatch ?? {}, pdfData: s.pdfData ?? {} }, s);

/** Huella del estado de RM/Costa. */
export const huellaSantiago = (s: EstadoCompartido & { step?: unknown; regimen?: unknown; items?: unknown }): string =>
  huellaCompartida({ step: s.step ?? null, regimen: s.regimen ?? null, items: s.items ?? {} }, s);

export interface LoQueTieneElServidor {
  /** Llegó un remoto vigente (no uno más viejo que lo ya incorporado). */
  llego(huella: string): void;
  /** Sale una subida. Devuelve su número, para `termino`. */
  sale(): number;
  termino(numero: number, ok: boolean, huella: string): void;
  /** ¿El servidor tiene exactamente esto? */
  tiene(huella: string): boolean;
}

/**
 * Recuerda lo último que se sabe del servidor. Con una subida en vuelo no se sabe nada: si alguien
 * agrega un pallet y lo deshace antes de que la subida llegue, el estado vuelve a ser el de antes
 * pero el servidor está por recibir el otro. Ahí hay que subir de nuevo.
 */
export function crearLoQueTieneElServidor(): LoQueTieneElServidor {
  let conocida: string | null = null;
  let ultima = 0;
  const enVuelo = new Set<number>();
  return {
    llego(huella) { if (enVuelo.size === 0) conocida = huella; },
    sale() { conocida = null; ultima += 1; enVuelo.add(ultima); return ultima; },
    termino(numero, ok, huella) {
      enVuelo.delete(numero);
      // Solo vale si fue la última en salir y no queda otra viajando: si no, no se sabe cuál quedó.
      conocida = ok && numero === ultima && enVuelo.size === 0 ? huella : null;
    },
    tiene(huella) { return enVuelo.size === 0 && conocida !== null && conocida === huella; },
  };
}

/** ¿Las mismas tiendas con los mismos ítems? Una tienda vacía es lo mismo que una que no está. */
export function mismasTiendas(a: unknown, b: unknown): boolean {
  const f = (v: unknown) => JSON.stringify(ordenado(Object.fromEntries(
    Object.entries((v ?? {}) as Record<string, unknown>).filter(([, l]) => Array.isArray(l) && l.length > 0))));
  return f(a) === f(b);
}

// ── EL RESCATE ─────────────────────────────────────────────────────────────────────────────────
//
// La fila es una sola y gana el último que escribe. Si otro equipo sube su copia antes de haber
// recibido mi pallet, la base se queda sin él: el otro no se entera (mi subida es más vieja que la
// suya y la descarta) y yo lo conservo en pantalla creyendo que ya lo subí. Lo que lo devolvía era,
// de casualidad, la tormenta de ecos. Sin ecos hay que hacerlo a propósito: si después de fusionar
// tengo algo distinto de lo que llegó, vuelvo a subir.
//
// Con freno: si dos equipos no logran ponerse de acuerdo sobre un ítem (uno lo tiene borrado y el
// otro restaurado), se corregirían entre sí para siempre.

const RESCATES_SEGUIDOS = 3;
const VENTANA_RESCATE_MS = 60_000;

/** Cuánto esperar para el próximo rescate, y la lista de rescates a recordar. */
export function esperaDeRescate(previos: readonly number[], ahora: number): { espera: number; previos: number[] } {
  const recientes = previos.filter(t => ahora - t < VENTANA_RESCATE_MS);
  if (recientes.length < RESCATES_SEGUIDOS) return { espera: 0, previos: [...recientes, ahora] };
  return { espera: VENTANA_RESCATE_MS, previos: recientes };
}
