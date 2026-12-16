'use client';

// La lupa de cada tienda en el tablero de Despacho (15 dic 2026): qué lleva, unidad por unidad.
// Los datos los arma `utils/detalleCarga.ts` (lo GUARDADO en Bodega, y aparte lo que Picking tiene
// sin guardar). Solo para mirar: no cambia nada.

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, RefreshCw } from 'lucide-react';
import { formatCod } from '../utils/helpers';
import { resumenDetalle, type ClaseUnidad, type DetalleTienda, type UnidadDetalle } from '../utils/detalleCarga';

const NOMBRE_CLASE: Record<ClaseUnidad, [string, string]> = {
  pallet: ['pallet', 'pallets'],
  contenedor: ['contenedor', 'contenedores'],
  bulto: ['bulto', 'bultos'],
  chocolate: ['chocolate', 'chocolates'],
  agregado: ['agregado', 'agregados'],
};

const TITULO_GRUPO: Record<ClaseUnidad, string> = {
  pallet: 'Pallets', contenedor: 'Contenedores', bulto: 'Bultos', chocolate: 'Chocolates', agregado: 'Adquisiciones y web',
};

/** Color del chip de la etiqueta, por clase. */
const COLOR_CLASE: Record<ClaseUnidad, string> = {
  pallet: '#1B2A6B', contenedor: '#0F766E', bulto: '#B45309', chocolate: '#7C2D12', agregado: '#6B21A8',
};

const kg = (n: number) => `${n.toLocaleString('es-CL', { maximumFractionDigits: 1 })} kg`;

function Renglon({ u }: { u: UnidadDetalle }) {
  const color = COLOR_CLASE[u.clase];
  return (
    <li className="flex items-start gap-3 py-2.5 border-b border-black/[0.06] last:border-b-0">
      <span className="font-mono font-bold text-[13px] rounded-[7px] px-2 py-1 min-w-[46px] text-center flex-shrink-0"
        style={{ color, background: `${color}14` }}>{u.etiqueta || '—'}</span>
      <span className="flex-1 min-w-0 flex flex-col gap-0.5 leading-snug">
        {u.producto ? (
          <>
            <span className="text-[14px] font-semibold text-ktext break-words">{u.producto}</span>
            <span className="text-rotulo tracking-normal text-kmuted">{u.contenido} · escaneado</span>
          </>
        ) : (
          <span className="text-[14px] font-semibold text-ktext">{u.contenido}</span>
        )}
        {(u.web || u.dentro) && (
          <span className="flex flex-wrap gap-1.5 mt-0.5">
            {u.web && <span className="text-rotulo tracking-normal font-bold px-1.5 py-px rounded bg-[#6B21A8]/10 text-[#6B21A8]">Pallet web</span>}
            {u.dentro && <span className="text-rotulo tracking-normal font-semibold px-1.5 py-px rounded bg-knavy/[0.07] text-knavy">{u.dentro}</span>}
          </span>
        )}
      </span>
      <span className={`text-apoyo font-bold whitespace-nowrap flex-shrink-0 ${u.sinPesar ? 'text-amber-700' : 'text-ktext2'}`}>
        {u.clase === 'agregado' || u.web ? '' : u.sinPesar ? 'sin pesar' : kg(u.peso)}
      </span>
    </li>
  );
}

export function DetalleTiendaPanel({ cod, nombre, detalle, cargando, error, onCerrar, onRecargar }: {
  cod: string;
  nombre?: string;
  /** `undefined` mientras no hay datos; `null` si Bodega no tiene nada guardado de esa tienda. */
  detalle: DetalleTienda | null | undefined;
  cargando: boolean;
  error?: string | null;
  onCerrar: () => void;
  onRecargar: () => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onCerrar]);

  const unidades = detalle?.unidades ?? [];
  const sinGuardar = detalle?.sinGuardar ?? [];
  const resumen = detalle ? resumenDetalle(detalle) : [];
  const grupos = (Object.keys(TITULO_GRUPO) as ClaseUnidad[])
    .map(c => ({ c, us: unidades.filter(u => u.clase === c) }))
    .filter(g => g.us.length > 0);
  const porPesar = unidades.filter(u => u.sinPesar).length;

  // Portal: dentro del tablero hay contenedores de consultas, y ahí un `fixed` se mide contra el
  // tablero y no contra la pantalla (mismo motivo que la barra de marcadas).
  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center sm:p-4" style={{ background: 'rgba(0,0,0,0.45)' }}
      onClick={onCerrar}>
      <div role="dialog" aria-modal="true" aria-label={`Lo que lleva ${formatCod(cod)}`}
        onClick={e => e.stopPropagation()}
        className="bg-white w-full sm:max-w-[520px] max-h-[85vh] flex flex-col shadow-xl overflow-hidden rounded-t-[18px] sm:rounded-[16px]">
        <div className="flex items-start gap-3 px-5 pt-4 pb-3 border-b border-black/[0.07] flex-shrink-0">
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="font-mono font-bold text-[18px] text-knavy">{formatCod(cod)}</span>
              {nombre && <span className="truncate text-apoyo text-kmuted">{nombre}</span>}
            </div>
            <div className="text-apoyo font-semibold text-ktext2 mt-0.5">
              {resumen.length
                ? resumen.map(r => `${r.n} ${NOMBRE_CLASE[r.clase][r.n === 1 ? 0 : 1]}`).join(' · ')
                : cargando ? 'Buscando…' : 'Nada guardado en Bodega'}
              {porPesar > 0 && <span className="text-amber-700"> · {porPesar} sin pesar</span>}
            </div>
          </div>
          <button type="button" onClick={onRecargar} aria-label="Actualizar" title="Actualizar"
            className="w-10 h-10 rounded-full flex items-center justify-center text-kmuted hover:text-ktext bg-black/[0.04] flex-shrink-0">
            {cargando ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />}
          </button>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="w-10 h-10 rounded-full flex items-center justify-center text-kmuted hover:text-ktext bg-black/[0.04] flex-shrink-0">✕</button>
        </div>

        <div className="overflow-y-auto px-5 pb-5">
          {error && <div className="mt-3 text-apoyo font-semibold text-kred">{error}</div>}
          {grupos.map(g => (
            <section key={g.c} className="mt-3">
              <h3 className="text-rotulo font-bold uppercase text-kmuted">{TITULO_GRUPO[g.c]} · {g.us.length}</h3>
              <ul>{g.us.map((u, i) => <Renglon key={`${u.etiqueta}-${i}`} u={u} />)}</ul>
            </section>
          ))}
          {sinGuardar.length > 0 && (
            <section className="mt-4 rounded-[12px] bg-[#EDEEF1] px-3.5 py-3">
              <h3 className="text-rotulo font-bold uppercase text-kmuted">En Picking, todavía sin guardar en Bodega · {sinGuardar.length}</h3>
              <ul className="mt-1.5 flex flex-col gap-1">
                {sinGuardar.map((s, i) => (
                  <li key={i} className="text-apoyo text-ktext2 flex gap-2">
                    <span className="flex-1 min-w-0"><span className="font-semibold">{s.texto}</span>{s.contenido ? ` · ${s.contenido}` : ''}</span>
                    {s.peso ? <span className="font-bold whitespace-nowrap">{kg(s.peso)}</span> : null}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!cargando && !error && unidades.length === 0 && sinGuardar.length === 0 && (
            <div className="mt-4 text-apoyo text-kmuted">Bodega todavía no guarda nada de esta tienda hoy.</div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
