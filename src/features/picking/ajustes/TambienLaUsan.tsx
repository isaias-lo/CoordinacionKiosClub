'use client';

// La celda «También la usan» de una cuenta en Ajustes › Pickers y apoyos: quién más usa esa pistola
// además de su dueño. Mockup aprobado el 02/12/2026 (fila 2).

import { useState } from 'react';
import type { Elegible } from './personasPicking';

export function TambienLaUsan({ cuenta, usan, candidatas, onVincular, onDesvincular }: {
  /** La cuenta tal como se muestra («Isaac Henriquez»). */
  cuenta: string;
  /** Quiénes la usan además del dueño. Ver `personasDeCuenta`. */
  usan: Elegible[];
  /** A quién se puede agregar. Ver `candidatasParaCuenta`. */
  candidatas: Elegible[];
  onVincular: (clave: string) => Promise<string | null>;
  onDesvincular: (clave: string) => Promise<string | null>;
}) {
  const [abierto, setAbierto] = useState(false);
  const [elegida, setElegida] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const id = `usan-${cuenta.replace(/\W+/g, '-')}`;
  const pickers = candidatas.filter(c => !c.apoyo);
  const apoyos = candidatas.filter(c => c.apoyo);

  const vincular = async () => {
    if (!elegida) return;
    setGuardando(true);
    const e = await onVincular(elegida);
    setGuardando(false);
    setError(e);
    if (!e) { setAbierto(false); setElegida(''); }
  };

  return (
    <div className="pk-usan">
      <div className="pk-usan-lista">
        {usan.map(p => (
          <span key={p.clave} className={`pk-usa${p.apoyo ? ' apoyo' : ''}`}>
            {p.nombre}
            {p.apoyo && <span className="pk-apoyo">APOYO</span>}
            {/* Sin confirmación: no mueve ninguna métrica y se vuelve a agregar con dos clics. */}
            <button type="button" className="pk-usa-x" aria-label={`Quitar a ${p.nombre} de ${cuenta}`}
              onClick={async () => setError(await onDesvincular(p.clave))}>✕</button>
          </span>
        ))}
        {!abierto && (
          <button type="button" className="pk-mas" onClick={() => setAbierto(true)}
            disabled={candidatas.length === 0}>+ Persona</button>
        )}
      </div>
      {abierto && (
        <div className="pk-usan-nueva">
          <label htmlFor={id} className="pk-oculto">Quién más usa {cuenta}</label>
          <select id={id} value={elegida} onChange={e => setElegida(e.target.value)}>
            <option value="">Elegir persona…</option>
            {apoyos.length > 0 && (
              <optgroup label="Apoyos">
                {apoyos.map(c => <option key={c.clave} value={c.clave}>{c.nombre}</option>)}
              </optgroup>
            )}
            <optgroup label="Pickers con cuenta propia">
              {pickers.map(c => <option key={c.clave} value={c.clave}>{c.nombre}</option>)}
            </optgroup>
          </select>
          <button type="button" className="pk-btn pri" onClick={vincular} disabled={!elegida || guardando}>
            {guardando ? 'Guardando…' : 'Agregar'}
          </button>
          <button type="button" className="pk-btn" onClick={() => { setAbierto(false); setElegida(''); setError(null); }}>
            Cancelar
          </button>
        </div>
      )}
      {error && <div className="pk-sub" role="alert" style={{ color: '#B42318' }}>{error}</div>}
    </div>
  );
}
