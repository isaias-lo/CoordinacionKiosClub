'use client';

import { useCallback, useEffect, useState } from 'react';
import { cerrarTrabajo, traerPorCerrar } from '../apiCliente';
import { useCambiosMant } from '../useCambiosMant';
import type { FotoMant, PorCerrar as ItemPorCerrar } from '../tipos';
import { avisoDeCierre, ordenarPorCerrar, textoMateriales } from '../utils/cierres';
import { horaChile, nombresTecnicos } from '../utils/rutasHoy';
import { Aviso, Tarjeta } from '../ui';
import { fmtFechaChile } from '@/lib/fechaChile';

/**
 * «Por cerrar» (Fase 2, tablero 10): lo que el técnico marcó «Listo», con la foto de la tienda al
 * lado de la del después. Solo Jesús cierra; si falta algo, lo devuelve con una nota y el trabajo
 * vuelve al Tablero para otra ruta (la nota la ve el técnico, no la tienda).
 */
export function PorCerrar({ diasAviso, alCambiar }: { diasAviso: number; alCambiar: () => void }) {
  const [items, setItems] = useState<ItemPorCerrar[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hechos, setHechos] = useState<Record<number, string>>({});

  const cargar = useCallback(async () => {
    try { setItems(ordenarPorCerrar(await traerPorCerrar())); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar'); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  useCambiosMant(cargar, ['mant_trabajos']);

  const decidir = async (it: ItemPorCerrar, accion: 'cerrar' | 'devolver', nota?: string): Promise<string | null> => {
    try {
      await cerrarTrabajo(accion === 'cerrar' ? { accion, trabajoId: it.trabajo.id } : { accion, trabajoId: it.trabajo.id, nota: nota ?? '' });
      setHechos(h => ({ ...h, [it.trabajo.id]: accion === 'cerrar'
        ? 'Cerrada. La tienda la ve «Cerrada».'
        : 'Devuelta con tu nota: vuelve al Tablero para la próxima ruta.' }));
      alCambiar();
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : 'No se pudo guardar';
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
        Lo que los técnicos marcaron «Listo». Mira la foto del después y lo que dicen: si está bien, ciérrala; si falta algo, devuélvela.
      </p>
      {error && <Aviso tono="error">{error}</Aviso>}
      {items === null && !error && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Cargando…</p>}
      {items?.length === 0 && <Tarjeta><p className="text-sm">No hay nada por cerrar.</p></Tarjeta>}
      {items?.map(it => <TarjetaCierre key={it.trabajo.id} it={it} diasAviso={diasAviso} hecho={hechos[it.trabajo.id]} decidir={decidir} />)}
    </div>
  );
}

function TarjetaCierre(
  { it, diasAviso, hecho, decidir }:
  { it: ItemPorCerrar; diasAviso: number; hecho?: string; decidir: (it: ItemPorCerrar, a: 'cerrar' | 'devolver', nota?: string) => Promise<string | null> },
) {
  const [devolviendo, setDevolviendo] = useState(false);
  const [nota, setNota] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const atraso = hecho ? null : avisoDeCierre(it.trabajo.resultadoEn, diasAviso);
  const antes = it.solicitud.fotos.find(f => f.tipo === 'antes') ?? null;
  const despues = it.fotosDespues[0] ?? null;
  const hacer = async (a: 'cerrar' | 'devolver') => {
    setOcupado(true); setError(null);
    const e = await decidir(it, a, nota.trim());
    setOcupado(false); if (e) setError(e);
  };
  const barra = hecho ? 'var(--est-ok)' : atraso ? 'var(--est-aviso)' : 'var(--color-border)';

  return (
    <article className="overflow-hidden rounded-xl"
      style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)', borderLeft: `6px solid ${barra}` }}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5" style={{ background: 'var(--color-bg-2)' }}>
        <p className="min-w-0"><strong>{it.solicitud.nombreTienda}</strong> <span style={{ color: 'var(--color-text-sub)' }}>· {it.solicitud.descripcion.slice(0, 80)}</span></p>
        <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
          {nombresTecnicos(it.tecnicos)} · {fmtFechaChile(it.trabajo.resultadoEn)} {horaChile(it.trabajo.resultadoEn)}
        </p>
      </div>
      {atraso && <p className="px-4 py-1.5 text-sm font-semibold" style={{ background: 'var(--est-aviso-suave)', color: 'var(--est-aviso)' }}>{atraso}</p>}
      <div className="grid gap-3 p-4 sm:grid-cols-[160px_160px_minmax(0,1fr)]">
        <Foto foto={antes} pie="Antes (la tienda)" />
        <Foto foto={despues} pie={it.fotosDespues.length > 1 ? `Después (+${it.fotosDespues.length - 1})` : 'Después (el técnico)'} />
        <div className="space-y-1.5 text-sm">
          <p className="text-xs font-bold tracking-wide" style={{ color: 'var(--color-text-sub)' }}>DICE EL TÉCNICO</p>
          <p>{it.trabajo.texto || '—'}</p>
          {it.usados.length > 0 && <p><span className="font-semibold">Materiales usados:</span> {textoMateriales(it.usados)}</p>}
        </div>
      </div>
      <div className="space-y-2 border-t px-4 py-3" style={{ borderColor: 'var(--color-border)' }}>
        {hecho ? (
          <p role="status" className="font-semibold" style={{ color: 'var(--est-ok)' }}>{hecho}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={ocupado} onClick={() => void hacer('cerrar')}
                className="min-h-[44px] rounded-xl px-5 font-bold text-white disabled:opacity-50" style={{ background: 'var(--est-ok)' }}>
                Cerrar solicitud
              </button>
              <button type="button" disabled={ocupado} aria-expanded={devolviendo} onClick={() => setDevolviendo(d => !d)}
                className="min-h-[44px] rounded-xl px-4 font-semibold disabled:opacity-50" style={{ border: '1px solid var(--color-border)' }}>
                Devolver al técnico
              </button>
            </div>
            {devolviendo && (
              <div className="space-y-2">
                <label htmlFor={`dev-${it.trabajo.id}`} className="block text-sm font-semibold">Qué falta (lo lee el técnico, no la tienda)</label>
                <textarea id={`dev-${it.trabajo.id}`} rows={2} value={nota} onChange={e => setNota(e.target.value)}
                  placeholder="Ej.: la foto no muestra la repisa terminada" className="w-full rounded-xl p-2.5"
                  style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }} />
                <button type="button" disabled={ocupado || !nota.trim()} onClick={() => void hacer('devolver')}
                  className="min-h-[40px] rounded-xl px-4 font-bold disabled:opacity-40" style={{ background: 'var(--color-text)', color: 'var(--color-bg)' }}>
                  Devolver
                </button>
              </div>
            )}
            {error && <p role="alert" className="text-sm" style={{ color: 'var(--est-error)' }}>{error}</p>}
          </>
        )}
      </div>
    </article>
  );
}

function Foto({ foto, pie }: { foto: FotoMant | null; pie: string }) {
  return (
    <figure className="m-0">
      {foto?.url ? (
        <a href={foto.url} target="_blank" rel="noopener noreferrer" aria-label={`Ver en grande: ${pie}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={foto.url} alt={pie} className="h-32 w-full rounded-lg object-cover sm:w-40" />
        </a>
      ) : (
        <div className="flex h-32 w-full items-center justify-center rounded-lg text-xs sm:w-40" style={{ background: 'var(--color-bg-2)', color: 'var(--color-text-sub)' }}>
          Sin foto
        </div>
      )}
      <figcaption className="mt-1 text-xs" style={{ color: 'var(--color-text-sub)' }}>{pie}</figcaption>
    </figure>
  );
}
