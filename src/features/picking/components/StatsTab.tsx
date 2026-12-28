'use client';

import { useState, useMemo, useCallback, useRef } from 'react';
import { RotateCcw, Printer, BarChart3 } from 'lucide-react';
import type { PedidoDeEstadisticas, PickerStatRow, StatsCache } from '../picking-types';
import type { TandaNoValidada } from '../seguimiento/noValidadasATiempo';
import { periodoAnterior, previoVigente } from '../seguimiento/tendencia';
import { STATS_CACHE_KEY } from '../picking-types';
import { rangoDe, diaLocal } from '../seguimiento/estadisticas';
import { fmtDuration, fmtSecs, isAllowedPicker, buildPickerKeyList } from '../picking-utils';
import { buscadorDeNombres } from '../seguimiento/nombreDeCuenta';
import { escapeHtml } from '@/lib/escapeHtml';
import { InlineConfirm } from './InlineConfirm';
import { avisoOdoo, motivoOdoo } from '../avisoOdoo';
import { VistaEstadisticas } from '../seguimiento/VistaEstadisticas';
import { avisosDeLaCarga } from '../seguimiento/cargaDeEstadisticas';
import { repartirPorListaDePickers } from '../seguimiento/filtroPickers';

type SortKey = keyof PickerStatRow;

interface Props {
  hasOdoo:        boolean;
  /** Odoo apagado a propósito por el administrador (distinto de nunca configurado) — M-07. */
  odooDesactivado?: boolean;
  canonicalNames: Record<string, string>;
  /** Escritorio: el rediseño (VistaEstadisticas). Teléfono: la tabla de siempre. */
  escritorio?: boolean;
  /** Lleva a Ajustes → Configuración desde el aviso de cuentas fuera de la lista de pickers.
   *  El aviso decía qué hacer y no llevaba. */
  onAbrirConfig?: () => void;
}

// Columnas de la tabla — en orden exacto pedido por el negocio.
// 'id' es único por columna (a diferencia de 'key', que ambas "Prom / Op" y "T. Prom / Pedido"
// comparten a propósito: son la misma métrica en distintas unidades, así que ordenan por el
// mismo campo) — se usa solo para saber en QUÉ columna mostrar la flecha ▲/▼.
const COLS: {
  id:    string;
  key:   SortKey;
  label: string;
  hint:  string;
  right: boolean;
  render: (row: PickerStatRow) => string | number;
  footer: (rows: PickerStatRow[]) => string | number;
}[] = [
  {
    id: 'ops', key: 'ops', label: 'Ops', hint: 'Operaciones completadas', right: true,
    render: r => r.ops,
    footer: rows => rows.reduce((s, r) => s + r.ops, 0),
  },
  {
    id: 'promOp', key: 'avgMinutesPerOp', label: 'Prom / Op', hint: 'Tiempo promedio por operación completa', right: true,
    render: r => fmtDuration(r.avgMinutesPerOp),
    footer: rows => fmtDuration(Math.round(rows.reduce((s, r) => s + r.avgMinutesPerOp, 0) / (rows.length || 1))),
  },
  {
    id: 'lineCount', key: 'lineCount', label: 'Cant. SKU', hint: 'Líneas / SKUs escaneados en el período', right: true,
    render: r => r.lineCount.toLocaleString('es-CL'),
    footer: rows => rows.reduce((s, r) => s + r.lineCount, 0).toLocaleString('es-CL'),
  },
  {
    id: 'avgSecondsPerLine', key: 'avgSecondsPerLine', label: 'T. Prom / SKU', hint: 'Tiempo promedio entre pistolazos (por SKU escaneado)', right: true,
    render: r => fmtSecs(r.avgSecondsPerLine),
    footer: rows => fmtSecs(Math.round(rows.reduce((s, r) => s + r.avgSecondsPerLine, 0) / (rows.length || 1))),
  },
  {
    id: 'units', key: 'units', label: 'Unidades', hint: 'Unidades movidas (qty done)', right: true,
    render: r => r.units.toLocaleString('es-CL'),
    footer: rows => rows.reduce((s, r) => s + r.units, 0).toLocaleString('es-CL'),
  },
  {
    id: 'tPromPedido', key: 'avgMinutesPerOp', label: 'T. Prom / Pedido', hint: 'Tiempo promedio por pedido completo', right: true,
    render: r => fmtSecs(Math.round(r.avgMinutesPerOp * 60)),
    footer: rows => fmtSecs(Math.round(rows.reduce((s, r) => s + r.avgMinutesPerOp * 60, 0) / (rows.length || 1))),
  },
];

export function StatsTab({ hasOdoo, odooDesactivado = false, canonicalNames, escritorio = false,
                          onAbrirConfig }: Props) {
  const [cacheInicial] = useState<StatsCache | null>(() => {
    if (typeof window === 'undefined') return null;
    try { return JSON.parse(localStorage.getItem(STATS_CACHE_KEY) ?? 'null') as StatsCache | null; }
    catch { return null; }
  });
  const [cache, setCache] = useState<StatsCache | null>(cacheInicial);
  /** Los pedidos del período, para el desglose por persona: se piden recién al abrirlo y se guardan
   *  por período. Ver `pedirPedidos`. */
  const pedidosRef = useRef<{ clave: string; promesa: Promise<PedidoDeEstadisticas[]> } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortColId, setSortColId] = useState<string>('name');
  const [sortAsc, setSortAsc] = useState(true);

  // El período arranca en el de las filas guardadas, para que título y números digan lo mismo.
  // Sin filas guardadas, «Este mes» calculado al abrir la pantalla. Era una constante del módulo,
  // fijada al cargar la página: con la aplicación abierta de un mes a otro quedaba en el anterior.
  const [mesActual] = useState(() => rangoDe('mes', new Date()));
  const [dateFrom,     setDateFrom]     = useState(cacheInicial?.desde ?? mesActual.desde);
  const [dateTo,       setDateTo]       = useState(cacheInicial?.hasta ?? mesActual.hasta);
  const [pendingFrom,  setPendingFrom]  = useState(cacheInicial?.desde ?? mesActual.desde);
  const [pendingTo,    setPendingTo]    = useState(cacheInicial?.hasta ?? mesActual.hasta);
  const [showDateConfirm, setShowDateConfirm] = useState(false);
  const datesChanged = pendingFrom !== dateFrom || pendingTo !== dateTo;

  const loadStats = useCallback(async (fromOverride?: string, toOverride?: string) => {
    if (!hasOdoo) return;
    setLoading(true); setError(null);
    const from = fromOverride ?? dateFrom;
    const to   = toOverride   ?? dateTo;
    try {
      // Los DOS períodos a la vez: el que se mira y el anterior (`periodoAnterior`: del mismo largo,
      // o los mismos días del mes anterior si es un mes), que es con el que se dice si cada persona
      // subió o bajó. En paralelo y no uno después del
      // otro: son dos consultas pesadas y en serie la pantalla tardaría el doble.
      const previo = periodoAnterior(from, to);
      // `conPacks` trae también las unidades como la hoja del bono (decisión del 24/12/2026). Solo
      // para el período que se mira: leer cada línea de Odoo le suma de 5 a 13 s a un mes, y el
      // período anterior sirve solo para las flechas, que van por SKU por hora.
      const pedir = (d: string, h: string, conPacks = false) => fetch('/api/odoo', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ action: 'picking_stats_range', dateFrom: d, dateTo: h, ...(conPacks ? { conPacks: true } : {}) }),
        signal:  AbortSignal.timeout(90_000),
      });
      const [res, resPrevio] = await Promise.all([
        pedir(from, to, true),
        pedir(previo.desde, previo.hasta).catch(() => null),
      ]);
      const data = (await res.json()) as {
        stats?: PickerStatRow[]; error?: string; sinMedir?: number; truncado?: boolean;
        unidadesDudosas?: boolean; porEspecialidad?: Record<string, PickerStatRow[]>;
        /** `false` = la hoja de olas no respondió y los nombres son los dueños actuales. */
        registroOlas?: boolean;
        /** `false` = no se pudo leer (27/12/2026): la tabla de nombres, lo anotado, las unidades como la hoja. */
        nombres?: boolean; anotado?: boolean; conPacks?: boolean;
        /** Las tandas abiertas más de 7 h (#935): la lista «No validadas a tiempo». */
        noValidadasATiempo?: TandaNoValidada[] };
      if (!res.ok || data.error) throw new Error(data.error ?? 'Error Odoo');
      // Si el período anterior falla, la pantalla sigue andando SIN tendencia. Es un dato de
      // contexto: que falte no puede dejar sin ver los números del período que se pidió.
      const dPrevio = resPrevio?.ok
        ? await resPrevio.json().catch(() => null) as { stats?: PickerStatRow[]; porEspecialidad?: Record<string, PickerStatRow[]> } | null
        : null;
      const newCache: StatsCache = { cachedAt: new Date().toISOString(), rows: data.stats ?? [], desde: from, hasta: to,
        rowsPrevio: dPrevio?.stats ?? undefined, previoDesde: previo.desde, previoHasta: previo.hasta,
        sinMedir: data.sinMedir, truncado: data.truncado, unidadesDudosas: data.unidadesDudosas,
        porEspecialidad: data.porEspecialidad, porEspecialidadPrevio: dPrevio?.porEspecialidad ?? undefined,
        registroOlas: data.registroOlas, noValidadasATiempo: data.noValidadasATiempo,
        // Qué llegó, para avisar lo que no (`cargaDeEstadisticas.ts`). El período anterior falla en
        // silencio a propósito —la pantalla sigue sin flechas—, pero ahora se dice.
        llegoPrevio: Array.isArray(dPrevio?.stats), llegaronNombres: data.nombres, llegoAnotado: data.anotado,
        llegoConPacks: data.conPacks };
      setCache(newCache);
      // Números nuevos: el desglose guardado ya no es el de esta tabla.
      pedidosRef.current = null;
      localStorage.setItem(STATS_CACHE_KEY, JSON.stringify(newCache));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error desconocido');
    } finally {
      setLoading(false);
    }
  }, [hasOdoo, dateFrom, dateTo]);

  const fmtDateLabel = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });

  function confirmDateChange() {
    setDateFrom(pendingFrom); setDateTo(pendingTo);
    setCache(null); localStorage.removeItem(STATS_CACHE_KEY);
    void loadStats(pendingFrom, pendingTo);
    setShowDateConfirm(false);
  }

  // Pickers "conocidos" = built-in + custom agregados desde Config → así los pickers nuevos
  // (Pickers 19, Mario Patiño…) también aparecen en Estadísticas.
  const knownPickers = useMemo(
    () => new Set(buildPickerKeyList(canonicalNames).map(k => k.toLowerCase().trim())),
    [canonicalNames],
  );

  // El nombre configurado, con la misma tolerancia a mayúsculas que el filtro de abajo: Odoo
  // devuelve «Control Interno» donde la tabla dice «control interno». Ver `nombreDeCuenta.ts`.
  const buscarNombre = useMemo(() => buscadorDeNombres(canonicalNames), [canonicalNames]);

  // La pregunta se le hace a la CUENTA de Odoo, no al nombre de la fila. Desde el #788 la fila
  // se llama como la PERSONA, y ninguna persona está en una lista de cuentas: preguntando por el
  // nombre se caían todas menos «control interno» —la única entrada cuyo `key` es igual a su
  // `display_name`—, y eso era lo único que quedaba en pantalla. Ver `filtroPickers.ts`.
  const esDePickers = useCallback(
    (cuenta: string) => isAllowedPicker(cuenta) || knownPickers.has(cuenta.toLowerCase().trim()),
    [knownPickers],
  );

  const reparto = useMemo(
    () => repartirPorListaDePickers(cache?.rows ?? [], esDePickers),
    [cache, esDePickers],
  );

  // El período anterior se filtra IGUAL. Comparar filas filtradas contra filas sin filtrar
  // metía en el resumen «▲ subieron / ▼ bajaron» a gente que la tabla no muestra. Y solo si es
  // el período que hoy corresponde (`previoVigente`): un cache viejo puede traer el de otra regla.
  const previoFiltrado = useMemo(
    () => (cache?.rowsPrevio && previoVigente(cache)
      ? repartirPorListaDePickers(cache.rowsPrevio, esDePickers).dentro : null),
    [cache, esDePickers],
  );
  // Con un chip puesto, la flecha compara contra la MISMA especialidad del período anterior (ver
  // `previoDelChip`). Sin el filtro de pickers, igual que las filas del chip que se muestran.
  const porEspecialidadPrevio = useMemo(
    () => (cache?.porEspecialidadPrevio && previoVigente(cache) ? cache.porEspecialidadPrevio : null),
    [cache],
  );

  const sorted = useMemo(() => {
    return [...reparto.dentro].sort((a, b) => {
      const av = a[sortKey], bv = b[sortKey];
      const cmp = typeof av === 'string' ? (av as string).localeCompare(bv as string) : (av as number) - (bv as number);
      return sortAsc ? cmp : -cmp;
    });
  }, [reparto, sortKey, sortAsc]);

  const handleSort = (key: SortKey, colId: string = key) => {
    if (sortKey === key) setSortAsc(v => !v);
    else { setSortKey(key); setSortAsc(key === 'name'); }
    setSortColId(colId);
  };

  const cachedAt = cache?.cachedAt
    ? new Date(cache.cachedAt).toLocaleString('es-CL', { timeZone: 'America/Santiago', hour12: false, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : null;

  function exportStats() {
    if (!sorted.length) return;
    const win = window.open('', '_blank');
    if (!win) return;
    const fmt = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
    const rows = sorted.map((r, i) => {
      const confName = buscarNombre(r.name);
      return `<tr class="${i % 2 === 0 ? '' : 'alt'}">
<td class="name">${escapeHtml(r.name)}${confName ? `<span class="conf"> · ${escapeHtml(confName)}</span>` : ''}</td>
<td class="r">${r.ops}</td>
<td class="r">${fmtDuration(r.avgMinutesPerOp)}</td>
<td class="r">${r.lineCount.toLocaleString('es-CL')}</td>
<td class="r">${fmtSecs(r.avgSecondsPerLine)}</td>
<td class="r">${r.units.toLocaleString('es-CL')}</td>
<td class="r">${fmtSecs(Math.round(r.avgMinutesPerOp * 60))}</td>
</tr>`;
    }).join('');
    win.document.write(`<!DOCTYPE html><html lang="es"><head>
<meta charset="utf-8"><title>Estadísticas Pickers</title>
<style>
@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,sans-serif;font-size:13px;color:#111}
header{display:flex;align-items:flex-end;justify-content:space-between;margin-bottom:14px;padding-bottom:10px;border-bottom:2px solid #1E293B}
h1{font-size:20px;font-weight:900;color:#1E293B}.sub{font-size:12px;color:#666;margin-top:3px}
.meta{font-size:11px;color:#999;text-align:right;line-height:1.6}
table{width:100%;border-collapse:collapse;font-size:12px}
th{background:#1E293B;color:#fff;padding:8px 10px;font-weight:600;text-align:left;white-space:nowrap}
th.r,td.r{text-align:right}td{padding:7px 10px;border-bottom:1px solid #E2E8F0}
td.name{font-weight:600;color:#1E293B}.conf{font-weight:400;color:#94A3B8;font-size:11px}
td.r{font-family:monospace}tr.alt td{background:#F8FAFC}
tfoot td{background:#F1F5F9!important;font-weight:700;border-top:2px solid #E2E8F0;color:#1E293B}
footer{margin-top:10px;font-size:10px;color:#999;text-align:right}
.print-btn{margin-top:14px;padding:8px 22px;background:#1E293B;color:#fff;border:none;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer}
@media print{.print-btn{display:none}}
</style></head><body>
<header>
<div><h1>Estadísticas de Pickers — KiosClub</h1>
<div class="sub">Período: ${fmt(dateFrom)} — ${fmt(dateTo)}</div></div>
<div class="meta">Generado: ${new Date().toLocaleString('es-CL')}<br>${sorted.length} pickers · ${sorted.reduce((s, r) => s + r.ops, 0)} operaciones</div>
</header>
<table>
<thead><tr>
<th>Nombre</th><th class="r">Ops</th><th class="r">Prom/Op</th>
<th class="r">Cant.SKU</th><th class="r">T.Prom/SKU</th>
<th class="r">Unidades</th><th class="r">T.Prom/Pedido</th>
</tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr>
<td>TOTAL / PROMEDIO</td>
<td class="r">${sorted.reduce((s, r) => s + r.ops, 0)}</td>
<td class="r">${fmtDuration(Math.round(sorted.reduce((s, r) => s + r.avgMinutesPerOp, 0) / (sorted.length || 1)))}</td>
<td class="r">${sorted.reduce((s, r) => s + r.lineCount, 0).toLocaleString('es-CL')}</td>
<td class="r">${fmtSecs(Math.round(sorted.reduce((s, r) => s + r.avgSecondsPerLine, 0) / (sorted.length || 1)))}</td>
<td class="r">${sorted.reduce((s, r) => s + r.units, 0).toLocaleString('es-CL')}</td>
<td class="r">${fmtSecs(Math.round(sorted.reduce((s, r) => s + r.avgMinutesPerOp * 60, 0) / (sorted.length || 1)))}</td>
</tr></tfoot>
</table>
<footer>KiosClub · Exportado el ${new Date().toLocaleString('es-CL')}</footer>
<button class="print-btn" onclick="window.print()">Imprimir</button>
</body></html>`);
    win.document.close();
  }

  // El desglose por persona: los pedidos del período con a quién se contó cada uno. Se pide recién
  // al abrirlo —un mes son miles de pedidos y no hacen falta para mirar la tabla— y se guarda por
  // período, así abrir a otra persona no lo vuelve a pedir. Un error no se guarda: se reintenta.
  const pedirPedidos = useCallback((): Promise<PedidoDeEstadisticas[]> => {
    const clave = `${dateFrom}|${dateTo}`;
    if (pedidosRef.current?.clave === clave) return pedidosRef.current.promesa;
    const promesa = fetch('/api/odoo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'picking_stats_range', dateFrom, dateTo, detalle: true }),
      signal: AbortSignal.timeout(90_000),
    }).then(async r => {
      const d = await r.json().catch(() => ({})) as { pedidos?: PedidoDeEstadisticas[]; error?: string };
      if (!r.ok || d.error) throw new Error(d.error ?? `No se pudo traer el detalle (error ${r.status})`);
      return d.pedidos ?? [];
    });
    promesa.catch(() => { if (pedidosRef.current?.clave === clave) pedidosRef.current = null; });
    pedidosRef.current = { clave, promesa };
    return promesa;
  }, [dateFrom, dateTo]);

  // ─── Render ────────────────────────────────────────────────────────────────

  if (escritorio) {
    return (
      <VistaEstadisticas rows={sorted} rowsPrevio={previoFiltrado} onAbrirConfig={onAbrirConfig}
        pedirPedidos={pedirPedidos}
        porEspecialidad={cache?.porEspecialidad} porEspecialidadPrevio={porEspecialidadPrevio}
        canonicalNames={canonicalNames} desde={dateFrom} hasta={dateTo}
        onPeriodo={(desde, hasta) => {
          // Lo mismo que «Aplicar» con fechas a mano: el período nuevo reemplaza al guardado.
          setPendingFrom(desde); setPendingTo(hasta); setDateFrom(desde); setDateTo(hasta);
          setCache(null); localStorage.removeItem(STATS_CACHE_KEY);
          void loadStats(desde, hasta);
        }}
        onActualizar={() => void loadStats()} onImprimir={exportStats}
        cargando={loading} hayDatos={!!cache} actualizadoEn={cache?.cachedAt ?? null} error={error}
        avisos={avisosDeLaCarga({ previo: cache?.llegoPrevio, nombres: cache?.llegaronNombres,
                                  anotado: cache?.llegoAnotado, conPacks: cache?.llegoConPacks })}
        sinMedir={cache?.sinMedir ?? 0}
        truncado={cache?.truncado} unidadesDudosas={cache?.unidadesDudosas}
        registroOlas={cache?.registroOlas}
        noValidadas={cache?.noValidadasATiempo}
        fueraDeLista={reparto}
        sinOdoo={hasOdoo ? null : avisoOdoo(motivoOdoo(odooDesactivado), 'no se pueden cargar las estadísticas')} />
    );
  }

  return (
    <div className="flex flex-col flex-1 overflow-hidden">

      {/* Header */}
      <div className="flex-shrink-0 px-4 pt-4 pb-3 border-b" style={{ borderColor: '#E2E8F0' }}>
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div>
            <div className="text-[15px] font-semibold" style={{ color: '#1E293B' }}>
              Estadísticas de pickers
            </div>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <input type="date" value={pendingFrom} max={diaLocal(new Date())} onChange={e => setPendingFrom(e.target.value)}
                className="border rounded px-2 py-1 text-[13px] outline-none cursor-pointer"
                style={{ borderColor: '#E2E8F0', color: '#334155', background: '#fff' }} />
              <span className="text-[13px]" style={{ color: '#94A3B8' }}>—</span>
              <input type="date" value={pendingTo} max={diaLocal(new Date())} onChange={e => setPendingTo(e.target.value)}
                className="border rounded px-2 py-1 text-[13px] outline-none cursor-pointer"
                style={{ borderColor: '#E2E8F0', color: '#334155', background: '#fff' }} />
              {datesChanged && (
                <button onClick={() => setShowDateConfirm(true)}
                  className="px-3 py-1 rounded text-[13px] font-medium cursor-pointer"
                  style={{ background: '#1E40AF', color: '#fff', border: 'none' }}>
                  Aplicar
                </button>
              )}
            </div>
            {showDateConfirm && (
              <div className="mt-2 max-w-md">
                <InlineConfirm
                  message={`Cambiar el período a ${fmtDateLabel(pendingFrom)} — ${fmtDateLabel(pendingTo)}? Esto borrará los datos en caché.`}
                  confirmLabel="Cambiar" onCancel={() => setShowDateConfirm(false)} onConfirm={confirmDateChange}
                />
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {cachedAt && (
              <span className="text-[12px]" style={{ color: '#94A3B8' }}>
                Actualizado: <span className="font-medium" style={{ color: '#64748B' }}>{cachedAt}</span>
              </span>
            )}
            {sorted.length > 0 && (
              <button onClick={exportStats}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded text-[13px] font-medium cursor-pointer"
                style={{ background: '#2563EB', color: '#fff', border: 'none' }}>
                <Printer size={13} /> Exportar
              </button>
            )}
            <button onClick={() => void loadStats()} disabled={loading || !hasOdoo}
              title={!hasOdoo ? 'Las estadísticas salen de Odoo, que ahora no está disponible' : undefined}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-[13px] font-medium cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              style={{ background: '#1E293B', color: '#fff', border: 'none' }}>
              <RotateCcw size={13} className={loading ? 'animate-spin' : ''} />
              {loading ? 'Cargando…' : !hasOdoo ? 'Odoo no disponible' : cache ? 'Actualizar' : 'Cargar datos'}
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 px-4 pb-4">

        {/* Alertas */}
        {!hasOdoo && (() => {
          // [M-07] El mismo aviso que ve Seco, con lo que se pierde acá (ver avisoOdoo.ts).
          const a = avisoOdoo(motivoOdoo(odooDesactivado), 'no se pueden cargar las estadísticas');
          return (
            <div className="mt-4 rounded px-4 py-3" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div className="text-[13px] font-semibold text-slate-700">{a.titulo}</div>
              <div className="text-[13px] text-slate-500 mt-0.5 leading-snug">{a.detalle}</div>
            </div>
          );
        })()}
        {error && (
          <div className="mt-4 rounded px-4 py-3 text-[13px]"
            style={{ background: '#FFF1F2', border: '1px solid rgba(220,38,38,0.25)', color: '#DC2626' }}>
            <span className="font-semibold">Error:</span> {error}
          </div>
        )}

        {/* Empty state */}
        {!cache && !loading && !error && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <BarChart3 size={40} className="mb-4" style={{ color: '#334155', opacity: 0.2 }} aria-hidden="true" />
            <div className="text-[15px] font-semibold mb-1" style={{ color: '#334155' }}>Sin datos cargados</div>
            <div className="text-[13px]" style={{ color: '#94A3B8' }}>
              {hasOdoo
                ? <>Presiona <strong>Cargar datos</strong> para consultar las estadísticas del período.</>
                : <>Las estadísticas salen de Odoo. Cuando vuelva a estar disponible, se cargan desde acá.</>}
            </div>
          </div>
        )}

        {/* Tabla */}
        {cache && sorted.length > 0 && (
          <div className="mt-4 rounded overflow-hidden"
            style={{ border: '1px solid #E2E8F0', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
            <div className="overflow-x-auto">
              <table className="w-full" style={{ borderCollapse: 'collapse', fontSize: 13 }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{ background: '#1E293B' }}>
                    {/* Nombre — sorteable */}
                    <th scope="col" title="Responsable Odoo + nombre configurado"
                      aria-sort={sortColId === 'name' ? (sortAsc ? 'ascending' : 'descending') : 'none'}
                      className="p-0 font-semibold text-[12px] text-white whitespace-nowrap text-left">
                      <button type="button" onClick={() => handleSort('name')}
                        className="w-full px-4 py-3 flex items-center gap-1 cursor-pointer select-none border-none bg-transparent text-white font-semibold text-[12px]">
                        Nombre
                        {sortColId === 'name' && <span style={{ color: '#FCD34D' }} aria-hidden="true">{sortAsc ? '▲' : '▼'}</span>}
                      </button>
                    </th>
                    {COLS.map(col => (
                      <th key={col.id} scope="col" title={col.hint}
                        aria-sort={sortColId === col.id ? (sortAsc ? 'ascending' : 'descending') : 'none'}
                        className="p-0 font-semibold text-[12px] text-white whitespace-nowrap"
                        style={{ textAlign: 'right' }}>
                        <button type="button" onClick={() => handleSort(col.key, col.id)}
                          className="w-full px-4 py-3 inline-flex items-center gap-1 justify-end cursor-pointer select-none border-none bg-transparent text-white font-semibold text-[12px]">
                          {col.label}
                          {sortColId === col.id && (
                            <span style={{ color: '#FCD34D' }} aria-hidden="true">{sortAsc ? '▲' : '▼'}</span>
                          )}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((row, i) => {
                    const confName = buscarNombre(row.name);
                    return (
                      <tr key={row.name} style={{ background: i % 2 === 0 ? '#fff' : '#F8FAFC', borderBottom: '1px solid #F1F5F9' }}>
                        {/* Nombre Odoo + nombre config */}
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <div className="font-semibold text-[13px]" style={{ color: '#1E293B' }}>{row.name}</div>
                          {confName && (
                            <div className="text-[11px] mt-0.5 font-medium" style={{ color: '#64748B' }}>{confName}</div>
                          )}
                        </td>
                        {COLS.map(col => (
                          <td key={col.id} className="px-4 py-2.5 font-mono text-right text-[12px]"
                            style={{ color: '#475569' }}>
                            {col.render(row)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ background: '#F8FAFC', borderTop: '2px solid #E2E8F0' }}>
                    <td className="px-4 py-3 font-semibold text-[12px]" style={{ color: '#475569' }}>
                      TOTAL / PROMEDIO · {sorted.length} pickers
                    </td>
                    {COLS.map(col => (
                      <td key={col.id} className="px-4 py-3 font-bold font-mono text-right text-[13px]"
                        style={{ color: '#1E293B' }}>
                        {col.footer(sorted)}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="px-4 py-2 text-[11px] border-t" style={{ borderColor: '#E2E8F0', color: '#94A3B8' }}>
              {sorted.length} pickers · {sorted.reduce((s, r) => s + r.ops, 0)} operaciones ·{' '}
              {sorted.reduce((s, r) => s + r.units, 0).toLocaleString('es-CL')} unidades ·{' '}
              {sorted.reduce((s, r) => s + r.lineCount, 0).toLocaleString('es-CL')} SKUs
            </div>
          </div>
        )}

        {cache && sorted.length === 0 && !loading && (
          <div className="text-center py-12 text-[13px]" style={{ color: '#94A3B8' }}>
            Sin operaciones registradas para el período.
          </div>
        )}
      </div>
    </div>
  );
}
