// Registrar el día de la planilla en la hoja PICKING de «Abastecimiento por Olas».
//
// ── UN SOLO ENDPOINT, DOS MODOS, EL MISMO CÁLCULO ─────────────────────────────────────────────
//
// Sin `confirmar`, devuelve el plan y no escribe nada: es la vista previa. Con `confirmar: true`,
// calcula el MISMO plan y lo escribe. No son dos caminos: es uno, y el preview muestra
// literalmente las celdas que se van a escribir. Un preview calculado aparte terminaría, tarde o
// temprano, prometiendo una cosa y escribiendo otra.
//
// ── POR QUÉ LOS MOVIMIENTOS LLEGAN DEL CLIENTE ────────────────────────────────────────────────
//
// La pantalla ya los tiene: pidió el día a Odoo, tradujo las cuentas con `picker_canonical_names`
// y aplicó las correcciones a mano. Rehacer esa cadena acá sería una segunda copia que puede
// divergir, y entonces se registraría algo distinto de lo que el coordinador está mirando.
//
// Lo que el cliente NO decide es el nombre que se escribe: eso sale de `nombre_olas` en la base,
// acá en el servidor. El cliente manda quién hizo qué; el servidor resuelve con qué nombre se
// escribe eso en esa planilla, que es de lo que depende el bono.
//
// ── LO QUE SE ESCRIBE ES DOS COLUMNAS ─────────────────────────────────────────────────────────
//
// F (Pistolero) y S (Usuario), y solo dentro del bloque del día. `escribirCeldas` lo vuelve a
// verificar antes de llamar a la API. El porqué está en `registroOlas.ts`.

import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { verifyActor } from '@/lib/apiAuth';
import {
  BloqueNoEncontrado, SinPermisoDeEscritura, correoDeServicio, crearBloqueDia, escribirCeldas,
  leerBloqueDia, leerColaHoja, leerNombresDelBono, resumenPorDia,
} from '@/lib/olasSheet';
import { avisosFueraDelBono, nombresParaElBono } from '@/features/picking/planilla/nombresDelBono';
import { nombresParaOlas, planRegistro, type LineaCongelados } from '@/features/picking/planilla/registroOlas';
import { colorAlternado, describirEsqueleto, filasEsqueleto }
  from '@/features/picking/planilla/esqueletoOlas';
import { SECCIONES, type MovimientoPlanilla, type SeccionPlanilla }
  from '@/features/picking/planilla/armarPlanilla';

const ES_SECCION = new Set<string>(SECCIONES);

/** El mismo texto para los dos caminos que pueden chocar con la falta de permiso. */
const sinPermiso = (e: SinPermisoDeEscritura) =>
  `La planilla de olas está compartida solo para lectura. Hay que darle permiso de Editor a ` +
  `${e.correo} desde el botón «Compartir» del documento.`;

interface MovimientoEntrante {
  cod?: unknown; seccion?: unknown; picker?: unknown; cuenta?: unknown;
  registros?: unknown; estado?: unknown;
}

/** Deja pasar solo lo que el plan necesita, con los tipos correctos. */
function saneado(crudos: unknown): MovimientoPlanilla[] {
  if (!Array.isArray(crudos)) return [];
  const out: MovimientoPlanilla[] = [];
  for (const m of crudos as MovimientoEntrante[]) {
    const seccion = String(m?.seccion ?? '');
    if (!ES_SECCION.has(seccion)) continue;
    const cod = String(m?.cod ?? '').trim();
    if (!cod) continue;
    out.push({
      cod,
      seccion: seccion as SeccionPlanilla,
      registros: Number(m?.registros ?? 0) || 0,
      picker: String(m?.picker ?? ''),
      cuenta: m?.cuenta == null ? undefined : String(m.cuenta),
      asignadoEn: null, validadoEn: null,
      estado: String(m?.estado ?? ''),
    });
  }
  return out;
}

/**
 * Lo de la vista Congelados (30/12/2026): quién, con qué cuenta y cuántas líneas. Lo que no trae persona no sirve.
 * Como los movimientos, se registra lo que la pantalla muestra; el nombre que va en F lo decide el servidor.
 */
function congeladosSaneados(crudos: unknown): LineaCongelados[] {
  if (!Array.isArray(crudos)) return [];
  const out: LineaCongelados[] = [];
  for (const c of crudos as Array<Record<string, unknown> | null>) {
    const persona = String(c?.persona ?? '').trim();
    if (!persona) continue;
    out.push({
      persona,
      cuenta: String(c?.cuenta ?? '').trim(),
      registros: Number(c?.registros ?? 0) || 0,
      estado: String(c?.estado ?? ''),
    });
  }
  return out;
}

export async function POST(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  let body: { fecha?: unknown; movimientos?: unknown; confirmar?: unknown;
              crear?: unknown; cods?: unknown; congelados?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Cuerpo inválido' }, { status: 400 });
  }

  const fecha = String(body.fecha ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 });
  }
  const movimientos = saneado(body.movimientos);
  if (movimientos.length === 0) {
    return NextResponse.json({ error: 'No llegó ningún movimiento del día' }, { status: 400 });
  }

  // El nombre con que cada persona se escribe EN ESA PLANILLA. Sale de la base, nunca del
  // cliente: es lo que decide a quién le suma el bono.
  const sb = supabaseServer();
  const { data: nombres, error: eNombres } = await sb
    .from('picker_canonical_names')
    .select('display_name, nombre_olas');
  if (eNombres) {
    console.error('[planilla-olas] nombres', eNombres);
    return NextResponse.json({ error: 'No se pudieron leer los nombres' }, { status: 500 });
  }
  // La gente de «Pickers y apoyos» —apoyos y equipo sin cuenta propia— va con su nombre: ver
  // `nombresParaOlas`. Si la tabla no se puede leer, el registro sigue igual: esos nombres salen como
  // «sin nombre para esta planilla», que es un aviso a la vista y no una fila mal escrita.
  const { data: personas, error: ePersonas } = await sb
    .from('personas_picking')
    .select('nombre, apoyo, activo');
  if (ePersonas) console.error('[planilla-olas] personas', ePersonas);
  // Y con el texto EXACTO de la fila del bono, espacios incluidos: el bono suma por ese texto y un
  // espacio de diferencia lo deja en cero (ver `nombresDelBono.ts`). Si la hoja del bono no se puede
  // leer, se registra con el nuestro, como antes. Los apoyos no están en el bono a propósito.
  let delBono: string[] = [];
  try { delBono = await leerNombresDelBono(); } catch (e) { console.error('[planilla-olas] nombres del bono', e); }
  const apoyos = new Set((ePersonas ? [] : personas ?? [])
    .filter(p => p.apoyo === true && p.activo !== false).map(p => String(p.nombre ?? '').trim()));
  const { porPersona, fuera } = nombresParaElBono(
    nombresParaOlas(nombres ?? [], ePersonas ? [] : personas ?? []), delBono, apoyos);

  // Las tiendas del día, en el orden del calendario: es lo que haría falta para armar el bloque
  // si todavía no existe.
  const cods = Array.isArray(body.cods)
    ? (body.cods as unknown[]).filter((c): c is string => typeof c === 'string' && !!c.trim())
    : [];

  let bloque;
  try {
    bloque = await leerBloqueDia(fecha);
  } catch (e) {
    if (!(e instanceof BloqueNoEncontrado)) {
      console.error('[planilla-olas] leer', e);
      return NextResponse.json({ error: 'No se pudo leer la planilla de olas' }, { status: 502 });
    }

    // ── El día no está en la hoja ──
    //
    // Hasta el 06/11/2026 una persona precargaba el esqueleto y acá solo se avisaba. Desde que
    // eso dejó de hacerse, el sistema lo arma. Se crea SOLO si el día no existe: buscarlo
    // primero es lo que impide duplicarlo, y un día duplicado no daría error —el XLOOKUP del
    // bono se queda con la primera coincidencia— daría un número mal.
    const esqueleto = cods.length ? filasEsqueleto(cods, movimientos, fecha) : [];
    if (body.crear !== true || esqueleto.length === 0) {
      return NextResponse.json({
        ok: false, motivo: 'sin-bloque',
        puedeCrear: esqueleto.length > 0,
        aCrear: esqueleto.length ? describirEsqueleto(esqueleto) : null,
        error: `No encontré filas con fecha ${fecha} en la hoja PICKING de «Abastecimiento por Olas». ` +
               (e.cercanas.length
                 ? `Las últimas fechas que sí tiene son: ${e.cercanas.join(', ')}. `
                 : ''),
      }, { status: 409 });
    }

    try {
      const cola = await leerColaHoja();
      const color = colorAlternado(cola.colorAnterior);
      const creado = await crearBloqueDia(fecha, esqueleto, color, cola);
      console.log(`[planilla-olas] ${actor.name} creó ${fecha}: filas ${creado.desde}-${creado.hasta}`);
      // Se vuelve a LEER lo recién creado en vez de darlo por hecho: lo que se rellena después
      // tiene que salir de la hoja, no de lo que creímos escribir.
      bloque = await leerBloqueDia(fecha);
    } catch (e2) {
      if (e2 instanceof SinPermisoDeEscritura) {
        return NextResponse.json({ ok: false, motivo: 'sin-permiso', error: sinPermiso(e2) }, { status: 403 });
      }
      console.error('[planilla-olas] crear', e2);
      return NextResponse.json({ error: 'No se pudo crear el día en la planilla de olas' }, { status: 502 });
    }
  }

  const base = planRegistro(movimientos, bloque.filas, porPersona, congeladosSaneados(body.congelados));
  const plan = { ...base, avisos: [...base.avisos, ...avisosFueraDelBono(base.escrituras, fuera)] };

  // Sin confirmar: la vista previa. No se escribe nada.
  if (body.confirmar !== true) {
    return NextResponse.json({
      ok: true, modo: 'previo', fecha,
      bloque: { desde: bloque.desde, hasta: bloque.hasta, filas: bloque.filas.length },
      ...plan,
    });
  }

  try {
    const celdas = await escribirCeldas(plan.escrituras);
    console.log(`[planilla-olas] ${actor.name} registró ${fecha}: ${celdas} celdas`);
    return NextResponse.json({
      ok: true, modo: 'escrito', fecha, celdas,
      bloque: { desde: bloque.desde, hasta: bloque.hasta, filas: bloque.filas.length },
      ...plan,
    });
  } catch (e) {
    if (e instanceof SinPermisoDeEscritura) {
      return NextResponse.json({ ok: false, motivo: 'sin-permiso', error: sinPermiso(e) }, { status: 403 });
    }
    console.error('[planilla-olas] escribir', e);
    return NextResponse.json({ error: 'No se pudo escribir en la planilla de olas' }, { status: 502 });
  }
}

/**
 * GET — a quién hay que darle permiso, y con `?resumen=` qué tiene la hoja de cada día.
 *
 * El modo `resumen` alimenta el aviso de días sin registrar: devuelve, por cada fecha pedida,
 * cuántas filas tiene en la hoja y cuántas llevan nombre. Un día que no está NO sale en la
 * respuesta — «no está» y «está vacío» son cosas distintas y quien llama las distingue.
 *
 * Va en el GET que ya existía y no en una ruta nueva por lo mismo de siempre: es el mismo
 * recurso visto de otra forma, y una ruta más es una ruta más que mantener.
 */
export async function GET(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const pedido = request.nextUrl.searchParams.get('resumen');
  if (pedido) {
    // Tope de 31: el aviso mira los últimos días hábiles, no la historia. Sin tope, una URL
    // armada a mano podría pedir mil fechas y hacer el trabajo de agrupar mil veces.
    const fechas = pedido.split(',').map(f => f.trim())
      .filter(f => /^\d{4}-\d{2}-\d{2}$/.test(f)).slice(0, 31);
    if (fechas.length === 0) return NextResponse.json({ ok: true, dias: [] });
    try {
      return NextResponse.json({ ok: true, dias: await resumenPorDia(fechas) });
    } catch (e) {
      console.error('[planilla-olas:resumen]', e);
      return NextResponse.json({ error: 'No se pudo leer la planilla de olas' }, { status: 502 });
    }
  }

  return NextResponse.json({ ok: true, cuenta: correoDeServicio() });
}
