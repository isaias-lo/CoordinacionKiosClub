import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { verifyActor, verifyAuth } from '@/lib/apiAuth';
import { fechaChile } from '@/lib/fechaChile';
import { TIPO_NOMBRE } from '@/lib/sessionStateKeys';
import { faltaTrazaDelNombre, origenDelNombre } from '@/features/picking/planilla/nombreDePicking';
import { esTipoDeNombre } from '@/features/picking/planilla/nombrePorTanda';

// ── LA TRAZA DEL NOMBRE: QUIÉN Y DESDE DÓNDE ──────────────────────────────────────────────────
//
// Desde el paso 3c el nombre de una tarjeta se cambia desde Picking y desde la Planilla, así que
// cada escritura guarda quién fue (`cambiado_por`, de la sesión: no lo decide el navegador) y desde
// dónde (`origen`). Las dos columnas las agrega sql/2026-12-02_nombre_quien_y_donde.sql; si todavía
// no existen, se lee y se guarda como antes, sin la traza (`faltaTrazaDelNombre`). Así el código
// puede llegar antes que el SQL sin que Picking deje de guardar nombres.

const CAMPOS = 'state_key, picker_label, tipo';

const UNAUTH = () => NextResponse.json({ error: 'No autorizado' }, { status: 401 });

export async function GET(request: NextRequest) {
  if (!await verifyAuth(request)) return UNAUTH();
  const date = request.nextUrl.searchParams.get('date') ?? fechaChile();
  const tipo = request.nextUrl.searchParams.get('tipo'); // opcional: filtrar server-side por tipo
  // `nombres=1`: los nombres de las tarjetas Y los de cada tanda (`P` y `P:<tanda>`). Ningún otro
  // `tipo` de la tabla empieza con «P» mayúscula: batch, peso-total-*, odoo-progress, tienda-terminada.
  const nombres = request.nextUrl.searchParams.get('nombres') === '1';
  const leer = (campos: string) => {
    let query = supabaseServer().from('picking_session_state').select(campos).eq('date', date);
    if (nombres) query = query.like('tipo', `${TIPO_NOMBRE}%`);
    else if (tipo) query = query.eq('tipo', tipo);
    return query;
  };
  let { data, error } = await leer(`${CAMPOS}, updated_at, origen, cambiado_por`);
  if (error && faltaTrazaDelNombre(error.message)) ({ data, error } = await leer(`${CAMPOS}, updated_at`));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function POST(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return UNAUTH();
  const body = await request.json() as {
    state_key: string; date: string; picker_label: string; tipo: string; origen?: string;
  };
  const fila = {
    state_key:    body.state_key,
    date:         body.date,
    picker_label: body.picker_label,
    tipo:         body.tipo,
    updated_at:   new Date().toISOString(),
  };
  // Un nombre que no dice de dónde viene es de Picking: hasta el paso 3c era el único que lo
  // escribía por acá. Los demás usos de la tabla no son nombres y quedan sin origen.
  const traza = {
    cambiado_por: actor.name,
    origen: origenDelNombre(body.origen) ?? (esTipoDeNombre(body.tipo) ? 'picking' : null),
  };
  const guardar = (f: typeof fila & Partial<typeof traza>) => supabaseServer()
    .from('picking_session_state')
    .upsert(f, { onConflict: 'state_key,date' })
    .select(CAMPOS)
    .single();
  let { data, error } = await guardar({ ...fila, ...traza });
  if (error && faltaTrazaDelNombre(error.message)) ({ data, error } = await guardar(fila));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}
