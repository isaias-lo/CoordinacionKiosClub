// GET/POST /api/calendario-dia — la foto del calendario de cada día (30/12/2026). Ver `planilla/fotoDelCalendario.ts`
// y `sql/2026-12-30_calendario_dia.sql`.
//
// POST guarda la foto de HOY, con la fecha de Chile (no `todayISO()`, que rueda cerca de las 21:00). No recibe la
// lista: la arma acá con lo que dice la base —los dos calendarios y los adelantos de hoy—, así que no importa qué
// tenga cargado el equipo que avisa ni que avisen varios a la vez. Picking avisa cuando algo cambia; se reescribe y
// queda la última. Nunca escribe un día pasado: la foto de un día es lo que había ESE día.
//
// GET ?fecha= devuelve la foto de ese día, `null` en el lado que no tiene. Sin la tabla (el SQL sin correr) contesta
// como si no hubiera foto, y la Planilla sigue con la regla de antes.
import { NextRequest, NextResponse } from 'next/server';
import { verifyRuta } from '@/lib/apiAuth';
import { fechaChile } from '@/lib/fechaChile';
import { supabaseServer } from '@/lib/supabaseServer';
import { fotoDelDia } from '@/features/picking/planilla/fotoDelCalendario';
import type { CalendarioSemanal } from '@/features/picking/planilla/codsDelDia';

export const dynamic = 'force-dynamic';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
/** Postgres: la tabla no existe todavía. */
const SIN_TABLA = '42P01';
const TIPOS = ['seco', 'congelados'] as const;

export async function GET(request: NextRequest) {
  if (!await verifyRuta(request, '/picking')) {
    return NextResponse.json({ ok: false, error: 'Sin permiso' }, { status: 403 });
  }
  const fecha = request.nextUrl.searchParams.get('fecha') ?? '';
  if (!FECHA.test(fecha)) return NextResponse.json({ ok: false, error: 'Fecha inválida' }, { status: 400 });
  const { data, error } = await supabaseServer().from('calendario_dia').select('tipo, tiendas').eq('fecha', fecha);
  if (error) {
    if (error.code === SIN_TABLA) return NextResponse.json({ ok: true, seco: null, congelados: null, sinTabla: true });
    console.error('[calendario-dia] GET', error.message);
    return NextResponse.json({ ok: false, error: 'No se pudo leer la foto del día' }, { status: 500 });
  }
  const de = (tipo: string): string[] | null => {
    const fila = (data ?? []).find(r => r.tipo === tipo);
    return Array.isArray(fila?.tiendas) ? fila.tiendas.map(String) : null;
  };
  return NextResponse.json({ ok: true, seco: de('seco'), congelados: de('congelados') });
}

export async function POST(request: NextRequest) {
  if (!await verifyRuta(request, '/picking')) {
    return NextResponse.json({ ok: false, error: 'Sin permiso' }, { status: 403 });
  }
  const fecha = fechaChile();
  const db = supabaseServer();
  const [central, congelados, adelantos] = await Promise.all([
    db.from('calendario_central').select('data').eq('id', 'current').maybeSingle(),
    db.from('calendario_congelados').select('data').eq('id', 'current').maybeSingle(),
    db.from('tiendas_adelanto').select('store_cod').eq('fecha', fecha).order('created_at', { ascending: true }),
  ]);
  // Supabase no lanza: el error llega en `error`. Sin mirarlo, una lectura fallida sería una foto vacía.
  const falla = central.error ?? congelados.error ?? adelantos.error;
  if (falla) {
    console.error('[calendario-dia] POST lectura', falla.message);
    return NextResponse.json({ ok: false, error: 'No se pudo leer el calendario: no se guardó nada.' }, { status: 502 });
  }
  const foto = fotoDelDia(
    (central.data?.data ?? null) as CalendarioSemanal | null,
    (congelados.data?.data ?? null) as CalendarioSemanal | null,
    (adelantos.data ?? []).map(a => String(a.store_cod ?? '')),
    fecha,
  );
  const guardadoEn = new Date().toISOString();
  const filas = TIPOS.flatMap(tipo => {
    const tiendas = foto[tipo];
    return tiendas ? [{ fecha, tipo, tiendas, guardado_en: guardadoEn }] : [];
  });
  if (filas.length > 0) {
    const { error } = await db.from('calendario_dia').upsert(filas, { onConflict: 'fecha,tipo' });
    if (error) {
      if (error.code === SIN_TABLA) return NextResponse.json({ ok: false, sinTabla: true }, { status: 503 });
      console.error('[calendario-dia] POST escritura', error.message);
      return NextResponse.json({ ok: false, error: 'No se pudo guardar la foto del día' }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: true, fecha, seco: foto.seco?.length ?? null, congelados: foto.congelados?.length ?? null });
}
