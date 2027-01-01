// La flecha «contra el período anterior» de la pestaña del bono. Módulo puro.
//
// ── POR QUÉ SALIÓ DE LA VISTA (31/12/2026) ────────────────────────────────────────────────────
//
// La flecha se dibujaba con cualquier diferencia de 0,5 % y sin mirar cuántas horas había detrás: alguien con 0,1 h en
// el período salía «▲ 344 %». En Rendimiento la misma columna llama «igual» a menos de 5 % y no compara muestras chicas
// (`tendencia.ts`), así que las dos pestañas decían cosas distintas de la misma persona. Ahora van con la misma regla:
//
//   · Menos de 5 % de diferencia es «igual» (`UMBRAL_TENDENCIA`).
//   · Hacen falta 5 h o más en LOS DOS períodos: es el límite con el que esta pestaña ya dice «pocas horas».
//   · Si no se puede comparar va «—» con el motivo a la vista: un guion solo parece un error.
//
// No cambia ninguna cuenta del bono: `tablaBono` sigue igual y esto solo decide qué se dibuja.

import type { PickerStatRow } from '../picking-types';
import { claveDePersona } from './respaldoProductividad';
import { UMBRAL_TENDENCIA } from './tendencia';

/** Las horas que hacen falta en cada período para comparar. Las mismas de «pocas horas» en `tablaBono`. */
export const HORAS_MINIMAS = 5;

export interface FlechaBono {
  direccion: 'sube' | 'baja' | 'igual' | 'sin-datos';
  /** «▲ 12 %», «= igual» o «—». */
  texto: string;
  /** Por qué no hay flecha, corto. Solo con `sin-datos`. */
  motivo?: string;
}

/** Las horas de cada persona sumando sus áreas, por clave: las mismas que usa `tablaBono`. */
export function horasPorPersona(
  porEspecialidad: Partial<Record<string, readonly PickerStatRow[]>> | null | undefined,
): Map<string, number> {
  const m = new Map<string, number>();
  for (const filas of Object.values(porEspecialidad ?? {})) {
    for (const r of filas ?? []) {
      const clave = claveDePersona(r.name);
      if (clave) m.set(clave, (m.get(clave) ?? 0) + (r.totalMinutes ?? 0) / 60);
    }
  }
  return m;
}

export function flechaDelBono(e: {
  cph: number;
  horas: number;
  /** `null` o sin horas: no trabajó en el período anterior. */
  cphAnterior: number | null;
  horasAnterior: number | undefined;
  /** Por qué no se puede comparar con el período anterior entero: no llegó, o se contó distinto (`comparables`). */
  impedimento: string | null;
}): FlechaBono {
  const sin = (motivo: string): FlechaBono => ({ direccion: 'sin-datos', texto: '—', motivo });
  if (e.impedimento) return sin(e.impedimento);
  if (!(Number(e.horasAnterior) > 0)) return sin('sin horas antes');
  if (Number(e.horasAnterior) < HORAS_MINIMAS) return sin('menos de 5 h antes');
  if (e.horas < HORAS_MINIMAS) return sin('menos de 5 h ahora');
  if (e.cphAnterior === null || e.cphAnterior <= 0 || e.cph <= 0) return sin('sin CPH para comparar');
  const delta = ((e.cph - e.cphAnterior) / e.cphAnterior) * 100;
  if (Math.abs(Math.round(delta * 10) / 10) < UMBRAL_TENDENCIA) return { direccion: 'igual', texto: '= igual' };
  return { direccion: delta > 0 ? 'sube' : 'baja', texto: `${delta > 0 ? '▲' : '▼'} ${Math.round(Math.abs(delta))} %` };
}
