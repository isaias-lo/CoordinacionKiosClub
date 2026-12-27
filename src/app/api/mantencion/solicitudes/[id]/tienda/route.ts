import { NextRequest, NextResponse } from 'next/server';
import { verifyPersona } from '@/lib/apiAuth';
import { copiarAHojaDespues } from '@/lib/mantencionHoja';
import { supabaseServer } from '@/lib/supabaseServer';
import { anotarEventos, tiendasDe } from '@/lib/mantencionServer';
import { esTecnico, veTodo } from '@/features/mantencion/utils/permisoMantencion';
import { AccionTiendaSchema, efectoDeAccionTienda, motivoParaNoTienda } from '@/features/mantencion/utils/pedidoTienda';
import { COLUMNAS_SOLICITUD, solicitudDeFila, type FilaSolicitud } from '@/features/mantencion/utils/filas';

/**
 * PATCH /api/mantencion/solicitudes/:id/tienda — la tienda corrige o retira un pedido suyo, solo
 * mientras está «Recibido» (`pendiente`). La regla y por qué: cabecera de `utils/pedidoTienda.ts`.
 *
 * Es aparte del PATCH de Mantención (`../route.ts`) porque son dos personas con dos listas de
 * acciones: Mantención no corrige lo que escribió la tienda, y la tienda no clasifica ni descarta.
 */
export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (veTodo(persona.role) || esTecnico(persona.role)) {
    return NextResponse.json({ error: 'Lo corrige o lo retira la tienda' }, { status: 403 });
  }

  const { id } = await params;
  // Un id que no es uuid haría fallar la consulta con un 500; es simplemente uno que no existe.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: 'El pedido no existe' }, { status: 404 });
  }
  const r = AccionTiendaSchema.safeParse(await request.json().catch(() => null));
  if (!r.success) {
    // Solo el texto tiene mensajes para la persona; lo demás es un cuerpo que la pantalla no manda.
    const delTexto = r.error.issues.find(i => i.path[0] === 'descripcion')?.message;
    return NextResponse.json({ error: delTexto ?? 'Acción inválida' }, { status: 400 });
  }
  const accion = r.data;

  try {
    const sb = supabaseServer();
    const { data, error } = await sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD).eq('id', id).maybeSingle();
    if (error) throw new Error(`mant_solicitudes: ${error.message}`);
    if (!data) return NextResponse.json({ error: 'El pedido no existe' }, { status: 404 });
    const solicitud = solicitudDeFila(data as unknown as FilaSolicitud);

    const mias = await tiendasDe(sb, persona);
    const cod = solicitud.codigoTienda.toUpperCase();
    if (!mias.some(t => t.codigo.toUpperCase() === cod)) {
      return NextResponse.json({ error: 'Ese pedido no es de tus tiendas' }, { status: 403 });
    }

    const motivo = motivoParaNoTienda(accion, solicitud);
    if (motivo) return NextResponse.json({ error: motivo }, { status: 409 });

    const { cambios, eventos } = efectoDeAccionTienda(accion, solicitud);
    // `estado = pendiente` también en el UPDATE: si Mantención lo puso en una ruta entre la lectura
    // y acá, no se toca, y la tienda recibe el mismo aviso que si lo hubiera visto antes.
    const { data: upd, error: updErr } = await sb.from('mant_solicitudes').update(cambios)
      .eq('id', id).eq('estado', 'pendiente').is('retirada_en', null).select('id');
    if (updErr) throw new Error(`update mant_solicitudes: ${updErr.message}`);
    if (!upd?.length) {
      return NextResponse.json({ error: 'Mantención lo acaba de poner en una ruta: agrega una aclaración' }, { status: 409 });
    }

    await anotarEventos(sb, persona, id, eventos);
    copiarAHojaDespues(`tienda ${accion.accion}`);
    // «Editado …» sale del evento recién anotado (ver `editadasDe`); la hora de acá es la misma
    // para la pantalla, que la muestra sin volver a cargar.
    return NextResponse.json({
      ok: true,
      editadaEn: accion.accion === 'corregir' ? new Date().toISOString() : null,
      retiradaEn: (cambios.retirada_en as string | undefined) ?? null,
    });
  } catch (err) {
    console.error('[mantencion/solicitudes/tienda PATCH]', err);
    return NextResponse.json({ error: 'No se pudo guardar el cambio' }, { status: 500 });
  }
}
