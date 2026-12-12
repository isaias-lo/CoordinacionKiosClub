// Registrar auditorías en la planilla «Auditorias_KIOSCLUB»: junta Odoo, la planilla, el registro de
// olas y los nombres de Ajustes, arma el plan y —si se confirma— lo escribe en dos pasos.
//
// Lo usan la ruta `/api/planilla-auditoria` y el cargador de días pasados
// (`scripts/cargar-auditoria.mts`). Es UN solo camino a propósito: si el cargador tuviera su propia
// copia de la lógica, una fila cargada por él podría quedar distinta de una escrita desde la app.
//
// ── POR QUÉ UNA CONSULTA PROPIA A ODOO ─────────────────────────────────────────────────────────
//
// Igual que `crucePesosDia.ts`: el cliente RPC de `api/odoo/route.ts` es privado de esa ruta, y
// esto corre pocas veces al día, al registrar. No es un camino caliente.
//
// ── LOS DOS PASOS ─────────────────────────────────────────────────────────────────────────────
//
// 1. Se agregan las auditorías que faltan al final de DOCUMENTOS_ODOO (A, C, D, E).
// 2. Se RELEE MOVIMIENTOS, se comprueba que cada fila nueva muestre la referencia que se le puso,
//    y recién ahí se escriben J y K, buscando cada fila por su referencia.
//
// Si el control del paso 2 falla, J y K NO se escriben y se dice qué filas no calzan: las filas de
// DOCUMENTOS ya quedaron bien, y un nombre al lado de la auditoría equivocada sería peor que vacío.

import { fechaChile, rangoChileParaOdoo } from '@/lib/fechaChile';
import { leerRegistro } from '@/lib/olasSheet';
import {
  escribirAltas, escribirMovimientos, leerMovimientos, leerPlanillaAuditoria,
} from '@/lib/auditoriaSheet';
import {
  altasQueNoCalzan, AVISOS_QUE_QUEDAN_AL_ESCRIBIR, cuentaEnHoja, delRegistro, diasDeLectura, planMovimientos,
  type AuditoriaOdoo, type CuentaConNombre, type DatosRegistro, type OpcionesRegistro, type PlanAuditoria,
} from '@/features/picking/planilla/registroAuditoria';
import type { CorreccionAuditor } from '@/features/picking/planilla/correccionAuditor';

const ODOO_URL = (() => {
  const u = process.env.ODOO_URL ?? process.env.NEXT_PUBLIC_ODOO_URL ?? '';
  return u && !u.startsWith('http') ? 'https://' + u : u;
})().replace(/\/$/, '');
const ODOO_DB = process.env.ODOO_DB ?? process.env.NEXT_PUBLIC_ODOO_DB ?? '';
const ODOO_USER = process.env.ODOO_USERNAME ?? process.env.NEXT_PUBLIC_ODOO_USERNAME ?? '';
const ODOO_KEY = process.env.ODOO_API_KEY ?? process.env.NEXT_PUBLIC_ODOO_API_KEY ?? '';

async function rpc(params: unknown): Promise<unknown> {
  const r = await fetch(`${ODOO_URL}/jsonrpc`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params, id: 1 }),
  });
  const j = await r.json() as { result?: unknown; error?: unknown };
  if (j.error) throw new Error(`Odoo: ${JSON.stringify(j.error).slice(0, 200)}`);
  return j.result;
}

/** Suma días a una fecha `YYYY-MM-DD`. */
function masDias(fecha: string, n: number): string {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * Las auditorías de Odoo que entran al registrar el rango: las de ORIGEN en el rango y las CREADAS en
 * el rango con un origen anterior, que son las aperturas (ver `delRegistro`).
 *
 * A Odoo no se le puede pedir por la fecha del origen —es texto—, así que se le pide por la de
 * creación, con margen hacia adelante, y se filtra después. Medido el 03/12/2026 sobre 4.837
 * auditorías: ninguna se creó ANTES del día de su origen, el 98% el mismo día, y unas pocas hasta
 * diez días después (Control Interno creó el 30/11 las del 26/11). Por eso el margen es de 31 días.
 *
 * El dominio es un superconjunto —`ilike 'AUD'`— y la regla fina la pone `entraEnLaPlanilla`.
 */
export async function auditoriasDelRango(desde: string, hasta: string): Promise<AuditoriaOdoo[]> {
  if (!ODOO_URL || !ODOO_DB || !ODOO_KEY) throw new Error('Odoo no está configurado');
  const uid = await rpc({ service: 'common', method: 'login', args: [ODOO_DB, ODOO_USER, ODOO_KEY] });
  const tope = [masDias(hasta, 31), fechaChile(1)].sort()[0];
  const r = rangoChileParaOdoo(desde, tope);
  // Y las VALIDADAS en el rango, aunque se hayan creado antes: la auditoría de una apertura puede
  // crearse la tarde del día de la apertura y validarse al siguiente. Ver `delRegistro`.
  const v = rangoChileParaOdoo(desde, hasta);
  const filas = await rpc({
    service: 'object', method: 'execute_kw',
    args: [ODOO_DB, uid, ODOO_KEY, 'stock.picking', 'search_read', [[
      ['name', '=like', '99REC/DT/%'],
      ['origin', 'ilike', 'AUD'],
      '|',
      '&', ['create_date', '>=', r.desde], ['create_date', '<', r.hasta],
      '&', ['date_done', '>=', v.desde], ['date_done', '<', v.hasta],
    ]], { fields: ['name', 'origin', 'state', 'user_id', 'create_date', 'date_done', 'move_line_ids'], limit: 5000 }],
  }) as Array<{ name: string; origin: string | false; state: string; user_id: [number, string] | false;
                create_date: string; date_done: string | false; move_line_ids: number[] }>;

  return delRegistro(filas.map(f => ({
    ref: f.name,
    origin: typeof f.origin === 'string' ? f.origin : '',
    estado: f.state,
    cuenta: Array.isArray(f.user_id) ? String(f.user_id[1] ?? '') : '',
    creadaEl: f.create_date,
    validadaEl: typeof f.date_done === 'string' ? f.date_done : null,
    lineas: Array.isArray(f.move_line_ids) ? f.move_line_ids.length : undefined,
  })), desde, hasta);
}

/** Lee todo lo que el plan necesita. `cuentas` viene de quien llama: la ruta y el cargador leen la base distinto. */
export async function leerDatos(
  desde: string, hasta: string, cuentas: CuentaConNombre[], correcciones: CorreccionAuditor[] = [],
): Promise<DatosRegistro> {
  const auditorias = await auditoriasDelRango(desde, hasta);
  // Las olas hacen falta de dos días distintos: el del ORIGEN, para saber quién pickeó (J), y el
  // de CREACIÓN de la auditoría, para saber quién usaba esa cuenta (K). El segundo puede ser
  // posterior al rango, y con las aperturas el primero puede ser anterior: ver `diasDeLectura`.
  const dias = diasDeLectura(auditorias, desde, hasta);
  const [planilla, olas] = await Promise.all([
    leerPlanillaAuditoria(),
    leerRegistro(dias.desde, dias.hasta),
  ]);
  return {
    auditorias,
    documentos: planilla.documentos,
    cola: {
      ultimaFila: planilla.ultimaFila,
      tieneFormulas: f => planilla.conFormulas.has(f),
      movimientosOcupada: f => planilla.movimientosOcupadas.has(f),
    },
    movimientos: planilla.movimientos,
    olas,
    cuentas,
    listaPickers: planilla.listaPickers,
    listaAuditores: planilla.listaAuditores,
    delBono: planilla.delBono,
    correcciones,
  };
}

export interface ResultadoEscritura {
  plan: PlanAuditoria;
  /** Celdas escritas en DOCUMENTOS_ODOO. */
  celdasDocumentos: number;
  /** Celdas escritas en MOVIMIENTOS (J y K). */
  celdasMovimientos: number;
  /** Las filas nuevas que MOVIMIENTOS no mostró con su referencia. Si hay, J y K no se escribieron. */
  noCalzan: number[];
}

/** Escribe el plan en los dos pasos de la cabecera. */
export async function escribirPlan(
  datos: DatosRegistro, plan: PlanAuditoria, opciones: OpcionesRegistro = {},
): Promise<ResultadoEscritura> {
  const celdasDocumentos = await escribirAltas(plan.altas);

  const movimientos = plan.altas.length ? await leerMovimientos() : datos.movimientos;
  const malas = altasQueNoCalzan(plan.altas, movimientos);
  if (malas.length) {
    return { plan, celdasDocumentos, celdasMovimientos: 0, noCalzan: malas.map(a => a.fila) };
  }

  const { escrituras, avisos, reemplazos } = planMovimientos(
    movimientos, plan.propuestas, cuentaEnHoja(datos.documentos, plan.altas), opciones);
  const celdasMovimientos = await escribirMovimientos(escrituras);
  const avisosAltas = plan.avisos.filter(a => AVISOS_QUE_QUEDAN_AL_ESCRIBIR.includes(a.tipo));
  return {
    plan: { ...plan, escrituras, avisos: [...avisosAltas, ...avisos], reemplazos },
    celdasDocumentos, celdasMovimientos, noCalzan: [],
  };
}
