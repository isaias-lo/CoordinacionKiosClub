import { NextRequest, NextResponse } from 'next/server';
import { verifyPersona } from '@/lib/apiAuth';
import { copiarAHojaDespues } from '@/lib/mantencionHoja';
import { supabaseServer } from '@/lib/supabaseServer';
import { anotarEventos } from '@/lib/mantencionServer';
import { cargarRutas } from '@/lib/mantencionRutas';
import { veTodo } from '@/features/mantencion/utils/permisoMantencion';
import { efectoDeQuitarDeRuta, sePuedeBorrarRuta } from '@/features/mantencion/utils/rutas';
import { COLUMNAS_SOLICITUD, solicitudDeFila, type FilaSolicitud } from '@/features/mantencion/utils/filas';

/**
 * DELETE /api/mantencion/rutas/:id — Jesús borra una ruta que todavía no empezó: nadie tocó
 * «Llegué» ni marcó un trabajo. Lo programado vuelve a `pendiente` y al Tablero.
 */
export const dynamic = 'force-dynamic';

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'Solo Mantención borra rutas' }, { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: 'La ruta no existe' }, { status: 404 });
  }

  try {
    const sb = supabaseServer();
    const [ruta] = await cargarRutas(sb, { ids: [id] });
    if (!ruta) return NextResponse.json({ error: 'La ruta no existe' }, { status: 404 });
    if (!sePuedeBorrarRuta(ruta.paradas)) {
      return NextResponse.json({ error: 'El técnico ya empezó esta ruta: no se puede borrar' }, { status: 409 });
    }

    const ids = ruta.paradas.flatMap(p => p.trabajos.map(t => t.solicitudId));
    const { data, error } = ids.length
      ? await sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD).in('id', ids)
      : { data: [], error: null };
    if (error) throw new Error(`mant_solicitudes: ${error.message}`);

    const { error: delErr } = await sb.from('mant_rutas').delete().eq('id', id);
    if (delErr) throw new Error(`delete mant_rutas: ${delErr.message}`);

    for (const f of (data ?? []) as unknown as FilaSolicitud[]) {
      const e = efectoDeQuitarDeRuta(solicitudDeFila(f));
      if (!e) continue;
      const { error: uErr } = await sb.from('mant_solicitudes').update(e.cambios).eq('id', f.id).eq('estado', 'programada');
      if (uErr) console.error('[mantencion/rutas DELETE] devolver', f.id, uErr.message);
      await anotarEventos(sb, persona, f.id, [...e.eventos, { campo: 'ruta', anterior: `${ruta.fecha} · ${id}`, nuevo: null }]);
    }
    copiarAHojaDespues('borrar ruta');
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[mantencion/rutas DELETE]', err);
    return NextResponse.json({ error: 'No se pudo borrar la ruta' }, { status: 500 });
  }
}
