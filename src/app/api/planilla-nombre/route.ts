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

import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { verifyActor } from '@/lib/apiAuth';
import { TIPO_NOMBRE } from '@/lib/sessionStateKeys';
import { claveDeTarjeta, faltaTrazaDelNombre, validarCambioDeNombre }
  from '@/features/picking/planilla/nombreDePicking';

export async function POST(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const v = validarCambioDeNombre(await request.json().catch(() => null));
  if (!v.ok) return NextResponse.json({ error: v.motivo }, { status: 400 });
  const { fecha, cod, cuenta, etiqueta } = v.cambio;
  const stateKey = claveDeTarjeta(cod, cuenta);
  const sb = supabaseServer();

  // 1. La tarjeta. Sin las columnas de la traza (el SQL no se corrió), igual se guarda el nombre.
  const fila = { state_key: stateKey, date: fecha, picker_label: etiqueta, tipo: TIPO_NOMBRE,
                 updated_at: new Date().toISOString() };
  let { error } = await sb.from('picking_session_state')
    .upsert({ ...fila, cambiado_por: actor.name, origen: 'planilla' }, { onConflict: 'state_key,date' });
  if (error && faltaTrazaDelNombre(error.message)) {
    ({ error } = await sb.from('picking_session_state').upsert(fila, { onConflict: 'state_key,date' }));
  }
  if (error) {
    console.error('[planilla-nombre] tarjeta', error);
    return NextResponse.json({ error: 'No se pudo guardar el nombre' }, { status: 500 });
  }

  // 2. Los pallets ya creados de esa tarjeta, ese día.
  const { data: pallets, error: ePallets } = await sb.from('picking_pallets')
    .update({ picker_label: etiqueta })
    .eq('date', fecha).eq('state_key', stateKey).eq('is_active', true)
    .select('id');
  if (ePallets) {
    console.error('[planilla-nombre] pallets', ePallets);
    return NextResponse.json({
      ok: true, pallets: null,
      aviso: 'El nombre quedó, pero los pallets ya creados siguen con el de antes: vuelve a guardarlo.',
    });
  }

  console.log(`[planilla-nombre] ${actor.name}: ${stateKey} ${fecha} → «${etiqueta}» (${pallets?.length ?? 0} pallets)`);
  return NextResponse.json({ ok: true, pallets: pallets?.length ?? 0 });
}
