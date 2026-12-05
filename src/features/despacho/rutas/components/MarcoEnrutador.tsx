'use client';

// La vista nueva del Enrutador, «Un paso a la vez» (diseño A): el marco de arriba.
//
//   1. Cabecera: «Enrutador», el día de armado y el de salida, y el menú ···.
//   2. Pestañas, con la activa subrayada en su color.
//   3. La banda: qué falta ahora, una línea de contexto y un solo botón (ver `bandaEnrutador.ts`).
//
// Solo presentación. Lo que antes estaba en la barra de la cabecera clásica (supervisor, día de
// armado, salida, asignación automática, actualizar, paradas, tablero vivo, terminar día,
// limpiar) vive en el menú ···, con los mismos controles y manejadores. El contenido de cada
// pestaña es el de siempre (InputSection con `sinBarra`).

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, MoreHorizontal, X } from 'lucide-react';
import { PASOS_DIA, type Banda, type SeccionEnrutador } from '../utils/bandaEnrutador';
import { TIPOS_DESPACHO, esDespacho, pestanaDe, destinoPestana, type TipoDespacho } from '../utils/despachoUnificado';
import { CampanaAvisos } from '@/components/campana/CampanaAvisos';

/** Pestañas y su color, como en el diseño. Despacho junta Seco, Congelados y 2ª vuelta desde el
 *  1 dic 2026: se eligen con el selector de abajo (ver `utils/despachoUnificado.ts`). */
export const PESTANAS: { id: SeccionEnrutador; texto: string; color: string }[] = [
  { id: 'drag',  texto: 'Despacho',   color: '#1B2A6B' },
  { id: 'flota', texto: 'Flota',      color: '#1B2A6B' },
  { id: 'plan',  texto: 'Plan',       color: '#0F766E' },
  { id: 'cal',   texto: 'Calendario', color: '#B45309' },
];

/** El color del tablero abierto: cada tipo de Despacho conserva el que tenía su pestaña. */
export function colorDe(modo: string): string {
  return TIPOS_DESPACHO.find(t => t.id === modo)?.color
    ?? PESTANAS.find(p => p.id === modo)?.color ?? '#1B2A6B';
}

/** Un tipo del selector de Despacho, con lo que le falta. */
export interface TipoEnSelector { id: TipoDespacho; detalle: string; badge?: number }

interface Props {
  /** «lunes 6 oct» */
  armado: string;
  /** «martes 7 oct». La regla (seco / congelados) y la corrección manual ya vienen resueltas. */
  sale: string;
  modo: string;
  onModo: (m: SeccionEnrutador) => void;
  /** Con resultados calculados abiertos, Despacho queda en pausa igual que en la vista clásica. */
  pestanaBloqueada?: (m: SeccionEnrutador) => boolean;
  pendientesBacklog: number;
  banda: Banda;
  onAccion: (id: NonNullable<Banda['accion']>['id']) => void;
  esMovil: boolean;
  /** El contenido del menú ···. Recibe `cerrar` para que cada acción cierre el menú. */
  menu: (cerrar: () => void) => ReactNode;
  /** Reemplaza «Armado → Sale» cuando la pestaña no sigue esa regla (la 2ª vuelta sale hoy). */
  cabecera?: { etiqueta: string; fecha: string; nota?: string };
  /** Algo propio de la pestaña a la izquierda de la banda, donde otras muestran los pasos. */
  bandaInicio?: ReactNode;
  /** [Despacho unificado] Lo que falta en Seco, Congelados y 2ª vuelta, para el selector. */
  tipos?: TipoEnSelector[];
  /** El último tablero de Despacho que se abrió: a ese vuelve la pestaña desde Flota/Plan/Calendario. */
  ultimoTipo?: TipoDespacho;
  /** El botón «Ver mapa». Sin esto (teléfono, donde el mapa vive en el menú) no se dibuja. */
  mapa?: { abierto: boolean; onAlternar: () => void };
}

export default function MarcoEnrutador({
  armado, sale, modo, onModo, pestanaBloqueada, pendientesBacklog, banda, onAccion, esMovil, menu,
  cabecera, bandaInicio, tipos, ultimoTipo = 'drag', mapa,
}: Props) {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const color = colorDe(modo);
  const pasos = banda.pasos ?? PASOS_DIA;

  useEffect(() => {
    if (!menuAbierto) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuAbierto(false); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [menuAbierto]);

  const cerrar = () => setMenuAbierto(false);

  // En el teléfono las pestañas no caben: la activa se trae a la vista (Calendario quedaba fuera).
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const activa = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const nav = navRef.current;
    if (!activa || !nav) return;
    const izq = activa.offsetLeft - nav.offsetLeft;
    if (izq < nav.scrollLeft || izq + activa.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = izq - (nav.clientWidth - activa.offsetWidth) / 2;
    }
  }, [modo]);

  return (
    <div className="flex-shrink-0 relative">
      {/* 1. Cabecera */}
      <header className="mobile-menu-safe bg-white border-b border-black/[0.09] flex items-center gap-3 md:gap-6 px-3 md:px-5 min-h-[56px] py-1.5">
        {cabecera ? (
          <div className="flex items-center gap-1.5 md:gap-2.5 text-apoyo min-w-0 flex-wrap">
            <span className="text-kmuted">{cabecera.etiqueta}</span>
            <strong className="font-semibold text-ktext whitespace-nowrap">{cabecera.fecha}</strong>
            {cabecera.nota && <span className="hidden md:inline text-kmuted">· {cabecera.nota}</span>}
          </div>
        ) : (
        <div className="flex items-center gap-1.5 md:gap-2.5 text-apoyo min-w-0 flex-wrap">
          <span className="hidden md:inline text-kmuted">Armado</span>
          <strong className="hidden md:inline font-semibold text-ktext whitespace-nowrap">{armado}</strong>
          <ArrowRight size={16} className="hidden md:block text-kmuted flex-shrink-0" aria-hidden="true" />
          <span className="text-kmuted">Sale</span>
          <strong className="font-semibold text-ktext whitespace-nowrap">{sale}</strong>
        </div>
        )}
        <div className="flex-1" />
        {/* Los avisos del Enrutador (días sin registrar, camión sin manifiesto…). Ver `avisosCampana.ts`. */}
        <CampanaAvisos />
        <button type="button" onClick={() => setMenuAbierto(v => !v)}
          aria-label="Menú del despacho" aria-expanded={menuAbierto}
          className={`w-[44px] h-[44px] flex-shrink-0 rounded-[10px] border flex items-center justify-center transition-colors ${
            menuAbierto ? 'bg-knavy text-white border-knavy' : 'bg-white text-ktext border-black/[0.14] hover:border-black/[0.28]'}`}>
          <MoreHorizontal size={20} aria-hidden="true" />
        </button>
      </header>

      {/* 2. Pestañas */}
      <nav ref={navRef} aria-label="Secciones del Enrutador"
        className="bg-white border-b border-black/[0.09] flex items-stretch gap-1 px-2 md:px-4 h-[46px] overflow-x-auto [scrollbar-width:none]">
        {PESTANAS.map(p => {
          const activa = pestanaDe(modo) === p.id;
          // La pestaña abierta nunca se apaga: el bloqueo de «Despacho» con resultados calculados
          // es del tablero Seco, y se aplica en el selector de abajo.
          const bloqueada = !activa && (pestanaBloqueada?.(p.id) ?? false);
          const colorP = activa ? colorDe(modo) : p.color;
          return (
            <button key={p.id} type="button" disabled={bloqueada}
              onClick={() => onModo(destinoPestana(p.id, modo, ultimoTipo) as SeccionEnrutador)}
              aria-current={activa ? 'page' : undefined}
              className={`flex-shrink-0 px-3 md:px-3.5 flex items-center gap-1.5 text-apoyo border-b-[3px] -mb-px whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-default ${
                activa ? 'font-bold' : 'font-semibold text-kmuted border-transparent hover:text-ktext'}`}
              style={activa ? { color: colorP, borderBottomColor: colorP } : undefined}>
              {p.texto}
              {p.id === 'drag' && !activa && pendientesBacklog > 0 && (
                <span className="text-rotulo font-bold bg-purple-100 text-purple-800 rounded-full px-1.5"
                  aria-label={`${pendientesBacklog} pendientes de 2ª vuelta`}>
                  {pendientesBacklog}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 2b. [Despacho unificado] Seco · Congelados · 2ª vuelta, cada uno con lo que le falta. Son
          tres tableros con su propio estado; esto solo elige cuál se ve. */}
      {esDespacho(modo) && tipos && (
        <div className="bg-white border-b border-black/[0.09] px-3 md:px-5 py-2 flex items-center gap-3">
          <div className="flex bg-kbg rounded-[12px] p-[3px] gap-[3px] min-w-0 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Tipo de carga">
            {TIPOS_DESPACHO.map(t => {
              const info = tipos.find(x => x.id === t.id);
              const on = modo === t.id || (t.id === 'drag' && modo === 'man');
              const bloqueado = !on && (pestanaBloqueada?.(t.id) ?? false);
              return (
                <button key={t.id} type="button" aria-pressed={on} disabled={bloqueado}
                  onClick={() => { if (!on) onModo(t.id); }}
                  className={`flex-shrink-0 text-left rounded-[9px] px-3.5 min-h-[48px] py-1 leading-tight transition-colors disabled:opacity-40 disabled:cursor-default ${
                    on ? 'bg-white shadow-[0_1px_2px_rgba(20,30,60,0.14)]' : 'hover:bg-white/60'}`}>
                  <span className="flex items-center gap-1.5 text-apoyo font-bold" style={{ color: on ? t.color : undefined }}>
                    <span className={on ? '' : 'text-kmuted'}>{t.texto}</span>
                    {!!info?.badge && (
                      <span className="text-rotulo font-bold bg-purple-100 text-purple-800 rounded-full px-1.5">{info.badge}</span>
                    )}
                  </span>
                  {info && <span className="block text-rotulo tracking-normal font-medium text-kmuted whitespace-nowrap">{info.detalle}</span>}
                </button>
              );
            })}
          </div>
          <div className="flex-1" />
          {mapa && (
            <button type="button" onClick={mapa.onAlternar} aria-pressed={mapa.abierto}
              className={`flex-shrink-0 min-h-[44px] px-4 rounded-[11px] border text-apoyo font-bold transition-colors ${
                mapa.abierto ? 'bg-knavy text-white border-knavy' : 'bg-white text-knavy border-black/[0.14] hover:border-knavy/40'}`}>
              {mapa.abierto ? 'Ocultar mapa' : 'Ver mapa'}
            </button>
          )}
        </div>
      )}

      {/* 3. La banda */}
      <section aria-live="polite"
        className="bg-white border-b border-black/[0.09] px-3 md:px-5 py-3 flex flex-col md:flex-row md:flex-wrap md:items-center gap-3 md:gap-x-7">
        {banda.paso !== null && (
          esMovil ? (
            <span className="text-rotulo font-bold uppercase text-kmuted">
              Paso {banda.paso} de {pasos.length} · {pasos[banda.paso - 1]}
            </span>
          ) : (
            <ol className="flex items-center gap-2.5 list-none m-0 p-0 flex-shrink-0 max-w-full overflow-x-auto [scrollbar-width:none]" aria-label={`Paso ${banda.paso} de ${pasos.length}`}>
              {pasos.map((nombre, i) => {
                const n = i + 1;
                const hecho = n < banda.paso!;
                const activo = n === banda.paso;
                return (
                  <li key={nombre} className="flex items-center gap-2.5" aria-current={activo ? 'step' : undefined}>
                    <span className={`w-7 h-7 rounded-full flex items-center justify-center text-apoyo font-bold flex-shrink-0 ${
                      activo ? 'text-white' : hecho ? 'bg-est-ok-suave text-est-ok' : 'bg-white text-kmuted border-[1.5px] border-black/[0.18]'}`}
                      style={activo ? { background: color } : undefined}>
                      {hecho ? '✓' : n}
                    </span>
                    <span className={`text-apoyo whitespace-nowrap ${activo ? 'font-bold' : 'font-semibold text-kmuted'}`}
                      style={activo ? { color } : undefined}>
                      {nombre}
                    </span>
                    {i < pasos.length - 1 && <span className="w-5 h-0.5 bg-black/[0.12]" aria-hidden="true" />}
                  </li>
                );
              })}
            </ol>
          )
        )}
        {bandaInicio}
        {/* Titular y botón van juntos y no bajan de 420 px: si no caben al lado de los pasos (tablet
            vertical), pasan ENTEROS a la línea de abajo. Antes se encogían hasta una palabra por
            renglón y el botón quedaba cortado contra el borde. */}
        <div className="flex-1 min-w-0 md:min-w-[420px] flex flex-col md:flex-row md:items-center gap-3 md:gap-7">
          <div className={`flex-1 min-w-0 flex flex-col gap-0.5 ${(banda.paso !== null || bandaInicio) && !esMovil ? 'xl:pl-5 xl:border-l xl:border-black/[0.09]' : ''}`}>
            <span className="text-titulo font-bold text-ktext">{banda.titular}</span>
            <span className="text-apoyo text-kmuted">{banda.subtitulo}</span>
          </div>
          {banda.accion && (
            <button type="button" onClick={() => onAccion(banda.accion!.id)}
              className="flex-shrink-0 rounded-[12px] px-5 min-h-[44px] text-cuerpo font-bold text-white active:scale-[0.98] transition-transform"
              style={{ background: color }}>
              {banda.accion.texto}
            </button>
          )}
        </div>
      </section>

      {/* El menú ···: panel bajo la cabecera en escritorio, cajón lateral en el teléfono. */}
      {menuAbierto && (
        <>
          <div className={`fixed inset-0 z-[900] ${esMovil ? 'bg-black/[0.38] backdrop-blur-sm' : ''}`} onClick={cerrar} aria-hidden="true" />
          <div role="dialog" aria-label="Menú del despacho"
            className={esMovil
              ? 'fixed top-0 right-0 w-[min(360px,88vw)] h-full bg-kbg z-[901] overflow-y-auto flex flex-col shadow-[-4px_0_28px_rgba(0,0,0,0.16)]'
              : 'absolute top-[52px] right-4 w-[380px] max-h-[calc(100vh-80px)] overflow-y-auto bg-white border border-black/[0.09] rounded-[14px] z-[901] shadow-[0_12px_32px_rgba(20,30,60,0.18)] flex flex-col'}>
            <div className="px-4 py-3 border-b border-black/[0.09] bg-white flex items-center justify-between sticky top-0 z-10">
              <span className="text-cuerpo font-bold text-ktext">Despacho</span>
              <button type="button" onClick={cerrar} aria-label="Cerrar menú"
                className="w-[36px] h-[36px] rounded-full bg-kbg border border-black/[0.09] flex items-center justify-center text-kmuted">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            {menu(cerrar)}
          </div>
        </>
      )}
    </div>
  );
}

/** Un renglón del menú ···: mismo alto y mismo peso para todas las acciones. */
export function AccionMenu({ onClick, children, tono = 'normal' }: {
  onClick: () => void; children: ReactNode; tono?: 'normal' | 'suave';
}) {
  return (
    <button type="button" onClick={onClick}
      className={`w-full min-h-[44px] px-3 rounded-[10px] flex items-center gap-2 text-apoyo font-bold text-left transition-colors ${
        tono === 'suave' ? 'text-kmuted hover:bg-black/[0.04]' : 'text-knavy bg-white border border-black/[0.10] hover:border-knavy/40'}`}>
      {children}
    </button>
  );
}
