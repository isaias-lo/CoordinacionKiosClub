import { NextRequest, NextResponse } from 'next/server';
import { hayServiceRole } from '@/lib/supabaseServer';
import { verifyAuth } from '@/lib/apiAuth';
import { fechaChile } from '@/lib/fechaChile';
import { INICIO_DATOS, leerDatosBono } from '@/lib/rankingBonoDatos';
import { CLAVE_SHEET_BONO, CLAVE_SHEET_BONO_ULTIMA, correoDeServicioGoogle } from '@/lib/rankingBonoSheet';
import {
  analizarBono, finDeMes, historicoMensual, rangoDePeriodo, rankingDe,
  type FilaBono, type Periodo, type RegistroBono,
} from '@/features/despacho/actividad/utils/rankingBono';

// Ranking de bono de los asistentes de bodega. Las reglas viven en `rankingBono.ts`; acá solo se
// lee y se arma la respuesta.
//
// Se calcula en el SERVIDOR por dos razones: `actividad_bodega` tiene miles de filas al mes y
// PostgREST corta en ~1000 sin avisar (hay que paginar), y el navegador no tiene por qué bajar
// todo eso para mostrar tres tarjetas.

const PERIODOS = new Set<Periodo>(['hoy', 'semana', 'mes']);

export async function GET(request: NextRequest) {
  if (!await verifyAuth(request)) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const sp = request.nextUrl.searchParams;
  const hoy = fechaChile();
  const mesActual = hoy.slice(0, 7);
  const mesPedido = sp.get('mes');
  const mes = mesPedido && /^\d{4}-\d{2}$/.test(mesPedido) && mesPedido >= INICIO_DATOS.slice(0, 7) && mesPedido <= mesActual
    ? mesPedido : mesActual;
  const esMesActual = mes === mesActual;
  // Un mes cerrado no tiene "hoy" ni "esta semana": solo se mira entero.
  const periodoPedido = sp.get('periodo') as Periodo | null;
  const periodo: Periodo = esMesActual && periodoPedido && PERIODOS.has(periodoPedido) ? periodoPedido : 'mes';
  const actorFiltro = sp.get('actor') || null;
  const tipoFiltro = sp.get('tipo') || null;   // pallet | bulto | chocolate | web | union
  const limit = Math.min(1000, Math.max(1, Number(sp.get('limit')) || 200));
  const offset = Math.max(0, Number(sp.get('offset')) || 0);

  let filas: FilaBono[];
  let participantes: string[] | null;
  let meses: string[];
  let config: Record<string, string>;
  try {
    ({ filas, participantes, meses, config } = await leerDatosBono([CLAVE_SHEET_BONO, CLAVE_SHEET_BONO_ULTIMA]));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }

  const { unidades, registros } = analizarBono(filas);

  // El nombre más reciente de cada actor; y quiénes podrían participar (para elegirlos).
  const nombres: Record<string, string> = {};
  const unidadesPorActor: Record<string, number> = {};
  for (const u of unidades) { nombres[u.actorId] = u.actorName; unidadesPorActor[u.actorId] = (unidadesPorActor[u.actorId] ?? 0) + 1; }
  const candidatos = Object.keys(nombres)
    .map(id => ({ id, nombre: nombres[id], unidades: unidadesPorActor[id] }))
    .sort((a, b) => b.unidades - a.unidades);

  const fechaRef = esMesActual ? hoy : finDeMes(mes);
  const resumen = (['hoy', 'semana', 'mes'] as Periodo[])
    .filter(p => esMesActual || p === 'mes')
    .map(p => {
      const r = rangoDePeriodo(p, fechaRef);
      return { periodo: p, ...r, filas: rankingDe(unidades, r.desde, r.hasta, participantes, nombres) };
    });

  const rango = rangoDePeriodo(periodo, fechaRef);
  const enLista = (r: RegistroBono) => {
    if (r.dia < rango.desde || r.dia > rango.hasta) return false;
    if (participantes && !(r.actorId && participantes.includes(r.actorId))) return false;
    if (actorFiltro && r.actorId !== actorFiltro) return false;
    if (tipoFiltro === 'union') return r.accion !== 'registrar_item';
    if (tipoFiltro) return r.accion === 'registrar_item' && r.clase === tipoFiltro;
    return true;
  };
  const lista = registros.filter(enLista).reverse();   // más reciente primero

  return NextResponse.json({
    hoy, mes, meses, esMesActual, periodo, rango, inicioDatos: INICIO_DATOS,
    participantes, candidatos, resumen,
    // La copia a Google Sheets: qué planilla, cuándo se copió por última vez, y a qué cuenta hay que
    // compartírsela como Editor para que la app pueda escribir.
    planilla: {
      id: config[CLAVE_SHEET_BONO] || null,
      ultima: config[CLAVE_SHEET_BONO_ULTIMA] || null,
      correoServicio: correoDeServicioGoogle(),
    },
    historico: historicoMensual(unidades, meses, participantes, nombres),
    registros: lista.slice(offset, offset + limit),
    totalRegistros: lista.length,
    // Si el número sorprende, lo primero es descartar que se leyó de menos.
    filasLeidas: filas.length,
    serviceRole: hayServiceRole(),
  });
}
