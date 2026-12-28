'use client';

// La × del aviso «sin tanda» y la línea gris de los quitados, en este equipo. Las reglas viven en
// `planilla/quitarDelAviso.ts` (decidido por el coordinador el 28/12/2026: que el aviso no incomode).

import type { SinTanda } from '../planilla/alertasDePicking';

const FUENTE = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

/** La × al lado del nombre: lo saca del aviso en este equipo hasta que valide algo nuevo. */
export function BotonQuitar({ persona, onClick }: { persona: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Quitar a ${persona} del aviso`}
            title="Quitar del aviso en este equipo. Si vuelve y valida algo, el aviso lo retoma solo."
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26,
                     marginLeft: 6, verticalAlign: 'middle', borderRadius: 999, border: '1px solid #E8A49C',
                     background: '#fff', color: '#A3271A', font: `700 15px ${FUENTE}`, lineHeight: 1, cursor: 'pointer' }}>
      ×
    </button>
  );
}

/** «Quitados del aviso», con «Volver a avisar» por si fue sin querer. */
export function QuitadosDelAviso({ fuera, quien, onVolver, telefono = false }: {
  fuera: readonly SinTanda[];
  quien: (s: SinTanda) => string;
  onVolver: (cuenta: string) => void;
  /** En el teléfono va debajo de la franja plegada, con su mismo margen. */
  telefono?: boolean;
}) {
  if (!fuera.length) return null;
  return (
    <div role="region" aria-label="Quitados del aviso en este equipo"
         style={{ margin: telefono ? '8px 16px 0' : '0 0 10px', flexShrink: 0, display: 'flex', flexWrap: 'wrap',
                  alignItems: 'baseline', gap: '4px 14px', border: '1px dashed #CBD5E1', background: '#F8FAFC',
                  color: '#475569', borderRadius: 10, padding: '7px 13px', fontSize: 13 }}>
      <b style={{ color: '#334155' }}>Quitados del aviso</b>
      {fuera.map(s => (
        <span key={s.cuenta}>
          {quien(s)}{' '}
          <button type="button" onClick={() => onVolver(s.cuenta)}
                  style={{ font: `600 12px ${FUENTE}`, color: '#1E40AF', background: 'none', border: 0, padding: 0,
                           textDecoration: 'underline', cursor: 'pointer' }}>Volver a avisar</button>
        </span>
      ))}
    </div>
  );
}
