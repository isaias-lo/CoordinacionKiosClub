'use client';

// «¿Quién auditó?» en la Planilla: se elige a la persona que auditó de verdad una celda, cuando no
// fue el dueño de la cuenta. Mockup aprobado el 04/12/2026
// (https://claude.ai/artifact/GKeQNYBvMiw4UCg5AmRwta). El porqué y la llave están en
// `planilla/correccionAuditor.ts`.
//
// Igual que «¿Quién lo hizo?»: tocar a alguien solo lo marca y Guardar escribe. Elegir otra vez al
// dueño de la cuenta vuelve a lo que dice Odoo.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { SeccionPlanilla } from '../planilla/armarPlanilla';

/** La auditoría que se tocó. */
export interface PedidoAuditor {
  /** El día de la TIENDA en la Planilla: es parte de la llave. */
  fecha: string;
  cod: string;
  seccion: SeccionPlanilla;
  cuenta: string;
  hora: string | null;
  /** El dueño de la cuenta: lo que dice Odoo. */
  dueno: string;
  /** Lo que se ve hoy en la celda (el dueño, o la corrección). */
  actual: string;
  corregido: boolean;
  /** Las otras celdas que auditó esa cuenta ese día, para la casilla «También en…». */
  otras: Array<{ cod: string; seccion: SeccionPlanilla }>;
}

const clave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export function CuadroQuienAudito({ pedido, auditaronHoy, todas, onCerrar, onGuardado }: {
  pedido: PedidoAuditor;
  /** Quienes auditaron ese día en la Planilla, con su cuenta. */
  auditaronHoy: Array<{ nombre: string; cuenta: string }>;
  /** Todas las personas conocidas, para «Ver todas». */
  todas: string[];
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const [elegida, setElegida] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [verTodas, setVerTodas] = useState(false);
  const [tambien, setTambien] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const primera = useRef<HTMLButtonElement | null>(null);
  const buscaRef = useRef<HTMLInputElement | null>(null);
  // Al abrir «Ver todas», el cursor va al buscador: es lo único que se hace en esa vista.
  useEffect(() => { if (verTodas) buscaRef.current?.focus(); }, [verTodas]);

  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alTecla);
    primera.current?.focus();
    return () => document.removeEventListener('keydown', alTecla);
  }, [onCerrar]);

  const hoy = useMemo(() => auditaronHoy.filter(p => clave(p.nombre) !== clave(pedido.dueno)), [auditaronHoy, pedido.dueno]);
  const resultados = useMemo(() => {
    const k = clave(busca);
    const vistas = new Set<string>();
    return todas.filter(n => {
      const c = clave(n);
      if (!c || vistas.has(c) || (k && !c.includes(k))) return false;
      vistas.add(c);
      return true;
    }).sort((a, b) => a.localeCompare(b, 'es'));
  }, [todas, busca]);

  const puedeGuardar = !!elegida && clave(elegida) !== clave(pedido.actual) && !guardando;

  const guardar = async (persona: string | null) => {
    setGuardando(true); setError(null);
    try {
      const celdas = [{ cod: pedido.cod, seccion: pedido.seccion }, ...(tambien ? pedido.otras : [])];
      const r = await fetch('/api/planilla-auditor', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fecha: pedido.fecha, cuenta: pedido.cuenta, persona, dueno: pedido.dueno, celdas }),
      });
      const j = await r.json().catch(() => null) as { ok?: boolean; error?: string } | null;
      if (!r.ok || !j?.ok) { setError(j?.error ?? 'No se pudo guardar'); return; }
      onGuardado();
      onCerrar();
    } catch {
      setError('No se pudo hablar con el servidor');
    } finally {
      setGuardando(false);
    }
  };

  const opcion = (nombre: string, detalle: string | null, ref?: (b: HTMLButtonElement | null) => void) => {
    const sel = elegida !== null && clave(elegida) === clave(nombre);
    const esActual = clave(nombre) === clave(pedido.actual);
    return (
      <button key={nombre} ref={ref} type="button" role="option" aria-selected={sel}
              onClick={() => setElegida(nombre)}
              style={{ ...OPCION, borderColor: sel ? '#3730A3' : '#E2E8F0', background: sel ? '#EEF2FF' : '#fff' }}>
        <span>{nombre}{esActual && <span style={{ color: '#94A3B8', fontWeight: 500 }}> · ahora</span>}</span>
        {detalle && <span style={{ fontSize: 11.5, color: '#64748B' }}>{detalle}</span>}
      </button>
    );
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={`Quién auditó ${pedido.cod} ${pedido.seccion}`}
         style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center',
                  justifyContent: 'center', padding: 16 }}>
      <button type="button" onClick={onCerrar} aria-label="Cerrar sin cambiar nada"
              style={{ position: 'absolute', inset: 0, border: 'none', cursor: 'default',
                       background: 'rgba(15,23,42,0.45)' }} />
      <div style={PANEL}>
        <div>
          <div style={{ fontSize: 14.5, fontWeight: 800, color: '#0F172A' }}>
            {pedido.cod} · {pedido.seccion}{pedido.hora ? ` · auditoría de las ${pedido.hora}` : ''}
          </div>
          <div style={{ fontSize: 12, color: '#475569' }}>
            Cuenta {pedido.cuenta}{pedido.dueno ? ` (de ${pedido.dueno})` : ''}
          </div>
        </div>

        {!verTodas ? (
          <div role="listbox" aria-label="Personas" style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 320, overflowY: 'auto' }}>
            {pedido.dueno && <>
              <div style={GRUPO}>DUEÑO DE LA CUENTA</div>
              {opcion(pedido.dueno, pedido.cuenta, b => { primera.current = b; })}
            </>}
            {hoy.length > 0 && <>
              <div style={GRUPO}>AUDITARON HOY</div>
              {hoy.map(p => opcion(p.nombre, p.cuenta))}
            </>}
          </div>
        ) : (
          <>
            <label htmlFor="pk-aud-busca" className="pk-oculto">Buscar un nombre</label>
            <input id="pk-aud-busca" ref={buscaRef} value={busca} placeholder="Buscar un nombre…"
                   onChange={e => setBusca(e.target.value)} style={BUSCA} />
            <div role="listbox" aria-label="Todas las personas" style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 320, overflowY: 'auto' }}>
              {resultados.map(n => opcion(n, null))}
              {resultados.length === 0 && <div style={{ fontSize: 12.5, color: '#64748B' }}>Nadie con ese nombre.</div>}
            </div>
          </>
        )}

        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setVerTodas(v => !v)} style={ENLACE}>
            {verTodas ? 'Volver a los de hoy' : 'Ver todas las personas'}
          </button>
          {pedido.corregido && (
            <button type="button" onClick={() => void guardar(null)} disabled={guardando} style={ENLACE}>
              Volver a lo de Odoo ({pedido.dueno})
            </button>
          )}
        </div>

        {pedido.otras.length > 0 && (
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12.5, color: '#334155' }}>
            <input type="checkbox" checked={tambien} onChange={e => setTambien(e.target.checked)} style={{ marginTop: 3 }} />
            <span>También en {pedido.otras.length === 1 ? 'la otra auditoría' : `las otras ${pedido.otras.length} auditorías`} que
              hizo {pedido.cuenta} ese día</span>
          </label>
        )}

        <div style={{ borderTop: '1px solid #EEF0F3', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12.5, color: '#26304F', lineHeight: 1.5 }}>
            Cambia el auditor en la <strong>Planilla</strong>, en la <strong>hoja impresa</strong> y en lo que se
            registre en «Auditorias_KIOSCLUB». En Odoo no cambia nada.
          </div>
          {error && <div role="alert" style={{ fontSize: 12.5, color: '#B91C1C' }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" onClick={onCerrar} style={BTN_CANCELAR}>Cancelar</button>
            <button type="button" onClick={() => elegida && void guardar(elegida)} disabled={!puedeGuardar}
                    style={{ ...BTN_GUARDAR, opacity: puedeGuardar ? 1 : 0.5, cursor: puedeGuardar ? 'pointer' : 'default' }}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const PANEL = { position: 'relative', background: '#fff', borderRadius: 14, padding: '18px 20px', width: 420,
                maxWidth: '100%', maxHeight: '86vh', overflow: 'auto', boxShadow: '0 20px 50px rgba(15,23,42,0.3)',
                display: 'flex', flexDirection: 'column', gap: 12 } as const;
const GRUPO = { fontSize: 10.5, fontWeight: 700, letterSpacing: '.08em', color: '#64748B', marginTop: 2 } as const;
const OPCION = { fontFamily: 'inherit', fontSize: 13, textAlign: 'left', display: 'flex', justifyContent: 'space-between',
                 alignItems: 'center', gap: 8, padding: '7px 10px', border: '1.5px solid', borderRadius: 9,
                 color: '#0F172A', cursor: 'pointer' } as const;
const BUSCA = { fontFamily: 'inherit', fontSize: 13, padding: '7px 10px', border: '1.5px solid #CBD5E1', borderRadius: 9,
                color: '#0F172A', background: '#fff' } as const;
const ENLACE = { fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, color: '#1E40AF', background: 'none',
                 border: 'none', padding: 0, cursor: 'pointer' } as const;
const BTN_CANCELAR = { fontFamily: 'inherit', fontSize: 13, fontWeight: 700, minHeight: 36, padding: '0 13px', borderRadius: 9,
                       background: '#fff', color: '#334155', border: '1.5px solid #CBD5E1', cursor: 'pointer' } as const;
const BTN_GUARDAR = { fontFamily: 'inherit', fontSize: 13, fontWeight: 700, minHeight: 36, padding: '0 13px', borderRadius: 9,
                      background: '#0F172A', color: '#fff', border: 'none' } as const;
