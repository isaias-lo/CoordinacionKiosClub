// Las tiendas que el calendario semanal trae para UN día, en el orden de Picking: fal → costa → rm.
//
// El día de la semana sale de la FECHA y no de `new Date().getDay()` (31/12/2026): Picking toma su «hoy» de la hora
// de Chile, y un equipo con otra zona horaria o con la hora corrida mostraba la fecha de un día con las tiendas del
// día siguiente. Puro y testeable.

import { claveDelDia } from '@/features/despacho/shared/calendarioDelDia';

type Semana = Record<string, { rm?: string[]; costa?: string[]; fal?: string[] } | undefined>;

export interface TiendaDelCalendario { cod: string; sources: ('rm' | 'regiones')[] }

/** `null` = el calendario no tiene ese día. El domingo no se pliega al lunes: el de Congelados lo tiene. */
export function tiendasDelCalendario(cal: Semana, dia: string): TiendaDelCalendario[] | null {
  const clave = claveDelDia(dia);
  const d = clave ? cal[clave] : undefined;
  if (!d) return null;
  return [
    ...(d.fal   ?? []).map((cod): TiendaDelCalendario => ({ cod, sources: ['regiones'] })),
    ...(d.costa ?? []).map((cod): TiendaDelCalendario => ({ cod, sources: ['rm'] })),
    ...(d.rm    ?? []).map((cod): TiendaDelCalendario => ({ cod, sources: ['rm'] })),
  ];
}
