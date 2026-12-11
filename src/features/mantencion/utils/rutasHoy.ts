// «Rutas de hoy» (Fase 2, tablero 10): cómo se lee cada parada mientras el técnico avanza. Puro.

import type { ParadaMant } from '../tipos';
import { ETIQUETA_NO_SE_PUDO, estadoParada, type EstadoParada } from './rutas';

/** «09:40», en hora de Chile. Vacío si la fecha no se lee. */
export function horaChile(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false });
}

const ultima = (fechas: Array<string | null>) => fechas.filter((f): f is string => !!f).sort().at(-1) ?? null;

/**
 * Lo que dice cada parada debajo del nombre:
 *   «Por visitar» · «En la tienda desde las 11:05» · «Listo a las 09:40» ·
 *   «No se pudo a las 10:20 · Falta material»
 * La hora de «listo» o «no se pudo» es la del ÚLTIMO trabajo marcado: ahí terminó la parada.
 */
export function detalleDeParada(p: ParadaMant): { estado: EstadoParada; texto: string } {
  const estado = estadoParada(p);
  const fin = horaChile(ultima(p.trabajos.map(t => t.resultadoEn)));
  switch (estado) {
    case 'pendiente': return { estado, texto: 'Por visitar' };
    case 'en_tienda': return { estado, texto: `En la tienda desde las ${horaChile(p.llegadaEn)}` };
    case 'lista': return { estado, texto: `Listo a las ${fin}` };
    case 'no_se_pudo': {
      const motivos = [...new Set(p.trabajos.filter(t => t.resultado === 'no_se_pudo' && t.motivo).map(t => ETIQUETA_NO_SE_PUDO[t.motivo!]))];
      return { estado, texto: `No se pudo a las ${fin}${motivos.length ? ` · ${motivos.join(', ')}` : ''}` };
    }
  }
}

/** Cómo se nombra a los técnicos de una ruta: «Pedro», «Pedro y Juan», «Pedro, Juan y Ana». */
export function nombresTecnicos(nombres: readonly string[]): string {
  if (nombres.length <= 1) return nombres[0] ?? 'Sin técnico';
  return `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;
}
