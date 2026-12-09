import { NextRequest, NextResponse } from 'next/server';
import { verifyPersona } from '@/lib/apiAuth';
import { sincronizarHojaMantencion } from '@/lib/mantencionHoja';
import { veTodo } from '@/features/mantencion/utils/permisoMantencion';

/**
 * POST /api/mantencion/hoja — «Reescribir la hoja» de Ajustes: deja las pestañas «Solicitudes» y
 * «Taller» de la planilla iguales a la base. Es la misma copia que corre sola tras cada cambio
 * (`lib/mantencionHoja.ts`), pero esperando el resultado: sirve de carga inicial y para ponerla al
 * día si Google falló. Solo escribe las celdas que cambiaron, así que repetirla no hace daño.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'Solo Mantención' }, { status: 403 });

  try {
    return NextResponse.json(await sincronizarHojaMantencion());
  } catch (err) {
    console.error('[mantencion/hoja POST]', err);
    const codigo = (err as { code?: number })?.code;
    const error = codigo === 403
      ? 'La cuenta de la app no tiene permiso para escribir en la hoja. Hay que compartírsela como Editor.'
      : 'No se pudo escribir en la hoja. La base está bien; prueba de nuevo en un rato.';
    return NextResponse.json({ error }, { status: 502 });
  }
}
