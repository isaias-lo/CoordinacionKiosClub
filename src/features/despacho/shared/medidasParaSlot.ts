// Las medidas que se escriben en `picking_pallets`, en el formato que la columna acepta. PURO.
//
// ── POR QUÉ (reporte del 10/12/2026) ────────────────────────────────────────────────────────────
//
// `alto`, `largo` y `ancho` son INTEGER en `picking_pallets`; `peso_kg` y `peso_v` son numeric.
// Bodega deja escribir medidas con decimales («80,5 cm»), y un update con `alto: 80.5` lo rechaza
// Postgres ENTERO (PATCH 400): tampoco entra el peso. La planilla sí lo recibe, así que en Bodega
// todo se ve guardado, pero el slot queda sin peso y:
//
//   · el aviso «Ayer quedaron 1 B sin pesar» cuenta un bulto que se pesó;
//   · CRUCE PESOS, que suma `picking_pallets.peso_kg`, pierde esos kilos.
//
// Medido del 1 al 9/12: las 45 unidades registradas con alto decimal quedaron sin peso en el slot,
// las 45. El 33CON del 09/12: «2B · 33 kg, alto 80,5» → PATCH 400; «1B · 30 kg, alto 80» → 200.
//
// Se redondea al centímetro (lo que la columna guarda) en vez de cambiar el tipo de la columna:
// es un cambio de la base de producción, y el volumétrico se calcula antes con la medida exacta.

const ENTERAS = ['alto', 'largo', 'ancho'] as const;

/** Medida en centímetros enteros, o `null` si no es un número. */
export function medidaEntera(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n) : null;
}

/**
 * Los mismos campos, con `alto`/`largo`/`ancho` redondeados al centímetro. Solo toca las claves
 * que vienen: un update que no nombra una medida no la escribe.
 */
export function camposParaSlot<T extends Record<string, unknown>>(campos: T): T {
  const out: Record<string, unknown> = { ...campos };
  for (const k of ENTERAS) {
    if (k in out && out[k] !== undefined) out[k] = medidaEntera(out[k]);
  }
  return out as T;
}
