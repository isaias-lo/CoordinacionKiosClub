import { NextRequest, NextResponse } from 'next/server';
import { verifyPersona } from '@/lib/apiAuth';
import { copiarAHojaDespues } from '@/lib/mantencionHoja';
import { supabaseServer } from '@/lib/supabaseServer';
import { anotarEventos } from '@/lib/mantencionServer';
import { veTodo } from '@/features/mantencion/utils/permisoMantencion';
import {
  COLUMNAS_PIEZA, COLUMNAS_SOLICITUD, piezaDeFila, solicitudDeFila,
  type FilaPieza, type FilaSolicitud,
} from '@/features/mantencion/utils/filas';
import { CambioPiezaSchema, efectoCambioPieza, motivoParaNoPieza } from '@/features/mantencion/utils/piezas';

/**
 * PATCH /api/mantencion/piezas — lo que Mantención anota sobre una pieza del taller:
 *
 *   { accion: 'fabricada', id, fabricada }               el taller la terminó (o se desmarca).
 *   { accion: 'medir', id, altoCm, anchoCm, cantidad }   la medida que faltaba.
 *
 * Solo quien `veTodo`. Cada cambio queda en la bitácora de la solicitud (`mant_eventos`).
 */
export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'Solo Mantención anota las piezas' }, { status: 403 });

  const r = CambioPiezaSchema.safeParse(await request.json().catch(() => null));
  if (!r.success) return NextResponse.json({ error: 'Cambio inválido' }, { status: 400 });
  const cambio = r.data;

  try {
    const sb = supabaseServer();
    const { data: filaPieza, error: pErr } = await sb.from('mant_piezas').select(COLUMNAS_PIEZA)
      .eq('id', cambio.id).maybeSingle();
    if (pErr) throw new Error(`mant_piezas: ${pErr.message}`);
    if (!filaPieza) return NextResponse.json({ error: 'La pieza no existe' }, { status: 404 });
    const fp = filaPieza as unknown as FilaPieza;

    const { data: filaSol, error: sErr } = await sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD)
      .eq('id', fp.solicitud_id).maybeSingle();
    if (sErr) throw new Error(`mant_solicitudes: ${sErr.message}`);
    if (!filaSol) return NextResponse.json({ error: 'La solicitud no existe' }, { status: 404 });

    const pieza = piezaDeFila(fp);
    const solicitud = solicitudDeFila(filaSol as unknown as FilaSolicitud);
    const motivo = motivoParaNoPieza(cambio, pieza, solicitud);
    if (motivo) return NextResponse.json({ error: motivo }, { status: 409 });

    const { cambios, evento } = efectoCambioPieza(cambio, pieza, persona.id);
    const { error: updErr } = await sb.from('mant_piezas').update(cambios).eq('id', cambio.id);
    if (updErr) throw new Error(`update mant_piezas: ${updErr.message}`);
    await anotarEventos(sb, persona, solicitud.id, [evento]);
    copiarAHojaDespues(`pieza ${cambio.accion}`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[mantencion/piezas PATCH]', err);
    return NextResponse.json({ error: 'No se pudo guardar el cambio' }, { status: 500 });
  }
}
