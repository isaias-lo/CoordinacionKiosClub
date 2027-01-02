// GET /api/respaldo-productividad/cierre — el cierre nocturno: vuelve a copiar los últimos 3 días a
// «Productividad pickers · Respaldo».
//
// ── POR QUÉ (aprobado el 26/12/2026) ───────────────────────────────────────────────────────────
//
// El respaldo se copiaba una sola vez, al registrar el día en olas, y lo que se validaba después
// quedaba afuera: del 17 al 20/12/2026 faltaron 49 de 588 movimientos. Cada noche se vuelven a copiar
// hoy y los dos días anteriores, y en «Control» el día más viejo queda «Cerrado» (o «Revisar»).
//
// ── CÓMO ──────────────────────────────────────────────────────────────────────────────────────
//
// Lo llama el cron de Vercel con el secreto de cron (ver `vercel.json`), igual que el de Control
// Cruce. Pide Estadísticas a `/api/odoo` —que acepta ese secreto— con lo mismo que pide la Planilla
// (`detalle`, `conPacks`, `registroFresco`), así el respaldo y la pantalla no pueden decir cosas
// distintas, y escribe los tres días en una sola pasada por pestaña (`escribirRespaldo`).
//
// Un día que no se pudo calcular —Odoo apagado o caído— no se pasa a la escritura: lo que ya estaba
// escrito de ese día se queda. Un día sin movimientos (un domingo) no deja una fila vacía. Y un día con filas
// corregidas a mano se salta: sin nadie delante no hay a quién preguntarle si se pueden reemplazar.

import { NextRequest, NextResponse } from 'next/server';
import { fechaChile } from '@/lib/fechaChile';
import { SinPermisoEnRespaldo, completarPlanilla, diasCorregidosAMano, escribirRespaldo } from '@/lib/respaldoSheet';
import {
  armarRespaldo, diasDelCierre, juntarPestanas, registradoEl,
} from '@/features/picking/seguimiento/respaldoProductividad';
import { ultimosPorDia } from '@/features/picking/seguimiento/planillaFormulas';
import { leerDatosDeControl } from '../datosDeControl';
import { estadisticasDelDia } from '../estadisticasDelDia';

// Los tres días se piden a la vez (unos segundos cada uno) y se escriben de una pasada.
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  }

  const dias = diasDelCierre(fechaChile());
  const base = new URL(req.url).origin;
  const credenciales = { authorization: `Bearer ${secreto}` };

  let corregidos: Map<string, number>;
  try {
    corregidos = await diasCorregidosAMano(dias);
  } catch (e) {
    console.error('[respaldo-productividad/cierre] filas corregidas a mano', e);
    return NextResponse.json({ ok: false, dias, error: 'No se pudo revisar si hay filas corregidas a mano. No se escribió nada.' },
                             { status: 502 });
  }
  const resultados = await Promise.all(dias.map(dia => estadisticasDelDia(base, dia, credenciales)));
  const fallidos = dias.flatMap((dia, i) => {
    const r = resultados[i];
    return 'error' in r ? [{ dia, error: r.error }] : [];
  });
  // El primero es el más viejo: esta es su última copia.
  const listos = dias.flatMap((dia, i) => {
    const r = resultados[i];
    return !('error' in r) && r.pedidos.length > 0 && !corregidos.has(dia) ? [{ dia, datos: r, ultima: i === 0 }] : [];
  });
  if (fallidos.length > 0) console.error('[respaldo-productividad/cierre] días sin calcular', fallidos);
  if (listos.length === 0) return NextResponse.json({ ok: fallidos.length === 0, dias, escritos: [], fallidos, corregidos: [...corregidos.keys()] });

  const control = await leerDatosDeControl();
  const cuando = registradoEl(new Date());
  const filas = juntarPestanas(listos.map(x => armarRespaldo(x.dia, x.datos, cuando, { ...control, cierre: x.ultima })));

  try {
    const escritas = await escribirRespaldo(listos.map(x => x.dia), filas);
    // Las pestañas de fórmulas (la primera vez) y el último validado de los días especiales. Aparte:
    // si falla, los días ya quedaron copiados.
    const planilla = await completarPlanilla(ultimosPorDia(listos.map(x => [x.dia, x.datos.pedidos] as const)))
      .catch((e: unknown) => {
        console.error('[respaldo-productividad/cierre] pestañas de fórmulas', e);
        return { error: e instanceof Error ? e.message : 'No se pudieron completar las pestañas de fórmulas' };
      });
    return NextResponse.json({ ok: fallidos.length === 0, dias, escritos: listos.map(x => x.dia), fallidos,
                               corregidos: [...corregidos.keys()], escritas, planilla });
  } catch (e) {
    const motivo = e instanceof SinPermisoEnRespaldo ? 'sin-permiso' : undefined;
    console.error('[respaldo-productividad/cierre]', e);
    return NextResponse.json({ ok: false, dias, fallidos, motivo,
                               error: e instanceof Error ? e.message : 'No se pudo escribir el respaldo' },
                             { status: motivo ? 403 : 500 });
  }
}
