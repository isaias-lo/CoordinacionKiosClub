'use client';

import { useEffect, useRef, useState } from 'react';
import { MAX_RESULTADOS, TIENDAS_COMO_BOTONES, buscarTiendas } from './utils/buscarTienda';
import type { TiendaMant } from './tipos';
import { estiloCampo } from './ui';

const ELEGIDA = { borde: 'var(--uni-pallet)', fondo: 'var(--uni-pallet-suave)', letra: 'var(--uni-pallet)' } as const;

/**
 * Elegir la tienda escribiendo. Mockup aprobado «7 · Nueva solicitud: buscar la tienda»
 * (09/12/2026). Reemplaza al `<select>`: con 70 lugares, Jesús tenía que bajar por la lista entera
 * para llegar a Luis Pasteur, sin poder escribir «LP».
 *
 * - Con pocas tiendas (un supervisor tiene 1 a 3) no hay nada que buscar: se ven todas como botones.
 * - Con más, un buscador por código, nombre o iniciales (ver `buscarTienda.ts`). Enter elige la primera.
 * - Elegida, queda a la vista con «Cambiar», para que no se confunda con una búsqueda a medias.
 */
export function SelectorTienda(
  { id, etiqueta, tiendas, valor, alElegir }:
  { id: string; etiqueta: string; tiendas: TiendaMant[]; valor: string; alElegir: (codigo: string) => void },
) {
  const [texto, setTexto] = useState('');
  const [enfocar, setEnfocar] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const elegida = tiendas.find(t => t.codigo === valor) ?? null;
  const conBotones = tiendas.length <= TIENDAS_COMO_BOTONES;
  const encontradas = buscarTiendas(tiendas, texto);
  const hayTexto = texto.trim() !== '';
  const idAyuda = `${id}-ayuda`;

  // «Cambiar» vuelve al buscador con el cursor puesto: se tocó para escribir otra.
  useEffect(() => {
    if (enfocar && !elegida) { campo.current?.focus(); setEnfocar(false); }
  }, [enfocar, elegida]);

  const elegir = (codigo: string) => { setTexto(''); alElegir(codigo); };

  if (elegida) {
    return (
      <div className="space-y-2">
        <p className="font-semibold">{etiqueta}</p>
        <div className="flex min-h-[52px] items-center justify-between gap-3 rounded-xl px-3 py-2"
          style={{ border: `2px solid ${ELEGIDA.borde}`, background: ELEGIDA.fondo }}>
          <p className="flex min-w-0 flex-wrap items-center gap-2" aria-live="polite">
            <span className="font-bold" style={{ color: ELEGIDA.letra }}>{elegida.nombre}</span>
            <Codigo codigo={elegida.codigo} />
          </p>
          {tiendas.length > 1 && (
            <button type="button" onClick={() => { alElegir(''); setEnfocar(!conBotones); }}
              className="min-h-[40px] shrink-0 rounded-lg px-3 text-sm font-semibold"
              style={{ background: 'var(--color-card)', color: ELEGIDA.letra, border: `1px solid ${ELEGIDA.borde}` }}>
              Cambiar
            </button>
          )}
        </div>
      </div>
    );
  }

  if (conBotones) {
    return (
      <div className="space-y-2" role="group" aria-labelledby={`${id}-titulo`}>
        <p id={`${id}-titulo`} className="font-semibold">{etiqueta}</p>
        {tiendas.length === 0 ? (
          <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Todavía no hay tiendas cargadas.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {tiendas.map(t => (
              <button key={t.codigo} type="button" onClick={() => elegir(t.codigo)}
                className="flex min-h-[52px] flex-col justify-center rounded-xl px-3 py-1.5 text-left font-semibold"
                style={{ ...estiloCampo, border: '1px solid var(--color-border-2)' }}>
                <span>{t.nombre}</span>
                <span className="text-xs font-medium" style={{ color: 'var(--color-text-sub)' }}>{t.codigo}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block font-semibold">{etiqueta}</label>
      <div className="relative">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--color-text-sub)' }}>
          <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          ref={campo} id={id} type="search" autoComplete="off" value={texto} aria-describedby={idAyuda}
          onChange={e => setTexto(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); if (encontradas[0]) elegir(encontradas[0].codigo); }
          }}
          placeholder="Nombre o código, ej.: LP"
          className="w-full min-h-[48px] rounded-xl pl-10 pr-3 text-base" style={estiloCampo}
        />
      </div>
      <p id={idAyuda} className="text-xs" style={{ color: 'var(--color-text-sub)' }} aria-live="polite">
        {!hayTexto
          ? 'Busca por código (LP → Luis Pasteur), por nombre o por iniciales. Da lo mismo la tilde o la Ñ.'
          : encontradas.length > 0
            ? `${encontradas.length} ${encontradas.length === 1 ? 'tienda encontrada' : 'tiendas encontradas'}. Toca la que buscas.`
            : ''}
      </p>

      {encontradas.length > 0 && (
        <ul aria-label="Tiendas encontradas" className="overflow-hidden rounded-xl"
          style={{ border: '1px solid var(--color-border-2)' }}>
          {encontradas.slice(0, MAX_RESULTADOS).map((t, i) => (
            <li key={t.codigo} style={{ borderTop: i === 0 ? 'none' : '1px solid var(--color-border)' }}>
              <button type="button" onClick={() => elegir(t.codigo)}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 px-3 py-1.5 text-left"
                style={{ background: i === 0 ? 'var(--color-bg-2)' : 'var(--color-card)', color: 'var(--color-text)' }}>
                <span className="font-semibold">{t.nombre}</span>
                <Codigo codigo={t.codigo} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {encontradas.length > MAX_RESULTADOS && (
        <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
          Y {encontradas.length - MAX_RESULTADOS} más: sigue escribiendo para acotar.
        </p>
      )}
      {hayTexto && encontradas.length === 0 && (
        <p role="status" className="rounded-lg px-3 py-2.5 text-sm font-semibold"
          style={{ background: 'var(--est-aviso-suave)', color: 'var(--est-aviso)' }}>
          Ninguna tienda con «{texto.trim()}». Prueba con el código o con otra parte del nombre.
        </p>
      )}
    </div>
  );
}

function Codigo({ codigo }: { codigo: string }) {
  return (
    <span className="shrink-0 rounded-md px-2 py-0.5 text-xs font-bold" style={{ background: 'var(--color-bg-3)', color: 'var(--color-text-2)' }}>
      {codigo}
    </span>
  );
}
