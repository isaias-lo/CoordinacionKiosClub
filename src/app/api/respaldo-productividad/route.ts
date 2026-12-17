// POST /api/respaldo-productividad — copia un día a «Productividad pickers · Respaldo».
//
// Lo llama la Planilla después de registrar el día en olas (y su botón «Copiar el día al respaldo»).
// El cuerpo trae lo mismo que Estadísticas: los pedidos del día con su persona (`detalle`) y las
// filas por persona de cada especialidad, tal como los devuelve `picking_stats_range`. Así el
// respaldo dice exactamente lo que dice la pantalla. Ver `seguimiento/respaldoProductividad.ts`.

import { NextRequest, NextResponse } from 'next/server';
import { verifyActor } from '@/lib/apiAuth';
import { SinPermisoEnRespaldo, URL_RESPALDO, escribirRespaldo } from '@/lib/respaldoSheet';
import type { PedidoDeEstadisticas } from '@/features/picking/picking-types';
import type { Especialidad } from '@/features/picking/seguimiento/especialidad';
import type { RendimientoPicker } from '@/features/picking/seguimiento/rendimiento';
import { filasDeMovimientos, filasDeResumen, registradoEl } from '@/features/picking/seguimiento/respaldoProductividad';

export async function POST(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 });

  const body = await request.json().catch(() => null) as {
    fecha?: unknown; pedidos?: unknown; porEspecialidad?: unknown;
  } | null;
  const fecha = typeof body?.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.fecha) ? body.fecha : null;
  if (!fecha) return NextResponse.json({ ok: false, error: 'Fecha inválida' }, { status: 400 });
  if (!Array.isArray(body?.pedidos) || typeof body?.porEspecialidad !== 'object' || body.porEspecialidad === null) {
    return NextResponse.json({ ok: false, error: 'Faltan los datos de Estadísticas' }, { status: 400 });
  }

  const pedidos = body.pedidos as PedidoDeEstadisticas[];
  const porEspecialidad = body.porEspecialidad as Partial<Record<Especialidad, RendimientoPicker[]>>;
  const cuando = registradoEl(new Date());
  const mov = filasDeMovimientos(pedidos, fecha, cuando);

  try {
    const escritas = await escribirRespaldo(fecha, {
      'Seco': mov.Seco, 'Chocolates': mov.Chocolates, 'Congelados': mov.Congelados,
      'Resumen diario': filasDeResumen(porEspecialidad, fecha, cuando),
    });
    return NextResponse.json({ ok: true, fecha, escritas, url: URL_RESPALDO });
  } catch (e) {
    if (e instanceof SinPermisoEnRespaldo) {
      return NextResponse.json({ ok: false, error: e.message, motivo: 'sin-permiso' }, { status: 403 });
    }
    console.error('[respaldo-productividad]', e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : 'No se pudo escribir el respaldo' },
                             { status: 500 });
  }
}
