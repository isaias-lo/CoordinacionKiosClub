// POST /api/respaldo-productividad — copia un día a «Productividad pickers · Respaldo».
//
// Lo llama la Planilla después de registrar el día en olas (y su botón «Copiar el día al respaldo»).
// El cuerpo trae lo mismo que Estadísticas: los pedidos del día con su persona (`detalle`), las
// filas por persona de cada especialidad, las tandas no validadas a tiempo y cuántos movimientos se
// midieron, tal como los devuelve `picking_stats_range`. Así el respaldo dice exactamente lo que dice
// la pantalla. Ver `seguimiento/respaldoProductividad.ts`. El cierre nocturno de los últimos 3 días
// está en `cierre/route.ts` y arma las filas con la misma función.

import { NextRequest, NextResponse } from 'next/server';
import { verifyActor } from '@/lib/apiAuth';
import { SinPermisoEnRespaldo, URL_RESPALDO, completarPlanilla, escribirRespaldo } from '@/lib/respaldoSheet';
import type { PedidoDeEstadisticas } from '@/features/picking/picking-types';
import type { Especialidad } from '@/features/picking/seguimiento/especialidad';
import type { RendimientoPicker } from '@/features/picking/seguimiento/rendimiento';
import type { TandaNoValidada } from '@/features/picking/seguimiento/noValidadasATiempo';
import { armarRespaldo, registradoEl } from '@/features/picking/seguimiento/respaldoProductividad';
import { ultimosPorDia } from '@/features/picking/seguimiento/planillaFormulas';
import { leerDatosDeControl } from './datosDeControl';

export async function POST(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 });

  const body = await request.json().catch(() => null) as {
    fecha?: unknown; pedidos?: unknown; porEspecialidad?: unknown; noValidadasATiempo?: unknown; total?: unknown;
  } | null;
  const fecha = typeof body?.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.fecha) ? body.fecha : null;
  if (!fecha) return NextResponse.json({ ok: false, error: 'Fecha inválida' }, { status: 400 });
  if (!Array.isArray(body?.pedidos) || typeof body?.porEspecialidad !== 'object' || body.porEspecialidad === null) {
    return NextResponse.json({ ok: false, error: 'Faltan los datos de Estadísticas' }, { status: 400 });
  }

  const cuando = registradoEl(new Date());
  const control = await leerDatosDeControl();
  const pedidos = body.pedidos as PedidoDeEstadisticas[];
  const filas = armarRespaldo(fecha, {
    pedidos,
    porEspecialidad: body.porEspecialidad as Partial<Record<Especialidad, RendimientoPicker[]>>,
    noValidadasATiempo: Array.isArray(body.noValidadasATiempo) ? body.noValidadasATiempo as TandaNoValidada[] : [],
    total: typeof body.total === 'number' ? body.total : null,
  }, cuando, { ...control, cierre: false });

  try {
    const escritas = await escribirRespaldo(fecha, filas);
    // Las pestañas de fórmulas y, si el día es especial, su último validado. Va aparte: si falla, el
    // día ya quedó copiado y la respuesta lo dice.
    const planilla = await completarPlanilla(ultimosPorDia([[fecha, pedidos]])).catch((e: unknown) => {
      console.error('[respaldo-productividad] pestañas de fórmulas', e);
      return { error: e instanceof Error ? e.message : 'No se pudieron completar las pestañas de fórmulas' };
    });
    return NextResponse.json({ ok: true, fecha, escritas, url: URL_RESPALDO, planilla });
  } catch (e) {
    if (e instanceof SinPermisoEnRespaldo) {
      return NextResponse.json({ ok: false, error: e.message, motivo: 'sin-permiso' }, { status: 403 });
    }
    console.error('[respaldo-productividad]', e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : 'No se pudo escribir el respaldo' },
                             { status: 500 });
  }
}
