import { NextRequest, NextResponse } from 'next/server';
import { verifyPersona } from '@/lib/apiAuth';
import { supabaseServer } from '@/lib/supabaseServer';
import { tecnicosDisponibles } from '@/lib/mantencionRutas';
import { veTodo } from '@/features/mantencion/utils/permisoMantencion';

/**
 * GET /api/mantencion/tecnicos — quiénes pueden ir en una ruta (rol `tecnico-mantencion`).
 * Solo Mantención: es la lista del selector «Quién va» de «Armar ruta».
 */
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'Solo Mantención arma rutas' }, { status: 403 });
  try {
    return NextResponse.json({ tecnicos: await tecnicosDisponibles(supabaseServer()) });
  } catch (err) {
    console.error('[mantencion/tecnicos GET]', err);
    return NextResponse.json({ error: 'No se pudo cargar la lista de técnicos' }, { status: 500 });
  }
}
