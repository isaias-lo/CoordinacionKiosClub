// En qué va cada tienda de la planilla. Módulo puro: sin red ni UI.
//
// Pedido y aprobado el 02/12/2026 (fila 5 del mockup de apoyos): un símbolo por tienda —✓ lista,
// ● en curso, ○ sin empezar— y las tres cantidades arriba como filtro, para ver de un vistazo qué
// falta sin recorrer las 29 filas.
//
// Una tienda está LISTA cuando todos sus movimientos están validados; SIN EMPEZAR cuando ninguno
// se le dio a nadie; EN CURSO todo lo demás. Un resto (↳) que Odoo creó al validar cuenta como lo
// que es: trabajo que falta, así que la tienda sigue en curso, nunca «sin empezar», porque el
// movimiento del que salió ya se validó.

import { SECCIONES, type FilaPlanilla, type Planilla } from './armarPlanilla';
import type { AuditorCelda } from './auditores';

export type EstadoTienda = 'lista' | 'en-curso' | 'sin-empezar';

/** En el orden en que se muestran. */
export const ESTADOS_TIENDA: readonly EstadoTienda[] = ['lista', 'en-curso', 'sin-empezar'];

/** El símbolo de cada estado. Tres formas distintas, no solo tres colores: se leen sin color. */
export const SIMBOLO_ESTADO: Record<EstadoTienda, string> = { lista: '✓', 'en-curso': '●', 'sin-empezar': '○' };

/** En palabras, para el botón: «3 listas», «17 en curso», «9 sin empezar». */
export function textoEstado(e: EstadoTienda, n: number): string {
  if (e === 'lista') return `${n} ${n === 1 ? 'lista' : 'listas'}`;
  return `${n} ${e === 'en-curso' ? 'en curso' : 'sin empezar'}`;
}

/** Los estados elegidos en palabras, para el aviso de filtro y la cabecera del papel. */
export function describirEstados(estados: ReadonlySet<EstadoTienda>): string {
  return ESTADOS_TIENDA.filter(e => estados.has(e))
    .map(e => (e === 'lista' ? 'listas' : e === 'en-curso' ? 'en curso' : 'sin empezar'))
    .join(' + ');
}

/** El estado de una fila, o `null` si la tienda no tiene carga hoy. */
export function estadoDeTienda(fila: FilaPlanilla): EstadoTienda | null {
  let total = 0, validados = 0, empezados = 0;
  for (const s of SECCIONES) {
    for (const c of fila.celdas[s]) {
      total++;
      if (c.validadoEn) { validados++; empezados++; } else if (c.asignadoEn) empezados++;
    }
  }
  if (total === 0) return null;
  if (validados === total) return 'lista';
  return empezados === 0 ? 'sin-empezar' : 'en-curso';
}

/** Cuántas tiendas hay en cada estado. Se cuenta sobre la hoja COMPLETA, como las zonas. */
export function contarEstados(p: Planilla): Record<EstadoTienda, number> {
  const n: Record<EstadoTienda, number> = { lista: 0, 'en-curso': 0, 'sin-empezar': 0 };
  for (const f of p.filas) {
    const e = estadoDeTienda(f);
    if (e) n[e]++;
  }
  return n;
}

/** El estado de cada tienda por código, para filtrar la vista Detalle con la misma regla. */
export function estadoPorCod(p: Planilla): Map<string, EstadoTienda> {
  const m = new Map<string, EstadoTienda>();
  for (const f of p.filas) {
    const e = estadoDeTienda(f);
    if (e) m.set(f.cod, e);
  }
  return m;
}

/** Cuántas auditorías del día están validadas y cuántas siguen en curso. */
export function contarAuditorias(auditores: ReadonlyMap<string, readonly AuditorCelda[]>): { validadas: number; enCurso: number } {
  let validadas = 0, enCurso = 0;
  for (const lista of auditores.values()) {
    for (const a of lista) {
      if (a.validadoEn || a.hora) validadas++; else enCurso++;
    }
  }
  return { validadas, enCurso };
}
