import { NextRequest, NextResponse } from 'next/server';
import { verifyPersona } from '@/lib/apiAuth';
import { supabaseServer } from '@/lib/supabaseServer';
import { todasLasFilas } from '@/lib/mantencionServer';
import { usuariosConRol } from '@/lib/mantencionRutas';
import { ROL_TECNICO, veTodo } from '@/features/mantencion/utils/permisoMantencion';
import { AsignacionSchema } from '@/features/mantencion/utils/equipo';

/**
 * /api/mantencion/equipo — Ajustes › Equipo (tablero 16, aprobado el 21/12/2026).
 *
 *   GET      supervisores, sus tiendas (`mant_supervisor_tiendas`), técnicos y tiendas activas.
 *   POST     { supervisorId, codigoTienda }: le asigna la tienda.
 *   DELETE   { supervisorId, codigoTienda }: se la quita.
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
    const [supervisores, tecnicos, asignaciones, tiendas, rutas] = await Promise.all([
      usuariosConRol(sb, ROL_SUPERVISOR),
      usuariosConRol(sb, ROL_TECNICO),
      todasLasFilas<{ supervisor_id: string; codigo_tienda: string }>((d, h) =>
        sb.from('mant_supervisor_tiendas').select('supervisor_id, codigo_tienda').order('id').range(d, h)),
      todasLasFilas<{ codigo: string; nombre: string | null }>((d, h) =>
        sb.from('tiendas').select('codigo, nombre').eq('activo', true).order('codigo').range(d, h)),
      // Para «última ruta» de cada técnico: las más recientes bastan.
      sb.from('mant_rutas').select('fecha, tecnico_ids').order('fecha', { ascending: false }).limit(500),
    ]);
    if (rutas.error) throw new Error(`mant_rutas: ${rutas.error.message}`);
    const ultima = new Map<string, string>();
    for (const r of (rutas.data ?? []) as Array<{ fecha: string; tecnico_ids: string[] }>) {
      for (const id of r.tecnico_ids) if (!ultima.has(id)) ultima.set(id, r.fecha);
    }
    return NextResponse.json({
      supervisores,
      tecnicos: tecnicos.map(t => ({ ...t, ultimaRuta: ultima.get(t.id) ?? null })),
      asignaciones: asignaciones.map(a => ({ supervisorId: a.supervisor_id, codigoTienda: a.codigo_tienda })),
      tiendas: tiendas.map(t => ({ codigo: t.codigo, nombre: t.nombre?.trim() || t.codigo })),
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
