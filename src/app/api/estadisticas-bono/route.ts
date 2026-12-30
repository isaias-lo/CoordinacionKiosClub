// GET /api/estadisticas-bono?desde=&hasta= — lo que las pestañas «Como la hoja del bono» y «Revisión» de Estadísticas
// leen del respaldo (30/12/2026): las marcas de la jefatura, los días hábiles con sus días especiales, y lo que la app
// dejó escrito al copiar cada día del período («Control», «Resumen diario»). Solo lee; con la cuenta de servicio.
// Lo demás —unidades, horas, factores— lo calcula la pantalla con lo que ya trajo de Odoo (`bonoComoLaHoja.ts`).
import { NextRequest, NextResponse } from 'next/server';
import { verifyRuta } from '@/lib/apiAuth';
import { leerHojaDelBono, URL_RESPALDO } from '@/lib/respaldoSheet';
import {
  controlDelPeriodo, diasDeLaHoja, diasSinUnidadesHoja, marcasDeLaHoja, periodoDeLaHoja,
} from '@/features/picking/seguimiento/hojaDelBono';

export const dynamic = 'force-dynamic';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  if (!await verifyRuta(request, '/picking')) {
    return NextResponse.json({ ok: false, error: 'Sin permiso' }, { status: 403 });
  }
  const desde = request.nextUrl.searchParams.get('desde') ?? '';
  const hasta = request.nextUrl.searchParams.get('hasta') ?? '';
  if (!FECHA.test(desde) || !FECHA.test(hasta) || hasta < desde) {
    return NextResponse.json({ ok: false, error: 'Período inválido' }, { status: 400 });
  }
  try {
    const h = await leerHojaDelBono();
    return NextResponse.json({
      ok: true,
      url: URL_RESPALDO,
      periodoHoja: periodoDeLaHoja(h.periodo),
      marcas: marcasDeLaHoja(h.marcas),
      dias: diasDeLaHoja(h.dias),
      control: controlDelPeriodo(h.control, desde, hasta),
      diasSinUnidadesHoja: diasSinUnidadesHoja(h.resumen, desde, hasta),
    });
  } catch (e) {
    console.error('[estadisticas-bono]', e);
    return NextResponse.json({ ok: false, error: 'No se pudo leer el respaldo' }, { status: 502 });
  }
}
