'use client';

// La tarjeta «Apoyos de otras áreas» de Ajustes › Pickers y apoyos: la gente que viene a ayudar con
// una pistola prestada. Mockup aprobado el 02/12/2026 (fila 2).

import { useMemo, useState } from 'react';
import { InlineConfirm } from '../components/InlineConfirm';
import {
  AREAS, nombreEnEtiqueta, ultimoUsoDe, validarPersonaNueva,
  type AreaApoyo, type Elegible, type VinculoCuenta,
} from './personasPicking';

/** «2026-12-01» → «01/12». */
const diaCorto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function TarjetaApoyos({ lista, vinculos, onAgregar, onArea, onQuitar }: {
  /** Todos los elegibles: dueños y personas sin cuenta. Ver `elegibles`. */
  lista: Elegible[];
  vinculos: VinculoCuenta[];
  onAgregar: (nombre: string, area: AreaApoyo | null) => Promise<string | null>;
  onArea: (id: number, area: AreaApoyo | null) => Promise<string | null>;
  onQuitar: (id: number) => Promise<string | null>;
}) {
  const [nombre, setNombre] = useState('');
  const [area, setArea] = useState<AreaApoyo | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [quitando, setQuitando] = useState<Elegible | null>(null);
  const apoyos = useMemo(() => lista.filter(e => e.apoyo && e.id !== null), [lista]);
  // La validación corre mientras se escribe: el aviso de «ya está» llega antes de apretar el botón.
  const v = useMemo(() => (nombre.trim() ? validarPersonaNueva(nombre, lista) : null), [nombre, lista]);

  const agregar = async () => {
    if (!v?.ok) return;
    setGuardando(true);
    const e = await onAgregar(nombre, area || null);
    setGuardando(false);
    setError(e);
    if (!e) { setNombre(''); setArea(''); }
  };

  return (
    <div className="pk-card pk-apoyos">
      <div className="pk-apoyos-t">
        <span className="pk-card-t" style={{ padding: 0, border: 0 }}>Apoyos de otras áreas</span>
        <span className="pk-sub">Personas que vienen a ayudar con una pistola prestada. Salen con «(Apoyo)» en la
          etiqueta, Bodega, la Planilla y la hoja impresa.</span>
      </div>
      <div className="pk-apoyos-form">
        <div>
          <label htmlFor="apoyo-nombre">NOMBRE</label>
          <span className="pk-field">
            <input id="apoyo-nombre" value={nombre} placeholder="Nombre y apellido"
              onChange={e => { setNombre(e.target.value); setError(null); }}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void agregar(); } }} />
          </span>
        </div>
        <div>
          <label htmlFor="apoyo-area">ÁREA</label>
          <span className="pk-field">
            <select id="apoyo-area" value={area} onChange={e => setArea(e.target.value as AreaApoyo | '')}>
              <option value="">Sin área</option>
              {AREAS.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </span>
        </div>
      </div>
      {v && !v.ok && <div className="pk-aviso-apoyo" role="status">{v.motivo}</div>}
      {v?.ok && v.parecidas.length > 0 && (
        <div className="pk-aviso-apoyo" role="status">
          ¿Es {v.parecidas.map(p => p.nombre).join(' o ')}? Si es otra persona, agrégala igual.
        </div>
      )}
      <div>
        <button type="button" className="pk-btn pri" onClick={() => void agregar()} disabled={!v?.ok || guardando}>
          {guardando ? 'Guardando…' : 'Agregar apoyo'}
        </button>
      </div>
      {error && <div className="pk-sub" role="alert" style={{ color: '#B42318' }}>{error}</div>}

      {apoyos.length === 0 ? (
        <div className="pk-sub">Todavía no hay apoyos en la lista.</div>
      ) : (
        <ul className="pk-apoyos-lista" aria-label="Apoyos">
          {apoyos.map(p => {
            const ultimo = ultimoUsoDe(p.clave, vinculos);
            return (
              <li key={p.clave}>
                <div className="quien">
                  <b>{p.nombre}</b>
                  <span className="pk-mono">{nombreEnEtiqueta(p).toUpperCase()}</span>
                </div>
                <span className={`pk-field${p.area ? '' : ' falta'}`}>
                  <select aria-label={`Área de ${p.nombre}`} value={p.area ?? ''}
                    onChange={async e => setError(await onArea(p.id as number, (e.target.value || null) as AreaApoyo | null))}>
                    <option value="">Elegir área…</option>
                    {AREAS.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </span>
                <span className="pk-sub" title="El último día en que usó una pistola prestada">
                  {ultimo ? diaCorto(ultimo) : '—'}
                </span>
                <button type="button" className="pk-x" aria-label={`Quitar a ${p.nombre}`}
                  onClick={() => setQuitando(p)}>✕</button>
              </li>
            );
          })}
        </ul>
      )}
      {quitando && (
        <InlineConfirm message={`¿Quitar a ${quitando.nombre} de la lista? Deja de aparecer en las cuentas que usaba.`}
          confirmLabel="Quitar" onCancel={() => setQuitando(null)}
          onConfirm={async () => { const id = quitando.id as number; setQuitando(null); setError(await onQuitar(id)); }} />
      )}
    </div>
  );
}
