import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/apiAuth';
import { supabaseServer } from '@/lib/supabaseServer';

// GET /api/detalle-carga?fecha=YYYY-MM-DD
//
// Lo que quedó en el REGISTRO de despacho de seco para un día de armado: una fila por unidad, con
// su peso. La lupa del Enrutador lo usa para las tiendas que el estado de Bodega ya no tiene (un día
// pasado, como el de origen de la 2ª vuelta). Ver `rutas/utils/detalleCarga.ts`.
//
// En el servidor y con service role, como el resto de lecturas del registro. Paginado porque
// PostgREST corta en ~1000 filas (CLAUDE.md).

const COLS = 'cod, tipo, carga, peso_kg, n_pallet_bulto, picking_slot_id, created_at';
const PAGINA = 1000;
const MAX_PAGINAS = 5;

export async function GET(request: NextRequest) {
  if (!await verifyAuth(request))
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const fecha = request.nextUrl.searchParams.get('fecha') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha))
    return NextResponse.json({ error: 'fecha inválida' }, { status: 400 });

  const sb = supabaseServer();
  const data: Record<string, unknown>[] = [];
  for (const tabla of ['despacho_rm', 'despacho_regiones']) {
    for (let p = 0; p < MAX_PAGINAS; p++) {
      const { data: filas, error } = await sb
        .from(tabla)
        .select(COLS)
        .eq('fecha_armado', fecha)
        .eq('regimen', 'Seco')
        .order('id', { ascending: true })
        .range(p * PAGINA, (p + 1) * PAGINA - 1);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      data.push(...(filas ?? []));
      if (!filas || filas.length < PAGINA) break;
    }
  }
  return NextResponse.json({ data });
}
