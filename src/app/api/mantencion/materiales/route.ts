import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyPersona } from '@/lib/apiAuth';
import { copiarAHojaDespues } from '@/lib/mantencionHoja';
import { supabaseServer } from '@/lib/supabaseServer';
import { anotarEventos, enTandas } from '@/lib/mantencionServer';
import { ubicacionesDe } from '@/lib/mantencionRutas';
import { veTodo } from '@/features/mantencion/utils/permisoMantencion';
import { ESTADOS_MATERIAL, efectoDeMaterialQueLlego, type EstadoMaterial } from '@/features/mantencion/utils/rutas';
import { COLUMNAS_MATERIAL, materialDeFila, type FilaMaterial } from '@/features/mantencion/utils/filasRuta';
import { fechasDeEstadoMaterial } from '@/features/mantencion/utils/cierres';
import { COLUMNAS_SOLICITUD, solicitudDeFila, type FilaSolicitud } from '@/features/mantencion/utils/filas';

/**
 * /api/mantencion/materiales (Fase 2, tablero 10 «Materiales»)
 *
 *   GET     lo que falta (por pedir o pedido) y lo que llegó en los últimos 30 días.
 *   PATCH   { id, estado }: Por pedir → Pedido → Llegó. Al llegar todo lo de una solicitud que
 *           esperaba por material, sale de la espera y vuelve al Tablero (ver `rutas.ts`).
 */
export const dynamic = 'force-dynamic';

const DIAS_LLEGADOS = 30;
const MAX_MATERIALES = 500;

export async function GET(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'Los materiales los ve Mantención' }, { status: 403 });

  try {
    const sb = supabaseServer();
    const desde = new Date(Date.now() - DIAS_LLEGADOS * 86_400_000).toISOString();
    const { data, error } = await sb.from('mant_materiales').select(COLUMNAS_MATERIAL)
      .eq('tipo', 'falta').or(`estado.neq.llego,updated_at.gte.${desde}`)
      .order('created_at', { ascending: false }).limit(MAX_MATERIALES);
    if (error) throw new Error(`mant_materiales: ${error.message}`);
    const materiales = ((data ?? []) as FilaMaterial[]).map(materialDeFila);

    const ids = [...new Set(materiales.map(m => m.solicitudId))];
    const filas: FilaSolicitud[] = [];
    for (const tanda of enTandas(ids)) {
      const { data: s, error: sErr } = await sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD).in('id', tanda);
      if (sErr) throw new Error(`mant_solicitudes: ${sErr.message}`);
      filas.push(...((s ?? []) as unknown as FilaSolicitud[]));
    }
    const lugares = await ubicacionesDe(sb, filas.map(f => f.codigo_tienda));
    const solicitudes = filas.map(f => ({
      id: f.id, codigoTienda: f.codigo_tienda, descripcion: f.descripcion,
      nombreTienda: lugares.get(f.codigo_tienda.toUpperCase())?.nombre ?? f.codigo_tienda,
    }));
    return NextResponse.json({ materiales, solicitudes });
  } catch (err) {
    console.error('[mantencion/materiales GET]', err);
    return NextResponse.json({ error: 'No se pudieron cargar los materiales' }, { status: 500 });
  }
}

const CambioSchema = z.object({ id: z.number().int().positive(), estado: z.enum(ESTADOS_MATERIAL) });

export async function PATCH(request: NextRequest) {
  const persona = await verifyPersona(request);
  if (!persona) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!veTodo(persona.role)) return NextResponse.json({ error: 'Los materiales los ve Mantención' }, { status: 403 });
  const r = CambioSchema.safeParse(await request.json().catch(() => null));
  if (!r.success) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });
  const { id, estado } = r.data;

  try {
    const sb = supabaseServer();
    const { data: fila, error } = await sb.from('mant_materiales').select(COLUMNAS_MATERIAL).eq('id', id).maybeSingle();
    if (error) throw new Error(`mant_materiales: ${error.message}`);
    if (!fila) return NextResponse.json({ error: 'El material no existe' }, { status: 404 });
    const crudo = fila as FilaMaterial;
    const m = materialDeFila(crudo);
    if (m.tipo !== 'falta') return NextResponse.json({ error: 'Ese material es de los usados: no se pide' }, { status: 409 });
    if (m.estado === estado) return NextResponse.json({ ok: true });

    const { error: uErr } = await sb.from('mant_materiales')
      .update({
        estado, actualizado_por_nombre: persona.name,
        // «Fecha de pedido» y «Fecha de recepción» de la hoja (ver `fechasDeEstadoMaterial`).
        ...fechasDeEstadoMaterial(estado, { pedidoEn: crudo.pedido_en ?? null, llegoEn: crudo.llego_en ?? null }),
      }).eq('id', id);
    if (uErr) throw new Error(`update mant_materiales: ${uErr.message}`);

    if (estado === 'llego') {
      const [{ data: otros, error: oErr }, { data: filaSol, error: sErr }] = await Promise.all([
        sb.from('mant_materiales').select('id, estado').eq('solicitud_id', m.solicitudId).eq('tipo', 'falta'),
        sb.from('mant_solicitudes').select(COLUMNAS_SOLICITUD).eq('id', m.solicitudId).maybeSingle(),
      ]);
      if (oErr || sErr || !filaSol) throw new Error(`al revisar la espera: ${oErr?.message ?? sErr?.message ?? 'sin solicitud'}`);
      const solicitud = solicitudDeFila(filaSol as unknown as FilaSolicitud);
      const e = efectoDeMaterialQueLlego(solicitud, (otros ?? []) as Array<{ id: number; estado: EstadoMaterial }>, id);
      if (e) {
        const { error: eErr } = await sb.from('mant_solicitudes').update(e.cambios).eq('id', solicitud.id).eq('espera_motivo', 'material');
        if (eErr) throw new Error(`quitar espera: ${eErr.message}`);
        await anotarEventos(sb, persona, solicitud.id, e.eventos);
        copiarAHojaDespues('llegó el material');
      }
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[mantencion/materiales PATCH]', err);
    return NextResponse.json({ error: 'No se pudo guardar' }, { status: 500 });
  }
}
