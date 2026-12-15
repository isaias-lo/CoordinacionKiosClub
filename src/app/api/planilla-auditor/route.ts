// «¿Quién auditó?»: guardar y leer desde la Planilla quién auditó de verdad una celda.
//
// El porqué y la llave (día + tienda + sección + cuenta) están en
// `features/picking/planilla/correccionAuditor.ts`. La tabla tiene RLS sin políticas: solo se
// toca desde acá, con la clave de servicio.
//
// Elegir de nuevo al dueño de la cuenta BORRA la corrección en vez de guardarla: es volver a lo que
// dice Odoo, y así la celda deja de verse como «corregida».

import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { verifyActor } from '@/lib/apiAuth';
import { validarCambioAuditor } from '@/features/picking/planilla/correccionAuditor';

const TABLA = 'auditoria_correcciones';

/** GET ?desde=&hasta= — las correcciones de esos días (tope 62). */
export async function GET(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const q = request.nextUrl.searchParams;
  const desde = q.get('desde') ?? q.get('fecha') ?? '';
  const hasta = q.get('hasta') ?? desde;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || hasta < desde) {
    return NextResponse.json({ error: 'Rango inválido' }, { status: 400 });
  }
  if ((Date.parse(hasta) - Date.parse(desde)) / 86_400_000 > 62) {
    return NextResponse.json({ error: 'Rango demasiado largo' }, { status: 400 });
  }
  const { data, error } = await supabaseServer().from(TABLA)
    .select('fecha, cod, seccion, cuenta, persona, cambiado_por, updated_at')
    .gte('fecha', desde).lte('fecha', hasta);
  if (error) {
    console.error('[planilla-auditor] leer', error);
    return NextResponse.json({ error: 'No se pudieron leer las correcciones' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, correcciones: data ?? [] });
}

/**
 * POST { fecha, cuenta, persona | null, celdas: [{ cod, seccion }], dueno? }
 *
 * Una fila por celda. `persona: null` —o la misma persona que `dueno`— borra la corrección.
 */
export async function POST(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const v = validarCambioAuditor(body);
  if (!v.ok) return NextResponse.json({ error: v.motivo }, { status: 400 });
  const { fecha, cuenta, persona, celdas } = v.cambio;
  const dueno = String(body?.dueno ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const borrar = persona === null || (!!dueno && persona.toLowerCase() === dueno);

  const sb = supabaseServer();
  if (borrar) {
    for (const c of celdas) {
      const { error } = await sb.from(TABLA).delete()
        .eq('fecha', fecha).eq('cod', c.cod).eq('seccion', c.seccion).eq('cuenta', cuenta);
      if (error) {
        console.error('[planilla-auditor] borrar', error);
        return NextResponse.json({ error: 'No se pudo volver a lo de Odoo' }, { status: 500 });
      }
    }
  } else {
    const filas = celdas.map(c => ({
      fecha, cod: c.cod, seccion: c.seccion, cuenta, persona,
      cambiado_por: actor.name, updated_at: new Date().toISOString(),
    }));
    const { error } = await sb.from(TABLA).upsert(filas, { onConflict: 'fecha,cod,seccion,cuenta' });
    if (error) {
      console.error('[planilla-auditor] guardar', error);
      return NextResponse.json({ error: 'No se pudo guardar quién auditó' }, { status: 500 });
    }
  }
  console.log(`[planilla-auditor] ${actor.name} ${borrar ? 'volvió a Odoo' : `→ ${persona}`} · ${fecha} · ${cuenta} · ${celdas.length} celda(s)`);
  return NextResponse.json({ ok: true, celdas: celdas.length, borrado: borrar });
}
