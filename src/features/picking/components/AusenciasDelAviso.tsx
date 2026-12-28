'use client';

// Marcar desde el aviso «sin tanda» quién no vuelve hoy, y la línea gris de los que salieron del aviso.
// Las reglas viven en `planilla/ausencias.ts`; esto es solo cómo se ven (maqueta aprobada el 28/12/2026).

import { useState } from 'react';
import type { SinTanda } from '../planilla/alertasDePicking';
import {
  MAX_LARGO_MOTIVO, horaDeChile, opcionesDeVuelta, textoAusencia, type FueraDelAviso,
} from '../planilla/ausencias';

const FUENTE = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const PILDORA = {
  font: `600 13px ${FUENTE}`, border: '1px solid #CBD5E1', background: '#fff', color: '#334155',
  borderRadius: 999, padding: '7px 12px', minHeight: 36, cursor: 'pointer',
} as const;
const PILDORA_ELEGIDA = { ...PILDORA, background: '#0F172A', borderColor: '#0F172A', color: '#fff' } as const;
const MOTIVO_ELEGIDO = { ...PILDORA, background: '#EEF2FF', borderColor: '#4F46E5', color: '#3730A3' } as const;
const ROTULO = { fontSize: 12, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '.04em' } as const;

/** El nombre en la franja, que se toca para marcarlo. La pastilla «¿No vuelve?» hace lo mismo y se ve sin buscarla. */
export function NombreQueSeMarca({ texto, abierto, onClick }: { texto: string; abierto: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={abierto} title="Tocar si no vuelve hoy o vuelve más tarde"
            style={{ font: 'inherit', fontWeight: 700, color: '#7F1D1D', background: 'none', border: 0, padding: 0,
                     borderBottom: '1.5px dotted #A3271A', cursor: 'pointer' }}>
      {texto}
    </button>
  );
}

export function BotonNoVuelve({ persona, abierto, onClick }: { persona: string; abierto: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={abierto} aria-label={`¿${persona} no vuelve?`}
            style={{ font: `600 12px ${FUENTE}`, color: '#A3271A', background: '#fff', border: '1px solid #E8A49C',
                     borderRadius: 999, padding: '3px 10px', marginLeft: 6, minHeight: 28, cursor: 'pointer' }}>
      ¿No vuelve?
    </button>
  );
}

/**
 * «¿Por qué no tiene tanda?»: no vuelve hoy, o vuelve a una hora, y un motivo (los fijos, los escritos antes, u
 * otro a mano). `onGuardar` devuelve el error para mostrarlo, o `null` si quedó.
 */
export function MenuAusencia({ s, persona, area, ahora, motivos, onGuardar, onCancelar }: {
  s: SinTanda;
  persona: string;
  area: string;
  ahora: Date;
  motivos: readonly string[];
  onGuardar: (vuelveA: number | null, motivo: string) => Promise<string | null>;
  onCancelar: () => void;
}) {
  const [vuelve, setVuelve] = useState(false);
  const [vuelveA, setVuelveA] = useState<number | null>(null);
  const [motivo, setMotivo] = useState<string | null>(null);
  const [otro, setOtro] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const horas = opcionesDeVuelta(ahora.getTime());
  const motivoFinal = otro !== null ? otro.trim() : motivo;
  const listo = !!motivoFinal && (!vuelve || vuelveA !== null) && !guardando;

  const guardar = async () => {
    if (!listo || !motivoFinal) return;
    setGuardando(true);
    setError(null);
    const e = await onGuardar(vuelve ? vuelveA : null, motivoFinal);
    setGuardando(false);
    if (e) setError(e);
  };

  return (
    <div role="dialog" aria-label={`Por qué ${persona} no tiene tanda`}
         style={{ margin: '0 0 10px', maxWidth: 460, background: '#fff', border: '1px solid #CBD5E1', borderRadius: 12,
                  boxShadow: '0 10px 30px -12px rgba(15,23,42,.35)', padding: '12px 14px', display: 'grid', gap: 10,
                  fontFamily: FUENTE, color: '#0F172A' }}>
      <div>
        <div style={{ fontWeight: 700, fontSize: 14.5 }}>{persona} · {area}</div>
        <div style={{ fontSize: 12.5, color: '#64748B' }}>Sin tanda desde las {horaDeChile(s.validadaEn)}. ¿Por qué?</div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <button type="button" aria-pressed={!vuelve} onClick={() => setVuelve(false)} style={!vuelve ? PILDORA_ELEGIDA : PILDORA}>No vuelve hoy</button>
        <button type="button" aria-pressed={vuelve} onClick={() => setVuelve(true)} style={vuelve ? PILDORA_ELEGIDA : PILDORA}>Vuelve a las…</button>
      </div>
      {vuelve && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="A qué hora vuelve">
          {horas.map(h => (
            <button key={h} type="button" aria-pressed={vuelveA === h} onClick={() => setVuelveA(h)}
                    style={vuelveA === h ? PILDORA_ELEGIDA : PILDORA}>{horaDeChile(h)}</button>
          ))}
        </div>
      )}
      <div style={ROTULO}>Motivo</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Motivo">
        {motivos.map(m => (
          <button key={m} type="button" aria-pressed={otro === null && motivo === m}
                  onClick={() => { setMotivo(m); setOtro(null); }}
                  style={otro === null && motivo === m ? MOTIVO_ELEGIDO : PILDORA}>{m}</button>
        ))}
        <button type="button" aria-pressed={otro !== null} onClick={() => setOtro(otro ?? '')}
                style={otro !== null ? MOTIVO_ELEGIDO : PILDORA}>Otro…</button>
      </div>
      {otro !== null && (
        // Lo escrito acá queda como opción la próxima vez (`motivosParaElegir`).
        <input id="motivo-ausencia-otro" type="text" value={otro} maxLength={MAX_LARGO_MOTIVO}
               onChange={e => setOtro(e.target.value)} placeholder="Escribe el motivo" aria-label="Otro motivo"
               style={{ font: `16px ${FUENTE}`, border: '1px solid #CBD5E1', borderRadius: 9, padding: '8px 10px' }} />
      )}
      {error && <div role="alert" style={{ fontSize: 13, color: '#B91C1C' }}>{error}</div>}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" onClick={onCancelar}
                style={{ font: `700 13px ${FUENTE}`, borderRadius: 9, padding: '8px 14px', minHeight: 38, cursor: 'pointer',
                         background: '#fff', border: '1px solid #CBD5E1', color: '#334155' }}>Cancelar</button>
        <button type="button" onClick={guardar} disabled={!listo}
                style={{ font: `700 13px ${FUENTE}`, borderRadius: 9, padding: '8px 14px', minHeight: 38,
                         cursor: listo ? 'pointer' : 'default', opacity: listo ? 1 : 0.45,
                         background: '#1E40AF', border: '1px solid #1E40AF', color: '#fff' }}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </div>
  );
}

/** «Fuera del aviso hoy»: quiénes salieron del aviso por una marca, con «Volver a avisar». */
export function FueraDelAvisoHoy({ fuera, quien, onVolver, telefono = false }: {
  fuera: readonly FueraDelAviso[];
  quien: (s: SinTanda) => string;
  onVolver: (id: number) => void;
  /** En el teléfono va debajo de la franja plegada, con su mismo margen. */
  telefono?: boolean;
}) {
  if (!fuera.length) return null;
  return (
    <div role="region" aria-label="Fuera del aviso hoy"
         style={{ margin: telefono ? '8px 16px 0' : '0 0 10px', flexShrink: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '6px 14px',
                  border: '1px dashed #CBD5E1', background: '#F8FAFC', color: '#475569', borderRadius: 10,
                  padding: '8px 13px', fontSize: 13 }}>
      <b style={{ color: '#334155' }}>Fuera del aviso hoy</b>
      {fuera.map(f => (
        <span key={f.ausencia.id}>
          <b style={{ color: '#334155' }}>{quien(f.sinTanda)}</b> · {textoAusencia(f.ausencia)}{' '}
          <button type="button" onClick={() => onVolver(f.ausencia.id)}
                  style={{ font: `600 12px ${FUENTE}`, color: '#1E40AF', background: 'none', border: 0, padding: 0,
                           textDecoration: 'underline', cursor: 'pointer' }}>Volver a avisar</button>
        </span>
      ))}
    </div>
  );
}
