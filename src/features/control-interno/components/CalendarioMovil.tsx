'use client';
// El calendario en el teléfono: un día a la vez, con buscador. El porqué y la parte pura, con tests, están en
// `../calendarioMovil.ts`. Este archivo solo dibuja y llama a `onCambiar`: el guardado (con la fusión de lo que
// otro guardó), el «Orden sugerido» y la impresión son los mismos de `CalendarioColumnas`, que lo muestra en
// pantallas de menos de 640 px.

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GripVertical, ListOrdered, MoreHorizontal, Printer, Search } from 'lucide-react';
import { useReordenarTactil } from '@/features/despacho/rutas/utils/useReordenarTactil';
import { ladoDeLinea, moverEnLista } from '@/features/despacho/rutas/utils/reordenarTactil';
import type { CalGrupos, Sugerencia } from '../grupoCalendario';
import {
  agregarAlFinal, barraConElegido, devolverTienda, diaVecino, diasDeLaBarra, diasDeTienda, DIAS_SEMANA,
  GRUPOS_TIENDA, nombreDelDia, quitarTienda, rangoDeDias, textoDiasDeTienda, type GrupoTienda,
} from '../calendarioMovil';

type Zona = GrupoTienda | 'general';
const ZONAS: [Zona, string][] = [['rm', 'RM'], ['costa', 'Costa'], ['fal', 'Regiones'], ['general', 'General']];
const NOMBRE_ZONA: Record<GrupoTienda, string> = { rm: 'RM', costa: 'Costa', fal: 'Regiones' };
/** «Ocultar días sin tiendas», guardado en cada equipo como el «Días» (`cal_visible_count`). */
const CLAVE_OCULTAR = 'cal_ocultar_vacios';
/** Cuánto dura «Deshacer» después de quitar una tienda. */
const DESHACER_MS = 6000;
const conMayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface PropsCalendarioMovil {
  local: CalGrupos;
  readOnly: boolean;
  onCambiar: (nuevo: CalGrupos) => void;
  diasVisibles: number;
  onDiasVisibles: (n: number) => void;
  hayCambios: boolean;
  estadoGuardado: 'idle' | 'saving' | 'success' | 'error';
  textoGuardar: string;
  ultimoGuardado: string | null;
  onGuardar: () => void;
  nombre: (cod: string) => string;
  color: (cod: string) => string;
  codigo: (cod: string) => string;
  buscar: (q: string, grupo: GrupoTienda) => Sugerencia[];
  leyenda: { color: string; texto: string }[];
  onImprimir: () => void;
  /** Solo en el calendario de Abastecimiento, como en el computador. */
  onOrdenSugerido?: (dia: string) => void;
  /** Los avisos de arriba del calendario: «otra persona guardó» y tiendas en la pestaña equivocada. */
  avisos?: React.ReactNode;
  hoy: string;
}

export default function CalendarioMovil(p: PropsCalendarioMovil) {
  const [zona, setZona] = useState<Zona>('rm');
  const [dia, setDia] = useState<string>(() => (DIAS_SEMANA.includes(p.hoy) ? p.hoy : 'LU'));
  const [editando, setEditando] = useState(false);
  const [deshacer, setDeshacer] = useState<{ cod: string; dia: string; grupo: GrupoTienda; idx: number } | null>(null);
  const [hoja, setHoja] = useState<null | 'agregar' | 'buscar' | 'mas'>(null);
  const [q, setQ] = useState('');
  const [resaltar, setResaltar] = useState<string | null>(null);
  const [ocultar, setOcultar] = useState(true);
  const [extra, setExtra] = useState<string | null>(null);
  const timerDeshacer = useRef(0);
  const timerResaltar = useRef(0);

  useEffect(() => {
    try { const v = localStorage.getItem(CLAVE_OCULTAR); if (v !== null) setOcultar(v === '1'); } catch { /* sin almacenamiento: queda prendido */ }
  }, []);
  useEffect(() => () => { window.clearTimeout(timerDeshacer.current); window.clearTimeout(timerResaltar.current); }, []);
  useEffect(() => {
    if (!hoja) return;
    const alEscape = (e: KeyboardEvent) => { if (e.key === 'Escape') setHoja(null); };
    document.addEventListener('keydown', alEscape);
    return () => document.removeEventListener('keydown', alEscape);
  }, [hoja]);

  const base = useMemo(() => diasDeLaBarra(p.local, p.diasVisibles, ocultar), [p.local, p.diasVisibles, ocultar]);
  const barra = extra ? barraConElegido(base, extra) : base;
  const claveBarra = barra.join();
  useEffect(() => { if (barra.length && !barra.includes(dia)) setDia(barra[0]); }, [claveBarra, dia]); // eslint-disable-line react-hooks/exhaustive-deps

  const grupo = zona === 'general' ? null : zona;
  const lista = grupo ? (p.local[dia]?.[grupo] ?? []) : [];
  const puedeEditar = !p.readOnly && !!grupo;
  const cuenta = (d: string) => (zona === 'general'
    ? GRUPOS_TIENDA.reduce((t, g) => t + (p.local[d]?.[g]?.length ?? 0), 0)
    : (p.local[d]?.[zona]?.length ?? 0));

  const t = useReordenarTactil(lista.length, (desde, hasta) => {
    if (!grupo || !p.local[dia]) return;
    const nuevo: CalGrupos = JSON.parse(JSON.stringify(p.local));
    nuevo[dia][grupo] = moverEnLista(nuevo[dia][grupo] ?? [], desde, hasta);
    p.onCambiar(nuevo);
  });
  // Un arrastre con el dedo no cuenta como deslizar de día, aunque se haya movido de lado.
  const arrastro = useRef(false);
  useEffect(() => { if (t.arrastrandoIdx !== null) arrastro.current = true; }, [t.arrastrandoIdx]);
  const toque = useRef<{ x: number; y: number } | null>(null);

  function marcar(cod: string) {
    setResaltar(cod);
    window.clearTimeout(timerResaltar.current);
    timerResaltar.current = window.setTimeout(() => setResaltar(null), 2600);
  }
  useEffect(() => {
    if (!resaltar) return;
    const fila = t.contenedorRef.current?.querySelector<HTMLElement>(`[data-cod="${CSS.escape(resaltar)}"]`);
    fila?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [resaltar, dia, zona]); // eslint-disable-line react-hooks/exhaustive-deps

  function quitar(idx: number) {
    if (!grupo) return;
    const r = quitarTienda(p.local, dia, grupo, idx);
    if (!r.quitada) return;
    p.onCambiar(r.cal);
    setDeshacer({ cod: r.quitada, dia, grupo, idx });
    window.clearTimeout(timerDeshacer.current);
    timerDeshacer.current = window.setTimeout(() => setDeshacer(null), DESHACER_MS);
  }
  function deshacerUltimo() {
    if (!deshacer) return;
    p.onCambiar(devolverTienda(p.local, deshacer.dia, deshacer.grupo, deshacer.idx, deshacer.cod));
    setDeshacer(null);
    window.clearTimeout(timerDeshacer.current);
  }
  // Una tienda de otra zona se agrega en SU zona, como en el computador (`handleAgregar`).
  function agregar(s: Sugerencia) {
    const g = s.grupo as GrupoTienda;
    p.onCambiar(agregarAlFinal(p.local, dia, g, s.cod));
    if (g !== zona) setZona(g);
    setHoja(null); setQ('');
    marcar(s.cod);
  }
  function ir(d: string, g: GrupoTienda, cod: string) {
    setZona(g); setDia(d); setEditando(false); setHoja(null); setQ('');
    setExtra(base.includes(d) ? null : d);
    marcar(cod);
  }
  function elegirDia(d: string) {
    setDia(d);
    if (base.includes(d)) setExtra(null);
  }
  function cambiarOcultar(v: boolean) {
    setOcultar(v);
    try { localStorage.setItem(CLAVE_OCULTAR, v ? '1' : '0'); } catch { /* sin almacenamiento: vale para esta vez */ }
  }

  const abajo = !p.readOnly && (p.hayCambios || p.estadoGuardado !== 'idle');
  const resultados = q.trim() ? p.buscar(q, grupo ?? 'rm') : [];

  return (
    <div style={{ paddingBottom: abajo || deshacer ? 96 : 12 }}>
      <div style={S.fija}>
        <div style={S.fila}>
          <div role="group" aria-label="Zona" style={S.seg}>
            {ZONAS.map(([z, l]) => (
              <button key={z} type="button" aria-pressed={zona === z} onClick={() => { setZona(z); setEditando(false); }}
                      style={zona === z ? S.segOn : S.segBtn}>{l}</button>
            ))}
          </div>
          <button type="button" aria-label="Buscar en qué días sale una tienda" onClick={() => { setHoja('buscar'); setQ(''); }} style={S.icono}>
            <Search size={18} />
          </button>
          <button type="button" aria-label="Más opciones" onClick={() => setHoja('mas')} style={S.icono}>
            <MoreHorizontal size={20} />
          </button>
        </div>
        <div style={{ ...S.dias, gridTemplateColumns: `repeat(${Math.max(1, barra.length)}, minmax(0, 1fr))` }}>
          {barra.map(d => {
            const n = cuenta(d), on = d === dia;
            return (
              <button key={d} type="button" aria-pressed={on} aria-label={`${nombreDelDia(d)}, ${n} tiendas`}
                      onClick={() => elegirDia(d)} style={on ? S.diaOn : n ? S.dia : S.diaVacio}>
                <span>{d}{d === p.hoy && <span aria-hidden="true" style={{ ...S.hoy, background: on ? '#fff' : '#1E40AF' }} />}</span>
                <span style={{ fontSize: 12, fontWeight: 500, color: on ? '#DBEAFE' : '#64748B' }}>{n}</span>
              </button>
            );
          })}
        </div>
        <div style={S.cabeza}>
          <div style={{ minWidth: 0 }}>
            <b style={{ fontSize: 16, color: '#0F172A' }}>{conMayuscula(nombreDelDia(dia))}</b>
            <span style={S.sub}>{grupo ? `${lista.length} ${lista.length === 1 ? 'tienda' : 'tiendas'} · ${NOMBRE_ZONA[grupo]}` : 'todas las zonas · solo mirar'}</span>
          </div>
          {puedeEditar && (
            <button type="button" aria-pressed={editando} onClick={() => setEditando(v => !v)} style={editando ? S.edOn : S.ed}>
              {editando ? 'Listo' : 'Editar'}
            </button>
          )}
        </div>
      </div>

      {p.avisos && <div style={{ padding: '8px 10px 0' }}>{p.avisos}</div>}

      {grupo ? (
        <div ref={t.contenedorRef} style={S.lista}
             onTouchStart={e => { arrastro.current = false; toque.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
             onTouchEnd={e => {
               const ini = toque.current; toque.current = null;
               if (!ini || arrastro.current) return;
               const dx = e.changedTouches[0].clientX - ini.x, dy = e.changedTouches[0].clientY - ini.y;
               if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
               elegirDia(diaVecino(barra, dia, dx < 0 ? 1 : -1));
             }}>
          {lista.length === 0 && (
            <p style={S.vacio}>Sin tiendas este día{puedeEditar ? '. Toca «+ Agregar tienda» para sumar una.' : '.'}</p>
          )}
          {lista.map((cod, i) => {
            const lado = t.destinoIdx === i ? ladoDeLinea(t.arrastrandoIdx, i) : null;
            return (
              <div key={cod} data-idx={i} data-cod={cod}>
                {lado === 'arriba' && <div style={S.linea} />}
                <div onTouchStart={puedeEditar && !editando ? e => t.presionar(e, i) : undefined}
                     onContextMenu={e => e.preventDefault()}
                     style={{ ...S.tienda, borderLeft: `4px solid ${p.color(cod)}`, opacity: t.arrastrandoIdx === i ? 0.4 : 1,
                              background: resaltar === cod ? '#FEF9C3' : '#fff',
                              boxShadow: resaltar === cod ? 'inset 0 0 0 1px #FACC15' : undefined }}>
                  {editando && (
                    <button type="button" aria-label={`Quitar ${p.codigo(cod)} del ${nombreDelDia(dia)}`} onClick={() => quitar(i)} style={S.quitar}>
                      <span aria-hidden="true" style={S.menos}>−</span>
                    </button>
                  )}
                  <span style={S.idx}>{i + 1}</span>
                  <span style={S.cod}>{p.codigo(cod)}</span>
                  <span style={S.nombre}>{p.nombre(cod)}</span>
                  {puedeEditar && !editando && <GripVertical size={16} color="#CBD5E1" aria-hidden="true" style={{ flexShrink: 0 }} />}
                </div>
                {lado === 'abajo' && <div style={S.linea} />}
              </div>
            );
          })}
        </div>
      ) : (
        <div style={S.lista}>
          {GRUPOS_TIENDA.map(g => {
            const delGrupo = p.local[dia]?.[g] ?? [];
            return (
              <div key={g}>
                <div style={S.grupo}>{NOMBRE_ZONA[g]} · {delGrupo.length}</div>
                {delGrupo.map((cod, i) => (
                  <div key={cod} style={{ ...S.tienda, borderLeft: `4px solid ${p.color(cod)}` }}>
                    <span style={S.idx}>{i + 1}</span><span style={S.cod}>{p.codigo(cod)}</span><span style={S.nombre}>{p.nombre(cod)}</span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {puedeEditar && (
        <button type="button" onClick={() => { setHoja('agregar'); setQ(''); }} style={S.agregar}>+ Agregar tienda</button>
      )}
      <p style={S.ayuda}>
        Desliza la lista de lado para cambiar de día.{puedeEditar ? ' Para mover una tienda, mantenla presionada.' : ''}
      </p>

      {(abajo || deshacer) && typeof document !== 'undefined' && createPortal(
        <div style={S.abajo}>
          {deshacer && (
            <div role="status" style={S.snack}>
              <span>Quitaste <b>{p.codigo(deshacer.cod)}</b> del {nombreDelDia(deshacer.dia)}</span>
              <button type="button" onClick={deshacerUltimo} style={S.snackBtn}>Deshacer</button>
            </div>
          )}
          {abajo && (
            <button type="button" onClick={p.onGuardar} disabled={p.estadoGuardado === 'saving'}
                    style={{ ...S.guardar, background: p.estadoGuardado === 'error' ? '#B91C1C' : p.estadoGuardado === 'success' ? '#15803D' : '#1E40AF' }}>
              {p.textoGuardar}
            </button>
          )}
        </div>, document.body)}

      {hoja && typeof document !== 'undefined' && createPortal(
        <div style={S.fondo}>
          {/* El fondo es un botón: tocarlo cierra, igual que Escape. */}
          <button type="button" aria-label="Cerrar" onClick={() => setHoja(null)} style={S.fondoBtn} />
          <div role="dialog" aria-modal="true" style={S.hoja}
               aria-label={hoja === 'agregar' ? 'Agregar tienda' : hoja === 'buscar' ? 'Buscar tienda' : 'Más opciones'}>
            <div style={S.asa} />
            {hoja === 'agregar' && grupo && (
              <>
                <h4 style={S.titulo}>Agregar al {nombreDelDia(dia)} · {NOMBRE_ZONA[grupo]}</h4>
                <label htmlFor="cal-movil-agregar" style={S.oculto}>Código o nombre de la tienda</label>
                <input id="cal-movil-agregar" type="search" value={q} onChange={e => setQ(e.target.value)}
                       placeholder="Código o nombre" autoComplete="off" style={S.input} />
                <div style={{ overflowY: 'auto' }}>
                  {!q.trim() && <p style={S.vacio}>Escribe el código o parte del nombre.</p>}
                  {resultados.filter(s => !(p.local[dia]?.[s.grupo as GrupoTienda] ?? []).includes(s.cod)).map(s => (
                    <button key={s.cod} type="button" onClick={() => agregar(s)} style={S.resultado}>
                      <b style={{ ...S.cod, borderLeft: `4px solid ${p.color(s.cod)}`, paddingLeft: 8 }}>{p.codigo(s.cod)}</b>
                      <span style={S.nombre}>{p.nombre(s.cod)}</span>
                      {s.grupo !== grupo && <span style={S.otra}>{NOMBRE_ZONA[s.grupo as GrupoTienda]}</span>}
                    </button>
                  ))}
                  {q.trim() && resultados.length === 0 && <p style={S.vacio}>No hay ninguna tienda con eso.</p>}
                </div>
              </>
            )}
            {hoja === 'buscar' && (
              <>
                <h4 style={S.titulo}>¿Qué días sale una tienda?</h4>
                <label htmlFor="cal-movil-buscar" style={S.oculto}>Código o nombre de la tienda</label>
                <input id="cal-movil-buscar" type="search" value={q} onChange={e => setQ(e.target.value)}
                       placeholder="Código o nombre, por ejemplo CFL" autoComplete="off" style={S.input} />
                <div style={{ overflowY: 'auto' }}>
                  {!q.trim() && <p style={S.vacio}>Escribe el código o parte del nombre.</p>}
                  {q.trim() && resultados.length === 0 && <p style={S.vacio}>No hay ninguna tienda con eso.</p>}
                  {resultados.map(s => {
                    const dias = diasDeTienda(p.local, s.cod);
                    const porDia = new Map(dias.map(x => [x.dia, x]));
                    return (
                      <div key={s.cod} style={S.bres}>
                        <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', minWidth: 0 }}>
                          <b style={{ ...S.cod, borderLeft: `4px solid ${p.color(s.cod)}`, paddingLeft: 8 }}>{p.codigo(s.cod)}</b>
                          <span style={S.nombre}>{p.nombre(s.cod)}</span>
                        </div>
                        <div style={{ fontSize: 12.5, color: '#64748B', margin: '3px 0 0 12px' }}>{textoDiasDeTienda(dias)}</div>
                        <div style={S.bdias}>
                          {DIAS_SEMANA.map(d => {
                            const x = porDia.get(d);
                            return x ? (
                              <button key={d} type="button" onClick={() => ir(d, x.grupo, s.cod)} style={S.bsi}
                                      aria-label={`Ir al ${nombreDelDia(d)}, lugar ${x.puesto}`}>
                                {d}<span style={{ fontSize: 10.5, fontWeight: 600 }}>#{x.puesto}</span>
                              </button>
                            ) : (
                              <span key={d} style={S.bno} aria-label={`No sale el ${nombreDelDia(d)}`}>
                                {d}<span style={{ fontSize: 10.5, fontWeight: 600 }}>—</span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            {hoja === 'mas' && (
              <>
                <h4 style={S.titulo}>Más opciones</h4>
                <div style={S.opcion}>
                  <div style={{ minWidth: 0 }}>
                    <b style={{ fontSize: 14.5 }}>Días en la barra</b>
                    <small style={S.chico}>{rangoDeDias(p.diasVisibles)}. Es el mismo «Días» del computador.</small>
                  </div>
                  <div style={S.paso}>
                    <button type="button" aria-label="Un día menos" disabled={p.diasVisibles <= 1} onClick={() => p.onDiasVisibles(p.diasVisibles - 1)} style={S.pasoBtn}>−</button>
                    <output style={{ minWidth: 28, textAlign: 'center', fontWeight: 700 }}>{p.diasVisibles}</output>
                    <button type="button" aria-label="Un día más" disabled={p.diasVisibles >= 7} onClick={() => p.onDiasVisibles(p.diasVisibles + 1)} style={S.pasoBtn}>+</button>
                  </div>
                </div>
                <div style={S.opcion}>
                  <div style={{ minWidth: 0 }}>
                    <b style={{ fontSize: 14.5 }}>Ocultar días sin tiendas</b>
                    <small style={S.chico}>Un día sin tiendas en ninguna zona no sale. Apágalo para agregarle tiendas a un día vacío.</small>
                  </div>
                  <button type="button" role="switch" aria-checked={ocultar} aria-label="Ocultar días sin tiendas"
                          onClick={() => cambiarOcultar(!ocultar)} style={{ ...S.interruptor, background: ocultar ? '#1E40AF' : '#CBD5E1' }}>
                    <span style={{ ...S.perilla, left: ocultar ? 21 : 3 }} />
                  </button>
                </div>
                {p.onOrdenSugerido && (
                  <button type="button" onClick={() => { setHoja(null); p.onOrdenSugerido?.(dia); }} style={S.item}>
                    <ListOrdered size={16} /> Orden sugerido del {nombreDelDia(dia)}
                  </button>
                )}
                <button type="button" onClick={() => { setHoja(null); p.onImprimir(); }} style={S.item}>
                  <Printer size={16} /> Imprimir la semana
                </button>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '12px 0 4px' }}>
                  {p.leyenda.map(l => (
                    <span key={l.texto} style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '.03em', padding: '4px 8px', borderRadius: 6,
                                                  background: '#F1F5F9', borderLeft: `3px solid ${l.color}`, color: '#334155' }}>{l.texto}</span>
                  ))}
                </div>
                {p.ultimoGuardado && <p style={{ ...S.chico, margin: '6px 0 0' }}>Guardado a las {p.ultimoGuardado}.</p>}
                <button type="button" onClick={() => setHoja(null)} style={S.cerrar}>Cerrar</button>
              </>
            )}
          </div>
        </div>, document.body)}
    </div>
  );
}

const S = {
  fija: { position: 'sticky', top: 0, zIndex: 5, background: '#F8FAFC', padding: '10px 10px 6px', borderBottom: '1px solid #E2E8F0',
          boxShadow: '0 6px 10px -10px rgba(0,0,0,.25)' },
  fila: { display: 'flex', gap: 8, alignItems: 'center' },
  seg: { flex: 1, display: 'flex', background: '#E2E8F0', borderRadius: 10, padding: 3, gap: 2, minWidth: 0 },
  segBtn: { flex: 1, border: 'none', background: 'transparent', font: 'inherit', fontSize: 13.5, fontWeight: 600, color: '#475569',
            padding: '6px 2px', borderRadius: 8, minHeight: 36, cursor: 'pointer' },
  segOn: { flex: 1, border: 'none', background: '#fff', font: 'inherit', fontSize: 13.5, fontWeight: 700, color: '#0F172A',
           padding: '6px 2px', borderRadius: 8, minHeight: 36, cursor: 'pointer', boxShadow: '0 1px 2px rgba(0,0,0,.12)' },
  icono: { flexShrink: 0, width: 42, height: 42, borderRadius: 10, border: '1px solid #E2E8F0', background: '#fff', color: '#334155',
           display: 'grid', placeItems: 'center', cursor: 'pointer' },
  dias: { display: 'grid', gap: 4, marginTop: 8 },
  dia: { border: '1px solid #E2E8F0', background: '#fff', borderRadius: 10, padding: '4px 0', font: 'inherit', fontSize: 13, fontWeight: 700,
         color: '#334155', minHeight: 46, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
         lineHeight: 1.15, cursor: 'pointer' },
  diaVacio: { border: '1px dashed #CBD5E1', background: '#F8FAFC', borderRadius: 10, padding: '4px 0', font: 'inherit', fontSize: 13,
              fontWeight: 700, color: '#94A3B8', minHeight: 46, display: 'flex', flexDirection: 'column', alignItems: 'center',
              justifyContent: 'center', lineHeight: 1.15, cursor: 'pointer' },
  diaOn: { border: '1px solid #1E40AF', background: '#1E40AF', borderRadius: 10, padding: '4px 0', font: 'inherit', fontSize: 13,
           fontWeight: 700, color: '#fff', minHeight: 46, display: 'flex', flexDirection: 'column', alignItems: 'center',
           justifyContent: 'center', lineHeight: 1.15, cursor: 'pointer' },
  hoy: { display: 'inline-block', width: 5, height: 5, borderRadius: '50%', marginLeft: 3, verticalAlign: 2 },
  cabeza: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 6, minHeight: 40 },
  sub: { fontSize: 12.5, color: '#64748B', marginLeft: 6 },
  ed: { flexShrink: 0, font: 'inherit', fontSize: 13.5, fontWeight: 600, border: '1px solid #CBD5E1', background: '#fff', color: '#1E40AF',
        borderRadius: 9, padding: '6px 14px', minHeight: 38, cursor: 'pointer' },
  edOn: { flexShrink: 0, font: 'inherit', fontSize: 13.5, fontWeight: 600, border: '1px solid #1E40AF', background: '#1E40AF', color: '#fff',
          borderRadius: 9, padding: '6px 14px', minHeight: 38, cursor: 'pointer' },
  lista: { padding: '8px 10px 4px' },
  tienda: { display: 'flex', alignItems: 'center', gap: 10, border: '1px solid #E2E8F0', borderRadius: 10, background: '#fff',
            padding: '8px 12px', marginBottom: 6, minHeight: 50, userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none',
            transition: 'background .2s' },
  idx: { width: 18, textAlign: 'right', fontSize: 12, color: '#94A3B8', fontVariantNumeric: 'tabular-nums', flexShrink: 0 },
  cod: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontWeight: 700, fontSize: 15, color: '#0F172A', flexShrink: 0 },
  nombre: { flex: 1, minWidth: 0, fontSize: 13.5, color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  quitar: { flexShrink: 0, width: 40, height: 40, margin: '-6px -6px -6px -8px', border: 'none', background: 'transparent', cursor: 'pointer',
            display: 'grid', placeItems: 'center' },
  menos: { width: 24, height: 24, borderRadius: '50%', background: '#DC2626', color: '#fff', fontWeight: 800, fontSize: 18, lineHeight: '23px',
           textAlign: 'center' },
  linea: { height: 3, borderRadius: 2, background: '#1E40AF', margin: '2px 2px 4px' },
  grupo: { padding: '10px 2px 6px', fontSize: 12.5, fontWeight: 700, color: '#475569' },
  vacio: { fontSize: 13, color: '#94A3B8', padding: '14px 4px', margin: 0 },
  agregar: { display: 'block', width: 'calc(100% - 20px)', margin: '4px 10px 10px', border: '1.5px dashed #94A3B8', background: 'transparent',
             borderRadius: 10, padding: 12, font: 'inherit', fontSize: 14.5, fontWeight: 600, color: '#1E40AF', minHeight: 48, cursor: 'pointer' },
  ayuda: { fontSize: 12.5, color: '#94A3B8', padding: '0 14px', margin: 0, lineHeight: 1.4 },
  abajo: { position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 60, display: 'flex', flexDirection: 'column', gap: 8,
           padding: '10px 12px calc(10px + env(safe-area-inset-bottom, 0px))', pointerEvents: 'none' },
  snack: { pointerEvents: 'auto', background: '#0F172A', color: '#fff', borderRadius: 12, padding: '6px 6px 6px 14px', display: 'flex',
           alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 14, minHeight: 46, boxShadow: '0 10px 22px -10px rgba(0,0,0,.6)' },
  snackBtn: { border: 'none', background: 'transparent', color: '#93C5FD', font: 'inherit', fontSize: 14.5, fontWeight: 700, padding: '8px 10px',
              minHeight: 40, cursor: 'pointer' },
  guardar: { pointerEvents: 'auto', border: 'none', color: '#fff', borderRadius: 12, padding: '12px 14px', font: 'inherit', fontSize: 15,
             fontWeight: 700, minHeight: 48, boxShadow: '0 10px 22px -10px rgba(0,0,0,.5)', cursor: 'pointer' },
  fondo: { position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(15,23,42,.4)', display: 'flex', alignItems: 'flex-end' },
  fondoBtn: { position: 'absolute', inset: 0, border: 'none', background: 'transparent', cursor: 'default' },
  hoja: { position: 'relative', width: '100%', maxHeight: '82vh', background: '#fff', borderRadius: '18px 18px 0 0', padding: '10px 16px calc(18px + env(safe-area-inset-bottom, 0px))',
          display: 'flex', flexDirection: 'column', boxShadow: '0 -10px 26px -12px rgba(0,0,0,.45)', overflow: 'hidden' },
  asa: { width: 40, height: 5, borderRadius: 3, background: '#CBD5E1', margin: '0 auto 12px', flexShrink: 0 },
  titulo: { margin: '0 0 10px', fontSize: 16, color: '#0F172A' },
  oculto: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' },
  input: { width: '100%', fontSize: 16, padding: '10px 12px', border: '1px solid #CBD5E1', borderRadius: 10, marginBottom: 6, color: '#0F172A',
           background: '#fff', boxSizing: 'border-box' },
  resultado: { display: 'flex', gap: 10, alignItems: 'center', width: '100%', textAlign: 'left', border: 'none', borderBottom: '1px solid #F1F5F9',
               background: '#fff', padding: '10px 4px', minHeight: 46, font: 'inherit', cursor: 'pointer' },
  otra: { flexShrink: 0, fontSize: 11.5, fontWeight: 600, color: '#B45309', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 999,
          padding: '1px 8px' },
  bres: { borderBottom: '1px solid #F1F5F9', padding: '10px 2px 12px' },
  bdias: { display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, marginTop: 7 },
  bsi: { minHeight: 42, border: '1px solid #1E40AF', borderRadius: 8, background: '#1E40AF', color: '#fff', font: 'inherit', fontSize: 12.5,
         fontWeight: 700, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: 1.1, cursor: 'pointer' },
  bno: { minHeight: 42, border: '1px solid #E2E8F0', borderRadius: 8, background: '#F8FAFC', color: '#CBD5E1', fontSize: 12.5, fontWeight: 700,
         display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: 1.1 },
  opcion: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottom: '1px solid #F1F5F9', padding: '8px 2px 12px' },
  chico: { display: 'block', fontSize: 12.5, color: '#64748B', lineHeight: 1.35 },
  paso: { display: 'flex', alignItems: 'center', border: '1px solid #CBD5E1', borderRadius: 10, overflow: 'hidden', flexShrink: 0 },
  pasoBtn: { width: 44, height: 40, border: 'none', background: '#fff', fontSize: 20, fontWeight: 700, color: '#1E40AF', cursor: 'pointer' },
  interruptor: { position: 'relative', width: 46, height: 28, borderRadius: 999, border: 'none', flexShrink: 0, cursor: 'pointer' },
  perilla: { position: 'absolute', top: 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.2)',
             transition: 'left .15s' },
  item: { display: 'flex', gap: 10, alignItems: 'center', width: '100%', border: 'none', borderBottom: '1px solid #F1F5F9', background: '#fff',
          padding: '12px 4px', minHeight: 46, font: 'inherit', fontSize: 15, color: '#0F172A', textAlign: 'left', cursor: 'pointer' },
  cerrar: { marginTop: 8, border: 'none', background: 'transparent', color: '#1E40AF', font: 'inherit', fontSize: 15, fontWeight: 700,
            minHeight: 46, cursor: 'pointer' },
} as const satisfies Record<string, React.CSSProperties>;
