'use client';

import React, { useState } from 'react';
import { Printer, RotateCcw, AlertTriangle, Package } from 'lucide-react';
import { pesoTotalValido, avisoCantidad, cajasDelTipo, type TipoCaja, type PesoTotalGuardado } from '../pesoTotal';
import { BarcodeCard } from '@/features/despacho/shared/BarcodeCard';
import { aperturaDelPallet } from '@/features/despacho/shared/aperturaEnEtiqueta';
import { urgenciaDelPallet } from '@/features/despacho/shared/urgenciaEnEtiqueta';
import { tandasDelBatch } from '../planilla/nombrePorTanda';
import { cajaDeLaEtiqueta } from '@/features/despacho/shared/cajaEnLaEtiqueta';
import type { PickerGroup, PickingOperation, PalletSlot, PickerType, PrintRecord, SectionFilter } from '../picking-types';
import { tiposDeUnidad, type ClaveUnidad } from '../tiposUnidad';
import { mensajeReimpresion } from '../reimpresion';
import { idsDeSeleccion } from '../seleccionImpresion';
import { STATE_INFO, sanitizeForBarcode, buildCanonicalId, todayISO } from '../picking-utils';
import { categoriasDeSlotsManual, categoriasDelPallet, seccionDeSlot } from '../picking-secciones';
import { fmtHoraChile } from '@/lib/fechaChile';
import { PanelDetalle, type PanelDetalleProps } from './PanelDetalle';
import { CuerpoTelefono } from './CuerpoTelefono';
import { SelectorPersona } from './SelectorPersona';
import { NombresPorTanda, type TandaDelEncargado } from './NombresPorTanda';
import { seccionDeLado } from '../ajustes/duenosPorSeccion';

// ─── StateBadge ───────────────────────────────────────────────────────────────

export function StateBadge({ state }: { state: string }) {
  const info = STATE_INFO[state] ?? { label: state, color: '#6B7280', bg: 'rgba(107,114,128,0.1)', border: 'rgba(107,114,128,0.25)' };
  return (
    <span className="inline-flex items-center text-[12px] font-bold px-2.5 py-0.5 rounded-full shrink-0"
      style={{ color: info.color, background: info.bg, border: `1px solid ${info.border}` }}>
      {state === 'done' ? '✓ ' : ''}{info.label}
    </span>
  );
}

// ─── PickerGroupCard ──────────────────────────────────────────────────────────

// Los contadores posibles, en orden. Cuáles se muestran lo decide tiposUnidad.ts.
const UNIDADES: { tipo: ClaveUnidad; sigla: string; label: string }[] = [
  { tipo: 'P',         sigla: 'P',  label: 'Pallets'      },
  // El contenedor ya no se ofrece (tiposUnidad.ts). Sigue en la lista solo para que uno
  // que ya exista se vea y se pueda quitar.
  { tipo: 'C',         sigla: 'C',  label: 'Contenedores' },
  { tipo: 'B',         sigla: 'B',  label: 'Bultos'       },
  // El chocolate se abre en sus dos cajas: la negra mide siempre igual, la de cartón
  // varía y por eso Bodega no le pide medidas. Las dos se guardan como tipo 'CH'.
  { tipo: 'CH:negra',  sigla: 'CH', label: 'Caja Negra'   },
  { tipo: 'CH:carton', sigla: 'CH', label: 'Caja Cartón'  },
  { tipo: 'CC',        sigla: 'CC', label: 'Caja Cartón'  },
  { tipo: 'CN',        sigla: 'CN', label: 'Caja Negra'   },
];

interface Props {
  group: PickerGroup;
  displayName: string;
  /** «Cambiado en la Planilla a las 12:41», o `null` si el nombre lo eligieron acá. */
  notaNombre?: string | null;
  palletsByTipo: Record<string, number>;
  onNameChange: (v: string) => void;
  /** Recibe la CLAVE de unidad (`CH:negra`, `CH:carton`, o el tipo pelado), no el tipo. Quien
   *  llama la parte con `partirClave` antes de tocar la base. Ver `subtipoCaja.ts`. */
  onTipoPalletsChange: (clave: ClaveUnidad, n: number) => void;
  onRefreshOp: (op: PickingOperation) => void;
  onPrint: () => void;
  refreshingId: number | null;
  totalPickers: number;
  assignedNums: number[];
  isPrinted: boolean;
  colsPerRow: number;
  /** Ids de los pallets seleccionados (no números: P1 y B1 comparten el 1). */
  onPrintSelected: (slotIds: Set<number>) => void;
  slots: PalletSlot[];
  stickerBelow?: boolean;
  lastPrint?: PrintRecord;   // último registro de impresión para mostrar advertencia de reimpresión
  myName?: string;           // nombre del supervisor actual para detectar impresiones propias vs ajenas
  sectionFilter?: SectionFilter;
  // Card de Congelados: el stepper muestra SOLO Caja Cartón/Caja Negra (nunca P/C/B/CH),
  // se determina por las categorías del grupo, no por `sectionFilter` (que en la vista
  // "Todas" es 'all' para todas las cards sin importar la columna).
  isCongelados?: boolean;
  // si la tienda es un adelanto; `dia_movimientos` solo en las APERTURAS
  adelanto?: { fecha_despacho: string | null; dia_movimientos?: string | null };
  otroDia?: boolean; // fecha del "Documento origen" en Odoo distinta a hoy — solo advertencia
  // Batch (Transferir Agrupación) manual — opcional, para encargados sin ese dato de Odoo.
  // Solo el número; el formato "BATCH/N" se aplica al mostrarlo/imprimirlo.
  batchValue?: string;
  onBatchChange?: (raw: string) => void;
  // Peso TOTAL de las cajas del encargado por tipo (CH, CC, CN): todas juntas en la balanza, y el
  // sistema lo reparte entre ellas. `raw` es lo escrito; `guardado`, lo que ya se repartió y para
  // cuántas cajas. Reemplaza al "Peso por chocolate" de a una caja.
  pesoTotal?: Partial<Record<TipoCaja, { raw: string; guardado: PesoTotalGuardado | null }>>;
  onPesoTotalChange?: (tipo: TipoCaja, raw: string) => void;
  /** Aviso de un pallet MIXTO de este picker que lleva carga de esta pestaña pero se cuenta en
   *  otra (o en ninguna). Sin esto, acá se veía «0 pallets» y alguien lo armaba de nuevo.
   *  Ver `palletEnOtraSeccion.ts`. */
  avisoOtraSeccion?: { texto: string; boton: string; onIr: () => void } | null;
  /** 'panel': el detalle del encargado en el panel lateral de Seco (diseño empresarial).
   *  'telefono': la tarjeta del teléfono y el handheld, con botones de 48 px. La lógica es la
   *  misma; cambia solo cómo se ve. */
  variante?: 'tarjeta' | 'panel' | 'telefono';
  /** Unidades a mostrar, si quien llama ya las sabe (la fila de Seco usa las secciones de la fila).
   *  Sin esto se calculan con tiposUnidad.ts a partir del filtro de sección. */
  unidades?: ClaveUnidad[];
  /** Por qué falta una unidad («Comida y Aseo no llevan chocolate»). Solo en el panel. */
  notaUnidades?: string | null;
  /** Botones extra al pie del panel (Anterior / Siguiente). */
  pie?: React.ReactNode;
  /** Con dos o más tandas de la cuenta en la tienda: una fila por tanda, cada una con su nombre, en
   *  vez del nombre único. Ver `planilla/nombrePorTanda.ts`. */
  tandas?: TandaDelEncargado[];
  onTandaNameChange?: (tanda: string, nombre: string) => void;
  /** El nombre que lleva la etiqueta de cada pallet: el de su tanda. Sin esto, el de la tarjeta. */
  nombreDelSlot?: (slot?: PalletSlot) => string;
}

export const PickerGroupCard = React.memo(function PickerGroupCard({
  group, displayName, notaNombre, palletsByTipo, onNameChange, onTipoPalletsChange,
  onRefreshOp, onPrint, refreshingId, totalPickers, assignedNums,
  isPrinted, colsPerRow, onPrintSelected, slots, stickerBelow,
  lastPrint, myName, sectionFilter, isCongelados, adelanto, otroDia,
  batchValue, onBatchChange, pesoTotal, onPesoTotalChange, avisoOtraSeccion,
  variante = 'tarjeta', unidades, notaUnidades, pie, tandas, onTandaNameChange, nombreDelSlot,
}: Props) {
  // Dos cosas DISTINTAS que antes vivían en una sola variable (`allDone`):
  //  - odooConfirmado: para el badge verde "Realizado" — un grupo manual (sin operaciones de
  //    Odoo detrás) NO debe aparentar que Odoo confirmó algo. `.every()` sobre un arreglo vacío
  //    da `true` por vacuidad, así que hace falta el guard `length > 0`.
  //  - sinBloqueoOdoo: para decidir si se muestra la lista de "operaciones pendientes" o ya se
  //    puede imprimir. Un grupo manual NUNCA tiene operaciones de Odoo que esperar — con el
  //    mismo guard de arriba quedaba bloqueado imprimiendo PARA SIEMPRE (nunca llega a "todas
  //    hechas" porque no hay ninguna). Acá sí corresponde el criterio vacuo: sin operaciones de
  //    Odoo = nada que esperar de Odoo = no bloqueado.
  const odooConfirmado  = group.operations.length > 0 && group.operations.every(o => o.state === 'done');
  const sinBloqueoOdoo  = group.operations.length === 0 || group.operations.every(o => o.state === 'done');
  // Modo manual: sin operaciones de Odoo no hay categorías de dónde sacar el tipo de carga —
  // se derivan de la sección real de los pallets (la elegida al crear el encargado). Sin esto,
  // la card/etiqueta de un encargado manual nunca mostraba el tipo de carga.
  const allCategories = group.operations.length > 0
    ? [...new Set(group.operations.flatMap(o => o.categories))]
    : categoriasDeSlotsManual(slots);
  const refs          = group.operations.map(o => o.name).join('+');
  const cats          = allCategories.join(',');
  const pickerLabel   = displayName || group.key;
  const barcodePickerName = sanitizeForBarcode(pickerLabel);

  // La selección se guarda por ID de pallet, no por posición: la lista se reordena sola (llega un
  // B2 de otro equipo, o se agrega uno acá) y una posición guardada pasaba a señalar OTRO pallet,
  // que era el que se imprimía. Los índices se derivan de los ids en cada render.
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const selectedIndices = new Set(slots.flatMap((sl, i) => selectedIds.has(sl.id) ? [i] : []));
  const setSelectedIndices = (idx: Set<number>) => setSelectedIds(new Set([...idx].map(i => slots[i]?.id).filter((id): id is number => typeof id === 'number')));
  // Confirm inline al decrementar un pallet que ya fue impreso
  const [pendingDecrementTipo, setPendingDecrementTipo]   = useState<ClaveUnidad | null>(null);

  const toggleIndex = (i: number) => {
    const id = slots[i]?.id;
    if (typeof id !== 'number') return;
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handlePrintSelected = () => {
    // Por ID de pallet: antes se mandaban los números, y P1 y B1 comparten el 1.
    onPrintSelected(idsDeSeleccion(slots, selectedIndices));
    setSelectedIndices(new Set());
  };

  // Reimprimir pide confirmación: la copia lleva el MISMO #, y pegarla en otro pallet deja a ese
  // pallet fuera del sistema (51SER, 11/09/2026: dos pallets con el mismo #12718). La pregunta ofrece
  // el camino correcto si en realidad es otro pallet: el + de arriba, que sale con su propio número.
  const [confirmarReimpresion, setConfirmarReimpresion] = useState<null | 'todas' | 'seleccion'>(null);
  // De lo que se VA A IMPRIMIR, qué ya tiene etiqueta. Pallet por pallet, no "¿la tarjeta se imprimió
  // alguna vez?": imprimir B3 solo no convierte en copia a P1, B1 y B2.
  const yaImpresosDe = (cual: 'todas' | 'seleccion'): number[] => {
    const ids = cual === 'todas' ? slots.map(sl => sl.id) : [...idsDeSeleccion(slots, selectedIndices)];
    return ids.filter(id => !!slots.find(sl => sl.id === id)?.canonical_id);
  };
  const pedirImpresion = (cual: 'todas' | 'seleccion') => {
    if (yaImpresosDe(cual).length === 0) {
      if (cual === 'todas') onPrint(); else handlePrintSelected();
      return;
    }
    setConfirmarReimpresion(cual);
  };

  // Misma regla que el formulario del encargado manual (tiposUnidad.ts): Congelados solo
  // cajas, Chocolates solo P/CH, Aseo y Hogar sin CH — y un tipo que YA tiene unidades se
  // muestra igual, para que nunca quede una unidad en la base que nadie pueda ver ni quitar.
  const permitidas = unidades ?? tiposDeUnidad(!!isCongelados, sectionFilter ?? 'all', palletsByTipo);
  const unidadesVisibles = UNIDADES.filter(u => permitidas.includes(u.tipo));

  // Bajar un contador: pide confirmación si ya se imprimió, O si es el último de su tipo — bajar
  // de 1 a 0 sin avisar borraba la operación completa (si era el único tipo con unidades) de un
  // solo click sin vuelta atrás.
  const bajar = (tipo: ClaveUnidad) => {
    const count = palletsByTipo[tipo] ?? 0;
    if (count > 0 && (isPrinted || count === 1)) setPendingDecrementTipo(tipo);
    else onTipoPalletsChange(tipo, Math.max(0, count - 1));
  };

  if (variante === 'panel' || variante === 'telefono') {
    const detalle: PanelDetalleProps = {
      group, displayName, notaNombre, palletsByTipo, onNameChange, onTipoPalletsChange, onRefreshOp, refreshingId,
      assignedNums, isPrinted, slots, lastPrint, myName, otroDia, batchValue, onBatchChange, pesoTotal,
      onPesoTotalChange, avisoOtraSeccion, notaUnidades, pie, totalPickers, adelanto,
      sinBloqueoOdoo, allCategories, refs, cats, pickerLabel, barcodePickerName, unidadesVisibles, bajar,
      selectedIndices, toggleIndex, setSelectedIndices, pendingDecrementTipo, setPendingDecrementTipo,
      confirmarReimpresion, setConfirmarReimpresion, yaImpresosDe, pedirImpresion, onPrint, handlePrintSelected,
      tandas, onTandaNameChange, nombreDelSlot, isCongelados,
    };
    return variante === 'panel' ? <PanelDetalle {...detalle} /> : <CuerpoTelefono {...detalle} />;
  }

  const borderColor = odooConfirmado || isPrinted ? 'rgba(22,163,74,0.3)' : 'var(--color-border)';
  const shadow      = '0 1px 3px rgba(0,0,0,0.06)';

  return (
    <div className="bg-white border rounded-2xl overflow-hidden" style={{ borderColor, boxShadow: shadow }}>
      {/* Advertencia: fecha del Documento origen (Odoo) distinta a hoy */}
      {otroDia && (
        <div className="px-4 py-2 flex items-center gap-2" style={{ background: '#FFFBEB', borderBottom: '1px solid #FDE68A' }}>
          <AlertTriangle size={13} style={{ color: '#92400E', flexShrink: 0 }} />
          <span className="text-[12px] font-medium" style={{ color: '#92400E' }}>
            La fecha del documento origen no coincide con hoy — verifica antes de trabajarlo
          </span>
        </div>
      )}
      {/* Card header */}
      <div className="px-4 py-2.5 border-b flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0" style={{ borderColor: 'var(--color-border)', background: '#fff' }}>
        <span className="font-mono text-[12px] font-semibold shrink-0 px-2 py-0.5 rounded"
          style={{ background: 'rgba(0,0,0,0.04)', color: '#475569' }}>{group.key}</span>
        {displayName && <span className="text-[14px] font-semibold text-slate-700 truncate flex-1">{displayName}</span>}
        {!displayName && <span className="flex-1" />}
        {tandas && tandas.length > 1 && (
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded shrink-0"
            style={{ background: '#EDE9FE', color: '#6D28D9' }}>{tandas.length} tandas</span>
        )}
        {allCategories.map(c => (
          <span key={c} className="text-[11px] font-medium px-2 py-0.5 rounded shrink-0"
            style={{ background: 'rgba(0,0,0,0.04)', color: '#64748B' }}>{c}</span>
        ))}
        <span className="text-[11px] text-slate-400 shrink-0">{group.operations.length} op.</span>
        {(odooConfirmado || isPrinted) && (
          <span className="text-[11px] font-medium shrink-0 px-2 py-0.5 rounded"
            style={{ background: '#DCFCE7', color: '#16A34A' }}>
            {isPrinted ? 'Impreso' : 'Realizado'}
          </span>
        )}
      </div>

      {/* Split body */}
      <div className={stickerBelow ? 'flex flex-col' : 'flex flex-col lg:flex-row'}>

        {/* LEFT: Form */}
        <div className={`${stickerBelow ? 'w-full border-b' : 'lg:w-[45%] border-b lg:border-b-0 lg:border-r'} min-w-0 p-4 border-border print:hidden space-y-4`}>

          {/* Operaciones */}
          <div className={group.operations.length > 1 ? 'flex flex-wrap gap-2' : ''}>
            {group.operations.map(op => (
              <div key={op.id}
                className={`flex items-start gap-2 ${group.operations.length > 1
                  ? 'flex-1 min-w-[150px] border border-border rounded-lg p-3 bg-[#FAFAFA]'
                  : 'pb-2'
                }`}>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[14px] font-bold text-navy">{op.name}</span>
                    <StateBadge state={op.state} />
                    {op.batch && (
                      <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 rounded"
                        style={{ background: '#EDE9FE', color: '#6D28D9', border: '1px solid #DDD6FE' }}
                        title="Transferir Agrupación (Odoo)">
                        🏷 {op.batch}
                      </span>
                    )}
                  </div>
                  {op.categories.length > 0 && (
                    <div className="text-[13px] text-text-3 mt-0.5">{op.categories.join(' · ')}</div>
                  )}
                  {(op.fromLocation || op.toLocation) && (
                    <div className="text-[12px] text-text-3 mt-0.5">
                      {op.fromLocation && <span><span className="font-semibold text-text-2">De:</span> {op.fromLocation}</span>}
                      {op.fromLocation && op.toLocation && <span className="mx-1">→</span>}
                      {op.toLocation && <span><span className="font-semibold text-text-2">A:</span> <span className="font-semibold text-navy">{op.toLocation}</span></span>}
                    </div>
                  )}
                  {op.lineCount > 0 && (
                    <div className="text-[12px] font-semibold mt-0.5" style={{ color: '#4B5563' }}>
                      {op.lineCount} línea{op.lineCount !== 1 ? 's' : ''}
                    </div>
                  )}
                  {op.origin && <div className="text-[11px] text-text-3 mt-0.5 truncate">{op.origin}</div>}
                </div>
                {op.state !== 'done' && (
                  <button onClick={() => onRefreshOp(op)} disabled={refreshingId === op.id}
                    className="shrink-0 border rounded p-1.5 cursor-pointer disabled:opacity-40"
                    style={{ borderColor: 'var(--color-border)', color: '#64748B', background: '#fff' }}>
                    <RotateCcw size={12} className={refreshingId === op.id ? 'animate-spin' : ''} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Nombre del picker: uno, o uno por tanda si la cuenta tuvo varias en la tienda */}
          {tandas && tandas.length > 1 && onTandaNameChange ? (
            <div>
              <div className="text-[12px] font-semibold text-text-3 uppercase tracking-wide mb-1.5">
                Nombre del picker, por tanda <span className="text-amber-600 font-semibold">*</span>
              </div>
              <NombresPorTanda cuenta={group.key} tandas={tandas} onCambio={onTandaNameChange} grande seccion={seccionDeLado(!!isCongelados)} />
            </div>
          ) : (
          <div>
            <label className="text-[12px] font-semibold text-text-3 uppercase tracking-wide block mb-1.5">
              Nombre del picker <span className="text-amber-600 font-semibold">*</span>
              <span className="ml-1 text-[11px] font-normal normal-case text-text-3">(se incluye en el código)</span>
            </label>
            <SelectorPersona cuenta={group.key} valor={displayName} onCambio={onNameChange} grande seccion={seccionDeLado(!!isCongelados)}
              respaldo={<>
                <input type="text" value={displayName} onChange={e => onNameChange(e.target.value)}
                  placeholder={`${group.key} — ingresa nombre real…`}
                  className="w-full border rounded-lg px-4 py-3 text-[16px] font-barlow text-text bg-white outline-none transition-colors"
                  style={{ borderColor: displayName ? 'rgba(22,163,74,0.5)' : 'rgba(217,119,6,0.5)' }} />
                {!displayName && (
                  <div className="text-[12px] text-amber-600 mt-1"><AlertTriangle size={12} className="inline text-amber-600 mr-1" />Se usará &quot;{group.key}&quot; si no ingresas nombre</div>
                )}
              </>} />
            {notaNombre && <div className="text-[12px] text-text-3 mt-1">{notaNombre}</div>}
          </div>
          )}

          {/* Batch (Transferir Agrupación) manual — opcional, solo si no viene ya de Odoo */}
          {onBatchChange && !group.operations.some(o => o.batch) && (
            <div>
              <label className="text-[12px] font-semibold text-text-3 uppercase tracking-wide block mb-1.5">
                Batch <span className="text-[11px] font-normal normal-case text-text-3">(opcional)</span>
              </label>
              <input type="text" inputMode="numeric" value={batchValue ?? ''}
                onChange={e => onBatchChange(e.target.value)}
                placeholder="Número de batch"
                className="w-full border rounded-lg px-4 py-3 text-[16px] font-barlow text-text bg-white outline-none transition-colors"
                style={{ borderColor: 'var(--color-border)' }} />
              {batchValue && (
                <div className="text-[12px] text-text-3 mt-1">Se imprimirá como <span className="font-mono font-semibold text-text-2">BATCH/{batchValue}</span></div>
              )}
            </div>
          )}

          {/* Peso TOTAL de las cajas — uno por tipo de caja que tenga este encargado */}
          {onPesoTotalChange && (['CH', 'CC', 'CN'] as TipoCaja[]).filter(t => cajasDelTipo(palletsByTipo, t) > 0).map(t => {
            const n = cajasDelTipo(palletsByTipo, t);
            const st = pesoTotal?.[t];
            const raw = st?.raw ?? '';
            const v = raw.trim() ? pesoTotalValido(raw, n, t) : null;
            const aviso = avisoCantidad(st?.guardado ?? null, n);
            const nombre = t === 'CH' ? 'de chocolate' : t === 'CC' ? 'cartón' : 'negras';
            const titulo = n === 1 ? `Peso de la caja ${t === 'CH' ? 'de chocolate' : t === 'CC' ? 'cartón' : 'negra'}` : `Peso total de las ${n} cajas ${nombre}`;
            return (
              <div key={t}>
                <label className="text-[12px] font-semibold text-text-3 uppercase tracking-wide block mb-1.5">
                  {titulo} <span className="text-[11px] font-normal normal-case text-text-3">(kg, opcional)</span>
                </label>
                <input type="text" inputMode="decimal" value={raw}
                  onChange={e => onPesoTotalChange(t, e.target.value)}
                  placeholder={n === 1 ? 'kg' : 'Todas juntas en la balanza'}
                  aria-label={titulo}
                  className="w-full border rounded-lg px-4 py-3 text-[16px] font-barlow text-text bg-white outline-none transition-colors"
                  style={{ borderColor: v && !v.ok ? '#DC2626' : aviso ? '#D97706' : 'var(--color-border)' }} />
                {v && !v.ok ? (
                  // Solo cuando hay algo escrito que no sirve: mientras tipean no se les grita.
                  <div className="text-[12px] text-red-600 mt-1"><AlertTriangle size={12} className="inline mr-1" />{v.error}</div>
                ) : aviso ? (
                  <div className="text-[12px] mt-1" style={{ color: '#B45309' }}><AlertTriangle size={12} className="inline mr-1" />{aviso}</div>
                ) : (
                  <div className="text-[12px] text-text-3 mt-1">
                    {v?.ok
                      ? (n === 1 ? <>Se aplica a esta caja.</> : <>Se reparte entre las {n}: {String(v.porCaja).replace('.', ',')} kg por caja.</>)
                      : t === 'CH'
                        ? <>Opcional: si no lo pesas acá, se pesa en Bodega.</>
                        : <>Pesa todas las cajas juntas y escribe el total: se reparte entre ellas.</>}
                  </div>
                )}
              </div>
            );
          })}

          {/* Contadores P / C / B / CH */}
          <div>
            <label className="text-[11px] font-medium text-slate-400 block mb-2">Unidades a despachar</label>
            {/* Grilla que se acomoda al ancho: en la columna angosta de «Todas» los contadores
                pasan a la fila de abajo en vez de cortarse por la derecha. */}
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))' }}>
              {unidadesVisibles.map(({ tipo, sigla, label }) => {
                const count  = palletsByTipo[tipo] ?? 0;
                const active = count > 0;
                return (
                  <div key={tipo}
                    className="flex flex-col items-center gap-2 py-2.5 px-1.5 rounded border transition-all"
                    style={{
                      borderColor: active ? 'var(--color-info)' : 'var(--color-border)',
                      background: '#fff',
                    }}>
                    <div className="text-center leading-none">
                      <div className="text-[14px] font-extrabold" style={{ color: active ? 'var(--color-info)' : '#64748B' }}>{sigla}</div>
                      <div className="text-[10px] mt-0.5" style={{ color: active ? '#475569' : '#94A3B8' }}>{label}</div>
                    </div>
                    <div className="flex items-center gap-1 w-full justify-center">
                      <button
                        onClick={() => bajar(tipo)}
                        aria-label={`Quitar ${label}`}
                        className="w-[40px] h-[40px] rounded-lg text-[20px] flex items-center justify-center cursor-pointer border"
                        style={{ borderColor: 'var(--color-border)', color: '#64748B', background: '#fff' }}>−</button>
                      <span className="w-8 text-center text-[20px] font-bold leading-none"
                        style={{ color: active ? '#1E293B' : '#CBD5E1' }}>{count}</span>
                      <button onClick={() => onTipoPalletsChange(tipo, count + 1)}
                        aria-label={`Agregar ${label}`}
                        className="w-[40px] h-[40px] rounded-lg text-[20px] flex items-center justify-center cursor-pointer"
                        style={{ background: 'var(--color-info)', color: '#fff', border: 'none' }}>+</button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Confirm inline — decrementar un pallet ya impreso, o el último de su tipo */}
            {pendingDecrementTipo && (
              <div className="mt-3 rounded px-3 py-2.5 flex items-center gap-3"
                style={{ background: '#FFF1F2', border: '1px solid rgba(220,38,38,0.3)' }}>
                <AlertTriangle size={14} style={{ color: '#DC2626', flexShrink: 0 }} />
                <div className="flex-1 text-[12px]" style={{ color: '#991B1B' }}>
                  {isPrinted ? 'Este pallet ya fue impreso. ¿Eliminar igual?' : 'Es el último de este tipo — se elimina por completo. ¿Eliminar igual?'}
                </div>
                <button onClick={() => setPendingDecrementTipo(null)}
                  className="text-[12px] font-medium px-2.5 py-1 rounded border cursor-pointer"
                  style={{ borderColor: 'var(--color-border)', color: '#64748B', background: '#fff' }}>
                  Cancelar
                </button>
                <button onClick={() => {
                  const count = palletsByTipo[pendingDecrementTipo] ?? 0;
                  onTipoPalletsChange(pendingDecrementTipo, Math.max(0, count - 1));
                  setPendingDecrementTipo(null);
                }}
                  className="text-[12px] font-semibold px-2.5 py-1 rounded border-none cursor-pointer"
                  style={{ background: '#DC2626', color: '#fff' }}>
                  Eliminar
                </button>
              </div>
            )}

            {/* Advertencia de reimpresión — impreso por otro supervisor */}
            {isPrinted && lastPrint?.printed_by_name && lastPrint.printed_by_name !== myName && (
              <div className="mt-3 rounded px-3 py-2 flex items-center gap-2"
                style={{ background: '#FFFBEB', border: '1px solid #FDE68A' }}>
                <span className="text-[11px]" style={{ color: '#92400E' }}>
                  <AlertTriangle size={11} className="inline mr-1" style={{color:'#92400E'}} />Impreso por <strong>{lastPrint.printed_by_name}</strong>
                  {' · '}{fmtHoraChile(lastPrint.printed_at)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT / BOTTOM */}
        <div className={`${stickerBelow ? 'w-full border-t border-border' : 'lg:w-[55%]'} p-4 bg-[#FAFAFA]`}>
          {!sinBloqueoOdoo ? (
            /* Las operaciones ya están arriba, cada una con su estado y su botón de recargar. Acá
               se repetían enteras; basta con decir cuánto falta para poder imprimir. */
            <div className="h-full min-h-[120px] flex flex-col items-center justify-center gap-2 text-center px-4">
              <AlertTriangle size={20} className="text-slate-400" />
              <div className="text-[14px] font-semibold text-slate-600">
                {(() => {
                  const hechas = group.operations.filter(o => o.state === 'done').length;
                  return `${hechas} de ${group.operations.length} operaciones realizadas en Odoo`;
                })()}
              </div>
              <div className="text-[13px] text-slate-500">Se puede imprimir cuando estén todas realizadas.</div>
            </div>
          ) : assignedNums.length === 0 && avisoOtraSeccion ? (
            /* El cero de esta pestaña NO es un error: el pallet existe y se cuenta en otra. Se
               dice dónde y se ofrece ir, en vez de dejar el recuadro vacío que invita a armarlo
               de nuevo. El contador sigue en un solo lugar. Ver `palletEnOtraSeccion.ts`. */
            <div className="h-full min-h-[180px] flex flex-col items-center justify-center gap-3 px-4 print:hidden">
              <div className="rounded-xl px-4 py-3 w-full flex flex-col items-center gap-2.5 text-center"
                style={{ background: 'rgba(37,99,235,0.07)', border: '1.5px solid rgba(37,99,235,0.35)' }}>
                <div className="text-[13px] font-semibold leading-snug" style={{ color: '#1E3A8A' }}>
                  {avisoOtraSeccion.texto}
                </div>
                <div className="text-[12px]" style={{ color: '#1E3A8A', opacity: 0.75 }}>
                  Acá no se cuenta, para no sumarlo dos veces.
                </div>
                <button type="button" onClick={avisoOtraSeccion.onIr}
                  className="text-[13px] font-bold px-3.5 py-1.5 rounded-lg cursor-pointer transition-all active:scale-95"
                  style={{ background: '#2563EB', color: '#fff' }}>
                  {avisoOtraSeccion.boton}
                </button>
              </div>
            </div>
          ) : assignedNums.length === 0 ? (
            <div className="h-full min-h-[180px] flex flex-col items-center justify-center gap-3 text-text-3">
              <Package size={32} className="opacity-30" />
              <div className="text-[14px] text-center">Ingresa unidades para generar códigos</div>
            </div>
          ) : (
            <div>
              <div className="print:hidden flex items-center justify-between mb-3 gap-2 flex-wrap">
                <div className="text-[13px] font-semibold text-text-2 flex items-center gap-2 flex-wrap">
                  <span>{assignedNums.length} código{assignedNums.length !== 1 ? 's' : ''}</span>
                  {selectedIndices.size > 0 && (
                    <span className="text-[12px] font-normal text-blue-600">
                      · {selectedIndices.size} seleccionada{selectedIndices.size !== 1 ? 's' : ''}
                    </span>
                  )}
                  {(lastPrint?.print_count ?? 0) > 1 && (
                    <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 rounded"
                      style={{ background: '#FEF3C7', color: '#B45309', border: '1px solid #FDE68A' }}
                      title="Veces que se imprimió esta etiqueta">
                      ↻ Reimpreso ×{lastPrint!.print_count}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {selectedIndices.size > 0 && (
                    <>
                      <button onClick={() => setSelectedIndices(new Set())}
                        className="text-[12px] cursor-pointer px-2.5 py-1.5 rounded border transition-all"
                        style={{ borderColor: 'var(--color-border)', color: '#64748B', background: '#fff' }}>
                        Limpiar
                      </button>
                      <button onClick={() => pedirImpresion('seleccion')}
                        className="flex items-center gap-1.5 text-[12px] font-bold cursor-pointer px-3 py-1.5 rounded transition-all active:scale-95"
                        style={{ background: 'var(--color-info)', color: '#fff', border: 'none' }}>
                        <Printer size={13} /> Imprimir {selectedIndices.size === 1 ? '1 seleccionada' : `${selectedIndices.size} seleccionadas`}
                      </button>
                    </>
                  )}
                  {/* Con algo seleccionado, este botón imprime TODAS — y tiene que decirlo. Antes, en una
                      tarjeta ya impresa decía "Re-imprimir" y se tragaba la selección: se elegía B3 y
                      salían P1, B1, B2 y B3. */}
                  <button onClick={() => pedirImpresion('todas')}
                    className="flex items-center gap-1.5 text-[13px] font-medium cursor-pointer px-3.5 py-1.5 rounded transition-all active:scale-95"
                    style={selectedIndices.size > 0
                      ? { background: '#fff', color: '#64748B', border: '1px solid var(--color-border)' }
                      : isPrinted
                        ? { background: '#fff', color: '#16A34A', border: '1px solid rgba(22,163,74,0.3)' }
                        : { background: 'var(--color-info)', color: '#fff', border: 'none' }}>
                    <Printer size={13} />
                    {selectedIndices.size > 0 ? `Todas (${assignedNums.length})` : isPrinted ? 'Re-imprimir' : 'Imprimir'}
                  </button>
                </div>
              </div>
              {confirmarReimpresion && (
                <div className="print:hidden mb-3 rounded px-3 py-2.5 flex flex-col gap-2"
                  role="alertdialog" aria-label="Confirmar reimpresión"
                  style={{ background: '#FFFBEB', border: '1px solid #FDE68A' }}>
                  <div className="text-[12px] leading-snug" style={{ color: '#92400E' }}>
                    <AlertTriangle size={12} className="inline mr-1" style={{ color: '#92400E' }} />
                    {mensajeReimpresion({
                      ids: yaImpresosDe(confirmarReimpresion),
                      hora: lastPrint?.printed_at ? fmtHoraChile(lastPrint.printed_at) : null,
                      por: lastPrint?.printed_by_name ?? null,
                    })}
                  </div>
                  <div className="flex gap-2 justify-end">
                    <button onClick={() => setConfirmarReimpresion(null)}
                      className="text-[12px] cursor-pointer px-3 py-1.5 rounded border"
                      style={{ borderColor: 'var(--color-border)', color: '#64748B', background: '#fff' }}>
                      Cancelar
                    </button>
                    <button onClick={() => {
                        const cual = confirmarReimpresion;
                        setConfirmarReimpresion(null);
                        if (cual === 'todas') onPrint(); else handlePrintSelected();
                      }}
                      className="flex items-center gap-1.5 text-[12px] font-bold cursor-pointer px-3 py-1.5 rounded"
                      style={{ background: '#B45309', color: '#fff', border: 'none' }}>
                      <Printer size={12} /> Imprimir copia
                    </button>
                  </div>
                </div>
              )}
              {/* Las columnas de Configuración, pero nunca más angostas que una etiqueta legible:
                  en la columna angosta de «Todas» bajan solas a las que quepan. */}
              <div style={{ display: 'grid', gap: 8,
                gridTemplateColumns: `repeat(auto-fill, minmax(max(150px, calc((100% - ${(colsPerRow - 1) * 8}px) / ${colsPerRow})), 1fr))` }}>
                {assignedNums.map((pNum, i) => {
                  const isSelected = selectedIndices.has(i);
                  const slot       = slots[i];
                  const slotTipo   = (slot?.tipo as PickerType | undefined) ?? 'P';
                  const tipoTotal  = slots.filter(s => ((s.tipo as PickerType | undefined) ?? 'P') === slotTipo).length;
                  return (
                    <div key={slot?.id ?? i}
                      style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div onClick={() => toggleIndex(i)}
                        style={{
                          position: 'relative', cursor: 'pointer', borderRadius: 10,
                          outline: isSelected ? '2.5px solid #2563EB' : '2.5px solid transparent',
                          transition: 'outline 0.15s',
                        }}>
                        <BarcodeCard
                          value={`${group.storeCod};${nombreDelSlot ? sanitizeForBarcode(nombreDelSlot(slot)) : barcodePickerName};${refs};${slotTipo}${pNum};${cats}`}
                          palletNum={pNum} total={tipoTotal}
                          storeCod={group.storeCod} pickerLabel={nombreDelSlot?.(slot) ?? pickerLabel}
                          responsibleKey={group.key} allCategories={categoriasDelPallet(slot, allCategories)}
                          totalPickers={totalPickers} tipo={slotTipo}
                          slotId={slot?.id}
                          canonicalId={buildCanonicalId(slotTipo, pNum, group.storeCod, todayISO())}
                          adelanto={!!adelanto} adelantoFecha={adelanto?.fecha_despacho ?? null}
                          aperturaDia={adelanto?.dia_movimientos ?? null}
                          apertura={aperturaDelPallet(group.operations, slot?.refs)}
                          urgencia={urgenciaDelPallet(group.operations, { refs: slot?.refs, tandas: tandasDelBatch(slot?.batch), seccion: slot ? seccionDeSlot(slot) : null })}
                          caja={cajaDeLaEtiqueta(slotTipo, slot?.subtipo)}
                          compact
                        />
                        {isSelected && (
                          <div style={{
                            position: 'absolute', top: 6, right: 6,
                            width: 22, height: 22, borderRadius: '50%',
                            background: '#2563EB', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            boxShadow: '0 2px 6px rgba(37,99,235,0.4)',
                          }}>
                            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                              <path d="M2 6l3 3 5-5" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
