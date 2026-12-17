import { NextRequest, NextResponse } from 'next/server';
import { verifyRuta } from '@/lib/apiAuth';
import { supabaseServer } from '@/lib/supabaseServer';
import type { UnidadBodega } from '@/features/despacho/registros/utils/prediccionPallets';

// Predicción de pallets (prueba en /despacho/informes): lo que Bodega GUARDÓ un día, para comparar
// con el volumen de Odoo. El volumen lo trae `/api/odoo` (acción `volumen_dia`); el cruce es de
// `registros/utils/prediccionPallets.ts`.
//
// Solo filas `fuente = bodega_*`: son las que Bodega pesó y guardó. Las de `picking` son el mismo
// pallet visto desde Picking, y contarlas duplicaría todo (14/12/2026: 62 pallets bodega_rm y 63
// picking en despacho_rm). Los conteos salen de Bodega, no de Picking: regla del repositorio.

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const PAGINA = 1000; // PostgREST corta en ~1000 filas sin avisar.

export async function GET(request: NextRequest) {
  if (!await verifyRuta(request, '/despacho/informes')) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  const fecha = request.nextUrl.searchParams.get('fecha') ?? '';
  if (!ISO.test(fecha)) return NextResponse.json({ error: 'Fecha inválida: YYYY-MM-DD' }, { status: 400 });
  // despacho_rm y despacho_regiones guardan `fecha` como texto DD/MM/YYYY.
  const fechaTexto = fecha.split('-').reverse().join('/');
  const sb = supabaseServer();
  try {
    const unidades: UnidadBodega[] = [];
    for (const tabla of ['despacho_rm', 'despacho_regiones'] as const) {
      for (let desde = 0; ; desde += PAGINA) {
        const { data, error } = await sb.from(tabla).select('cod, tipo, carga')
          .eq('fecha', fechaTexto).like('fuente', 'bodega%')
          .order('id').range(desde, desde + PAGINA - 1);
        if (error) throw new Error(`${tabla}: ${error.message}`);
        for (const r of data ?? []) {
          unidades.push({ cod: String(r.cod ?? ''), tipo: String(r.tipo ?? ''), carga: String(r.carga ?? '') });
        }
        if (!data || data.length < PAGINA) break;
      }
    }
    const { data: tiendas, error } = await sb.from('tiendas').select('codigo');
    if (error) throw new Error(`tiendas: ${error.message}`);
    const codigos = (tiendas ?? []).map(t => String(t.codigo ?? '').trim().toUpperCase()).filter(Boolean);
    return NextResponse.json({ fecha, unidades, codigos });
  } catch (err) {
    console.error('[prediccion-pallets]', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Error leyendo Bodega' }, { status: 500 });
  }
}
