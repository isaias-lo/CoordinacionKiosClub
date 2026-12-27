import { NextRequest, NextResponse } from 'next/server';
import { verifyRuta } from '@/lib/apiAuth';
import { fechaChile } from '@/lib/fechaChile';
import { historialDespachos } from '@/lib/ordenSugeridoServer';
import { sugerirOrdenDelDia, ZONAS_CALENDARIO, type ZonaCalendario } from '@/features/control-interno/ordenSugerido';

// El orden sugerido de un día del Calendario de Abastecimiento (Config. tiendas).
//   POST { dia: 'LU', lista: { fal, costa, rm } } → grupos, orden sugerido y nombres de las tiendas.
//
// Solo lee: no toca el calendario. Recibe la lista que está EN PANTALLA —con lo que todavía no se
// guardó— porque la sugerencia es para esa lista. Lo puede pedir quien puede abrir Config. tiendas
// (el middleware no protege `api/`). El cálculo, en `features/control-interno/ordenSugerido.ts`.

/** La primera del día lee una hoja entera; las siguientes salen de memoria. */
export const maxDuration = 30;

const DIAS = new Set(['LU', 'MA', 'MI', 'JU', 'VI', 'SA', 'DO']);
const MAX_POR_ZONA = 200;

export async function POST(request: NextRequest) {
  if (!await verifyRuta(request, '/despacho/config-tiendas')) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  const body = await request.json().catch(() => null) as { dia?: unknown; lista?: Record<string, unknown> } | null;
  const dia = String(body?.dia ?? '');
  if (!DIAS.has(dia) || !body?.lista || typeof body.lista !== 'object') {
    return NextResponse.json({ error: 'Falta el día (LU…DO) o la lista del día' }, { status: 400 });
  }
  const lista = {} as Record<ZonaCalendario, string[]>;
  for (const z of ZONAS_CALENDARIO) {
    const v = body.lista[z] ?? [];
    if (!Array.isArray(v) || v.length > MAX_POR_ZONA || v.some(c => typeof c !== 'string')) {
      return NextResponse.json({ error: `La zona «${z}» tiene que ser una lista de códigos` }, { status: 400 });
    }
    lista[z] = (v as string[]).map(c => c.trim().toUpperCase()).filter(Boolean);
  }

  try {
    const h = await historialDespachos();
    const sugerencia = sugerirOrdenDelDia(h.salidas, dia, lista, { hasta: fechaChile() });
    const codigos = new Set(ZONAS_CALENDARIO.flatMap(z => lista[z]));
    return NextResponse.json({
      ...sugerencia,
      leidoEl: h.leidoEl,
      nombres: Object.fromEntries([...codigos].map(c => [c, h.nombres[c] ?? ''])),
    });
  } catch (e) {
    console.error('[orden-sugerido]', e);
    return NextResponse.json({ error: 'No se pudo leer el historial de despachos' }, { status: 500 });
  }
}
