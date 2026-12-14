import { NextRequest, NextResponse } from 'next/server';
import { verifyRuta } from '@/lib/apiAuth';
import { construirInformeKm, escribirInformeKm } from '@/lib/informeKmServer';
import { FaltaGps } from '@/features/despacho/registros/utils/escrituraInformeKm';
import { fechaChile } from '@/lib/fechaChile';

// Informe de KM de los camiones propios (pestaña Registros de Despacho).
//   GET  arma los viajes desde CONTROL DESPACHO, sin escribir nada.
//   POST pone al día la planilla del informe hasta ayer (o hasta `hasta`, si es anterior).
//
// Lo puede pedir quien puede abrir /despacho/informes: muestra costos, así que no basta con tener
// sesión (el middleware no protege `api/`).

/** Lee una hoja entera y dos tablas; con la tolerancia de siempre para Google. */
export const maxDuration = 60;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  if (!await verifyRuta(request, '/despacho/informes')) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  const desde = request.nextUrl.searchParams.get('desde') ?? '';
  const hasta = request.nextUrl.searchParams.get('hasta') ?? '';
  // Los dos topes son obligatorios: CONTROL DESPACHO tiene filas con fechas imposibles (2099).
  if (!ISO.test(desde) || !ISO.test(hasta) || desde > hasta) {
    return NextResponse.json({ error: 'Rango inválido: desde y hasta en YYYY-MM-DD' }, { status: 400 });
  }
  try {
    return NextResponse.json(await construirInformeKm(desde, hasta));
  } catch (err) {
    console.error('[informe-km]', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Error armando el informe' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!await verifyRuta(request, '/despacho/informes')) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  let body: { hasta?: string } = {};
  try { body = await request.json() as typeof body; } catch { /* sin cuerpo: el tope por defecto */ }
  // Se escribe solo hasta un día que ya no va a cambiar, porque lo escrito no se vuelve a escribir
  // (se agregan fechas POSTERIORES a la última de la planilla). Y un día tarda en cerrarse: la
  // 2ª vuelta se registra bajo la fecha de ORIGEN pero al día hábil siguiente (la del sábado 12/12
  // entró el lunes 14/12). Por eso el tope por defecto es hace 3 días, que cubre un fin de semana;
  // quien quiera puede pedir hasta ayer, nunca hoy.
  const ayer = fechaChile(-1);
  const hasta = typeof body.hasta === 'string' && ISO.test(body.hasta)
    ? (body.hasta <= ayer ? body.hasta : ayer)
    : fechaChile(-3);
  try {
    return NextResponse.json(await escribirInformeKm(hasta));
  } catch (err) {
    if (err instanceof FaltaGps) return NextResponse.json({ error: err.message }, { status: 409 });
    console.error('[informe-km] escribir', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Error escribiendo la planilla' }, { status: 500 });
  }
}
