'use client';

import { useState } from 'react';
import { comentar } from '../apiCliente';
import { tituloDeSolicitud } from '../utils/formulario';
import type { ComentarioMant, SolicitudMant } from '../tipos';
import { BotonSecundario, Tarjeta, estiloCampo } from '../ui';

/**
 * La pregunta de Mantención y la caja para responderla.
 *
 * `soloLectura`: quien `veTodo` (admin, Mantención) mira esta pantalla pero no responde por la
 * tienda —la API le devuelve 403 a una `respuesta` suya—. Antes veía la caja y el envío fallaba.
 */
export function Responder(
  { pregunta, solicitud, alResponder, soloLectura = false }:
  { pregunta: ComentarioMant; solicitud: SolicitudMant; alResponder: (c: ComentarioMant) => void; soloLectura?: boolean },
) {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `resp-${pregunta.id}`;

  const enviar = async () => {
    if (!texto.trim()) return;
    setEnviando(true);
    setError(null);
    try {
      alResponder(await comentar(solicitud.id, 'respuesta', texto.trim()));
      setTexto('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Tarjeta>
      <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--est-aviso)' }}>
        Mantención te pregunta
      </p>
      <p className="mt-1 text-sm font-semibold">{tituloDeSolicitud(solicitud.descripcion)}</p>
      <p className="mt-2">{pregunta.texto}</p>
      {soloLectura ? (
        <p className="mt-3 text-sm" style={{ color: 'var(--color-text-sub)' }}>Responde la tienda.</p>
      ) : (<>
      <label htmlFor={id} className="mt-3 block text-sm font-medium">Tu respuesta</label>
      <textarea id={id} value={texto} onChange={e => setTexto(e.target.value)} rows={2}
        className="mt-1 w-full rounded-xl p-3 text-base" style={estiloCampo} />
      {error && <p className="mt-1 text-sm" style={{ color: 'var(--est-error)' }}>{error}</p>}
      <div className="mt-2 flex justify-end">
        <BotonSecundario onClick={enviar} disabled={!texto.trim() || enviando}>
          {enviando ? 'Enviando…' : 'Responder'}
        </BotonSecundario>
      </div>
      </>)}
    </Tarjeta>
  );
}
