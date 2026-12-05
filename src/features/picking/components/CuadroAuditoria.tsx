'use client';

// El cuadro de «Registrar auditoría»: la vista previa de lo que se va a escribir en la planilla
// «Auditorias_KIOSCLUB» y, al confirmar, lo que quedó escrito. Sigue el mockup aprobado el
// 03/12/2026 (https://claude.ai/artifact/CmCDDy6Qu72tRZnH5pD1dH) y el mismo orden que el cuadro de
// olas: PRIMERO lo que no se va a escribir, después lo que sí.
//
// «Pendiente» es una celda que la app deja vacía porque no puede saber el nombre con seguridad.
// El motivo va escrito debajo, a la vista: en el mockup iba en un `title` que solo se veía al
// pasar el mouse, y nadie entendió qué quería decir «a mano».

import { useEffect, useMemo } from 'react';
import type { CeldaVista, FilaVista } from '../planilla/registroAuditoria';

/** Lo que devuelve `/api/planilla-auditoria`, en sus dos modos y en sus fallas. */
export interface RespuestaAuditoria {
  ok?: boolean;
  modo?: 'previo' | 'escrito';
  motivo?: 'sin-permiso' | 'no-calzan';
  error?: string;
  desde?: string;
  hasta?: string;
  altas?: Array<{ fila: number; C: string }>;
  avisos?: Array<{ tipo: string; ref?: string; detalle: string }>;
  filas?: FilaVista[];
  /** Auditores corregidos en la Planilla sobre celdas que ya tenían otro nombre en la hoja. */
  reemplazos?: Array<{ fila: number; ref: string; antes: string; despues: string }>;
  cuenta?: { auditorias: number; filasNuevas: number; pickers: number; auditores: number };
  celdas?: { documentos: number; movimientos: number };
}

const ddmm = (iso?: string) => (iso ? iso.split('-').reverse().join('/') : '');

/** Los pendientes agrupados por motivo: «Auditor (K), 4 filas: …». */
function agrupar(r: RespuestaAuditoria) {
  const grupos = new Map<string, { col: 'J' | 'K'; motivo: string; filas: number[] }>();
  for (const f of r.filas ?? []) {
    for (const col of ['J', 'K'] as const) {
      const c = f[col];
      if (c.estado !== 'pendiente') continue;
      const k = `${col}|${c.motivo}`;
      const g = grupos.get(k) ?? { col, motivo: c.motivo, filas: [] };
      g.filas.push(f.fila);
      grupos.set(k, g);
    }
  }
  return [...grupos.values()].sort((a, b) => b.filas.length - a.filas.length);
}

/** Los avisos que no son de una celda: filas que no se agregan, cuentas que no calzan… */
const AVISOS_DE_FILA = new Set(['sin-picker', 'sin-auditor']);

export function CuadroAuditoria({
  r, desde, hasta, minimo, maximo, trabajando, cambiado, reemplazar,
  onDesde, onHasta, onRevisar, onCerrar, onConfirmar, onReemplazar,
}: {
  r: RespuestaAuditoria | null;
  desde: string;
  hasta: string;
  /** El primer día que admite el botón. */
  minimo: string;
  maximo: string;
  trabajando: boolean;
  /** El rango cambió desde la última vista previa: confirmar sin revisar no se permite. */
  cambiado: boolean;
  onDesde: (v: string) => void;
  onHasta: (v: string) => void;
  onRevisar: () => void;
  onCerrar: () => void;
  onConfirmar: () => void;
  /** Cambiar también las celdas que ya tenían otro nombre (decisión del 04/12/2026: solo si se marca). */
  reemplazar: boolean;
  onReemplazar: (v: boolean) => void;
}) {
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [onCerrar]);

  const escrito = r?.modo === 'escrito';
  const ok = r?.ok === true;
  const grupos = useMemo(() => (r ? agrupar(r) : []), [r]);
  const otros = (r?.avisos ?? []).filter(a => !AVISOS_DE_FILA.has(a.tipo));
  const pendientes = grupos.reduce((n, g) => n + g.filas.length, 0);
  const nuevas = r?.altas?.length ?? 0;
  const pickers = r?.cuenta?.pickers ?? 0;
  const auditores = r?.cuenta?.auditores ?? 0;
  const reemplazos = r?.reemplazos ?? [];
  const aCambiar = !escrito && reemplazar ? reemplazos.length : 0;
  const nombres = pickers + auditores;
  const altas = r?.altas ?? [];
  const tramo = altas.length ? `${altas[0].fila} a ${altas[altas.length - 1].fila}` : '';

  const base = nuevas > 0
    ? `Sí, agregar ${nuevas} ${nuevas === 1 ? 'fila' : 'filas'}${nombres ? ` y escribir ${nombres} ${nombres === 1 ? 'nombre' : 'nombres'}` : ''}`
    : nombres > 0 ? `Sí, escribir ${nombres} ${nombres === 1 ? 'nombre' : 'nombres'}` : '';
  const confirmar = aCambiar > 0
    ? (base ? `${base} y cambiar ${aCambiar}` : `Sí, cambiar ${aCambiar} ${aCambiar === 1 ? 'auditor' : 'auditores'}`)
    : base;

  return (
    <div role="dialog" aria-modal="true" aria-label="Registrar auditorías en Auditorias_KIOSCLUB"
         style={{ position: 'fixed', inset: 0, zIndex: 50,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <button type="button" onClick={onCerrar} aria-label="Cerrar sin registrar"
              style={{ position: 'absolute', inset: 0, border: 'none', cursor: 'default',
                       background: 'rgba(15,23,42,0.45)' }} />
      <div style={{ position: 'relative', background: '#fff', borderRadius: 14, padding: '20px 22px',
                    width: 820, maxWidth: '100%', maxHeight: '88vh', overflow: 'auto',
                    boxShadow: '0 20px 50px rgba(15,23,42,0.3)',
                    display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <div style={{ fontSize: 16.5, fontWeight: 800, color: '#0F172A', lineHeight: 1.25 }}>
            {escrito ? 'Registrado en «Auditorias_KIOSCLUB»' : 'Registrar las auditorías en «Auditorias_KIOSCLUB»'}
          </div>
          {ok && r?.cuenta && (
            <div style={{ fontSize: 12.5, color: '#64748B', marginTop: 3 }}>
              {r.cuenta.auditorias} {r.cuenta.auditorias === 1 ? 'auditoría' : 'auditorías'} en Odoo con origen
              {r.desde === r.hasta ? ` del ${ddmm(r.desde)}` : ` del ${ddmm(r.desde)} al ${ddmm(r.hasta)}`}
              {!escrito && ` · ${r.cuenta.filasNuevas} sin cargar`}
            </div>
          )}
        </div>

        {/* El rango. Escribir de nuevo con otro rango obliga a revisar antes: confirmar a ciegas
            un rango que no se miró no es confirmar. */}
        {!escrito && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
            <label htmlFor="aud-desde" style={ETIQUETA}>Desde
              <input id="aud-desde" type="date" value={desde} min={minimo} max={maximo}
                     onChange={e => onDesde(e.target.value)} style={ENTRADA} />
            </label>
            <label htmlFor="aud-hasta" style={ETIQUETA}>Hasta
              <input id="aud-hasta" type="date" value={hasta} min={desde || minimo} max={maximo}
                     onChange={e => onHasta(e.target.value)} style={ENTRADA} />
            </label>
            <button type="button" onClick={onRevisar} disabled={trabajando || !cambiado}
                    style={{ ...BTN_SEC, opacity: trabajando || !cambiado ? 0.5 : 1 }}>
              {trabajando && !r ? 'Revisando…' : 'Revisar'}
            </button>
            <span style={{ fontSize: 12, color: '#64748B', flex: '1 1 220px' }}>
              Parte en el día de la planilla. El botón registra desde el {ddmm(minimo)}; lo anterior
              se completa a mano en la planilla.
            </span>
          </div>
        )}

        {!r && (
          <div style={{ fontSize: 13, color: '#64748B' }}>Revisando Odoo y la planilla…</div>
        )}

        {r && !ok && (
          <div style={{ ...CAJA, background: '#FEF2F2', borderColor: '#FECACA', color: '#991B1B' }}>
            {r.error ?? 'No se pudo hablar con el servidor'}
          </div>
        )}

        {r && ok && (
          <>
            {(pendientes > 0 || otros.length > 0) && (
              <div style={{ ...CAJA, background: '#FFFBEB', borderColor: '#FDE68A', color: '#78350F' }}>
                {pendientes > 0 && (
                  <div>
                    <strong>{pendientes} {pendientes === 1 ? 'nombre queda pendiente' : 'nombres quedan pendientes'}.</strong>{' '}
                    La app no los adivina: esas celdas quedan vacías y las completa tu equipo, como hoy.
                  </div>
                )}
                <ul style={{ margin: '4px 0 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {grupos.map(g => (
                    <li key={`${g.col}|${g.motivo}`}>
                      <strong>{g.col === 'K' ? 'Auditor (K)' : 'Picker (J)'}, {g.filas.length}{' '}
                        {g.filas.length === 1 ? 'fila' : 'filas'}:</strong> {g.motivo}.
                    </li>
                  ))}
                  {otros.map((a, i) => <li key={`o${i}`}>{a.detalle}</li>)}
                </ul>
              </div>
            )}

            <div style={{ ...CAJA, background: '#F0FDF4', borderColor: '#BBF7D0', color: '#14532D' }}>
              {escrito ? (
                <>
                  <strong>{nuevas} {nuevas === 1 ? 'fila agregada' : 'filas agregadas'}</strong> a
                  DOCUMENTOS_ODOO ({r.celdas?.documentos ?? 0} celdas) y <strong>{r.celdas?.movimientos ?? 0}{' '}
                  {(r.celdas?.movimientos ?? 0) === 1 ? 'nombre' : 'nombres'}</strong> en MOVIMIENTOS. Antes de
                  escribir los nombres revisé que cada fila nueva mostrara su referencia en MOVIMIENTOS.
                </>
              ) : nuevas === 0 && nombres === 0 ? (
                'No hay nada nuevo que registrar en ese rango: todo está cargado, o lo que falta queda pendiente.'
              ) : (
                <>
                  {nuevas > 0 && <><strong>{nuevas} {nuevas === 1 ? 'fila nueva' : 'filas nuevas'}</strong> al
                    final de DOCUMENTOS_ODOO ({tramo}), con ID, referencia, origen y cuenta. Las fórmulas
                    hacen el resto.<br /></>}
                  En MOVIMIENTOS: <strong>{pickers} {pickers === 1 ? 'picker' : 'pickers'}</strong> y{' '}
                  <strong>{auditores} {auditores === 1 ? 'auditor' : 'auditores'}</strong>. Solo se llenan celdas
                  vacías: nada de lo que ya escribió tu equipo se toca.
                </>
              )}
            </div>

            {/* Corregidos en la Planilla DESPUÉS de registrar: la hoja ya tiene otro nombre. Nunca se
                cambian solos; hay que marcarlo acá (decisión del 04/12/2026). */}
            {!escrito && reemplazos.length > 0 && (
              <div style={{ ...CAJA, background: '#EEF2FF', borderColor: '#C7D2FE', color: '#3730A3' }}>
                <strong>{reemplazos.length} {reemplazos.length === 1 ? 'auditor se corrigió' : 'auditores se corrigieron'} en la
                Planilla</strong>, pero la hoja ya tiene otro nombre:
                <ul style={{ margin: '4px 0 6px', paddingLeft: 18 }}>
                  {reemplazos.map(x => (
                    <li key={x.fila}>Fila {x.fila}: en la hoja dice «{x.antes}», en la Planilla «{x.despues}».</li>
                  ))}
                </ul>
                <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 600 }}>
                  <input type="checkbox" checked={reemplazar} onChange={e => onReemplazar(e.target.checked)}
                         style={{ marginTop: 4 }} />
                  <span>Cambiarlos también al confirmar</span>
                </label>
              </div>
            )}

            {(r.filas?.length ?? 0) > 0 && (
              <div style={{ overflow: 'auto', maxHeight: 340, border: '1px solid #E2E8F0', borderRadius: 10 }}>
                <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12.5,
                                fontVariantNumeric: 'tabular-nums' }}>
                  <thead>
                    <tr>
                      {['Fila', 'Referencia', 'Tienda', 'Sección', 'Cuenta · L', 'Picker · J', 'Auditor · K'].map(t => (
                        <th key={t} style={TH}>{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.filas!.map(f => (
                      <tr key={f.fila}>
                        <td style={TD}>{f.fila}{!f.nueva && <span style={{ color: '#94A3B8' }}> · ya cargada</span>}</td>
                        <td style={{ ...TD, fontFamily: 'ui-monospace, monospace', fontSize: 11.5 }}>{f.ref}</td>
                        <td style={TD}>{f.tienda}</td>
                        <td style={TD}>{f.seccion}</td>
                        <td style={TD}>{f.cuenta}</td>
                        <td style={TD}><Celda c={f.J} /></td>
                        {/* La casilla de arriba decide si el reemplazo se aplica: se muestra ya así. */}
                        <td style={TD}><Celda c={f.K.estado === 'reemplazo' ? { ...f.K, aplicado: reemplazar } : f.K} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" onClick={onCerrar} style={BTN_SEC}>{escrito ? 'Cerrar' : 'Cancelar'}</button>
          {ok && !escrito && (nuevas > 0 || nombres > 0 || aCambiar > 0) && (
            <button type="button" onClick={onConfirmar} disabled={trabajando || cambiado}
                    title={cambiado ? 'Cambiaste el rango: primero «Revisar»' : undefined}
                    style={{ ...BTN_PRI, opacity: trabajando || cambiado ? 0.5 : 1 }}>
              {trabajando ? 'Escribiendo…' : confirmar}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Celda({ c }: { c: CeldaVista }) {
  if (c.estado === 'nuevo') return (
    <>{c.valor}{c.corregido && <span style={TAG_CORR}>corregido en la Planilla</span>}</>
  );
  if (c.estado === 'ya-estaba') return <span style={{ color: '#64748B' }}>{c.valor}</span>;
  if (c.estado === 'reemplazo') return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 2 }}>
      <span><span style={{ color: '#94A3B8', textDecoration: c.aplicado ? 'line-through' : 'none' }}>{c.antes}</span>
        {' → '}<strong style={{ color: '#3730A3' }}>{c.valor}</strong></span>
      <span style={{ fontSize: 11, color: '#64748B' }}>{c.aplicado ? 'se cambia' : 'corregido en la Planilla · no se cambia si no lo marcas'}</span>
    </span>
  );
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 2, whiteSpace: 'normal', maxWidth: 230 }}>
      <span style={{ alignSelf: 'flex-start', fontSize: 11, fontWeight: 700, padding: '1px 8px', borderRadius: 99,
                     background: '#FFFBEB', border: '1px solid #FDE68A', color: '#78350F' }}>Pendiente</span>
      <span style={{ fontSize: 11, color: '#64748B', lineHeight: 1.35 }}>{c.motivo}</span>
    </span>
  );
}

const TAG_CORR = { marginLeft: 6, fontSize: 10, fontWeight: 700, color: '#3730A3', background: '#EEF2FF',
                   border: '1px solid #C7D2FE', borderRadius: 4, padding: '0 5px', whiteSpace: 'nowrap' } as const;
const CAJA = { padding: '11px 13px', borderRadius: 10, fontSize: 13, lineHeight: 1.6, border: '1px solid' } as const;
const ETIQUETA = { display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11.5, fontWeight: 600, color: '#64748B' } as const;
const ENTRADA = { fontFamily: 'inherit', fontSize: 13, padding: '6px 9px', border: '1.5px solid #CBD5E1', borderRadius: 8,
                  color: '#0F172A', background: '#fff' } as const;
const TH = { textAlign: 'left', fontSize: 11, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase',
             color: '#64748B', padding: '8px 10px', borderBottom: '1px solid #E2E8F0', whiteSpace: 'nowrap',
             position: 'sticky', top: 0, background: '#fff' } as const;
const TD = { padding: '7px 10px', borderBottom: '1px solid #F1F5F9', whiteSpace: 'nowrap', verticalAlign: 'top',
             color: '#0F172A' } as const;
const BTN_BASE = {
  minHeight: 36, padding: '0 13px', borderRadius: 9, fontSize: 13, fontWeight: 700,
  fontFamily: 'inherit', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6,
} as const;
const BTN_SEC = { ...BTN_BASE, background: '#fff', color: '#334155', border: '1.5px solid #CBD5E1' };
const BTN_PRI = { ...BTN_BASE, background: '#0F172A', color: '#fff', border: 'none' };
