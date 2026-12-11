'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { cambiarMaterial, traerMateriales, type DatosMateriales } from '../apiCliente';
import { useCambiosMant } from '../useCambiosMant';
import type { MaterialMant } from '../tipos';
import { ESTADOS_MATERIAL, type EstadoMaterial } from '../utils/rutas';
import { ETIQUETA_ESTADO_MATERIAL, gruposDeMateriales } from '../utils/cierres';
import { tituloDeSolicitud } from '../utils/formulario';
import { Aviso, Tarjeta } from '../ui';
import { fmtFechaChile } from '@/lib/fechaChile';

/**
 * «Materiales» (Fase 2, tablero 10): lo que faltó en terreno, de cada «No se pudo · Falta
 * material». Mientras falta, la solicitud está En espera · Material; al marcar «Llegó» lo último
 * que faltaba, sale sola de la espera y vuelve al Tablero (ver `efectoDeMaterialQueLlego`).
 */
export function Materiales({ alCambiar }: { alCambiar: () => void }) {
  const [datos, setDatos] = useState<DatosMateriales | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    try { setDatos(await traerMateriales()); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar'); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  useCambiosMant(cargar, ['mant_materiales']);

  const solicitud = useMemo(() => new Map((datos?.solicitudes ?? []).map(s => [s.id, s])), [datos]);
  const { pendientes, llegados } = useMemo(() => gruposDeMateriales(datos?.materiales ?? []), [datos]);

  const cambiar = async (m: MaterialMant, estado: EstadoMaterial) => {
    setOcupado(m.id); setError(null);
    try { await cambiarMaterial(m.id, estado); await cargar(); if (estado === 'llego') alCambiar(); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); }
    finally { setOcupado(null); }
  };

  const fila = (m: MaterialMant) => {
    const s = solicitud.get(m.solicitudId);
    return (
      <li key={m.id}>
        <Tarjeta className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-[1_1_260px]">
            <p className="font-bold">{m.material} <span className="font-normal" style={{ color: 'var(--color-text-sub)' }}>× {m.cantidad}</span></p>
            {s && <p className="text-sm">{s.nombreTienda} · {tituloDeSolicitud(s.descripcion, 70)}</p>}
            <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
              Faltó el {fmtFechaChile(m.createdAt)}{m.reportadoPorNombre ? ` · ${m.reportadoPorNombre}` : ''}
            </p>
          </div>
          <div role="group" aria-label={`Estado de ${m.material}`} className="flex gap-1">
            {ESTADOS_MATERIAL.map(e => {
              const on = m.estado === e;
              const verde = e === 'llego';
              return (
                <button key={e} type="button" aria-pressed={on} disabled={ocupado !== null} onClick={() => { if (!on) void cambiar(m, e); }}
                  className="min-h-[40px] rounded-lg px-3 text-sm font-semibold disabled:opacity-60"
                  style={on
                    ? { background: verde ? 'var(--est-ok)' : 'var(--color-text)', color: verde ? '#fff' : 'var(--color-bg)', border: '1px solid transparent' }
                    : { border: '1px solid var(--color-border)', color: 'var(--color-text-sub)' }}>
                  {ETIQUETA_ESTADO_MATERIAL[e]}
                </button>
              );
            })}
          </div>
        </Tarjeta>
      </li>
    );
  };

  return (
    <div className="space-y-3">
      <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
        Sale de cada «No se pudo · Falta material» del técnico. Mientras falta, la solicitud queda En espera · Material y no suma a las
        alertas. Al marcar «Llegó» lo último que faltaba, vuelve sola al Tablero para la próxima ruta.
      </p>
      {error && <Aviso tono="error">{error}</Aviso>}
      {datos === null && !error && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Cargando…</p>}
      {datos && pendientes.length === 0 && <Tarjeta><p className="text-sm">No falta nada.</p></Tarjeta>}
      <ul className="space-y-2">{pendientes.map(fila)}</ul>
      {llegados.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold" style={{ color: 'var(--color-text-sub)' }}>
            Llegaron en los últimos 30 días · {llegados.length}
          </summary>
          <ul className="mt-2 space-y-2">{llegados.map(fila)}</ul>
        </details>
      )}
    </div>
  );
}
