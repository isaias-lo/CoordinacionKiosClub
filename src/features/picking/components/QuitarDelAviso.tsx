'use client';

// Los botones «Colación» y × del aviso «sin tanda», la línea gris «En colación» y el «Deshacer» de la ×, en este
// equipo. Las reglas viven en `planilla/quitarDelAviso.ts`: maqueta aprobada el 28/12/2026
// (https://claude.ai/artifact/V1FJ24i8YarPy6EfnuG7vq). «En colación» reemplaza a «Quitados del aviso» (#963).

import { fmtHoraChile } from '@/lib/fechaChile';
import type { EnColacion } from '../planilla/quitarDelAviso';

const FUENTE = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

/** La × al lado del nombre: lo saca del aviso en este equipo, sin dejarlo en ninguna lista, hasta que valide algo nuevo. */
export function BotonQuitar({ persona, onClick }: { persona: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Quitar a ${persona} del aviso`}
            title="Quitar del aviso en este equipo. Si vuelve y valida algo, el aviso lo retoma solo."
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 30, height: 30,
                     marginLeft: 4, verticalAlign: 'middle', borderRadius: 999, border: '1px solid #E8A49C',
                     background: '#fff', color: '#A3271A', font: `700 16px ${FUENTE}`, lineHeight: 1, cursor: 'pointer' }}>
      ×
    </button>
  );
}

/**
 * «Colación»: lo pasa a «En colación» por una hora. Va en gris cuando el hueco parece la colación (empezó entre las
 * 12:00 y las 16:00 y todavía no almorzó): es el «¿colación?» que antes era solo una etiqueta.
 */
export function BotonColacion({ persona, sugerida, onClick }: { persona: string; sugerida: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Pasar a ${persona} a «En colación»`}
            title={`${sugerida ? 'El hueco empezó a la hora de almuerzo y todavía no almorzó. ' : ''}Pasa a «En colación»: si en una hora no toma una tanda, vuelve al aviso.`}
            style={{ display: 'inline-flex', alignItems: 'center', minHeight: 30, padding: '0 12px', marginLeft: 6,
                     verticalAlign: 'middle', borderRadius: 999, font: `600 13px ${FUENTE}`, cursor: 'pointer',
                     ...(sugerida
                       ? { background: '#E2E8F0', border: '1px solid #94A3B8', color: '#1E293B' }
                       : { background: '#fff', border: '1px solid #CBD5E1', color: '#334155' }) }}>
      Colación
    </button>
  );
}

/** «En colación», con la hora desde la que no tiene tanda y a la que vuelve a avisar, y «Volver a avisar». */
export function LineaEnColacion({ lista, quien, onVolver, telefono = false }: {
  lista: readonly EnColacion[];
  quien: (s: EnColacion) => string;
  onVolver: (cuenta: string) => void;
  /** En el teléfono va debajo de la franja plegada, con su mismo margen. */
  telefono?: boolean;
}) {
  if (!lista.length) return null;
  return (
    <div role="region" aria-label="En colación, en este equipo"
         style={{ margin: telefono ? '8px 16px 0' : '0 0 10px', flexShrink: 0, display: 'flex', flexWrap: 'wrap',
                  alignItems: 'baseline', gap: '4px 16px', border: '1px dashed #CBD5E1', background: '#F8FAFC',
                  color: '#475569', borderRadius: 10, padding: '7px 13px', fontSize: 13 }}>
      <b style={{ color: '#334155' }}>En colación</b>
      {lista.map(s => (
        <span key={s.cuenta}>
          {quien(s)}{' '}
          <span style={{ color: '#64748B' }}>
            desde las {fmtHoraChile(s.validadaEn)} · si no toma tanda, avisa de nuevo a las {fmtHoraChile(s.vuelveEn)}
          </span>{' '}
          <button type="button" onClick={() => onVolver(s.cuenta)}
                  style={{ font: `600 12px ${FUENTE}`, color: '#1E40AF', background: 'none', border: 0, padding: 0,
                           textDecoration: 'underline', cursor: 'pointer' }}>Volver a avisar</button>
        </span>
      ))}
    </div>
  );
}

/** Después de la ×, unos segundos: «Quitaste a … del aviso. Deshacer». Es lo único que queda de la ×. */
export function AvisoDeshacer({ persona, onDeshacer, telefono = false }: {
  persona: string;
  onDeshacer: () => void;
  telefono?: boolean;
}) {
  return (
    <div role="status" style={{ margin: telefono ? '8px 16px 0' : '-2px 2px 10px', flexShrink: 0, display: 'flex',
                                flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 12px', fontSize: 13, color: '#475569' }}>
      <span>Quitaste a {persona} del aviso.</span>
      <button type="button" onClick={onDeshacer}
              style={{ font: `600 13px ${FUENTE}`, color: '#1E40AF', background: 'none', border: 0, padding: 0,
                       textDecoration: 'underline', cursor: 'pointer' }}>Deshacer</button>
    </div>
  );
}
