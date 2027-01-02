import { NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { checkRateLimit, getClientIp, tooManyRequests } from '@/lib/rateLimit';
import { supabaseServer } from '@/lib/supabaseServer';
import { fechaChile, fechaChileDe, limitesDiaChile, odooDateToISO, rangoChileParaOdoo } from '@/lib/fechaChile';
import { verifyAuth } from '@/lib/apiAuth';
import { diaParaConsultarOdoo } from '@/features/despacho/shared/diaDeOdoo';
import { rendimientoPorPicker } from '@/features/picking/seguimiento/rendimiento';
import { unSoloNombre } from '@/features/picking/seguimiento/unSoloNombre';
import {
  atribuir, filasDeRegistro, indiceRegistro, opParaAtribuir, resumenAtribucion, traductorDeRegistro, type OpParaAtribuir,
} from '@/features/picking/seguimiento/atribucion';
import { buscadorDeNombres, personaDeCuenta } from '@/features/picking/seguimiento/nombreDeCuenta';
import { horaDeAsignacion } from '@/features/picking/planilla/horasPlanilla';
import { fechaParaOrigen } from '@/features/picking/planilla/auditores';
import type { SeccionPlanilla } from '@/features/picking/planilla/armarPlanilla';
import { esDeCongelados } from '@/features/picking/planilla/congeladosDelDia';
import { packsParaRevisar, usoDePacksSinReconocer, type PackSinReconocer, type UsoDelPack }
  from '@/features/picking/seguimiento/packsSinReconocer';
import { pideSeccionPorProductos, seccionPorProductos } from '@/features/picking/planilla/columnaExtra';
import { correccionPara, indiceCorrecciones, type CorreccionAuditor } from '@/features/picking/planilla/correccionAuditor';
import { paraResumen, resumenDeAuditorias } from '@/features/picking/seguimiento/resumenAuditoria';
import { faltaTrazaDelNombre, type FilaNombreDePicking } from '@/features/picking/planilla/nombreDePicking';
import { indiceAnotado, olasDiceOtra } from '@/features/picking/seguimiento/anotado';
import { elegibles, type PersonaPicking } from '@/features/picking/ajustes/personasPicking';
import type { PedidoDeEstadisticas } from '@/features/picking/picking-types';
import { TIPO_NOMBRE } from '@/lib/sessionStateKeys';
import { leerRegistro } from '@/lib/olasSheet';
import { baseOdoo, conBaseVigente, descubrirBaseOdoo } from '@/lib/odooBase';
import { agruparPorDia, movimientosDelAviso, type FilaOdooAviso } from '@/features/picking/planilla/diasPendientes';
import { ESPECIALIDADES, especialidadDeOrigin, fueraDeEstadisticas } from '@/features/picking/seguimiento/especialidad';
import {
  productosPorMovimiento, skuDelMovimiento, unidadesPorMovimiento, unidadesSonDudosas, type GrupoMoveLine,
} from '@/features/picking/seguimiento/unidadesDeOdoo';
import {
  packsDeListas, tablaDePacks, tipoDePack, unidadesComoLaHoja,
  type ComponenteDeOdoo, type LineaMovida, type ListaDeOdoo, type PackDeProducto, type UnidadesDeMovimiento,
} from '@/features/picking/seguimiento/unidadesComoLaHoja';
import { agruparAperturas, esApertura, esAuditoria, type MovimientoApertura } from '@/features/despacho/shared/aperturaOdoo';
import { camposAPedir, camposMedidaDe, camposNumericosConValor, esTextoDeMedida, normalizarCodigo, productoDesdeOdoo, type DefinicionCampos } from '@/features/despacho/shared/productosBodega';
import { cuentaDivididaEn, resolvedorDeDuenos, seccionDeLado, type CambioDueno } from '@/features/picking/ajustes/duenosPorSeccion';
import { historialDuenos } from '../pickers-personas/duenos';
import { tandasNoValidadasATiempo } from '@/features/picking/seguimiento/noValidadasATiempo';

// Credentials are read from server-side env vars only — never from the request body.
// Prefer ODOO_* (no NEXT_PUBLIC_) so the API key is not compiled into the browser bundle.
const SRV_URL      = process.env.ODOO_URL      ?? process.env.NEXT_PUBLIC_ODOO_URL      ?? '';
const SRV_DB       = process.env.ODOO_DB       ?? process.env.NEXT_PUBLIC_ODOO_DB       ?? '';
const SRV_USERNAME = process.env.ODOO_USERNAME ?? process.env.NEXT_PUBLIC_ODOO_USERNAME ?? '';
const SRV_API_KEY  = process.env.ODOO_API_KEY  ?? process.env.NEXT_PUBLIC_ODOO_API_KEY  ?? '';

// ── Caches de módulo ──────────────────────────────────────────────────────────
// uid: ID permanente del usuario en Odoo — no cambia salvo rotación de credenciales.
let _cachedUid: number | null = null;
let _uidExpiry = 0;
/** La base con la que se sacó `_cachedUid`: si la base cambia (ver `lib/odooBase.ts`), se vuelve a
 *  autenticar en vez de seguir con el uid de la otra. */
let _cachedUidBase: string | null = null;
const UID_TTL_MS = 24 * 60 * 60 * 1000;

// picking_type_ids para "Despacho Tiendas" — datos estáticos, se cachean por fecha.
let _pickingTypeIds: number[] = [];
let _pickingTypeDateKey = '';

// ── Interruptor "Odoo activo" (control_despacho.odoo_activo) ──────────────────
// Único punto de salida hacia Odoo en toda la app (los otros 8 llamadores le pegan a este
// proxy) — apagarlo acá corta TODO el tráfico, no solo lo esconde en una pantalla. Cache de
// 10s en memoria: evita una consulta a Supabase en cada request sin retrasar la reacción al
// toggle del admin más de lo que ya tarda el poll/realtime del propio panel.
let _odooActivoCache: boolean | null = null;
let _odooActivoExpiry = 0;
const ODOO_ACTIVO_TTL_MS = 10_000;

async function isOdooActivo(): Promise<boolean> {
  if (_odooActivoCache !== null && Date.now() < _odooActivoExpiry) return _odooActivoCache;
  try {
    const { data } = await supabaseServer()
      .from('config_despacho')
      .select('valor')
      .eq('clave', 'odoo_activo')
      .maybeSingle();
    // Sin fila todavía (nunca se tocó el panel) ⇒ activo por defecto, comportamiento actual.
    const activo = data?.valor !== 'false';
    _odooActivoCache = activo;
    _odooActivoExpiry = Date.now() + ODOO_ACTIVO_TTL_MS;
    return activo;
  } catch {
    return true; // si falla la consulta del flag, no bloquear Odoo por un error ajeno
  }
}

// URL de Odoo con https:// ya prefijado — computado una sola vez al iniciar el módulo.
const SRV_URL_PROCESSED = (() => {
  const u = process.env.ODOO_URL ?? process.env.NEXT_PUBLIC_ODOO_URL ?? '';
  return u && !u.startsWith('http') ? 'https://' + u : u;
})();

// Tipo de picking mapeado para el cliente (picking_batch_operations y picking_today_operations).
type BatchPicking = {
  id: number; name: string; origin: string; partner: string;
  fromLocation: string; toLocation: string; state: string;
  scheduledDate: string; dateDone: string | null; pickingType: string;
  responsible: string; responsibleId: number | null; lineCount: number; batch: string;
  /** [CRUCE PESOS] `total_weight` de Odoo — la columna «Peso Total» de Traslados internos.
   *  Viene en la MISMA consulta que ya se hacía: es un campo más, no una llamada más. */
  pesoTotal: number;
  /** [PLANILLA] Los «registros» del movimiento: exactamente el número que Odoo muestra en su
   *  lista, que es de donde el coordinador los copia a mano.
   *
   *  Es `move_line_ids` —las operaciones— y NO `move_ids`, que es la demanda. Comprobado el
   *  05/11 contra la pantalla de Odoo: `99REC/DT/148722` tiene 33 `move_ids` y 16
   *  `move_line_ids`, y Odoo dice «16 registros»; `99REC/DT/148735` tiene 10 y 1, y Odoo dice
   *  «1 registro».
   *
   *  La diferencia es grande en lo que está en curso —el 05/11, 66 de 80 movimientos `assigned`
   *  difieren, algunos 43 contra 2— y chica en lo ya validado. Por eso la primera medición, hecha
   *  solo contra movimientos `done`, no la detectó: ahí los dos campos suelen coincidir. */
  registros: number;
  /** [PLANILLA] `user_assigned_date`: cuándo se le dio el movimiento a un picker. UTC, como todo
   *  lo que guarda Odoo. `null` cuando todavía no se asignó a nadie. */
  assignedAt: string | null;
  /** [PLANILLA] La REFERENCIA del movimiento del que este quedó, cuando es un backorder.
   *
   *  Al validar, Odoo cierra lo pickeado y manda el resto a un movimiento NUEVO con
   *  `backorder_id` apuntando al original. En la planilla ese movimiento nuevo se veía como una
   *  segunda línea sin picker en la misma celda, indistinguible de trabajo que nadie empezó.
   *
   *  Medido el 05/11/2026 sobre tres días: son muchísimos —92 de 263 movimientos ese día— pero
   *  casi todos quedan fuera de la hoja por estado (`cancel` o `confirmed`). Los que SÍ entran
   *  y no tienen picker fueron 15 el 05/11, 1 el 04/11 y 0 el 03/11.
   *
   *  Se guarda el `name` y no el id porque es lo que la hoja ya usa para identificar un
   *  movimiento, y porque el original viene en la misma respuesta: medido los tres días, 100%
   *  de los backorders tienen su original en el mismo día y con el mismo `origin`, así que
   *  caen en la misma celda y el número del original se puede resolver sin otra consulta. */
  backorderDe: string | null;
};

/**
 * Formatea una Date como 'YYYY-MM-DD' en el día del CD (America/Santiago).
 *
 * Con la hora del equipo esto corría en el servidor bajo UTC: pasadas las ~20:00 en Chile, las
 * consultas a Odoo por "hoy" (líneas de abajo) pedían las del día SIGUIENTE — sin operaciones — y
 * el semáforo de Picking se veía vacío.
 */
function localDateStr(d: Date): string {
  return fechaChileDe(d);
}

interface OdooRpcParams {
  service: string;
  method: string;
  args: unknown[];
}

/** `fields_get` de `product.product`, para `producto_detalle`. Ver `camposMedidaDe`. */
let defProductoCache: DefinicionCampos | null = null;

/**
 * Todo llamado a Odoo pasa por acá, con la base VIGENTE: si Odoo dice que la configurada ya no
 * existe —pasó el 18/12/2026, cuando Odoo cambió de proyecto en Odoo.sh—, se descubre la de hoy y se
 * repite el llamado. Ver `lib/odooBase.ts`.
 */
async function odooRpc(baseUrl: string, params: OdooRpcParams): Promise<unknown> {
  return conBaseVigente(params, p => odooRpcDirecto(baseUrl, p), () => descubrirBaseOdoo(baseUrl, SRV_API_KEY));
}

async function odooRpcDirecto(baseUrl: string, params: OdooRpcParams): Promise<unknown> {
  const url = baseUrl.replace(/\/$/, '') + '/jsonrpc';

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'call', id: Date.now(), params }),
      signal: AbortSignal.timeout(15_000), // 15 s timeout
    });
  } catch (netErr) {
    const msg = netErr instanceof Error ? netErr.message : String(netErr);
    if (msg.includes('abort') || msg.includes('timeout')) {
      throw new Error(`Tiempo de espera agotado. Verifica que ${baseUrl} sea accesible.`);
    }
    throw new Error(`No se pudo conectar con Odoo (${url}): ${msg}`);
  }

  // Read as text first — Odoo sometimes returns an HTML error page
  const text = await res.text();
  let data: { result?: unknown; error?: { data?: { message?: string }; message?: string } };
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    const preview = text.slice(0, 120).replace(/\n/g, ' ');
    throw new Error(
      `Odoo respondió con HTTP ${res.status} y contenido no-JSON. ` +
      `Verifica que la URL sea correcta y que el servidor esté activo. ` +
      `Respuesta: "${preview}"`
    );
  }

  if (data.error) {
    const detail = data.error.data?.message || data.error.message || 'Odoo RPC error';
    throw new Error(detail);
  }

  return data.result;
}

// ─── Pickings de HOY — lógica cods-independiente extraída a scope de módulo para unstable_cache ──
// Antes, picking_today_operations (1 tienda) y picking_batch_operations (N tiendas) hacían
// cada una su propia consulta a Odoo con exactamente el mismo trabajo (mismo domain, mismo
// rango de fecha) — solo difería el bucketing final por tienda. Esta función devuelve TODOS
// los pickings del día, sin filtrar por tienda; el filtrado/bucketing se hace en JS después,
// así que un fetch de 1 tienda y uno de 8 comparten la misma cache key y el mismo Odoo RPC.
// Lee uid/url/db/apiKey del estado del módulo (constantes + caché de auth).
async function _fetchDayPickings(
  todayStr: string,
  includeDoneToday: boolean,
): Promise<BatchPicking[]> {
  const url    = SRV_URL_PROCESSED;
  const db     = SRV_DB;
  const apiKey = SRV_API_KEY;
  const uid    = _cachedUid;
  if (!uid || !url || !db || !apiKey) throw new Error('Config Odoo no disponible para batch');

  // Picking type cache por fecha. La clave es el día REAL y no `todayStr`: desde que una petición
  // puede pedir otro día (ver `diaDeOdoo.ts`), colgarla del día consultado hacía que alternar
  // entre hoy y el viernes recargara los tipos en cada vuelta, sin que cambiaran nunca.
  const clavePickingType = localDateStr(new Date());
  if (_pickingTypeDateKey !== clavePickingType) {
    try {
      const ptRows = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking.type', 'search_read',
          [[['name', 'ilike', 'Despacho Tiendas']]],
          { fields: ['id'], limit: 10 },
        ],
      })) as Array<{ id: number }>;
      _pickingTypeIds    = ptRows.map(r => r.id);
      _pickingTypeDateKey = clavePickingType;
    } catch { /* usa caché anterior */ }
  }

  // Odoo guarda las fechas en UTC sin zona: el día de Chile va de ~03:00/04:00 a la misma hora del
  // día siguiente, no de 00:00 a 23:59 (eso dejaba fuera lo validado después de las ~21:00).
  const { desde, hasta } = diaChileParaOdoo(todayStr);
  const dateCond: unknown[] = includeDoneToday
    ? ['|',
        '&', ['scheduled_date', '>=', desde], ['scheduled_date', '<', hasta],
        '&', ['date_done',      '>=', desde], ['date_done',      '<', hasta]]
    : [['scheduled_date', '>=', desde], ['scheduled_date', '<', hasta]];

  const domain: unknown[] = [
    ['state', 'not in', ['draft', 'cancel']],
    ['origin', 'not ilike', 'AUDITORIA'],
    ...dateCond,
  ];
  if (_pickingTypeIds.length > 0) {
    domain.push(['picking_type_id', 'in', _pickingTypeIds]);
  } else {
    // Sin los ids del tipo, por el texto: también las «Urgencia» (ver `categoriaDeOrigin`).
    domain.push('|', ['origin', 'ilike', 'Abastecimiento'], ['origin', 'ilike', 'Urgencia']);
  }

  const allPickings = (await odooRpc(url, {
    service: 'object', method: 'execute_kw',
    args: [db, uid, apiKey, 'stock.picking', 'search_read', [domain], {
      // `total_weight` está ALMACENADO en Odoo (no calculado al vuelo), así que pedirlo no le
      // agrega trabajo a una consulta que ya traía estos once campos.
      fields: ['name', 'origin', 'partner_id', 'location_id', 'location_dest_id',
               'state', 'scheduled_date', 'date_done', 'picking_type_id', 'user_id', 'batch_id',
               'total_weight',
               // [PLANILLA] `move_line_ids` son ids, no registros: no agrega una consulta. Su largo
               // es el número que Odoo muestra en su lista. `user_assigned_date` es la hora de
               // asignación, lo único que la planilla no podía sacar de ningún otro campo. Cuando
               // Odoo no la llenó —lo que nace a nombre de otro, como una apertura— se usa la
               // creación de su tanda: ver `horaDeAsignacion`.
               'move_line_ids', 'user_assigned_date',
               // [PLANILLA] `backorder_id` es un many2one almacenado: viene como [id, name] en
               // esta misma consulta, sin agregar ninguna llamada.
               'backorder_id'],
      limit: 2000,
      order: 'scheduled_date asc',
    }],
  })) as Array<{
    id: number; name: string; origin: string | false;
    partner_id: [number, string] | false;
    location_id: [number, string]; location_dest_id: [number, string];
    state: string; scheduled_date: string | false; date_done: string | false;
    picking_type_id: [number, string]; user_id: [number, string] | false;
    batch_id: [number, string] | false;
    total_weight: number | false;
    move_line_ids: number[];
    user_assigned_date: string | false;
    backorder_id: [number, string] | false;
  }>;

  // [PLANILLA] La creación de la tanda de lo que no tiene `user_assigned_date`: es su hora de
  // asignación (ver `horaDeAsignacion`). Solo de esas tandas, así que un día sin aperturas no hace
  // ninguna consulta de más. Si falla, el contador de esos movimientos no se dibuja, como antes.
  const tandasSinHora = [...new Set(allPickings
    .filter(p => typeof p.user_assigned_date !== 'string' && Array.isArray(p.batch_id))
    .map(p => (p.batch_id as [number, string])[0]))];
  const creacionDeTanda = new Map<number, string>();
  if (tandasSinHora.length) {
    try {
      const tandas = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking.batch', 'read', [tandasSinHora], { fields: ['create_date'] }],
      })) as Array<{ id: number; create_date: string | false }>;
      for (const t of tandas) if (typeof t.create_date === 'string') creacionDeTanda.set(t.id, t.create_date);
    } catch { /* sin la hora de la tanda, esos movimientos quedan sin contador */ }
  }

  const allIds = allPickings.map(p => p.id);
  let linesByPicking: Record<number, number> = {};
  try {
    if (allIds.length) {
      const moves = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.move', 'search_read',
          [[['picking_id', 'in', allIds], ['state', 'in', ['assigned', 'partially_available', 'done']]]],
          { fields: ['picking_id'], limit: 10000 },
        ],
      })) as Array<{ picking_id: [number, string] | false }>;
      for (const mv of moves) {
        if (!Array.isArray(mv.picking_id)) continue;
        const pid = mv.picking_id[0];
        linesByPicking[pid] = (linesByPicking[pid] ?? 0) + 1;
      }
    }
  } catch { /* lineCount stays 0 — non-critical */ }

  return allPickings.map((p): BatchPicking => ({
    id:            p.id,
    name:          p.name,
    origin:        typeof p.origin === 'string' ? p.origin : '',
    partner:       Array.isArray(p.partner_id) ? p.partner_id[1] : '',
    fromLocation:  Array.isArray(p.location_id) ? p.location_id[1] : '',
    toLocation:    Array.isArray(p.location_dest_id) ? p.location_dest_id[1] : '',
    state:         p.state,
    scheduledDate: typeof p.scheduled_date === 'string' ? p.scheduled_date : '',
    dateDone:      typeof p.date_done === 'string' ? p.date_done : null,
    pickingType:   Array.isArray(p.picking_type_id) ? p.picking_type_id[1] : '',
    responsible:   Array.isArray(p.user_id) ? p.user_id[1] : '',
    responsibleId: Array.isArray(p.user_id) ? p.user_id[0] : null,
    lineCount:     linesByPicking[p.id] ?? 0,
    batch:         Array.isArray(p.batch_id) ? p.batch_id[1] : '',
    pesoTotal:     typeof p.total_weight === 'number' ? p.total_weight : 0,
    registros:     Array.isArray(p.move_line_ids) ? p.move_line_ids.length : 0,
    assignedAt:    horaDeAsignacion(p.user_assigned_date,
                     Array.isArray(p.batch_id) ? creacionDeTanda.get(p.batch_id[0]) : null),
    backorderDe:   Array.isArray(p.backorder_id) ? p.backorder_id[1] : null,
  }));
}

/** ¿Un picking pertenece a una tienda? Coincide por origin (texto manual) o por ubicación destino. */
function matchesStore(p: BatchPicking, cod: string): boolean {
  return p.origin.toUpperCase().includes(cod) || p.toLocation.toUpperCase().includes(cod);
}

/** Bucketing por tienda — misma lógica que antes vivía al final de _runBatchQuery. */
function groupByStore(pickings: BatchPicking[], cods: string[]): Record<string, BatchPicking[]> {
  const byStore: Record<string, BatchPicking[]> = {};
  for (const cod of cods) byStore[cod] = [];
  for (const p of pickings) {
    for (const cod of cods) {
      if (matchesStore(p, cod)) { byStore[cod].push(p); break; }
    }
  }
  return byStore;
}

// Caché de 30 s en el Data Cache de Vercel — compartida entre TODAS las lambdas Y TODOS los
// callers (1 tienda o N tiendas). Sólo el primer request en una ventana de 30 s llega a Odoo;
// el resto lee el resultado cacheado sin tocar el servidor Odoo.
const cachedDayPickings = unstable_cache(
  _fetchDayPickings,
  ['odoo-picking-day'],
  { revalidate: 30 },
);

// El registro de olas de un rango, para atribuir en Estadísticas (ver `seguimiento/atribucion.ts`).
// Cinco minutos: la hoja cambia al registrar, y la pantalla pide el período y el anterior juntos.
const registroCacheado = unstable_cache(leerRegistro, ['olas-registro'], { revalidate: 300 });

// Los packs de la LISTA DE MATERIALES, para contar las unidades como la hoja del bono: ver
// `seguimiento/unidadesComoLaHoja.ts`. Seis horas: la lista solo cambia cuando se crea un producto
// pack, unas decenas al mes. Se guarda ya reducida —producto, tamaño y código— porque la caché de
// Vercel no guarda más de 2 MB por entrada; así son unos 330 KB. Medido el 03/12/2026: 6.360 listas
// y 8.387 componentes en 1,8 a 4,2 s con `web_search_read`, que trae los many2one como id y no con nombre.
async function _leerPacksDeOdoo(): Promise<PackDeProducto[]> {
  const url = SRV_URL_PROCESSED, db = SRV_DB, apiKey = SRV_API_KEY, uid = _cachedUid;
  if (!uid || !url || !db || !apiKey) throw new Error('Config Odoo no disponible para las listas de materiales');
  const listas = (await odooRpc(url, {
    service: 'object', method: 'execute_kw',
    args: [db, uid, apiKey, 'mrp.bom', 'web_search_read',
      [[], { product_qty: {}, product_tmpl_id: { fields: { default_code: {} } } }], {}],
  })) as { records: ListaDeOdoo[] };
  const componentes = (await odooRpc(url, {
    service: 'object', method: 'execute_kw',
    args: [db, uid, apiKey, 'mrp.bom.line', 'web_search_read',
      [[], { bom_id: {}, product_id: {}, product_qty: {}, product_tmpl_id: {} }], {}],
  })) as { records: ComponenteDeOdoo[] };
  return packsDeListas(listas.records, componentes.records);
}
// «-v2» (29/12/2026): cada pack trae ahora las plantillas para seguir los packs hechos de packs; con
// la clave vieja, la caché serviría hasta seis horas packs sin ellas. Son unos 270 KB más.
const packsCacheados = unstable_cache(_leerPacksDeOdoo, ['odoo-packs-lista-materiales-v2'], { revalidate: 21_600 });

/**
 * [ESTADÍSTICAS › Revisión] Los packs que la hoja del bono no reconoce, con el código y el nombre del producto pack y
 * del suelto, y la última vez que el suelto salió en Picking (30/12/2026). Las reglas están en
 * `seguimiento/packsSinReconocer.ts`. Cambia solo cuando alguien toca la lista de materiales: caché de seis horas,
 * como la de los packs.
 */
async function _leerPacksSinReconocer(): Promise<PackSinReconocer[]> {
  const url = SRV_URL_PROCESSED, db = SRV_DB, apiKey = SRV_API_KEY, uid = _cachedUid;
  if (!uid || !url || !db || !apiKey) throw new Error('Config Odoo no disponible para los packs');
  const packs = await packsCacheados();
  const candidatos = packs.filter(p => tipoDePack(p.codigoPack) === null);
  const ids = [...new Set(candidatos.map(p => p.productoId))];
  const plantillas = [...new Set(candidatos.map(p => p.plantilla).filter((n): n is number => typeof n === 'number'))];
  if (ids.length === 0) return [];
  const leer = async (modelo: string, xs: number[]) => (await odooRpc(url, {
    service: 'object', method: 'execute_kw',
    args: [db, uid, apiKey, modelo, 'read', [xs, ['default_code', 'name']], {}],
  })) as Array<{ id: number; default_code: string | false; name: string | false }>;
  const comoMapa = (filas: Array<{ id: number; default_code: string | false; name: string | false }>) =>
    new Map(filas.map(f => [f.id, { codigo: typeof f.default_code === 'string' && f.default_code.trim() ? f.default_code.trim() : null,
      nombre: typeof f.name === 'string' ? f.name : '' }]));
  const [productos, deLasPlantillas, ultimas] = await Promise.all([
    leer('product.product', ids),
    plantillas.length ? leer('product.template', plantillas) : Promise.resolve([]),
    // La última salida de Picking de cada suelto: un solo agrupado, no una consulta por producto.
    odooRpc(url, {
      service: 'object', method: 'execute_kw',
      args: [db, uid, apiKey, 'stock.move.line', 'read_group',
        [[['product_id', 'in', ids], ['state', '=', 'done'], ['picking_id.picking_type_id.name', 'ilike', 'Despacho Tiendas']],
         ['date:max'], ['product_id']], { lazy: false }],
    }) as Promise<Array<{ product_id: [number, string] | false; date?: string | false }>>,
  ]);
  const ultimaVez = new Map<number, string>();
  for (const g of ultimas) {
    if (Array.isArray(g.product_id) && typeof g.date === 'string') ultimaVez.set(g.product_id[0], g.date.slice(0, 10));
  }
  return packsParaRevisar(packs, comoMapa(productos), comoMapa(deLasPlantillas), tablaDePacks(packs).comoLaHoja, ultimaVez);
}
const packsSinReconocerCacheados = unstable_cache(_leerPacksSinReconocer, ['odoo-packs-sin-reconocer-v1'], { revalidate: 21_600 });

/**
 * [PLANILLA] La sección de cada Agregado o Solicitud según sus PRODUCTOS: la de la mayoría de sus
 * líneas, por la categoría de cada producto. La tabla y lo medido están en
 * `planilla/columnaExtra.ts`. Solo de los ids que se piden —con tanda y sin la sección escrita en
 * el origen—, así que un día sin agregados no consulta nada. Devuelve un objeto y no un Map porque
 * pasa por la caché de Vercel.
 */
async function _seccionesPorProductos(ids: number[]): Promise<Record<number, SeccionPlanilla>> {
  const url = SRV_URL_PROCESSED, db = SRV_DB, apiKey = SRV_API_KEY, uid = _cachedUid;
  if (!uid || !url || !db || !apiKey) throw new Error('Config Odoo no disponible para la sección por productos');
  const lineas = (await odooRpc(url, {
    service: 'object', method: 'execute_kw',
    args: [db, uid, apiKey, 'stock.move', 'search_read',
      [[['picking_id', 'in', ids]]], { fields: ['picking_id', 'product_id'], limit: 5000 }],
  })) as Array<{ picking_id: [number, string] | false; product_id: [number, string] | false }>;
  const productos = [...new Set(lineas.flatMap(l => (Array.isArray(l.product_id) ? [l.product_id[0]] : [])))];
  if (!productos.length) return {};
  const categorias = (await odooRpc(url, {
    service: 'object', method: 'execute_kw',
    args: [db, uid, apiKey, 'product.product', 'read', [productos], { fields: ['categ_id'] }],
  })) as Array<{ id: number; categ_id: [number, string] | false }>;
  const categoriaDe = new Map(categorias.map(p => [p.id, Array.isArray(p.categ_id) ? p.categ_id[1] : '']));
  const porMovimiento = new Map<number, string[]>();
  for (const l of lineas) {
    if (!Array.isArray(l.picking_id) || !Array.isArray(l.product_id)) continue;
    const lista = porMovimiento.get(l.picking_id[0]) ?? [];
    lista.push(categoriaDe.get(l.product_id[0]) ?? '');
    porMovimiento.set(l.picking_id[0], lista);
  }
  const res: Record<number, SeccionPlanilla> = {};
  for (const [id, cats] of porMovimiento) {
    const s = seccionPorProductos(cats);
    if (s) res[id] = s;
  }
  return res;
}
// Diez minutos: los productos de un movimiento casi no cambian y la Planilla se refresca cada 3. La
// clave lleva los ids, así que un agregado nuevo hace su propia consulta. Un error NO se guarda en
// la caché: se reintenta en la vuelta siguiente.
const seccionesPorProductosCacheadas = unstable_cache(
  _seccionesPorProductos, ['odoo-seccion-por-productos'], { revalidate: 600 });

async function seccionesPorProductos(ids: number[]): Promise<Record<number, SeccionPlanilla>> {
  if (!ids.length) return {};
  try {
    return await seccionesPorProductosCacheadas([...ids].sort((a, b) => a - b));
  } catch {
    // Sin la sección por productos, esos movimientos se dibujan en «Sin sección», como cuando el
    // origen no dice nada. La Planilla no se cae por esto.
    return {};
  }
}

// In-flight dedup adicional: cubre la ventana antes de que unstable_cache registre el
// resultado (si dos requests idénticos llegan casi al mismo tiempo en la misma instancia lambda).
const _inflightDay = new Map<string, Promise<BatchPicking[]>>();

async function getDayPickings(todayStr: string, includeDoneToday: boolean): Promise<BatchPicking[]> {
  const key = `${todayStr}:${includeDoneToday}`;
  const inflight = _inflightDay.get(key);
  if (inflight) return inflight;
  const promise = cachedDayPickings(todayStr, includeDoneToday);
  _inflightDay.set(key, promise);
  try {
    return await promise;
  } finally {
    _inflightDay.delete(key);
  }
}

/** Un día de Chile en el formato de Odoo ('YYYY-MM-DD HH:MM:SS', UTC sin zona). `hasta` excluido. */
function diaChileParaOdoo(fecha: string): { desde: string; hasta: string } {
  const { desde, hasta } = limitesDiaChile(fecha);
  const odoo = (iso: string) => iso.slice(0, 19).replace('T', ' ');
  return { desde: odoo(desde), hasta: odoo(hasta) };
}

/** El cron de Control Cruce llama server-a-server con el secreto de cron, sin sesión. */
function esLlamadaDeCron(req: NextRequest): boolean {
  const secreto = process.env.CRON_SECRET;
  return !!secreto && req.headers.get('authorization') === `Bearer ${secreto}`;
}

export async function POST(req: NextRequest) {
  // ── CON SESIÓN (16/10/2026) ──────────────────────────────────────────────────────────────────
  // Antes esta ruta no pedía nada: el middleware no mira /api, así que cualquiera sin cuenta
  // podía leer pickings, nombres de encargados y operaciones de Odoo. Los navegadores mandan la
  // cookie de sesión solos; los dos llamados server-a-server reenvían la del usuario
  // (picking-store-progress) o el secreto del cron (control-cruce/auto-export).
  if (!esLlamadaDeCron(req) && !await verifyAuth(req))
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!checkRateLimit(`odoo:${getClientIp(req)}`, { max: 30, windowMs: 60_000 }))
    return tooManyRequests();

  // Interruptor del administrador — corta acá para no generar NINGÚN request hacia Odoo,
  // sea cual sea el módulo que llama (Picking, Auditoría, Control Cruce, semáforo de Bodega).
  if (!(await isOdooActivo())) {
    return NextResponse.json({ error: 'Odoo está desactivado por el administrador', disabled: true });
  }

  try {
    const body = (await req.json()) as {
      action: string;
      query?: string;
      cods?: string[];
      pickings?: string[];
      dateFrom?: string;
      dateTo?: string;
      incluyePendientes?: boolean;
    /** [CRUCE PESOS] Día a cruzar, YYYY-MM-DD. Sin él, hoy. */
    fecha?: string;
      includeDoneToday?: boolean;
    /** [APERTURAS] La tienda cuyos movimientos de apertura se buscan, y cuántos días atrás mirar. */
    cod?: string;
    dias?: number;
    /** [PLANILLA] Los días que la hoja necesita: hoy, más el de cada apertura. YYYY-MM-DD. */
    fechas?: string[];
    /** [ESTADÍSTICAS] Contar también las unidades como la hoja del bono, con cada pack cerrado
     *  como 1. Lee cada línea de Odoo —unos segundos más por mes—, por eso va a pedido. Ver
     *  `seguimiento/unidadesComoLaHoja.ts`. */
    conPacks?: boolean;
    /** [ESTADÍSTICAS] Devolver también cada pedido con a quién se le contó y cómo se supo: el
     *  desglose por persona. Solo a pedido, porque un mes son miles de filas. */
    detalle?: boolean;
    /** [RESPALDO] Leer el registro de olas sin la caché de 5 minutos: lo pide el respaldo de
     *  productividad justo después de registrar el día. Ver `seguimiento/respaldoProductividad.ts`. */
    registroFresco?: boolean;
      // Se ignora: la URL del servidor sale siempre del entorno (ver list_databases).
      config?: { url?: string };
    };
    const { action, query = '', pickings = [] } = body;
    const dateFrom = body.dateFrom ?? '2026-05-01';
    const dateTo   = body.dateTo   ?? '2026-05-31';

    // Use server-side credentials exclusively
    let url      = SRV_URL;
    const db       = SRV_DB;
    const username = SRV_USERNAME;
    const apiKey   = SRV_API_KEY;

    // Auto-prepend https:// if needed
    if (url && !url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    /* ── list_databases ── */
    // Solo contra el servidor del entorno. Antes aceptaba una URL del cuerpo, y el servidor iba
    // a buscarla y devolvía parte de la respuesta en el error: servía para que alguien hiciera
    // que el servidor consultara direcciones internas. Ninguna pantalla manda esa URL.
    if (action === 'list_databases') {
      const targetUrl = url;
      if (!targetUrl) return NextResponse.json({ error: 'Ingresa la URL del servidor primero.' }, { status: 400 });
      const dbs = (await odooRpc(targetUrl, { service: 'db', method: 'list', args: [] })) as string[];
      return NextResponse.json({ databases: dbs });
    }

    if (!url || !db || !username || !apiKey) {
      return NextResponse.json({ error: 'Configuración Odoo no disponible en el servidor.' }, { status: 503 });
    }

    // Authenticate — usa caché de módulo para evitar un RPC por cada request.
    // El uid es el ID permanente del usuario en la DB de Odoo; no cambia salvo rotación
    // de credenciales. TTL de 24 h es conservador; en la práctica dura indefinidamente.
    let uid: number;
    {
      const nowMs = Date.now();
      if (_cachedUid !== null && nowMs < _uidExpiry && _cachedUidBase === baseOdoo(db)) {
        uid = _cachedUid;
      } else {
        const raw = (await odooRpc(url, {
          service: 'common',
          method: 'authenticate',
          args: [db, username, apiKey, {}],
        })) as number | false | null;

        if (!raw) {
          _cachedUid = null; // invalida caché ante credencial incorrecta
          return NextResponse.json({
            error: `Credenciales incorrectas para la base de datos "${baseOdoo(db)}". Verifica usuario y contraseña/API key.`,
          }, { status: 401 });
        }
        _cachedUid = raw;
        _cachedUidBase = baseOdoo(db);
        _uidExpiry = nowMs + UID_TTL_MS;
        uid = raw;
      }
    }

    /* ── test_connection: just verify auth works ── */
    if (action === 'test_connection') {
      return NextResponse.json({ ok: true, uid, message: `Conectado como UID ${uid}` });
    }

    /* ── search_operations ── */
    if (action === 'search_operations') {
      const domain: unknown[] = query ? [['name', 'ilike', query]] : [];

      const ops = (await odooRpc(url, {
        service: 'object',
        method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking', 'search_read', [domain], {
          fields: ['name', 'partner_id', 'state', 'scheduled_date', 'user_id'],
          limit: 15,
          order: 'name desc',
        }],
      })) as Array<{
        id: number;
        name: string;
        partner_id: [number, string] | false;
        state: string;
        scheduled_date: string | false;
        user_id: [number, string] | false;
      }>;

      const STATE_LABELS: Record<string, string> = {
        draft: 'Borrador', waiting: 'Esperando', confirmed: 'Confirmado',
        assigned: 'Listo', done: 'Hecho', cancel: 'Cancelado',
      };

      return NextResponse.json({
        operations: ops.map(op => ({
          id: op.id,
          name: op.name,
          partner: Array.isArray(op.partner_id) ? op.partner_id[1] : 'Sin destinatario',
          state: STATE_LABELS[op.state] ?? op.state,
          fecha: op.scheduled_date
            ? new Date(op.scheduled_date).toLocaleDateString('es-CL')
            : '',
          responsable: Array.isArray(op.user_id) ? op.user_id[1] : undefined,
        })),
      });
    }

    /* ── search_product ── */
    if (action === 'search_product') {
      const codigo = (query || '').replace(/[\[\]]/g, '').trim().toUpperCase();
      if (!codigo) return NextResponse.json({ error: 'Ingresa un código de producto' }, { status: 400 });

      const products = (await odooRpc(url, {
        service: 'object',
        method: 'execute_kw',
        args: [db, uid, apiKey, 'product.product', 'search_read',
          [[['default_code', '=', codigo]]],
          { fields: ['id', 'default_code', 'name'], limit: 1 },
        ],
      })) as Array<{ id: number; default_code: string | false; name: string }>;

      if (!products.length) return NextResponse.json({ productos: [] });

      const productId = products[0].id;
      let cantidadEsperada: number | undefined;

      const validPickings = (pickings as string[]).filter(p => p.trim());
      if (validPickings.length > 0) {
        try {
          const moves = (await odooRpc(url, {
            service: 'object',
            method: 'execute_kw',
            args: [db, uid, apiKey, 'stock.move', 'search_read',
              [[['picking_id.name', 'in', validPickings], ['product_id', '=', productId], ['state', '!=', 'cancel']]],
              { fields: ['product_uom_qty'], limit: 20 },
            ],
          })) as Array<{ product_uom_qty: number }>;
          if (moves.length > 0) {
            cantidadEsperada = moves.reduce((sum, m) => sum + (m.product_uom_qty || 0), 0);
          }
        } catch { /* no critico — cantidad queda undefined */ }
      }

      return NextResponse.json({
        productos: [{
          id: products[0].id,
          codigo: typeof products[0].default_code === 'string' ? products[0].default_code : codigo,
          nombre: products[0].name,
          cantidadEsperada,
        }],
      });
    }

    /* ── producto_detalle ── */
    // Para /admin/sistema › Productos de Odoo: nombre, código de barras, peso y medidas de un
    // producto, que el administrador guarda en `productos_bodega` para pesar bultos en Bodega.
    // Las medidas no son campos de serie en Odoo (dependen del módulo instalado): se pregunta una
    // vez qué campos existen y se piden solo esos, para que un campo ausente no tumbe la consulta.
    if (action === 'producto_detalle') {
      const codigo = normalizarCodigo(query || '');
      if (!codigo) return NextResponse.json({ error: 'Ingresa un código de producto' }, { status: 400 });

      if (!defProductoCache) {
        defProductoCache = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'product.product', 'fields_get', [], { attributes: ['type', 'string'] }],
        })) as DefinicionCampos;
      }
      const def = defProductoCache;
      const camposMedida = camposMedidaDe(def);

      const encontrados = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'product.product', 'search_read',
          [['|', ['default_code', '=', codigo], ['barcode', '=', (query || '').trim()]]],
          { fields: camposAPedir(def), limit: 2 },
        ],
      })) as Array<Record<string, unknown>>;

      if (!encontrados.length) return NextResponse.json({ producto: null });
      // Si el código calza con uno y el código de barras con otro, gana el código.
      const elegido = encontrados.find(r => typeof r.default_code === 'string' && normalizarCodigo(r.default_code) === codigo) ?? encontrados[0];
      const producto = productoDesdeOdoo(elegido, codigo, camposMedida);
      // Sin medidas: se leen todos los campos numéricos de este producto y se muestran en
      // /admin/sistema, para ver en qué campo las guarda este Odoo.
      if (producto.alto_cm == null && producto.ancho_cm == null && producto.largo_cm == null) {
        try {
          const numericos = Object.keys(def).filter(c => def[c]?.type === 'float' || def[c]?.type === 'integer' || esTextoDeMedida(def[c]));
          const [todo] = (await odooRpc(url, {
            service: 'object', method: 'execute_kw',
            args: [db, uid, apiKey, 'product.product', 'read', [[elegido.id]], { fields: numericos }],
          })) as Array<Record<string, unknown>>;
          if (todo) producto.otrosCampos = camposNumericosConValor(todo, def);
        } catch { /* solo diagnóstico */ }
      }
      return NextResponse.json({ producto });
    }

    /* ── get_picker_stats ── */
    if (action === 'get_picker_stats') {
      const pickerName = query;
      if (!pickerName) return NextResponse.json({ error: 'Nombre requerido' }, { status: 400 });

      const users = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'res.users', 'search_read',
          [[['name', '=', pickerName]]],
          { fields: ['id', 'name'], limit: 1 },
        ],
      })) as Array<{ id: number; name: string }>;

      if (!users.length) return NextResponse.json({ stats: null, message: 'Usuario no encontrado en Odoo' });
      const pickerUserId = users[0].id;

      const since = new Date(); since.setDate(since.getDate() - 90);
      const sinceStr = localDateStr(since) + ' 00:00:00';

      const [pickingGroups, doneThisWeek, discrepancias] = await Promise.all([
        odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'stock.picking', 'read_group',
            [[['user_id', '=', pickerUserId], ['create_date', '>=', sinceStr]]],
            ['state'], ['state'],
          ],
        }) as Promise<Array<{ state: string; state_count: number }>>,

        odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'stock.picking', 'search_count',
            [[['user_id', '=', pickerUserId], ['state', '=', 'done'],
              ['date_done', '>=', localDateStr(new Date(Date.now() - 7 * 864e5)) + ' 00:00:00']]],
          ],
        }) as Promise<number>,

        odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'stock.move.line', 'search_count',
            [[['picking_id.user_id', '=', pickerUserId], ['state', '=', 'done'],
              ['qty_done', '!=', ['product_uom_qty']]]],
          ],
        }).catch(() => 0) as Promise<number>,
      ]);

      const stateMap: Record<string, number> = {};
      for (const g of pickingGroups as Array<{ state: string; state_count: number }>) stateMap[g.state] = g.state_count;

      return NextResponse.json({
        stats: {
          userId: pickerUserId,
          userName: users[0].name,
          totalDone: stateMap['done'] ?? 0,
          totalAssigned: stateMap['assigned'] ?? 0,
          totalConfirmed: stateMap['confirmed'] ?? 0,
          totalWaiting: stateMap['waiting'] ?? 0,
          doneThisWeek: typeof doneThisWeek === 'number' ? doneThisWeek : 0,
          discrepancias: typeof discrepancias === 'number' ? discrepancias : 0,
        },
      });
    }

    /* ── picking_today_operations ── */
    // Antes hacía su propia consulta a Odoo (sin caché ni dedup) casi idéntica a la de
    // picking_batch_operations. Ahora ambas comparten getDayPickings (caché 30s + dedup),
    // y esta acción solo filtra el resultado por tienda en JS. query === '' devuelve TODAS
    // las tiendas — usado por /api/picking-store-progress para el semáforo completo.
    if (action === 'picking_today_operations') {
      const storeCod = (query || '').trim().toUpperCase();
      // El día lo puede pedir el cliente (día de trabajo del #734, o la apertura). Se valida
      // contra la misma ventana: hoy, o hasta 7 días atrás; el futuro nunca. Ver `diaDeOdoo.ts`.
      const todayStr = diaParaConsultarOdoo(body, localDateStr(new Date()));

      const dayPickings = await getDayPickings(todayStr, body.includeDoneToday ?? false);
      const pickings = storeCod ? dayPickings.filter(p => matchesStore(p, storeCod)) : dayPickings;

      return NextResponse.json({ pickings });
    }

    /* ── cruce_pesos_dia ──
       Los movimientos del día listos para el cruce Bodega ↔ Odoo. NO hace una consulta propia:
       reusa `getDayPickings`, que ya está cacheada y compartida con Picking. Pedir el cruce de una
       tienda o de todas cuesta lo mismo que no pedirlo.

       Solo los REALIZADOS: un movimiento que todavía no se hizo no tiene peso definitivo, y
       compararlo contra lo que hay en el andén daría una diferencia que no significa nada. */
    if (action === 'cruce_pesos_dia') {
      const fecha = typeof body.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.fecha)
        ? body.fecha : localDateStr(new Date());
      const dayPickings = await getDayPickings(fecha, true);
      const movimientos = dayPickings
        .filter(p => p.state === 'done')
        .map(p => ({ ref: p.name, origen: p.origin, destino: p.toLocation, kg: p.pesoTotal }));
      return NextResponse.json({ fecha, movimientos });
    }

    // [PLANILLA] Los movimientos de uno o varios días, para la planilla de Picking.
    //
    // Recibe VARIOS días porque una tienda de apertura tiene sus movimientos fechados en otro día
    // (62PLD los tuvo el 30/10 con la planilla del 03/11). Los días salen de
    // `agruparConsultasPorDia`, que ya es la regla de qué día pide cada tienda.
    //
    // Devuelve CRUDO, con el estado y el día de cada movimiento: filtrar y agrupar es de
    // `armarPlanilla` y `movimientosDesdeOdoo`, que son puros y testeados. Acá no se decide nada,
    // para que la regla de qué cuenta como trabajo viva en un solo lugar.
    //
    // A este endpoint NO se le aplica la ventana de 7 días de `diaDeOdoo.ts` (ver el comentario de
    // ese archivo): la fecha llega ya resuelta y se usa tal cual sobre `scheduled_date`.
    /* ── dias_con_trabajo ──
     *
     * Cuántos movimientos y cuántas tiendas tuvo cada día de una ventana. Alimenta el aviso de
     * días sin registrar, que necesita saber qué días TUVIERON trabajo para no avisar por un
     * sábado en el que no se trabajó.
     *
     * No se reutiliza `planilla_dia` porque topea en 4 fechas y devuelve los movimientos
     * enteros: para barrer diez días serían tres llamadas y unos 1.300 movimientos con todos
     * sus campos. Acá se traen DOS campos y se agrupa en JS.
     */
    if (action === 'dias_con_trabajo') {
      // `dateFrom`/`dateTo`, los mismos nombres que usa `picking_stats_range`.
      const desde = String(body.dateFrom ?? '').trim();
      const hasta = String(body.dateTo ?? '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
        return NextResponse.json({ ok: false, error: 'fechas inválidas' }, { status: 400 });
      }
      // Días de CHILE. Con `desde + ' 00:00:00'` Odoo leía el día UTC: la consulta arrancaba a las
      // 21:00 del día anterior, y esas horas armaban un «día» fantasma con pocos movimientos que
      // el aviso podía mostrar como pendiente. Ver `rangoChileParaOdoo`.
      const rango = rangoChileParaOdoo(desde, hasta);

      // El MISMO conjunto que mide Estadísticas y que usa la planilla del bono: lo define el
      // tipo de operación, no el texto del origen. Ver el comentario de `picking_stats_range`.
      //
      // Pero por día PROGRAMADO, que es el de la Planilla, y no por día de validación: una
      // apertura programada el viernes y validada el sábado hacía avisar ese sábado (62PLD, 31/10).
      // Ver la cabecera de `diasPendientes.ts`.
      const movs = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking', 'search_read', [[
          ['state', '=', 'done'],
          ['scheduled_date', '>=', rango.desde],
          ['scheduled_date', '<',  rango.hasta],
          ['picking_type_id.sequence_code', '=', 'DT'],
          ['origin', 'not ilike', 'AUDITORIA'],
          ['batch_id', '!=', false],
        ]], { fields: ['origin', 'scheduled_date'], limit: 8000 }],
      })) as FilaOdooAviso[];

      // De este conjunto, el aviso cuenta solo lo que la Planilla puede registrar: lo que tiene
      // sección. El domingo 29/11/2026 avisó por 11 «Abastecimiento de emergencia Black» con tanda
      // y sin sección, y la Planilla de ese día estaba vacía. Ver `agruparPorDia`.
      const dias = agruparPorDia(movimientosDelAviso(movs));

      return NextResponse.json({ ok: true, dias });
    }

    if (action === 'planilla_dia') {
      const pedidas: unknown = body.fechas;
      const fechas = Array.isArray(pedidas)
        ? [...new Set(pedidas.filter((d): d is string =>
            typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))]
        : [];
      if (fechas.length === 0) {
        return NextResponse.json({ ok: false, error: 'fechas inválidas' }, { status: 400 });
      }
      // Tope duro: hoy más una apertura son dos. Más de cuatro es un pedido mal armado y serían
      // cuatro consultas a Odoo por cada apertura de más.
      if (fechas.length > 4) {
        return NextResponse.json({ ok: false, error: 'demasiadas fechas' }, { status: 400 });
      }
      const movimientos: Array<Record<string, unknown>> = [];
      for (const fecha of fechas) {
        const ops = await getDayPickings(fecha, true);
        // [PLANILLA] La sección de los Agregados y Solicitudes cuyo origen no la dice: la de sus
        // productos. Solo de los que pasaron por una tanda, los únicos que la Planilla muestra.
        // Ver `planilla/columnaExtra.ts`.
        const porProductos = await seccionesPorProductos(
          ops.filter(p => p.batch !== '' && pideSeccionPorProductos(p.origin)).map(p => p.id));
        for (const p of ops) {
          movimientos.push({
            ref: p.name, origin: p.origin, estado: p.state,
            registros: p.registros, responsable: p.responsible,
            asignadoEn: p.assignedAt, validadoEn: p.dateDone,
            // [PLANILLA] El destino y el partner van porque `resolveStoreCode` los necesita: el
            // `origin` es texto escrito a mano y `location_dest_id` es dato estructurado. Ver el
            // comentario de `resolveStoreCode` en `picking-utils.ts`.
            toLocation: p.toLocation, partner: p.partner,
            // De qué movimiento quedó, si quedó de uno. Ver `backorders.ts`.
            backorderDe: p.backorderDe,
            // Si pasó por una tanda. Los Agregados, Extra y Solicitudes se muestran solo con tanda,
            // como en Estadísticas y el bono. Ver `extrasPlanilla.ts`.
            enTanda: p.batch !== '',
            // Y cuál: el nombre va por tanda cuando la cuenta tuvo varias en la tienda. Ver
            // `planilla/nombrePorTanda.ts`.
            tanda: p.batch || null,
            // El día que se pidió, no el `scheduled_date` crudo: es la clave con la que
            // `movimientosDesdeOdoo` decide si ese movimiento le corresponde a esa tienda.
            dia: fecha,
            // En qué columna se dibuja un agregado cuyo origen no dice la sección. Ver arriba.
            seccionProductos: porProductos[p.id] ?? null,
          });
        }
      }
      return NextResponse.json({ ok: true, movimientos });
    }

    /* ── packs_sin_reconocer ──
       [ESTADÍSTICAS › Revisión] La lista de los packs que la hoja del bono no reconoce (30/12/2026). Lo del período
       —movimientos y unidades de más— llega con `picking_stats_range` (`usoDePacks`). */
    if (action === 'packs_sin_reconocer') {
      return NextResponse.json({ ok: true, packs: await packsSinReconocerCacheados() });
    }

    /* ── congelados_unidades ──
       [PLANILLA] Las unidades COMO LA HOJA DEL BONO de los Congelados validados de uno o varios días, por
       referencia del movimiento. Las pide solo la vista Congelados de la Planilla, mientras se mira
       (decisión del 30/12/2026: unidades como en Estadísticas). Un día son unos 25 movimientos y 800 líneas:
       una llamada. La conversión es la misma de `conPacks` en `picking_stats_range`, con la lista de
       materiales en caché. Ver `planilla/congeladosDelDia.ts`. */
    if (action === 'congelados_unidades') {
      const pedidas: unknown = body.fechas;
      const fechas = Array.isArray(pedidas)
        ? [...new Set(pedidas.filter((d): d is string =>
            typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))]
        : [];
      // El mismo tope que `planilla_dia`, que es de donde salen estos días.
      if (fechas.length === 0 || fechas.length > 4) {
        return NextResponse.json({ ok: false, error: 'fechas inválidas' }, { status: 400 });
      }
      const refPorId = new Map<number, string>();
      for (const fecha of fechas) {
        for (const p of await getDayPickings(fecha, true)) {
          if (p.state === 'done' && esDeCongelados({ origin: p.origin, estado: p.state })) refPorId.set(p.id, p.name);
        }
      }
      const ids = [...refPorId.keys()];
      const unidades: Record<string, number> = {};
      if (ids.length) {
        const tabla = tablaDePacks(await packsCacheados());
        const lineas: LineaMovida[] = [];
        for (let i = 0; i < ids.length; i += 500) {
          const parte = (await odooRpc(url, {
            service: 'object', method: 'execute_kw',
            args: [db, uid, apiKey, 'stock.move.line', 'web_search_read',
              [[['picking_id', 'in', ids.slice(i, i + 500)], ['state', '=', 'done']],
               { picking_id: {}, product_id: {}, quantity: {} }], {}],
          })) as { records: Array<{ picking_id: number | false; product_id: number | false; quantity: number }> };
          for (const l of parte.records) {
            if (typeof l.picking_id === 'number' && typeof l.product_id === 'number') {
              lineas.push({ picking_id: l.picking_id, product_id: l.product_id, quantity: l.quantity });
            }
          }
        }
        for (const [id, u] of unidadesComoLaHoja(lineas, tabla)) {
          const ref = refPorId.get(id);
          if (ref) unidades[ref] = u.comoLaHoja;
        }
      }
      return NextResponse.json({ ok: true, unidades });
    }

    /* ── auditorias_dia ──
       Las AUDITORÍAS de uno o varios días, para la columna «Auditor» de la planilla.

       Va en su propia consulta y no en `planilla_dia` por una razón concreta: `getDayPickings`
       excluye las auditorías en el dominio de Odoo —`['origin','not ilike','AUDITORIA']`— y eso
       está bien, porque no son trabajo de picking y contarlas infla las unidades de quien
       audita. Sacar ese filtro afectaría a todos los módulos que la usan (el semáforo de Bodega,
       Control Cruce, Estadísticas). Así que las auditorías se piden aparte y se usan solo para
       poner el nombre.

       El dominio pide `ilike 'AUDI'` en vez de la palabra entera: el 19/11/2026 apareció una
       escrita «AUDIOTORIA», con la T y la O cambiadas de lugar. `esAuditoria` afina después, en
       `planilla/auditores.ts`. Son pocas filas —unas 50 por día—, así que la consulta es
       barata.

       Desde el 11/12/2026 pide también las auditorías cuyo ORIGEN dice ese día, aunque se hayan
       hecho después (65POF: apertura del jueves 10/12, auditada el viernes 11/12), y manda la hora
       de asignación y las líneas, para que la celda del auditor dibuje su reloj como la del picker.
       Ver «LO QUE NO ALCANZA A MOSTRAR» en `planilla/auditores.ts`. */
    if (action === 'auditorias_dia') {
      const pedidas: unknown = body.fechas;
      const fechas = Array.isArray(pedidas)
        ? [...new Set(pedidas.filter((d): d is string =>
            typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))].slice(0, 4)
        : [];
      if (fechas.length === 0) return NextResponse.json({ ok: true, auditorias: [] });

      const url = SRV_URL_PROCESSED, db = SRV_DB, apiKey = SRV_API_KEY, uid = _cachedUid;
      if (!uid || !url || !db || !apiKey) return NextResponse.json({ ok: true, auditorias: [] });

      type FilaAuditoria = {
        name: string; origin: string | false; state: string;
        user_id: [number, string] | false; date_done: string | false;
        location_dest_id: [number, string] | false; partner_id: [number, string] | false;
        batch_id: [number, string] | false; user_assigned_date: string | false; move_line_ids: number[];
        scheduled_date: string | false;
      };
      const porDia: Array<{ fecha: string; filas: FilaAuditoria[] }> = [];
      for (const fecha of fechas) {
        const { desde, hasta } = diaChileParaOdoo(fecha);
        // Las programadas o validadas ese día, O las de los movimientos de ese día: el origen lleva
        // la fecha del trabajo («… 65POF 10/12/2026»), se audite cuando se audite.
        const enOrigen = fechaParaOrigen(fecha);
        const filas = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'stock.picking', 'search_read', [[
            ['state', 'not in', ['draft', 'cancel']],
            ['origin', 'ilike', 'AUDI'],
            ...(enOrigen ? ['|'] : []),
            '|',
            '&', ['scheduled_date', '>=', desde], ['scheduled_date', '<', hasta],
            '&', ['date_done', '>=', desde], ['date_done', '<', hasta],
            ...(enOrigen ? [['origin', 'ilike', enOrigen]] : []),
          ]], { fields: ['name', 'origin', 'state', 'user_id', 'date_done', 'location_dest_id', 'partner_id',
                         'batch_id', 'user_assigned_date', 'move_line_ids', 'scheduled_date'], limit: 400 }],
        })) as FilaAuditoria[];
        porDia.push({ fecha, filas });
      }

      // La hora de asignación: la de Odoo o, si no la tiene, la creación de su tanda —el pase al
      // auditor—, igual que los movimientos de la planilla (`horaDeAsignacion`). Sin ella la celda
      // del auditor no tiene desde cuándo medir. Si la lectura falla, queda sin reloj, como antes.
      const tandasSinHora = [...new Set(porDia.flatMap(d => d.filas)
        .filter(f => typeof f.user_assigned_date !== 'string' && Array.isArray(f.batch_id))
        .map(f => (f.batch_id as [number, string])[0]))];
      const creacionDeSuTanda = new Map<number, string>();
      if (tandasSinHora.length) {
        try {
          const tandas = (await odooRpc(url, {
            service: 'object', method: 'execute_kw',
            args: [db, uid, apiKey, 'stock.picking.batch', 'read', [tandasSinHora], { fields: ['create_date'] }],
          })) as Array<{ id: number; create_date: string | false }>;
          for (const t of tandas) if (typeof t.create_date === 'string') creacionDeSuTanda.set(t.id, t.create_date);
        } catch { /* sin la hora de la tanda, la auditoría queda sin reloj */ }
      }

      // Una auditoría puede llegar en dos de los días pedidos —la de una apertura, por su origen y
      // por el día en que se hizo—: va una sola vez.
      const vistas = new Set<string>();
      const auditorias: Array<Record<string, unknown>> = [];
      for (const { fecha, filas } of porDia) {
        for (const f of filas) {
          if (vistas.has(f.name)) continue;
          vistas.add(f.name);
          auditorias.push({
            ref: f.name,
            origin: typeof f.origin === 'string' ? f.origin : '',
            estado: f.state,
            // Lo que Odoo muestra como «registros»: `move_line_ids`. Ver `MovimientoPlanilla.registros`.
            registros: Array.isArray(f.move_line_ids) ? f.move_line_ids.length : 0,
            responsable: Array.isArray(f.user_id) ? f.user_id[1] : '',
            asignadoEn: horaDeAsignacion(f.user_assigned_date,
              Array.isArray(f.batch_id) ? creacionDeSuTanda.get(f.batch_id[0]) : null),
            validadoEn: typeof f.date_done === 'string' ? f.date_done : null,
            // Qué día se hizo una que todavía no se valida: la franja «Auditado hoy, de otros días».
            programadoEn: typeof f.scheduled_date === 'string' ? f.scheduled_date : null,
            toLocation: Array.isArray(f.location_dest_id) ? String(f.location_dest_id[1] ?? '') : '',
            partner: Array.isArray(f.partner_id) ? String(f.partner_id[1] ?? '') : '',
            dia: fecha,
          });
        }
      }
      return NextResponse.json({ ok: true, auditorias });
    }

    /* ── auditoria_stats ──
       Las auditorías VALIDADAS de un período, por persona, para el chip «Auditoría» de Estadísticas
       (mockup del 11/12/2026, sección 8). Con los criterios con que se registran en la planilla de
       auditoría —referencia 99REC/DT/, validada, origen que empieza con AUD— y el nombre corregido en
       «¿Quién auditó?». La cuenta vive en `seguimiento/resumenAuditoria.ts`. */
    if (action === 'auditoria_stats') {
      // El período viaja en `dateFrom` y `dateTo`, como en `picking_stats_range`.
      const desde = String(body.dateFrom ?? '');
      const hasta = String(body.dateTo ?? '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || hasta < desde
          || (Date.parse(hasta) - Date.parse(desde)) / 86_400_000 > 62) {
        return NextResponse.json({ ok: false, error: 'Período inválido' }, { status: 400 });
      }
      const url = SRV_URL_PROCESSED, db = SRV_DB, apiKey = SRV_API_KEY, uid = _cachedUid;
      if (!uid || !url || !db || !apiKey) {
        return NextResponse.json({ ok: false, error: 'Odoo no está disponible' }, { status: 503 });
      }
      const TOPE = 3000;
      const filas = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking', 'search_read', [[
          ['state', '=', 'done'], ['name', '=like', '99REC/DT/%'], ['origin', '=ilike', 'AUD%'],
          ['date_done', '>=', diaChileParaOdoo(desde).desde], ['date_done', '<', diaChileParaOdoo(hasta).hasta],
        ]], { fields: ['name', 'origin', 'user_id', 'batch_id', 'user_assigned_date', 'date_done', 'move_line_ids',
                       'location_dest_id', 'partner_id'], limit: TOPE }],
      })) as Array<{
        name: string; origin: string | false; user_id: [number, string] | false; batch_id: [number, string] | false;
        user_assigned_date: string | false; date_done: string | false; move_line_ids: number[];
        location_dest_id: [number, string] | false; partner_id: [number, string] | false;
      }>;

      // Desde cuándo: la asignación de Odoo o la creación de su tanda (`horaDeAsignacion`).
      const tandasSinHora = [...new Set(filas
        .filter(f => typeof f.user_assigned_date !== 'string' && Array.isArray(f.batch_id))
        .map(f => (f.batch_id as [number, string])[0]))];
      const creacionDeSuTanda = new Map<number, string>();
      if (tandasSinHora.length) {
        try {
          const tandas = (await odooRpc(url, {
            service: 'object', method: 'execute_kw',
            args: [db, uid, apiKey, 'stock.picking.batch', 'read', [tandasSinHora], { fields: ['create_date'] }],
          })) as Array<{ id: number; create_date: string | false }>;
          for (const t of tandas) if (typeof t.create_date === 'string') creacionDeSuTanda.set(t.id, t.create_date);
        } catch { /* sin la hora de la tanda, esas auditorías cuentan sin tiempo */ }
      }

      // Los nombres: el de la cuenta, o el corregido en «¿Quién auditó?». Las correcciones se piden
      // desde siete días antes: la auditoría de una apertura se hace días después de sus movimientos,
      // y la corrección se guarda con el día de los movimientos.
      const canonicos: Record<string, string> = {};
      let correcciones: CorreccionAuditor[] = [];
      try {
        const sb = supabaseServer();
        const antes = new Date(Date.parse(`${desde}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
        const [n, c] = await Promise.all([
          sb.from('picker_canonical_names').select('key, display_name'),
          sb.from('auditoria_correcciones').select('fecha, cod, seccion, cuenta, persona').gte('fecha', antes).lte('fecha', hasta),
        ]);
        for (const r of n.data ?? []) if (r.key && r.display_name) canonicos[String(r.key)] = String(r.display_name);
        correcciones = (c.data ?? []) as CorreccionAuditor[];
      } catch (e) {
        // Sin la base, los nombres salen por cuenta: peor, pero no vacío.
        console.error('[auditoria_stats] nombres y correcciones', e);
      }
      const buscar = buscadorDeNombres(canonicos);
      const indice = indiceCorrecciones(correcciones);
      const items = filas
        .filter(f => typeof f.origin === 'string' && esAuditoria(f.origin))
        .map(f => paraResumen({
          ref: f.name,
          origin: f.origin as string,
          cuenta: Array.isArray(f.user_id) ? f.user_id[1] : '',
          asignadoEn: horaDeAsignacion(f.user_assigned_date, Array.isArray(f.batch_id) ? creacionDeSuTanda.get(f.batch_id[0]) : null),
          validadoEn: typeof f.date_done === 'string' ? f.date_done : null,
          lineas: Array.isArray(f.move_line_ids) ? f.move_line_ids.length : 0,
          toLocation: Array.isArray(f.location_dest_id) ? String(f.location_dest_id[1] ?? '') : '',
          partner: Array.isArray(f.partner_id) ? String(f.partner_id[1] ?? '') : '',
        }, cuenta => personaDeCuenta(buscar, cuenta), k => correccionPara(indice, k.dia, k.cod, k.seccion, k.cuenta)));
      return NextResponse.json({ ok: true, resumen: resumenDeAuditorias(items), truncado: filas.length >= TOPE });
    }

    /* ── movimientos_apertura ──
       Los movimientos de APERTURA de una tienda que siguen PREPARADOS, agrupados por el día en
       que Abastecimiento los dejó. Ver `aperturaOdoo.ts` para el porqué de cada filtro.

       Es una consulta PROPIA y no `getDayPickings`, porque esa pide un día y acá hay que mirar
       varios para descubrir en cuál está la carga. Devuelve los días por separado: quien llama
       elige uno. Nunca se suman entre sí. */
    if (action === 'movimientos_apertura') {
      const cod = String(body.cod ?? '').trim().toUpperCase();
      if (!cod) return NextResponse.json({ dias: [] });

      const hoy  = localDateStr(new Date());
      const dias = Math.min(14, Math.max(1, Number(body.dias) || 7));
      const desde = diaChileParaOdoo(fechaChileDe(new Date(Date.now() - dias * 864e5))).desde;
      // `hasta` es el FIN de hoy: una apertura puede estar fechada hoy mismo y aun así no haber
      // aparecido, si la tienda no está en el calendario.
      const hasta = diaChileParaOdoo(hoy).hasta;

      const url = SRV_URL_PROCESSED, db = SRV_DB, apiKey = SRV_API_KEY, uid = _cachedUid;
      if (!uid || !url || !db || !apiKey) return NextResponse.json({ dias: [], error: 'Odoo no disponible' });

      const filas = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking', 'search_read', [[
          // SOLO lo Preparado: lo procesado ya salió y lo cancelado no existe. Es la regla que
          // impide que los tres lotes de 63CAL se mezclen en una sola lista.
          ['state', '=', 'assigned'],
          ['origin', 'ilike', 'Apertura'],
          ['origin', 'not ilike', 'AUDITORIA'],
          ['scheduled_date', '>=', desde], ['scheduled_date', '<', hasta],
        ]], { fields: ['name', 'origin', 'scheduled_date', 'location_dest_id'], limit: 400, order: 'scheduled_date desc' }],
      })) as Array<{ name: string; origin: string | false; scheduled_date: string | false;
                     location_dest_id: [number, string] | false }>;

      const movs: MovimientoApertura[] = [];
      for (const f of filas) {
        const origin = typeof f.origin === 'string' ? f.origin : '';
        const destino = Array.isArray(f.location_dest_id) ? String(f.location_dest_id[1] ?? '') : '';
        // La misma pregunta que `matchesStore`: por el texto o por el destino. Un `ilike` de Odoo
        // no distingue 62PLD de 162PLD, así que se vuelve a comprobar acá.
        if (!origin.toUpperCase().includes(cod) && !destino.toUpperCase().includes(cod)) continue;
        if (!esApertura(origin)) continue;
        const iso = typeof f.scheduled_date === 'string' ? odooDateToISO(f.scheduled_date) : null;
        if (!iso) continue;
        movs.push({ ref: f.name, origin, dia: fechaChileDe(new Date(iso)) });
      }

      return NextResponse.json({ cod, dias: agruparAperturas(movs) });
    }

    /* ── picking_batch_operations ── */
    if (action === 'picking_batch_operations') {
      const rawCods = ((body.cods as string[] | undefined) ?? []).map(c => c.toUpperCase()).filter(Boolean);
      if (!rawCods.length) return NextResponse.json({ byStore: {} });

      // Mismo control que arriba: el día viene del cliente y se valida. Ver `diaDeOdoo.ts`.
      const todayStr         = diaParaConsultarOdoo(body, localDateStr(new Date()));
      const includeDoneToday = body.includeDoneToday ?? false;
      // Ordenar cods no cambia el resultado (ya no forma parte de la cache key), pero mantiene
      // el orden determinista del objeto byStore devuelto.
      const sortedCods = [...rawCods].sort();

      const dayPickings = await getDayPickings(todayStr, includeDoneToday);
      return NextResponse.json({ byStore: groupByStore(dayPickings, sortedCods) });
    }

    /* ── picking_stats_range ── */
    if (action === 'picking_stats_range') {
      /** Cuántos pickings se traen como máximo. Ver `truncado` en la respuesta. */
      const TOPE_PICKINGS = 8000;
      // ── EL MISMO CONJUNTO QUE LA PLANILLA DEL BONO ────────────────────────────────────────
      //
      // Antes esto filtraba por `origin ilike 'Abastecimiento'`, y el `origin` de Odoo es TEXTO
      // LIBRE. Eso hacía que la pantalla y la planilla con la que la jefatura paga el bono
      // —hoja «Tiempo Picking» de «Abastecimiento por Olas»— contaran cosas distintas, así que
      // los números nunca se podían comparar. Medido sobre octubre de 2026 el 13/11:
      //
      //     la planilla del jefe ...................................... 3.123 movimientos
      //     el filtro por `origin` .................................... 3.336
      //       de esos, 351 NO son del tipo «Despacho Tiendas»: son ajustes y faltantes
      //       con la palabra «abastecimiento» escrita a mano en el origen
      //     y le FALTABAN 179 que la planilla sí tiene, porque su origen no dice
      //       «Abastecimiento» sino «Agregado», «Solicitud de tienda» o «Pack»
      //
      // Lo que define el conjunto no es el texto del origen: es el TIPO DE OPERACIÓN. Los 3.123
      // movimientos de la planilla son, los 3.123, `BODEGA RECOLETA: Despacho Tiendas` con
      // `sequence_code = 'DT'` (hay un segundo tipo con el mismo nombre y código `DTP`, que en
      // octubre no tuvo ninguno).
      //
      // ── POR QUÉ SE EXIGE TANDA ────────────────────────────────────────────────────────────
      //
      // La planilla sale del reporte de tandas, así que solo trae lo que pasó por una. Con las
      // tres condiciones quedan 3.149 contra sus 3.123 — menos de un 1%.
      //
      // Y no se pierde nada medible: de las 4.095 operaciones de «Despacho Tiendas» que NO
      // tienen tanda, **8 tienen hora de asignación**. El resto no se podía medir de ninguna
      // forma —3.735 ni siquiera tienen origen— y solo engordaba «Ops» y el aviso de
      // «operaciones sin hora de asignación».
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
        return NextResponse.json({ error: 'fechas inválidas' }, { status: 400 });
      }
      // Días de CHILE. Odoo guarda `date_done` en UTC, y pedirle `dateFrom + ' 00:00:00'` cortaba
      // el día a las 21:00 de Chile (20:00 en invierno): lo validado después se contaba en el día
      // siguiente. Ver `rangoChileParaOdoo`.
      const rangoOdoo = rangoChileParaOdoo(dateFrom, dateTo);
      const domainPick: unknown[] = [
        ['state', '=', 'done'],
        ['date_done', '>=', rangoOdoo.desde],
        ['date_done', '<',  rangoOdoo.hasta],
        // Por el código de secuencia y no por el id: el id (1661) es de esta base y una copia
        // tendría otro. Medido: el camino punteado devuelve las mismas 3.149 filas en 1 s.
        ['picking_type_id.sequence_code', '=', 'DT'],
        ['origin', 'not ilike', 'AUDITORIA'],
        // Sin tanda no hay tiempo que medir — ver arriba. Se filtra en Odoo y no acá porque
        // baja el volumen de 7.244 a 3.149 y aleja el tope de 8.000 del período «Este mes».
        ['batch_id', '!=', false],
      ];

      // 1. Fetch all done pickings in range (user + timing)
      const rawPickings = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking', 'search_read', [domainPick], {
          // [RENDIMIENTO] `user_assigned_date` es desde cuándo cuenta el tiempo de la persona.
          // `scheduled_date` ya no se pide: era el día PLANIFICADO del movimiento y medir desde
          // ahí daba una duración que no es la de nadie.
          // `batch_id` decide el TIEMPO: a un picker se le asigna una tanda entera y sus
          // pedidos comparten el mismo lapso. Sin esto, cada pedido de la tanda contaba su
          // duración completa y las horas salían hasta 10 veces infladas. Ver
          // `seguimiento/tandasDeTrabajo.ts`, donde está medido contra Odoo y contra la
          // planilla con la que la jefatura paga el bono.
          // `origin` entra para poder repartir por ESPECIALIDAD: es de donde sale si el
          // movimiento fue de seco, chocolates o congelados. Ver `seguimiento/especialidad.ts`.
          // `scheduled_date`, `location_dest_id` y `partner_id` son para ATRIBUIR: el día del
          // bloque y la tienda con que se busca la fila del registro de olas. No miden tiempo.
          // Ver `seguimiento/atribucion.ts`.
          // `name` es para el desglose por persona: el pedido como lo conoce Odoo.
          fields: ['id', 'name', 'user_id', 'date_done', 'user_assigned_date', 'batch_id', 'origin',
                   'scheduled_date', 'location_dest_id', 'partner_id'],
          limit: TOPE_PICKINGS, order: 'id asc',
        }],
      })) as Array<{
        id: number;
        name: string;
        user_id: [number, string] | false;
        date_done: string | false;
        user_assigned_date: string | false;
        batch_id: [number, string] | false;
        origin: string | false;
        scheduled_date: string | false;
        location_dest_id: [number, string] | false;
        partner_id: [number, string] | false;
      }>;

      // El `not ilike 'AUDITORIA'` de arriba compara contra una palabra escrita a mano y deja
      // pasar las erratas: el 19/11/2026 una decía «AUDIOTORIA». Una auditoría colada acá no se
      // ve como un error — se ve como un picker que hizo 89 unidades más, y esas unidades son la
      // base del CPH y de la tendencia. Ver `esAuditoria`.
      // Lo de otras áreas tampoco —Meli, Walmart Full, la Web y Seremi—, por el origen o por el destino,
      // con la misma regla de la Planilla (decisiones del 24/12 y 29/12/2026). Se sacan acá, antes de
      // leer sus líneas, y así no llegan ni a la pantalla ni al respaldo. Ver `fueraDeEstadisticas`.
      const pickings = rawPickings.filter(p => {
        const origen = typeof p.origin === 'string' ? p.origin : '';
        const destino = Array.isArray(p.location_dest_id) ? String(p.location_dest_id[1] ?? '') : '';
        return !esAuditoria(origen) && !fueraDeEstadisticas(origen, destino);
      });

      if (!pickings.length) {
        return NextResponse.json({ stats: [], dateFrom, dateTo });
      }

      const pickingIds = pickings.map(p => p.id);

      // La hora de asignación de lo que nació a nombre de otro —aperturas, agregados, lo que se
      // reasigna—: Odoo deja `user_assigned_date` vacío y el tiempo se contaba como «sin medir».
      // Medido sobre 01/11 → 01/12/2026: 164 de 3.323 movimientos (4,9%), 3.693 SKU fuera del SKU
      // por hora, repartidos en casi todas las cuentas. Se usa la creación de su tanda, igual que
      // la Planilla desde el #848: ver `horaDeAsignacion`, donde está medido (701 de 703).
      const tandasSinHoraStats = [...new Set(pickings
        .filter(p => typeof p.user_assigned_date !== 'string' && Array.isArray(p.batch_id))
        .map(p => (p.batch_id as [number, string])[0]))];
      const creacionDeTandaStats = new Map<number, string>();
      // `false` = la hora de alguna tanda no se pudo leer. La pantalla sigue; el respaldo no copia un día así.
      let horasDeTanda = true;
      for (let i = 0; i < tandasSinHoraStats.length; i += 300) {
        try {
          const tandas = (await odooRpc(url, {
            service: 'object', method: 'execute_kw',
            args: [db, uid, apiKey, 'stock.picking.batch', 'read', [tandasSinHoraStats.slice(i, i + 300)], { fields: ['create_date'] }],
          })) as Array<{ id: number; create_date: string | false }>;
          for (const t of tandas) if (typeof t.create_date === 'string') creacionDeTandaStats.set(t.id, t.create_date);
        } catch (e) {
          // Esos movimientos quedan «sin medir», como antes.
          horasDeTanda = false;
          console.error('[picking_stats_range] creación de tandas', e);
        }
      }

      // 2. Unidades y líneas por picking, desde stock.move.line.
      //
      // ── POR LOTES, Y NO DE UNA ────────────────────────────────────────────────────────────
      //
      // Un `read_group` con los 3.343 ids de un mes en un solo `in` tardaba **56,6 segundos**;
      // en lotes de 500 tarda **6,3**, y devuelve exactamente los mismos grupos. Medido el
      // 09/11/2026 contra Odoo:
      //
      //     de una      1 llamada  · 3.343 grupos · 56.575 ms
      //     lotes 250  14 llamadas · 3.343 grupos ·  6.847 ms
      //     lotes 500   7 llamadas · 3.343 grupos ·  6.317 ms
      //     lotes 1000  4 llamadas · 3.343 grupos ·  7.821 ms
      //
      // Más llamadas y nueve veces menos tiempo: con una lista larga el planificador de Odoo
      // elige un plan malo, y partirla lo evita. El mínimo está cerca de 500.
      //
      // Esto era lo que hacía fallar «Este mes» con «Tiempo de espera agotado»: 58 segundos
      // contra un timeout de 90 ya estaba al límite, y desde que la pantalla pide también el
      // período anterior para la tendencia, los dos juntos lo pasaban.
      //
      // ── Y SE SUMA `quantity`, NO `qty_done` ───────────────────────────────────────────────
      //
      // `qty_done` existe y una línea leída de a una lo trae con su valor — pero es un campo
      // CALCULADO y NO ALMACENADO, y `read_group` solo sabe agregar columnas de la base.
      // Comprobado contra Odoo el 09/11/2026:
      //
      //     fields_get → qty_done  store: false   ·  quantity  store: true
      //
      // Odoo no da error: devuelve el grupo SIN la clave, así que `g.qty_done ?? 0` daba 0 en
      // todas. Por eso la columna «Unidades» mostraba 0 para todo el mundo, y con ella el
      // «Prom./op.», la barra de «Unidades por picker» y —lo más caro— el CPH con el que
      // `tendencia.ts` dice si alguien sube o baja, que es la misma métrica del bono.
      //
      // Sobre los mismos 20 movimientos del 09/11: `qty_done` sumó 0 y `quantity` sumó 12.145.
      const LOTE_IDS = 500;
      const mlGroups: GrupoMoveLine[] = [];
      for (let i = 0; i < pickingIds.length; i += LOTE_IDS) {
        const parte = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'stock.move.line', 'read_group',
            [
              [['picking_id', 'in', pickingIds.slice(i, i + LOTE_IDS)], ['state', '=', 'done']],
              ['quantity'],
              ['picking_id'],
            ],
            {},
          ],
        })) as typeof mlGroups;
        mlGroups.push(...parte);
      }

      // La traducción vive en `seguimiento/unidadesDeOdoo.ts`, que es puro y está testeado:
      // distingue «este movimiento no movió nada» de «Odoo no mandó el campo», que es la
      // diferencia que un `?? 0` borra y la que dejó esta pantalla en ceros.
      const ml = unidadesPorMovimiento(mlGroups);
      const mlByPicking = ml.porId;
      if (unidadesSonDudosas(ml)) {
        console.error('[picking_stats_range] Odoo no agregó `quantity` en NINGÚN grupo: ' +
          'el campo cambió y las unidades que siguen son ceros falsos.');
      }

      // 2b. Las unidades COMO LA HOJA DEL BONO, solo si la pantalla las pide. La hoja convierte cada
      //     línea con la lista de materiales —un pack cerrado vale 1—, así que hace falta cada línea
      //     con su producto y no la suma por movimiento del `read_group` de arriba. Medido el
      //     03/12/2026: 500 movimientos = 24.866 líneas en 0,75 s con `web_search_read` (ids, sin
      //     nombres); `search_read` tardaba 4,4 s y un `read_group` por producto, 16,5 s y 106 MB.
      //     Un mes son unas 175.000 líneas en 7 llamadas: medido entre 5 y 13,4 segundos más según la
      //     carga de Odoo. Ver `unidadesComoLaHoja.ts`.
      let packsPorMovimiento: Map<number, UnidadesDeMovimiento> | null = null;
      // [ESTADÍSTICAS › Revisión] Lo de cada pack que la hoja no reconoce en el período, con las mismas líneas.
      let usoDePacks: Record<string, UsoDelPack> | null = null;
      // El SKU como la hoja: productos distintos de cada movimiento, con las mismas líneas (30/12/2026). Ver
      // `productosPorMovimiento`. Sin `conPacks`, o si la lectura falla, `null`: el SKU queda en líneas, como antes.
      let productos: Map<number, number> | null = null;
      if (body.conPacks === true) {
        try {
          const packs = await packsCacheados();
          const tabla = tablaDePacks(packs);
          const lineas: LineaMovida[] = [];
          for (let i = 0; i < pickingIds.length; i += LOTE_IDS) {
            const parte = (await odooRpc(url, {
              service: 'object', method: 'execute_kw',
              args: [db, uid, apiKey, 'stock.move.line', 'web_search_read',
                [[['picking_id', 'in', pickingIds.slice(i, i + LOTE_IDS)], ['state', '=', 'done']],
                 { picking_id: {}, product_id: {}, quantity: {} }], {}],
            })) as { records: Array<{ picking_id: number | false; product_id: number | false; quantity: number }> };
            for (const l of parte.records) {
              if (typeof l.picking_id === 'number' && typeof l.product_id === 'number') {
                lineas.push({ picking_id: l.picking_id, product_id: l.product_id, quantity: l.quantity });
              }
            }
          }
          productos = productosPorMovimiento(lineas);
          packsPorMovimiento = unidadesComoLaHoja(lineas, tabla);
          usoDePacks = usoDePacksSinReconocer(packs, lineas, tabla);
        } catch (e) {
          // Sin esto la pantalla queda como siempre, con las unidades de Odoo; la respuesta lo dice
          // con `conPacks: false` en vez de mandar ceros que parezcan datos.
          console.error('[picking_stats_range] unidades como la hoja', e);
        }
      }

      // 3. Los nombres canónicos van A LA CUENTA, no al dibujo. En Odoo el responsable es la
      //    CUENTA de la pistola, y una persona que usó dos en el período salía en DOS filas con
      //    el mismo nombre en pantalla —la traducción pasaba recién al dibujar—, así que su
      //    ritmo real no estaba en ninguna de las dos. Fusionar acá también arregla los ritmos:
      //    se recalculan sobre la suma y no promediando dos promedios.
      const canonicos: Record<string, string> = {};
      // `nombre_olas` es como la hoja de olas escribe a cada persona: hace falta para traducir el
      // registro al nombre de la app. Ver `traductorDeRegistro`.
      let tablaNombres: Array<{ display_name?: string | null; nombre_olas?: string | null }> = [];
      // Si se pudo leer, para que la pantalla lo avise cuando no (27/12/2026). Supabase no lanza: un error
      // llega en `error`, y sin mirarlo la tabla vacía pasaba por una lectura buena.
      let nombresLeidos = false;
      try {
        const { data, error } = await supabaseServer()
          .from('picker_canonical_names').select('key, display_name, nombre_olas');
        if (error) throw new Error(error.message);
        tablaNombres = data ?? [];
        for (const r of data ?? []) {
          if (r.key && r.display_name) canonicos[String(r.key)] = String(r.display_name);
        }
        nombresLeidos = true;
      } catch (e) {
        // Sin la tabla las filas salen por cuenta, que es como estaban antes: peor, pero no
        // vacío. Un fallo de Supabase no puede dejar la pantalla de Estadísticas en blanco.
        console.error('[picking_stats_range] nombres canónicos', e);
      }

      // 4. QUIÉN usó cada cuenta cada día: el registro de olas. La tabla de nombres guarda UN dueño
      //    por cuenta —el de hoy—, y cuando una pistola cambia de manos el período entero pasaba al
      //    dueño nuevo: el 30/11 Pickers 1 pasó a otra persona y noviembre completo se fue con
      //    ella. Ver `seguimiento/atribucion.ts`. Siete días de margen a cada lado para el «día
      //    vecino». Si la hoja no responde, todo cae en el dueño actual, que es como estaba antes:
      //    peor, pero no vacío.
      const correr = (iso: string, dias: number) => {
        const [y, m, d] = iso.split('-').map(Number);
        return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
      };
      let idx = indiceRegistro([]);
      let registroOlas = false;
      try {
        // `registroFresco`: lo pide el respaldo de productividad justo DESPUÉS de registrar, cuando
        // la caché de 5 minutos todavía puede tener la hoja sin el día recién escrito. Ver
        // `seguimiento/respaldoProductividad.ts`.
        const leer = body.registroFresco === true ? leerRegistro : registroCacheado;
        idx = indiceRegistro(filasDeRegistro(
          await leer(correr(dateFrom, -7), correr(dateTo, 7))));
        registroOlas = true;
      } catch (e) {
        console.error('[picking_stats_range] registro de olas', e);
      }
      // 5. El dueño de cada cuenta, para lo que el registro todavía no dice (hoy, o un día sin
      //    registrar): el de la SECCIÓN del movimiento y del DÍA en que se programó, con su «vale
      //    desde». Sin la tabla `cuenta_duenos`, o sin cuentas configuradas, es el dueño de siempre.
      //    Ver `ajustes/duenosPorSeccion.ts`.
      let historialDeDuenos: CambioDueno[] = [];
      // `false` = la tabla está pero no se pudo leer. Sin la tabla (todavía no creada) no es una falla.
      let duenosLeidos = true;
      try {
        const h = await historialDuenos(supabaseServer());
        if (h.error) { duenosLeidos = false; console.error('[picking_stats_range] dueños por sección', h.error); }
        historialDeDuenos = h.filas ?? [];
      } catch (e) {
        duenosLeidos = false;
        console.error('[picking_stats_range] dueños por sección', e);
      }
      const resolverDueno = resolvedorDeDuenos(historialDeDuenos, canonicos);
      // Los días en que una cuenta tiene una persona en Seco y otra en Congelados: ahí las filas de olas
      // de un lado no dicen quién hizo el otro. Ver «UNA CUENTA CON UNA PERSONA EN CADA LADO» en atribucion.ts.
      const dividida = cuentaDivididaEn(resolverDueno);
      const duenoActual = (cuenta: string, op?: OpParaAtribuir) => personaDeCuenta(
        c => resolverDueno(c, seccionDeLado(op?.seccion === 'Congelados'), op?.dia ?? fechaChile()).persona, cuenta);
      const traducir = traductorDeRegistro(tablaNombres);

      // 4b. LO ANOTADO en Picking o en la Planilla —la tarjeta tienda + cuenta + día—, que manda
      //     sobre el registro de olas: ver `seguimiento/anotado.ts`. Con los mismos 7 días de margen
      //     que el registro, por lo programado antes del período. Si no se puede leer, todo sigue como
      //     antes: por olas y por el dueño de la cuenta.
      let anotados: ReturnType<typeof indiceAnotado> | undefined;
      try {
        const sb = supabaseServer();
        const pp = await sb.from('personas_picking').select('id, nombre, clave, apoyo, area, activo').eq('activo', true);
        // Sin la tabla de apoyos, la lista son los dueños de cuenta: un apoyo se reconoce igual por lo
        // escrito en la tarjeta (ver `quienDiceLaEtiqueta`).
        const lista = elegibles(canonicos, (pp.error ? [] : pp.data ?? []) as PersonaPicking[]);
        // Paginado: PostgREST corta en ~1000 filas sin avisar.
        const leerTarjetas = async (campos: string) => {
          const filas: Array<FilaNombreDePicking & { date: string }> = [];
          for (let desde = 0; ; desde += 1000) {
            const r = await sb.from('picking_session_state').select(campos)
              .gte('date', correr(dateFrom, -7)).lte('date', dateTo)
              // También los nombres por tanda (`P:<tanda>`): ningún otro tipo empieza con «P».
              .or(`tipo.eq.${TIPO_NOMBRE},tipo.is.null,tipo.like.${TIPO_NOMBRE}*`)
              .order('date').order('state_key').range(desde, desde + 999);
            if (r.error) return { error: r.error.message, filas };
            const parte = (r.data ?? []) as unknown as Array<FilaNombreDePicking & { date: string }>;
            filas.push(...parte);
            if (parte.length < 1000) return { error: null, filas };
          }
        };
        let t = await leerTarjetas('state_key, date, picker_label, tipo, updated_at, origen, cambiado_por');
        if (t.error && faltaTrazaDelNombre(t.error)) t = await leerTarjetas('state_key, date, picker_label, tipo, updated_at');
        if (t.error) throw new Error(t.error);
        anotados = indiceAnotado(t.filas, lista);
      } catch (e) {
        console.error('[picking_stats_range] lo anotado en Picking y la Planilla', e);
      }

      // El desglose por persona, solo si se pidió. Ver `PedidoDeEstadisticas`.
      const pedidos: PedidoDeEstadisticas[] | null = body.detalle === true ? [] : null;

      // 5. La cuenta vive en `seguimiento/rendimiento.ts`, que es puro y está testeado. Acá solo
      //    se traduce la forma de Odoo a la suya. Ver el comentario de ese archivo: la versión que
      //    estaba acá medía desde `scheduled_date`, descartaba el 14% en silencio y dividía la
      //    suma de las que contó por el total de todas.
      //
      //    Un movimiento repartido —congelados— entra una vez por persona, con su `peso`.
      const crudas = pickings.flatMap(p => {
          const ml = mlByPicking[p.id];
          const origin = typeof p.origin === 'string' ? p.origin : '';
          const base = {
            userId:   Array.isArray(p.user_id) ? p.user_id[0] : 0,
            userName: Array.isArray(p.user_id) ? p.user_id[1] : '',
            asignadoEn: horaDeAsignacion(p.user_assigned_date,
                          Array.isArray(p.batch_id) ? creacionDeTandaStats.get(p.batch_id[0]) : null),
            validadoEn: p.date_done,
            tanda: Array.isArray(p.batch_id) ? p.batch_id[1] : null,
            especialidad: especialidadDeOrigin(origin || null),
            units: ml?.units ?? 0,
            // El SKU: productos distintos, no líneas (30/12/2026). De acá salen también el respaldo y su «Resumen diario».
            lines: skuDelMovimiento(productos, p.id, ml?.lines ?? 0),
            ...(packsPorMovimiento ? {
              unitsHoja: packsPorMovimiento.get(p.id)?.comoLaHoja ?? 0,
              unitsTodosLosPacks: packsPorMovimiento.get(p.id)?.conTodosLosPacks ?? 0,
            } : {}),
          };
          if (!base.userName) return [base];
          const op = opParaAtribuir({
            cuenta: base.userName, origin,
            programado: p.scheduled_date, validado: p.date_done,
            toLocation: Array.isArray(p.location_dest_id) ? p.location_dest_id[1] : '',
            partner: Array.isArray(p.partner_id) ? p.partner_id[1] : '',
            especialidad: base.especialidad,
            tanda: base.tanda,
          });
          return atribuir(op, idx, duenoActual, anotados, dividida).map(a => {
            const persona = traducir(a.persona);
            // La fila de olas que dice otra persona que lo anotado, comparada con los nombres de la app.
            const olasDice = a.via === 'anotado' ? olasDiceOtra(persona, a.filaDeOlas, traducir) : undefined;
            pedidos?.push({
              pedido: p.name, cod: op.cod ?? '', seccion: op.seccion ?? null, origen: origin,
              cuenta: base.userName, lineas: base.lines, unidades: base.units,
              // Para la columna «Unidades hoja» del respaldo, solo si se pidió `conPacks`.
              ...(typeof base.unitsHoja === 'number' ? { unidadesHoja: base.unitsHoja } : {}),
              asignadoEn: base.asignadoEn,
              validadoEn: typeof base.validadoEn === 'string' ? base.validadoEn : null,
              persona, peso: a.peso, via: a.via,
              ...(a.apoyo ? { apoyo: true } : {}),
              ...(a.anotado ? { anotado: a.anotado } : {}),
              ...(olasDice ? { olasDice } : {}),
            });
            return { ...base, persona, peso: a.peso, via: a.via, ...(a.apoyo ? { apoyo: true } : {}),
                     ...(op.cod ? { cod: op.cod } : {}) };
          });
        });

      // Una persona, un nombre en la tabla, las áreas, el detalle y el respaldo: todo se cruza por él. Ver
      // `seguimiento/unSoloNombre.ts`.
      const conPersona = crudas.filter((o): o is typeof o & { persona: string } => 'persona' in o && typeof o.persona === 'string');
      const nombreDe = unSoloNombre(conPersona.map(o => o.persona), Object.values(canonicos));
      for (const o of conPersona) o.persona = nombreDe(o.persona);
      for (const p of pedidos ?? []) p.persona = nombreDe(p.persona);

      const { filas, sinMedir, sinResponsable, fueraDeTope } = rendimientoPorPicker(crudas, canonicos);
      // Las tandas abiertas más de 7 h: su tiempo ya quedó fuera del cálculo de arriba, y acá se
      // listan para ver quién se olvidó de validar. Ver `seguimiento/noValidadasATiempo.ts`.
      const noValidadasATiempo = tandasNoValidadasATiempo(crudas);

      // El mismo cálculo, una vez por especialidad. Se hace así y no reestructurando la
      // función porque es pura y barata —cuatro pasadas sobre un arreglo que ya está en
      // memoria— y porque las horas tienen que medirse DENTRO de cada especialidad: una tanda
      // pertenece a una sola (comprobado sobre las 2.294 del mes), así que partirla no inventa
      // nada. Repartir un total ya calculado sí lo habría inventado.
      const porEspecialidad = Object.fromEntries(ESPECIALIDADES.map(e =>
        [e, rendimientoPorPicker(crudas.filter(o => o.especialidad === e), canonicos).filas]));

      return NextResponse.json({
        // `total` son los movimientos MEDIDOS, ya sin las auditorías que se colaron por una
        // errata. `truncado`, en cambio, mira lo que Odoo devolvió de verdad: es lo que se
        // compara contra el tope.
        stats: filas, porEspecialidad, dateFrom, dateTo, total: pickings.length,
        // Lo que no se pudo medir se informa; la pantalla lo muestra en vez de esconderlo.
        sinMedir, sinResponsable,
        // Las operaciones de tandas abiertas más de 7 h (suman en los totales, no en el reloj) y la
        // lista de esas tandas, con sus dos fechas. Decisión del 24/12/2026.
        fueraDeTope, noValidadasATiempo,
        // El tope de 8.000 corta en silencio: un período más largo devolvería números BAJOS sin
        // ningún error, que es peor que no devolver nada. Octubre entero son 3.343, así que el
        // tope solo se alcanza con varios meses — pero cuando pase, hay que decirlo.
        truncado: rawPickings.length >= TOPE_PICKINGS,
        // Odoo no mandó la cantidad en ningún grupo: las unidades son ceros falsos y la pantalla
        // tiene que decirlo en vez de dibujarlos. Ver `unidadesDeOdoo.ts`.
        unidadesDudosas: unidadesSonDudosas(ml),
        // De dónde salió cada persona: el registro de olas, la cuenta ese día, el reparto, el día
        // vecino o el dueño actual. `registroOlas: false` = la hoja no respondió y todo es el dueño
        // actual de cada cuenta. Ver `seguimiento/atribucion.ts`.
        atribucion: resumenAtribucion(crudas),
        registroOlas,
        // `false` = no se pudo leer y la pantalla lo avisa (27/12/2026): la tabla de nombres, y lo anotado
        // en Picking y en la Planilla. Ver `seguimiento/cargaDeEstadisticas.ts`.
        nombres: nombresLeidos,
        anotado: anotados !== undefined,
        horasDeTanda,
        duenos: duenosLeidos,
        // Solo si se pidieron: `false` = se pidieron y Odoo no respondió, y las filas no las traen.
        ...(body.conPacks === true ? { conPacks: packsPorMovimiento !== null } : {}),
        ...(usoDePacks ? { usoDePacks } : {}),
        ...(pedidos ? { pedidos } : {}),
      });
    }

    /* ── picking_check_state ── */
    // Modo batch (pickings: string[] no vacío) — un solo RPC para refrescar N operaciones
    // en vez de N llamadas individuales (usado por "Actualizar todo"). Modo single (query)
    // se mantiene igual para el refresco individual de una sola operación.
    if (action === 'picking_check_state') {
      if (pickings.length > 0) {
        const names = pickings.map(s => s.trim()).filter(Boolean);
        if (!names.length) return NextResponse.json({ states: {} });
        const rows = (await odooRpc(url, {
          service: 'object',
          method: 'execute_kw',
          args: [db, uid, apiKey, 'stock.picking', 'search_read',
            [[['name', 'in', names]]],
            { fields: ['name', 'state', 'date_done'] },
          ],
        })) as Array<{ name: string; state: string; date_done: string | false }>;
        const states: Record<string, { state: string; dateDone: string | null }> = {};
        for (const r of rows) {
          states[r.name] = { state: r.state, dateDone: typeof r.date_done === 'string' ? r.date_done : null };
        }
        return NextResponse.json({ states });
      }
      if (!query) return NextResponse.json({ error: 'Referencia requerida' }, { status: 400 });
      const result = (await odooRpc(url, {
        service: 'object',
        method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking', 'search_read',
          [[['name', '=', query]]],
          { fields: ['name', 'state', 'date_done'], limit: 1 },
        ],
      })) as Array<{ id: number; name: string; state: string; date_done: string | false }>;
      if (!result.length) return NextResponse.json({ error: 'Operación no encontrada' }, { status: 404 });
      return NextResponse.json({
        state: result[0].state,
        dateDone: typeof result[0].date_done === 'string' ? result[0].date_done : null,
      });
    }

    /* ── debug_messages_picking — todos los mail.message de un picking ── */
    if (action === 'debug_messages_picking') {
      if (!query) return NextResponse.json({ error: 'Pasa el nombre del picking en query' }, { status: 400 });

      // Buscar el picking por nombre para obtener su ID
      const picks = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking', 'search_read',
          [[['name', '=', query.trim()]]],
          { fields: ['id', 'name', 'state', 'scheduled_date', 'date_done', 'create_date', 'origin'], limit: 1 },
        ],
      })) as Array<Record<string, unknown>>;

      if (!picks.length) return NextResponse.json({ error: `Picking "${query}" no encontrado` });
      const pickId = picks[0].id as number;

      // Todos los mail.message del picking, con todos los campos útiles
      const allMessages = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'mail.message', 'search_read',
          [[['model', '=', 'stock.picking'], ['res_id', '=', pickId]]],
          {
            fields: [
              'id', 'date', 'create_date', 'message_type',
              'mail_activity_type_id', 'subtype_id',
              'author_id', 'body',
            ],
            limit: 100,
            order: 'date asc',
          },
        ],
      })) as Array<Record<string, unknown>>;

      // Actividades PENDIENTES actuales (no completadas aún) del mismo picking
      let pendingActivities: Array<Record<string, unknown>> = [];
      try {
        pendingActivities = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'mail.activity', 'search_read',
            [[['res_model', '=', 'stock.picking'], ['res_id', '=', pickId]]],
            { fields: ['id', 'create_date', 'date_deadline', 'activity_type_id', 'user_id', 'summary', 'state'], limit: 20 },
          ],
        })) as Array<Record<string, unknown>>;
      } catch { /* si no tiene actividades pendientes */ }

      return NextResponse.json({
        picking: picks[0],
        messages: allMessages,
        pendingActivities,
      });
    }

    /* ── debug_activities — diagnóstico completo ── */
    if (action === 'debug_activities') {
      // A. Todos los tipos registrados en mail.activity.type
      const allTypes = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'mail.activity.type', 'search_read',
          [[]],
          { fields: ['id', 'name'], limit: 50 },
        ],
      })) as Array<Record<string, unknown>>;

      // B. Actividades PENDIENTES en stock.picking (mail.activity)
      const pending = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'mail.activity', 'search_read',
          [[['res_model', '=', 'stock.picking']]],
          {
            fields: ['id', 'res_name', 'user_id', 'activity_type_id', 'summary', 'date_deadline'],
            limit: 100,
            order: 'id desc',
          },
        ],
      })) as Array<Record<string, unknown>>;

      // C. Actividades COMPLETADAS — mail.message con body
      let done: Array<Record<string, unknown>> = [];
      try {
        done = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'mail.message', 'search_read',
            [[
              ['model', '=', 'stock.picking'],
              ['mail_activity_type_id', '!=', false],
            ]],
            {
              fields: ['id', 'res_id', 'record_name', 'author_id',
                       'mail_activity_type_id', 'date', 'body'],
              limit: 100,
              order: 'id desc',
            },
          ],
        })) as Array<Record<string, unknown>>;
      } catch { done = [{ error: 'mail.message no accesible' }]; }

      // D. Verificar nombres reales de los tipos 26, 27, 28
      let typeDetail: Array<Record<string, unknown>> = [];
      try {
        typeDetail = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'mail.activity.type', 'search_read',
            [[['id', 'in', [26, 27, 28]]]],
            { fields: ['id', 'name', 'summary', 'category', 'res_model'], limit: 10 },
          ],
        })) as Array<Record<string, unknown>>;
      } catch { typeDetail = [{ error: 'No se pudo leer mail.activity.type para esos IDs' }]; }

      return NextResponse.json({ allTypes, pending, done, typeDetail });
    }

    /* ── debug_responsable — traza la cadena de un INT picking específico ── */
    if (action === 'debug_responsable') {
      // query = nombre del picking INT, ej: "20CTC/INT/03084"
      if (!query) return NextResponse.json({ error: 'Pasa el nombre del picking en query' }, { status: 400 });

      // 1. Obtener el picking INT
      const intPick = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking', 'search_read',
          [[['name', '=', query]]],
          { fields: ['id', 'name', 'origin', 'user_id', 'picking_type_id', 'group_id'], limit: 1 },
        ],
      })) as Array<Record<string, unknown>>;

      if (!intPick.length) return NextResponse.json({ error: `Picking "${query}" no encontrado` });

      const pickId = intPick[0].id as number;

      // 2. Moves del picking
      const moves = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.move', 'search_read',
          [[['picking_id', '=', pickId]]],
          { fields: ['id', 'name', 'move_orig_ids', 'picking_id'], limit: 20 },
        ],
      })) as Array<Record<string, unknown>>;

      // 3. move_orig_ids detail
      const origMoveIds = moves.flatMap(m => (m.move_orig_ids as number[]) ?? []);
      let origMoves: Array<Record<string, unknown>> = [];
      let origPickings: Array<Record<string, unknown>> = [];
      if (origMoveIds.length) {
        origMoves = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'stock.move', 'read',
            [origMoveIds],
            { fields: ['id', 'name', 'picking_id', 'state'] },
          ],
        })) as Array<Record<string, unknown>>;

        const origPickIds = [...new Set(origMoves
          .map(m => Array.isArray(m.picking_id) ? (m.picking_id as [number,string])[0] : null)
          .filter((x): x is number => x !== null))];

        if (origPickIds.length) {
          origPickings = (await odooRpc(url, {
            service: 'object', method: 'execute_kw',
            args: [db, uid, apiKey, 'stock.picking', 'read',
              [origPickIds],
              { fields: ['id', 'name', 'user_id', 'picking_type_id', 'origin', 'state'] },
            ],
          })) as Array<Record<string, unknown>>;
        }
      }

      // 4. Pickings con el mismo origen (misma referencia de abastecimiento)
      const origin = intPick[0].origin as string | false;
      let sameOriginPickings: Array<Record<string, unknown>> = [];
      if (origin) {
        sameOriginPickings = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'stock.picking', 'search_read',
            [[['origin', '=', origin], ['id', '!=', pickId]]],
            { fields: ['id', 'name', 'user_id', 'picking_type_id', 'state'], limit: 10 },
          ],
        })) as Array<Record<string, unknown>>;
      }

      // Parseo de referencias del origin (igual que en get_control_activities)
      const rawOrigin = (intPick[0].origin as string) ?? '';
      const parsedRefs = rawOrigin.match(/[A-Z0-9]+(?:\/[A-Z0-9]+)+/g)
        ?? rawOrigin.split(',').map(r => r.trim()).filter(Boolean);

      // Buscar esos pickings por name
      let parentByName: Array<Record<string, unknown>> = [];
      if (parsedRefs.length) {
        parentByName = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'stock.picking', 'search_read',
            [[['name', 'in', parsedRefs]]],
            {
              fields: ['id', 'name', 'state', 'user_id', 'responsible_id', 'owner_id',
                       'date_done', 'location_id', 'location_dest_id', 'picking_type_id'],
              limit: 20,
            },
          ],
        })) as Array<Record<string, unknown>>;
      }

      return NextResponse.json({
        intPick: intPick[0], rawOrigin, parsedRefs,
        parentByName, moves, origMoves, origPickings, sameOriginPickings,
      });
    }

    /* ── get_control_activities ── */
    // Filtra pickings INT/MERMA por date_done en rango (fechaArmado).
    // Si incluyePendientes=true, también incluye pickings pendientes (scheduled_date en rango)
    // y sus mail.activity con estado VENCIDA/PLANIFICADO.
    if (action === 'get_control_activities') {

      // ── Helpers de parseo de body ──────────────────────────────────────
      function stripHtml(html: string): string {
        return html.replace(/<[^>]*>/g, '\n')
                   .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
                   .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
                   .replace(/\n+/g, '\n').trim();
      }
      function parseDetalle(html: string): string {
        // 1) <span ...>Faltantes</span> (con o sin atributos)
        const m1 = html.match(/<span[^>]*>(Faltantes|Sobrantes|Merma)<\/span>/i);
        if (m1) return m1[1];
        // 2) Cualquier tag: <b>Faltantes</b>, <em>Faltantes</em>, etc.
        const m2 = html.match(/<(?:b|strong|em|i|u|span|div|p)[^>]*>(Faltantes|Sobrantes|Merma)<\/(?:b|strong|em|i|u|span|div|p)>/i);
        if (m2) return m2[1];
        // 3) Texto plano sin tags (después de strip HTML)
        const text = stripHtml(html);
        const m3 = text.match(/\b(Faltantes|Sobrantes|Merma)\b/i);
        return m3 ? m3[1] : '';
      }
      function parseMovAjuste(html: string): string {
        const text = stripHtml(html);
        const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
        const idx = lines.findIndex(l => /ajuste\s*(realizado)?|ajustado/i.test(l));
        if (idx >= 0) {
          for (let i = idx + 1; i < Math.min(idx + 4, lines.length); i++) {
            if (/[A-Z0-9]+\/[A-Z]+\/\d+/i.test(lines[i])) return lines[i].trim();
          }
        }
        return '';
      }
      // ────────────────────────────────────────────────────────────────────

      const incluyePendientes = body.incluyePendientes === true;
      const dateFromStr = dateFrom + ' 00:00:00';
      const dateToStr   = dateTo   + ' 23:59:59';
      const today       = localDateStr(new Date());

      // 1. Tipos de actividad dinámicos (Faltantes/Sobrantes/Merma)
      //    Búsqueda flexible: trae todos los types y filtra en JS por keywords.
      let actTypeIds: number[] = [];
      const typeNameMap = new Map<number, string>();
      const DETALLE_KEYWORDS = ['faltante', 'sobrante', 'merma'];
      try {
        const allActTypes = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'mail.activity.type', 'search_read',
            [[]],
            { fields: ['id', 'name'], limit: 100 },
          ],
        })) as Array<{ id: number; name: string }>;
        const matched = allActTypes.filter(t =>
          DETALLE_KEYWORDS.some(kw => (t.name ?? '').toLowerCase().includes(kw))
        );
        actTypeIds = matched.map(t => t.id);
        for (const t of matched) typeNameMap.set(t.id, t.name);
      } catch (err) {
        console.error('[get_control_activities] error obteniendo tipos:', err);
      }

      // 2a. Pickings INT/MERMA completados en rango de date_done
      type PickingRecord = {
        id: number; name: string;
        user_id: [number, string] | false;
        origin: string | false; state: string;
        date_done: string | false; scheduled_date: string | false; create_date: string;
      };

      const completedPickings = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking', 'search_read',
          [['|', ['name', 'like', '/INT/'], ['name', 'like', '/MERMA/'],
            ['state', '=', 'done'],
            ['date_done', '>=', dateFromStr],
            ['date_done', '<=', dateToStr],
          ]],
          {
            fields: ['id', 'name', 'user_id', 'origin', 'state',
                     'date_done', 'scheduled_date', 'create_date'],
            limit: 2000,
          },
        ],
      })) as PickingRecord[];

      // 2b. Pickings INT/MERMA pendientes en rango de scheduled_date (si incluyePendientes)
      let pendingPickings: PickingRecord[] = [];
      if (incluyePendientes) {
        pendingPickings = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'stock.picking', 'search_read',
            [['|', ['name', 'like', '/INT/'], ['name', 'like', '/MERMA/'],
              ['state', 'not in', ['done', 'cancel']],
              ['scheduled_date', '>=', dateFromStr],
              ['scheduled_date', '<=', dateToStr],
            ]],
            {
              fields: ['id', 'name', 'user_id', 'origin', 'state',
                       'date_done', 'scheduled_date', 'create_date'],
              limit: 2000,
            },
          ],
        })) as PickingRecord[];
      }

      // Combinar y deduplicar
      const pickingMap = new Map<number, PickingRecord>();
      for (const p of [...completedPickings, ...pendingPickings]) {
        if (!pickingMap.has(p.id)) pickingMap.set(p.id, p);
      }
      const completedPickingIds = new Set(completedPickings.map(p => p.id));
      const allPickingIds = [...pickingMap.keys()];

      if (!allPickingIds.length) return NextResponse.json({ rows: [], total: 0 });

      // 3. Resolver filtro de usuario → partnerIds (mail.message) + userIds (mail.activity)
      let filterPartnerIds: number[] | null = null;
      let filterUserIds: number[] | null = null;

      if (query && query.trim()) {
        const matchUsers = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'res.users', 'search_read',
            [[['name', 'ilike', query.trim()]]],
            { fields: ['id', 'partner_id'], limit: 10 },
          ],
        })) as Array<{ id: number; partner_id: [number, string] | false }>;

        if (matchUsers.length) {
          filterUserIds = matchUsers.map(u => u.id);
          filterPartnerIds = matchUsers
            .map(u => Array.isArray(u.partner_id) ? u.partner_id[0] : null)
            .filter((id): id is number => id !== null);
        }
      }

      // 4a. Actividades COMPLETADAS — mail.message con activity type
      const msgDomain: unknown[] = [
        ['model', '=', 'stock.picking'],
        ['res_id', 'in', [...completedPickingIds]],
        ['mail_activity_type_id', '!=', false],
      ];
      if (actTypeIds.length)          msgDomain.push(['mail_activity_type_id', 'in', actTypeIds]);
      if (filterPartnerIds?.length)   msgDomain.push(['author_id', 'in', filterPartnerIds]);

      const messages = (await odooRpc(url, {
        service: 'object', method: 'execute_kw',
        args: [db, uid, apiKey, 'mail.message', 'search_read',
          [msgDomain],
          {
            fields: ['id', 'res_id', 'record_name', 'author_id',
                     'mail_activity_type_id', 'date', 'body'],
            limit: 2000, order: 'id desc',
          },
        ],
      })) as Array<{
        id: number; res_id: number; record_name: string;
        author_id: [number, string] | false;
        mail_activity_type_id: [number, string] | false;
        date: string; body: string;
      }>;

      type ParsedEntry = {
        msgId: number; pickingId: number; pickingName: string;
        storeCod: string; detalle: string; movAjuste: string;
        authorName: string; estado: 'COMPLETADO' | 'VENCIDA' | 'PLANIFICADO';
      };
      const parsed: ParsedEntry[] = [];

      for (const msg of messages) {
        const detalle = parseDetalle(msg.body ?? '');
        if (!detalle) {
          continue;
        }
        const pickingName = msg.record_name ?? '';
        parsed.push({
          msgId:      msg.id,
          pickingId:  msg.res_id,
          pickingName,
          storeCod:   pickingName.split('/')[0] ?? '',
          detalle,
          movAjuste:  parseMovAjuste(msg.body ?? ''),
          authorName: Array.isArray(msg.author_id) ? msg.author_id[1] : '',
          estado:     'COMPLETADO',
        });
      }

      // 4b. Actividades PENDIENTES — mail.activity (si incluyePendientes)
      let pendingActivitiesCount = 0;
      if (incluyePendientes && allPickingIds.length) {
        const actDomain: unknown[] = [
          ['res_model', '=', 'stock.picking'],
          ['res_id', 'in', allPickingIds],
        ];
        if (actTypeIds.length)        actDomain.push(['activity_type_id', 'in', actTypeIds]);
        if (filterUserIds?.length)    actDomain.push(['user_id', 'in', filterUserIds]);

        const pendingActivities = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'mail.activity', 'search_read',
            [actDomain],
            {
              fields: ['id', 'res_id', 'res_name', 'user_id',
                       'activity_type_id', 'summary', 'note', 'date_deadline'],
              limit: 2000,
            },
          ],
        })) as Array<{
          id: number; res_id: number; res_name: string | false;
          user_id: [number, string] | false;
          activity_type_id: [number, string] | false;
          summary: string | false; note: string | false;
          date_deadline: string | false;
        }>;

        for (const act of pendingActivities) {
          const typeId   = Array.isArray(act.activity_type_id) ? act.activity_type_id[0] : 0;
          // Solo usar el nombre del tipo si está en nuestro mapa de keywords.
          // activity_type_id[1] puede devolver nombres genéricos como "To Do" que no son detalles válidos.
          const typeName = typeNameMap.get(typeId) ?? '';
          const detalle = typeName
            || parseDetalle(typeof act.summary === 'string' ? act.summary : '')
            || parseDetalle(typeof act.note === 'string' ? act.note : '');
          if (!detalle) continue;

          // Usar nombre del picking desde el mapa (ya traído en paso 2)
          const pickingName =
            pickingMap.get(act.res_id)?.name
            ?? (typeof act.res_name === 'string' ? act.res_name : '')
            ?? '';

          const deadline = typeof act.date_deadline === 'string' ? act.date_deadline : '';
          const estado: 'VENCIDA' | 'PLANIFICADO' =
            (deadline && deadline < today) ? 'VENCIDA' : 'PLANIFICADO';

          parsed.push({
            msgId:      act.id,
            pickingId:  act.res_id,
            pickingName,
            storeCod:   pickingName.split('/')[0] ?? '',
            detalle:    detalle,
            movAjuste:  typeof act.note === 'string' ? parseMovAjuste(act.note) : '',
            authorName: Array.isArray(act.user_id) ? act.user_id[1] : '',
            estado,
          });
        }
        pendingActivitiesCount = pendingActivities.length;
      }

      if (!parsed.length) return NextResponse.json({ rows: [], total: 0 });

      // 5. Responsable Armado — cadena: INT picking → stock.move (move_orig_ids) →
      //    picking padre (ej: 99REC/DT/97060) → user_id del picker.
      const parsedPickingIds  = [...new Set(parsed.map(m => m.pickingId))];
      const respMap           = new Map<number, string>();
      const parentOriginMap   = new Map<number, string>();
      const parentDateDoneMap = new Map<number, string>();
      try {
        const intMoves = (await odooRpc(url, {
          service: 'object', method: 'execute_kw',
          args: [db, uid, apiKey, 'stock.move', 'search_read',
            [[['picking_id', 'in', parsedPickingIds], ['move_orig_ids', '!=', false]]],
            { fields: ['id', 'picking_id', 'move_orig_ids'], limit: 10000 },
          ],
        })) as Array<{ id: number; picking_id: [number, string] | false; move_orig_ids: number[] }>;

        const origIdsByPicking = new Map<number, number[]>();
        for (const m of intMoves) {
          if (!Array.isArray(m.move_orig_ids) || !m.move_orig_ids.length) continue;
          const pid = Array.isArray(m.picking_id) ? m.picking_id[0] : null;
          if (!pid) continue;
          origIdsByPicking.set(pid, (origIdsByPicking.get(pid) ?? []).concat(m.move_orig_ids));
        }

        const allOrigIds = [...new Set([...origIdsByPicking.values()].flat())];
        if (allOrigIds.length) {
          const origMoves = (await odooRpc(url, {
            service: 'object', method: 'execute_kw',
            args: [db, uid, apiKey, 'stock.move', 'read',
              [allOrigIds],
              { fields: ['id', 'picking_id'] },
            ],
          })) as Array<{ id: number; picking_id: [number, string] | false }>;

          const origMoveToParentPick = new Map<number, number>();
          for (const om of origMoves) {
            if (Array.isArray(om.picking_id)) origMoveToParentPick.set(om.id, om.picking_id[0]);
          }

          const parentPickingIds = [...new Set(origMoveToParentPick.values())];
          if (parentPickingIds.length) {
            const parentPickings = (await odooRpc(url, {
              service: 'object', method: 'execute_kw',
              args: [db, uid, apiKey, 'stock.picking', 'read',
                [parentPickingIds],
                { fields: ['id', 'name', 'user_id', 'origin', 'date_done'] },
              ],
            })) as Array<{ id: number; name: string; user_id: [number, string] | false; origin: string | false; date_done: string | false }>;

            const parentPickMap = new Map(parentPickings.map(pp => [pp.id, pp]));

            for (const [pickId, origIds] of origIdsByPicking) {
              for (const oid of origIds) {
                const parentPickId = origMoveToParentPick.get(oid);
                if (!parentPickId) continue;
                const pp = parentPickMap.get(parentPickId);
                if (!pp || !Array.isArray(pp.user_id)) continue;
                if (pp.name.includes('/INT/')) continue;
                respMap.set(pickId, pp.user_id[1]);
                parentOriginMap.set(pickId, typeof pp.origin === 'string' ? pp.origin : '');
                if (typeof pp.date_done === 'string') parentDateDoneMap.set(pickId, pp.date_done);
                break;
              }
            }
          }
        }
      } catch (err) {
        console.error('[get_control_activities] error en paso 5 (move_orig_ids):', err);
      }

      // 6. Construir filas finales
      const rows = parsed.map(m => {
        const p = pickingMap.get(m.pickingId);
        const responsableRaw =
          respMap.get(m.pickingId)
          ?? (p && Array.isArray(p.user_id) ? p.user_id[1] : '');
        const parentOrigin = parentOriginMap.get(m.pickingId) ?? '';
        const esAuditoria  = /^auditoria/i.test(parentOrigin);

        const fechaArmado =
          parentDateDoneMap.get(m.pickingId)
          ?? (p && typeof p.date_done === 'string' ? p.date_done : null)
          ?? (p && typeof p.scheduled_date === 'string' ? p.scheduled_date : null)
          ?? p?.create_date ?? '';

        const fechaDeclaracion =
          (p && typeof p.date_done === 'string' ? p.date_done : null)
          ?? p?.create_date ?? null;

        return {
          activityId:        m.msgId,
          pickingId:         m.pickingId,
          pickingName:       m.pickingName,
          storeCod:          m.storeCod,
          responsableArmado: esAuditoria ? '' : responsableRaw,
          fechaArmado,
          fechaDeclaracion,
          detalle:           m.detalle,
          movAjuste:         m.movAjuste,
          origin:            p && typeof p.origin === 'string' ? p.origin : '',
          state:             p?.state ?? '',
          auditado:          esAuditoria ? 'SI' : 'NO',
          auditorName:       esAuditoria ? responsableRaw : '',
          estado:            m.estado,
        };
      });

      const truncated =
        completedPickings.length === 2000 ||
        pendingPickings.length   === 2000 ||
        messages.length          === 2000 ||
        (incluyePendientes && pendingActivitiesCount === 2000);

      return NextResponse.json({ rows, total: rows.length, truncated });
    }

    /* ── store_movement_status ── */
    if (action === 'store_movement_status') {
      const now = new Date();
      const todayStr = localDateStr(now);

      // Reusar caché de picking_type_ids (cargada por picking_today_operations o batch)
      const todayKeyMS = localDateStr(now);
      if (_pickingTypeDateKey !== todayKeyMS) {
        try {
          const ptRows = (await odooRpc(url, {
            service: 'object', method: 'execute_kw',
            args: [db, uid, apiKey, 'stock.picking.type', 'search_read',
              [[['name', 'ilike', 'Despacho Tiendas']]],
              { fields: ['id'], limit: 10 },
            ],
          })) as Array<{ id: number }>;
          _pickingTypeIds    = ptRows.map(r => r.id);
          _pickingTypeDateKey = todayKeyMS;
        } catch { /* usa caché anterior */ }
      }
      const pickingTypeIds = _pickingTypeIds;

      const domain: unknown[] = [
        ['state', 'not in', ['draft', 'cancel']],
        ['scheduled_date', '>=', diaChileParaOdoo(todayStr).desde],
        ['scheduled_date', '<',  diaChileParaOdoo(todayStr).hasta],
        ['origin', 'not ilike', 'AUDITORIA'],
      ];
      if (pickingTypeIds.length > 0) {
        domain.push(['picking_type_id', 'in', pickingTypeIds]);
      } else {
        domain.push(['origin', 'ilike', 'Abastecimiento']);
      }

      const pickings = (await odooRpc(url, {
        service: 'object',
        method: 'execute_kw',
        args: [db, uid, apiKey, 'stock.picking', 'search_read', [domain], {
          fields: ['origin', 'state'],
          limit: 500,
        }],
      })) as Array<{ origin: string | false; state: string }>;

      const byStore: Record<string, { total: number; done: number }> = {};
      const storeNameRe = /Abastecimiento\s+\S+\s+(\S+)/i;
      for (const p of pickings) {
        const origin = typeof p.origin === 'string' ? p.origin : '';
        const m = origin.match(storeNameRe);
        const cod = m ? m[1].toUpperCase().replace(/[^A-Z0-9]/g, '') : origin.replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase();
        if (!cod) continue;
        if (!byStore[cod]) byStore[cod] = { total: 0, done: 0 };
        byStore[cod].total++;
        if (p.state === 'done') byStore[cod].done++;
      }

      const result = Object.entries(byStore).map(([cod, { total, done }]) => ({
        cod, total, done,
        status: total === 0 ? 'none' as const : done === total ? 'complete' as const : 'partial' as const,
      }));
      return NextResponse.json({ stores: result });
    }

    return NextResponse.json({ error: 'Acción no reconocida' }, { status: 400 });

  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error desconocido al conectar con Odoo';
    console.error('[/api/odoo]', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
