'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import {
  aplicarOrdenSugerido, cuantasCambian, ZONAS_CALENDARIO,
  type GrupoSugerido, type SugerenciaDia, type ZonaCalendario,
} from '../ordenSugerido';

// El panel «Orden sugerido» del Calendario de Abastecimiento. Maqueta aprobada por el coordinador el
// 27/12/2026: https://claude.ai/artifact/7CPU8SLCQKzQVS1GjGCwvZ
//
// Muestra, para un día, el orden de ahora al lado del sugerido por grupos de tiendas que salen juntas.
// «Aplicar» solo ordena el día EN PANTALLA: se guarda con «Guardar», como cualquier cambio del
// calendario, y hasta entonces se puede seguir arrastrando o recargar sin guardar. El cálculo lo hace
// el servidor (`/api/calendario/orden-sugerido`) con la lista que está en pantalla.

type Lista = { rm: string[]; costa: string[]; fal: string[] };
type Respuesta = SugerenciaDia & { leidoEl: string; nombres: Record<string, string> };

const NOMBRE_DIA: Record<string, string> = {
  LU: 'lunes', MA: 'martes', MI: 'miércoles', JU: 'jueves', VI: 'viernes', SA: 'sábado', DO: 'domingo',
};
const ZONA: Record<ZonaCalendario, { nombre: string; color: string }> = {
  fal: { nombre: 'Regiones', color: '#B45309' },
  costa: { nombre: 'Costa', color: '#0F766E' },
  rm: { nombre: 'RM', color: '#1E40AF' },
};
const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)} %`);
const fechaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function Ficha({ cod, color, nombre }: { cod: string; color: string; nombre?: string }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'baseline', gap: 6, background: '#F1F5F9', color: '#0F172A',
      border: '1px solid #E2E8F0', borderLeft: `3px solid ${color}`, borderRadius: 6, padding: '6px 9px',
      fontSize: 14, fontWeight: 700, fontFamily: 'monospace',
    }}>
      {cod}
      {nombre ? <small style={{ fontWeight: 500, color: '#64748B', fontSize: 12, fontFamily: 'inherit' }}>{nombre}</small> : null}
    </span>
  );
}

function Grupo({ g, color, nombres }: { g: GrupoSugerido; color: string; nombres: Record<string, string> }) {
  const titulo = g.tipo === 'juntas'
    ? <><span style={{ fontWeight: 800, fontSize: 16, color: '#1E40AF' }}>{pct(g.juntas)}</span><b>van juntas</b></>
    : g.tipo === 'rotan' ? <b>Rotan de camión</b> : <b>Sin historial suficiente</b>;
  const datos = g.tipo === 'juntas'
    ? [
        <span key="s" style={{ color: g.salida ? '#B45309' : '#64748B', fontWeight: g.salida ? 600 : 400 }}>
          sale {g.salida ? 'al día siguiente' : 'el mismo día'}
        </span>,
        <span key="v">1.ª vuelta {pct(g.primeraVuelta)}</span>,
        g.camiones.length ? <span key="c">camiones {g.camiones.join(', ')}</span> : null,
      ]
    : [<span key="t">{g.tipo === 'rotan' ? 'no van con las mismas tiendas la mitad de las semanas' : 'menos de 3 salidas este día'}</span>];
  return (
    <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: 12, margin: '8px 0' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', alignItems: 'baseline', marginBottom: 8, fontSize: 13, color: '#64748B' }}>
        {titulo}{datos}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {g.tiendas.map(c => <Ficha key={c} cod={c} color={color} nombre={nombres[c]} />)}
      </div>
    </div>
  );
}

/** Las de un tipo juntas en una sola tarjeta («Rotan de camión», «Sin historial»), como en la maqueta. */
function agrupar(grupos: GrupoSugerido[]): GrupoSugerido[] {
  const juntas = grupos.filter(g => g.tipo === 'juntas');
  const unir = (tipo: GrupoSugerido['tipo']) => {
    const g = grupos.filter(x => x.tipo === tipo);
    return g.length ? [{ ...g[0], tiendas: g.flatMap(x => x.tiendas) }] : [];
  };
  return [...juntas, ...unir('rotan'), ...unir('sinHistorial')];
}

export default function PanelOrdenSugerido({ local, dias, diaInicial, onAplicar, onCerrar }: {
  local: Record<string, Partial<Lista> | undefined>;
  /** Los días que se pueden elegir (los que tienen tiendas). */
  dias: string[];
  diaInicial: string;
  onAplicar: (dia: string, lista: Lista) => void;
  onCerrar: () => void;
}) {
  const [dia, setDia] = useState(diaInicial);
  const [estado, setEstado] = useState<{ cargando: boolean; error: string | null; datos: Respuesta | null }>(
    { cargando: true, error: null, datos: null });
  const [aviso, setAviso] = useState<string | null>(null);
  const cerrarRef = useRef<HTMLButtonElement | null>(null);

  const lista = local[dia] ?? {};
  const cuerpo = JSON.stringify({ dia, lista: Object.fromEntries(ZONAS_CALENDARIO.map(z => [z, lista[z] ?? []])) });

  useEffect(() => { cerrarRef.current?.focus(); }, []);
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [onCerrar]);

  // La sugerencia es para la lista que está en pantalla: se pide de nuevo si cambia el día o su lista.
  useEffect(() => {
    const control = new AbortController();
    setEstado({ cargando: true, error: null, datos: null });
    setAviso(null);
    fetch('/api/calendario/orden-sugerido', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: cuerpo, signal: control.signal,
    })
      .then(async r => {
        const j = await r.json().catch(() => null) as (Respuesta & { error?: string }) | null;
        if (!r.ok || !j || j.error) throw new Error(j?.error ?? 'No se pudo calcular la sugerencia');
        return j;
      })
      .then(datos => setEstado({ cargando: false, error: null, datos }))
      .catch(e => {
        if (!control.signal.aborted) setEstado({ cargando: false, error: e instanceof Error ? e.message : String(e), datos: null });
      });
    return () => control.abort();
  }, [cuerpo]);

  const d = estado.datos;
  const total = ZONAS_CALENDARIO.reduce((n, z) => n + (lista[z]?.length ?? 0), 0);
  const cambian = d ? ZONAS_CALENDARIO.reduce((n, z) => n + cuantasCambian(lista[z] ?? [], d.orden[z]), 0) : 0;
  const grupos = d ? ZONAS_CALENDARIO.reduce((n, z) => n + d.grupos[z].filter(g => g.tipo === 'juntas').length, 0) : 0;
  const nombreDia = NOMBRE_DIA[dia] ?? dia;

  function aplicar() {
    if (!d) return;
    const nuevo = aplicarOrdenSugerido(lista, d.orden);
    if (!nuevo) { setAviso('La lista de este día cambió mientras mirabas: cierra y vuelve a abrir la sugerencia.'); return; }
    onAplicar(dia, nuevo);
  }

  const boton = (activo: boolean): React.CSSProperties => ({
    minHeight: 44, minWidth: 52, padding: '0 14px', borderRadius: 10, fontWeight: 700, fontSize: 15, cursor: 'pointer',
    border: `1px solid ${activo ? '#0F172A' : '#E2E8F0'}`, background: activo ? '#0F172A' : '#fff', color: activo ? '#fff' : '#0F172A',
  });

  return createPortal(
    <div role="presentation" onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}
      className="fixed inset-0 z-[60] flex justify-center bg-slate-900/45 sm:py-[3vh]">
      <div role="dialog" aria-modal="true" aria-labelledby="orden-sugerido-titulo"
        className="flex w-full max-w-[1040px] flex-col overflow-hidden bg-white sm:rounded-2xl">
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '16px 20px 8px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, color: '#64748B' }}>Calendario de Abastecimiento</div>
            <h2 id="orden-sugerido-titulo" style={{ fontSize: 26, fontWeight: 800, margin: '2px 0 0', color: '#0F172A' }}>Orden sugerido</h2>
          </div>
          <button ref={cerrarRef} type="button" onClick={onCerrar} aria-label="Cerrar"
            style={{ width: 44, height: 44, borderRadius: 10, border: '1px solid #E2E8F0', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: '0 20px 16px', flex: 1 }}>
          <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 12px', maxWidth: '70ch' }}>
            {d
              ? `Calculado con ${d.semanas} semanas de «CONTROL DESPACHO» (${fechaCorta(d.desde)} → ayer), ${d.dias} ${nombreDia}${d.dias === 1 ? '' : 's'} con despacho. Dos tiendas son del mismo grupo si, las semanas que salen las dos, comparten camión y vuelta la mayor parte de las veces. Se recalcula una vez al día con lo nuevo.`
              : 'Dos tiendas son del mismo grupo si, las semanas que salen las dos, comparten camión y vuelta la mayor parte de las veces.'}
          </p>

          <div role="group" aria-label="Día" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '4px 0 12px' }}>
            {dias.map(x => (
              <button key={x} type="button" aria-pressed={x === dia} onClick={() => setDia(x)} style={boton(x === dia)}>{x}</button>
            ))}
          </div>

          {total === 0 ? (
            <p style={{ fontSize: 15, color: '#64748B' }}>El {nombreDia} no tiene tiendas.</p>
          ) : estado.cargando ? (
            <p style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, color: '#64748B' }}>
              <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Calculando con el historial de despachos…
            </p>
          ) : estado.error ? (
            <p role="alert" style={{ fontSize: 15, color: '#B91C1C' }}>{estado.error}</p>
          ) : d && (
            <>
              <p style={{ fontSize: 15, margin: '0 0 14px', color: '#0F172A' }}>
                <b style={{ fontSize: 20 }}>{grupos}</b> grupos que salen juntos · <b style={{ fontSize: 20 }}>{cambian}</b> de {total} tiendas cambian de lugar el {nombreDia}
              </p>
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
                <section aria-label="Ahora" className="order-2 md:order-1" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 14, padding: 14 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 800, margin: '0 0 6px' }}>Ahora</h3>
                  {ZONAS_CALENDARIO.filter(z => (lista[z]?.length ?? 0) > 0).map(z => (
                    <div key={z}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#64748B', margin: '12px 0 6px' }}>{ZONA[z].nombre} · {lista[z]?.length}</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {(lista[z] ?? []).map(c => <Ficha key={c} cod={c} color={ZONA[z].color} />)}
                      </div>
                    </div>
                  ))}
                </section>
                <section aria-label="Sugerido" className="order-1 md:order-2" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 14, padding: 14 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 800, margin: '0 0 6px' }}>Sugerido: por grupos que salen juntos</h3>
                  {ZONAS_CALENDARIO.filter(z => d.grupos[z].length > 0).map(z => (
                    <div key={z}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#64748B', margin: '12px 0 2px' }}>{ZONA[z].nombre} · {d.orden[z].length}</div>
                      {agrupar(d.grupos[z]).map(g => <Grupo key={`${g.tipo}-${g.tiendas[0]}`} g={g} color={ZONA[z].color} nombres={d.nombres} />)}
                    </div>
                  ))}
                </section>
              </div>
            </>
          )}
        </div>

        <div style={{ borderTop: '1px solid #E2E8F0', padding: '12px 20px calc(12px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'flex-end' }}>
          <p role={aviso ? 'alert' : undefined} style={{ margin: '0 auto 0 0', flex: '1 1 240px', fontSize: 13, color: aviso ? '#B91C1C' : '#64748B' }}>
            {aviso ?? `Aplicar ordena el ${nombreDia} en pantalla. Se guarda con «Guardar», como cualquier cambio.`}
          </p>
          <button type="button" onClick={onCerrar}
            style={{ minHeight: 44, padding: '0 18px', borderRadius: 10, border: '1px solid #E2E8F0', background: '#fff', color: '#0F172A', fontWeight: 700, cursor: 'pointer' }}>
            Cerrar
          </button>
          <button type="button" onClick={aplicar} disabled={!d || cambian === 0}
            style={{ minHeight: 44, padding: '0 18px', borderRadius: 10, border: 'none', fontWeight: 700,
              background: !d || cambian === 0 ? '#F1F5F9' : '#1E40AF', color: !d || cambian === 0 ? '#94A3B8' : '#fff',
              cursor: !d || cambian === 0 ? 'default' : 'pointer' }}>
            {d && cambian === 0 ? 'Ya está en este orden' : 'Aplicar este orden'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
