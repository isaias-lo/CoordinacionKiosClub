// Copia el ranking de bono a Google Sheets.
//
//   POST — desde la pantalla (botón «Copiar a Sheets»), cualquier persona con sesión.
//   GET  — Vercel Cron, todas las noches (ver vercel.json). Exige `CRON_SECRET`: sin él no corre.
//
// Lee por el mismo sitio que la pantalla (`leerDatosBono`) y arma las pestañas con
// `rankingBonoSheet.ts`, así la planilla dice exactamente lo que dice Actividad › Ranking bono.

import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/apiAuth';
import { supabaseServer } from '@/lib/supabaseServer';
import { fmtFechaHoraChile } from '@/lib/fechaChile';
import { INICIO_DATOS, leerDatosBono } from '@/lib/rankingBonoDatos';
import {
  CLAVE_SHEET_BONO, CLAVE_SHEET_BONO_ULTIMA, SinPermisoEnPlanillaBono, escribirPlanillaBono, urlDePlanilla,
} from '@/lib/rankingBonoSheet';
import { analizarBono } from '@/features/despacho/actividad/utils/rankingBono';
import { idDePlanilla, pestanasBono } from '@/features/despacho/actividad/utils/rankingBonoSheet';

export const maxDuration = 60;

async function copiar(): Promise<NextResponse> {
  const datos = await leerDatosBono([CLAVE_SHEET_BONO]);
  const id = idDePlanilla(datos.config[CLAVE_SHEET_BONO]);
  if (!id) {
    return NextResponse.json({ ok: false, motivo: 'sin-planilla', error: 'Todavía no se eligió la planilla del bono.' }, { status: 409 });
  }
  const { unidades, registros } = analizarBono(datos.filas);
  const nombres: Record<string, string> = {};
  const cuenta: Record<string, number> = {};
  for (const u of unidades) { nombres[u.actorId] = u.actorName; cuenta[u.actorId] = (cuenta[u.actorId] ?? 0) + 1; }
  const candidatos = Object.keys(nombres).map(k => ({ id: k, nombre: nombres[k], unidades: cuenta[k] }));
  const ahora = new Date();

  try {
    const pestanas = await escribirPlanillaBono(id, pestanasBono({
      unidades, registros, participantes: datos.participantes, candidatos,
      copiadoEl: fmtFechaHoraChile(ahora), desde: INICIO_DATOS, hasta: datos.hoy,
    }));
    const { error } = await supabaseServer().from('config_despacho').upsert(
      { clave: CLAVE_SHEET_BONO_ULTIMA, valor: ahora.toISOString(), updated_at: ahora.toISOString() },
      { onConflict: 'clave' },
    );
    // La copia ya se hizo: que no se pueda anotar la hora no la deshace, pero se dice.
    if (error) console.error('[ranking/sheets] no se anotó la hora de la copia:', error.message);
    return NextResponse.json({ ok: true, url: urlDePlanilla(id), pestanas, ultima: ahora.toISOString() });
  } catch (e) {
    if (e instanceof SinPermisoEnPlanillaBono) {
      return NextResponse.json({ ok: false, motivo: 'sin-permiso', error: e.message, correo: e.correo }, { status: 403 });
    }
    console.error('[ranking/sheets]', e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : 'No se pudo copiar' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!await verifyAuth(request)) return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  try { return await copiar(); }
  catch (e) { return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 }); }
}

export async function GET(request: NextRequest) {
  // Sin secreto configurado NO se corre: una ruta fuera del middleware que escribe en Google no
  // puede quedar abierta por olvido.
  const secreto = process.env.CRON_SECRET;
  if (!secreto || request.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  }
  try { return await copiar(); }
  catch (e) { return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 }); }
}
