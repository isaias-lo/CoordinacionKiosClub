'use client';

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { RotateCcw, Printer, Inbox } from 'lucide-react';
import type { PickerGroup, PrintRecord, PickerNameChange, PalletSlot } from '../picking-types';
import { TipoBadge } from './TipoBadge';
import { fmtHoraChile } from '@/lib/fechaChile';
import { escapeHtml } from '@/lib/escapeHtml';
import { todayISO } from '../picking-utils';
import { DIA_VACIO, estadoDeHoy, type LecturaDeHoy, type LecturasDeHoy } from '../seguimiento/diaMirado';
import { useDiaMirado } from '../seguimiento/useDiaMirado';
import { AvisoDelDia } from '../seguimiento/AvisoDelDia';
import { resumenHistorial, slotsPorClave, textoConteo, textoTipos, unidadesImpresas } from '../seguimiento/historial';
import { VistaHistorial } from '../seguimiento/VistaHistorial';

const CAT_COLOR: Record<string, { bg: string; color: string; border: string }> = {
  Comida: { bg: 'rgba(22,163,74,0.08)',  color: '#15803D', border: 'rgba(22,163,74,0.25)' },
  Aseo:   { bg: 'rgba(37,99,235,0.08)',  color: '#1D4ED8', border: 'rgba(37,99,235,0.25)' },
  Hogar:  { bg: 'rgba(217,119,6,0.08)',  color: '#92400E', border: 'rgba(217,119,6,0.25)' },
};

function CatPills({ cats }: { cats: string[] }) {
  if (!cats.length) return <span style={{ color: '#CBD5E1' }}>—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {cats.map(c => {
        const s = CAT_COLOR[c] ?? { bg: 'rgba(107,114,128,0.08)', color: '#6B7280', border: 'rgba(107,114,128,0.2)' };
        return (
          <span key={c} className="px-1.5 py-0.5 rounded text-[11px] font-semibold"
            style={{ background: s.bg, color: s.color, border: `1px solid ${s.border}` }}>
            {c}
          </span>
        );
      })}
    </span>
  );
}


/** Las lecturas de hoy de las que sale el Historial. */
const LECTURAS: readonly LecturaDeHoy[] = ['impresiones', 'pallets', 'nombres'];

interface Props {
  allGroups:   PickerGroup[];
  nameChanges: PickerNameChange[];
  records:     PrintRecord[];
  palletSlots: PalletSlot[];
  /** De qué día es cada lectura de hoy y si llegó: ver `diaMirado.ts`. */
  lecturas:    LecturasDeHoy;
  /** Vuelve a pedir las impresiones de hoy y lo que haya fallado. `false` = algo no llegó. */
  onRefresh:   () => Promise<boolean>;
  /** Escritorio: el rediseño (VistaHistorial), con días anteriores. Teléfono: la vista de hoy. */
  escritorio?: boolean;
  nombreTienda?: (cod: string) => string;
  onAbrir?: (stateKey: string, tipo: string) => void;
}

export function HistorialTab({
  allGroups, nameChanges: nameChangesHoy, records: recordsHoy, palletSlots: palletSlotsHoy, lecturas, onRefresh,
  escritorio = false, nombreTienda = c => c, onAbrir,
}: Props) {
  // Día que se mira. Hoy usa los datos en vivo; otro día se lee de la base (solo en escritorio).
  const hoy = todayISO();
  const [diaElegido, setDia] = useState(hoy);
  // El teléfono no tiene selector de día: muestra siempre hoy, también si se cruza la medianoche.
  const dia = escritorio ? diaElegido : hoy;
  const esHoy = dia === hoy;
  const otroDia = useDiaMirado(dia, !esHoy);
  const estado = esHoy ? estadoDeHoy(lecturas, LECTURAS, hoy) : otroDia.estado;
  const listo = estado === 'listo';
  const { records, nameChanges, palletSlots } = useMemo(() => esHoy
    // Hasta que llega lo de hoy no se muestra nada: pasada la medianoche, estas filas pueden ser las de ayer.
    ? listo ? { records: recordsHoy, nameChanges: nameChangesHoy, palletSlots: palletSlotsHoy }
            : { records: DIA_VACIO.printRecords, nameChanges: DIA_VACIO.nameChanges, palletSlots: DIA_VACIO.palletSlots }
    : { records: otroDia.datos.printRecords, nameChanges: otroDia.datos.nameChanges, palletSlots: otroDia.datos.palletSlots },
  [esHoy, listo, recordsHoy, nameChangesHoy, palletSlotsHoy, otroDia.datos]);

  const [loading,  setLoading]  = useState(false);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [noLlego, setNoLlego] = useState(false);
  const pedidoRef = useRef(0);

  // La hora de «Actualizado» se pone cuando la base contestó, no al apretar el botón: antes salía
  // al instante, aunque las filas no llegaran nunca (31/12/2026).
  const load = useCallback(async () => {
    const pedido = ++pedidoRef.current;
    setLoading(true);
    const ok = await onRefresh();
    if (pedido !== pedidoRef.current) return;
    setNoLlego(!ok);
    if (ok) setLoadedAt(new Date());
    setLoading(false);
  }, [onRefresh]);
  useEffect(() => {
    if (!esHoy) return;
    void load();
    // Al salir, lo que quede en camino ya no cuenta.
    return () => { pedidoRef.current += 1; };
  }, [esHoy, hoy, load]);
  const noSeActualizo = !loading && noLlego;

  const reintentar = esHoy ? () => void load() : otroDia.reintentar;

  // Categorías por state_key desde los grupos de Odoo
  const catsByKey = useMemo(() => {
    const map: Record<string, string[]> = {};
    // Las claves (tienda__encargado) se repiten de un día a otro: las categorías de Odoo son de hoy.
    for (const g of esHoy ? allGroups : []) {
      const cats = [...new Set(g.operations.flatMap(o => o.categories))].filter(Boolean);
      if (cats.length) map[g.stateKey] = cats;
    }
    return map;
  }, [allGroups, esHoy]);

  // Las cuentas salen de `historial.ts`, las mismas del Historial de escritorio. Antes esta vista y la
  // hoja impresa tenían la suya, que solo sumaba los `P` y los `B`: los contenedores y las cajas no
  // aparecían en ninguna parte (31/12/2026).
  const porClave = useMemo(() => slotsPorClave(palletSlots), [palletSlots]);
  const resumen  = useMemo(() => resumenHistorial(records, porClave), [records, porClave]);
  const { P: totalPallets, B: totalBultos, cajas: totalCajas } = resumen.etiquetas;
  const uniquePickers = new Set(records.map(r => r.picker_label)).size;
  const uniqueStores  = resumen.porTienda.length;
  const catsDeTienda = (cod: string) => [...new Set(records
    .filter(r => r.state_key.split('__')[0] === cod).flatMap(r => catsByKey[r.state_key] ?? []))];
  const textoImpresiones = `${records.length} ${records.length === 1 ? 'impresión' : 'impresiones'}`;

  function exportHistorial() {
    if (!listo || !records.length) return;
    const win = window.open('', '_blank');
    if (!win) return;
    const rows = records.map((r, i) => {
      const hora    = fmtHoraChile(r.printed_at);
      const tienda  = escapeHtml(r.state_key.split('__')[0]);
      const { conteo, tipos } = unidadesImpresas(r, porClave);
      const tipotxt = textoTipos(tipos);
      const cats    = escapeHtml((catsByKey[r.state_key] ?? []).join(', ') || '—');
      const reimpr = (r.print_count ?? 1) > 1 ? ` ×${r.print_count}` : '';
      return `<tr class="${i % 2 === 0 ? '' : 'alt'}">
<td class="mono">${hora}</td><td>${escapeHtml(r.picker_label)}</td>
<td class="mono">${tienda}</td><td class="mono">${escapeHtml((r.batch || '—') + reimpr)}</td><td>${cats}</td>
<td class="r">${conteo.P}</td><td class="r">${conteo.B}</td><td class="r">${conteo.cajas}</td><td>${escapeHtml(tipotxt)}</td></tr>`;
    }).join('');
    const storeRows = resumen.porTienda.map(({ cod, conteo }) =>
      `<tr><td class="mono cod">${escapeHtml(cod)}</td><td>${escapeHtml(catsDeTienda(cod).join(', ') || '—')}</td><td class="r big">${conteo.P}</td><td class="r big">${conteo.B}</td><td class="r big">${conteo.cajas}</td></tr>`
    ).join('');
    win.document.write(`<!DOCTYPE html><html lang="es"><head>
<meta charset="utf-8"><title>Historial del día — Picking</title>
<style>
@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,sans-serif;font-size:13px;color:#111}
header{display:flex;align-items:flex-end;justify-content:space-between;margin-bottom:14px;padding-bottom:10px;border-bottom:2px solid #1E293B}
h1{font-size:20px;font-weight:900;color:#1E293B}.sub{font-size:12px;color:#666;margin-top:3px}
.meta{font-size:11px;color:#999;text-align:right;line-height:1.6}
table{width:100%;border-collapse:collapse;font-size:12px}
th{background:#1E293B;color:#fff;padding:8px 10px;font-weight:700;text-align:left}
th.r,td.r{text-align:right}td{padding:7px 10px;border-bottom:1px solid #E2E8F0}
tr.alt td{background:#F8FAFC}
tfoot td{background:rgba(15,23,42,0.04)!important;font-weight:700;border-top:2px solid #E2E8F0;color:#1E293B}
.mono{font-family:monospace}.cod{font-weight:900;color:#1E293B}
.big{font-size:15px;font-weight:900;color:#1E293B}
h2{font-size:15px;font-weight:800;color:#1E293B;margin:18px 0 6px}
footer{margin-top:10px;font-size:10px;color:#999;text-align:right}
.print-btn{margin-top:14px;padding:8px 22px;background:#1E293B;color:#fff;border:none;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer}
@media print{.print-btn{display:none}}
</style></head><body><header>
<div><h1>Historial del día — Picking</h1>
<div class="sub">${new Date(dia + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div></div>
<div class="meta">Generado: ${new Date().toLocaleString('es-CL')}<br>${textoImpresiones} · ${totalPallets} pallets · ${totalBultos} bultos · ${totalCajas} ${totalCajas === 1 ? 'caja' : 'cajas'}</div>
</header>
<table><thead><tr>
<th>Hora</th><th>Picker</th><th>Tienda</th><th>Batch</th><th>Contenido</th><th class="r">Pallets</th><th class="r">Bultos</th><th class="r">Cajas</th><th>Tipo</th>
</tr></thead><tbody>${rows}</tbody><tfoot><tr>
<td colspan="5"><strong>TOTAL</strong> · ${textoImpresiones} · ${uniquePickers} pickers · ${uniqueStores} tiendas</td>
<td class="r">${totalPallets}</td><td class="r">${totalBultos}</td><td class="r">${totalCajas}</td><td></td>
</tr></tfoot></table>
<h2>Resumen por tienda</h2>
<table><thead><tr><th>Tienda</th><th>Contenido</th><th class="r">Pallets</th><th class="r">Bultos</th><th class="r">Cajas</th></tr></thead>
<tbody>${storeRows}</tbody></table>
<footer>KiosClub · Exportado el ${new Date().toLocaleString('es-CL')}</footer>
<button class="print-btn" onclick="window.print()">Imprimir</button>
</body></html>`);
    win.document.close();
  }

  if (escritorio) {
    return (
      <VistaHistorial records={records} nameChanges={nameChanges} palletSlots={palletSlots} allGroups={esHoy ? allGroups : []}
        dia={dia} hoy={hoy} onDia={setDia} estado={estado} onReintentar={reintentar} nombreTienda={nombreTienda}
        onImprimirResumen={exportHistorial} onAbrir={onAbrir} />
    );
  }

  return (
    <div className="flex flex-col flex-1 overflow-hidden">

      {/* Header */}
      <div className="flex-shrink-0 px-4 pt-4 pb-3 border-b" style={{ borderColor: '#E2E8F0' }}>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <div className="text-[15px] font-semibold" style={{ color: '#1E293B' }}>Historial del día</div>
            {loadedAt && listo && (
              <div className="text-[12px] mt-0.5" style={{ color: '#94A3B8' }}>
                Actualizado: {loadedAt.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
              </div>
            )}
            {noSeActualizo && listo && (
              <div className="text-[12px] mt-0.5 font-semibold" role="alert" style={{ color: '#B42318' }}>
                No se pudo actualizar. Lo de abajo es lo último que llegó.
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={() => void load()} disabled={loading}
              className="flex items-center gap-1.5 text-[13px] font-medium border rounded px-3 py-1.5 cursor-pointer disabled:opacity-40"
              style={{ borderColor: '#E2E8F0', color: '#64748B', background: '#fff' }}>
              <RotateCcw size={13} className={loading ? 'animate-spin' : ''} />
              Actualizar
            </button>
            {records.length > 0 && (
              <button onClick={exportHistorial} disabled={loading}
                className="flex items-center gap-1.5 text-[13px] font-medium px-3 py-1.5 rounded cursor-pointer disabled:opacity-40"
                style={{ background: '#2563EB', color: '#fff', border: 'none' }}>
                <Printer size={13} />
                Exportar
              </button>
            )}
          </div>
        </div>

        {(records.length > 0 || estado === 'cargando') && (
          <div className="flex gap-2.5 mt-3 flex-wrap">
            {[
              { label: 'Impresiones', value: resumen.impresiones },
              { label: 'Reimpr.',     value: resumen.reimpresiones },
              { label: 'Pickers',     value: uniquePickers },
              { label: 'Tiendas',     value: uniqueStores },
              { label: 'Pallets',     value: totalPallets },
              { label: 'Bultos',      value: totalBultos },
              { label: 'Cajas',       value: totalCajas },
            ].map(({ label, value }) => (
              <div key={label} className="text-center px-3 py-1.5 rounded"
                style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div className="text-[17px] font-black leading-tight" style={{ color: '#1E293B' }}>{listo ? value : '—'}</div>
                <div className="text-[10px] uppercase tracking-wide" style={{ color: '#94A3B8' }}>{label}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-6">
        {estado !== 'listo' ? (
          <div className="mt-4"><AvisoDelDia estado={estado} onReintentar={reintentar} /></div>
        ) : records.length === 0 ? (
          <div className="text-center py-16">
            <Inbox size={40} className="mx-auto mb-3" style={{ color: '#64748B', opacity: 0.3 }} aria-hidden="true" />
            <div className="text-[15px] font-semibold" style={{ color: '#64748B' }}>Sin impresiones hoy</div>
            <div className="text-[13px] mt-1" style={{ color: '#94A3B8' }}>
              Los registros aparecerán aquí cuando se impriman etiquetas
            </div>
          </div>
        ) : (
          <>
            {/* Resumen por tienda (arriba, antes de la lista) */}
            <div className="mt-4 mb-2">
              <div className="text-[11px] font-semibold uppercase tracking-widest mb-2" style={{ color: '#94A3B8' }}>
                Resumen por tienda
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {resumen.porTienda.map(({ cod, conteo }) => (
                  <div key={cod} className="rounded-xl px-3.5 py-3"
                    style={{ background: '#fff', border: '1.5px solid #CBD5E1', boxShadow: '0 2px 6px rgba(15,23,42,0.08), 0 1px 2px rgba(15,23,42,0.04)' }}>
                    <div className="flex items-baseline justify-between gap-x-2 gap-y-1 mb-1 flex-wrap">
                      <span className="font-mono font-black text-[14px]" style={{ color: '#1E293B' }}>{cod}</span>
                      <span className="font-black text-[14px] leading-none" style={{ color: '#1E40AF' }}>{textoConteo(conteo) || '—'}</span>
                    </div>
                    <CatPills cats={catsDeTienda(cod)} />
                  </div>
                ))}
              </div>
            </div>

            {/* Una tarjeta por encargado impreso. Era una tabla de nueve columnas que en el teléfono
                se cortaba en Contenido: Pallets, Bultos y Tipo no se podían ver (31/12/2026). */}
            <div className="mt-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest mb-2" style={{ color: '#94A3B8' }}>
                Impresiones
              </div>
              <ul className="pk-tarjetas" aria-label="Impresiones del día">
                {records.map(r => {
                  const { conteo, tipos } = unidadesImpresas(r, porClave);
                  const veces = r.print_count ?? 1;
                  return (
                    <li key={r.state_key + r.printed_at} className="pk-tarjeta pk-hist-tarjeta">
                      <div className="t1">
                        <span className="cod">{r.state_key.split('__')[0]}</span>
                        <span className="nom">{r.picker_label}</span>
                        <span className="hora">{fmtHoraChile(r.printed_at)}</span>
                      </div>
                      <div className="fila">
                        <b className="cuenta">{textoConteo(conteo) || 'Sin unidades'}</b>
                        <TipoBadge tipos={tipos} />
                        {veces > 1 && <span className="pk-pill warn">Impreso ×{veces}</span>}
                      </div>
                      {(r.batch || (catsByKey[r.state_key] ?? []).length > 0) && (
                        <div className="fila">
                          {r.batch && <span className="batch">{r.batch}</span>}
                          {(catsByKey[r.state_key] ?? []).length > 0 && <CatPills cats={catsByKey[r.state_key]} />}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="text-[12px] font-semibold mt-3" style={{ color: '#475569' }}>
                Total · {textoImpresiones} · {textoConteo(resumen.etiquetas) || 'sin unidades'} · {uniquePickers} {uniquePickers === 1 ? 'picker' : 'pickers'} · {uniqueStores} {uniqueStores === 1 ? 'tienda' : 'tiendas'}
              </div>
            </div>

          </>
        )}

        {/* Cambios de nombre */}
        {nameChanges.length > 0 && (
          <div className="mt-5 mb-2">
            <div className="text-[11px] font-semibold uppercase tracking-widest mb-2" style={{ color: '#94A3B8' }}>
              Cambios de nombre · hoy
            </div>
            <div className="rounded overflow-x-auto" style={{ border: '1px solid #E2E8F0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
              <table className="w-full" style={{ borderCollapse: 'collapse', fontSize: 12, minWidth: 560 }}>
                <caption className="sr-only">Cambios de nombre del día</caption>
                <thead>
                  <tr style={{ background: '#1E293B', color: '#fff' }}>
                    <th scope="col" className="text-left px-4 py-2.5 font-semibold text-[11px]">Hora</th>
                    <th scope="col" className="text-left px-4 py-2.5 font-semibold text-[11px]">Picker</th>
                    <th scope="col" className="text-left px-4 py-2.5 font-semibold text-[11px]">Nombre anterior</th>
                    <th scope="col" className="text-left px-4 py-2.5 font-semibold text-[11px]">Nombre nuevo</th>
                    <th scope="col" className="text-left px-4 py-2.5 font-semibold text-[11px]">Modificado por</th>
                  </tr>
                </thead>
                <tbody>
                  {[...nameChanges]
                    .sort((a, b) => new Date(a.changed_at).getTime() - new Date(b.changed_at).getTime())
                    .map((c, i) => (
                      <tr key={c.id} style={{ background: i % 2 === 0 ? '#fff' : '#F8FAFC', borderBottom: '1px solid #F1F5F9' }}>
                        <td className="px-4 py-2 font-mono text-[11px]" style={{ color: '#94A3B8' }}>
                          {fmtHoraChile(c.changed_at)}
                        </td>
                        <td className="px-4 py-2 font-mono font-bold text-[12px]" style={{ color: '#1E293B' }}>{c.picker_key}</td>
                        <td className="px-4 py-2 text-[12px]" style={{ color: '#94A3B8' }}>{c.old_name || '—'}</td>
                        <td className="px-4 py-2 font-semibold text-[12px]" style={{ color: '#1E293B' }}>{c.new_name || '—'}</td>
                        <td className="px-4 py-2 text-[12px]" style={{ color: '#475569' }}>{c.changed_by_name || '—'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
