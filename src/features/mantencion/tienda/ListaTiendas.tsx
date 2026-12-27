'use client';

import { ChevronRight, Search } from 'lucide-react';
import { contar } from '../utils/plural';
import { filtrarFilas, type FilaTienda } from '../utils/pedidoTienda';
import { estiloCampo } from '../ui';

/** Desde cuántas tiendas aparece el buscador: con 2 o 3 se ven todas de una vez. */
const BUSCADOR_DESDE = 4;

const BARRA: Record<FilaTienda['tono'], string> = {
  pregunta: 'var(--est-aviso)',
  abiertas: 'var(--uni-pallet)',
  nada: 'var(--color-border)',
};

/**
 * La lista de tiendas de quien pide arreglos, con buscador (tablero 17). Primero las que tienen una
 * pregunta de Mantención esperando: ver `filasDeTiendas`.
 */
export function ListaTiendas(
  { filas, busqueda, alBuscar, alElegir, todas }:
  { filas: FilaTienda[]; busqueda: string; alBuscar: (q: string) => void; alElegir: (codigo: string) => void; todas: boolean },
) {
  const visibles = filtrarFilas(filas, busqueda);
  const q = busqueda.trim();
  return (
    <section aria-labelledby="tus-tiendas" className="space-y-3">
      <h2 id="tus-tiendas" className="sr-only">{todas ? 'Tiendas' : 'Tus tiendas'}</h2>
      {filas.length >= BUSCADOR_DESDE && (
        <label className="relative block">
          <span className="sr-only">Buscar tienda</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" aria-hidden="true"
            style={{ color: 'var(--color-text-sub)' }} />
          <input type="search" value={busqueda} onChange={e => alBuscar(e.target.value)} placeholder="Buscar tienda"
            autoComplete="off" className="w-full min-h-[48px] rounded-xl pl-9 pr-3 text-base" style={estiloCampo} />
        </label>
      )}
      <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
        {q ? `${contar(visibles.length, 'tienda')} con «${q}»` : 'Primero las que tienen algo que responder.'}
      </p>
      {visibles.length === 0 ? (
        <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
          {todas ? 'Ninguna tienda se llama así.' : 'Ninguna de tus tiendas se llama así.'}
        </p>
      ) : (
        <ul className="space-y-2">
          {visibles.map(f => (
            <li key={f.codigo}>
              <button type="button" onClick={() => alElegir(f.codigo)}
                className="flex w-full min-h-[60px] items-center gap-3 rounded-xl py-2.5 pl-3 pr-2 text-left"
                style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)', borderLeft: `6px solid ${BARRA[f.tono]}`, color: 'var(--color-text)' }}>
                <span className="w-14 shrink-0 text-sm font-bold" style={{ color: 'var(--color-text-sub)' }}>{f.codigo}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{f.nombre}</span>
                  <span className="block text-sm" style={{ color: f.tono === 'pregunta' ? 'var(--est-aviso)' : 'var(--color-text-sub)' }}>
                    {f.nota}
                  </span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" style={{ color: 'var(--color-text-sub)' }} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
