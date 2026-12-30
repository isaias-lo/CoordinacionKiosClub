// Qué días se le piden a Odoo y qué tiendas trabajaron, para la Planilla de un día. Puro y testeable.
//
// ── EL 18 Y EL 19/12/2026 SALÍAN EN BLANCO ────────────────────────────────────────────────────
//
// La Planilla de un día pasado arma su lista con el calendario semanal VIGENTE (`codsDelDia`), que es una
// plantilla por día de la semana y cambia. El 27/12 el viernes quedó vacío por la semana del feriado, y el
// sábado también estaba en cero. Con la lista vacía no salía ningún día que pedir (`agruparConsultasPorDia`
// arma los días A PARTIR de las tiendas), la Planilla no le preguntaba nada a Odoo y el viernes 18 y el
// sábado 19 salían vacíos, con 340 y 163 movimientos validados en Odoo y los dos días registrados en olas.
//
// Eran dos defectos que se tapaban entre sí:
//
//   · `diasAPedir`: el día que se mira se pide SIEMPRE, aunque la lista esté vacía.
//   · `tiendasConCarga`: `codsDelDia` ya sabía sumar «las que tuvieron carga y no estaban» —lo pensado para el
//     viernes 13/11, con 31 tiendas trabajando contra 27 del calendario—, pero recibía los movimientos que la
//     Planilla ya había filtrado con su propia lista, y encima los del día que se miraba ANTES. Nunca agregaba
//     las que faltaban. Esto las saca de los movimientos CRUDOS de ese día, antes de ese filtro.
//
// Vale para los días pasados. Hoy la lista sigue saliendo de la pantalla de Picking (calendario, adelantos y
// cambios a mano), y lo de una tienda que hoy no despacha sigue en «Tiendas que hoy no despachan», sin ir a
// olas: decisión del coordinador del 22/11/2026, reafirmada el 30/12 (ver `extrasPlanilla.ts`).

import { resolveStoreCode } from '@/features/picking/picking-utils';
import type { ConsultaPorDia } from '@/features/despacho/shared/consultasPorDia';
import type { MovimientoOdoo } from './desdeOdoo';
import { seccionDePlanilla } from './seccionDePlanilla';

/**
 * Los días que se le piden a Odoo: el que se mira PRIMERO, aunque ninguna tienda lo pida, y después los de
 * las aperturas en el orden en que vienen. Sin repetidos.
 */
export function diasAPedir(consultas: readonly Pick<ConsultaPorDia, 'dia'>[], fecha: string): string[] {
  return [...new Set([fecha, ...consultas.map(c => c.dia)])];
}

/**
 * Las tiendas con trabajo de la Planilla el día `fecha`, ordenadas: un movimiento de Comida, Aseo, Hogar o
 * Chocolates (`seccionDePlanilla`, la misma regla con que se dibuja y se registra), asignado o hecho —lo demás
 * no es trabajo, ver la cabecera de `armarPlanilla.ts`—, de una tienda (`esTienda`).
 *
 * Solo los movimientos pedidos para ESE día: al cambiar de día, los del anterior siguen en pantalla hasta que
 * llega la respuesta, y no pueden colarse en la lista del nuevo.
 */
export function tiendasConCarga(
  crudos: readonly MovimientoOdoo[] | null | undefined,
  fecha: string,
  esTienda: (cod: string) => boolean = () => true,
): string[] {
  const out = new Set<string>();
  for (const m of crudos ?? []) {
    if (m.dia !== fecha) continue;
    if (m.estado !== 'done' && m.estado !== 'assigned') continue;
    if (!seccionDePlanilla(m.origin)) continue;
    const cod = resolveStoreCode({ toLocation: m.toLocation, origin: m.origin, partner: m.partner });
    if (!cod || !esTienda(cod)) continue;
    out.add(cod);
  }
  return [...out].sort();
}
