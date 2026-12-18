'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { fechaChile } from '@/lib/fechaChile';
import { borrarRuta, traerRutas } from '../apiCliente';
import { useCambiosMant } from '../useCambiosMant';
import type { RutaMant, SolicitudMant } from '../tipos';
import { tituloDeSolicitud } from '../utils/formulario';
import { ETIQUETA_NO_SE_PUDO, avanceRuta, sePuedeBorrarRuta, urlRutaGoogle, type EstadoParada } from '../utils/rutas';
import { detalleDeParada, nombresTecnicos } from '../utils/rutasHoy';
import { opcionesDeDia, textoManejo, type Manejo } from '../utils/armarRuta';
import { Aviso, Tarjeta } from '../ui';
import { MapaRuta, type PinMapa } from './MapaRuta';

const COLOR: Record<EstadoParada, string> = { lista: '#067647', en_tienda: '#0F5E9C', no_se_pudo: '#B42318', pendiente: '#8A96A3' };
const CHIP: Record<EstadoParada, { texto: string; fondo: string; letra: string }> = {
  lista:      { texto: 'Listo',        fondo: 'var(--est-ok-suave)',      letra: 'var(--est-ok)' },
  en_tienda:  { texto: 'En la tienda', fondo: 'var(--uni-pallet-suave)',  letra: 'var(--uni-pallet)' },
  no_se_pudo: { texto: 'No se pudo',   fondo: 'var(--est-error-suave)',   letra: 'var(--est-error)' },
  pendiente:  { texto: 'Por visitar',  fondo: 'var(--color-bg-2)',        letra: 'var(--color-text-sub)' },
};

const sumar = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * «Rutas de hoy» (Fase 2, tablero 10): cada ruta del día con su avance, sus paradas y su mapa. El
 * estado lo pone el técnico desde su celular («Llegué», «Listo», «No se pudo») y se ve acá solo,
 * por Realtime (`mant_rutas`, `mant_paradas`, `mant_trabajos`, sql/2026-12-11_mantencion_fase2.sql).
 */
export function RutasHoy({ solicitudes }: { solicitudes: SolicitudMant[] }) {
  const hoy = fechaChile();
  const [dia, setDia] = useState(hoy);
  const [rutas, setRutas] = useState<RutaMant[] | null>(null);
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [elegida, setElegida] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [borrando, setBorrando] = useState<'pregunta' | 'enviando' | null>(null);
  const [manejo, setManejo] = useState<Manejo | null>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await traerRutas({ desde: dia, hasta: dia });
      setRutas(r.rutas); setTextos(r.descripciones ?? {}); setError(null);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudieron cargar las rutas'); }
  }, [dia]);
  useEffect(() => { setRutas(null); void cargar(); }, [cargar]);
  useCambiosMant(cargar, ['mant_rutas', 'mant_paradas', 'mant_trabajos']);

  const descripcion = useMemo(
    () => new Map([...solicitudes.map(s => [s.id, s.descripcion] as const), ...Object.entries(textos)]),
    [solicitudes, textos],
  );
  const ruta = rutas?.find(r => r.id === elegida) ?? rutas?.[0] ?? null;
  const textoDia = dia === hoy ? opcionesDeDia(hoy, 1)[0]?.texto ?? 'Hoy'
    : new Date(`${dia}T12:00:00Z`).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

  const borrar = async () => {
    if (!ruta) return;
    setBorrando('enviando');
    try { await borrarRuta(ruta.id); setElegida(null); await cargar(); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo borrar'); }
    finally { setBorrando(null); }
  };

  const pines: PinMapa[] = (ruta?.paradas ?? []).filter(p => p.lat != null && p.lon != null).map(p => {
    const { estado } = detalleDeParada(p);
    return { id: String(p.id), lat: p.lat!, lon: p.lon!, marca: estado === 'lista' ? '✓' : String(p.orden), nombre: p.nombreTienda, color: COLOR[estado] };
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setDia(d => sumar(d, -1))} aria-label="Día anterior"
          className="h-9 w-9 rounded-lg" style={{ border: '1px solid var(--color-border)' }}>‹</button>
        <h2 className="min-w-[10rem] text-center text-base font-bold first-letter:uppercase">{textoDia}</h2>
        <button type="button" onClick={() => setDia(d => sumar(d, 1))} aria-label="Día siguiente"
          className="h-9 w-9 rounded-lg" style={{ border: '1px solid var(--color-border)' }}>›</button>
        {dia !== hoy && (
          <button type="button" onClick={() => setDia(hoy)} className="min-h-[36px] rounded-lg px-3 text-sm font-semibold underline">Volver a hoy</button>
        )}
      </div>

      {error && <Aviso tono="error">{error}</Aviso>}
      {rutas === null && !error && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Cargando…</p>}
      {rutas?.length === 0 && <Tarjeta><p className="text-sm">No hay rutas este día. Se arman en «Armar ruta».</p></Tarjeta>}

      {rutas && rutas.length > 0 && ruta && (
        <>
          <div role="group" aria-label="Rutas del día" className="flex flex-wrap gap-2">
            {rutas.map(r => {
              const { hechas, total } = avanceRuta(r.paradas);
              const on = r.id === ruta.id;
              return (
                <button key={r.id} type="button" aria-pressed={on} onClick={() => { setElegida(r.id); setBorrando(null); }}
                  className="min-w-[12rem] rounded-xl px-3 py-2 text-left"
                  style={{ border: `2px solid ${on ? 'var(--color-text)' : 'var(--color-border)'}`, background: 'var(--color-card)' }}>
                  <p className="font-bold">{nombresTecnicos(r.tecnicos.map(t => t.nombre))}</p>
                  <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>{hechas} de {total} {total === 1 ? 'parada hecha' : 'paradas hechas'}</p>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--color-bg-2)' }}>
                    <div className="h-full" style={{ width: `${total ? Math.round((hechas / total) * 100) : 0}%`, background: 'var(--est-ok)' }} />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start">
            <Tarjeta className="order-2 space-y-2 lg:order-none">
              <ol className="space-y-2">
                {ruta.paradas.map(p => {
                  const { estado, texto } = detalleDeParada(p);
                  const c = CHIP[estado];
                  return (
                    <li key={p.id} className="flex items-start gap-2.5 rounded-lg p-2.5"
                      style={{ border: `1px solid ${estado === 'en_tienda' ? COLOR.en_tienda : 'var(--color-border)'}` }}>
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ background: COLOR[estado] }}>{p.orden}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong>{p.nombreTienda}</strong>
                          <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: c.fondo, color: c.letra }}>{c.texto}</span>
                        </div>
                        <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>{texto}</p>
                        <ul className="mt-1 space-y-0.5 text-sm">
                          {p.trabajos.map(t => (
                            <li key={t.id}>
                              <span aria-hidden="true">{t.resultado === 'listo' ? '✓' : t.resultado === 'no_se_pudo' ? '✕' : '·'}</span>{' '}
                              {tituloDeSolicitud(descripcion.get(t.solicitudId) ?? 'Solicitud', 70)}
                              {t.resultado === 'no_se_pudo' && t.motivo && (
                                <span style={{ color: 'var(--est-error)' }}> · {ETIQUETA_NO_SE_PUDO[t.motivo]}</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
                El estado lo pone el técnico desde su celular. Lo listo pasa a «Por cerrar».
              </p>
              <div className="flex flex-wrap items-center gap-2 border-t pt-2" style={{ borderColor: 'var(--color-border)' }}>
                <a href={urlRutaGoogle(ruta.paradas.filter(p => p.lat != null && p.lon != null).map(p => ({ lat: p.lat!, lon: p.lon! })))}
                  target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[36px] items-center rounded-lg px-3 text-sm font-semibold"
                  style={{ border: '1px solid var(--color-border)' }}>
                  Abrir en Google Maps
                </a>
                {sePuedeBorrarRuta(ruta.paradas) && borrando === null && (
                  <button type="button" onClick={() => setBorrando('pregunta')} className="min-h-[36px] px-2 text-sm font-semibold underline"
                    style={{ color: 'var(--est-error)' }}>
                    Borrar ruta
                  </button>
                )}
                {borrando !== null && (
                  <span className="flex flex-wrap items-center gap-2 text-sm">
                    ¿Borrarla? Sus trabajos vuelven al Tablero.
                    <button type="button" disabled={borrando === 'enviando'} onClick={() => void borrar()}
                      className="min-h-[36px] rounded-lg px-3 font-semibold text-white disabled:opacity-50" style={{ background: 'var(--est-error)' }}>
                      Sí, borrar
                    </button>
                    <button type="button" onClick={() => setBorrando(null)} className="min-h-[36px] px-2 font-semibold underline">No</button>
                  </span>
                )}
              </div>
            </Tarjeta>
            <div className="order-1 space-y-2 lg:order-none">
              <MapaRuta pines={pines} recorrido={pines.map(p => p.id)} colorLinea="#4A5663" alManejo={setManejo}
                alt={`Ruta de ${nombresTecnicos(ruta.tecnicos.map(t => t.nombre))}: ${ruta.paradas.map(p => `${p.nombreTienda} (${CHIP[detalleDeParada(p).estado].texto})`).join(', ')}`} />
              {manejo && <p className="text-xs font-semibold">Recorrido completo: {textoManejo(manejo)}</p>}
              <div className="flex flex-wrap gap-3 text-xs" style={{ color: 'var(--color-text-sub)' }}>
                {(Object.keys(COLOR) as EstadoParada[]).map(e => (
                  <span key={e} className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLOR[e] }} /> {CHIP[e].texto}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
