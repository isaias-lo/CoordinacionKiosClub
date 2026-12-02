'use client';

import { useState } from 'react';
import { decidir } from '../apiCliente';
import { diasDesde, solicitudesEnEspera } from '../utils/tablero';
import { tituloDeSolicitud } from '../utils/formulario';
import { ETIQUETA_MOTIVO, type SolicitudMant } from '../tipos';
import { Insignia, Tarjeta } from '../ui';
import { fmtFechaChile } from '@/lib/fechaChile';

/**
 * Lo que hoy no depende de Mantención: una compra, una aprobación, un proveedor. Mockup aprobado
 * «5 · Panel: visita, en espera y taller».
 *
 * Se mira aparte porque no suma a «sin programar» ni a los días de la tienda (ver `tablero.ts`).
 * Quitar la espera la devuelve a la cola, con su fecha de creación de siempre.
 */
export function EnEspera({ solicitudes, alCambiar }: { solicitudes: SolicitudMant[]; alCambiar: () => void }) {
  const lista = solicitudesEnEspera(solicitudes);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const quitar = async (id: string) => {
    setOcupado(id);
    setError(null);
    try { await decidir(id, { accion: 'quitar_espera' }); alCambiar(); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); }
    finally { setOcupado(null); }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
        Lo que hoy no depende de Mantención. Queda con su motivo, no suma a la alerta de días de la tienda y vuelve a la
        cola cuando quitas la espera. Para poner una en espera, ábrela en el tablero o en «Por revisar».
      </p>
      {error && <p role="alert" className="text-sm" style={{ color: 'var(--est-error)' }}>{error}</p>}
      {lista.length === 0 ? (
        <Tarjeta><p className="text-sm">No hay nada en espera.</p></Tarjeta>
      ) : (
        <div className="overflow-x-auto rounded-xl" style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}>
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-left text-xs" style={{ color: 'var(--color-text-sub)' }}>
                <th scope="col" className="px-3 py-2">Motivo</th>
                <th scope="col" className="px-3 py-2">Tienda</th>
                <th scope="col" className="px-3 py-2">Solicitud</th>
                <th scope="col" className="px-3 py-2">Esperando desde</th>
                <th scope="col" className="px-3 py-2">Nota</th>
                <th scope="col" className="px-3 py-2"><span className="sr-only">Acción</span></th>
              </tr>
            </thead>
            <tbody>
              {lista.map(s => {
                const dias = s.esperaDesde ? diasDesde(s.esperaDesde) : null;
                return (
                  <tr key={s.id} style={{ borderTop: '1px solid var(--color-border)' }}>
                    <td className="px-3 py-2">{s.esperaMotivo && <Insignia tono="ambar">{ETIQUETA_MOTIVO[s.esperaMotivo].texto}</Insignia>}</td>
                    <td className="px-3 py-2 font-semibold">{s.nombreTienda}</td>
                    <td className="px-3 py-2">{tituloDeSolicitud(s.descripcion, 60)}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {s.esperaDesde ? `${fmtFechaChile(s.esperaDesde)} · ${dias} ${dias === 1 ? 'día' : 'días'}` : '—'}
                    </td>
                    <td className="px-3 py-2" style={{ color: 'var(--color-text-sub)' }}>{s.esperaNota ?? '—'}</td>
                    <td className="px-3 py-1 text-right">
                      <button type="button" disabled={ocupado !== null} onClick={() => void quitar(s.id)}
                        className="min-h-[40px] rounded-xl px-3 text-sm font-semibold disabled:opacity-50"
                        style={{ background: 'var(--color-bg-2)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}>
                        {ocupado === s.id ? 'Guardando…' : 'Quitar espera'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
