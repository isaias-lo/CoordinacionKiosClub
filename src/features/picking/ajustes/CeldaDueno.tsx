'use client';

// La celda de UNA sección —Seco o Congelados— en la fila de una cuenta, en Ajustes › Pickers y
// apoyos. Maqueta v3 aprobada el 23/12/2026 (notas A, B y D): la persona se ELIGE de la lista, con
// «vale desde», y al abrirla se ve el historial. Las reglas están en `duenosPorSeccion.ts`; esto
// solo las muestra y manda el cambio.

import { useEffect, useRef, useState } from 'react';
import { filtrarPersonas, opcionesDeCuenta, type Elegible, type VinculoCuenta } from './personasPicking';
import {
  VENTANA_DIAS, correrDia, diaCorto, esDesdeSiempre, valeDesdePorDefecto,
  type CeldaDueno, type SeccionDueno, type TramoDueno,
} from './duenosPorSeccion';

const NOMBRE: Record<SeccionDueno, string> = { seco: 'Seco', congelados: 'Congelados' };

/** Lo elegido en el panel: una persona (su clave), la sección vacía (`''`), o nada todavía (`null`). */
type Eleccion = string | null;

export function CeldaSeccion({ cuenta, seccion, celda, otra, tramos, lista, vinculos, hoy, hora, onGuardar }: {
  /** La cuenta de Odoo, como la lista de Ajustes («Pickers 8»). */
  cuenta: string;
  seccion: SeccionDueno;
  celda: CeldaDueno;
  /** Quién arma la OTRA sección hoy: es a quien usa esta si queda vacía. */
  otra: string;
  tramos: readonly TramoDueno[];
  lista: readonly Elegible[];
  vinculos: readonly VinculoCuenta[];
  /** `YYYY-MM-DD` y la hora local: de acá sale la opción marcada de «vale desde». */
  hoy: string;
  hora: number;
  /** Guarda el cambio. Devuelve el motivo en palabras si falló, o `null`. */
  onGuardar: (persona: string, desde: string) => Promise<string | null>;
}) {
  const [abierto, setAbierto] = useState(false);
  const [busca, setBusca] = useState('');
  const [verTodas, setVerTodas] = useState(false);
  const [eleccion, setEleccion] = useState<Eleccion>(null);
  const [desde, setDesde] = useState(() => valeDesdePorDefecto(hoy, hora));
  const [otraFecha, setOtraFecha] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verHistorial, setVerHistorial] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  // El panel va FIJO junto a la celda: la tabla de Ajustes está dentro de un contenedor con scroll,
  // que recortaría un panel absoluto. Por lo mismo se cierra al hacer scroll o cambiar el tamaño.
  const [pos, setPos] = useState<{ top: number; left: number; maxH: number } | null>(null);
  const idBase = `dueno-${seccion}-${cuenta.replace(/\s+/g, '-').toLowerCase()}`;

  const abrir = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (r) {
      const ancho = 320;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - ancho - 8));
      const top = r.bottom + 4;
      setPos({ top, left, maxH: Math.max(240, window.innerHeight - top - 12) });
    }
    setAbierto(true);
  };

  const cerrar = () => {
    setAbierto(false); setBusca(''); setVerTodas(false); setEleccion(null); setError(null);
    setOtraFecha(false); setVerHistorial(false); setDesde(valeDesdePorDefecto(hoy, hora));
  };

  // Escape y un toque afuera cierran, como el selector de las tarjetas (`SelectorPersona`).
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar(); };
    const afuera = (e: MouseEvent | TouchEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) cerrar();
    };
    // Un scroll DENTRO del panel (su lista) no lo cierra; uno de la página o de la tabla, sí.
    const alMover = (e: Event) => {
      if (caja.current && e.target instanceof Node && caja.current.contains(e.target)) return;
      cerrar();
    };
    document.addEventListener('keydown', tecla);
    document.addEventListener('mousedown', afuera);
    document.addEventListener('touchstart', afuera);
    window.addEventListener('scroll', alMover, true);
    window.addEventListener('resize', alMover);
    return () => {
      document.removeEventListener('keydown', tecla);
      document.removeEventListener('mousedown', afuera);
      document.removeEventListener('touchstart', afuera);
      window.removeEventListener('scroll', alMover, true);
      window.removeEventListener('resize', alMover);
    };
    // `cerrar` solo usa setters y valores de esta misma celda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  useEffect(() => { if (abierto) buscaRef.current?.focus(); }, [abierto]);

  const { actual, vigente, antes, proximo } = celda;
  const nombre = NOMBRE[seccion];
  const { dueno, usan } = opcionesDeCuenta(cuenta, vinculos, lista);
  const conocidos = [dueno, ...usan].filter((e): e is Elegible => !!e);
  const resultados = filtrarPersonas(busca, lista).slice(0, 12);

  const guardar = async () => {
    if (eleccion === null) return;
    const persona = eleccion === '' ? '' : (lista.find(e => e.clave === eleccion)?.nombre ?? '');
    setGuardando(true);
    const e = await onGuardar(persona, desde);
    setGuardando(false);
    if (e) { setError(e); return; }
    cerrar();
  };

  const opcion = (p: Elegible, nota?: string) => (
    <button key={p.clave} type="button" role="option" aria-selected={eleccion === p.clave}
      className={`pk-sel-op${eleccion === p.clave ? ' on' : ''}`} onClick={() => setEleccion(p.clave)}>
      <span className="nm">{p.nombre}</span>
      {p.apoyo && <span className="pk-apoyo-tag">APOYO</span>}
      {nota && <span className="nota">{nota}</span>}
      {eleccion === p.clave && <span className="ok" aria-hidden="true">✓</span>}
    </button>
  );

  // Lo que se ve en la celda cerrada. «igual» es una cuenta que nunca se configuró por sección: un
  // solo dueño para las dos, que se muestra en Seco.
  const boton = actual.via === 'otra'
    ? <span className="pk-dueno-vacia">+ Elegir para {nombre}<small>vacía: usa a {actual.persona}</small></span>
    : actual.via === 'cuenta' && seccion === 'congelados' && actual.persona
      ? <span className="pk-dueno-igual">igual: {actual.persona}</span>
      : actual.persona
        ? <span className="pk-dueno-persona">{actual.persona}<span className="flecha" aria-hidden="true">▾</span></span>
        : <span className="pk-dueno-vacia">+ Elegir para {nombre}<small>sin asignar</small></span>;

  const opcionesDia: Array<[string, string]> = [[hoy, `Hoy ${diaCorto(hoy)}`], [correrDia(hoy, 1), `Mañana ${diaCorto(correrDia(hoy, 1))}`]];

  return (
    <div className="pk-dueno" ref={caja}>
      <button type="button" ref={btnRef} className="pk-dueno-btn" aria-expanded={abierto} aria-haspopup="dialog"
        aria-label={`${nombre} de ${cuenta}: ${actual.persona || 'sin asignar'}. Cambiar`}
        onClick={() => (abierto ? cerrar() : abrir())}>
        {boton}
      </button>
      {vigente && !esDesdeSiempre(vigente) && (
        <span className="pk-dueno-desde">desde el {diaCorto(vigente.desde)}{antes ? ` · antes ${antes}` : ''}</span>
      )}
      {proximo && (
        <span className="pk-dueno-prox">desde el {diaCorto(proximo.desde)}: {proximo.persona || `vacía (usa a ${otra || 'la otra sección'})`}</span>
      )}

      {abierto && (
        <div className="pk-sel-panel pk-dueno-panel" role="dialog" aria-label={`Quién arma ${nombre} con ${cuenta}`}
          style={pos ? { position: 'fixed', top: pos.top, left: pos.left, right: 'auto', maxHeight: pos.maxH } : undefined}>
          <div className="pk-dueno-cab"><b>Elegir persona</b><span>{nombre} · {cuenta}</span></div>
          <label className="pk-oculto" htmlFor={`${idBase}-busca`}>Buscar persona</label>
          <input id={`${idBase}-busca`} ref={buscaRef} className="pk-sel-busca" value={busca}
            placeholder="Buscar persona…" onChange={e => { setBusca(e.target.value); setVerTodas(false); }} />
          <div role="listbox" aria-label="Personas" className="pk-sel-lista">
            {!busca.trim() && !verTodas ? (
              <>
                <div className="pk-sel-grupo">USAN ESTA CUENTA</div>
                {conocidos.map(p => opcion(p, p === dueno ? 'dueño de siempre' : undefined))}
                {conocidos.length === 0 && <div className="pk-sub" style={{ padding: '4px 8px' }}>Nadie todavía.</div>}
                <button type="button" className="pk-sel-link" onClick={() => setVerTodas(true)}>Ver todas las personas</button>
              </>
            ) : (
              <>
                {resultados.map(p => opcion(p, p.duenoDe.length ? undefined : p.area ?? undefined))}
                {resultados.length === 0 && <div className="pk-sub" style={{ padding: '4px 8px' }}>Nadie con ese nombre.</div>}
              </>
            )}
            <div className="pk-sel-grupo">SIN PERSONA</div>
            <button type="button" role="option" aria-selected={eleccion === ''}
              className={`pk-sel-op${eleccion === '' ? ' on' : ''}`} onClick={() => setEleccion('')}>
              <span className="nm">Dejar vacía</span>
              <span className="nota">{otra ? `usa a ${otra}` : 'usa a la otra sección'}</span>
              {eleccion === '' && <span className="ok" aria-hidden="true">✓</span>}
            </button>
          </div>

          <div className="pk-dueno-dia">
            <span className="lbl" id={`${idBase}-dia`}>Vale desde</span>
            <div className="pk-dueno-opts" role="group" aria-labelledby={`${idBase}-dia`}>
              {opcionesDia.map(([d, texto]) => (
                <button key={d} type="button" aria-pressed={!otraFecha && desde === d}
                  className={!otraFecha && desde === d ? 'on' : ''} onClick={() => { setOtraFecha(false); setDesde(d); }}>{texto}</button>
              ))}
              <button type="button" aria-pressed={otraFecha} className={otraFecha ? 'on' : ''} onClick={() => setOtraFecha(true)}>Otra fecha</button>
            </div>
            {otraFecha && (
              <>
                <label className="pk-oculto" htmlFor={`${idBase}-fecha`}>Fecha desde la que vale</label>
                <input id={`${idBase}-fecha`} type="date" className="pk-sel-busca" value={desde}
                  min={correrDia(hoy, -VENTANA_DIAS)} max={correrDia(hoy, VENTANA_DIAS)}
                  onChange={e => { if (e.target.value) setDesde(e.target.value); }} />
              </>
            )}
            <p>Lo armado y lo registrado antes de esa fecha no cambia.</p>
          </div>

          {error && <div className="pk-sel-aviso" role="alert">{error}</div>}

          {tramos.length > 0 && (
            <div className="pk-dueno-hist">
              <button type="button" className="pk-sel-link" aria-expanded={verHistorial} onClick={() => setVerHistorial(v => !v)}>
                {verHistorial ? 'Ocultar historial' : `Ver historial (${tramos.length})`}
              </button>
              {verHistorial && (
                <ol>
                  {tramos.map((t, i) => (
                    <li key={`${t.desde ?? 'siempre'}-${i}`}>
                      <span className="cuando">{t.desde ? `desde el ${diaCorto(t.desde)}` : 'desde siempre'}{t.hasta ? ` hasta el ${diaCorto(t.hasta)}` : ''}</span>
                      <span className="quien">{t.vacia ? 'vacía · usa a la otra sección' : t.persona}</span>
                      {t.creadoPor && t.desde && <span className="por">{t.creadoPor}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          <div className="pk-dueno-pie">
            <button type="button" className="pk-btn" onClick={cerrar}>Cancelar</button>
            <button type="button" className="pk-btn pri" disabled={eleccion === null || guardando} onClick={() => void guardar()}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
