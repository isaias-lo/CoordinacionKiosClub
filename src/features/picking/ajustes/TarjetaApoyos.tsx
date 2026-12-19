'use client';

// La tarjeta «Apoyos de otras áreas» de Ajustes › Pickers y apoyos: la gente que viene a ayudar con
// una pistola prestada. Mockup aprobado el 02/12/2026 (fila 2). Desde el 17/12/2026 cada uno tiene un
// lápiz para corregir su nombre ahí mismo (sección 13 del mockup): ver `validarRenombre`. Desde el
// 19/12/2026 (mockup «Apoyos por área», aprobado) la lista va agrupada por área y el selector del
// formulario permite crear un área nueva: ver `areasApoyo.ts`.

import { useEffect, useMemo, useRef, useState } from 'react';
import { InlineConfirm } from '../components/InlineConfirm';
import {
  nombreEnEtiqueta, textoCorregido, textoLoAnotado, ultimoUsoDe, validarPersonaNueva, validarRenombre,
  type AreaApoyo, type Elegible, type VinculoCuenta,
} from './personasPicking';
import { agruparPorArea, validarAreaNueva } from './areasApoyo';

/** El valor de la opción «+ Nueva área…» del selector: no es un área. */
const NUEVA_AREA = '__nueva__';
import type { ResultadoRenombre } from './usePersonasPicking';

/** Lo que se está corrigiendo: a quién, lo escrito y cuánto de lo ya anotado lleva su nombre. */
interface Edicion {
  p: Elegible;
  texto: string;
  conteo: ResultadoRenombre | null;
}

/** «2026-12-01» → «01/12». */
const diaCorto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function TarjetaApoyos({ lista, vinculos, areas, areasEditables, onCrearArea, onQuitarArea,
                                onAgregar, onArea, onQuitar, onRenombrar }: {
  /** Todos los elegibles: dueños y personas sin cuenta. Ver `elegibles`. */
  lista: Elegible[];
  vinculos: VinculoCuenta[];
  /** Las áreas en orden (`areas_apoyo`). */
  areas: readonly string[];
  /** `false` hasta correr el SQL de las áreas: no se ofrece crear ni quitar. */
  areasEditables: boolean;
  onCrearArea: (nombre: string) => Promise<string | null>;
  onQuitarArea: (nombre: string) => Promise<string | null>;
  onAgregar: (nombre: string, area: AreaApoyo | null) => Promise<string | null>;
  onArea: (id: number, area: AreaApoyo | null) => Promise<string | null>;
  onQuitar: (id: number) => Promise<string | null>;
  /** Corrige el nombre y lo ya anotado con él; con `simular`, solo cuenta. */
  onRenombrar: (id: number, nombre: string, simular?: boolean) => Promise<ResultadoRenombre>;
}) {
  const [nombre, setNombre] = useState('');
  const [area, setArea] = useState<AreaApoyo | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [quitando, setQuitando] = useState<Elegible | null>(null);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [errorEdicion, setErrorEdicion] = useState<string | null>(null);
  const [guardandoNombre, setGuardandoNombre] = useState(false);
  const [hecho, setHecho] = useState<{ nombre: string; tarjetas: number; pallets: number } | null>(null);
  // Crear un área desde el selector del formulario (mockup «Apoyos por área», 19/12/2026).
  const [creandoArea, setCreandoArea] = useState(false);
  const [nombreArea, setNombreArea] = useState('');
  const [errorArea, setErrorArea] = useState<string | null>(null);
  const [guardandoArea, setGuardandoArea] = useState(false);
  const vArea = useMemo(() => (nombreArea.trim() ? validarAreaNueva(nombreArea, areas) : null), [nombreArea, areas]);
  const crearArea = async () => {
    if (!vArea?.ok || guardandoArea) return;
    setGuardandoArea(true);
    const e = await onCrearArea(vArea.nombre);
    setGuardandoArea(false);
    if (e) { setErrorArea(e); return; }
    // Queda elegida para la persona que se estaba agregando.
    setArea(vArea.nombre);
    setCreandoArea(false);
    setNombreArea('');
  };
  // El foco va al campo al abrir la corrección: se apretó el lápiz para escribir ahí.
  const campoEdicion = useRef<HTMLInputElement>(null);
  const claveEditando = edicion?.p.clave;
  useEffect(() => { if (claveEditando) campoEdicion.current?.focus(); }, [claveEditando]);
  // Mientras se escribe, el mismo aviso que al agregar: «ya está en la lista», «¿es …?».
  const vEdicion = useMemo(() => (edicion ? validarRenombre(edicion.texto, edicion.p, lista) : null), [edicion, lista]);

  // Al abrir se cuenta cuánto de lo ya anotado lleva ese nombre: es lo que se corrige al guardar.
  const abrirEdicion = async (p: Elegible) => {
    setEdicion({ p, texto: p.nombre, conteo: null });
    setErrorEdicion(null);
    setHecho(null);
    const r = await onRenombrar(p.id as number, p.nombre, true);
    setEdicion(e => (e && e.p.clave === p.clave ? { ...e, conteo: r.error ? null : r } : e));
  };

  const guardarNombre = async () => {
    if (!edicion || !vEdicion?.ok || guardandoNombre) return;
    setGuardandoNombre(true);
    const r = await onRenombrar(edicion.p.id as number, edicion.texto);
    setGuardandoNombre(false);
    if (r.error) { setErrorEdicion(r.error); return; }
    setHecho({ nombre: vEdicion.nombre, tarjetas: r.tarjetas, pallets: r.pallets });
    setEdicion(null);
  };
  const apoyos = useMemo(() => lista.filter(e => e.apoyo && e.id !== null), [lista]);
  const grupos = useMemo(() => agruparPorArea(apoyos, areas), [apoyos, areas]);
  // La validación corre mientras se escribe: el aviso de «ya está» llega antes de apretar el botón.
  const v = useMemo(() => (nombre.trim() ? validarPersonaNueva(nombre, lista) : null), [nombre, lista]);

  const agregar = async () => {
    if (!v?.ok) return;
    setGuardando(true);
    const e = await onAgregar(nombre, area || null);
    setGuardando(false);
    setError(e);
    if (!e) { setNombre(''); setArea(''); }
  };

  return (
    <div className="pk-card pk-apoyos">
      <div className="pk-apoyos-t">
        <span className="pk-card-t" style={{ padding: 0, border: 0 }}>Apoyos de otras áreas</span>
        <span className="pk-sub">Personas que vienen a ayudar con una pistola prestada. Salen con «(Apoyo)» en la
          etiqueta, Bodega, la Planilla y la hoja impresa.</span>
      </div>
      <div className="pk-apoyos-form">
        <div>
          <label htmlFor="apoyo-nombre">NOMBRE</label>
          <span className="pk-field">
            <input id="apoyo-nombre" value={nombre} placeholder="Nombre y apellido"
              onChange={e => { setNombre(e.target.value); setError(null); }}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void agregar(); } }} />
          </span>
        </div>
        <div>
          <label htmlFor="apoyo-area">ÁREA</label>
          <span className="pk-field">
            <select id="apoyo-area" value={area} onChange={e => {
              if (e.target.value === NUEVA_AREA) { setCreandoArea(true); setErrorArea(null); return; }
              setArea(e.target.value as AreaApoyo | '');
            }}>
              <option value="">Sin área</option>
              {areas.map(a => <option key={a} value={a}>{a}</option>)}
              {areasEditables && <option value={NUEVA_AREA}>+ Nueva área…</option>}
            </select>
          </span>
        </div>
      </div>
      {creandoArea && (
        <div className="pk-apoyos-nueva">
          <label htmlFor="apoyo-area-nueva">NOMBRE DEL ÁREA NUEVA</label>
          <span className="pk-field">
            <input id="apoyo-area-nueva" value={nombreArea} autoFocus
              onChange={e => { setNombreArea(e.target.value); setErrorArea(null); }}
              onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); void crearArea(); }
                if (e.key === 'Escape') { e.preventDefault(); setCreandoArea(false); }
              }} />
          </span>
          {vArea && !vArea.ok && <div className="pk-aviso-apoyo" role="status">{vArea.motivo}</div>}
          <div className="pk-editar-btns">
            <button type="button" className="pk-btn pri" onClick={() => void crearArea()} disabled={!vArea?.ok || guardandoArea}>
              {guardandoArea ? 'Creando…' : 'Crear área'}
            </button>
            <button type="button" className="pk-btn" onClick={() => { setCreandoArea(false); setNombreArea(''); }}>Cancelar</button>
          </div>
          {errorArea && <div className="pk-sub" role="alert" style={{ color: '#B42318' }}>{errorArea}</div>}
        </div>
      )}
      {v && !v.ok && <div className="pk-aviso-apoyo" role="status">{v.motivo}</div>}
      {v?.ok && v.parecidas.length > 0 && (
        <div className="pk-aviso-apoyo" role="status">
          ¿Es {v.parecidas.map(p => p.nombre).join(' o ')}? Si es otra persona, agrégala igual.
        </div>
      )}
      <div>
        <button type="button" className="pk-btn pri" onClick={() => void agregar()} disabled={!v?.ok || guardando}>
          {guardando ? 'Guardando…' : 'Agregar apoyo'}
        </button>
      </div>
      {error && <div className="pk-sub" role="alert" style={{ color: '#B42318' }}>{error}</div>}

      {hecho && (
        <div className="pk-hecho" role="status">
          ✓ Ahora es <b>{hecho.nombre}</b>. {textoCorregido(hecho.tarjetas, hecho.pallets)}
        </div>
      )}

      {apoyos.length === 0 ? (
        <div className="pk-sub">Todavía no hay apoyos en la lista.</div>
      ) : (
        <ul className="pk-apoyos-lista" aria-label="Apoyos por área">
          {grupos.flatMap(g => [
            <li key={`area:${g.area ?? ''}`} className={`pk-apoyos-grupo${g.area === null ? ' sin' : ''}`}>
              <span className="nom">{g.area ?? 'Sin área'}</span>
              <span className="cuenta">{g.personas.length}</span>
              <span className="pk-sp" />
              {g.area !== null && g.personas.length === 0 && areasEditables && (
                <button type="button" className="pk-btn" onClick={async () => setError(await onQuitarArea(g.area as string))}>
                  Quitar área
                </button>
              )}
            </li>,
            ...(g.personas.length === 0
              ? [<li key={`vacia:${g.area ?? ''}`} className="pk-apoyos-vacio">
                  Nadie todavía. Para mover a alguien acá, cambia su área en la lista.</li>]
              : g.personas.map(p => {
            const ultimo = ultimoUsoDe(p.clave, vinculos);
            if (edicion?.p.clave === p.clave) {
              const motivo = vEdicion && !vEdicion.ok && vEdicion.motivo !== 'Es el mismo nombre.' ? vEdicion.motivo : null;
              return (
                <li key={p.clave} className="pk-editar">
                  <label htmlFor="apoyo-renombrar">NOMBRE DE «{p.nombre}»</label>
                  <span className="pk-field">
                    <input id="apoyo-renombrar" ref={campoEdicion} value={edicion.texto}
                      onChange={e => { setEdicion({ ...edicion, texto: e.target.value }); setErrorEdicion(null); }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') { e.preventDefault(); void guardarNombre(); }
                        if (e.key === 'Escape') { e.preventDefault(); setEdicion(null); }
                      }} />
                  </span>
                  {motivo && <div className="pk-aviso-apoyo" role="status">{motivo}</div>}
                  {vEdicion?.ok && vEdicion.parecidas.length > 0 && (
                    <div className="pk-aviso-apoyo" role="status">
                      ¿Es {vEdicion.parecidas.map(x => x.nombre).join(' o ')}? Si es otra persona, guárdalo igual.
                    </div>
                  )}
                  <span className="pk-sub">{textoLoAnotado(edicion.conteo)}</span>
                  <div className="pk-editar-btns">
                    <button type="button" className="pk-btn pri" onClick={() => void guardarNombre()}
                      disabled={!vEdicion?.ok || guardandoNombre}>
                      {guardandoNombre ? 'Guardando…' : 'Guardar'}
                    </button>
                    <button type="button" className="pk-btn" onClick={() => setEdicion(null)}>Cancelar</button>
                  </div>
                  {errorEdicion && <div className="pk-sub" role="alert" style={{ color: '#B42318' }}>{errorEdicion}</div>}
                </li>
              );
            }
            return (
              <li key={p.clave}>
                <div className="quien">
                  <b>{p.nombre}</b>
                  <span className="pk-mono">{nombreEnEtiqueta(p).toUpperCase()}</span>
                </div>
                <span className={`pk-field${p.area ? '' : ' falta'}`}>
                  <select aria-label={`Área de ${p.nombre}`} value={p.area ?? ''}
                    onChange={async e => setError(await onArea(p.id as number, (e.target.value || null) as AreaApoyo | null))}>
                    <option value="">Elegir área…</option>
                    {areas.map(a => <option key={a} value={a}>{a}</option>)}
                    {/* Un área que ya no está en la lista se sigue mostrando: el selector no puede quedar en blanco. */}
                    {p.area && !areas.includes(p.area) && <option value={p.area}>{p.area}</option>}
                  </select>
                </span>
                <span className="pk-sub" title="El último día en que usó una pistola prestada">
                  {ultimo ? diaCorto(ultimo) : '—'}
                </span>
                <button type="button" className="pk-lapiz" aria-label={`Editar el nombre de ${p.nombre}`}
                  title="Editar el nombre" onClick={() => void abrirEdicion(p)}>✎</button>
                <button type="button" className="pk-x" aria-label={`Quitar a ${p.nombre}`}
                  onClick={() => setQuitando(p)}>✕</button>
              </li>
            );
          })),
          ])}
        </ul>
      )}
      {quitando && (
        <InlineConfirm message={`¿Quitar a ${quitando.nombre} de la lista? Deja de aparecer en las cuentas que usaba.`}
          confirmLabel="Quitar" onCancel={() => setQuitando(null)}
          onConfirm={async () => { const id = quitando.id as number; setQuitando(null); setError(await onQuitar(id)); }} />
      )}
    </div>
  );
}
