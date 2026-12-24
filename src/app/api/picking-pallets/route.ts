import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { verifyAuth, verifyActor } from '@/lib/apiAuth';
import { parseBody, CreatePickingPalletSchema } from '@/lib/schemas';
import { sacarUnidadDelDespacho } from './limpiarDespacho';
import { fechaChile } from '@/lib/fechaChile';
import { medidaEntera } from '@/features/despacho/shared/medidasParaSlot';

// peso_kg/alto/largo/ancho/peso_v: las columnas ya existían, pero solo las escribía Bodega. Ahora
// también viajan desde Picking, así que el cliente necesita verlas de vuelta al crear un slot.
const SELECT_COLS = 'id, store_cod, state_key, picker_label, tipo, subtipo, contenido, section, refs, batch, created_at, date, seq, canonical_id, peso_kg, alto, largo, ancho, peso_v';
const UNAUTH = () => NextResponse.json({ error: 'No autorizado' }, { status: 401 });

// Auditoría de altas/bajas de pallets (fire-and-forget — no debe bloquear la respuesta).
// Permite ver en Monitoreo quién creó y luego eliminó un pallet/bulto/contenedor.
function logEvento(ev: {
  date?: string; event_type: 'crear' | 'eliminar'; pallet_id: number;
  state_key?: string; store_cod?: string; tipo?: string;
  picker_label?: string; actor_name?: string;
}) {
  supabaseServer()
    .from('picking_eventos')
    .insert({
      date:         ev.date ?? fechaChile(),
      event_type:   ev.event_type,
      pallet_id:    ev.pallet_id,
      state_key:    ev.state_key ?? null,
      store_cod:    ev.store_cod ?? null,
      tipo:         ev.tipo ?? null,
      picker_label: ev.picker_label ?? null,
      actor_name:   ev.actor_name ?? null,
    })
    .then(({ error }) => { if (error) console.error('[picking-eventos]', error.message); });
}

export async function GET(request: NextRequest) {
  if (!await verifyAuth(request)) return UNAUTH();
  const idParam = request.nextUrl.searchParams.get('id');
  if (idParam) {
    const { data, error } = await supabaseServer()
      .from('picking_pallets')
      .select(SELECT_COLS)
      .eq('id', Number(idParam))
      .single();
    if (error) return NextResponse.json({ error: 'ID no encontrado' }, { status: 404 });
    // If refs is empty, look for sibling pallets in the same group (same state_key + date) that have refs
    if (data && !data.refs) {
      // El día del despacho (`date`), no el de `created_at`: ese está en UTC y después de las ~21:00
      // de Chile ya es mañana, así que no encontraba a los hermanos y la guía salía vacía.
      const slotDate = (data.date as string | null) ?? (data.created_at as string).slice(0, 10);
      const { data: sibling } = await supabaseServer()
        .from('picking_pallets')
        .select('refs')
        .eq('state_key', data.state_key as string)
        .eq('date', slotDate)
        .neq('refs', '')
        .limit(1)
        .maybeSingle();
      if (sibling?.refs) data.refs = sibling.refs;
    }
    return NextResponse.json({ data });
  }
  const date = request.nextUrl.searchParams.get('date') ?? fechaChile();
  const { data, error } = await supabaseServer()
    .from('picking_pallets')
    .select(SELECT_COLS)
    .eq('date', date)
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .order('id',          { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function POST(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return UNAUTH();
  const parsed = parseBody(CreatePickingPalletSchema, await request.json());
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  // Atribución = usuario del JWT (fuente de verdad); el actor_name del cliente es
  // solo respaldo si el JWT no trae nombre real (degradó al id).
  const actorName = actor.name !== actor.id ? actor.name : (body.actor_name?.trim() || actor.name);

  const sb = supabaseServer();
  const { data, error } = await sb
    .from('picking_pallets')
    .insert({
      date:         body.date,
      store_cod:    body.store_cod,
      state_key:    body.state_key,
      picker_label: body.picker_label,
      tipo:         body.tipo,
      subtipo:      body.subtipo ?? null,
      contenido:    body.contenido ?? 'hogar',
      section:      body.section ?? null,
      refs:         body.refs ?? '',
      // El batch de Odoo del grupo que armó esta unidad. Viaja igual que `refs`.
      batch:        body.batch ?? '',
      client_op_id: body.client_op_id ?? null,
      // Null cuando no vienen: un slot sin pesar queda igual que siempre.
      peso_kg:      body.peso_kg ?? null,
      // Enteras: la columna es INTEGER y un decimal tumba el insert entero. Ver `medidasParaSlot`.
      alto:         medidaEntera(body.alto),
      largo:        medidaEntera(body.largo),
      ancho:        medidaEntera(body.ancho),
      peso_v:       body.peso_v ?? null,
    })
    .select(SELECT_COLS)
    .single();

  if (error) {
    // Idempotencia: si ya existe un slot con el mismo client_op_id (reintento /
    // replay de cola offline / doble-click), devolver el existente sin duplicar.
    if (error.code === '23505' && body.client_op_id) {
      const { data: existing } = await sb
        .from('picking_pallets')
        .select(SELECT_COLS)
        .eq('client_op_id', body.client_op_id)
        .maybeSingle();
      if (existing) return NextResponse.json({ data: existing, idempotent: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  logEvento({
    date: body.date, event_type: 'crear', pallet_id: data.id as number,
    state_key: body.state_key, store_cod: body.store_cod, tipo: body.tipo,
    picker_label: body.picker_label, actor_name: actorName,
  });
  return NextResponse.json({ data });
}

export async function PATCH(request: NextRequest) {
  if (!await verifyAuth(request)) return UNAUTH();
  const body = await request.json() as
    | { id: number; tipo?: string; contenido?: string;
        peso_kg?: number | null; alto?: number | null; largo?: number | null;
        ancho?: number | null; peso_v?: number | null }
    | { slots: { id: number; seq: number; canonical_id: string }[] };

  // Batch: asignar seq + canonical_id a múltiples slots al imprimir.
  // Responde 409 con `conflictos` si algún número ya lo tiene otro pallet activo de la tienda (índice
  // único picking_pallets_seq_active) o si el slot ya tenía OTRO número: imprimir esa etiqueta
  // repetiría un código de barras (06MQH, 12/10/2026). Los que sí se guardaron quedan guardados.
  if ('slots' in body) {
    const sb = supabaseServer();
    const conflictos: number[] = [];
    const errs: string[] = [];
    await Promise.all(body.slots.map(async slot => {
      const { data, error } = await sb.from('picking_pallets')
        .update({ seq: slot.seq, canonical_id: slot.canonical_id })
        .eq('id', slot.id)
        .is('canonical_id', null)
        .select('id');
      if (error) {
        if (error.code === '23505') conflictos.push(slot.id); else errs.push(error.message);
        return;
      }
      if (data && data.length > 0) return;
      // No se tocó: ya tenía código (reimpresión) o el slot no existe. Choca solo si es otro número.
      const { data: actual } = await sb.from('picking_pallets').select('seq').eq('id', slot.id).maybeSingle();
      if (actual && actual.seq != null && actual.seq !== slot.seq) conflictos.push(slot.id);
    }));
    // El 409 primero: el cliente imprime igual ante cualquier otro error (sin red se imprime), así
    // que un 500 que tapara un número repetido terminaba en una etiqueta con código duplicado.
    if (conflictos.length) return NextResponse.json({ error: 'Número de pallet ya usado', conflictos }, { status: 409 });
    if (errs.length) return NextResponse.json({ error: errs.join('; ') }, { status: 500 });
    return NextResponse.json({ ok: true, updated: body.slots.length });
  }

  const update: Record<string, unknown> = {};
  if (body.tipo      !== undefined) update.tipo      = body.tipo;
  if (body.contenido !== undefined) update.contenido = body.contenido;
  // Corregir el peso después de crear el slot (se pesó tarde, o se pesó mal la primera vez).
  // Whitelist explícita a propósito: nunca un spread del body a la base.
  for (const campo of ['peso_kg', 'alto', 'largo', 'ancho', 'peso_v'] as const) {
    if (body[campo] !== undefined) update[campo] = campo === 'peso_kg' || campo === 'peso_v' ? body[campo] : medidaEntera(body[campo]);
  }
  if (Object.keys(update).length === 0) return NextResponse.json({ error: 'Nada que actualizar' }, { status: 400 });
  const { data: cambiados, error } = await supabaseServer()
    .from('picking_pallets')
    .update(update)
    .eq('id', body.id)
    .select('id');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Un update que no encuentra la fila no da error en Postgres. Antes respondía ok y quien llamaba
  // creía haber corregido un slot que ya no existía (lo había borrado o unido otro equipo).
  if (!cambiados?.length) return NextResponse.json({ error: 'El pallet ya no existe' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return UNAUTH();
  const body = await request.json() as { id: number; actor_name?: string };
  const sb = supabaseServer();
  // ── LO QUE BODEGA YA REGISTRÓ NO SE BORRA DESDE ACÁ (15/10/2026) ───────────────────────────────
  // Por esta ruta borra Picking (el «−» del contador, que saca la ÚLTIMA unidad sin confirmar).
  // Bodega borra por su cuenta, con confirmación y bitácora (`eliminarSlotPicking`). Antes nada
  // impedía que un «−» en Picking se llevara un pallet que Bodega ya había pesado y guardado: se
  // iba de la base, del despacho y de la planilla. Ahora, si Bodega lo registró, se rechaza y
  // Picking lo dice; para sacarlo, se borra en Bodega.
  const { data: unidad } = await sb.from('picking_pallets').select('id, date, store_cod, created_at').eq('id', body.id).maybeSingle();
  // Ya no está (la quitó otro equipo a la vez): antes respondía ok y cada «−» creía haber quitado una.
  if (!unidad) return NextResponse.json({ error: 'La unidad ya no existe', reason: 'no_existe' }, { status: 404 });
  if (unidad.date) {
    // Bodega puede registrar DÍAS después del día del pallet (pesado pasada la medianoche, o un
    // adelanto): `fecha` de la bitácora es el día en que se registró. Antes se buscaba solo el
    // mismo día y el registro de la madrugada no se veía. Una semana de margen, con tope.
    const hasta = new Date(`${unidad.date as string}T12:00:00Z`);
    hasta.setUTCDate(hasta.getUTCDate() + 7);
    const { data: registro, error: errRegistro } = await sb.from('actividad_bodega').select('id')
      .eq('accion', 'registrar_item')
      .gte('fecha', unidad.date as string).lte('fecha', hasta.toISOString().slice(0, 10))
      .eq('detalle->>slotId', String(body.id))
      .limit(1).maybeSingle();
    // Si no se pudo mirar, no se borra: es preferible un «inténtalo de nuevo» a llevarse un pallet pesado.
    if (errRegistro) return NextResponse.json({ error: 'No se pudo verificar Bodega, intenta de nuevo' }, { status: 503 });
    if (registro) {
      return NextResponse.json(
        { error: 'Bodega ya registró esta unidad', reason: 'registrado_en_bodega' },
        { status: 409 },
      );
    }
  }
  // Sacar la unidad del registro de despacho antes de borrarla — base Y planilla, RM Y Nacional.
  // Si no, el pallet borrado sigue viajando en el papel (51SER, 11/09/2026). Ver limpiarDespacho.ts.
  // Con su tienda y su hora: el número solo no alcanza para saber qué filas son suyas (18/12/2026).
  const limpieza = await sacarUnidadDelDespacho(sb, {
    id: body.id,
    store_cod: (unidad.store_cod as string | null) ?? null,
    created_at: (unidad.created_at as string | null) ?? null,
  });
  if (limpieza.base > limpieza.hoja) {
    console.error(`[picking-pallets DELETE] unidad ${body.id}: ${limpieza.base} filas fuera de la base pero ${limpieza.hoja} de la planilla`);
  }
  // Borrar vía RPC que setea el actor en la transacción: el trigger AFTER DELETE
  // registra el evento 'eliminar' (única fuente; cubre también borrados manuales).
  const actorName = actor.name !== actor.id ? actor.name : (body.actor_name?.trim() || actor.name);
  const { error } = await sb.rpc('fn_delete_picking_pallet', { p_id: body.id, p_actor: actorName });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
