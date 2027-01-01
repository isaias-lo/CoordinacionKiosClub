// Lo que va debajo de un número de Estadísticas, en ámbar. Estaba dentro de `VistaEstadisticas.tsx`; salió el
// 28/12/2026 para que la tabla, «Imprimir lo que se ve» y las tarjetas del teléfono digan exactamente lo mismo, y
// para poder probarlo sin React.

import type { PickerStatRow } from '../picking-types';
import { miles, textoHoras } from './estadisticas';
import { desacuerdoConLaPlanilla, explicacionDesacuerdo } from './desacuerdoPlanilla';
import type { Orden } from './puestosTabla';

export interface NotaDeCelda {
  texto: string;
  /** Lo que dice al dejar el puntero encima. */
  titulo: string;
}

/**
 * Las notas de una celda.
 *
 * Las horas de la hoja del bono van DEBAJO de las de reloj, y solo en las filas donde se separan: repetirlo en las
 * que coinciden es ruido que esconde las que importan. Ver `desacuerdoPlanilla.ts`. Solo bajo las horas desde el
 * 27/12/2026: bajo U/h daba unidades de Odoo sobre las horas de la hoja, un número que no era ni el de la pantalla
 * ni el del bono.
 *
 * Las unidades como la hoja van al lado de las de Odoo, siempre que vengan: no son un desacuerdo, son otra forma de
 * contar (cada pack cerrado vale 1). Ver `unidadesComoLaHoja.ts`. Y bajo U/h, las mismas horas con esas unidades.
 *
 * Bajo las horas decía «planilla» (hasta el 31/12/2026), y en Picking la Planilla es otra cosa: la pestaña donde se anota
 * quién hizo cada tienda. Es la hoja «Tiempo Picking» de la jefatura y se llama así.
 */
export function notasDeCelda(key: Exclude<Orden, 'name'>, r: PickerStatRow): NotaDeCelda[] {
  const notas: NotaDeCelda[] = [];
  if (key === 'totalMinutes') {
    const d = desacuerdoConLaPlanilla(r);
    if (d) notas.push({ texto: `Tiempo Picking ${textoHoras(d.minutos)}`, titulo: explicacionDesacuerdo(d) });
  }
  if (key === 'units' && typeof r.unidadesHoja === 'number') {
    notas.push({ texto: `como la hoja ${miles(r.unidadesHoja)}`, titulo: 'Contadas como la hoja del bono: cada pack cerrado vale 1' });
  }
  if (key === 'cph' && typeof r.cphHoja === 'number' && r.cphHoja > 0) {
    notas.push({ texto: `como la hoja ${miles(r.cphHoja)}`,
      titulo: 'Unidades contadas como la hoja del bono (cada pack cerrado vale 1) por las mismas horas de reloj' });
  }
  return notas;
}
