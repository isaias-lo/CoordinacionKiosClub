'use client';

// «Auditoría» en Estadísticas: cuánto audita cada uno y cuánto tarda. Mockup aprobado el 11/12/2026
// (sección 8, «Estadísticas › Auditoría»). Va aparte de Seco, Chocolates y Congelados: una
// auditoría no es picking y no suma en ninguno de ellos ni en el bono. La cuenta —y por qué el
// tiempo es la unión de los lapsos— está en `resumenAuditoria.ts`.

import React, { Fragment, useEffect, useState } from 'react';
import { MAX_DIAS_AUDITORIA, pasaDelMaximo, type ResumenAuditoria } from './resumenAuditoria';
import { miles } from './estadisticas';
import { fmtHoraChile, odooDateToISO } from '@/lib/fechaChile';

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** «jue 10/12». */
function diaCorto(fecha: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fecha ?? ''));
  if (!m) return String(fecha ?? '');
  return `${DIAS[new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()]} ${m[3]}/${m[2]}`;
}

/** «11 h 02», «58 min». */
function duracion(min: number | null | undefined): string {
  if (min == null) return '—';
  return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`;
}

const hora = (odoo: string | null) => (odoo ? fmtHoraChile(odooDateToISO(odoo)) : '—');

type Estado = { cargando: boolean; error: string | null; resumen: ResumenAuditoria | null; truncado: boolean };
const CARGANDO: Estado = { cargando: true, error: null, resumen: null, truncado: false };

export function VistaAuditoria({ desde, hasta }: { desde: string; hasta: string }) {
  const clave = `${desde}|${hasta}`;
  // La respuesta lleva su período, como en `diaMirado.ts`: al cambiarlo, las cifras del anterior
  // seguían a la vista bajo las fechas nuevas hasta que Odoo contestaba (31/12/2026).
  const [respuesta, setRespuesta] = useState<{ clave: string; estado: Estado } | null>(null);
  const muyLargo = pasaDelMaximo(desde, hasta);
  const estado = muyLargo ? { ...CARGANDO, cargando: false }
    : respuesta?.clave === clave ? respuesta.estado : CARGANDO;
  const [abierta, setAbierta] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);

  useEffect(() => {
    setRespuesta(null);
    if (muyLargo) return;
    // Cada pedido tiene el suyo: el que llega tarde no pisa al del período vigente.
    let vivo = true;
    const setEstado = (e: Estado) => setRespuesta({ clave, estado: e });
    fetch('/api/odoo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'auditoria_stats', dateFrom: desde, dateTo: hasta }),
    })
      .then(async r => ({ ok: r.ok, j: await r.json().catch(() => null) }))
      .then(({ ok, j }) => {
        if (!vivo) return;
        if (!ok || !j?.ok) {
          setEstado({ cargando: false, error: j?.error ?? 'No se pudieron traer las auditorías de Odoo.', resumen: null, truncado: false });
        } else {
          setEstado({ cargando: false, error: null, resumen: j.resumen as ResumenAuditoria, truncado: !!j.truncado });
        }
      })
      .catch(() => {
        if (vivo) setEstado({ cargando: false, error: 'Sin conexión con Odoo. Vuelve a intentarlo.', resumen: null, truncado: false });
      });
    return () => { vivo = false; };
  }, [desde, hasta, clave, muyLargo, vuelta]);

  const r = estado.resumen;
  const maxLh = Math.max(1, ...(r?.personas.map(p => p.lineasPorHora ?? 0) ?? [1]));

  return (
    <div className="pk-content" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {estado.cargando && <div className="pk-sub" role="status">Cargando las auditorías de Odoo…</div>}
      {muyLargo && (
        <div className="pk-alert warn" role="status">
          <span>Auditoría muestra hasta {MAX_DIAS_AUDITORIA} días. Elige un período más corto.</span>
        </div>
      )}
      {estado.error && (
        <div className="pk-alert warn" role="alert">
          <span>{estado.error}</span>
          <button type="button" className="pk-btn" onClick={() => setVuelta(v => v + 1)}>Reintentar</button>
        </div>
      )}
      {estado.truncado && (
        <div className="pk-alert warn" role="status"><span>
          <b>El período es demasiado largo y los números están cortados:</b> Odoo devolvió el máximo de 3.000
          auditorías. Mira un rango más corto.
        </span></div>
      )}
      {r && (
        <>
          <div className="pk-kpis">
            <div className="pk-kpi"><span className="l">Auditorías</span><span className="v">{miles(r.auditorias)}</span></div>
            <div className="pk-kpi"><span className="l">SKU auditados</span><span className="v">{miles(r.lineas)}</span></div>
            <div className="pk-kpi"><span className="l">Tiempo auditando</span><span className="v">{duracion(r.minutos)}</span></div>
            <div className="pk-kpi metrica"><span className="l">Ritmo</span>
              <span className="v">{r.lineasPorHora ? <>{miles(r.lineasPorHora)} <small>SKU/h</small></> : '—'}</span></div>
          </div>
          {r.personas.length === 0 ? (
            <div className="pk-sub">No hay auditorías validadas en este período.</div>
          ) : (
            <div className="pk-card" style={{ overflowX: 'auto' }}>
              <table className="pk-tabla">
                <thead>
                  <tr>
                    <th scope="col">Auditor</th>
                    <th scope="col" className="r">Auditorías</th>
                    <th scope="col" className="r">SKU</th>
                    <th scope="col" className="r">Tiempo</th>
                    <th scope="col" className="r">Promedio por auditoría</th>
                    <th scope="col">SKU por hora</th>
                  </tr>
                </thead>
                <tbody>
                  {r.personas.map(p => {
                    const abiertaEsta = abierta === p.persona;
                    return (
                      <Fragment key={p.persona}>
                        <tr style={abiertaEsta ? { background: '#F5F3FF' } : undefined}>
                          <td>
                            {/* Tocar a alguien abre sus auditorías una por una. */}
                            <button type="button" aria-expanded={abiertaEsta}
                                    onClick={() => setAbierta(abiertaEsta ? null : p.persona)}
                                    style={{ font: 'inherit', fontWeight: 700, border: 0, background: 'transparent',
                                             padding: 0, cursor: 'pointer', color: '#0F172A', display: 'inline-flex', gap: 8 }}>
                              <span aria-hidden="true" style={{ color: '#94A3B8' }}>{abiertaEsta ? '▾' : '▸'}</span>{p.persona}
                            </button>
                          </td>
                          <td className="pk-n">{miles(p.auditorias)}</td>
                          <td className="pk-n">{miles(p.lineas)}</td>
                          <td className="pk-n">{p.minutos > 0 ? duracion(p.minutos) : <span style={{ color: '#94A3B8' }}>sin hora</span>}</td>
                          <td className="pk-n">{duracion(p.promedio)}</td>
                          <td>
                            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                              <span style={{ fontFamily: "'IBM Plex Mono', monospace", minWidth: 30, textAlign: 'right' }}>
                                {p.lineasPorHora ?? '—'}
                              </span>
                              {p.lineasPorHora ? (
                                <span aria-hidden="true" style={{ height: 8, borderRadius: 4, background: '#8B5CF6',
                                                                  width: Math.round((p.lineasPorHora / maxLh) * 120) }} />
                              ) : null}
                            </span>
                          </td>
                        </tr>
                        {abiertaEsta && p.detalle.map(d => (
                          <tr key={d.ref} style={{ background: '#FBFAFF', fontSize: 12.5 }}>
                            <td style={{ paddingLeft: 34 }}>
                              <span style={{ fontFamily: "'IBM Plex Mono', monospace", color: '#475569' }}>{diaCorto(d.dia)}</span>
                              {' · '}<b style={{ fontFamily: "'IBM Plex Mono', monospace" }}>{d.cod || '—'}</b>
                              {' · '}{d.movimiento}
                              {d.diaOrigen && d.diaOrigen !== d.dia ? ` · del ${diaCorto(d.diaOrigen)}` : ''}
                              {' · '}<span style={{ fontFamily: "'IBM Plex Mono', monospace", color: '#475569' }}>
                                {d.inicio ? `${hora(d.inicio)}–${hora(d.fin)}` : `validada ${hora(d.fin)}`}
                              </span>
                            </td>
                            <td />
                            <td className="pk-n">{miles(d.lineas)}</td>
                            <td className="pk-n">{duracion(d.minutos)}</td>
                            <td />
                            <td />
                          </tr>
                        ))}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12,
                        fontSize: 12.5, color: '#475569', lineHeight: 1.5 }}>
            <div className="pk-card" style={{ padding: '10px 12px' }}>
              <b style={{ color: '#0F172A' }}>Tiempo = la unión.</b> Dos auditorías de la misma tanda corren a la vez y no
              cuentan dos veces.
            </div>
            <div className="pk-card" style={{ padding: '10px 12px' }}>
              <b style={{ color: '#0F172A' }}>El nombre</b> sale de la cuenta, o de «¿Quién auditó?» si se corrigió en la
              Planilla.
            </div>
            <div className="pk-card" style={{ padding: '10px 12px' }}>
              <b style={{ color: '#0F172A' }}>Sin hora:</b> una auditoría que no pasó por una tanda no tiene desde cuándo
              medirla. Cuenta en auditorías y SKU, no en tiempo.
            </div>
          </div>
        </>
      )}
    </div>
  );
}
