import { NextRequest, NextResponse } from 'next/server';
import { verifyPersona } from '@/lib/apiAuth';
import { copiarAHojaDespues } from '@/lib/mantencionHoja';
import { supabaseServer } from '@/lib/supabaseServer';
import { BUCKET_MANT, anotarEventos, type Persona } from '@/lib/mantencionServer';
import { subirFotos } from '@/lib/mantencionCarga';
import { paradaConRuta, trabajoConRuta } from '@/lib/mantencionRutas';
import { esTecnico, veTodo } from '@/features/mantencion/utils/permisoMantencion';
import { leerFotos } from '@/features/mantencion/utils/fotos';
import { AccionTecnicoSchema, efectoDeLlegada, efectoDeResultado } from '@/features/mantencion/utils/rutas';
import { COLUMNAS_SOLICITUD, solicitudDeFila, type FilaSolicitud } from '@/features/mantencion/utils/filas';
import type { FilaRuta } from '@/features/mantencion/utils/filasRuta';

/**
 * POST /api/mantencion/rutas/accion — lo que marca el técnico en su ruta (tablero 11):
 *
 *   { accion: 'llegue', paradaId }                         «Llegué» a la tienda
 *   { accion: 'listo', trabajoId, texto, fotos, usados }    con la foto del después (obligatoria)
 *   { accion: 'no_se_pudo', trabajoId, motivo, texto, faltan }
 *
 * Lo puede marcar un técnico de esa ruta, o Mantención (si el técnico le avisó por teléfono).
 *
 * «Listo» y «No se pudo» llevan `clientOpId`: el celular sin señal reintenta, y un reintento de algo
 * que ya llegó responde «ok» sin anotarlo dos veces (`mant_trabajos.client_op_id` es único).
 */
export const dynamic = 'force-dynamic';

const puede = (persona: Persona, ruta: FilaRuta) => veTodo(persona.role) || ruta.tecnico_ids.includes(persona.id);

export async function POST(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role) && !esTecnico(persona.role)) {
    return NextResponse.json({ error: 'Esto lo marca el técnico' }, { status: 403 });
  }
  const r = AccionTecnicoSchema.safeParse(await request.json().catch(() => null));
  if (!r.success) return NextResponse.json({ error: r.error.issues[0]?.message ?? 'Datos inválidos' }, { status: 400 });
  const a = r.data;

  try {
    const sb = supabaseServer();

    // ── «Llegué» ──
    if (a.accion === 'llegue') {
      const pr = await paradaConRuta(sb, a.paradaId);
      if (!pr) return NextResponse.json({ error: 'La parada no existe' }, { status: 404 });
      if (!puede(persona, pr.ruta)) return NextResponse.json({ error: 'Esa ruta no es tuya' }, { status: 403 });
      if (pr.parada.llegada_en) return NextResponse.json({ ok: true, yaEstaba: true });

      const { error } = await sb.from('mant_paradas')
        .update({ llegada_en: new Date().toISOString(), llegada_por_nombre: persona.name })
        .eq('id', a.paradaId).is('llegada_en', null);
      if (error) throw new Error(`update mant_paradas: ${error.message}`);

      const { data: trabajos } = await sb.from('mant_trabajos').select('solicitud_id').eq('parada_id', a.paradaId).is('resultado', null);
      const ids = ((trabajos ?? []) as Array<{ solicitud_id: string }>).map(t => t.solicitud_id);
      if (ids.length) {
        const { data: filas } = await sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD).in('id', ids);
        for (const f of (filas ?? []) as unknown as FilaSolicitud[]) {
          const e = efectoDeLlegada(solicitudDeFila(f));
          if (!e) continue;
          const { error: uErr } = await sb.from('mant_solicitudes').update(e.cambios).eq('id', f.id).eq('estado', 'programada');
          if (uErr) { console.error('[mantencion/accion] en ejecución', f.id, uErr.message); continue; }
          await anotarEventos(sb, persona, f.id, e.eventos);
        }
        copiarAHojaDespues('llegué');
      }
      return NextResponse.json({ ok: true });
    }

    // ── «Listo» / «No se pudo» ──
    const tr = await trabajoConRuta(sb, a.trabajoId);
    if (!tr) return NextResponse.json({ error: 'El trabajo no existe' }, { status: 404 });
    if (!puede(persona, tr.ruta)) return NextResponse.json({ error: 'Esa ruta no es tuya' }, { status: 403 });
    if (tr.trabajo.client_op_id === a.clientOpId) return NextResponse.json({ ok: true, yaEstaba: true });
    if (tr.trabajo.resultado) return NextResponse.json({ error: 'Este trabajo ya está marcado' }, { status: 409 });

    const { data: filaSol, error: sErr } = await sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD)
      .eq('id', tr.trabajo.solicitud_id).maybeSingle();
    if (sErr || !filaSol) throw new Error(`mant_solicitudes: ${sErr?.message ?? 'no está'}`);
    const solicitud = solicitudDeFila(filaSol as unknown as FilaSolicitud);

    // Las fotos primero: si no suben, el trabajo no queda «listo» sin su foto.
    let rutasFotos: string[] = [];
    if (a.accion === 'listo') {
      const leidas = leerFotos(a.fotos);
      if (!leidas.ok) return NextResponse.json({ error: leidas.errores[0] ?? 'Foto inválida' }, { status: 400 });
      const subidas = await subirFotos(sb, { id: solicitud.id, codigo: solicitud.codigoTienda }, leidas.fotos);
      if (!subidas.ok) return NextResponse.json({ error: 'No se pudo subir la foto. Intenta de nuevo.' }, { status: 502 });
      rutasFotos = subidas.rutas;
    }

    const ahora = new Date();
    const { data: marcado, error: tErr } = await sb.from('mant_trabajos').update({
      resultado: a.accion, motivo: a.accion === 'no_se_pudo' ? a.motivo : null, texto: a.texto,
      resultado_en: ahora.toISOString(), resultado_por: persona.id, resultado_por_nombre: persona.name,
      client_op_id: a.clientOpId,
    }).eq('id', a.trabajoId).is('resultado', null).select('id');
    if (tErr || !marcado?.length) {
      if (rutasFotos.length) await sb.storage.from(BUCKET_MANT).remove(rutasFotos);
      // Dos envíos iguales a la vez: el segundo choca con el `unique` del `client_op_id`.
      if ((tErr as { code?: string } | null)?.code === '23505') return NextResponse.json({ ok: true, yaEstaba: true });
      if (!tErr) return NextResponse.json({ error: 'Este trabajo ya está marcado' }, { status: 409 });
      throw new Error(`update mant_trabajos: ${tErr.message}`);
    }

    if (rutasFotos.length) {
      const { error } = await sb.from('mant_fotos').insert(rutasFotos.map(ruta => ({
        solicitud_id: solicitud.id, tipo: 'despues', ruta, trabajo_id: a.trabajoId,
        subida_por: persona.id, subida_por_nombre: persona.name,
      })));
      if (error) console.error('[mantencion/accion] fotos del después', a.trabajoId, error.message);
    }

    const materiales = a.accion === 'listo'
      ? a.usados.map(m => ({ tipo: 'usado', estado: null, ...m }))
      : a.faltan.map(m => ({ tipo: 'falta', estado: 'por_pedir', ...m }));
    if (materiales.length) {
      const { error } = await sb.from('mant_materiales').insert(materiales.map(m => ({
        solicitud_id: solicitud.id, trabajo_id: a.trabajoId, tipo: m.tipo, estado: m.estado,
        material: m.material, cantidad: m.cantidad, reportado_por: persona.id, reportado_por_nombre: persona.name,
      })));
      if (error) console.error('[mantencion/accion] materiales', a.trabajoId, error.message);
    }

    const e = efectoDeResultado(a, solicitud, ahora);
    const { error: uErr } = await sb.from('mant_solicitudes').update(e.cambios).eq('id', solicitud.id);
    if (uErr) console.error('[mantencion/accion] estado de la solicitud', solicitud.id, uErr.message);
    await anotarEventos(sb, persona, solicitud.id, e.eventos);
    copiarAHojaDespues(a.accion);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[mantencion/rutas/accion POST]', err);
    return NextResponse.json({ error: 'No se pudo guardar' }, { status: 500 });
  }
}
