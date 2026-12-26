import { NextRequest, NextResponse } from 'next/server';
import { verifyPersona } from '@/lib/apiAuth';
import { copiarAHojaDespues } from '@/lib/mantencionHoja';
import { supabaseServer } from '@/lib/supabaseServer';
import { fechaChile } from '@/lib/fechaChile';
import { anotarEventos, enTandas, tiendasDe } from '@/lib/mantencionServer';
import { comentariosDe, fotosDe, piezasDe } from '@/lib/mantencionCarga';
import { cargarRutas, tecnicosDisponibles, ubicacionesDe } from '@/lib/mantencionRutas';
import { esTecnico, veTodo } from '@/features/mantencion/utils/permisoMantencion';
import { rangoDeRutas } from '@/features/mantencion/utils/filasRuta';
import {
  PublicarRutaSchema, efectoDePublicar, motivoParaNoPublicar, type TiendaParaRuta,
} from '@/features/mantencion/utils/rutas';
import { COLUMNAS_SOLICITUD, solicitudDeFila, type FilaSolicitud } from '@/features/mantencion/utils/filas';
import type { SolicitudMant } from '@/features/mantencion/tipos';

/**
 * /api/mantencion/rutas (Fase 2, mockup aprobado el 11/12/2026)
 *
 *   GET  ?desde=&hasta=   Mantención: todas las rutas del rango, con la descripción de cada trabajo
 *                         (el panel solo trae las 300 solicitudes más recientes). Técnico: solo las suyas, y además
 *                         las solicitudes de sus trabajos (descripción, fotos, notas de Jesús),
 *                         porque el técnico no puede leer `/solicitudes` (no tiene tiendas).
 *   POST                  Mantención publica una ruta. Ver `rutas.ts` para las reglas.
 */
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const todo = veTodo(persona.role);
  if (!todo && !esTecnico(persona.role)) return NextResponse.json({ error: 'Las rutas son de Mantención' }, { status: 403 });

  const p = request.nextUrl.searchParams;
  const { desde, hasta } = rangoDeRutas(p.get('desde'), p.get('hasta'), fechaChile());
  try {
    const sb = supabaseServer();
    const rutas = await cargarRutas(sb, { desde, hasta, tecnicoId: todo ? undefined : persona.id });
    const ids = [...new Set(rutas.flatMap(r => r.paradas.flatMap(x => x.trabajos.map(t => t.solicitudId))))];
    if (todo) return NextResponse.json({ rutas, desde, hasta, descripciones: await descripcionesDe(sb, ids) });

    // El técnico ve además el teléfono de Mantención («☎ Jesús», tablero 15). Si la lectura falla,
    // la ruta igual se muestra: sin ese botón, no sin ruta.
    const { data: config } = await sb.from('mant_config').select('telefono_mantencion').eq('id', 1).maybeSingle();
    return NextResponse.json({
      rutas, desde, hasta, solicitudes: await solicitudesCompletas(sb, ids),
      telefonoMantencion: (config as { telefono_mantencion: string | null } | null)?.telefono_mantencion ?? null,
    });
  } catch (err) {
    console.error('[mantencion/rutas GET]', err);
    return NextResponse.json({ error: 'No se pudieron cargar las rutas' }, { status: 500 });
  }
}

async function descripcionesDe(sb: ReturnType<typeof supabaseServer>, ids: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const tanda of enTandas(ids)) {
    const { data, error } = await sb.from('mant_solicitudes').select('id, descripcion').in('id', tanda);
    if (error) throw new Error(`mant_solicitudes: ${error.message}`);
    for (const f of (data ?? []) as Array<{ id: string; descripcion: string }>) out[f.id] = f.descripcion;
  }
  return out;
}

async function solicitudesCompletas(sb: ReturnType<typeof supabaseServer>, ids: string[]): Promise<SolicitudMant[]> {
  if (!ids.length) return [];
  const filas: FilaSolicitud[] = [];
  for (const tanda of enTandas(ids)) {
    const { data, error } = await sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD).in('id', tanda);
    if (error) throw new Error(`mant_solicitudes: ${error.message}`);
    filas.push(...((data ?? []) as unknown as FilaSolicitud[]));
  }
  const [fotos, comentarios, piezas, lugares] = await Promise.all([
    fotosDe(sb, ids), comentariosDe(sb, ids), piezasDe(sb, ids), ubicacionesDe(sb, filas.map(f => f.codigo_tienda)),
  ]);
  return filas.map(f => solicitudDeFila(f, {
    nombreTienda: lugares.get(f.codigo_tienda.toUpperCase())?.nombre,
    fotos: fotos.get(f.id) ?? [], comentarios: comentarios.get(f.id) ?? [], piezas: piezas.get(f.id) ?? [],
  }));
}

export async function POST(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'Solo Mantención publica rutas' }, { status: 403 });

  const r = PublicarRutaSchema.safeParse(await request.json().catch(() => null));
  if (!r.success) return NextResponse.json({ error: r.error.issues[0]?.message ?? 'Ruta inválida' }, { status: 400 });
  const ruta = r.data;
  const solicitudIds = ruta.paradas.flatMap(x => x.solicitudIds);

  const sb = supabaseServer();
  let rutaId: string | null = null;
  try {
    // ── Validar contra la base ──
    const tecnicos = new Map((await tecnicosDisponibles(sb)).map(t => [t.id, t.nombre]));
    const desconocido = ruta.tecnicoIds.find(id => !tecnicos.has(id));
    if (desconocido) return NextResponse.json({ error: 'Uno de los técnicos no tiene cuenta de técnico' }, { status: 409 });

    const { data: filasSol, error: solErr } = await sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD).in('id', solicitudIds);
    if (solErr) throw new Error(`mant_solicitudes: ${solErr.message}`);
    const solicitudes = new Map(((filasSol ?? []) as unknown as FilaSolicitud[]).map(f => [f.id, solicitudDeFila(f)]));

    const codigos = ruta.paradas.map(x => x.codigoTienda.toUpperCase());
    const zonas = new Map((await tiendasDe(sb, persona)).map(t => [t.codigo.toUpperCase(), t]));
    const ubicaciones = await ubicacionesDe(sb, codigos);
    const tiendas = new Map<string, TiendaParaRuta>();
    for (const c of codigos) {
      const t = zonas.get(c);
      const u = ubicaciones.get(c);
      if (t) tiendas.set(c, { codigo: t.codigo, zona: t.zona, lat: u?.lat ?? null, lon: u?.lon ?? null });
    }

    const motivo = motivoParaNoPublicar(ruta, solicitudes, tiendas, fechaChile());
    if (motivo) return NextResponse.json({ error: motivo }, { status: 409 });

    // ── Escribir. Sin transacciones en PostgREST: si algo falla, se borra la ruta (las paradas y
    //    los trabajos caen en cascada) y lo que alcanzó a cambiar en las solicitudes se devuelve. ──
    const { data: nueva, error: rErr } = await sb.from('mant_rutas').insert({
      fecha: ruta.fecha, tecnico_ids: ruta.tecnicoIds, tecnico_nombres: ruta.tecnicoIds.map(id => tecnicos.get(id)!),
      creada_por: persona.id, creada_por_nombre: persona.name,
    }).select('id').single();
    if (rErr || !nueva) throw new Error(`insert mant_rutas: ${rErr?.message}`);
    rutaId = (nueva as { id: string }).id;

    const { data: paradas, error: pErr } = await sb.from('mant_paradas').insert(ruta.paradas.map((x, i) => ({
      ruta_id: rutaId, orden: i + 1, codigo_tienda: tiendas.get(x.codigoTienda.toUpperCase())!.codigo,
    }))).select('id, orden');
    if (pErr || !paradas) throw new Error(`insert mant_paradas: ${pErr?.message}`);
    const paradaDe = new Map((paradas as Array<{ id: number; orden: number }>).map(x => [x.orden, x.id]));

    const { error: tErr } = await sb.from('mant_trabajos').insert(ruta.paradas.flatMap((x, i) =>
      x.solicitudIds.map(sid => ({ parada_id: paradaDe.get(i + 1), solicitud_id: sid }))));
    if (tErr) {
      // El índice único parcial: alguien la puso en otra ruta mientras tanto.
      if ((tErr as { code?: string }).code === '23505') {
        await borrarRuta(sb, rutaId);
        return NextResponse.json({ error: 'Uno de los trabajos ya está en otra ruta. Vuelve a cargar.' }, { status: 409 });
      }
      throw new Error(`insert mant_trabajos: ${tErr.message}`);
    }

    // Una sola sentencia por estado de origen: si otra pantalla la cambió entre medio, no se pisa.
    const cambiadas: string[] = [];
    for (const estado of ['pendiente', 'no_resuelta'] as const) {
      const ids = solicitudIds.filter(id => solicitudes.get(id)?.estado === estado);
      if (!ids.length) continue;
      const { data: upd, error: uErr } = await sb.from('mant_solicitudes').update({ estado: 'programada' })
        .in('id', ids).eq('estado', estado).select('id');
      if (uErr) throw new Error(`update mant_solicitudes: ${uErr.message}`);
      cambiadas.push(...((upd ?? []) as Array<{ id: string }>).map(x => x.id));
    }
    if (cambiadas.length !== solicitudIds.length) {
      await devolverEstados(sb, cambiadas, solicitudes);
      await borrarRuta(sb, rutaId);
      return NextResponse.json({ error: 'Una solicitud cambió mientras armabas la ruta. Vuelve a cargar.' }, { status: 409 });
    }

    for (const id of solicitudIds) {
      const s = solicitudes.get(id)!;
      await anotarEventos(sb, persona, id, [...efectoDePublicar(s).eventos, { campo: 'ruta', anterior: null, nuevo: `${ruta.fecha} · ${rutaId}` }]);
    }
    copiarAHojaDespues('publicar ruta');
    return NextResponse.json({ id: rutaId });
  } catch (err) {
    console.error('[mantencion/rutas POST]', err);
    if (rutaId) await borrarRuta(sb, rutaId);
    return NextResponse.json({ error: 'No se pudo publicar la ruta' }, { status: 500 });
  }
}

async function borrarRuta(sb: ReturnType<typeof supabaseServer>, id: string) {
  const { error } = await sb.from('mant_rutas').delete().eq('id', id);
  if (error) console.error('[mantencion/rutas] no se pudo deshacer la ruta', id, error.message);
}

async function devolverEstados(sb: ReturnType<typeof supabaseServer>, ids: string[], antes: Map<string, SolicitudMant>) {
  for (const id of ids) {
    const { error } = await sb.from('mant_solicitudes').update({ estado: antes.get(id)?.estado ?? 'pendiente' })
      .eq('id', id).eq('estado', 'programada');
    if (error) console.error('[mantencion/rutas] no se pudo devolver el estado de', id, error.message);
  }
}
