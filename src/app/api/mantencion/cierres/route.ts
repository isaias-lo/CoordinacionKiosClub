import { NextRequest, NextResponse } from 'next/server';
import { verifyPersona } from '@/lib/apiAuth';
import { copiarAHojaDespues } from '@/lib/mantencionHoja';
import { supabaseServer } from '@/lib/supabaseServer';
import { anotarEventos, enTandas } from '@/lib/mantencionServer';
import { comentariosDe, fotosDe, piezasDe } from '@/lib/mantencionCarga';
import { trabajoConRuta, ubicacionesDe } from '@/lib/mantencionRutas';
import { veTodo } from '@/features/mantencion/utils/permisoMantencion';
import { CierreSchema, efectoDeCierre } from '@/features/mantencion/utils/rutas';
import {
  COLUMNAS_PARADA, COLUMNAS_RUTA, COLUMNAS_TRABAJO, trabajoDeFila,
  type FilaParada, type FilaRuta, type FilaTrabajo,
} from '@/features/mantencion/utils/filasRuta';
import { COLUMNAS_SOLICITUD, solicitudDeFila, type FilaSolicitud } from '@/features/mantencion/utils/filas';
import type { PorCerrar } from '@/features/mantencion/tipos';

/**
 * /api/mantencion/cierres (Fase 2, tablero 10 «Por cerrar»)
 *
 *   GET    lo que los técnicos dieron por listo y Jesús no revisó, con las fotos de antes y después.
 *   POST   { accion: 'cerrar', trabajoId } | { accion: 'devolver', trabajoId, nota }
 *
 * Solo Mantención: la tienda nunca cierra, y el técnico tampoco (deja el precierre).
 */
export const dynamic = 'force-dynamic';

/** Tope: el panel no lista más que esto de una vez (ver CLAUDE.md, regla 2). */
const MAX_POR_CERRAR = 300;

export async function GET(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'Solo Mantención cierra' }, { status: 403 });

  try {
    const sb = supabaseServer();
    const { data, error } = await sb.from('mant_trabajos').select(COLUMNAS_TRABAJO)
      .eq('resultado', 'listo').is('cierre', null).order('resultado_en').limit(MAX_POR_CERRAR);
    if (error) throw new Error(`mant_trabajos: ${error.message}`);
    const trabajos = (data ?? []) as FilaTrabajo[];
    if (!trabajos.length) return NextResponse.json({ porCerrar: [] });

    const paradas = new Map<number, FilaParada>();
    for (const tanda of enTandas([...new Set(trabajos.map(t => t.parada_id))])) {
      const { data: p, error: pErr } = await sb.from('mant_paradas').select(COLUMNAS_PARADA).in('id', tanda);
      if (pErr) throw new Error(`mant_paradas: ${pErr.message}`);
      for (const x of (p ?? []) as FilaParada[]) paradas.set(x.id, x);
    }
    const rutas = new Map<string, FilaRuta>();
    for (const tanda of enTandas([...new Set([...paradas.values()].map(p => p.ruta_id))])) {
      const { data: r, error: rErr } = await sb.from('mant_rutas').select(COLUMNAS_RUTA).in('id', tanda);
      if (rErr) throw new Error(`mant_rutas: ${rErr.message}`);
      for (const x of (r ?? []) as FilaRuta[]) rutas.set(x.id, x);
    }

    const ids = [...new Set(trabajos.map(t => t.solicitud_id))];
    const filas: FilaSolicitud[] = [];
    for (const tanda of enTandas(ids)) {
      const { data: s, error: sErr } = await sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD).in('id', tanda);
      if (sErr) throw new Error(`mant_solicitudes: ${sErr.message}`);
      filas.push(...((s ?? []) as unknown as FilaSolicitud[]));
    }
    const [fotos, comentarios, piezas, lugares] = await Promise.all([
      fotosDe(sb, ids), comentariosDe(sb, ids), piezasDe(sb, ids), ubicacionesDe(sb, filas.map(f => f.codigo_tienda)),
    ]);
    const solicitudes = new Map(filas.map(f => [f.id, solicitudDeFila(f, {
      nombreTienda: lugares.get(f.codigo_tienda.toUpperCase())?.nombre,
      fotos: fotos.get(f.id) ?? [], comentarios: comentarios.get(f.id) ?? [], piezas: piezas.get(f.id) ?? [],
    })]));

    const porCerrar: PorCerrar[] = [];
    for (const t of trabajos) {
      const solicitud = solicitudes.get(t.solicitud_id);
      const ruta = rutas.get(paradas.get(t.parada_id)?.ruta_id ?? '');
      if (!solicitud || !ruta) continue;
      porCerrar.push({ trabajo: trabajoDeFila(t), solicitud, fecha: ruta.fecha, tecnicos: ruta.tecnico_nombres });
    }
    return NextResponse.json({ porCerrar });
  } catch (err) {
    console.error('[mantencion/cierres GET]', err);
    return NextResponse.json({ error: 'No se pudo cargar lo que está por cerrar' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'Solo Mantención cierra' }, { status: 403 });
  const r = CierreSchema.safeParse(await request.json().catch(() => null));
  if (!r.success) return NextResponse.json({ error: r.error.issues[0]?.message ?? 'Datos inválidos' }, { status: 400 });
  const c = r.data;

  try {
    const sb = supabaseServer();
    const tr = await trabajoConRuta(sb, c.trabajoId);
    if (!tr) return NextResponse.json({ error: 'El trabajo no existe' }, { status: 404 });
    if (tr.trabajo.resultado !== 'listo') return NextResponse.json({ error: 'El técnico todavía no lo marcó listo' }, { status: 409 });
    if (tr.trabajo.cierre) return NextResponse.json({ error: 'Ya está revisado' }, { status: 409 });

    const { data: filaSol, error: sErr } = await sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD)
      .eq('id', tr.trabajo.solicitud_id).maybeSingle();
    if (sErr || !filaSol) throw new Error(`mant_solicitudes: ${sErr?.message ?? 'no está'}`);
    const solicitud = solicitudDeFila(filaSol as unknown as FilaSolicitud);

    const { data: hecho, error: tErr } = await sb.from('mant_trabajos').update({
      cierre: c.accion === 'cerrar' ? 'cerrada' : 'devuelta',
      cierre_nota: c.accion === 'devolver' ? c.nota : null,
      cierre_en: new Date().toISOString(), cierre_por_nombre: persona.name,
    }).eq('id', c.trabajoId).is('cierre', null).select('id');
    if (tErr) throw new Error(`update mant_trabajos: ${tErr.message}`);
    if (!hecho?.length) return NextResponse.json({ error: 'Ya está revisado' }, { status: 409 });

    const e = efectoDeCierre(c, solicitud);
    const { error: uErr } = await sb.from('mant_solicitudes').update(e.cambios).eq('id', solicitud.id);
    if (uErr) throw new Error(`update mant_solicitudes: ${uErr.message}`);

    // La nota de «Devolver» queda en la conversación de la solicitud como nota para el técnico: la
    // ve quien la tenga en su próxima ruta. La tienda no ve las notas de Mantención.
    if (c.accion === 'devolver') {
      const { error } = await sb.from('mant_comentarios').insert({
        solicitud_id: solicitud.id, tipo: 'nota_mantencion', texto: c.nota, autor_id: persona.id, autor_nombre: persona.name,
      });
      if (error) console.error('[mantencion/cierres] nota de devolución', solicitud.id, error.message);
    }
    await anotarEventos(sb, persona, solicitud.id, e.eventos);
    copiarAHojaDespues(c.accion === 'cerrar' ? 'cerrar' : 'devolver');
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[mantencion/cierres POST]', err);
    return NextResponse.json({ error: 'No se pudo guardar' }, { status: 500 });
  }
}
