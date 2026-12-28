// Quién no vuelve hoy, marcado desde el aviso «sin tanda» de la Planilla. Ver `planilla/ausencias.ts`.
//
// Puede marcar cualquiera que abre Picking (decidido el 28/12/2026), y queda quién lo hizo: `marcado_por` sale de
// la sesión, en el servidor, igual que `editado_por` en `planilla-picker`. No se acepta del cliente.
//
// «Volver a avisar» no borra la fila: la marca con `borrado_por` / `borrado_en`. Así el día queda entero para
// «Control» del respaldo, y una marca nueva de la misma cuenta y día reemplaza a la anterior de la misma forma.
//
// La tabla tiene RLS activo y SIN políticas: todo pasa por acá con service role.

import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { verifyActor, verifyRuta } from '@/lib/apiAuth';
import { validarAusencia } from '@/features/picking/planilla/ausencias';

const TABLA = 'planilla_ausencias';
const COLUMNAS = 'id, fecha, cuenta, persona, vuelve_a, motivo, desde, marcado_por, marcado_en';
/** Cuántos días atrás se buscan los motivos escritos a mano, para ofrecerlos otra vez. */
const DIAS_DE_MOTIVOS = 60;

const esFecha = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const restarDias = (fecha: string, n: number) => {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

/** GET ?fecha=YYYY-MM-DD — las marcas vigentes del día y los motivos usados hace poco. */
export async function GET(request: NextRequest) {
  if (!await verifyRuta(request, '/picking')) return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  const fecha = request.nextUrl.searchParams.get('fecha') ?? '';
  if (!esFecha(fecha)) return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 });
  const sb = supabaseServer();
  const [marcas, motivos] = await Promise.all([
    sb.from(TABLA).select(COLUMNAS).eq('fecha', fecha).is('borrado_en', null).order('marcado_en'),
    sb.from(TABLA).select('motivo, marcado_en').gte('fecha', restarDias(fecha, DIAS_DE_MOTIVOS)).lte('fecha', fecha)
      .order('marcado_en', { ascending: false }).limit(300),
  ]);
  if (marcas.error) return NextResponse.json({ error: marcas.error.message }, { status: 500 });
  return NextResponse.json({
    ok: true,
    ausencias: marcas.data ?? [],
    // Si los motivos fallan, igual se puede marcar con los fijos.
    motivos: motivos.error ? [] : (motivos.data ?? []).map(r => String(r.motivo ?? '')),
  });
}

/** POST — marca a una cuenta. Reemplaza la marca vigente de esa cuenta ese día, si había. */
export async function POST(request: NextRequest) {
  if (!await verifyRuta(request, '/picking')) return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Cuerpo inválido' }, { status: 400 }); }
  const v = validarAusencia(body, Date.now());
  if (!v.ok) return NextResponse.json({ error: v.motivo }, { status: 400 });
  const p = v.pedido;
  const sb = supabaseServer();
  const ahora = new Date().toISOString();
  const previa = await sb.from(TABLA).update({ borrado_por: actor.name, borrado_en: ahora })
    .eq('fecha', p.fecha).eq('cuenta', p.cuenta).is('borrado_en', null);
  if (previa.error) return NextResponse.json({ error: previa.error.message }, { status: 500 });
  const { data, error } = await sb.from(TABLA).insert({
    fecha: p.fecha, cuenta: p.cuenta, persona: p.persona, motivo: p.motivo,
    vuelve_a: p.vuelveA === null ? null : new Date(p.vuelveA).toISOString(),
    desde: new Date(p.desde).toISOString(), marcado_por: actor.name, marcado_en: ahora,
  }).select(COLUMNAS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, ausencia: data });
}

/** DELETE { id } — «Volver a avisar»: la marca queda en la tabla, como borrada. */
export async function DELETE(request: NextRequest) {
  if (!await verifyRuta(request, '/picking')) return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Cuerpo inválido' }, { status: 400 }); }
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Falta la marca' }, { status: 400 });
  const { error } = await supabaseServer().from(TABLA)
    .update({ borrado_por: actor.name, borrado_en: new Date().toISOString() }).eq('id', id).is('borrado_en', null);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
