'use client';

import { Minus, Plus } from 'lucide-react';
import { piezaDesdeCampos, textoPieza, type CamposPieza } from './utils/piezas';
import { estiloCampo } from './ui';

/**
 * Las medidas de una pieza del taller: alto × ancho en centímetros, cantidad, ganchos y «no tengo
 * la medida». Mockup aprobado «4 · Nueva solicitud con medidas».
 *
 * Las medidas se escriben como texto y se leen con `piezaDesdeCampos`: un `type="number"` descartaba
 * la coma en Bodega (353,7 → 3537). `inputMode="numeric"` igual abre el teclado de números.
 */
export function CamposPiezaForm(
  { valor, cambiar, idBase, compacto = false, permiteSinMedida = true }:
  {
    valor: CamposPieza; cambiar: (c: CamposPieza) => void; idBase: string; compacto?: boolean;
    /** Al anotar la medida que faltaba, «no la tengo» no es una opción. */
    permiteSinMedida?: boolean;
  },
) {
  const r = piezaDesdeCampos(valor);
  const bien = r.ok && !r.pieza.sinMedida;
  const resumen = !r.ok
    ? `Falta ${r.falta}.`
    : r.pieza.sinMedida
      ? 'Sin medida: Mantención te la va a preguntar antes de fabricar.'
      : `El taller fabricará: ${textoPieza({ ...r.pieza, altoCm: r.pieza.altoCm ?? null, anchoCm: r.pieza.anchoCm ?? null })}.`;
  const set = (c: Partial<CamposPieza>) => cambiar({ ...valor, ...c });
  const campo = 'w-full min-h-[44px] rounded-xl px-3 text-base disabled:opacity-50';

  return (
    <fieldset className="space-y-3 rounded-xl p-3" style={{ border: '2px solid var(--color-primary)' }}>
      <legend className="px-1 font-semibold" style={{ color: 'var(--color-primary)' }}>Medidas para el taller</legend>
      {!compacto && (
        <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
          Mide el espacio donde va la pieza. En centímetros, sin decimales.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor={`${idBase}-alto`} className="text-sm font-semibold">Alto (cm)</label>
          <input id={`${idBase}-alto`} inputMode="numeric" autoComplete="off" value={valor.alto}
            disabled={valor.sinMedida} onChange={e => set({ alto: e.target.value })} placeholder="128"
            className={campo} style={estiloCampo} />
        </div>
        <div>
          <label htmlFor={`${idBase}-ancho`} className="text-sm font-semibold">Ancho (cm)</label>
          <input id={`${idBase}-ancho`} inputMode="numeric" autoComplete="off" value={valor.ancho}
            disabled={valor.sinMedida} onChange={e => set({ ancho: e.target.value })} placeholder="82"
            className={campo} style={estiloCampo} />
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span id={`${idBase}-cant`} className="block text-sm font-semibold">Cantidad</span>
          <div role="group" aria-labelledby={`${idBase}-cant`} className="mt-1 flex items-center gap-1">
            <button type="button" aria-label="Una pieza menos" onClick={() => set({ cantidad: Math.max(1, valor.cantidad - 1) })}
              className="flex h-11 w-11 items-center justify-center rounded-xl" style={estiloCampo}>
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span aria-live="polite" className="w-10 text-center text-lg font-bold tabular-nums">{valor.cantidad}</span>
            <button type="button" aria-label="Una pieza más" onClick={() => set({ cantidad: Math.min(50, valor.cantidad + 1) })}
              className="flex h-11 w-11 items-center justify-center rounded-xl" style={estiloCampo}>
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="min-w-[8rem] flex-1">
          <label htmlFor={`${idBase}-ganchos`} className="text-sm font-semibold">
            Ganchos <span className="font-normal" style={{ color: 'var(--color-text-sub)' }}>(opcional)</span>
          </label>
          <input id={`${idBase}-ganchos`} inputMode="numeric" autoComplete="off" value={valor.ganchos}
            onChange={e => set({ ganchos: e.target.value })} placeholder="0"
            className={campo} style={estiloCampo} />
        </div>
      </div>
      {permiteSinMedida && (
        <label className="flex min-h-[44px] items-center gap-3 text-sm">
          <input type="checkbox" checked={valor.sinMedida} onChange={e => set({ sinMedida: e.target.checked })}
            className="h-5 w-5" />
          <span>No tengo la medida: que Mantención me la pregunte</span>
        </label>
      )}
      <p role="status" className="rounded-lg px-3 py-2 text-sm font-semibold"
        style={bien
          ? { background: 'var(--est-ok-suave)', color: 'var(--est-ok)' }
          : { background: 'var(--est-aviso-suave)', color: 'var(--est-aviso)' }}>
        {resumen}
      </p>
    </fieldset>
  );
}
