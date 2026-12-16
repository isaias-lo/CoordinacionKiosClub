'use client';

// Conductor, pioneta 1 y pioneta 2 de un camión, para el día (16 dic 2026). Lo usan «Camiones de
// hoy» en Flota y la ventana que se abre desde la tarjeta del camión en Despacho. La regla de qué
// es obligatorio y el guardado viven en `utils/tripulacion.ts`.
//
// Se escribe o se elige del catálogo de Personal. Se acepta un nombre que no está: los choferes de
// las empresas externas cambian, y trabar el cierre porque alguien no está en el catálogo dejaría
// el camión sin poder salir. Se guarda al soltar el campo o al elegir de la lista, no en cada
// tecla: cada guardado viaja a los otros equipos.

import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { OBLIGATORIOS, NOMBRE_CAMPO, faltantes, textoFaltan, type CampoTripulacion, type Tripulacion } from '../utils/tripulacion';

export interface CatalogoPersonal { conductores: string[]; pionetas: string[] }

/** Los dos catálogos de Personal, una vez por pantalla. */
export function useCatalogoPersonal(): CatalogoPersonal {
  const [cat, setCat] = useState<CatalogoPersonal>({ conductores: [], pionetas: [] });
  useEffect(() => {
    let vivo = true;
    Promise.all([
      fetch('/api/conductores').then(r => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ conductores?: { nombre: string }[] } | null>,
      fetch('/api/pionetas').then(r => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ data?: { nombre: string }[] } | null>,
    ]).then(([c, p]) => {
      if (!vivo) return;
      const nombres = (xs?: { nombre: string }[]) => [...new Set((xs ?? []).map(x => x.nombre).filter(Boolean))];
      setCat({ conductores: nombres(c?.conductores), pionetas: nombres(p?.data) });
    });
    return () => { vivo = false; };
  }, []);
  return cat;
}

function CampoPersona({ etiqueta, valor, opciones, obligatorio, onGuardar, autoFocus }: {
  etiqueta: string; valor: string; opciones: string[]; obligatorio: boolean;
  onGuardar: (v: string) => void; autoFocus?: boolean;
}) {
  const id = useId();
  const [texto, setTexto] = useState(valor);
  // Lo que llega de otro equipo reemplaza lo escrito, salvo mientras se está escribiendo.
  const [editando, setEditando] = useState(false);
  useEffect(() => { if (!editando) setTexto(valor); }, [valor, editando]);
  const guardar = (v: string) => { if (v.trim() !== valor.trim()) onGuardar(v.trim()); };
  const falta = obligatorio && !texto.trim();
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className={`text-rotulo font-bold uppercase ${falta ? 'text-amber-700' : 'text-kmuted'}`}>
        {etiqueta}{obligatorio ? ' *' : ''}
      </span>
      <input
        list={id} value={texto} autoFocus={autoFocus}
        placeholder={obligatorio ? 'Obligatorio' : 'Opcional'}
        onFocus={() => setEditando(true)}
        onChange={e => {
          setTexto(e.target.value);
          // Elegido de la lista: se guarda de una, sin esperar a que se suelte el campo.
          if (opciones.includes(e.target.value)) guardar(e.target.value);
        }}
        onBlur={() => { setEditando(false); guardar(texto); }}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        className={`h-11 px-3 rounded-[10px] text-cuerpo bg-white min-w-0 outline-none focus:ring-2 focus:ring-knavy/30 ${
          falta ? 'border-[1.5px] border-dashed border-amber-400' : 'border border-black/[0.15]'}`}
      />
      <datalist id={id}>{opciones.map(o => <option key={o} value={o} />)}</datalist>
    </label>
  );
}

/** Los tres campos en una fila (se apilan si no caben). */
export function TripulacionCampos({ valor, catalogo, onCambio, autoFocus }: {
  valor: Tripulacion | undefined;
  catalogo: CatalogoPersonal;
  onCambio: (campo: CampoTripulacion, v: string) => void;
  autoFocus?: boolean;
}) {
  const campos: CampoTripulacion[] = ['ch', 'p1', 'p2'];
  return (
    <div className="grid gap-2 grid-cols-1 sm:grid-cols-3">
      {campos.map((c, i) => (
        <CampoPersona key={c}
          etiqueta={NOMBRE_CAMPO[c][0].toUpperCase() + NOMBRE_CAMPO[c].slice(1)}
          valor={valor?.[c] ?? ''}
          opciones={c === 'ch' ? catalogo.conductores : catalogo.pionetas}
          obligatorio={OBLIGATORIOS.includes(c)}
          onGuardar={v => onCambio(c, v)}
          autoFocus={autoFocus && i === 0}
        />
      ))}
    </div>
  );
}

/** La ventana que se abre desde la tarjeta del camión en Despacho. */
export function TripulacionEditor({ patente, valor, catalogo, onCambio, onCerrar }: {
  patente: string;
  valor: Tripulacion | undefined;
  catalogo: CatalogoPersonal;
  onCambio: (campo: CampoTripulacion, v: string) => void;
  onCerrar: () => void;
}) {
  // Soltar el campo enfocado ANTES de cerrar: es lo que guarda lo escrito (ver CampoPersona).
  const cerrar = () => { (document.activeElement as HTMLElement | null)?.blur?.(); onCerrar(); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { (document.activeElement as HTMLElement | null)?.blur?.(); onCerrar(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onCerrar]);
  const falta = textoFaltan(faltantes(valor));
  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center sm:p-4" style={{ background: 'rgba(0,0,0,0.45)' }}
      onClick={cerrar}>
      <div role="dialog" aria-modal="true" aria-label={`Conductor y pionetas de ${patente}`}
        onClick={e => e.stopPropagation()}
        className="bg-white w-full sm:max-w-[640px] shadow-xl rounded-t-[18px] sm:rounded-[16px] p-5 flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="font-mono font-bold text-[20px] text-ktext">{patente}</div>
            <div className={`text-apoyo mt-0.5 ${falta ? 'text-amber-700 font-semibold' : 'text-kmuted'}`}>
              {falta ? `${falta}. Se puede cerrar igual; si queda sin completar, mañana sale el aviso.` : 'Completo.'}
            </div>
          </div>
          <button type="button" onClick={cerrar} aria-label="Cerrar"
            className="w-10 h-10 rounded-full flex items-center justify-center text-kmuted hover:text-ktext bg-black/[0.04] flex-shrink-0">✕</button>
        </div>
        <TripulacionCampos valor={valor} catalogo={catalogo} onCambio={onCambio} autoFocus />
        <button type="button" onClick={cerrar}
          className="self-end min-h-[44px] px-5 rounded-[12px] bg-knavy text-white font-bold text-apoyo">Listo</button>
      </div>
    </div>,
    document.body,
  );
}
