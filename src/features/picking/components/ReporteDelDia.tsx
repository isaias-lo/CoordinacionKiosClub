'use client';

// El cuadro «Reporte del día» de la Planilla. v1 aprobada el 19/12/2026; v2 aprobada el mismo día:
// dos pestañas —«Resumen», el reporte de siempre, y «Tiendas por tipo», lo guardado en Bodega por
// tienda separado por el tipo de sus movimientos— y un botón para copiar cada una.
//
// «Copiar tiendas por tipo» pega el MISMO texto que «Copiar todo» en Bodega › Manual / Calendario:
// las dos pantallas arman las líneas con `lineasDeSesion` y el texto con `textoTiendasPorTipo`. Lo
// único que cambia es de dónde sale el tipo de cada tienda: acá, de los movimientos que ya están en
// la hoja; en Bodega, de la misma lectura de Odoo. Las cuentas y los textos viven en
// `planilla/reporteDia.ts` y `despacho/shared/tiendasPorTipo.ts`; acá se leen los datos y se dibuja.

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { fetchCounts } from '@/lib/despachoSesion';
import { buildManualText, lineaTotal, type ManualLine } from '@/features/despacho/shared/manualText';
import { lineasDeSesion } from '@/features/despacho/shared/lineasManual';
import {
  agregadosPorTienda, avisosAltoPorTienda, lineasPesaje, resumenPesaje, type SlotPesaje,
} from '@/features/despacho/shared/manualPesaje';
import {
  agruparPorTipo, llevaBloques, marcaOtrosTipos, rotuloDe, textoTiendasPorTipo, tiposDesdeMovimientos,
  totalDe, type GrupoTiendas, type TiposPorTienda,
} from '@/features/despacho/shared/tiendasPorTipo';
import type { MovimientoPlanilla } from '../planilla/armarPlanilla';
import type { EstadoTienda } from '../planilla/estadoTienda';
import type { ExtrasDelDia } from '../planilla/extrasPlanilla';
import {
  armarReporte, contarPalletsDelDia, diaCorto, horaDelReporte, htmlReporte, palletsPorTienda, partesPallets, textoReporte,
  type Conteo,
} from '../planilla/reporteDia';

/** Una unidad activa del día en `picking_pallets`. */
interface FilaPallet extends SlotPesaje { combined_into: number | null }

/**
 * Las unidades activas del día, de a 1000 (PostgREST corta ahí sin avisar). Las mismas columnas y
 * el mismo filtro con que Bodega › Manual saca el pesaje y los avisos de alto, más `combined_into`:
 * el conteo del resumen deja fuera lo unificado, como desde la v1.
 */
async function leerPallets(fecha: string): Promise<FilaPallet[]> {
  const filas: FilaPallet[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from('picking_pallets')
      .select('store_cod, tipo, peso_kg, alto, picker_label, combined_into')
      .eq('date', fecha).eq('is_active', true)
      .order('id').range(desde, desde + 999);
    if (error) throw new Error(error.message);
    filas.push(...((data ?? []) as FilaPallet[]));
    if ((data ?? []).length < 1000) break;
  }
  return filas;
}

const kgTexto = (kg: number) => Math.round(kg).toLocaleString('es-CL');

const CAJA = { border: '1px solid #E4E7EC', borderRadius: 12, padding: '12px 14px', background: '#fff',
               display: 'flex', flexDirection: 'column', gap: 9 } as const;
const TITULO = { margin: 0, fontSize: 11.5, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase',
                 color: '#344054' } as const;
const TH = { textAlign: 'left', fontSize: 10.5, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase',
             color: '#5F6B7D', padding: '5px 8px', borderBottom: '1px solid #E4E7EC' } as const;
const TD = { padding: '6px 8px', borderBottom: '1px solid #EEF0F3', fontSize: 13 } as const;
const NUM = { ...TD, textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

function Dato({ n, texto, color = '#0F172A' }: { n: number | string; texto: string; color?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <span style={{ fontSize: 24, fontWeight: 800, color, fontVariantNumeric: 'tabular-nums' }}>{n}</span>
      <span style={{ fontSize: 12, color: '#5F6B7D' }}>{texto}</span>
    </div>
  );
}

function TablaConteos({ rotulo, filas, total }: {
  rotulo: string; filas: Array<{ nombre: string; c: Conteo }>; total?: Conteo;
}) {
  const fila = (nombre: string, c: Conteo, fuerte = false) => (
    <tr key={nombre} style={fuerte ? { background: '#F8FAFC', fontWeight: 800 } : undefined}>
      <td style={TD}>{nombre}</td>
      <td style={NUM}>{c.hechos}</td><td style={NUM}>{c.enCurso}</td><td style={NUM}>{c.porAsignar}</td>
      <td style={NUM}>{c.total}</td><td style={NUM}>{c.lineas.toLocaleString('es-CL')}</td>
    </tr>
  );
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>
          <th style={TH}>{rotulo}</th>
          {['Hechos', 'En curso', 'Por asignar', 'Total', 'Líneas'].map(h => <th key={h} style={{ ...TH, textAlign: 'right' }}>{h}</th>)}
        </tr></thead>
        <tbody>
          {filas.map(f => fila(f.nombre, f.c))}
          {total && fila('Total', total, true)}
        </tbody>
      </table>
    </div>
  );
}

const BOTON = { borderRadius: 9, padding: '9px 14px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' } as const;
const PRIMARIO = { ...BOTON, border: 0, background: '#3B5BDB', color: '#fff' } as const;
const SECUNDARIO = { ...BOTON, border: '1px solid #CBD5E1', background: '#fff', color: '#334155' } as const;
const CHIP = { display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 8, padding: '3px 10px',
               fontSize: 12.5, fontWeight: 800, letterSpacing: '.08em' } as const;

/** El título de un bloque: la urgencia con la banda a franjas de la etiqueta, el resto con borde. */
function ChipTipo({ tipo }: { tipo: GrupoTiendas['tipo'] }) {
  if (tipo === 'Urgencia') {
    return <span style={{ ...CHIP, color: '#fff', background: 'repeating-linear-gradient(-45deg, #0F172A 0 8px, #283447 8px 16px)' }}>🚨 URGENCIA</span>;
  }
  return <span style={{ ...CHIP, color: '#0F172A', border: '1.5px solid #0F172A' }}>{rotuloDe(tipo)}</span>;
}

type Avisos = Readonly<Record<string, { cerca: number; excede: number }>>;
type Agregados = Readonly<Record<string, { a: number; w: number }>>;

/** Un bloque de «Tiendas por tipo»: código y nombre, lo guardado en Bodega, el aviso de alto y los kilos. */
function TablaTiendas({ g, conTitulo, tipos, avisos, agregados, kg, nombres }: {
  g: GrupoTiendas; conTitulo: boolean; tipos: TiposPorTienda; avisos: Avisos; agregados: Agregados;
  kg: Readonly<Record<string, number>>; nombres?: ReadonlyMap<string, string>;
}) {
  const tot = totalDe(g.lineas);
  const hayC = g.lineas.some(l => l.c > 0);
  const agDe = (cod: string) => [agregados[cod]?.a && `${agregados[cod].a}A`, agregados[cod]?.w && `${agregados[cod].w}W`].filter(Boolean).join(' · ');
  const hayAg = g.lineas.some(l => agDe(l.cod) !== '');
  const kgTot = g.lineas.reduce((a, l) => a + (kg[l.cod] ?? 0), 0);
  const num = (v: number) => <td style={{ ...NUM, ...(v ? null : { color: '#CBD5E1' }) }}>{v}</td>;
  const n = g.lineas.length;
  return (
    <section style={CAJA}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        {conTitulo ? <ChipTipo tipo={g.tipo} /> : <h3 style={TITULO}>Tiendas</h3>}
        <span style={{ fontSize: 12.5, color: '#334155', fontVariantNumeric: 'tabular-nums' }}>
          {n} {n === 1 ? 'tienda' : 'tiendas'} · {tot.p + tot.b + tot.c + tot.ch} unidades · {kgTexto(kgTot)} kg
        </span>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>
            <th style={TH}>Tienda</th>
            {['P', 'B', 'CH', ...(hayC ? ['C'] : []), ...(hayAg ? ['Agreg.'] : []), 'Alto', 'Kg'].map(h =>
              <th key={h} style={{ ...TH, textAlign: 'right' }}>{h}</th>)}
          </tr></thead>
          <tbody>
            {g.lineas.map(l => {
              const av = avisos[l.cod];
              const altos = av ? av.cerca + av.excede : 0;
              const marca = marcaOtrosTipos(tipos[l.cod]);
              return (
                <tr key={l.cod}>
                  <td style={TD}>
                    <b style={{ fontFamily: 'ui-monospace, monospace' }}>{l.cod}</b>{' '}
                    <span style={{ color: '#64748B' }}>{nombres?.get(l.cod) ?? ''}</span>
                    {marca && (
                      <span title="También tiene movimientos de otro tipo hoy"
                        style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: '#334155', border: '1px solid #CBD5E1', borderRadius: 6, padding: '0 5px' }}>
                        {marca}
                      </span>
                    )}
                  </td>
                  {num(l.p)}{num(l.b)}{num(l.ch)}{hayC && num(l.c)}
                  {hayAg && <td style={NUM}>{agDe(l.cod)}</td>}
                  <td style={NUM}>
                    {av && altos > 0 && (
                      <span style={{ display: 'inline-block', borderRadius: 6, padding: '0 6px', fontSize: 12, fontWeight: 700,
                                     ...(av.excede ? { background: '#FDECEC', color: '#B42318' } : { background: '#FFF4E5', color: '#B45309' }) }}>
                        ⚠ {altos}
                      </span>
                    )}
                  </td>
                  <td style={NUM}>{kgTexto(kg[l.cod] ?? 0)}</td>
                </tr>
              );
            })}
            <tr style={{ background: '#F8FAFC', fontWeight: 800 }}>
              <td style={TD}>Subtotal · {n} {n === 1 ? 'tienda' : 'tiendas'}</td>
              <td style={NUM}>{tot.p}</td><td style={NUM}>{tot.b}</td><td style={NUM}>{tot.ch}</td>
              {hayC && <td style={NUM}>{tot.c}</td>}
              {hayAg && <td style={NUM} />}
              <td style={NUM} />
              <td style={NUM}>{kgTexto(kgTot)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

interface ListaTiendas {
  withItems: ManualLine[];
  resumen: ReturnType<typeof resumenPesaje>;
  avisos: Avisos;
  agregados: Agregados;
  kg: Record<string, number>;
  grupos: GrupoTiendas[];
  bloques: boolean;
  texto: string;
}

/** La pestaña «Tiendas por tipo»: los bloques en dos columnas parejas y el TOTAL al pie de la más corta. */
function PanelTiendas({ lista, cargando, errorBodega, errorPallets, tipos, nombres }: {
  lista: ListaTiendas | null; cargando: boolean; errorBodega: boolean; errorPallets: boolean;
  tipos: TiposPorTienda; nombres?: ReadonlyMap<string, string>;
}) {
  const nota = { fontSize: 12.5, color: '#64748B' } as const;
  if (cargando) return <span style={nota}>Leyendo lo guardado en Bodega…</span>;
  if (errorBodega) return <span style={{ ...nota, color: '#B42318' }}>No se pudo leer lo guardado en Bodega.</span>;
  if (!lista || lista.withItems.length === 0) return <span style={nota}>Todavía no hay nada guardado en Bodega para este día.</span>;

  const grupos: GrupoTiendas[] = lista.bloques ? lista.grupos : [{ tipo: null, lineas: lista.withItems }];
  const cols: GrupoTiendas[][] = [[], []];
  const alto = [0, 0];
  for (const g of grupos) {
    const i = alto[0] <= alto[1] ? 0 : 1;
    cols[i].push(g);
    alto[i] += g.lineas.length + 3;
  }
  const colTotal = alto[0] <= alto[1] ? 0 : 1;
  const hayMarcas = lista.withItems.some(l => marcaOtrosTipos(tipos[l.cod]) !== '');
  const total = (
    <section style={{ ...CAJA, background: '#F8FAFC' }}>
      <b style={{ fontSize: 14.5, color: '#0F172A' }}>
        {lineaTotal(totalDe(lista.withItems), lista.withItems.length, { a: lista.resumen.a, w: lista.resumen.w })}
      </b>
      {lineasPesaje(lista.resumen).map(x => <span key={x} style={{ fontSize: 13, color: '#334155' }}>{x}</span>)}
      <span style={{ fontSize: 12, color: '#64748B' }}>En el TOTAL los chocolates suman como bultos, igual que en Bodega y en el Enrutador.</span>
    </section>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <span style={nota}>
        Lo guardado en Bodega por tienda, separado por el tipo de sus movimientos del día en Odoo. «Copiar tiendas por tipo»
        pega lo mismo que «Copiar todo» en Bodega › Manual / Calendario.
        {hayMarcas ? ' Una tienda con dos tipos va en el primero, marcada.' : ''}
      </span>
      {errorPallets && <span style={{ ...nota, color: '#B42318' }}>No se pudieron leer los pallets: la lista sale sin pesaje, sin altos y sin kilos.</span>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        {cols.map((col, i) => (col.length > 0 || i === colTotal ? (
          <div key={i} style={{ flex: '1 1 440px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {col.map(g => (
              <TablaTiendas key={g.tipo ?? 'otras'} g={g} conTitulo={lista.bloques} tipos={tipos}
                avisos={lista.avisos} agregados={lista.agregados} kg={lista.kg} nombres={nombres} />
            ))}
            {i === colTotal && total}
          </div>
        ) : null))}
      </div>
    </div>
  );
}

type Cual = 'resumen' | 'tiendas';

export function ReporteDelDia({ fecha, actualizado, movimientos, extras, estados, auditorias, nombres, onCerrar }: {
  fecha: string;
  /** Cuándo se trajeron los datos de Odoo: es la hora que dice el reporte. */
  actualizado: Date | null;
  /** Los del día que llegaron a la hoja, los mismos de la barra amarilla. */
  movimientos: readonly MovimientoPlanilla[];
  extras: ExtrasDelDia;
  estados: Readonly<Record<EstadoTienda, number>>;
  auditorias: { validadas: number; enCurso: number };
  /** Código → nombre del catálogo. Solo para la pantalla: el texto copiado no lleva nombres. */
  nombres?: ReadonlyMap<string, string>;
  onCerrar: () => void;
}) {
  const [pestana, setPestana] = useState<Cual>('resumen');
  const [pallets, setPallets] = useState<FilaPallet[] | 'cargando' | 'error'>('cargando');
  const [bodega, setBodega] = useState<{ lineas: ManualLine[]; hora: string } | 'cargando' | 'error'>('cargando');
  const [copiado, setCopiado] = useState<{ cual: Cual; estado: 'si' | 'fallo' } | null>(null);

  useEffect(() => {
    let vivo = true;
    setPallets('cargando');
    leerPallets(fecha).then(p => { if (vivo) setPallets(p); }).catch(() => { if (vivo) setPallets('error'); });
    return () => { vivo = false; };
  }, [fecha]);

  // Lo guardado en Bodega ese día (`despacho_sesion`), y la hora en que se leyó: es la que dice el
  // encabezado del texto de las tiendas, igual que en Bodega es la de copiar.
  useEffect(() => {
    let vivo = true;
    setBodega('cargando');
    fetchCounts(fecha)
      .then(filas => { if (vivo) setBodega({ lineas: lineasDeSesion(filas), hora: horaDelReporte(new Date()) }); })
      .catch(() => { if (vivo) setBodega('error'); });
    return () => { vivo = false; };
  }, [fecha]);

  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [onCerrar]);

  const filas = Array.isArray(pallets) ? pallets : null;
  // El resumen cuenta como la v1: sin lo unificado. Y por tienda, para las unidades de cada tipo.
  const delResumen = useMemo(() => filas?.filter(f => f.combined_into == null) ?? null, [filas]);
  // Por tienda y por tipo de unidad: cada bloque del texto dice de qué son sus unidades (30/12/2026).
  const porTienda = useMemo(() => (delResumen ? palletsPorTienda(delResumen) : null), [delResumen]);

  const r = useMemo(() => armarReporte({
    fecha, hora: horaDelReporte(actualizado ?? new Date()), movimientos, extras, estados, auditorias,
    pallets: delResumen ? contarPalletsDelDia(delResumen) : null, palletsPorTienda: porTienda,
  }), [fecha, actualizado, movimientos, extras, estados, auditorias, delResumen, porTienda]);
  const texto = useMemo(() => textoReporte(r), [r]);

  // «Tiendas por tipo»: las líneas, el pesaje y los altos como los saca Bodega › Manual, y el tipo
  // de cada tienda desde los movimientos de la hoja.
  const tipos = useMemo(() => tiposDesdeMovimientos(movimientos), [movimientos]);
  const lista = useMemo((): ListaTiendas | null => {
    if (typeof bodega !== 'object' || pallets === 'cargando') return null;
    const slots = filas ?? [];
    const { withItems } = buildManualText(bodega.lineas);
    const vis = new Set(withItems.map(l => l.cod));
    const resumen = resumenPesaje(slots, vis);
    const avisos = avisosAltoPorTienda(slots, vis);
    const agregados = agregadosPorTienda(slots, vis);
    const kg: Record<string, number> = {};
    for (const x of slots) if (vis.has(x.store_cod)) kg[x.store_cod] = (kg[x.store_cod] ?? 0) + (Number(x.peso_kg) || 0);
    const grupos = agruparPorTipo(withItems, tipos);
    return {
      withItems, resumen, avisos, agregados, kg, grupos, bloques: llevaBloques(grupos),
      texto: textoTiendasPorTipo({ lineas: withItems, avisos, agregados, resumen, tipos, dia: diaCorto(fecha), hora: bodega.hora }),
    };
  }, [bodega, pallets, filas, tipos, fecha]);

  const textoDe = (cual: Cual) => (cual === 'resumen' ? texto : lista?.texto ?? '');
  const copiar = async (cual: Cual) => {
    const t = textoDe(cual);
    if (!t) return;
    try {
      await navigator.clipboard.writeText(t);
      setCopiado({ cual, estado: 'si' });
      setTimeout(() => setCopiado(c => (c?.cual === cual && c.estado === 'si' ? null : c)), 2500);
    } catch {
      // Sin permiso de portapapeles: el texto queda a la vista para copiarlo a mano.
      setCopiado({ cual, estado: 'fallo' });
    }
  };
  const imprimir = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(htmlReporte(r));
    w.document.close();
    w.focus();
    w.print();
  };

  const m = r.movimientos;
  const pctHechos = m.total ? Math.round((m.hechos / m.total) * 100) : 0;
  const pctCurso = m.total ? Math.round((m.enCurso / m.total) * 100) : 0;

  return (
    <div role="dialog" aria-modal="true" aria-label="Reporte del día"
         style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center',
                  justifyContent: 'center', padding: 16 }}>
      <button type="button" onClick={onCerrar} aria-label="Cerrar el reporte"
              style={{ position: 'absolute', inset: 0, border: 'none', cursor: 'default', background: 'rgba(15,23,42,0.45)' }} />
      <div style={{ position: 'relative', background: '#F8FAFC', borderRadius: 16, padding: '18px 20px',
                    width: 1060, maxWidth: '100%', maxHeight: '90vh', overflow: 'auto',
                    boxShadow: '0 20px 50px rgba(15,23,42,0.3)', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#0F172A' }}>Reporte del día · {r.dia}</div>
            <div style={{ fontSize: 12.5, color: '#64748B' }}>
              Datos de las {r.hora}, con lo que hay en Odoo, en Picking y en Bodega. Cada vez que se abre se vuelve a armar.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => void copiar('resumen')} style={pestana === 'resumen' ? PRIMARIO : SECUNDARIO}>
              {copiado?.cual === 'resumen' && copiado.estado === 'si' ? 'Copiado ✓' : 'Copiar resumen'}
            </button>
            <button type="button" onClick={() => void copiar('tiendas')} disabled={!lista?.texto}
              style={{ ...(pestana === 'tiendas' ? PRIMARIO : SECUNDARIO), ...(lista?.texto ? null : { opacity: 0.5, cursor: 'default' }) }}>
              {copiado?.cual === 'tiendas' && copiado.estado === 'si' ? 'Copiado ✓' : 'Copiar tiendas por tipo'}
            </button>
            <button type="button" onClick={imprimir} style={SECUNDARIO}>Imprimir o PDF</button>
            <button type="button" onClick={onCerrar} aria-label="Cerrar"
              style={{ border: '1px solid #CBD5E1', background: '#fff', color: '#334155', borderRadius: 9,
                       width: 38, height: 38, fontSize: 15, cursor: 'pointer' }}>✕</button>
          </div>
        </div>

        {copiado?.estado === 'fallo' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12.5, color: '#B42318' }}>No se pudo copiar solo: selecciona el texto y cópialo.</span>
            <textarea readOnly value={textoDe(copiado.cual)} aria-label="Texto para copiar" rows={10}
              style={{ fontSize: 12.5, fontFamily: 'inherit', border: '1px solid #CBD5E1', borderRadius: 8, padding: 8 }} />
          </div>
        )}

        <div role="tablist" aria-label="Qué mostrar" style={{ display: 'flex', gap: 2, borderBottom: '1px solid #E2E8F0' }}>
          {(['resumen', 'tiendas'] as const).map(id => (
            <button key={id} type="button" role="tab" aria-selected={pestana === id} onClick={() => setPestana(id)}
              style={{ border: 0, background: 'none', padding: '8px 12px', marginBottom: -1, fontSize: 14, fontFamily: 'inherit',
                       fontWeight: pestana === id ? 800 : 700, color: pestana === id ? '#0F172A' : '#64748B', cursor: 'pointer',
                       borderBottom: `3px solid ${pestana === id ? '#3B5BDB' : 'transparent'}` }}>
              {id === 'resumen' ? 'Resumen' : 'Tiendas por tipo'}
              {id === 'tiendas' && lista && lista.withItems.length > 0 && (
                <span style={{ marginLeft: 6, background: '#EEF2FF', color: '#3B5BDB', borderRadius: 999, padding: '1px 8px', fontSize: 12 }}>
                  {lista.withItems.length}
                </span>
              )}
            </button>
          ))}
        </div>

        {pestana === 'tiendas' && (
          <PanelTiendas lista={lista} cargando={bodega === 'cargando' || pallets === 'cargando'}
            errorBodega={bodega === 'error'} errorPallets={pallets === 'error'} tipos={tipos} nombres={nombres} />
        )}

        {pestana === 'resumen' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 440px), 1fr))', gap: 12, alignItems: 'start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <section style={CAJA}>
              <h3 style={TITULO}>Movimientos</h3>
              {/* Cinco columnas en el computador; en el teléfono bajan a dos filas (30/12/2026). «Personas en curso»
                  va en gris oscuro para no leerse como otro «en curso»: son las personas de esos movimientos. */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(72px, 1fr))', gap: 10 }}>
                <Dato n={m.total} texto="del día" />
                <Dato n={m.hechos} texto="hechos" color="#15803D" />
                <Dato n={m.enCurso} texto="en curso" color="#1D4ED8" />
                <Dato n={m.personasEnCurso} texto={m.personasEnCurso === 1 ? 'persona en curso' : 'personas en curso'} color="#334155" />
                <Dato n={m.porAsignar} texto={m.tiendasPorAsignar ? `por asignar · ${m.tiendasPorAsignar} tiendas` : 'por asignar'} color="#B45309" />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div aria-hidden="true" style={{ flex: 1, height: 8, borderRadius: 999, background: '#EEF0F3', overflow: 'hidden', display: 'flex' }}>
                  <div style={{ width: `${pctHechos}%`, background: '#16A34A' }} />
                  <div style={{ width: `${pctCurso}%`, background: '#3B82F6' }} />
                </div>
                <span style={{ fontSize: 12.5, color: '#334155', whiteSpace: 'nowrap' }}>asignado {m.asignados} de {m.total} · {m.pct}%</span>
              </div>
            </section>
            <section style={CAJA}>
              <h3 style={TITULO}>Por tipo</h3>
              <TablaConteos rotulo="Tipo"
                filas={[
                  ...r.porTipo.map(t => ({ nombre: t.tipo === 'Apertura' && t.tiendas.length ? `Apertura · ${t.tiendas.length <= 3 ? t.tiendas.join(', ') : `${t.tiendas.length} tiendas`}` : t.tipo, c: t.conteo })),
                  ...r.extras.map(x => ({ nombre: x.tipo === 'Agregados' ? `Agregados (Cheaf incluido${r.cheaf ? `: ${r.cheaf}` : ''})` : x.tipo, c: x.conteo })),
                ]}
                total={[...r.porTipo.map(t => t.conteo), ...r.extras.map(x => x.conteo)].reduce((a, c) => ({
                  hechos: a.hechos + c.hechos, enCurso: a.enCurso + c.enCurso, porAsignar: a.porAsignar + c.porAsignar,
                  total: a.total + c.total, lineas: a.lineas + c.lineas }), { hechos: 0, enCurso: 0, porAsignar: 0, total: 0, lineas: 0 })} />
            </section>
            <section style={CAJA}>
              <h3 style={TITULO}>Por sección</h3>
              <TablaConteos rotulo="Sección" filas={r.porSeccion.map(s => ({ nombre: s.seccion, c: s.conteo }))} />
            </section>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <section style={CAJA}>
              <h3 style={TITULO}>Tiendas · {r.tiendas.total} del día</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
                <Dato n={r.tiendas.listas} texto={r.tiendas.listas === 1 ? 'lista' : 'listas'} color="#15803D" />
                <Dato n={r.tiendas.enCurso} texto="en curso" color="#1D4ED8" />
                <Dato n={r.tiendas.sinEmpezar} texto="sin empezar" />
              </div>
            </section>
            <section style={CAJA}>
              <h3 style={TITULO}>Auditorías</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                <Dato n={r.auditorias.validadas} texto={r.auditorias.validadas === 1 ? 'validada' : 'validadas'} />
                <Dato n={r.auditorias.enCurso} texto="en curso" />
              </div>
            </section>
            <section style={CAJA}>
              <h3 style={TITULO}>Pallets desde Picking{r.pallets ? ` · ${r.pallets.total}` : ''}</h3>
              {pallets === 'cargando' && <span style={{ fontSize: 12.5, color: '#64748B' }}>Contando las unidades del día…</span>}
              {pallets === 'error' && <span style={{ fontSize: 12.5, color: '#B42318' }}>No se pudieron leer: el resto del reporte sale igual.</span>}
              {r.pallets && (
                <>
                  <span style={{ fontSize: 13.5, color: '#0F172A' }}>{partesPallets(r.pallets).join(' · ')}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div aria-hidden="true" style={{ flex: 1, height: 8, borderRadius: 999, background: '#EEF0F3', overflow: 'hidden' }}>
                      <div style={{ width: `${r.pallets.total ? Math.round((r.pallets.pesados / r.pallets.total) * 100) : 0}%`, height: '100%', background: '#0F766E' }} />
                    </div>
                    <span style={{ fontSize: 12.5, color: '#334155', whiteSpace: 'nowrap' }}>{r.pallets.pesados} ya pesados en Bodega</span>
                  </div>
                </>
              )}
            </section>
            <section style={CAJA}>
              <h3 style={TITULO}>Con movimientos por asignar{r.pendientes.length ? ` · ${r.pendientes.length} tiendas` : ''}</h3>
              {r.pendientes.length === 0
                ? <span style={{ fontSize: 12.5, color: '#64748B' }}>Nada por asignar.</span>
                : (
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', columnGap: 14 }}>
                    {r.pendientes.map(p => (
                      <li key={p.cod} style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '4px 0', borderBottom: '1px solid #F1F2F4', fontSize: 13 }}>
                        <span style={{ fontFamily: 'ui-monospace, monospace', fontWeight: 700, minWidth: 50 }}>{p.cod}</span>
                        <span style={{ flex: 1, color: '#334155' }}>
                          {p.tipos.length === 1 && p.tipos[0] === 'Apertura' ? 'Apertura: ' : ''}{p.secciones.join(', ')}
                        </span>
                        <span style={{ fontWeight: 700, color: '#B45309', fontVariantNumeric: 'tabular-nums' }}>{p.n}</span>
                      </li>
                    ))}
                  </ul>
                )}
            </section>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
