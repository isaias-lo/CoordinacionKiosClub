// Registrar auditorías en la planilla «Auditorias_KIOSCLUB».
//
// ── UN SOLO ENDPOINT, DOS MODOS, EL MISMO CÁLCULO ─────────────────────────────────────────────
//
// Igual que `/api/planilla-olas`: sin `confirmar` devuelve el plan y no escribe nada; con
// `confirmar: true` calcula el MISMO plan desde cero y lo escribe. El cálculo vive en
// `lib/registroAuditoria.ts`, que también usa el cargador de días pasados.
//
// ── A DIFERENCIA DE OLAS, ACÁ TODO SALE DEL SERVIDOR ──────────────────────────────────────────
//
// Olas recibe los movimientos de la pantalla porque el coordinador los corrige a mano antes de
// registrar. Acá no hay nada que corregir en pantalla: la auditoría es lo que dice Odoo, el picker
// es lo que quedó registrado en olas y el auditor sale de la cuenta. Que el cliente mandara algo
// solo abriría la puerta a que escribiera nombres que no son.

import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { verifyActor } from '@/lib/apiAuth';
import { fechaChile } from '@/lib/fechaChile';
import { SinPermisoEnAuditoria, correoDeServicio } from '@/lib/auditoriaSheet';
import { escribirPlan, leerDatos } from '@/lib/registroAuditoria';
import {
  armarPlan, diasDeLectura, filasVista, PRIMER_DIA_DEL_BOTON, type CuentaConNombre,
} from '@/features/picking/planilla/registroAuditoria';

/** Tope del rango: alcanza para ponerse al día de un mes y medio, y no deja pedir la historia entera. */
const MAX_DIAS = 62;

const sinPermiso = (e: SinPermisoEnAuditoria) =>
  `La planilla de auditoría está compartida solo para lectura. Hay que darle permiso de Editor a ` +
  `${e.correo} desde el botón «Compartir» del documento.`;

function dias(desde: string, hasta: string): number {
  return Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;
}

export async function POST(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  let body: { desde?: unknown; hasta?: unknown; confirmar?: unknown; reemplazar?: unknown };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: 'Cuerpo inválido' }, { status: 400 });
  }
  const desde = String(body.desde ?? '').trim();
  const hasta = String(body.hasta ?? desde).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || hasta < desde) {
    return NextResponse.json({ error: 'Rango de fechas inválido' }, { status: 400 });
  }
  // Lo anterior al primer día del botón se completa a mano: ver `PRIMER_DIA_DEL_BOTON`. Se corta
  // acá, en el servidor, y no solo en la pantalla: el registro escribe en TODA celda vacía del rango.
  if (desde < PRIMER_DIA_DEL_BOTON) {
    const d = PRIMER_DIA_DEL_BOTON.split('-').reverse().join('/');
    return NextResponse.json({ error: `El botón registra desde el ${d}. Lo anterior se completa a mano en la planilla.` }, { status: 400 });
  }
  if (dias(desde, hasta) > MAX_DIAS) {
    return NextResponse.json({ error: `El rango no puede pasar de ${MAX_DIAS} días` }, { status: 400 });
  }

  // `select('*')` y no la lista de columnas: si `nombre_auditoria` todavía no existiera en la base,
  // nombrarla tumbaría la consulta entera. Sin ella, los que la necesitan salen como aviso.
  const sb = supabaseServer();
  const { data: filas, error: eNombres } = await sb.from('picker_canonical_names').select('*');
  if (eNombres) {
    console.error('[planilla-auditoria] nombres', eNombres);
    return NextResponse.json({ error: 'No se pudieron leer los nombres' }, { status: 500 });
  }
  const cuentas: CuentaConNombre[] = (filas ?? []).map(f => ({
    key: String(f.key ?? ''),
    display_name: f.display_name ?? null,
    nombre_olas: f.nombre_olas ?? null,
    nombre_auditoria: f.nombre_auditoria ?? null,
  }));

  // Reemplazar una K que ya tenía otro nombre solo con el visto bueno explícito de la vista previa
  // (decisión del 04/12/2026). Sin `reemplazar`, esas celdas salen en `reemplazos` y no se tocan.
  const opciones = { reemplazar: body.reemplazar === true };

  let datos;
  try {
    datos = await leerDatos(desde, hasta, cuentas);
  } catch (e) {
    console.error('[planilla-auditoria] leer', e);
    return NextResponse.json({ error: 'No se pudo leer Odoo o la planilla de auditoría' }, { status: 502 });
  }
  // Los auditores corregidos en la Planilla («¿Quién auditó?»). Si no se pueden leer, el registro
  // sigue con lo de Odoo: es lo que pasaba antes de que existieran, no un dato inventado.
  // Se leen DESPUÉS de Odoo y desde el origen más antiguo de lo que entra: una apertura auditada
  // días después trae auditorías de días anteriores al rango (ver `delRegistro`), y su corrección
  // está guardada con el día de la celda, que es el del origen.
  const { data: corr, error: eCorr } = await sb.from('auditoria_correcciones')
    .select('fecha, cod, seccion, cuenta, persona')
    .gte('fecha', diasDeLectura(datos.auditorias, desde, hasta).desde).lte('fecha', hasta);
  if (eCorr) console.error('[planilla-auditoria] correcciones', eCorr);
  const correcciones = (eCorr ? [] : corr ?? []).map(c => ({
    fecha: String(c.fecha), cod: String(c.cod), seccion: c.seccion, cuenta: String(c.cuenta), persona: String(c.persona),
  }));
  datos = { ...datos, correcciones };
  const plan = armarPlan(datos, fechaChile(), opciones);
  const resumen = (p: typeof plan) => ({
    altas: p.altas, escrituras: p.escrituras, avisos: p.avisos, filas: filasVista(p, datos),
    reemplazos: p.reemplazos,
    cuenta: { auditorias: datos.auditorias.length, filasNuevas: p.altas.length,
              pickers: p.escrituras.filter(e => e.columna === 'J').length,
              auditores: p.escrituras.filter(e => e.columna === 'K').length },
  });

  if (body.confirmar !== true) {
    return NextResponse.json({ ok: true, modo: 'previo', desde, hasta, ...resumen(plan) });
  }

  try {
    const r = await escribirPlan(datos, plan, opciones);
    console.log(`[planilla-auditoria] ${actor.name} registró ${desde}→${hasta}: ` +
                `${r.celdasDocumentos} celdas en DOCUMENTOS, ${r.celdasMovimientos} en MOVIMIENTOS`);
    if (r.noCalzan.length) {
      return NextResponse.json({
        ok: false, motivo: 'no-calzan', desde, hasta, ...resumen(r.plan),
        error: `Se agregaron las filas a DOCUMENTOS_ODOO, pero MOVIMIENTOS no las muestra donde ` +
               `debía (filas ${r.noCalzan.join(', ')}). No se escribió ningún picker ni auditor: ` +
               'alguien pudo haber ordenado la hoja. Hay que revisarla antes de seguir.',
      }, { status: 409 });
    }
    return NextResponse.json({
      ok: true, modo: 'escrito', desde, hasta,
      celdas: { documentos: r.celdasDocumentos, movimientos: r.celdasMovimientos },
      ...resumen(r.plan),
    });
  } catch (e) {
    if (e instanceof SinPermisoEnAuditoria) {
      return NextResponse.json({ ok: false, motivo: 'sin-permiso', error: sinPermiso(e) }, { status: 403 });
    }
    console.error('[planilla-auditoria] escribir', e);
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo escribir' }, { status: 502 });
  }
}

/** GET — a quién hay que darle permiso de Editor. */
export async function GET(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  return NextResponse.json({ ok: true, cuenta: correoDeServicio() });
}
