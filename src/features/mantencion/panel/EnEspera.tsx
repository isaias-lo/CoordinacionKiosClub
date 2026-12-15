'use client';

import { useState } from 'react';
import { decidir } from '../apiCliente';
import { solicitudesEnEspera, textoEsperandoDesde } from '../utils/tablero';
import { tituloDeSolicitud } from '../utils/formulario';
import { ETIQUETA_MOTIVO, type SolicitudMant } from '../tipos';
import { Insignia, Tarjeta } from '../ui';

/**
 * Lo que hoy no depende de Mantención: una compra, una aprobación, un proveedor. Mockup aprobado
 * «5 · Panel: visita, en espera y taller».
 *
 * Se mira aparte porque no suma a «sin programar» ni a los días de la tienda (ver `tablero.ts`).
 * Quitar la espera la devuelve a la cola, con su fecha de creación de siempre.
 *
 * En el celular va una tarjeta por solicitud: la tabla mide 720 px y dejaba «Quitar espera» escondido
 * a la derecha (revisión del 10/12/2026, tablero 12). En el computador sigue la tabla.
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
        <>
        <ul className="space-y-2 sm:hidden">
          {lista.map(s => (
            <li key={s.id}>
              <Tarjeta className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  {s.esperaMotivo && <Insignia tono="ambar">{ETIQUETA_MOTIVO[s.esperaMotivo].texto}</Insignia>}
                  <span className="text-xs tabular-nums" style={{ color: 'var(--color-text-sub)' }}>{textoEsperandoDesde(s.esperaDesde)}</span>
                </div>
                <p className="font-semibold">{s.nombreTienda}</p>
                <p className="text-sm">{tituloDeSolicitud(s.descripcion, 120)}</p>
                {s.esperaNota && (
                  <p className="rounded-lg px-2 py-1.5 text-sm" style={{ background: 'var(--color-bg-2)', color: 'var(--color-text-sub)' }}>
                    Nota: {s.esperaNota}
                  </p>
                )}
                <BotonQuitar ocupado={ocupado} id={s.id} quitar={quitar} ancho />
              </Tarjeta>
            </li>
          ))}
        </ul>
        <div className="relative hidden overflow-x-auto rounded-xl sm:block" style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}>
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
              {lista.map(s => (
                  <tr key={s.id} style={{ borderTop: '1px solid var(--color-border)' }}>
                    <td className="px-3 py-2">{s.esperaMotivo && <Insignia tono="ambar">{ETIQUETA_MOTIVO[s.esperaMotivo].texto}</Insignia>}</td>
                    <td className="px-3 py-2 font-semibold">{s.nombreTienda}</td>
                    <td className="px-3 py-2">{tituloDeSolicitud(s.descripcion, 60)}</td>
                    <td className="px-3 py-2 tabular-nums">{textoEsperandoDesde(s.esperaDesde)}</td>
                    <td className="px-3 py-2" style={{ color: 'var(--color-text-sub)' }}>{s.esperaNota ?? '—'}</td>
                    <td className="px-3 py-1 text-right"><BotonQuitar ocupado={ocupado} id={s.id} quitar={quitar} /></td>
                  </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  );
}

function BotonQuitar(
  { ocupado, id, quitar, ancho }:
  { ocupado: string | null; id: string; quitar: (id: string) => Promise<void>; ancho?: boolean },
) {
  return (
    <button type="button" disabled={ocupado !== null} onClick={() => void quitar(id)}
      className={`${ancho ? 'min-h-[48px] w-full' : 'min-h-[40px]'} rounded-xl px-3 text-sm font-semibold disabled:opacity-50`}
      style={{ background: 'var(--color-bg-2)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}>
      {ocupado === id ? 'Guardando…' : 'Quitar espera'}
    </button>
  );
}
