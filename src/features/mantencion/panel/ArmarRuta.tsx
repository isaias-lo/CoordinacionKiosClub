'use client';

import { useEffect, useMemo, useState } from 'react';
import { fechaChile } from '@/lib/fechaChile';
import { publicarRuta, traerTecnicos } from '../apiCliente';
import type { SolicitudMant, TecnicoMant, TiendaMant } from '../tipos';
import type { FichaTienda } from '../utils/tablero';
import { tituloDeSolicitud } from '../utils/formulario';
import {
  candidatasParaRuta, cuerpoDePublicacion, fueraDeLaLista, llevaDeSolicitud, opcionesDeDia, resumenCandidata, textoManejo,
  type Manejo,
  type Candidata,
} from '../utils/armarRuta';
import { CD, ordenarPorCercania, urlRutaGoogle } from '../utils/rutas';
import { nombresTecnicos } from '../utils/rutasHoy';
import { Aviso, Tarjeta } from '../ui';
import { repartirCanasta } from '../utils/listaTiendas';
import { MapaRuta, type PinMapa } from './MapaRuta';

const AZUL = '#0F5E9C';
const GRIS = '#8A96A3';
const COLOR_URGENCIA: Record<string, string> = { urgente: 'var(--est-error)', media: 'var(--est-aviso)', leve: 'var(--est-ok)' };
const TEXTO_URGENCIA: Record<string, string> = { urgente: 'Urgente', media: 'Media', leve: 'Leve' };

/**
 * «Armar ruta» (Fase 2, mockup aprobado el 11/12/2026, tablero 10).
 *
 * A la izquierda, las tiendas con trabajo en el orden del Tablero; al medio, el mapa; a la derecha,
 * la ruta: quién va (uno o varios: si salen juntos o separados lo decide Jesús, 11/12/2026), qué día,
 * las paradas en orden y, en cada una, qué trabajos van. En el celular, el mapa va arriba.
 *
 * Las reglas —qué se puede programar, el orden por cercanía, qué se publica— están en
 * `utils/armarRuta.ts` y `utils/rutas.ts`, con tests. Lo que no cumple, el servidor lo rechaza
 * igual: esta pantalla solo evita ofrecerlo.
 */
export function ArmarRuta(
  { solicitudes, tiendas, fichas, alPublicar, desdeTablero = [] }:
  {
    solicitudes: SolicitudMant[]; tiendas: TiendaMant[]; fichas: FichaTienda[]; alPublicar: () => void;
    /** Las tiendas que Jesús juntó con «+ A la ruta» en el Tablero (tablero 18). */
    desdeTablero?: string[];
  },
) {
  const hoy = fechaChile();
  const dias = useMemo(() => opcionesDeDia(hoy), [hoy]);
  const candidatas = useMemo(() => candidatasParaRuta(fichas, solicitudes, tiendas), [fichas, solicitudes, tiendas]);
  const fuera = useMemo(() => fueraDeLaLista(solicitudes, tiendas), [solicitudes, tiendas]);
  const porCodigo = useMemo(() => new Map(candidatas.map(c => [c.codigo, c])), [candidatas]);

  // La canasta del Tablero entra una sola vez, al abrir: después la ruta es de quien la arma.
  const [canasta] = useState(() => repartirCanasta(desdeTablero, candidatas));
  const [ruta, setRuta] = useState<string[]>(canasta.van);
  const [desmarcados, setDesmarcados] = useState<Set<string>>(new Set());
  const [tecnicos, setTecnicos] = useState<TecnicoMant[] | null>(null);
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [fecha, setFecha] = useState(dias[1]?.fecha ?? hoy);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publicada, setPublicada] = useState<string | null>(null);
  const [manejo, setManejo] = useState<Manejo | null>(null);

  useEffect(() => {
    traerTecnicos().then(setTecnicos).catch(e => { setTecnicos([]); setError(e instanceof Error ? e.message : 'No se pudo cargar la lista de técnicos'); });
  }, []);

  // Si una tienda deja de tener trabajo programable (otra pestaña la programó, se puso en espera),
  // sale sola de la ruta: publicarla igual daría un error del servidor.
  const paradas = ruta.map(c => porCodigo.get(c)).filter((c): c is Candidata => !!c);

  const agregar = (c: string) => { setPublicada(null); setRuta(r => (r.includes(c) ? r : [...r, c])); };
  const quitar = (c: string) => setRuta(r => r.filter(x => x !== c));
  const mover = (i: number, d: number) => setRuta(r => {
    const k = i + d;
    if (k < 0 || k >= r.length) return r;
    const n = [...r]; [n[i], n[k]] = [n[k], n[i]]; return n;
  });
  const alternar = (id: string) => setDesmarcados(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ordenar = () => setRuta(ordenarPorCercania(CD, paradas).map(p => p.codigo));

  const cuerpo = cuerpoDePublicacion(fecha, elegidos, paradas.map(p => ({ codigo: p.codigo, trabajos: p.trabajos.map(t => t.id) })), desmarcados);
  const nTrabajos = cuerpo.paradas.reduce((s, p) => s + p.solicitudIds.length, 0);
  const llevas = paradas.flatMap(p => p.trabajos.filter(t => !desmarcados.has(t.id)).map(llevaDeSolicitud)).filter(Boolean);
  const nombresElegidos = (tecnicos ?? []).filter(t => elegidos.includes(t.id)).map(t => t.nombre);
  const textoDia = dias.find(d => d.fecha === fecha)?.texto ?? fecha;
  const falta = !elegidos.length ? 'Elige quién va' : !cuerpo.paradas.length ? 'Agrega al menos una tienda con un trabajo' : null;

  const publicar = async () => {
    if (falta) return;
    setEnviando(true); setError(null);
    try {
      await publicarRuta(cuerpo);
      setPublicada(`${nombresTecnicos(nombresElegidos)} · ${textoDia} · ${cuerpo.paradas.length} ${cuerpo.paradas.length === 1 ? 'parada' : 'paradas'}, ${nTrabajos} ${nTrabajos === 1 ? 'trabajo' : 'trabajos'}. Ya pasaron a «Programada».`);
      setRuta([]); setDesmarcados(new Set());
      alPublicar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo publicar');
    } finally {
      setEnviando(false);
    }
  };

  const pines: PinMapa[] = candidatas.map(c => {
    const i = ruta.indexOf(c.codigo);
    return i >= 0
      ? { id: c.codigo, lat: c.lat, lon: c.lon, marca: String(i + 1), nombre: c.nombre, color: AZUL }
      : { id: c.codigo, lat: c.lat, lon: c.lon, marca: '', nombre: c.nombre, color: GRIS, alTocar: () => agregar(c.codigo) };
  });

  return (
    <div className="space-y-3">
      {publicada && <Aviso tono="ok"><strong>Ruta publicada.</strong> {publicada}</Aviso>}
      {!publicada && canasta.noVan.length > 0 && (
        <Aviso tono="aviso">
          {canasta.noVan.map(c => tiendas.find(t => t.codigo.toUpperCase() === c.toUpperCase())?.nombre ?? c).join(', ')}
          {canasta.noVan.length === 1 ? ' no tiene' : ' no tienen'} trabajo para programar ahora (está en espera, en otra ruta o
          por revisar), así que no {canasta.noVan.length === 1 ? 'entró' : 'entraron'} a la ruta.
        </Aviso>
      )}
      {error && <Aviso tono="error">{error}</Aviso>}
      {tecnicos !== null && tecnicos.length === 0 && !error && (
        <Aviso tono="aviso">
          Aún no hay técnicos con cuenta. Créalos en Usuarios con el rol «Técnico de Mantención»: después aparecen acá, en «Quién va».
        </Aviso>
      )}

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[300px_minmax(0,1fr)_360px] lg:items-start">
        {/* ── Tiendas con trabajo ── */}
        <section aria-labelledby="cand-t" className="order-2 lg:order-none">
          <Tarjeta className="space-y-2">
            <div>
              <h2 id="cand-t" className="text-base font-bold">Tiendas con trabajo</h2>
              <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>En el orden del Tablero: arriba lo que más requiere acción.</p>
            </div>
            {candidatas.length === 0 && <p className="text-sm">No hay trabajo para programar.</p>}
            <ul className="space-y-2">
              {candidatas.map(c => {
                const dentro = ruta.includes(c.codigo);
                return (
                  <li key={c.codigo} className="flex items-start gap-2 rounded-lg p-2.5"
                    style={{ border: `1px solid ${dentro ? AZUL : 'var(--color-border)'}` }}>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>{c.codigo}</p>
                      <p className="font-semibold">{c.nombre}</p>
                      <p className="text-xs">{resumenCandidata(c)}</p>
                      {c.lleva && <p className="text-xs font-semibold" style={{ color: 'var(--est-ok)' }}>Lleva: {c.lleva}</p>}
                    </div>
                    <button type="button" onClick={() => (dentro ? quitar(c.codigo) : agregar(c.codigo))}
                      className="min-h-[36px] shrink-0 rounded-lg px-2.5 text-sm font-semibold"
                      style={dentro
                        ? { border: '1px solid var(--color-border)', color: 'var(--est-error)' }
                        : { background: AZUL, color: '#fff' }}>
                      {dentro ? 'Quitar' : 'Agregar'}
                    </button>
                  </li>
                );
              })}
            </ul>
            <NoAparecen {...fuera} />
          </Tarjeta>
        </section>

        {/* ── Mapa ── */}
        <section aria-labelledby="mapa-t" className="order-1 lg:order-none">
          <Tarjeta className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="mapa-t" className="text-base font-bold">Mapa</h2>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={ordenar} disabled={paradas.length < 2}
                  className="min-h-[36px] rounded-lg px-3 text-sm font-semibold disabled:opacity-40"
                  style={{ border: `1px solid ${AZUL}`, color: 'var(--uni-pallet)' }}>
                  Ordenar por cercanía
                </button>
                <a href={urlRutaGoogle(paradas)} target="_blank" rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center rounded-lg px-3 text-sm font-semibold"
                  style={{ border: '1px solid var(--color-border)' }}>
                  Abrir en Google Maps
                </a>
              </div>
            </div>
            <MapaRuta pines={pines} recorrido={ruta} alManejo={setManejo}
              alt={paradas.length ? `Ruta: CD, ${paradas.map(p => p.nombre).join(', ')} y vuelta al CD` : 'Mapa con el CD y las tiendas con trabajo'} />
            <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
              Toca un punto gris para sumarlo. El recorrido va por calles en el orden de las paradas, como en el Enrutador.
            </p>
          </Tarjeta>
        </section>

        {/* ── La ruta ── */}
        <section aria-labelledby="ruta-t" className="order-3 lg:order-none">
          <Tarjeta className="space-y-3">
            <h2 id="ruta-t" className="text-base font-bold">La ruta</h2>

            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="mb-1.5 text-sm font-semibold">Quién va</legend>
              <div className="flex flex-wrap gap-1.5">
                {(tecnicos ?? []).map(t => {
                  const on = elegidos.includes(t.id);
                  return (
                    <button key={t.id} type="button" aria-pressed={on}
                      onClick={() => setElegidos(e => (on ? e.filter(x => x !== t.id) : [...e, t.id]))}
                      className="min-h-[36px] rounded-full px-3 text-sm font-semibold" style={chip(on)}>
                      {t.nombre}
                    </button>
                  );
                })}
                {tecnicos === null && <span className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Cargando…</span>}
              </div>
              <p className="mt-1 text-xs" style={{ color: 'var(--color-text-sub)' }}>Si van juntos, marca a los dos.</p>
            </fieldset>

            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="mb-1.5 text-sm font-semibold">Qué día</legend>
              <div className="flex flex-wrap gap-1.5">
                {dias.map(d => (
                  <button key={d.fecha} type="button" aria-pressed={fecha === d.fecha} onClick={() => setFecha(d.fecha)}
                    className="min-h-[36px] rounded-full px-3 text-sm font-semibold" style={chip(fecha === d.fecha)}>
                    {d.texto}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="space-y-2">
              <p className="text-sm font-semibold">Paradas <span className="font-normal" style={{ color: 'var(--color-text-sub)' }}>· sale y vuelve al CD</span></p>
              {paradas.length === 0 && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Agrega tiendas desde la lista o tocando el mapa.</p>}
              {paradas.map((p, i) => (
                <div key={p.codigo} className="space-y-1.5 rounded-lg p-2.5" style={{ border: '1px solid var(--color-border)' }}>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: AZUL }}>{i + 1}</span>
                    <strong className="min-w-0 flex-1 truncate">{p.nombre}</strong>
                    <BotonChico etiqueta={`Subir ${p.nombre}`} disabled={i === 0} onClick={() => mover(i, -1)}>↑</BotonChico>
                    <BotonChico etiqueta={`Bajar ${p.nombre}`} disabled={i === paradas.length - 1} onClick={() => mover(i, 1)}>↓</BotonChico>
                    <BotonChico etiqueta={`Quitar ${p.nombre}`} onClick={() => quitar(p.codigo)} rojo>✕</BotonChico>
                  </div>
                  {p.trabajos.map(t => {
                    const on = !desmarcados.has(t.id);
                    const lleva = llevaDeSolicitud(t);
                    return (
                      <label key={t.id} className="flex cursor-pointer items-start gap-2 text-sm" style={{ opacity: on ? 1 : 0.55 }}>
                        <input type="checkbox" checked={on} onChange={() => alternar(t.id)} className="mt-1 h-4 w-4 shrink-0" />
                        <span>
                          <span className="font-semibold" style={{ color: COLOR_URGENCIA[t.urgencia ?? 'leve'] }}>{TEXTO_URGENCIA[t.urgencia ?? 'leve']} ·</span>{' '}
                          {tituloDeSolicitud(t.descripcion, 70)}
                          {lleva && <span className="font-semibold" style={{ color: 'var(--est-ok)' }}> · lleva {lleva}</span>}
                        </span>
                      </label>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="rounded-lg px-3 py-2" style={{ background: 'var(--color-bg-2)' }}>
              <p className="font-bold">
                {cuerpo.paradas.length
                  ? `${cuerpo.paradas.length} ${cuerpo.paradas.length === 1 ? 'parada' : 'paradas'} · ${nTrabajos} ${nTrabajos === 1 ? 'trabajo' : 'trabajos'}${llevas.length ? ` · lleva ${llevas.join(' y ')}` : ''}`
                  : 'Sin paradas'}
              </p>
              <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
                {nombresElegidos.length ? nombresTecnicos(nombresElegidos) : 'Falta elegir quién va'} · {textoDia}
              </p>
              {paradas.length > 0 && (
                <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
                  {manejo ? `Sale y vuelve al CD: ${textoManejo(manejo)} (Google)` : 'Calculando el recorrido…'}
                </p>
              )}
            </div>
            <button type="button" onClick={() => void publicar()} disabled={!!falta || enviando}
              className="min-h-[48px] w-full rounded-xl text-base font-bold text-white disabled:opacity-40"
              style={{ background: AZUL }}>
              {enviando ? 'Publicando…' : 'Publicar ruta'}
            </button>
            <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
              {falta ? `${falta}.` : 'Al publicar: lo marcado pasa a «Programada» y la tienda ve la fecha. Lo desmarcado sigue en el Tablero.'}
            </p>
          </Tarjeta>
        </section>
      </div>
    </div>
  );
}

function NoAparecen({ enEspera, seEnvia, porRevisar, sinUbicacion }: ReturnType<typeof fueraDeLaLista>) {
  const partes = [
    enEspera && `${enEspera} en espera`,
    seEnvia && `${seEnvia} de Ruta Sur / Ruta Norte (se envían desde Taller)`,
    porRevisar && `${porRevisar} sin clasificar (en «Por revisar»)`,
    sinUbicacion && `${sinUbicacion} de lugares sin ubicación en el mapa`,
  ].filter(Boolean);
  if (!partes.length) return null;
  return (
    <p className="border-t pt-2 text-xs" style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-sub)' }}>
      No aparecen: {partes.join(' · ')}.
    </p>
  );
}

function BotonChico(
  { etiqueta, onClick, disabled, rojo, children }:
  { etiqueta: string; onClick: () => void; disabled?: boolean; rojo?: boolean; children: React.ReactNode },
) {
  return (
    <button type="button" aria-label={etiqueta} onClick={onClick} disabled={disabled}
      className="h-8 w-8 shrink-0 rounded-lg text-sm disabled:opacity-30"
      style={{ border: '1px solid var(--color-border)', color: rojo ? 'var(--est-error)' : 'var(--color-text)' }}>
      {children}
    </button>
  );
}

const chip = (on: boolean) => (on
  ? { background: 'var(--color-text)', color: 'var(--color-bg)', border: '1px solid var(--color-text)' }
  : { background: 'var(--color-card)', color: 'var(--color-text)', border: '1px solid var(--color-border)' });
