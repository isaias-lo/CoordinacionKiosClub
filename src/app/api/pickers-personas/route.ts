import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { verifyActor } from '@/lib/apiAuth';
import { claveDeCuenta } from '@/features/picking/seguimiento/nombreDeCuenta';
import {
  AREAS, claveDeNombre, elegibles, esDuenoDe, validarPersonaNueva, type AreaApoyo, type PersonaPicking,
} from '@/features/picking/ajustes/personasPicking';

// Ajustes › Pickers y apoyos: las personas sin cuenta propia (apoyos de otras áreas) y quién más usa
// cada cuenta además de su dueño. Las reglas viven en `ajustes/personasPicking.ts`, que también usa
// la pantalla: así lo que el navegador deja agregar es lo mismo que el servidor acepta.
//
// Las dos tablas tienen RLS sin políticas: solo se tocan desde acá, con la clave de servicio. Ver
// `sql/2026-12-02_pickers_y_apoyos.sql`.

const UNAUTH = () => NextResponse.json({ error: 'No autorizado' }, { status: 401 });

/** Postgres responde 42P01 cuando la tabla no existe: el SQL todavía no se corrió. */
const TABLA_NO_EXISTE = '42P01';
const FALTA_SQL = { faltaSql: true, archivo: 'sql/2026-12-02_pickers_y_apoyos.sql' };

const esArea = (a: unknown): a is AreaApoyo => typeof a === 'string' && (AREAS as readonly string[]).includes(a);

export async function GET(request: NextRequest) {
  if (!await verifyActor(request)) return UNAUTH();
  const sb = supabaseServer();
  const personas = await sb.from('personas_picking')
    .select('id, nombre, clave, apoyo, area, activo').eq('activo', true).order('nombre');
  if (personas.error?.code === TABLA_NO_EXISTE) return NextResponse.json(FALTA_SQL);
  if (personas.error) return NextResponse.json({ error: personas.error.message }, { status: 500 });

  const vinculos = await sb.from('cuenta_personas').select('cuenta, persona, origen, ultimo_uso');
  if (vinculos.error?.code === TABLA_NO_EXISTE) return NextResponse.json(FALTA_SQL);
  if (vinculos.error) return NextResponse.json({ error: vinculos.error.message }, { status: 500 });

  return NextResponse.json({
    personas: personas.data ?? [],
    vinculos: (vinculos.data ?? []).map(v => ({
      cuenta: v.cuenta, persona: v.persona, origen: v.origen, ultimoUso: v.ultimo_uso })),
  });
}

type Pedido =
  | { accion: 'agregar'; nombre: string; area?: string | null; cuenta?: string; apoyo?: boolean }
  | { accion: 'area'; id: number; area: string | null }
  | { accion: 'quitar'; id: number }
  | { accion: 'vincular'; cuenta: string; persona: string }
  | { accion: 'desvincular'; cuenta: string; persona: string }
  | { accion: 'usar'; cuenta: string; persona: string; dia: string };

/**
 * Una acción por pedido, dicha en `accion` y no deducida de los campos: es la regla que dejó el
 * borrado accidental de «control interno» en `picker-canonical-names` (09/11/2026).
 */
export async function POST(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return UNAUTH();
  const body = await request.json().catch(() => null) as Pedido | null;
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Pedido vacío' }, { status: 400 });
  const sb = supabaseServer();
  const ahora = new Date().toISOString();

  if (body.accion === 'agregar') {
    // Desde Ajustes se agregan apoyos; desde el selector de Picking, también alguien del equipo.
    const apoyo = body.apoyo ?? true;
    const area = apoyo ? body.area ?? null : null;
    if (area !== null && !esArea(area)) return NextResponse.json({ error: 'Área desconocida' }, { status: 400 });
    // La misma validación que la pantalla, contra los dueños y las personas ACTIVAS.
    const [duenos, todas] = await Promise.all([
      sb.from('picker_canonical_names').select('key, display_name'),
      sb.from('personas_picking').select('id, nombre, clave, apoyo, area, activo'),
    ]);
    if (todas.error?.code === TABLA_NO_EXISTE) return NextResponse.json(FALTA_SQL, { status: 409 });
    if (duenos.error || todas.error) {
      return NextResponse.json({ error: (duenos.error ?? todas.error)?.message }, { status: 500 });
    }
    const mapa = Object.fromEntries((duenos.data ?? []).map(d => [d.key, d.display_name ?? '']));
    const filas = (todas.data ?? []) as PersonaPicking[];
    const v = validarPersonaNueva(body.nombre ?? '', elegibles(mapa, filas));
    if (!v.ok) return NextResponse.json({ error: v.motivo }, { status: 409 });

    // Alguien dado de baja que vuelve: se reactiva en vez de chocar con el UNIQUE de `clave`.
    const deBaja = filas.find(p => p.clave === v.clave && !p.activo);
    const guardado = deBaja
      ? await sb.from('personas_picking')
          .update({ nombre: v.nombre, apoyo, area, activo: true, updated_at: ahora })
          .eq('id', deBaja.id).select('id, nombre, clave, apoyo, area, activo').single()
      : await sb.from('personas_picking')
          .insert({ nombre: v.nombre, clave: v.clave, apoyo, area, creado_por: actor.name })
          .select('id, nombre, clave, apoyo, area, activo').single();
    if (guardado.error) return NextResponse.json({ error: guardado.error.message }, { status: 500 });

    if (body.cuenta?.trim()) {
      const { error } = await sb.from('cuenta_personas').upsert(
        { cuenta: claveDeCuenta(body.cuenta), persona: v.clave, origen: 'manual', creado_por: actor.name },
        { onConflict: 'cuenta,persona' });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, persona: guardado.data });
  }

  if (body.accion === 'area') {
    if (body.area !== null && !esArea(body.area)) return NextResponse.json({ error: 'Área desconocida' }, { status: 400 });
    const { error } = await sb.from('personas_picking')
      .update({ area: body.area, updated_at: ahora }).eq('id', body.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.accion === 'quitar') {
    // De baja y no borrada: si vuelve a ayudar, se reactiva con su misma clave. Sus vínculos sí se
    // borran, para que deje de aparecer como alguien que usa esas cuentas.
    const { data, error } = await sb.from('personas_picking')
      .update({ activo: false, updated_at: ahora }).eq('id', body.id).select('clave').single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const borrar = await sb.from('cuenta_personas').delete().eq('persona', data.clave);
    if (borrar.error) return NextResponse.json({ error: borrar.error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.accion === 'vincular' || body.accion === 'desvincular') {
    const cuenta = claveDeCuenta(body.cuenta ?? '');
    const persona = claveDeNombre(body.persona ?? '');
    if (!cuenta || !persona) return NextResponse.json({ error: 'Falta la cuenta o la persona' }, { status: 400 });
    const { error } = body.accion === 'vincular'
      ? await sb.from('cuenta_personas').upsert(
          { cuenta, persona, origen: 'manual', creado_por: actor.name }, { onConflict: 'cuenta,persona' })
      : await sb.from('cuenta_personas').delete().eq('cuenta', cuenta).eq('persona', persona);
    if (error?.code === TABLA_NO_EXISTE) return NextResponse.json(FALTA_SQL, { status: 409 });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.accion === 'usar') {
    // Se eligió a esta persona para esta cuenta en Picking: el sistema lo recuerda, para ofrecerla
    // arriba la próxima vez. Al dueño no hace falta recordarlo. Un vínculo puesto a mano en Ajustes
    // sigue siendo 'manual': solo se le actualiza el último día.
    const cuenta = claveDeCuenta(body.cuenta ?? '');
    const persona = claveDeNombre(body.persona ?? '');
    const dia = /^\d{4}-\d{2}-\d{2}$/.test(body.dia ?? '') ? body.dia : null;
    if (!cuenta || !persona || !dia) return NextResponse.json({ error: 'Falta la cuenta, la persona o el día' }, { status: 400 });
    const duenos = await sb.from('picker_canonical_names').select('key, display_name');
    if (duenos.error) return NextResponse.json({ error: duenos.error.message }, { status: 500 });
    const mapa = Object.fromEntries((duenos.data ?? []).map(d => [d.key, d.display_name ?? '']));
    if (esDuenoDe(cuenta, persona, elegibles(mapa, []))) return NextResponse.json({ ok: true, aprendido: false });

    const previo = await sb.from('cuenta_personas').select('ultimo_uso')
      .eq('cuenta', cuenta).eq('persona', persona).maybeSingle();
    if (previo.error?.code === TABLA_NO_EXISTE) return NextResponse.json(FALTA_SQL, { status: 409 });
    if (previo.error) return NextResponse.json({ error: previo.error.message }, { status: 500 });
    const { error } = previo.data
      ? (previo.data.ultimo_uso && previo.data.ultimo_uso >= dia
          ? { error: null }
          : await sb.from('cuenta_personas').update({ ultimo_uso: dia }).eq('cuenta', cuenta).eq('persona', persona))
      : await sb.from('cuenta_personas').insert(
          { cuenta, persona, origen: 'aprendido', ultimo_uso: dia, creado_por: actor.name });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, aprendido: !previo.data });
  }

  return NextResponse.json({ error: 'Acción desconocida' }, { status: 400 });
}
