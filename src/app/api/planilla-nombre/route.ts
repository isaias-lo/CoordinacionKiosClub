// Cambiar desde la Planilla quién usó una cuenta en una tienda un día. Paso 3c del plan de pickers
// compartidos y apoyos; mockup aprobado el 02/12/2026 (fila 4).
//
// ── ES EL MISMO DATO QUE LA TARJETA DE PICKING ────────────────────────────────────────────────
//
// No es una corrección aparte: se escribe la fila de la tarjeta (`picking_session_state`, tipo del
// nombre, llave tienda + cuenta), la misma que escribe Picking al elegir el nombre. Por eso el
// cambio se ve en los dos lados y no pueden quedar dos nombres distintos para lo mismo. Ver
// `planilla/nombreDePicking.ts`. La llave se armó igual que la de Picking en los 4.898 pallets de
// noviembre: tienda en mayúsculas y cuenta en minúsculas.
//
// ── DOS ESCRITURAS, EN ORDEN ──────────────────────────────────────────────────────────────────
//
// 1. El nombre de la tarjeta, con quién y desde dónde. Es la verdad: de ahí leen la Planilla y
//    Picking.
// 2. Los pallets ya creados de esa tarjeta (`picking_pallets.picker_label`), por lo mismo que hace
//    `renamePickerSlots` en PickingScreen: el nombre del pallet queda congelado al crearse, y sin
//    esto la etiqueta y Bodega seguirían diciendo el de antes (caso 39PSB: se imprimió «Fabian»
//    tras renombrar a «Zervens»). Va acá y no en el navegador porque la Planilla también mira días
//    pasados, y Picking solo renombra los de hoy.
//
// Si la 2 falla, la 1 ya quedó: se avisa en vez de deshacer, y guardar otra vez completa lo que falta.
//
// ── POR TANDA (11/12/2026) ────────────────────────────────────────────────────────────────────
//
// Cuando la cuenta tuvo dos o más tandas en la tienda ese día (`soloTanda`), se escribe SOLO el
// nombre de la tanda del movimiento que se tocó, y solo sus pallets: en 65POF, elegir a Demian
// Sierra en Aseo 2 ya no le cambia el nombre a Hogar 1, que hizo Javiera Gonzalez en otra tanda.
// Con una sola tanda se escribe la tarjeta, como antes, y también su tanda: el nombre de la tanda
// manda sobre el de la tarjeta, y una fila vieja de la tanda taparía lo que se acaba de elegir.
// Ver `planilla/nombrePorTanda.ts`.

import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { verifyActor } from '@/lib/apiAuth';
import { claveSesion, parseClaveSesion, TIPO_NOMBRE } from '@/lib/sessionStateKeys';
import { claveDeTarjeta, faltaTrazaDelNombre, validarCambioDeNombre }
  from '@/features/picking/planilla/nombreDePicking';
import { PREFIJO_TANDA, palletsDelCambio, tandaDelTipo, tipoNombreDeTanda }
  from '@/features/picking/planilla/nombrePorTanda';

export async function POST(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const v = validarCambioDeNombre(await request.json().catch(() => null));
  if (!v.ok) return NextResponse.json({ error: v.motivo }, { status: 400 });
  const { fecha, cod, cuenta, etiqueta, tanda, soloTanda } = v.cambio;
  const stateKey = claveDeTarjeta(cod, cuenta);
  const sb = supabaseServer();

  // 1. El nombre: la tarjeta y su tanda, o solo la tanda. Las dos filas van en UN upsert, así no
  //    puede quedar una escrita y la otra no. Sin las columnas de la traza (el SQL no se corrió),
  //    igual se guarda el nombre.
  const ahora = new Date().toISOString();
  const filas = [
    ...(soloTanda ? [] : [{ state_key: stateKey, tipo: TIPO_NOMBRE }]),
    ...(tanda ? [{ state_key: claveSesion(stateKey, tipoNombreDeTanda(tanda)), tipo: tipoNombreDeTanda(tanda) }] : []),
  ].map(f => ({ ...f, date: fecha, picker_label: etiqueta, updated_at: ahora }));
  let { error } = await sb.from('picking_session_state')
    .upsert(filas.map(f => ({ ...f, cambiado_por: actor.name, origen: 'planilla' })), { onConflict: 'state_key,date' });
  if (error && faltaTrazaDelNombre(error.message)) {
    ({ error } = await sb.from('picking_session_state').upsert(filas, { onConflict: 'state_key,date' }));
  }
  if (error) {
    console.error('[planilla-nombre] tarjeta', error);
    return NextResponse.json({ error: 'No se pudo guardar el nombre' }, { status: 500 });
  }

  // 2. Los pallets ya creados de esa tarjeta, ese día: los de la tanda, o todos menos los de otra
  //    tanda que ya tiene su propio nombre. Ver `palletsDelCambio`.
  const aviso = 'El nombre quedó, pero los pallets ya creados siguen con el de antes: vuelve a guardarlo.';
  const [{ data: deLaTarjeta, error: eLeer }, { data: deTandas, error: eTandas }] = await Promise.all([
    sb.from('picking_pallets').select('id, batch').eq('date', fecha).eq('state_key', stateKey).eq('is_active', true),
    sb.from('picking_session_state').select('state_key, picker_label, tipo').eq('date', fecha).like('tipo', `${PREFIJO_TANDA}%`),
  ]);
  if (eLeer) {
    console.error('[planilla-nombre] leer pallets', eLeer);
    return NextResponse.json({ ok: true, pallets: null, aviso });
  }
  // Sin poder leer los nombres de las tandas se renombra como antes, la tarjeta entera.
  if (eTandas) console.error('[planilla-nombre] nombres de las tandas', eTandas);
  const nombresPorTanda = new Map<string, string>();
  for (const r of (deTandas ?? []) as Array<{ state_key: string; picker_label: string | null; tipo: string | null }>) {
    const { stateKey: suya, tipo } = parseClaveSesion(r);
    const t = tandaDelTipo(tipo);
    if (t && suya === stateKey && r.picker_label?.trim()) nombresPorTanda.set(t, r.picker_label.trim());
  }
  const ids = palletsDelCambio((deLaTarjeta ?? []) as Array<{ id: number; batch: string | null }>,
    { nombre: etiqueta, tanda: tanda ?? null, soloTanda: !!soloTanda }, nombresPorTanda);
  if (ids.length > 0) {
    const { error: ePallets } = await sb.from('picking_pallets').update({ picker_label: etiqueta }).in('id', ids);
    if (ePallets) {
      console.error('[planilla-nombre] pallets', ePallets);
      return NextResponse.json({ ok: true, pallets: null, aviso });
    }
  }

  const alcance = soloTanda ? `tanda ${tanda}` : tanda ? `tarjeta y tanda ${tanda}` : 'tarjeta';
  console.log(`[planilla-nombre] ${actor.name}: ${stateKey} ${fecha} (${alcance}) → «${etiqueta}» (${ids.length} pallets)`);
  return NextResponse.json({ ok: true, pallets: ids.length });
}
