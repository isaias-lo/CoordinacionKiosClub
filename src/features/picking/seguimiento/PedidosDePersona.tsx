'use client';

// El desglose por persona de Estadísticas: sus pedidos, con la tienda, la cuenta y cómo se supo
// quién los hizo. Se abre tocando el nombre en la tabla. Las reglas viven en `desgloseDePedidos.ts`;
// esto solo las dibuja.

import { useEffect, useState } from 'react';
import type { PedidoDeEstadisticas, PickerStatRow } from '../picking-types';
import {
  notaDeSuma, pedidosDe, resumenPedidos, seccionDelPedido, tandaDelPedido, textoComoSeSupo, textoSuma, type DetalleDePedidos,
} from './desgloseDePedidos';
import { NOMBRE_ESPECIALIDAD, type Especialidad } from './especialidad';
import { errorEnPalabras, type ErrorEnPalabras } from './cargaDeEstadisticas';

const TH: React.CSSProperties = {
  textAlign: 'left', padding: '8px 8px', fontSize: 11, fontWeight: 700, letterSpacing: '.06em',
  color: '#6B7280', borderBottom: '1px solid #E4E7EC', whiteSpace: 'nowrap',
};
const TD: React.CSSProperties = { padding: '8px 8px', borderBottom: '1px solid #EEF0F3', verticalAlign: 'top' };
const MONO: React.CSSProperties = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' };
const APOYO: React.CSSProperties = {
  fontSize: 9, fontWeight: 700, letterSpacing: '.06em', padding: '1px 6px', borderRadius: 999,
  background: '#FFFFFF', color: '#334155', border: '1px solid #94A3B8', marginLeft: 6, verticalAlign: 'middle',
};

interface Estado { cargando: boolean; error: ErrorEnPalabras | null; pedidos: PedidoDeEstadisticas[]; conPacks?: boolean }

export function PedidosDePersona({ persona, apoyo, area = 'todas', fila, periodo, pedir, onCerrar }: {
  persona: string;
  apoyo?: boolean;
  /** El chip puesto: se ven los pedidos de esa área, que son los que suma la fila. */
  area?: Especialidad | 'todas';
  /** Su fila en la tabla que se está mirando, para decir si la suma no calza. Ver `notaDeSuma`. */
  fila?: PickerStatRow;
  /** «01/12 → 04/12», para el título. */
  periodo: string;
  /** Trae los pedidos del período con a quién se contó cada uno. Guardado por período en StatsTab. */
  pedir: () => Promise<DetalleDePedidos>;
  onCerrar: () => void;
}) {
  const [estado, setEstado] = useState<Estado>({ cargando: true, error: null, pedidos: [] });

  useEffect(() => {
    let vivo = true;
    pedir()
      .then(d => { if (vivo) setEstado({ cargando: false, error: null, pedidos: pedidosDe(persona, d.pedidos, area), conPacks: d.conPacks }); })
      .catch(e => {
        if (vivo) setEstado({ cargando: false, pedidos: [],
          error: errorEnPalabras(e instanceof Error ? e.message : 'No se pudo traer el detalle de los pedidos.') });
      });
    return () => { vivo = false; };
  }, [persona, area, pedir]);

  // Escape cierra: un cuadro del que solo se sale con el mouse deja atrapado a quien usa teclado.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onCerrar]);

  const r = resumenPedidos(estado.pedidos);
  const nota = estado.cargando || estado.error ? null : notaDeSuma(r, fila, estado.conPacks);

  return (
    <div role="dialog" aria-modal="true" aria-label={`Pedidos de ${persona}`}
         style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center',
                  justifyContent: 'center', padding: 16 }}>
      <button type="button" onClick={onCerrar} aria-label="Cerrar"
              style={{ position: 'absolute', inset: 0, border: 'none', cursor: 'default', background: 'rgba(15,23,42,0.45)' }} />
      {/* El color va escrito: el cuadro vive en `body` y con el tema oscuro heredaba letra casi blanca sobre este fondo
          blanco —contraste 1,1— (31/12/2026). */}
      <div style={{ position: 'relative', background: '#FFFFFF', color: '#14161B', colorScheme: 'light', borderRadius: 14, width: 1000, maxWidth: '100%',
                    maxHeight: '86vh', overflow: 'auto', boxShadow: '0 20px 50px rgba(15,23,42,0.3)' }}>
        <div style={{ padding: '16px 18px 12px', display: 'flex', gap: 12, alignItems: 'flex-start',
                      borderBottom: '1px solid #E4E7EC' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0F172A' }}>
              Pedidos de {persona}{apoyo && <span style={APOYO}>APOYO</span>}
            </div>
            <div style={{ fontSize: 12.5, color: '#64748B' }}>
              {periodo} · {area === 'todas' ? 'todas las áreas' : NOMBRE_ESPECIALIDAD[area]}
            </div>
            {/* Para comprobarla contra su fila: «Operaciones» y «SKU». */}
            {!estado.cargando && !estado.error && (
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#334155' }}>{textoSuma(r)}</div>
            )}
            {nota && <div role="status" style={{ fontSize: 12.5, color: '#92400E' }}>{nota}</div>}
          </div>
          <button type="button" onClick={onCerrar}
                  style={{ marginLeft: 'auto', minHeight: 44, padding: '0 12px', font: 'inherit', fontSize: 13,
                           fontWeight: 700, border: '1px solid #CBD5E1', borderRadius: 8, background: '#FFFFFF',
                           color: '#334155', cursor: 'pointer' }}>
            Cerrar
          </button>
        </div>

        <div style={{ padding: '12px 18px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {estado.cargando && <div style={{ fontSize: 13, color: '#64748B' }}>Trayendo sus pedidos…</div>}
          {estado.error && (
            <div role="alert" style={{ padding: '10px 12px', background: '#FEF2F2', border: '1px solid #FECACA',
                                      borderRadius: 9, fontSize: 13, color: '#991B1B' }}>
              <b>{estado.error.titulo}</b> {estado.error.detalle}
              <small className="pk-tecnico">{estado.error.tecnico}</small>
            </div>
          )}
          {!estado.cargando && !estado.error && estado.pedidos.length === 0 && (
            <div style={{ fontSize: 13, color: '#64748B' }}>No hay pedidos a su nombre en este período{area === 'todas' ? '' : ` en ${NOMBRE_ESPECIALIDAD[area]}`}.</div>
          )}
          {r.revisar > 0 && (
            <div style={{ padding: '9px 12px', background: '#FFFBEB', border: '1px solid #FCD34D', borderRadius: 9,
                          fontSize: 12.5, color: '#78350F', lineHeight: 1.5 }}>
              En {r.revisar} {r.revisar === 1 ? 'pedido' : 'pedidos'} la fila de olas dice otra persona que lo
              anotado. Puede ser una corrección a mano en la hoja: conviene revisarlo.
            </div>
          )}
          {estado.pedidos.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 860, fontSize: 13 }}>
                <thead><tr style={{ background: '#F8F9FB' }}>
                  <th style={TH}>PEDIDO</th><th style={TH}>TIENDA</th><th style={TH}>SECCIÓN</th>
                  <th style={TH}>CUENTA</th><th style={{ ...TH, textAlign: 'right' }}>SKU</th>
                  <th style={TH}>TANDA</th><th style={TH}>CÓMO SE SUPO</th>
                </tr></thead>
                <tbody>
                  {estado.pedidos.map(p => (
                    <tr key={`${p.pedido}|${p.persona}`}>
                      <td style={{ ...TD, ...MONO, whiteSpace: 'nowrap' }}>{p.pedido}</td>
                      <td style={{ ...TD, ...MONO, fontWeight: 700 }}>{p.cod || '—'}</td>
                      <td style={TD}>{seccionDelPedido(p)}</td>
                      <td style={TD}>{p.cuenta}</td>
                      <td style={{ ...TD, ...MONO, textAlign: 'right' }}>{p.lineas.toLocaleString('es-CL')}</td>
                      <td style={{ ...TD, ...MONO, fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>{tandaDelPedido(p)}</td>
                      <td style={TD}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          <span className={`pk-via ${p.via}`} style={{ cursor: 'default' }}>{textoComoSeSupo(p)}</span>
                          {p.olasDice && (
                            <span style={{ fontSize: 11, fontWeight: 600, padding: '1px 7px', borderRadius: 999,
                                           background: '#FFFBEB', color: '#92400E', border: '1px solid #FCD34D' }}>
                              olas dice {p.olasDice}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ fontSize: 12, color: '#64748B', lineHeight: 1.5 }}>
            Cómo se decide: primero lo anotado en Picking o en la Planilla para esa tienda y esa cuenta ese día;
            si no hay, la fila de olas; si no, la única persona que usó la cuenta ese día; si fueron varias, partes
            iguales; y si no hay nada, el dueño de la cuenta.
          </div>
        </div>
      </div>
    </div>
  );
}
