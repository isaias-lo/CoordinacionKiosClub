'use client';

// El cuadro «Reporte del día» de la Planilla (mockup aprobado el 19/12/2026). Las cuentas, el texto
// para WhatsApp y la hoja para imprimir viven en `planilla/reporteDia.ts`; acá solo se leen los
// pallets del día y se dibuja.

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { MovimientoPlanilla } from '../planilla/armarPlanilla';
import type { EstadoTienda } from '../planilla/estadoTienda';
import type { ExtrasDelDia } from '../planilla/extrasPlanilla';
import {
  armarReporte, contarPalletsDelDia, horaDelReporte, htmlReporte, partesPallets, textoReporte,
  type Conteo, type PalletsDelDia,
} from '../planilla/reporteDia';

/** Las unidades del día en `picking_pallets`, de a 1000 (PostgREST corta ahí sin avisar). */
async function leerPallets(fecha: string): Promise<PalletsDelDia> {
  const filas: { tipo: string | null; peso_kg: number | null }[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from('picking_pallets').select('tipo, peso_kg')
      .eq('date', fecha).eq('is_active', true).is('combined_into', null)
      .order('id').range(desde, desde + 999);
    if (error) throw new Error(error.message);
    filas.push(...((data ?? []) as typeof filas));
    if ((data ?? []).length < 1000) break;
  }
  return contarPalletsDelDia(filas);
}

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

export function ReporteDelDia({ fecha, actualizado, movimientos, extras, estados, auditorias, onCerrar }: {
  fecha: string;
  /** Cuándo se trajeron los datos de Odoo: es la hora que dice el reporte. */
  actualizado: Date | null;
  /** Los del día que llegaron a la hoja, los mismos de la barra amarilla. */
  movimientos: readonly MovimientoPlanilla[];
  extras: ExtrasDelDia;
  estados: Readonly<Record<EstadoTienda, number>>;
  auditorias: { validadas: number; enCurso: number };
  onCerrar: () => void;
}) {
  const [pallets, setPallets] = useState<PalletsDelDia | 'cargando' | 'error'>('cargando');
  const [copiado, setCopiado] = useState<'no' | 'si' | 'fallo'>('no');

  useEffect(() => {
    let vivo = true;
    setPallets('cargando');
    leerPallets(fecha).then(p => { if (vivo) setPallets(p); }).catch(() => { if (vivo) setPallets('error'); });
    return () => { vivo = false; };
  }, [fecha]);

  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [onCerrar]);

  const r = useMemo(() => armarReporte({
    fecha, hora: horaDelReporte(actualizado ?? new Date()), movimientos, extras, estados, auditorias,
    pallets: typeof pallets === 'object' ? pallets : null,
  }), [fecha, actualizado, movimientos, extras, estados, auditorias, pallets]);
  const texto = useMemo(() => textoReporte(r), [r]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado('si');
      setTimeout(() => setCopiado(c => (c === 'si' ? 'no' : c)), 2500);
    } catch {
      // Sin permiso de portapapeles: el texto queda a la vista para copiarlo a mano.
      setCopiado('fallo');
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
              Datos de las {r.hora}, con lo que hay en Odoo y en Picking. Cada vez que se abre se vuelve a armar.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => void copiar()}
              style={{ border: 0, background: '#3B5BDB', color: '#fff', borderRadius: 9, padding: '9px 14px',
                       fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>
              {copiado === 'si' ? 'Copiado ✓' : 'Copiar para WhatsApp'}
            </button>
            <button type="button" onClick={imprimir}
              style={{ border: '1px solid #CBD5E1', background: '#fff', color: '#334155', borderRadius: 9,
                       padding: '9px 14px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>
              Imprimir o PDF
            </button>
            <button type="button" onClick={onCerrar} aria-label="Cerrar"
              style={{ border: '1px solid #CBD5E1', background: '#fff', color: '#334155', borderRadius: 9,
                       width: 38, height: 38, fontSize: 15, cursor: 'pointer' }}>✕</button>
          </div>
        </div>

        {copiado === 'fallo' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12.5, color: '#B42318' }}>No se pudo copiar solo: selecciona el texto y cópialo.</span>
            <textarea readOnly value={texto} aria-label="Texto del reporte" rows={10}
              style={{ fontSize: 12.5, fontFamily: 'inherit', border: '1px solid #CBD5E1', borderRadius: 8, padding: 8 }} />
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 440px), 1fr))', gap: 12, alignItems: 'start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <section style={CAJA}>
              <h3 style={TITULO}>Movimientos</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
                <Dato n={m.total} texto="del día" />
                <Dato n={m.hechos} texto="hechos" color="#15803D" />
                <Dato n={m.enCurso} texto="en curso" color="#1D4ED8" />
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
      </div>
    </div>
  );
}
