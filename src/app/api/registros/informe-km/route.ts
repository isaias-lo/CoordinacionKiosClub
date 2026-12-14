import { NextRequest, NextResponse } from 'next/server';
import { verifyRuta } from '@/lib/apiAuth';
import { construirInformeKm } from '@/lib/informeKmServer';

// Informe de KM de los camiones propios (pestaña Registros de Despacho). Solo lectura: arma los
// viajes desde CONTROL DESPACHO y no escribe en ninguna planilla.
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
