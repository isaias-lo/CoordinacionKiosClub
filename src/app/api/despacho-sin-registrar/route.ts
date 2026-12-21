// Lo pesado en Bodega que no llegó al registro, y las filas para registrarlo.
//
//   GET ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD[&bodega=rm|nacional]   → lo que falta, por día
//   GET ?dia=AAAA-MM-DD&bodega=rm|nacional&filas=1                → además, las filas de ese día
//
// Solo LEE. Las filas se escriben desde la pantalla por el mismo camino que «Registrar»
// (`/api/sheets-write`, con la hoja y la `fuente` de Bodega), así heredan todo lo que ese camino
// resuelve: no duplicar, no pisar la fila de otro pallet (#862) y reconciliar el respaldo del
// Enrutador. Ver `pesadoSinRegistrar.ts`.
//
// En el servidor y con service role a propósito: el cálculo cruza `picking_pallets` con las dos
// tablas de despacho por lotes, y hacerlo desde el navegador serían decenas de consultas.

import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/apiAuth';
import { supabaseServer } from '@/lib/supabaseServer';
import { destinoDeLaFila, type DestinoDeLaFila } from '../despacho-picking/destinoDeLaFila';
import { getTiendaSantiagoByCod } from '@/features/despacho/santiago/data/tiendasSantiago';
import { fechasDelRegistro } from '@/features/despacho/shared/fechaLocal';
import {
  faltantes, filaDesdeSlot, porDia, TIPOS_QUE_SE_REGISTRAN,
  type FilaRegistrada, type Ruteo, type SlotPesado,
} from '@/features/despacho/shared/pesadoSinRegistrar';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** PostgREST corta en ~1000 filas: todo se pide en páginas. */
const PAGINA = 1000;
/** Ids por consulta: más largo, la URL del `in` deja de entrar. */
const LOTE = 200;
/** Dos meses: alcanza para reponer con `?reponerDesde=` (ver `desdeParaReponer`); más es un error de tipeo. */
const MAX_DIAS = 62;

type Bodega = 'rm' | 'nacional';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Consulta = (a: number, b: number) => PromiseLike<{ data: any[] | null; error: { message: string } | null }>;

/** Todas las páginas de una consulta. */
async function todas<T>(consulta: Consulta): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += PAGINA) {
    const { data, error } = await consulta(i, i + PAGINA - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGINA) return out;
  }
}

function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export async function GET(request: NextRequest) {
  if (!await verifyAuth(request)) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const p = request.nextUrl.searchParams;
  const dia = p.get('dia');
  const desde = dia ?? p.get('desde') ?? '';
  const hasta = dia ?? p.get('hasta') ?? '';
  const bodega = p.get('bodega') as Bodega | null;
  if (!ISO.test(desde) || !ISO.test(hasta) || desde > hasta || diasEntre(desde, hasta) > MAX_DIAS) {
    return NextResponse.json({ error: `fechas inválidas: desde y hasta AAAA-MM-DD, hasta ${MAX_DIAS} días` }, { status: 400 });
  }
  if (bodega && bodega !== 'rm' && bodega !== 'nacional') {
    return NextResponse.json({ error: 'bodega: rm o nacional' }, { status: 400 });
  }
  const conFilas = p.get('filas') === '1';
  if (conFilas && (!dia || !bodega)) {
    return NextResponse.json({ error: 'las filas se piden de UN día y UNA bodega' }, { status: 400 });
  }

  try {
    const sb = supabaseServer();

    // 1. Lo pesado del período.
    const slots = await todas<SlotPesado>((a, b) => sb.from('picking_pallets')
      // Lo demás (medidas, referencias, batch) solo hace falta para armar las filas a escribir. El
      // aviso se pide cada 5 minutos desde cada Bodega y mira varios días de pallets.
      .select(conFilas
        ? 'id, date, store_cod, tipo, seq, contenido, peso_kg, alto, largo, ancho, peso_v, estado, refs, batch, created_at'
        : 'id, date, store_cod, tipo, seq, peso_kg, created_at')
      .gte('date', desde).lte('date', hasta)
      .eq('is_active', true).is('combined_into', null).gt('peso_kg', 0)
      .in('tipo', [...TIPOS_QUE_SE_REGISTRAN])
      .order('id').range(a, b));

    // 2. Lo registrado de esos pallets, en las dos tablas.
    const ids = slots.map(s => s.id);
    const registradas: FilaRegistrada[] = [];
    for (let i = 0; i < ids.length; i += LOTE) {
      const lote = ids.slice(i, i + LOTE);
      for (const tabla of ['despacho_rm', 'despacho_regiones'] as const) {
        registradas.push(...await todas<FilaRegistrada>((a, b) => sb.from(tabla)
          .select('picking_slot_id, peso_kg, created_at')
          .in('picking_slot_id', lote).gt('peso_kg', 0)
          .order('id').range(a, b)));
      }
    }
    const faltan = faltantes(slots, registradas);

    // 3. A qué bodega va cada tienda: el mismo criterio que la fila que escribe Picking.
    const cods = [...new Set(faltan.map(s => s.store_cod))];
    const { data: tiendasBD, error: eTiendas } = cods.length
      ? await sb.from('tiendas').select('codigo, nombre, region, sector_comuna').in('codigo', cods)
      : { data: [], error: null };
    if (eTiendas) throw new Error(eTiendas.message);
    const filaTienda = new Map((tiendasBD ?? []).map(t => [String(t.codigo), t]));
    const destino = new Map<string, DestinoDeLaFila>(
      cods.map(c => [c, destinoDeLaFila(c, filaTienda.get(c), getTiendaSantiagoByCod(c))]));
    const bodegaDe = (cod: string): Bodega => (destino.get(cod)?.tabla === 'despacho_regiones' ? 'nacional' : 'rm');

    const bodegas: Bodega[] = bodega ? [bodega] : ['rm', 'nacional'];
    const dias = bodegas.flatMap(b =>
      porDia(faltan.filter(s => bodegaDe(s.store_cod) === b)).map(d => ({ ...d, bodega: b })));
    if (!conFilas || !dia || !bodega) return NextResponse.json({ dias });

    // 4. Las filas de ese día, con el ruteo que ya tenga cada tienda: si el Enrutador pasó, el
    //    pallet que falta salió en el mismo camión que el resto de su tienda.
    const delDia = faltan.filter(s => s.date === dia && bodegaDe(s.store_cod) === bodega);
    const tabla = bodega === 'nacional' ? 'despacho_regiones' : 'despacho_rm';
    const codsDia = [...new Set(delDia.map(s => s.store_cod))];
    const { data: hermanas, error: eHermanas } = codsDia.length
      ? await sb.from(tabla).select('cod, transporte, patente, conductor, ruta, supervisor')
          .eq('fecha', dia.split('-').reverse().join('/')).in('cod', codsDia).neq('patente', '')
      : { data: [], error: null };
    if (eHermanas) throw new Error(eHermanas.message);
    const ruteo = new Map<string, Ruteo>();
    for (const h of hermanas ?? []) {
      const cod = String(h.cod);
      if (!h.patente || ruteo.has(cod)) continue;
      ruteo.set(cod, {
        transporte: String(h.transporte ?? ''), patente: String(h.patente ?? ''),
        conductor: String(h.conductor ?? ''), ruta: String(h.ruta ?? ''), supervisor: String(h.supervisor ?? ''),
      });
    }
    // El mismo sello que usaría «Registrar» ese día. Ver `fechasDelRegistro`.
    const { despacho } = fechasDelRegistro(dia, null);
    const filas = delDia.map(s => filaDesdeSlot(s, destino.get(s.store_cod)!, ruteo.get(s.store_cod) ?? null, despacho));

    return NextResponse.json({
      dias, filas, despacho,
      hoja: bodega === 'nacional' ? 'DESPACHO REGIONES' : 'DESPACHO RM',
      fuente: bodega === 'nacional' ? 'bodega_regiones' : 'bodega_rm',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[despacho-sin-registrar]', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
