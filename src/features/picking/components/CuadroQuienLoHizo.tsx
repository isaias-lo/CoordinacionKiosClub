'use client';

// «¿Quién lo hizo?» en la Planilla: se elige a la persona ahí mismo y el cambio llega a la tarjeta
// de Picking, a la etiqueta y a Bodega. Mockup aprobado el 02/12/2026 (fila 4).
//
// ── UN DATO POR TIENDA + CUENTA + DÍA, NO POR MOVIMIENTO ──────────────────────────────────────
//
// El cuadro de antes corregía UN movimiento (`planilla_movimientos`) y elegía solo entre los dueños
// de cuenta, así que un apoyo no se podía poner y la etiqueta seguía diciendo otra cosa. Este guarda
// el MISMO dato que la tarjeta de Picking (`/api/planilla-nombre`): vale para todo lo de esa cuenta
// en esa tienda ese día. Medido en noviembre: de 1.123 combinaciones día + tienda + cuenta, 404
// tuvieron dos o más secciones y NINGUNA dos personas, así que un dato por combinación alcanza. Y
// `planilla_movimientos` no tiene ninguna corrección desde octubre: no queda nada a medias.
//
// ── SALVO QUE LA CUENTA HAYA TENIDO VARIAS TANDAS EN LA TIENDA (11/12/2026) ──────────────────
//
// En diciembre sí hubo dos personas con una cuenta en una tienda: 66OSO el 08/12 y 65POF el 10/12.
// En los dos, cada persona tuvo su propia tanda, y en Odoo una tanda se le asigna entera a una
// persona. Entonces, cuando la cuenta tuvo otra tanda en la tienda, el cuadro guarda SOLO para la
// tanda de la celda tocada, sin preguntar nada: el alcance lo da la tanda. Con una sola tanda sigue
// valiendo para todo lo de la cuenta en la tienda, como antes. Ver `planilla/nombrePorTanda.ts`.
//
// ── NADA CAMBIA SIN GUARDAR ───────────────────────────────────────────────────────────────────
//
// Tocar a alguien solo lo marca; Guardar escribe. Cambiar quién lo hizo mueve sus métricas, y el
// pie lo dice ANTES de guardar, igual que decía el cuadro de antes (`correccionPicker.ts`).

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePersonasDisponibles } from '../ajustes/PersonasContext';
import {
  claveDeNombre, esDuenoDe, filtrarPersonas, nombreEnEtiqueta, nombreLimpio, opcionesDeCuenta,
  personaDeEtiqueta, type Elegible,
} from '../ajustes/personasPicking';
import { frasesDeOtrasTandas, otrasTandasPorPersona, textoOtrasTiendas, type TandaDeTarjeta }
  from '../planilla/nombreDePicking';
import { PersonaNueva } from './SelectorPersona';

/** La celda que se tocó. */
export interface PedidoQuien {
  /** El día de la Planilla. */
  fecha: string;
  esHoy: boolean;
  cod: string;
  /** La cuenta de Odoo cruda: es la llave de la tarjeta, junto con la tienda. */
  cuenta: string;
  /** «Aseo», o la etiqueta de un extra («Cheaf»). */
  titulo: string;
  registros: number;
  /** El nombre que muestra hoy la celda. */
  actual: string;
  /** La tanda de Odoo del movimiento, si pasó por una. */
  tanda?: string;
  /** La cuenta tuvo otra tanda en esta tienda ese día: se guarda solo para la de esta celda. */
  variasTandas?: boolean;
}

const SIN_LISTA: Elegible[] = [];
const SIN_TANDAS: readonly TandaDeTarjeta[] = [];

export function CuadroQuienLoHizo({ pedido, otrasTiendas, tandas = SIN_TANDAS, onCerrar, onGuardado }: {
  pedido: PedidoQuien;
  /** Por persona (`claveDeNombre`), en qué otras tiendas usó esta cuenta ese día. */
  otrasTiendas: ReadonlyMap<string, readonly string[]>;
  /** Las tandas de esta cuenta en esta tienda ese día, con quién figura en cada una. */
  tandas?: readonly TandaDeTarjeta[];
  onCerrar: () => void;
  /** Se guardó (aunque sea a medias): la Planilla tiene que volver a leer el día. */
  onGuardado: () => void;
}) {
  const ctx = usePersonasDisponibles();
  const lista = ctx?.lista ?? SIN_LISTA;
  // La lista se pide de nuevo cada vez que se abre el cuadro. La pantalla la traía UNA vez, al
  // abrirse, y lo agregado después en otra pestaña o en otro equipo no aparecía hasta recargar: el
  // 04/12/2026 Geraldine Guerra ya era apoyo de «control interno» y el cuadro no la mostraba.
  const recargar = ctx?.recargar;
  const [abiertoEn] = useState(() => Date.now());
  useEffect(() => { void recargar?.(); }, [recargar]);
  const alDia = (ctx?.cargadaEn ?? 0) >= abiertoEn;
  const listo = ctx?.estado === 'listo';
  const { cod, cuenta, fecha, esHoy } = pedido;
  const claveActual = claveDeNombre(pedido.actual);
  // Con otra tanda de la cuenta en la tienda, vale solo para la tanda de esta celda.
  const tandaElegida = pedido.variasTandas && pedido.tanda ? pedido.tanda : null;
  const deEstaTanda = tandaElegida ? tandas.find(t => t.tanda === tandaElegida) ?? null : null;
  const pistasDeTanda = useMemo(
    () => (tandaElegida ? otrasTandasPorPersona(tandas, tandaElegida) : new Map<string, string[]>()),
    [tandas, tandaElegida]);
  const otrasTandas = tandaElegida ? frasesDeOtrasTandas(tandas, tandaElegida) : [];

  const [elegida, setElegida] = useState<Elegible | null>(() => personaDeEtiqueta(pedido.actual, lista));
  const [busca, setBusca] = useState('');
  const [verTodas, setVerTodas] = useState(false);
  const [nueva, setNueva] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buscaRef = useRef<HTMLInputElement>(null);

  // Escape cierra. Un cuadro del que solo se sale con el mouse deja atrapado a quien usa teclado.
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [onCerrar]);
  // Se abre para buscar a alguien: el cursor va al buscador. Con `autoFocus` no, por lo mismo que en
  // el selector de Picking.
  useEffect(() => { if (!nueva) buscaRef.current?.focus(); }, [nueva]);

  const { dueno, usan } = useMemo(() => opcionesDeCuenta(cuenta, ctx?.vinculos ?? [], lista), [cuenta, ctx?.vinculos, lista]);
  const resultados = useMemo(() => filtrarPersonas(busca, lista).slice(0, 12), [busca, lista]);
  // Quien muestra hoy la celda, y quien se acaba de elegir buscando, van arriba aunque todavía no
  // estén entre los que usan la cuenta: si no, la marca ✓ quedaría en alguien que no se ve.
  const ademas = useMemo(() => {
    const ya = new Set([dueno?.clave, ...usan.map(u => u.clave)]);
    const out: Elegible[] = [];
    for (const p of [personaDeEtiqueta(pedido.actual, lista), elegida]) {
      if (p && !ya.has(p.clave)) { ya.add(p.clave); out.push(p); }
    }
    return out;
  }, [dueno, usan, pedido.actual, lista, elegida]);
  const puedeGuardar = !!elegida && elegida.clave !== claveActual && !guardando;

  const guardar = async () => {
    if (!elegida) return;
    setGuardando(true);
    setError(null);
    try {
      const r = await fetch('/api/planilla-nombre', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // Con tanda y una sola: la tarjeta y su tanda. Con varias: solo la tanda (`soloTanda`).
        body: JSON.stringify({ fecha, cod, cuenta, etiqueta: nombreEnEtiqueta(elegida),
                               ...(pedido.tanda ? { tanda: pedido.tanda, soloTanda: !!tandaElegida } : {}) }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) { setError(j?.error ?? 'No se pudo guardar. Vuelve a intentarlo.'); return; }
      // El sistema aprende quién usó esta cuenta, para ofrecerla arriba la próxima vez. El dueño ya
      // se sabe. Si falla no pasa nada: el nombre ya quedó.
      if (!esDuenoDe(cuenta, elegida.clave, lista)) {
        void ctx?.hacer({ accion: 'usar', cuenta, persona: elegida.clave, dia: fecha });
      }
      onGuardado();
      // Si los pallets no se renombraron, el cuadro queda abierto con el aviso: Guardar de nuevo lo
      // completa, y cerrar sin leerlo dejaría la etiqueta con el nombre viejo sin que nadie lo sepa.
      if (j.aviso) setError(String(j.aviso)); else onCerrar();
    } catch {
      setError('No se pudo guardar. Revisa la conexión y vuelve a intentarlo.');
    } finally {
      setGuardando(false);
    }
  };

  const opcion = (p: Elegible, dueno = false) => {
    const sel = elegida?.clave === p.clave;
    // Primero las otras tandas de ESTA tienda («hoy con esta cuenta en Hogar 1»), después las otras tiendas.
    const pista = textoOtrasTiendas([...(pistasDeTanda.get(p.clave) ?? []), ...(otrasTiendas.get(p.clave) ?? [])],
                                    p.clave === claveActual, esHoy);
    return (
      <button key={p.clave} type="button" role="option" aria-selected={sel} onClick={() => setElegida(p)}
              style={{ ...OPCION, ...(sel ? OPCION_SEL : null) }}>
        <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: sel ? 700 : 600 }}>
            {p.nombre}{p.apoyo && <span className="pk-apoyo-tag">APOYO</span>}
          </span>
          {pista && <span style={{ fontSize: 11.5, color: sel ? '#475569' : '#64748B' }}>{pista}</span>}
        </span>
        {dueno && <span style={{ marginLeft: 'auto', fontSize: 12, color: '#64748B' }}>dueño</span>}
        {sel && <span aria-hidden="true" style={{ marginLeft: dueno ? 8 : 'auto', color: '#2B4BC8', fontWeight: 700 }}>✓</span>}
      </button>
    );
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={`Quién hizo ${cod} ${pedido.titulo}`}
         style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center',
                  justifyContent: 'center', padding: 16 }}>
      {/* El fondo es un BOTÓN y no un div con onClick: así se alcanza con el teclado y los lectores
          de pantalla dicen qué hace. */}
      <button type="button" onClick={onCerrar} aria-label="Cerrar sin cambiar nada"
              style={{ position: 'absolute', inset: 0, border: 'none', cursor: 'default',
                       background: 'rgba(15,23,42,0.45)' }} />
      <div style={PANEL}>
        <div>
          <div style={{ fontSize: 14.5, fontWeight: 800, color: '#0F172A' }}>
            {cod} · {pedido.titulo} · {pedido.registros} registros
          </div>
          <div style={{ fontSize: 12, color: '#475569' }}>
            Cuenta {cuenta}{nueva ? ''
              : tandaElegida ? ` · tanda ${tandaElegida}`
              : ` · vale para todo lo de esta cuenta en ${cod} ${esHoy ? 'hoy' : 'ese día'}`}
          </div>
        </div>

        {nueva ? (
          <PersonaNueva texto={busca} lista={lista} areas={ctx?.areas}
            nota={`Queda en Ajustes y como persona de la cuenta ${cuenta}: la próxima vez aparece arriba.`}
            onVolver={() => setNueva(false)}
            onUsar={p => { setElegida(p); setNueva(false); }}
            onAgregar={async (nombre, apoyo, area) => {
              if (!ctx) return 'La lista de personas no está disponible.';
              const e = await ctx.hacer({ accion: 'agregar', nombre, apoyo, area });
              if (e) return e;
              const limpio = nombreLimpio(nombre);
              setElegida({ clave: claveDeNombre(limpio), nombre: limpio, apoyo, area, duenoDe: [], id: null });
              setNueva(false);
              return null;
            }} />
        ) : (
          <>
            <label htmlFor="pk-quien-busca" className="pk-oculto">Buscar o escribir un nombre</label>
            <input id="pk-quien-busca" ref={buscaRef} value={busca} placeholder="Buscar o escribir un nombre…"
                   onChange={e => { setBusca(e.target.value); setVerTodas(false); }} style={BUSCA} />
            <div role="listbox" aria-label="Personas" style={{ display: 'flex', flexDirection: 'column', gap: 4,
                                                               maxHeight: 320, overflowY: 'auto' }}>
              {!busca.trim() && !verTodas ? (
                <>
                  <div style={GRUPO}>USAN ESTA CUENTA</div>
                  {dueno && opcion(dueno, true)}
                  {ademas.map(p => opcion(p))}
                  {usan.map(p => opcion(p))}
                  {!dueno && usan.length === 0 && ademas.length === 0 && (
                    <div style={{ fontSize: 12.5, color: '#64748B', padding: '2px 2px 4px' }}>
                      Nadie todavía. Búscalo o agrégalo.
                    </div>
                  )}
                </>
              ) : (
                <>
                  {resultados.map(p => opcion(p, p.duenoDe.length > 0 && esDuenoDe(cuenta, p.clave, lista)))}
                  {resultados.length === 0 && (
                    <div style={{ fontSize: 12.5, color: '#64748B', padding: '2px 2px 4px' }}>Nadie con ese nombre.</div>
                  )}
                </>
              )}
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              {!busca.trim() && !verTodas && (
                <button type="button" onClick={() => setVerTodas(true)} style={ENLACE}>Ver todas las personas</button>
              )}
              {/* Agregar escribe en la lista: sin la lista cargada no hay dónde. */}
              {listo && <button type="button" onClick={() => setNueva(true)} style={ENLACE}>+ Agregar a alguien nuevo</button>}
              {listo && (
                <span style={{ marginLeft: 'auto', alignSelf: 'center', fontSize: 11.5, color: '#64748B' }}>
                  {alDia ? 'lista actualizada recién' : 'actualizando la lista…'}
                </span>
              )}
            </div>
            {ctx?.estado === 'error' && (
              <div role="status" style={{ padding: '10px 12px', background: '#FFFBEB', border: '1px solid #F0C36B',
                                         borderRadius: 9, display: 'flex', flexDirection: 'column', gap: 8,
                                         fontSize: 12.5, color: '#6B3D05' }}>
                <div>No se pudo traer la lista de personas. Por ahora solo está el dueño de la cuenta: los apoyos no se ven.</div>
                <button type="button" onClick={() => void recargar?.()}
                        style={{ alignSelf: 'flex-start', minHeight: 34, padding: '0 12px', font: 'inherit', fontSize: 13,
                                 fontWeight: 700, border: '1.5px solid #B45309', borderRadius: 8, background: '#FFFFFF',
                                 color: '#92400E', cursor: 'pointer' }}>
                  Reintentar
                </button>
              </div>
            )}
            {ctx?.estado === 'cargando' && (
              <div style={{ fontSize: 12, color: '#64748B' }}>Cargando la lista de personas…</div>
            )}
            {(!ctx || ctx.estado === 'faltaSql') && (
              <div style={{ fontSize: 12, color: '#92400E' }}>
                La lista de apoyos no está disponible: por ahora solo están los dueños de cuenta.
              </div>
            )}
          </>
        )}

        <div style={{ borderTop: '1px solid #EEF0F3', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {tandaElegida ? (
            <div style={{ fontSize: 12.5, color: '#26304F', lineHeight: 1.5 }}>
              Vale para la tanda de {deEstaTanda?.titulo || pedido.titulo}: cambian su <strong>etiqueta</strong> y{' '}
              <strong>Bodega</strong>, y sus {deEstaTanda?.registros ?? pedido.registros} registros pasan a contar
              para {elegida?.nombre ?? 'quien elijas'}.{otrasTandas.map(f => ` ${f}`).join('')}
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: '#26304F', lineHeight: 1.5 }}>
              Al guardar cambia también la <strong>etiqueta</strong> y <strong>Bodega</strong> de {cod}. El tiempo y
              los registros pasan a contar para quien elijas.
            </div>
          )}
          {error && <div role="alert" style={{ fontSize: 12.5, color: '#B91C1C' }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" onClick={onCerrar} style={BTN_CANCELAR}>Cancelar</button>
            <button type="button" onClick={() => void guardar()} disabled={!puedeGuardar}
                    style={{ ...BTN_GUARDAR, opacity: puedeGuardar ? 1 : 0.5, cursor: puedeGuardar ? 'pointer' : 'default' }}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Los valores son los del mockup aprobado (fila 4).
const PANEL = { position: 'relative', background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 12,
                boxShadow: '0 14px 34px rgba(15,23,42,.18)', padding: 14, width: 440, maxWidth: '100%',
                display: 'flex', flexDirection: 'column', gap: 10 } as const;
const BUSCA = { minHeight: 40, boxSizing: 'border-box', padding: '0 12px', font: 'inherit', fontSize: 14,
                border: '1.5px solid #CBD5E1', borderRadius: 9 } as const;
const GRUPO = { fontSize: 10.5, fontWeight: 700, letterSpacing: '.08em', color: '#64748B' } as const;
const OPCION = { minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, padding: '4px 10px', font: 'inherit',
                 textAlign: 'left', border: '1px solid #E2E8F0', borderRadius: 9, background: '#FFFFFF',
                 color: '#0F172A', cursor: 'pointer' } as const;
const OPCION_SEL = { border: '2px solid #2B4BC8', background: '#EEF2FF' } as const;
const ENLACE = { minHeight: 32, padding: 0, font: 'inherit', fontSize: 13, fontWeight: 600, border: 0,
                 background: 'transparent', color: '#2B4BC8', cursor: 'pointer' } as const;
const BTN_CANCELAR = { minHeight: 38, padding: '0 14px', font: 'inherit', fontSize: 13.5, fontWeight: 700,
                       border: '1px solid #CBD5E1', borderRadius: 8, background: '#FFFFFF', color: '#334155',
                       cursor: 'pointer' } as const;
const BTN_GUARDAR = { minHeight: 38, padding: '0 14px', font: 'inherit', fontSize: 13.5, fontWeight: 700, border: 0,
                      borderRadius: 8, background: '#1E40AF', color: '#FFFFFF' } as const;
