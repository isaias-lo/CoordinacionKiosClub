// El desglose por persona de Estadísticas: qué pedidos se le contaron y cómo se supo. Módulo puro.
//
// Existe para poder REVISAR que lo contado sea justo —el pedido del coordinador del 04/12/2026—:
// ver, pedido por pedido, la tienda, la cuenta y de dónde salió el nombre. Un número total sin esto
// no se puede discutir: no hay cómo saber si incluye lo de otra persona.

import { fechaChileDe, fmtHoraChile, odooDateToISO } from '@/lib/fechaChile';
import { normalizar } from '../planilla/parejasCelda';
import type { PedidoDeEstadisticas } from '../picking-types';

/** Los pedidos que se le contaron a una persona, del más reciente al más antiguo. */
export function pedidosDe(persona: string, pedidos: readonly PedidoDeEstadisticas[]): PedidoDeEstadisticas[] {
  const k = normalizar(persona);
  const momento = (p: PedidoDeEstadisticas) => p.validadoEn ?? p.asignadoEn ?? '';
  return pedidos
    .filter(p => normalizar(p.persona) === k)
    .sort((a, b) => momento(b).localeCompare(momento(a)) || a.pedido.localeCompare(b.pedido));
}

/** La sección para mostrar: la del pedido, «Agregado» si el origen lo dice, o un guion. */
export function seccionDelPedido(p: Pick<PedidoDeEstadisticas, 'seccion' | 'origen'>): string {
  if (p.seccion) return p.seccion;
  return /^\s*agregado/i.test(p.origen) ? 'Agregado' : '—';
}

/** «½», «⅓», «¼»; otro peso, en por ciento. */
function fraccion(peso: number): string {
  const conocidas: Array<[number, string]> = [[1 / 2, '½'], [1 / 3, '⅓'], [1 / 4, '¼']];
  const f = conocidas.find(([v]) => Math.abs(v - peso) < 0.001);
  return f ? f[1] : `${Math.round(peso * 100)}%`;
}

/** Cómo se supo quién lo hizo, dicho para quien revisa. */
export function textoComoSeSupo(p: Pick<PedidoDeEstadisticas, 'via' | 'peso' | 'anotado'>): string {
  switch (p.via) {
    case 'anotado': {
      const a = p.anotado;
      const donde = a?.en === 'planilla' ? 'la Planilla' : 'Picking';
      return `anotado en ${donde}${a?.hora ? ` · ${a.hora}` : ''}${a?.por ? ` · ${a.por}` : ''}`;
    }
    case 'registro': return 'registro de olas';
    case 'misma-cuenta': return 'la única persona en la cuenta ese día';
    case 'repartido': return `repartido ${fraccion(p.peso)}`;
    case 'dia-vecino': return 'día vecino';
    case 'cuenta': return 'dueño de la cuenta';
  }
}

/** «04/12 · 11:35–13:48»; sin validar, «04/12 · desde 11:35»; sin horas, un guion. */
export function tandaDelPedido(p: Pick<PedidoDeEstadisticas, 'asignadoEn' | 'validadoEn'>): string {
  const desde = odooDateToISO(p.asignadoEn), hasta = odooDateToISO(p.validadoEn);
  const ref = desde ?? hasta;
  if (!ref) return '—';
  const [, m, d] = fechaChileDe(ref).split('-');
  const dia = d && m ? `${d}/${m}` : '';
  if (desde && hasta) return `${dia} · ${fmtHoraChile(desde)}–${fmtHoraChile(hasta)}`;
  return desde ? `${dia} · desde ${fmtHoraChile(desde)}` : `${dia} · validado ${fmtHoraChile(hasta)}`;
}

/** Los totales del desglose, con el peso de los repartidos. */
export function resumenPedidos(xs: readonly PedidoDeEstadisticas[]): { pedidos: number; sku: number; revisar: number } {
  const unDecimal = (n: number) => Math.round(n * 10) / 10;
  return {
    pedidos: unDecimal(xs.reduce((a, p) => a + p.peso, 0)),
    sku: Math.round(xs.reduce((a, p) => a + p.lineas * p.peso, 0)),
    revisar: xs.filter(p => p.olasDice).length,
  };
}

/** «01/12 → 04/12», o un solo día: el título del desglose. Fechas `YYYY-MM-DD`. */
export function textoDelPeriodo(desde: string, hasta: string): string {
  const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return desde === hasta ? ddmm(desde) : `${ddmm(desde)} → ${ddmm(hasta)}`;
}
