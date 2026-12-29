// /api/respaldo-productividad/cerrar-mes — «Cerrar el mes» en el respaldo (aprobado el 29/12/2026).
//
//   GET  → lo que haría hoy, sin hacer nada: el mes, la pestaña de los históricos y a quién saca de la P, o por qué
//          no se puede (mes incompleto, sin terminar o ya cerrado).
//   POST { pestana } → lo hace. Vuelve a revisar todo acá: la pestaña tiene que ser la misma que mostró la
//          confirmación. Copia «Bono» a «Bono Picking · históricos» y recién con la copia verificada saca de la P a
//          los «No» en «Termina mes». Ver `lib/respaldoSheet.ts` y `cierreDelMes.ts`.
import { NextRequest, NextResponse } from 'next/server';
import { verifyActor, verifyRuta } from '@/lib/apiAuth';
import { fechaChile } from '@/lib/fechaChile';
import { cerrarElMes, vistaDelCierre } from '@/lib/respaldoSheet';

export const maxDuration = 60;

const error = (e: unknown, por: string) => {
  const codigo = (e as { code?: number })?.code;
  if (codigo === 403) return 'La cuenta de servicio no puede abrir el respaldo o «Bono Picking · históricos»: hay que compartírselos como editor.';
  return e instanceof Error ? e.message : por;
};

export async function GET(request: NextRequest) {
  if (!await verifyRuta(request, '/picking')) return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, vista: await vistaDelCierre(fechaChile()) });
  } catch (e) {
    console.error('[cerrar-mes] vista', e);
    return NextResponse.json({ ok: false, error: error(e, 'No se pudo leer el respaldo') }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!await verifyRuta(request, '/picking')) return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  const actor = await verifyActor(request);
  const body = await request.json().catch(() => ({})) as { pestana?: unknown };
  if (typeof body.pestana !== 'string' || !body.pestana.trim()) {
    return NextResponse.json({ ok: false, error: 'Falta la pestaña que mostró la confirmación' }, { status: 400 });
  }
  try {
    const r = await cerrarElMes(fechaChile(), body.pestana, actor?.name ?? 'alguien sin nombre');
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error('[cerrar-mes]', e);
    return NextResponse.json({ ok: false, error: error(e, 'No se pudo cerrar el mes') }, { status: 500 });
  }
}
