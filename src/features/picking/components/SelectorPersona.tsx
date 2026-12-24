'use client';

// «Nombre del picker» se ELIGE de la lista en vez de escribirse. Mockup aprobado el 02/12/2026
// (fila 3): arriba el dueño de la cuenta y quienes la usan, un buscador, y «+ Persona nueva» ahí
// mismo, sin ir a Ajustes. La etiqueta sale siempre igual —«Manuel Castillo (Apoyo)»— porque la
// arma `nombreEnEtiqueta` y no la mano: el 01/12 la misma persona quedó escrita de tres formas.
//
// Sin la lista —el SQL no se corrió, o la API no respondió— se muestra el campo de texto de antes
// (`respaldo`): Picking no puede quedarse sin poder nombrar una tarjeta.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePersonasDisponibles } from '../ajustes/PersonasContext';
import {
  AREAS_SIN_TABLA, claveDeNombre, esDuenoDe, filtrarPersonas, nombreEnEtiqueta, nombreLimpio, opcionesDeCuenta,
  personaDeEtiqueta, validarPersonaNueva, type AreaApoyo, type Elegible,
} from '../ajustes/personasPicking';
import { todayISO } from '../picking-utils';
import type { SeccionDueno } from '../ajustes/duenosPorSeccion';

export function SelectorPersona({ cuenta, valor, onCambio, respaldo, grande = false, seccion }: {
  /** La cuenta de Odoo de la tarjeta (`group.key`). */
  cuenta: string;
  /** Lo que dice hoy la etiqueta. */
  valor: string;
  /** Guarda el nombre de la etiqueta: el mismo camino que el campo de texto de antes. */
  onCambio: (texto: string) => void;
  /** El campo de texto de antes, para cuando no hay lista. */
  respaldo: ReactNode;
  /** La tarjeta del handheld usa letra y toques más grandes. */
  grande?: boolean;
  /** La sección de la pestaña: arriba se ofrece a quien arma ESA sección con la cuenta, no al dueño
   *  de siempre. Sin ella, el dueño de siempre. Ver `ajustes/duenosPorSeccion.ts`. */
  seccion?: SeccionDueno;
}) {
  const ctx = usePersonasDisponibles();
  const [abierto, setAbierto] = useState(false);
  const [busca, setBusca] = useState('');
  const [verTodas, setVerTodas] = useState(false);
  const [nueva, setNueva] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const buscaRef = useRef<HTMLInputElement>(null);

  // Escape y un toque afuera cierran. Un panel del que solo se sale eligiendo deja atrapado al
  // que lo abrió por error.
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false); };
    const afuera = (e: MouseEvent | TouchEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('keydown', tecla);
    document.addEventListener('mousedown', afuera);
    document.addEventListener('touchstart', afuera);
    return () => {
      document.removeEventListener('keydown', tecla);
      document.removeEventListener('mousedown', afuera);
      document.removeEventListener('touchstart', afuera);
    };
  }, [abierto]);

  // Al abrir, el cursor va al buscador: se abre para buscar a alguien. Con `autoFocus` el foco
  // saltaría también al montar la tarjeta, que no es lo que se pidió.
  useEffect(() => { if (abierto && !nueva) buscaRef.current?.focus(); }, [abierto, nueva]);

  // Al abrir, la lista se pide de nuevo: lo agregado en otra pestaña o en otro equipo tiene que
  // aparecer sin recargar la página. Ver `CuadroQuienLoHizo`.
  const recargar = ctx?.recargar;
  useEffect(() => { if (abierto) void recargar?.(); }, [abierto, recargar]);

  const lista = ctx?.lista;
  const actual = useMemo(() => (lista ? personaDeEtiqueta(valor, lista) : null), [valor, lista]);
  if (!ctx || ctx.estado !== 'listo' || !lista) return <>{respaldo}</>;

  const { dueno: deSiempre, usan: usanTodos } = opcionesDeCuenta(cuenta, ctx.vinculos, lista);
  const deLaSeccion = seccion ? personaDeEtiqueta(ctx.duenoDe(cuenta, seccion, todayISO()).persona, lista) : null;
  const dueno = deLaSeccion ?? deSiempre;
  const usan = dueno ? usanTodos.filter(p => p.clave !== dueno.clave) : usanTodos;
  const resultados = filtrarPersonas(busca, lista).slice(0, 12);

  const cerrar = () => { setAbierto(false); setBusca(''); setVerTodas(false); setNueva(false); };
  const elegir = (p: { nombre: string; apoyo: boolean; clave: string }) => {
    onCambio(nombreEnEtiqueta(p));
    // El sistema aprende quién usó esta cuenta, para ofrecerla arriba la próxima vez. El dueño
    // ya se sabe. Si falla no pasa nada: el nombre ya quedó en la etiqueta.
    if (!esDuenoDe(cuenta, p.clave, lista) && p.clave !== dueno?.clave) {
      void ctx.hacer({ accion: 'usar', cuenta, persona: p.clave, dia: todayISO() });
    }
    cerrar();
  };

  const opcion = (p: Elegible, nota?: string) => (
    <button key={p.clave} type="button" role="option" aria-selected={actual?.clave === p.clave}
      className={`pk-sel-op${actual?.clave === p.clave ? ' on' : ''}`} onClick={() => elegir(p)}>
      <span className="nm">{p.nombre}</span>
      {p.apoyo && <span className="pk-apoyo-tag">APOYO</span>}
      {nota && <span className="nota">{nota}</span>}
      {actual?.clave === p.clave && <span className="ok" aria-hidden="true">✓</span>}
    </button>
  );

  return (
    <div className={`pk-sel${grande ? ' grande' : ''}`} ref={caja}>
      <button type="button" className="pk-sel-btn" aria-expanded={abierto} aria-haspopup="dialog"
        onClick={() => (abierto ? cerrar() : setAbierto(true))}>
        {/* Sin nombre —una cuenta sin dueño, como Mario Patiño— no se muestra la cuenta como si
            fuera una persona: se pide elegir, y se avisa qué saldría en la etiqueta si no. */}
        {valor
          ? <span className="nm">{actual?.nombre ?? valor}</span>
          : <span className="nm vacio">Elegir quién…</span>}
        {actual?.apoyo && <span className="pk-apoyo-tag">APOYO</span>}
        {valor && !actual && <span className="pk-sub">escrito a mano</span>}
        {!valor && <span className="pk-sub">si no, sale «{cuenta}»</span>}
        <span className="flecha" aria-hidden="true">▾</span>
      </button>
      {abierto && (
        <div className="pk-sel-panel" role="dialog" aria-label={`Quién usó la cuenta ${cuenta}`}>
          {nueva ? (
            <PersonaNueva texto={busca} lista={lista} areas={ctx?.areas} onVolver={() => setNueva(false)}
              onUsar={elegir}
              onAgregar={async (nombre, apoyo, area) => {
                const e = await ctx.hacer({ accion: 'agregar', nombre, apoyo, area });
                if (e) return e;
                const limpio = nombreLimpio(nombre);
                elegir({ nombre: limpio, apoyo, clave: claveDeNombre(limpio) });
                return null;
              }} />
          ) : (
            <>
              <label className="pk-oculto" htmlFor={`sel-${cuenta}`}>Buscar persona</label>
              <input id={`sel-${cuenta}`} ref={buscaRef} className="pk-sel-busca" value={busca}
                placeholder="Buscar persona…" onChange={e => { setBusca(e.target.value); setVerTodas(false); }} />
              <div role="listbox" aria-label="Personas" className="pk-sel-lista">
                {!busca.trim() && !verTodas ? (
                  <>
                    <div className="pk-sel-grupo">USAN ESTA CUENTA</div>
                    {dueno && opcion(dueno, 'dueño')}
                    {usan.map(p => opcion(p))}
                    {!dueno && usan.length === 0 && <div className="pk-sub" style={{ padding: '4px 8px' }}>Nadie todavía.</div>}
                    <button type="button" className="pk-sel-link" onClick={() => setVerTodas(true)}>Ver todas las personas</button>
                  </>
                ) : (
                  <>
                    {resultados.map(p => opcion(p, p.duenoDe.length ? undefined : p.area ?? undefined))}
                    {resultados.length === 0 && <div className="pk-sub" style={{ padding: '4px 8px' }}>Nadie con ese nombre.</div>}
                  </>
                )}
              </div>
              <button type="button" className="pk-sel-nueva" onClick={() => setNueva(true)}>+ Persona nueva</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Agregar a alguien ahí mismo. Antes revisa que no esté con otra grafía. Lo usa también el cuadro
 * «¿Quién lo hizo?» de la Planilla, con su propia nota al pie.
 */
export function PersonaNueva({ texto, lista, onVolver, onUsar, onAgregar, areas = AREAS_SIN_TABLA,
                               nota = 'Queda en Ajustes › Pickers y apoyos para la próxima vez.' }: {
  texto: string;
  lista: readonly Elegible[];
  onVolver: () => void;
  onUsar: (p: Elegible) => void;
  onAgregar: (nombre: string, apoyo: boolean, area: AreaApoyo | null) => Promise<string | null>;
  /** Las áreas de la base (19/12/2026); sin la lista, las de siempre. */
  areas?: readonly string[];
  /** Lo que se le dice debajo de los botones: dónde queda la persona nueva. */
  nota?: string;
}) {
  const [nombre, setNombre] = useState(texto);
  const [apoyo, setApoyo] = useState(true);
  const [area, setArea] = useState<AreaApoyo | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const v = nombre.trim() ? validarPersonaNueva(nombre, lista) : null;
  const nombreRef = useRef<HTMLInputElement>(null);
  useEffect(() => { nombreRef.current?.focus(); }, []);

  return (
    <div className="pk-sel-alta">
      <label htmlFor="sel-nuevo-nombre" className="pk-sel-grupo">PERSONA NUEVA</label>
      <input id="sel-nuevo-nombre" ref={nombreRef} className="pk-sel-busca" value={nombre}
        placeholder="Nombre y apellido" onChange={e => { setNombre(e.target.value); setError(null); }} />
      {v && !v.ok && v.igual && (
        <div className="pk-sel-aviso">
          Ya está en la lista.
          <button type="button" className="pk-sel-op" onClick={() => onUsar(v.igual as Elegible)}>
            <span className="nm">Usar a {v.igual.nombre}</span>
            {v.igual.apoyo && <span className="pk-apoyo-tag">APOYO</span>}
          </button>
        </div>
      )}
      {v && !v.ok && !v.igual && <div className="pk-sel-aviso">{v.motivo}</div>}
      {v?.ok && v.parecidas.length > 0 && (
        <div className="pk-sel-aviso">¿Es {v.parecidas.map(p => p.nombre).join(' o ')}? Si es otra persona, agrégala igual.</div>
      )}
      <div className="pk-sel-tipo" role="radiogroup" aria-label="De dónde viene">
        <button type="button" role="radio" aria-checked={!apoyo} onClick={() => setApoyo(false)}>Es del equipo</button>
        <button type="button" role="radio" aria-checked={apoyo} onClick={() => setApoyo(true)}>Es apoyo de otra área</button>
      </div>
      {apoyo && (
        <>
          <label htmlFor="sel-nuevo-area" className="pk-oculto">Área</label>
          <select id="sel-nuevo-area" className="pk-sel-busca" value={area} onChange={e => setArea(e.target.value as AreaApoyo | '')}>
            <option value="">Área (se puede completar después)</option>
            {areas.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </>
      )}
      {error && <div className="pk-sub" role="alert" style={{ color: '#B42318' }}>{error}</div>}
      <div className="pk-sel-acciones">
        <button type="button" className="pk-btn" onClick={onVolver}>Volver</button>
        <button type="button" className="pk-btn pri" disabled={!v?.ok || guardando}
          onClick={async () => {
            setGuardando(true);
            const e = await onAgregar(nombre, apoyo, apoyo ? area || null : null);
            setGuardando(false);
            setError(e);
          }}>
          {guardando ? 'Guardando…' : 'Agregar y elegir'}
        </button>
      </div>
      <div className="pk-sub">{nota}</div>
    </div>
  );
}
