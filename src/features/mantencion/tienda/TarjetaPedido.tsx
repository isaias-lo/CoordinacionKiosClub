'use client';

import { useState } from 'react';
import { Lock, Pencil } from 'lucide-react';
import { fechaChile } from '@/lib/fechaChile';
import { cambiarPedido, comentar } from '../apiCliente';
import { haceCuanto, historialParaTienda, type Tono } from '../utils/conversacion';
import {
  cuandoCorto, estadoDelPedido, queSigue, quienLoIngreso, seCorrigeORetira, ultimoDeLaTienda,
} from '../utils/pedidoTienda';
import { textoPieza } from '../utils/piezas';
import type { ComentarioMant, SolicitudMant } from '../tipos';
import { BotonSecundario, Insignia, estiloCampo } from '../ui';

const BARRA: Record<Tono, string> = {
  neutro: 'var(--color-border)', gris: 'var(--color-border)', azul: 'var(--uni-pallet)',
  verde: 'var(--est-ok)', ambar: 'var(--est-aviso)', rojo: 'var(--est-error)',
};

type Abierto = 'corregir' | 'retirar' | 'aclarar' | null;

/**
 * Un pedido de la tienda (tablero 17): en qué está, quién lo ingresó, qué sigue y lo que la tienda
 * puede hacer con él. Mientras está «Recibido» se corrige o se retira; en ruta solo se suma una
 * aclaración. La regla: cabecera de `utils/pedidoTienda.ts`.
 *
 * `soloLectura`: quien `veTodo` mira la pantalla de la tienda pero no actúa por ella (la API le
 * devuelve 403), así que no ve los botones.
 */
export function TarjetaPedido(
  { s, yo, soloLectura, tienePregunta, alCambiar, alComentar, alAvisar, alChocar }:
  {
    s: SolicitudMant; yo?: string | null; soloLectura: boolean; tienePregunta: boolean;
    alCambiar: (id: string, cambio: Partial<SolicitudMant>) => void;
    alComentar: (c: ComentarioMant) => void;
    alAvisar: (texto: string) => void;
    /** El servidor dijo que ya no se puede (409): la lista está vieja y hay que recargarla. */
    alChocar: () => void;
  },
) {
  const [abierto, setAbierto] = useState<Abierto>(null);
  const [borrador, setBorrador] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verDetalle, setVerDetalle] = useState(false);

  const e = estadoDelPedido(s);
  const recibido = seCorrigeORetira(s);
  const quien = quienLoIngreso(s, yo);
  const ultimo = ultimoDeLaTienda(s.comentarios);
  const enRuta = !recibido && ['programada', 'en_ejecucion', 'por_cerrar', 'no_resuelta'].includes(s.estado) && !s.retiradaEn;

  const abrir = (que: Abierto) => {
    setAbierto(que);
    setError(null);
    setBorrador(que === 'corregir' ? s.descripcion : '');
  };

  const correr = async (accion: () => Promise<void>) => {
    setEnviando(true);
    setError(null);
    try {
      await accion();
      setAbierto(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar');
      if ((err as { status?: number }).status === 409) alChocar();
    } finally {
      setEnviando(false);
    }
  };

  const guardarCorreccion = () => correr(async () => {
    const r = await cambiarPedido(s.id, { accion: 'corregir', descripcion: borrador.trim() });
    alCambiar(s.id, { descripcion: borrador.trim(), editadaEn: r.editadaEn });
    alAvisar('Guardado. Mantención ve que lo corregiste y cuándo.');
  });

  const retirar = () => correr(async () => {
    const r = await cambiarPedido(s.id, { accion: 'retirar' });
    alCambiar(s.id, { estado: 'descartada', retiradaEn: r.retiradaEn });
    alAvisar('Retirado. Queda abajo, en «Cerrados», como retirado por la tienda.');
  });

  const aclarar = () => correr(async () => {
    alComentar(await comentar(s.id, 'respuesta', borrador.trim()));
    alAvisar(s.estado === 'no_resuelta'
      ? 'Aclaración enviada. Mantención la ve antes de volver a programarlo.'
      : 'Aclaración enviada. El técnico la ve en su ruta.');
  });

  const campo = `ped-${s.id}`;
  return (
    <article className="rounded-xl p-4"
      style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)', borderLeft: `6px solid ${BARRA[e.tono]}`, color: 'var(--color-text)' }}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Insignia tono={e.tono}>{e.texto}</Insignia>
        <span className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
          {haceCuanto(s.creadaEn)}{quien ? ` · ${quien}` : ''}
        </span>
        {s.editadaEn && (
          <span className="text-xs font-semibold" style={{ color: 'var(--color-text-sub)' }}>✎ Editado {cuandoCorto(s.editadaEn)}</span>
        )}
      </div>

      {abierto === 'corregir' ? (
        <div className="mt-2">
          <label htmlFor={campo} className="sr-only">Corrige qué pasa</label>
          <textarea id={campo} value={borrador} onChange={ev => setBorrador(ev.target.value)} rows={3}
            className="w-full rounded-xl p-3 text-base" style={estiloCampo} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={guardarCorreccion}
              disabled={enviando || !borrador.trim() || borrador.trim() === s.descripcion.trim()}
              className="min-h-[44px] rounded-xl px-4 text-sm font-bold disabled:opacity-40"
              style={{ background: 'var(--color-primary)', color: '#fff' }}>
              {enviando ? 'Guardando…' : 'Guardar cambio'}
            </button>
            <BotonSecundario onClick={() => abrir(null)} disabled={enviando}>Cancelar</BotonSecundario>
          </div>
        </div>
      ) : (
        <p className="mt-2 whitespace-pre-line font-semibold">{s.descripcion}</p>
      )}

      <p className="mt-1.5 text-sm" style={{ color: tienePregunta ? 'var(--est-aviso)' : 'var(--color-text-sub)' }}>
        {queSigue(s, { tienePregunta, hoy: fechaChile() })}
      </p>
      {ultimo && (
        <p className="mt-1 text-sm"><span className="font-semibold">{ultimo.etiqueta}:</span> {ultimo.texto}</p>
      )}
      <FotoDespues s={s} />

      {error && <p role="alert" className="mt-2 text-sm font-semibold" style={{ color: 'var(--est-error)' }}>{error}</p>}

      {!soloLectura && recibido && abierto === null && (
        <div className="mt-3 flex flex-wrap gap-2">
          <BotonSecundario onClick={() => abrir('corregir')}>
            <span className="inline-flex items-center gap-1.5"><Pencil className="h-4 w-4" aria-hidden="true" /> Corregir</span>
          </BotonSecundario>
          <BotonSecundario onClick={() => abrir('retirar')}>Retirar</BotonSecundario>
        </div>
      )}

      {abierto === 'retirar' && (
        <div className="mt-3 rounded-xl p-3" style={{ background: 'var(--color-bg-2)' }}>
          <p className="text-sm font-semibold">¿Retirar este pedido?</p>
          <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>No se borra: Mantención lo ve como «Retirado por la tienda».</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={retirar} disabled={enviando}
              className="min-h-[44px] rounded-xl px-4 text-sm font-bold disabled:opacity-40"
              style={{ background: 'var(--est-error)', color: '#fff' }}>
              {enviando ? 'Retirando…' : 'Sí, retirar'}
            </button>
            <BotonSecundario onClick={() => abrir(null)} disabled={enviando}>No</BotonSecundario>
          </div>
        </div>
      )}

      {!soloLectura && enRuta && abierto === null && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm" style={{ color: 'var(--color-text-sub)' }}>
            <Lock className="h-4 w-4" aria-hidden="true" />
            {s.estado === 'no_resuelta' ? 'Ya pasó por una ruta' : 'Ya está en una ruta'}
          </span>
          <BotonSecundario onClick={() => abrir('aclarar')}>+ Aclaración</BotonSecundario>
        </div>
      )}

      {abierto === 'aclarar' && (
        <div className="mt-3">
          <label htmlFor={campo} className="block text-sm font-medium">Tu aclaración</label>
          <textarea id={campo} value={borrador} onChange={ev => setBorrador(ev.target.value)} rows={2}
            placeholder="Ej.: es la puerta del patio, no la de atrás"
            className="mt-1 w-full rounded-xl p-3 text-base" style={estiloCampo} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={aclarar} disabled={enviando || !borrador.trim()}
              className="min-h-[44px] rounded-xl px-4 text-sm font-bold disabled:opacity-40"
              style={{ background: 'var(--color-primary)', color: '#fff' }}>
              {enviando ? 'Enviando…' : 'Enviar'}
            </button>
            <BotonSecundario onClick={() => abrir(null)} disabled={enviando}>Cancelar</BotonSecundario>
          </div>
        </div>
      )}

      <button type="button" onClick={() => setVerDetalle(v => !v)} aria-expanded={verDetalle}
        className="mt-3 text-sm font-semibold underline" style={{ color: 'var(--color-text-sub)' }}>
        {verDetalle ? 'Ocultar fotos e historial' : 'Ver fotos e historial'}
      </button>
      {verDetalle && <Detalle s={s} />}
    </article>
  );
}

/**
 * La foto del después que sacó el técnico, si la hay (tablero 14: «Así quedó · tocar para ver»). Es
 * la prueba de que vinieron, y lo que la tienda mira antes de preguntar «¿y lo arreglaron?».
 */
export function FotoDespues({ s }: { s: SolicitudMant }) {
  const foto = s.fotos.filter(f => f.tipo === 'despues' && f.url).at(-1);
  if (!foto?.url) return null;
  return (
    <a href={foto.url} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-2.5 text-sm">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={foto.url} alt={`Así quedó: ${s.descripcion}`} className="h-12 w-16 shrink-0 rounded-lg object-cover" loading="lazy" />
      <span><span className="font-semibold">Así quedó</span> · tocar para ver</span>
    </a>
  );
}

/** Lo que antes se veía al abrir la ficha: las piezas, las fotos y el historial completo. */
function Detalle({ s }: { s: SolicitudMant }) {
  return (
    <div className="mt-3 space-y-3">
      {s.categoria && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Categoría: {s.categoria}</p>}
      {s.piezas.length > 0 && (
        <ul className="text-sm">
          {s.piezas.map(p => (
            <li key={p.id}><span className="font-semibold">Para el taller:</span> {textoPieza(p)}{p.fabricadaEn ? ' · ya fabricada' : ''}</li>
          ))}
        </ul>
      )}
      {s.fotos.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {s.fotos.map((f, i) => f.url ? (
            <a key={f.id} href={f.url} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.url} alt={`Foto ${i + 1} del pedido`} className="h-full w-full object-cover" loading="lazy" />
            </a>
          ) : (
            <div key={f.id} className="flex aspect-square items-center justify-center rounded-lg text-xs"
              style={{ background: 'var(--color-bg-2)', color: 'var(--color-text-sub)' }}>
              Foto no disponible
            </div>
          ))}
        </div>
      )}
      <ul className="space-y-1 text-sm">
        {historialParaTienda(s, s.comentarios).map((l, i) => <li key={i}>{l}</li>)}
      </ul>
    </div>
  );
}
