import { NextRequest, NextResponse } from 'next/server';
import { verifyPersona } from '@/lib/apiAuth';
import { supabaseServer } from '@/lib/supabaseServer';
import { todasLasFilas } from '@/lib/mantencionServer';
import { usuariosConRol } from '@/lib/mantencionRutas';
import { ROL_TECNICO, veTodo } from '@/features/mantencion/utils/permisoMantencion';
import { AsignacionSchema } from '@/features/mantencion/utils/equipo';
import { leerTelefonoMantencion } from '@/features/mantencion/utils/telefono';
import { registrarCambio } from '@/lib/bitacoraServer';

/**
 * /api/mantencion/equipo — Ajustes › Equipo (tablero 16, aprobado el 21/12/2026).
 *
 *   GET      supervisores, sus tiendas (`mant_supervisor_tiendas`), técnicos y tiendas activas.
 *   POST     { supervisorId, codigoTienda }: le asigna la tienda.
 *   DELETE   { supervisorId, codigoTienda }: se la quita.
 *   PATCH    { telefono }: el teléfono de Mantención que ven los técnicos («☎ Jesús»). Vacío lo borra.
 *
 * Solo quien `veTodo` (Jesús y los administradores). Crear la CUENTA sigue en Usuarios, de admin:
 * acá se organiza a quien ya tiene cuenta. Ver la cabecera de `utils/equipo.ts`.
 */
export const dynamic = 'force-dynamic';

const ROL_SUPERVISOR = 'supervisor-tienda';

export async function GET(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'El equipo lo organiza Mantención' }, { status: 403 });

  try {
    const sb = supabaseServer();
    const [supervisores, tecnicos, asignaciones, tiendas, rutas, config] = await Promise.all([
      usuariosConRol(sb, ROL_SUPERVISOR),
      usuariosConRol(sb, ROL_TECNICO),
      todasLasFilas<{ supervisor_id: string; codigo_tienda: string }>((d, h) =>
        sb.from('mant_supervisor_tiendas').select('supervisor_id, codigo_tienda').order('id').range(d, h)),
      todasLasFilas<{ codigo: string; nombre: string | null }>((d, h) =>
        sb.from('tiendas').select('codigo, nombre').eq('activo', true).order('codigo').range(d, h)),
      // Para «última ruta» de cada técnico: las más recientes bastan.
      sb.from('mant_rutas').select('fecha, tecnico_ids').order('fecha', { ascending: false }).limit(500),
      sb.from('mant_config').select('telefono_mantencion').eq('id', 1).maybeSingle(),
    ]);
    if (rutas.error) throw new Error(`mant_rutas: ${rutas.error.message}`);
    if (config.error) throw new Error(`mant_config: ${config.error.message}`);
    const ultima = new Map<string, string>();
    for (const r of (rutas.data ?? []) as Array<{ fecha: string; tecnico_ids: string[] }>) {
      for (const id of r.tecnico_ids) if (!ultima.has(id)) ultima.set(id, r.fecha);
    }
    return NextResponse.json({
      supervisores,
      tecnicos: tecnicos.map(t => ({ ...t, ultimaRuta: ultima.get(t.id) ?? null })),
      asignaciones: asignaciones.map(a => ({ supervisorId: a.supervisor_id, codigoTienda: a.codigo_tienda })),
      tiendas: tiendas.map(t => ({ codigo: t.codigo, nombre: t.nombre?.trim() || t.codigo })),
      telefonoMantencion: (config.data as { telefono_mantencion: string | null } | null)?.telefono_mantencion ?? null,
    });
  } catch (err) {
    console.error('[mantencion/equipo GET]', err);
    return NextResponse.json({ error: 'No se pudo cargar el equipo' }, { status: 500 });
  }
}

async function cambiar(request: NextRequest, quitar: boolean) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'El equipo lo organiza Mantención' }, { status: 403 });
  const r = AsignacionSchema.safeParse(await request.json().catch(() => null));
  if (!r.success) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });
  const { supervisorId, codigoTienda } = r.data;

  try {
    const sb = supabaseServer();
    if (quitar) {
      const { error } = await sb.from('mant_supervisor_tiendas').delete()
        .eq('supervisor_id', supervisorId).eq('codigo_tienda', codigoTienda);
      if (error) throw new Error(`delete mant_supervisor_tiendas: ${error.message}`);
      return NextResponse.json({ ok: true });
    }
    // Solo a cuentas que de verdad son supervisores: asignarle tiendas a otro rol no le daría nada
    // y dejaría una fila que confunde.
    const supervisores = await usuariosConRol(sb, ROL_SUPERVISOR);
    if (!supervisores.some(s => s.id === supervisorId)) {
      return NextResponse.json({ error: 'Esa cuenta no es de un supervisor de tienda' }, { status: 409 });
    }
    const { data: tienda } = await sb.from('tiendas').select('codigo').eq('codigo', codigoTienda).maybeSingle();
    if (!tienda) return NextResponse.json({ error: 'La tienda no existe' }, { status: 404 });
    const { error } = await sb.from('mant_supervisor_tiendas').upsert(
      { supervisor_id: supervisorId, codigo_tienda: (tienda as { codigo: string }).codigo, created_by_name: persona.name },
      { onConflict: 'supervisor_id,codigo_tienda', ignoreDuplicates: true },
    );
    if (error) throw new Error(`insert mant_supervisor_tiendas: ${error.message}`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[mantencion/equipo]', err);
    return NextResponse.json({ error: 'No se pudo guardar' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) { return cambiar(request, false); }
export async function DELETE(request: NextRequest) { return cambiar(request, true); }

export async function PATCH(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'El equipo lo organiza Mantención' }, { status: 403 });
  const cuerpo = await request.json().catch(() => null) as { telefono?: unknown } | null;
  const r = leerTelefonoMantencion(cuerpo?.telefono);
  if (!r.ok) return NextResponse.json({ error: 'Escribe un celular chileno, por ejemplo 9 1234 5678' }, { status: 400 });

  try {
    const sb = supabaseServer();
    const { data: antes } = await sb.from('mant_config').select('telefono_mantencion').eq('id', 1).maybeSingle();
    const { data, error } = await sb.from('mant_config')
      .update({ telefono_mantencion: r.telefono, updated_by_name: persona.name }).eq('id', 1).select('id');
    if (error) throw new Error(`mant_config: ${error.message}`);
    if (!data?.length) throw new Error('mant_config: no existe la fila id = 1');
    await registrarCambio({
      actor: { id: persona.id, name: persona.name },
      entidad: 'mantencion_config', entidadId: '1', accion: 'editar',
      antes: antes as Record<string, unknown> | null, despues: { telefono_mantencion: r.telefono },
    });
    return NextResponse.json({ telefonoMantencion: r.telefono });
  } catch (err) {
    console.error('[mantencion/equipo PATCH]', err);
    return NextResponse.json({ error: 'No se pudo guardar el teléfono' }, { status: 500 });
  }
}
