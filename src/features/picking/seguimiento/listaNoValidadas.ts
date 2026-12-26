// Las filas de «No validadas a tiempo» en Estadísticas. Módulo puro: entra la lista que arma
// `noValidadasATiempo.ts` en el servidor, sale lo que dibuja la tabla.
//
// Mockup aprobado el 26/12/2026: una fila por tanda —persona, cuenta, área, tienda, asignada,
// validada, cuánto quedó abierta, si quedó de un día para otro y sus SKU— y un chip rojo en la fila
// de la persona. Con un área elegida arriba, la lista es la de esa área, igual que la tabla.

import { fechaChileDe } from '@/lib/fechaChile';
import { NOMBRE_ESPECIALIDAD, type Especialidad } from './especialidad';
import type { TandaNoValidada } from './noValidadasATiempo';

export interface FilaNoValidada {
  tanda: string;
  persona: string;
  cuenta: string;
  area: string;
  tienda: string;
  /** «14/12 13:42», en hora de Chile. */
  asignada: string;
  validada: string;
  /** «19,6 h». */
  abierta: string;
  /** Cuántas noches cruzó: 0 si se asignó y validó el mismo día de Chile. */
  noches: number;
  sku: number;
}

const FECHA_HORA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Santiago', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** «2026-12-14T16:42:00.000Z» → «14/12 13:42», en hora de Chile. */
export function fechaHoraCorta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = Object.fromEntries(FECHA_HORA.formatToParts(d).map(x => [x.type, x.value]));
  return `${p.day}/${p.month} ${p.hour}:${p.minute}`;
}

/** Cuántos días de Chile hay entre la asignación y la validación. */
export function nochesEntre(asignada: string, validada: string): number {
  const dia = (iso: string) => {
    const [y, m, d] = fechaChileDe(iso).split('-').map(Number);
    return Date.UTC(y, m - 1, d) / 86_400_000;
  };
  return Math.max(0, Math.round(dia(validada) - dia(asignada)));
}

/** «Sí · 1 noche», «Sí · 2 noches» o «No». */
export function textoNoches(noches: number): string {
  return noches === 0 ? 'No' : `Sí · ${noches} ${noches === 1 ? 'noche' : 'noches'}`;
}

/** Las de esa área (o todas), de la más nueva a la más vieja: lo de hoy es lo que hay que ir a ver. */
export function filasNoValidadas(lista: readonly TandaNoValidada[], esp: Especialidad | 'todas'): FilaNoValidada[] {
  return lista
    .filter(t => esp === 'todas' || t.especialidad === esp)
    .slice()
    .sort((a, b) => b.asignada.localeCompare(a.asignada))
    .map(t => ({
      tanda: t.tanda,
      persona: t.personas.join(', '),
      cuenta: t.cuentas.join(', '),
      area: t.especialidad ? NOMBRE_ESPECIALIDAD[t.especialidad] : '—',
      tienda: t.tiendas.join(', ') || '—',
      asignada: fechaHoraCorta(t.asignada),
      validada: fechaHoraCorta(t.validada),
      abierta: `${(t.minutos / 60).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} h`,
      noches: nochesEntre(t.asignada, t.validada),
      sku: t.sku,
    }));
}
