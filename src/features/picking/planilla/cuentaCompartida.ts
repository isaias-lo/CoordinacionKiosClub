// ¿Una misma cuenta quedó con dos personas el mismo día en la hoja PICKING? Módulo puro: entran
// las filas del día y lo que se va a escribir, sale a quién le va a abonar todo la hoja del bono.
//
// ── POR QUÉ HACE FALTA AVISAR ─────────────────────────────────────────────────────────────────
//
// El registro escribe bien a cada uno en su fila: si en la Planilla se eligió a un apoyo para una
// tienda, en esa fila va su nombre y en las del dueño va el dueño. Lo que la app no puede cambiar
// es cómo busca la hoja del bono:
//
//     Tiempo Picking!D = XLOOKUP(CONCAT(fecha; cuenta); PICKING!T:T; PICKING!F:F; cuenta; 0; 1)
//
// Fecha + cuenta, y la PRIMERA fila que calza. No mira la tienda. Si dos personas usaron la misma
// cuenta el mismo día, todo lo de esa cuenta queda a nombre de quien está en la primera fila.
// Casos reales de noviembre de 2026, leídos en «Tiempo Picking»:
//
//   02/11 Pickers 11  el registro tenía a una persona en 54MPQ Comida y a otra en chocolates; los
//                     17 pedidos de la cuenta quedaron con el nombre de la primera fila.
//   24/11 Inventario  23PEÑ, de la segunda persona, quedó con el nombre de la primera.
//   02/11 Inventario  lo de la segunda persona quedó con el nombre de alguien que no tiene fila en
//                     el bono, así que no lo suma ninguna fila.
//
// Del 02 al 27/11 pasó 18 veces (14 en congelados, con la cuenta Mario Patiño). El arreglo de fondo
// es un cambio en la hoja de Mario —buscar por pedido—; mientras tanto, esto evita registrar a ciegas.

import type { Escritura, FilaHoja } from './registroOlas';
import { normalizar } from './parejasCelda';

export interface CuentaCompartida {
  /** La cuenta como quedó escrita en la primera fila. */
  cuenta: string;
  /** La persona de la primera fila de esa cuenta: a quien la hoja le va a abonar todo. */
  primera: string;
  /** Todas las personas de la cuenta ese día, en el orden de sus filas, con dónde trabajó cada una. */
  personas: Array<{ nombre: string; lugares: string[] }>;
}

const SECCION_LEGIBLE: Record<string, string> = {
  COMIDA: 'Comida', ASEO: 'Aseo', HOGAR: 'Hogar', CHOCOLATES: 'chocolates', CONGELADOS: 'congelados',
};

/** «20CTC Hogar», o solo la sección en las filas del día entero (chocolates, congelados). */
function lugarDeFila(f: FilaHoja, tienda: string): string {
  const s = normalizar(f.seccion);
  const seccion = SECCION_LEGIBLE[s] ?? f.seccion.trim();
  return tienda ? `${tienda} ${seccion}` : seccion;
}

/**
 * Las cuentas que, después de registrar, van a tener dos personas o más en el día.
 *
 * Mira el estado FINAL de cada fila: lo que se va a escribir y, si no, lo que ya había —también lo
 * escrito a mano—, porque el XLOOKUP de la hoja no distingue quién lo escribió. `tiendaDeFila` es la
 * tienda arrastrada de cada fila (ver `tiendaDeCadaFila`): las del día entero no la tienen.
 */
export function cuentasCompartidas(
  filas: readonly FilaHoja[],
  escrituras: readonly Escritura[],
  tiendaDeFila: ReadonlyMap<number, string>,
): CuentaCompartida[] {
  const escrito = new Map(escrituras.map(e => [`${e.fila}|${e.columna}`, e.valor]));
  const porCuenta = new Map<string, Array<{ fila: number; persona: string; cuenta: string; lugar: string }>>();
  for (const f of filas) {
    const persona = (escrito.get(`${f.fila}|F`) ?? f.pistolero).trim();
    const cuenta = (escrito.get(`${f.fila}|S`) ?? f.usuario).trim();
    if (!persona || !cuenta) continue;
    const k = normalizar(cuenta);
    const xs = porCuenta.get(k) ?? [];
    xs.push({ fila: f.fila, persona, cuenta, lugar: lugarDeFila(f, tiendaDeFila.get(f.fila) ?? '') });
    porCuenta.set(k, xs);
  }

  const out: CuentaCompartida[] = [];
  for (const xs of porCuenta.values()) {
    const ordenadas = [...xs].sort((a, b) => a.fila - b.fila);
    const porPersona = new Map<string, { nombre: string; lugares: string[] }>();
    for (const x of ordenadas) {
      const kp = normalizar(x.persona);
      const p = porPersona.get(kp) ?? { nombre: x.persona, lugares: [] };
      if (!p.lugares.includes(x.lugar)) p.lugares.push(x.lugar);
      porPersona.set(kp, p);
    }
    if (porPersona.size < 2) continue;
    const personas = [...porPersona.values()];
    // La grafía de la cuenta y la persona «primera» salen de la fila más arriba: es la que encuentra
    // el XLOOKUP de la hoja.
    out.push({ cuenta: ordenadas[0].cuenta, primera: personas[0].nombre, personas });
  }
  return out.sort((a, b) => a.cuenta.localeCompare(b.cuenta, 'es'));
}

/** «A», «A y B», «A, B y C». */
function enumerar(xs: readonly string[]): string {
  return xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;
}

/** Hasta tres lugares; el resto se cuenta. */
function lugares(xs: readonly string[]): string {
  return xs.length <= 3 ? xs.join(', ') : `${xs.slice(0, 3).join(', ')} y ${xs.length - 3} más`;
}

/** El texto del aviso, dicho para quien registra: quién, dónde, y a quién le va a quedar todo. */
export function avisoDeCuentaCompartida(c: CuentaCompartida): string {
  const quienes = enumerar(c.personas.map(p => `${p.nombre} (${lugares(p.lugares)})`));
  return `${c.cuenta}: ${quienes}. Se escribe cada uno en su fila, pero la hoja del bono busca el nombre ` +
         `por fecha + cuenta y se queda con la primera fila: todo lo de ${c.cuenta} de este día va a quedar ` +
         `a nombre de ${c.primera}.`;
}
