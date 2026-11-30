// La sección de la Planilla que le toca a un movimiento de Odoo, o `null` si no tiene celda.
// Puro y testeable.
//
// ── POR QUÉ ES SU PROPIO ARCHIVO ──────────────────────────────────────────────────────────────
//
// Es la regla de QUÉ SE PUEDE REGISTRAR en la hoja de olas, y la usan dos lugares que tienen que
// decir exactamente lo mismo:
//
//   · `movimientosDesdeOdoo`, que arma la Planilla: lo que no tiene sección no tiene celda.
//   · `agruparPorDia`, que alimenta el aviso de días sin registrar.
//
// Cuando cada uno tenía su regla, se separaron. El domingo 29/11/2026 —fin de semana Black— hubo
// 11 movimientos con tanda, uno por tienda, todos del estilo «Abastecimiento de emergencia Black
// 16PQA 29/11/2026»: ninguno dice de qué sección es. El aviso contaba todo lo que tuviera tanda y
// pidió registrar el domingo; la Planilla no tenía dónde ponerlos y mostró el día vacío, con las
// 34 tiendas del LUNES (el calendario no tiene domingo y lo dobla al lunes: `diaCalendario`).
// Confirmar el registro desde ahí habría agregado a la hoja de olas un bloque de 105 filas vacías
// con fecha de domingo. Ver la cabecera de `diasPendientes.ts`.
//
// ── QUÉ QUEDA AFUERA, Y POR QUÉ ───────────────────────────────────────────────────────────────
//
// · Lo que el `origin` no dice de qué sección es: emergencias, Extra, Agregados, Solicitudes,
//   mermas. Ponerle una sección por defecto metería una fila falsa en una hoja que se firma (ver
//   la cabecera de `desdeOdoo.ts`). Que los Extra, Agregados y Solicitudes no vayan a olas es
//   además decisión del coordinador (21/11/2026).
// · Congelados: tiene su propia pestaña, y en la hoja de olas sus filas van vacías a propósito.
// · Las auditorías: son un movimiento GEMELO del original —mismas líneas, misma tienda, misma
//   sección— con el auditor como responsable. `esAuditoria` atrapa también la «AUDIOTORIA» del
//   19/11/2026, que se coló por el filtro exacto de Odoo y dejó a 53VAL Comida con dos personas.

import { categoriaDeOrigin, esAuditoria } from '@/features/despacho/shared/aperturaOdoo';
import { SECCIONES, type SeccionPlanilla } from './armarPlanilla';

const ES_SECCION = new Set<string>(SECCIONES);

/** Comida, Aseo, Hogar o Chocolates; `null` si el movimiento no tiene celda en la Planilla. */
export function seccionDePlanilla(origin: string | null | undefined): SeccionPlanilla | null {
  if (esAuditoria(origin)) return null;
  const cat = categoriaDeOrigin(origin);
  return cat && ES_SECCION.has(cat) ? (cat as SeccionPlanilla) : null;
}
