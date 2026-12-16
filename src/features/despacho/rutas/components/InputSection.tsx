'use client';
import type { PesajeTienda } from '../utils/pesajePicking';
import type { TableroTripulacion, Tripulacion } from '../utils/tripulacion';
import { useState, useRef, useEffect, type ReactNode } from 'react';
import { Target, Truck, Users, ClipboardList, RotateCcw, Send, CalendarDays, Map as MapIcon, Flag, Snowflake, Radio } from 'lucide-react';
type LIcon = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
import ManualMode     from './ManualMode';
import ManualDispatch from './ManualDispatch';
import type { PoolScope } from '../utils/poolsSeparados';
import type { ConfigZonas } from '../utils/zonasTransporte';
import type { FaseInfo } from '../utils/faseEnrutador';
import FlotaGrid      from './FlotaGrid';
import FlotaInternaPanel from './FlotaInternaPanel';
import VehiculosDeHoy from './VehiculosDeHoy';
import type { SubFlota, ResumenPlan, FuenteCalendario } from '../utils/bandaEnrutador';
import PlanificadorTab from './PlanificadorTab';
import { ControlFlotaPanel, PersonalCatalogPanel, type ResumenControlFlota } from '@/features/despacho/control-flota/ControlFlotaPanel';
import CalendarioColumnas from '@/features/control-interno/CalendarioColumnas';
import { useIsMobile } from '../utils/useIsMobile';
import {
  clampMapPct, mapaColapsado, anchoCortina, alTocarCortina,
  clampArrastre, CORTINA_MS, MANIJA_PX, MANIJA_LINEA_PX,
  MAP_PCT_DEFAULT, LS_MAP_PCT, LS_MAP_OCULTO, mapaOcultoAlEntrar,
} from '../utils/mapLayout';
import type { Vehiculo } from '../data/flota';
import type { Ruta } from '../utils/routing';
import type { TiendaInfo } from '../data/tiendas';
import type { Parada } from './ParadasAdicionales';

interface CalData { on: boolean; p: number; b: number; c: number; ch: number; g?: string; }
interface StoreAssign { c: string; p: number; b: number; }

interface Props {
  flota: Vehiculo[];
  flotaStatus?: string;
  modo: string;
  fase: FaseInfo;
  /** [Fase] La del tablero de Congelados, calculada con la misma función pura. */
  faseCong?: FaseInfo;
  /** [Fondo/cola] Orden de entrega ya calculado y marca de orden manual — pasan al tablero. */
  ordenRuta?: Record<string, string[]>;
  ordenManual?: Set<string>;
  onOrdenManual?: (patente: string) => void;
  calT: Record<string, CalData>;
  /** Qué camiones usa cada tablero. Separado de `on` (en servicio, global) — ver
   *  utils/flotaPorTablero: antes eran el mismo interruptor y los dos tableros se pisaban. */
  seleccionSeco?: ReadonlySet<string>;
  onToggleSeleccionSeco?: (patente: string) => void;
  seleccionCong?: ReadonlySet<string>;
  onToggleSeleccionCong?: (patente: string) => void;
  /** Cierre de camión del tab CONGELADOS — paralelo al del seco, con su propio set de cerradas. */
  onCerrarCamionCong?: (patente: string) => void;
  cerrarSelCong?: Set<string>;
  onToggleCerrarSelCong?: (patente: string) => void;
  onCerrarVariosCong?: (patentes: string[]) => void;
  esCerradaCong?: (patente: string) => boolean;
  // Pool + asignación del tab CONGELADOS (paralelo al SECO; alimentado por fuentes 'congelados-*').
  calTCong: Record<string, CalData>;
  asignacionesCong: Record<string, StoreAssign[]>;
  onAsignacionesCong: (a: Record<string, StoreAssign[]>) => void;
  manualText: string;
  errors: string[];
  tiendas: Record<string, TiendaInfo>;
  gps: Record<string, number[]>;
  cd: number[];
  manualAsignaciones: Record<string, StoreAssign[]>;
  paradasAdicionales: Parada[];
  // Filtro de grupo (RM/COSTA/REGIONES) — sus pills viven en la fila "Sin asignar" del board
  // (ManualDispatch). [Pools] `pool` = Regiones o RM/Costa; `zonasCfg` decide qué camiones ofrece.
  pool: PoolScope;
  onPool: (p: PoolScope) => void;
  /** [Fase 3] Para que el Planificador guarde su plan por fecha y se vea en otros dispositivos. */
  fecha?: string;
  userId?: string;
  todaLaFlota?: boolean;
  onTodaLaFlota?: (v: boolean) => void;
  // Camión elegido en el tablero DESPACHO para previsualizar su ruta en el mapa.
  camionSeleccionado: string | null;
  camionSeleccionadoKm?: number | null;
  onSelectTruck: (patente: string | null) => void;
  onModo: (m: string) => void;
  onToggleFlota: (idx: number) => void;
  ordenActivacion?: Record<string, number>;  // [F2] orden de camiones por recencia de activación
  onToggleTlbd: (idx: number) => void;
  onAgregarVehiculo: (v: Vehiculo) => void;
  onEliminarVehiculo: (idx: number) => void;
  onActualizarVehiculo: (patente: string, updates: Partial<Vehiculo>) => void;
  onGuardarFlota: () => void;
  onManual: (t: string) => void;
  onAsignaciones: (a: Record<string, StoreAssign[]>) => void;
  onCalcular: () => void;
  onCalcularManual: () => void;
  onAsignar?: () => void;
  onReasignarTodo?: () => void;
  iaLoading?: boolean;
  onCerrarCamion?: (patente: string) => void;
  /** Abre el manifiesto guardado de un camión ya cerrado (seco o congelados). */
  onVerManifiesto?: (patente: string) => void;
  /** Reabre un camión cerrado del tablero seco (anula su manifiesto si aún no sale). */
  onReabrirCamion?: (patente: string) => void;
  /** Lo mismo para el tablero CONGELADOS. */
  onReabrirCamionCong?: (patente: string) => void;
  // [Cerrar en masa] selección de patentes a cerrar de una en el tablero DESPACHO.
  cerrarSel?: Set<string>;
  onToggleCerrarSel?: (patente: string) => void;
  onCerrarVarios?: (patentes: string[]) => void;
  esCerrada?: (patente: string) => boolean;
  /** [E8] Config de zonas para las etiquetas zona·modo y avisos de transportista de cada camión. */
  zonasCfg?: ConfigZonas;
  onLimpiar: () => void;
  onEliminarParada?: (id: string) => void;
  // Abre el Cierre de Jornada directamente desde el tablero DESPACHO, sin pasar por
  // "Calcular" — es el único lugar que manda lo que quedó sin asignar a pendientes 2ª
  // vuelta ("Listo por hoy"), y antes solo se podía llegar ahí después de calcular.
  onTerminarDia?: () => void;
  // Abre el Tablero vivo (motor incremental: qué camión se puede despachar ya). Fase "Asignado".
  onAbrirTablero?: () => void;
  // Backlog de tiendas pendientes de 2ª vuelta de DÍAS ANTERIORES (no las de hoy) — badge
  // en el tab "2ª VUELTA" para que no pase desapercibido (antes no había ninguna señal ahí).
  pendientesBacklogCount?: number;
  rightPanelContent?: React.ReactNode;
  segundaVueltaContent?: React.ReactNode;
  // [Planificador] Reporta la ruta ordenada + partida para dibujarla en el MapSection fijo.
  onPlanRutas?: (rutas: Ruta[], cd: number[], ext?: { gps: Record<string, number[]>; horario?: { salidaMin: number; servicioMin: number }; tiendas: Record<string, TiendaInfo> }) => void;
  // Km real + tiempo por tramo (Google) de las rutas del Planificador, por índice de ruta.
  planLegsByRoute?: Record<number, { dist: string; dur: string; durSec?: number }[]>;
  planKmByRoute?: Record<number, number>;
  // [Layout] Mapa fijo a la DERECHA del contenido (desktop). En móvil va en el drawer del header.
  mapPanel?: React.ReactNode;
  /** [Tienda Terminada] Solo para el tablero DESPACHO (el `<ManualDispatch calT={calT}>` de más
   *  abajo) — Congelados y 2ª VUELTA siguen mostrando todo lo que tiene carga, a propósito. */
  terminadas?: ReadonlySet<string>;
  /** [Despacho unificado] Mapa abierto o cerrado, manejado desde arriba (el botón «Ver mapa» del
   *  marco). Con esto el mapa no lee ni guarda la preferencia del equipo: arranca cerrado siempre. */
  mapaAbierto?: boolean;
  onMapaAbierto?: (abierto: boolean) => void;
  /** [Despacho unificado] Pallets pesados y por pesar por tienda, desde Picking. Solo tablero Seco. */
  pesaje?: Record<string, PesajeTienda>;
  /** [Despacho unificado] Abre la lupa de una tienda (lo que lleva). Solo tablero Seco. */
  onVerDetalle?: (cod: string) => void;
  /** [Tripulación · 16 dic 2026] Gente del día por tablero, abrir su ventana, e ir a Flota a
   *  habilitar camiones. Ver `utils/tripulacion.ts` y `CamionesDeHoy.tsx`. */
  tripulacionDe?: (tablero: TableroTripulacion, patente: string) => Tripulacion | undefined;
  onEditarTripulacion?: (tablero: TableroTripulacion, patente: string) => void;
  onIrAFlota?: (tablero: TableroTripulacion) => void;
  /** [Vista nueva · Flota] El contenido de «Camiones de hoy». */
  panelCamionesDeHoy?: ReactNode;
  /** [Vista nueva] Sin la fila de pestañas y botones: la dibuja `MarcoEnrutador` arriba, y la fase
   *  la muestra su banda (por eso tampoco va el indicador dentro del tablero). */
  sinBarra?: boolean;
  /** [Vista nueva] La sección de Flota la elige la banda de arriba. Sin esto, InputSection la
   *  maneja sola, como en la vista clásica. */
  flotaSub?: SubFlota;
  /** Día que «Quién maneja» abre, cuando se llega desde el recordatorio de gente pendiente. */
  fechaQuienManeja?: string;
  /** [Vista nueva] Lo que «Quién maneja» tiene cargado, para la banda. */
  onResumenFlota?: (r: ResumenControlFlota) => void;
  /** [Vista nueva] Lo que el Planificador tiene armado, para la banda. */
  onResumenPlan?: (r: ResumenPlan) => void;
  /** [Vista nueva] Seco o Congelados lo elige la banda; y el calendario cargado, para su texto. */
  calFuente?: FuenteCalendario;
  onResumenCal?: (cal: Record<string, { rm: string[]; costa: string[]; fal: string[] }> | null) => void;
  /** [Vista nueva] El día que muestra el calendario (diseño A); lo elige el usuario en la lista. */
  calDia?: string;
  onCalDia?: (dia: string) => void;
}

/* ── Icon badge for mode tabs ────────────────────────────────────── */
function TabIcon({ Icon, color }: { Icon: LIcon; color: string }) {
  return (
    <span
      style={{ background: color }}
      className="w-[26px] h-[26px] rounded-[7px] flex items-center justify-center flex-shrink-0 select-none"
    >
      <Icon size={13} color="rgba(255,255,255,0.95)" strokeWidth={2.2} />
    </span>
  );
}

// Íconos en tono navy (como el header), sobrios. Se distinguen por forma de ícono +
// estado activo, no por color. El tab MAPA se eliminó: el mapa de rutas ahora es un
// panel fijo (ver RutasScreen.tsx), siempre visible junto a este contenido.
const MODES: { id: string; Icon: LIcon; label: string; color: string }[] = [
  { id: 'drag',  Icon: Target,     label: 'DESPACHO',    color: '#1B2A6B' },
  { id: 'cong',  Icon: Snowflake,  label: 'CONGELADOS',  color: '#0891B2' },
  { id: 'v2',    Icon: RotateCcw,  label: '2ª VUELTA',   color: '#6B21A8' },
  { id: 'flota', Icon: Truck,      label: 'FLOTA',       color: '#1B2A6B' },
  { id: 'plan',  Icon: MapIcon,    label: 'PLAN',        color: '#0E7C6B' },
  { id: 'cal',   Icon: CalendarDays, label: 'CALENDARIO', color: '#B4690E' },
];

/* ── Main component ──────────────────────────────────────────────── */
export default function InputSection({
  flota, flotaStatus, modo, fase, faseCong, ordenRuta, ordenManual, onOrdenManual, calT, calTCong, asignacionesCong, onAsignacionesCong, manualText, errors,
  onCerrarCamionCong, cerrarSelCong, onToggleCerrarSelCong, onCerrarVariosCong, esCerradaCong,
  seleccionSeco, onToggleSeleccionSeco, seleccionCong, onToggleSeleccionCong,
  tiendas, gps, cd, manualAsignaciones,
  paradasAdicionales, pool, onPool, todaLaFlota, onTodaLaFlota, fecha, userId,
  camionSeleccionado, camionSeleccionadoKm, onSelectTruck,
  onModo,
  onToggleFlota, ordenActivacion, onToggleTlbd, onAgregarVehiculo, onEliminarVehiculo, onActualizarVehiculo, onGuardarFlota,
  onManual, onAsignaciones,
  onCalcular, onCalcularManual, onAsignar, onReasignarTodo, iaLoading, onCerrarCamion, onVerManifiesto, onReabrirCamion, onReabrirCamionCong, onLimpiar, onEliminarParada,
  cerrarSel, onToggleCerrarSel, onCerrarVarios, esCerrada, zonasCfg,
  onTerminarDia,
  onAbrirTablero,
  pendientesBacklogCount = 0,
  rightPanelContent,
  segundaVueltaContent,
  onPlanRutas, planLegsByRoute, planKmByRoute,
  mapPanel,
  terminadas,
  mapaAbierto,
  onMapaAbierto,
  pesaje,
  onVerDetalle,
  tripulacionDe,
  onEditarTripulacion,
  onIrAFlota,
  panelCamionesDeHoy,
  sinBarra = false,
  flotaSub,
  fechaQuienManeja,
  onResumenFlota,
  onResumenPlan,
  calFuente,
  onResumenCal,
  calDia,
  onCalDia,
}: Props) {
  // En la vista nueva el indicador de fase vive en la banda: no se repite dentro del tablero.
  const faseVista = sinBarra ? undefined : fase;
  const faseCongVista = sinBarra ? undefined : faseCong;
  const [flotaSubTabPropio, setFlotaSubTab] = useState<SubFlota>('gestionar');
  const flotaSubTab = flotaSub ?? flotaSubTabPropio;
  const gente = (t: TableroTripulacion) => ({
    tripulacionDe: tripulacionDe ? (p: string) => tripulacionDe(t, p) : undefined,
    onEditarTripulacion: onEditarTripulacion ? (p: string) => onEditarTripulacion(t, p) : undefined,
    onIrAFlota: onIrAFlota && sinBarra ? () => onIrAFlota(t) : undefined,
  });
  // Fuente del calendario del tab CALENDARIO: Central (Seco) por defecto, o Congelados.
  const [calSourcePropio, setCalSource] = useState<FuenteCalendario>('despacho');
  const calSource = calFuente ?? calSourcePropio;
  const isMobile = useIsMobile();

  // Divisor arrastrable contenido ↔ mapa (desktop): % de ANCHO del mapa (a la derecha).
  const [mapPct, setMapPct] = useState<number>(() => {
    if (typeof window === 'undefined') return MAP_PCT_DEFAULT;
    try { return clampMapPct(localStorage.getItem(LS_MAP_PCT)); } catch { return MAP_PCT_DEFAULT; }
  });
  // Mostrar/esconder el mapa a mano. Persistido igual que el ancho: es una preferencia de armado
  // de este equipo, no un dato compartido.
  // En la vista nueva lo maneja el marco (`mapaAbierto`) y arranca cerrado siempre; la manija del
  // borde sigue abriéndolo y cerrándolo, y los dos controles mueven el mismo estado.
  const mapaControlado = mapaAbierto !== undefined && !!onMapaAbierto;
  const [mapOcultoPropio, setMapOcultoPropio] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try { return mapaOcultoAlEntrar(!!sinBarra, localStorage.getItem(LS_MAP_OCULTO), window.innerWidth); } catch { return false; }
  });
  const mapOculto = mapaControlado ? !mapaAbierto : mapOcultoPropio;
  const setMapOculto = (oculto: boolean) => {
    if (mapaControlado) onMapaAbierto!(!oculto); else setMapOcultoPropio(oculto);
  };
  useEffect(() => {
    if (mapaControlado) return;
    try { localStorage.setItem(LS_MAP_OCULTO, mapOcultoPropio ? '1' : '0'); } catch {}
  }, [mapOcultoPropio, mapaControlado]);
  const contentRowRef = useRef<HTMLDivElement>(null);
  const mapResizingRef = useRef(false);
  // [Cortina] ¿Está tapando la columna entera? Es un estado aparte del %: el arrastre elige un
  // ancho libre y el TOQUE la lleva al extremo. Ver utils/mapLayout.
  const [mapCompleta, setMapCompleta] = useState(false);
  // Un arrastre también dispara `click` al soltar. Esto distingue "arrastré para ajustar el ancho"
  // de "toqué para esconder", que es lo que hace de la manija un control y no solo un divisor.
  const mapArrastradoRef = useRef(false);
  // Mientras se arrastra NO se anima: el ancho tiene que seguir al dedo, no ir un cuadro atras.
  const [mapArrastrando, setMapArrastrando] = useState(false);
  useEffect(() => {
    const move = (clientX: number) => {
      if (!mapResizingRef.current || !contentRowRef.current) return;
      mapArrastradoRef.current = true;
      setMapCompleta(false);   // arrastrar es elegir un ancho propio: deja de estar "entera"
      const r = contentRowRef.current.getBoundingClientRect();
      setMapPct(clampArrastre(((r.right - clientX) / r.width) * 100));
    };
    const onMouse = (e: MouseEvent) => move(e.clientX);
    const onTouch = (e: TouchEvent) => { if (e.touches[0]) move(e.touches[0].clientX); };
    const stop = () => {
      if (!mapResizingRef.current) return;
      mapResizingRef.current = false;
      setMapArrastrando(false);
      document.body.style.cursor = ''; document.body.style.userSelect = '';
      setMapPct(p => { try { localStorage.setItem(LS_MAP_PCT, String(Math.round(p))); } catch {} return p; });
    };
    document.addEventListener('mousemove', onMouse);
    document.addEventListener('mouseup', stop);
    document.addEventListener('touchmove', onTouch, { passive: true });
    document.addEventListener('touchend', stop);
    return () => {
      document.removeEventListener('mousemove', onMouse);
      document.removeEventListener('mouseup', stop);
      document.removeEventListener('touchmove', onTouch);
      document.removeEventListener('touchend', stop);
    };
  }, []);
  // El tab FLOTA no tiene mapa; el coordinador además puede esconderlo a mano. Los dos casos
  // colapsan el panel a 0 px — nunca lo desmontan (ver el comentario largo más abajo).
  const hideMap = mapaColapsado({ modo, oculto: mapOculto });

  // [M-11] La manija del borde reemplaza al botón "Ocultar mapa" de la barra: se ARRASTRA para
  // elegir cuánto mapa quieres y se TOCA para esconderlo. Escondido queda como riel angosto con el
  // chevron apuntando hacia afuera — ahí mismo se vuelve a abrir —, así que nunca desaparece la
  // forma de recuperarlo. Sigue sin desmontar el panel: colapsar es ancho 0 (ver mapLayout.ts).
  const mapDivider = mapPanel ? (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={!hideMap}
      aria-label={hideMap ? 'Mostrar el mapa' : 'Esconder el mapa'}
      onMouseDown={() => { if (hideMap) return; mapResizingRef.current = true; mapArrastradoRef.current = false; setMapArrastrando(true); document.body.style.cursor = 'col-resize'; document.body.style.userSelect = 'none'; }}
      onTouchStart={() => { if (hideMap) return; mapResizingRef.current = true; mapArrastradoRef.current = false; setMapArrastrando(true); }}
      onClick={() => {
        if (mapArrastradoRef.current) { mapArrastradoRef.current = false; return; }
        const next = alTocarCortina({ colapsada: hideMap, completa: mapCompleta });
        setMapOculto(next.colapsada); setMapCompleta(next.completa);
      }}
      onKeyDown={e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        const next = alTocarCortina({ colapsada: hideMap, completa: mapCompleta });
        setMapOculto(next.colapsada); setMapCompleta(next.completa);
      }}
      title={hideMap ? 'Mostrar el mapa entero' : mapCompleta ? 'Toca para esconder el mapa' : 'Arrastra para ajustar · toca para taparlo entero'}
      className="group flex-shrink-0 flex flex-col items-center justify-center gap-1.5 relative select-none z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-knavy"
      // El ANCHO es area de agarre, no lo que se ve: la linea sigue siendo fina (6 px) y vive
      // adentro. Antes la manija medía esos mismos 6 px en total y había que apuntarle: un blanco
      // de 6 px es la mitad de lo que cualquier guía de toque considera agarrable.
      style={{ width: hideMap ? MANIJA_PX + 6 : MANIJA_PX, cursor: hideMap ? 'pointer' : 'col-resize' }}
    >
      {/* La línea. Centrada dentro del área de agarre, así que ensancharla no movió el borde. */}
      <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 group-hover:bg-knavy/25 transition-colors duration-150"
        style={{ width: hideMap ? MANIJA_PX : MANIJA_LINEA_PX, background: 'rgba(0,0,0,0.05)' }} />
      {hideMap ? (
        // Cerrada, una franja gris con tres puntos no dice qué es. Con el rótulo, sí.
        //
        // La flecha va FUERA del rótulo vertical y sin rotar. Dentro de `writing-mode: vertical-rl`
        // el navegador gira cada carácter latino 90°, y el `rotate(180deg)` que endereza la
        // lectura le suma otros 180: un ‹ terminaba apuntando hacia ABAJO. Una flecha que apunta a
        // cualquier lado menos al que se mueve la cortina es peor que no poner ninguna.
        <>
          <span className="relative z-10 text-[11px] leading-none text-knavy/60 group-hover:text-knavy transition-colors" aria-hidden="true">‹</span>
          <span className="relative z-10 text-[9px] font-extrabold tracking-[0.18em] text-knavy/70 group-hover:text-knavy transition-colors"
            style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
            MAPA
          </span>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-[4px] relative z-10 opacity-40 group-hover:opacity-100 transition-opacity duration-150">
            {[0, 1, 2].map(i => <div key={i} className="w-[4px] h-[4px] rounded-full bg-knavy" />)}
          </div>
          <span className="relative z-10 text-[10px] leading-none text-knavy opacity-50 group-hover:opacity-100 transition-opacity" aria-hidden="true">
            {/* Hacia dónde mueve el borde el próximo toque, según `alTocarCortina`: estando
                entera lo CIERRA (el borde se va a la derecha); a medias la abre entera (el borde
                se va a la izquierda). Antes decía '›' en los dos casos. */}
            {mapCompleta ? '›' : '‹'}
          </span>
          <div className="flex flex-col gap-[4px] relative z-10 opacity-40 group-hover:opacity-100 transition-opacity duration-150">
            {[0, 1, 2].map(i => <div key={i} className="w-[4px] h-[4px] rounded-full bg-knavy" />)}
          </div>
        </>
      )}
    </div>
  ) : null;
  // `MapSection` guarda en `lastDrawnRef` la firma de lo último dibujado para no re-llamar a
  // Google Directions (facturable), y ese ref se pierde si el componente se desmonta. Antes esto
  // era `{mapPanel && !hideMap && …}`, así que ir a FLOTA y volver ya re-facturaba Directions sin
  // que nadie lo hubiera pedido.
  // Contenedor real con scroll del tablero DESPACHO — se lo pasamos a ManualDispatch para
  // el auto-scroll al arrastrar cerca del borde (más confiable que buscarlo por DOM-walk).
  const dragScrollRef = useRef<HTMLDivElement>(null);

  const errorsBanner = errors.length > 0 && (
    <div
      style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}
      className="mx-3 mt-3 flex-shrink-0 bg-amber-50 border border-amber-200 rounded-[10px] px-3 py-2.5 text-[12px] text-amber-700 leading-relaxed"
    >
      ⚠️ {errors.join(' · ')}
    </div>
  );

  // Tab CALENDARIO: toggle Seco (Central) / Congelados + el calendario. Compartido entre el
  // render móvil y el desktop (mismo estado calSource).
  const calTabContent = (
    <div className="flex-1 flex flex-col overflow-hidden">
      {!sinBarra && <div className="flex-shrink-0 flex gap-1 px-3 pt-3 pb-2 bg-white border-b border-black/[0.07]">
        <button onClick={() => setCalSource('despacho')}
          className={`h-[32px] px-4 rounded-[9px] text-[12px] font-bold transition-all ${
            calSource === 'despacho' ? 'bg-knavy text-white' : 'bg-kbg text-kmuted hover:bg-black/[0.07]'}`}>
          Seco (Central)
        </button>
        <button onClick={() => setCalSource('congelados')}
          className={`h-[32px] px-4 rounded-[9px] text-[12px] font-bold transition-all flex items-center gap-1.5 ${
            calSource === 'congelados' ? 'text-white' : 'bg-kbg text-kmuted hover:bg-black/[0.07]'}`}
          style={calSource === 'congelados' ? { background: '#0891B2' } : undefined}>
          ❄ Congelados
        </button>
      </div>}
      <div className="flex-1 overflow-y-auto p-3 bg-kbg">
        <CalendarioColumnas readOnly forceGeneral source={calSource} onResumen={onResumenCal}
          vistaA={sinBarra && calDia && onCalDia ? { dia: calDia, onDia: onCalDia } : undefined} />
      </div>
    </div>
  );

  const flotaTabContent = (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Sub-tab bar */}
      {!sinBarra && <div className="flex-shrink-0 flex gap-1 px-3 pt-3 pb-2 bg-white border-b border-black/[0.07]">
        <button onClick={() => setFlotaSubTab('vehiculos')}
          className={`h-[34px] px-4 rounded-[9px] text-[12px] font-bold transition-all flex items-center gap-1.5
            ${flotaSubTab === 'vehiculos' ? 'bg-knavy text-white' : 'bg-kbg text-kmuted hover:bg-black/[0.07]'}`}>
          <Truck size={13} strokeWidth={2} /><span>Vehículos</span>
        </button>
        <button onClick={() => setFlotaSubTab('personal')}
          className={`h-[34px] px-4 rounded-[9px] text-[12px] font-bold transition-all flex items-center gap-1.5
            ${flotaSubTab === 'personal' ? 'bg-knavy text-white' : 'bg-kbg text-kmuted hover:bg-black/[0.07]'}`}>
          <Users size={13} strokeWidth={2} /><span>Personal</span>
        </button>
        <button onClick={() => setFlotaSubTab('gestionar')}
          className={`h-[34px] px-4 rounded-[9px] text-[12px] font-bold transition-all flex items-center gap-1.5
            ${flotaSubTab === 'gestionar' ? 'bg-knavy text-white' : 'bg-kbg text-kmuted hover:bg-black/[0.07]'}`}>
          <ClipboardList size={13} strokeWidth={2} /><span>Gestionar</span>
        </button>
        <button onClick={() => setFlotaSubTab('salidas')}
          className={`h-[34px] px-4 rounded-[9px] text-[12px] font-bold transition-all flex items-center gap-1.5
            ${flotaSubTab === 'salidas' ? 'bg-knavy text-white' : 'bg-kbg text-kmuted hover:bg-black/[0.07]'}`}>
          <Send size={13} strokeWidth={2} /><span>Salidas</span>
        </button>
      </div>}
      <div className="flex-1 overflow-y-auto">
        {sinBarra && flotaSubTab === 'dia' ? (
          <div className="p-3 md:p-4 bg-kbg min-h-full">{panelCamionesDeHoy}</div>
        ) : sinBarra && flotaSubTab !== 'gestionar' ? (
          // Vista nueva: las otras tres subsecciones van sobre el mismo fondo gris y con el mismo
          // margen que «Quién maneja», cada una con sus tarjetas del diseño A.
          <div className="p-3 md:p-4 bg-kbg min-h-full flex flex-col">
            {flotaSubTab === 'salidas' ? <FlotaInternaPanel vistaA tiendas={tiendas} />
              : flotaSubTab === 'personal' ? <PersonalCatalogPanel vistaA />
              : (
                <FlotaGrid vistaA
                  flota={flota} flotaStatus={flotaStatus}
                  onToggle={onToggleFlota} onToggleTlbd={onToggleTlbd}
                  onAgregarVehiculo={onAgregarVehiculo} onEliminarVehiculo={onEliminarVehiculo}
                  onActualizarVehiculo={onActualizarVehiculo} onGuardarFlota={onGuardarFlota}
                />
              )}
          </div>
        ) : flotaSubTab === 'salidas' ? (
          <FlotaInternaPanel tiendas={tiendas} />
        ) : flotaSubTab === 'personal' ? (
          <PersonalCatalogPanel />
        ) : flotaSubTab === 'gestionar' && sinBarra ? (
          // Vista nueva: quién maneja cada ruta y, al lado, qué vehículos están encendidos hoy.
          // Lado a lado solo si caben (`cq-xl`, el ancho real de la sección); en una tablet vertical
          // «Vehículos de hoy» baja debajo de la tabla en vez de dejarla en 450 px.
          <div className="contenedor bg-kbg min-h-full">
          <div className="p-3 md:p-4 grid gap-4 items-start grid-cols-1 cq-xl:grid-cols-[300px_minmax(0,1fr)]">
            {!isMobile && <div className="order-2 cq-xl:order-none min-w-0"><VehiculosDeHoy flota={flota} onToggle={onToggleFlota} /></div>}
            <div className="rounded-[16px] overflow-hidden border border-black/[0.09] bg-white min-w-0 flex flex-col">
              <ControlFlotaPanel key={fechaQuienManeja ?? 'hoy'} onResumen={onResumenFlota} vistaA fechaInicial={fechaQuienManeja} />
            </div>
          </div>
          </div>
        ) : flotaSubTab === 'gestionar' ? (
          <ControlFlotaPanel onResumen={onResumenFlota} />
        ) : (
          <div className="px-3 py-3">
            <FlotaGrid
              flota={flota} flotaStatus={flotaStatus}
              onToggle={onToggleFlota} onToggleTlbd={onToggleTlbd}
              onAgregarVehiculo={onAgregarVehiculo} onEliminarVehiculo={onEliminarVehiculo}
              onActualizarVehiculo={onActualizarVehiculo} onGuardarFlota={onGuardarFlota}
            />
          </div>
        )}
      </div>
    </div>
  );

  // ── Mobile: tab bar simplificada (sin badges de color), sin toggle de sidebar ──
  if (isMobile) {
    return (
      <div className="flex flex-col h-full overflow-hidden">
        {!sinBarra && <div className="flex-shrink-0 bg-white border-b border-black/[0.09]" style={{ boxShadow: '0 1px 0 rgba(0,0,0,0.06)' }}>
          <div className="flex items-center gap-2 px-3 py-2 flex-wrap">
            {modo === 'drag' && !rightPanelContent && onAbrirTablero && (
              <button onClick={onAbrirTablero} className="h-[36px] px-3 rounded-[10px] bg-white border-2 border-emerald-500/40 text-emerald-700 text-[12px] font-bold flex-shrink-0 flex items-center gap-1 ml-auto">
                <Radio size={13} strokeWidth={2} aria-hidden="true" /><span>Tablero vivo</span>
              </button>
            )}
            {modo === 'drag' && !rightPanelContent && onTerminarDia && (
              <button onClick={onTerminarDia} className={`h-[36px] px-3 rounded-[10px] bg-white border-2 border-knavy/30 text-knavy text-[12px] font-bold flex-shrink-0 flex items-center gap-1 ${onAbrirTablero ? '' : 'ml-auto'}`}>
                <Flag size={13} strokeWidth={2} aria-hidden="true" /><span>Terminar día</span>
              </button>
            )}
            {modo !== 'cong' && (
              <button onClick={onLimpiar} className={`h-[36px] px-3 rounded-[10px] bg-kbg border border-black/[0.10] text-kmuted text-[12px] font-semibold flex-shrink-0 ${modo === 'drag' && !rightPanelContent && onTerminarDia ? '' : 'ml-auto'}`}>
                Limpiar
              </button>
            )}
            <div className="flex bg-kbg rounded-[10px] p-[3px] gap-1 w-full">
              {MODES.map(({ id, Icon, label }) => (
                <button key={id} onClick={() => onModo(id)}
                  aria-label={id === 'v2' && pendientesBacklogCount > 0 ? `${label} — ${pendientesBacklogCount} pendiente${pendientesBacklogCount !== 1 ? 's' : ''} de días anteriores` : label}
                  title={label}
                  className={`relative flex-1 h-[36px] rounded-[8px] flex items-center justify-center transition-all
                    ${modo === id ? 'bg-white shadow-sm text-ktext' : 'text-kmuted'}`}>
                  <Icon size={16} strokeWidth={2} aria-hidden="true" />
                  {id === 'v2' && pendientesBacklogCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-[3px] rounded-full bg-kred text-white text-[9px] font-bold flex items-center justify-center leading-none" aria-hidden="true">
                      {pendientesBacklogCount}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>}
        {errorsBanner}
        {modo === 'flota' ? flotaTabContent
        : modo === 'v2' ? (
          <div className="flex-1 overflow-hidden">{segundaVueltaContent}</div>
        ) : modo === 'cal' ? (
          calTabContent
        ) : modo === 'plan' ? (
          <div className="flex-1 overflow-hidden bg-white"><PlanificadorTab gps={gps} tiendas={tiendas} fecha={fecha} userId={userId} onPlanRutas={onPlanRutas} legDataByRoute={planLegsByRoute} kmByRoute={planKmByRoute} onResumen={onResumenPlan} vistaA={sinBarra} /></div>
        ) : modo === 'cong' ? (
          <div ref={dragScrollRef} className="flex-1 overflow-y-auto bg-kbg">
            <div className="p-3">
              <ManualDispatch vistaA={sinBarra} frio fase={faseCongVista} ordenManual={ordenManual} onOrdenManual={onOrdenManual} calT={calTCong} flota={flota} gps={gps} tiendas={tiendas} cd={cd}
                asignaciones={asignacionesCong} onAsignaciones={onAsignacionesCong}
                seleccion={seleccionCong} onToggleSeleccion={onToggleSeleccionCong}
                onCalcular={() => {}} hideCalcular
                pool={pool} onPool={onPool} todaLaFlota={todaLaFlota} onTodaLaFlota={onTodaLaFlota}
                camionSeleccionado={camionSeleccionado} camionSeleccionadoKm={camionSeleccionadoKm} onSelectTruck={onSelectTruck}
                scrollContainerRef={dragScrollRef}
                onToggleFlota={onToggleFlota} ordenActivacion={ordenActivacion}
                onCerrarCamion={onCerrarCamionCong} onVerManifiesto={onVerManifiesto} onReabrirCamion={onReabrirCamionCong}
                cerrarSel={cerrarSelCong}
                onToggleCerrarSel={onToggleCerrarSelCong}
                onCerrarVarios={onCerrarVariosCong}
                esCerrada={esCerradaCong}
                zonasCfg={zonasCfg} {...gente('cong')} />
            </div>
          </div>
        ) : rightPanelContent ? (
          <div className="flex-1 overflow-hidden">{rightPanelContent}</div>
        ) : (
          <div ref={dragScrollRef} className="flex-1 overflow-y-auto bg-kbg">
            {modo === 'drag' && (
              <div className="p-3">
                <ManualDispatch vistaA={sinBarra} fase={faseVista} ordenRuta={ordenRuta} ordenManual={ordenManual} onOrdenManual={onOrdenManual} calT={calT} flota={flota} gps={gps} tiendas={tiendas} cd={cd}
                  paradas={paradasAdicionales} asignaciones={manualAsignaciones} onAsignaciones={onAsignaciones}
                seleccion={seleccionSeco} onToggleSeleccion={onToggleSeleccionSeco}
                  onCalcular={onCalcularManual} onEliminarParada={onEliminarParada}
                pool={pool} onPool={onPool} todaLaFlota={todaLaFlota} onTodaLaFlota={onTodaLaFlota}
                  camionSeleccionado={camionSeleccionado} camionSeleccionadoKm={camionSeleccionadoKm} onSelectTruck={onSelectTruck}
                  scrollContainerRef={dragScrollRef}
                  cerrarSel={cerrarSel} onToggleCerrarSel={onToggleCerrarSel} onCerrarVarios={onCerrarVarios} esCerrada={esCerrada}
                  zonasCfg={zonasCfg}
                  onAsignar={onAsignar} onReasignarTodo={onReasignarTodo} iaLoading={iaLoading} onToggleFlota={onToggleFlota} ordenActivacion={ordenActivacion} onCerrarCamion={onCerrarCamion} onVerManifiesto={onVerManifiesto} onReabrirCamion={onReabrirCamion} hideCalcular
                  terminadas={terminadas} pesaje={pesaje} onVerDetalle={onVerDetalle} {...gente('seco')} />
              </div>
            )}
            {modo === 'man' && (
              <div className="p-4">
                <ManualMode value={manualText} onChange={onManual} calT={calT} modo={modo} />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ── Desktop ──
  return (
    <div className="flex flex-col h-full overflow-hidden bg-kbg">

      {/* Mode tab bar — SIEMPRE visible (en la vista nueva la reemplaza `MarcoEnrutador`) */}
      {!sinBarra && <div className="flex-shrink-0 bg-white border-b border-black/[0.09]" style={{ boxShadow: '0 1px 0 rgba(0,0,0,0.06)' }}>
        {/* [C-03] Esta fila mide ~1155 px con todo puesto. Bajo ese ancho —un notebook de 1366 al
            110%, el panel lateral abierto, pantalla partida— el `overflow-hidden` del contenedor la
            recortaba sin scroll ni aviso: "Tablero vivo" quedaba partido contra el borde derecho y
            no había forma de llegar a él. Ahora la fila se desplaza. Los hijos no se encogen: un
            botón comprimido a la mitad es tan inservible como uno cortado. */}
        <div className="flex items-center gap-2 px-4 py-2.5 overflow-x-auto overscroll-x-contain" style={{ scrollbarWidth: 'thin' }}>
          <div className="flex bg-kbg rounded-[12px] p-[4px] gap-1 flex-shrink-0">
            {MODES.map(({ id, Icon, label, color }) => (
              <button
                key={id}
                onClick={() => { if (!rightPanelContent || id === 'flota' || id === 'v2' || id === 'cal' || id === 'plan' || id === 'cong') onModo(id); }}
                style={modo === id ? { background: 'white', boxShadow: '0 1px 5px rgba(0,0,0,0.10)' } : undefined}
                className={`relative h-[40px] px-3.5 rounded-[10px] flex items-center gap-2 transition-all
                  ${rightPanelContent && id !== 'flota' && id !== 'v2' && id !== 'cal' && id !== 'plan' && id !== 'cong' ? 'opacity-40 cursor-default' : modo === id ? '' : 'hover:bg-white/60'}`}
              >
                <TabIcon Icon={Icon} color={color} />
                <span className={`text-[11px] font-extrabold tracking-[0.06em] transition-colors
                  ${modo === id ? 'text-ktext' : 'text-kmuted'}`}>
                  {label}
                </span>
                {id === 'v2' && pendientesBacklogCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-[4px] rounded-full bg-kred text-white text-[10px] font-bold flex items-center justify-center leading-none" aria-hidden="true">
                    {pendientesBacklogCount}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="flex-1" />
          {!rightPanelContent && modo === 'drag' && onAbrirTablero && (
            <button
              onClick={onAbrirTablero}
              className="h-[40px] px-4 rounded-[12px] bg-white border-2 border-emerald-500/40 text-emerald-700 text-[13px] font-bold hover:border-emerald-600 transition-all flex items-center gap-2 mr-2 flex-shrink-0"
            >
              <Radio size={15} strokeWidth={2} /><span>Tablero vivo</span>
            </button>
          )}
          {!rightPanelContent && modo === 'drag' && onTerminarDia && (
            <button
              onClick={onTerminarDia}
              className="h-[40px] px-4 rounded-[12px] bg-white border-2 border-knavy/30 text-knavy text-[13px] font-bold hover:border-knavy transition-all flex items-center gap-2 flex-shrink-0"
            >
              <Flag size={15} strokeWidth={2} /><span>Terminar día</span>
            </button>
          )}
          {!rightPanelContent && modo !== 'drag' && modo !== 'cong' && modo !== 'flota' && modo !== 'cal' && modo !== 'plan' && (
            <button
              onClick={onCalcular}
              className="h-[40px] px-6 rounded-[12px] bg-knavy text-white text-[14px] font-bold transition-all active:scale-[0.97] hover:bg-knavy/90 flex items-center gap-2 flex-shrink-0"
            >
              <Truck size={15} strokeWidth={2} /><span>Calcular Rutas</span>
            </button>
          )}
          {modo !== 'cong' && modo !== 'flota' && modo !== 'cal' && modo !== 'plan' && (
            <button
              onClick={onLimpiar}
              className="h-[40px] px-4 rounded-[12px] bg-kbg border border-black/[0.10] text-kmuted text-[13px] font-semibold hover:text-ktext hover:border-black/[0.18] transition-all flex-shrink-0"
            >
              Limpiar
            </button>
          )}
        </div>
      </div>}

      {errorsBanner}

      {/* Content area — el contenido y el mapa van LADO A LADO, con la manija entre los dos.
          Antes el mapa era una cortina superpuesta que tapaba la mitad derecha del Enrutador
          (botones, tarjetas, la tabla del Plan): se veía y no se podía usar. Ahora abrir el mapa
          angosta el contenido en vez de taparlo. `getBoundingClientRect` de esta fila sigue siendo
          lo que usa el arrastre para calcular el %, así que el redimensionado no cambia. */}
      <div ref={contentRowRef} className="flex-1 flex overflow-hidden min-h-0">
        <div className="flex flex-col overflow-hidden min-w-0" style={{ flex: '1 1 0%' }}>
      {modo === 'flota' ? flotaTabContent
      : modo === 'v2' ? (
        <div className="flex-1 overflow-hidden">
          {segundaVueltaContent}
        </div>
      ) : modo === 'cal' ? (
        calTabContent
      ) : modo === 'plan' ? (
        <div className="flex-1 overflow-hidden bg-white">
          <PlanificadorTab gps={gps} tiendas={tiendas} fecha={fecha} userId={userId} onPlanRutas={onPlanRutas} legDataByRoute={planLegsByRoute} kmByRoute={planKmByRoute} onResumen={onResumenPlan} vistaA={sinBarra} />
        </div>
      ) : modo === 'cong' ? (
        <div ref={dragScrollRef} className="flex-1 overflow-y-auto">
          <div className="p-4">
            <ManualDispatch vistaA={sinBarra} frio fase={faseCongVista} ordenManual={ordenManual} onOrdenManual={onOrdenManual} calT={calTCong} flota={flota} gps={gps} tiendas={tiendas} cd={cd}
              asignaciones={asignacionesCong} onAsignaciones={onAsignacionesCong}
                seleccion={seleccionCong} onToggleSeleccion={onToggleSeleccionCong}
              onCalcular={() => {}} hideCalcular
                pool={pool} onPool={onPool} todaLaFlota={todaLaFlota} onTodaLaFlota={onTodaLaFlota}
              camionSeleccionado={camionSeleccionado} camionSeleccionadoKm={camionSeleccionadoKm} onSelectTruck={onSelectTruck}
              scrollContainerRef={dragScrollRef}
              onToggleFlota={onToggleFlota} ordenActivacion={ordenActivacion}
              // Cerrar camión: existía solo en DESPACHO. Sin esto, en CONGELADOS se podía armar
              // el camión pero no emitir su manifiesto — la carga quedaba asignada y nada más.
              onCerrarCamion={onCerrarCamionCong} onVerManifiesto={onVerManifiesto} onReabrirCamion={onReabrirCamionCong}
              cerrarSel={cerrarSelCong}
              onToggleCerrarSel={onToggleCerrarSelCong}
              onCerrarVarios={onCerrarVariosCong}
              esCerrada={esCerradaCong}
              zonasCfg={zonasCfg} {...gente('cong')} />
          </div>
        </div>
      ) : rightPanelContent ? (
        <div className="flex-1 overflow-hidden">
          {rightPanelContent}
        </div>
      ) : (
        <div ref={dragScrollRef} className="flex-1 overflow-y-auto">

          {/* DESPACHO MODE */}
          {modo === 'drag' && (
            <div className="p-4">
              <ManualDispatch
                vistaA={sinBarra}
                fase={faseVista}
                ordenRuta={ordenRuta}
                ordenManual={ordenManual}
                onOrdenManual={onOrdenManual}
                calT={calT}
                flota={flota}
                gps={gps}
                tiendas={tiendas}
                cd={cd}
                paradas={paradasAdicionales}
                asignaciones={manualAsignaciones}
                onAsignaciones={onAsignaciones}
                seleccion={seleccionSeco}
                onToggleSeleccion={onToggleSeleccionSeco}
                onCalcular={onCalcularManual}
                onEliminarParada={onEliminarParada}
                pool={pool} onPool={onPool} todaLaFlota={todaLaFlota} onTodaLaFlota={onTodaLaFlota}
                camionSeleccionado={camionSeleccionado}
                camionSeleccionadoKm={camionSeleccionadoKm}
                onSelectTruck={onSelectTruck}
                scrollContainerRef={dragScrollRef}
                onAsignar={onAsignar} onReasignarTodo={onReasignarTodo}
                iaLoading={iaLoading}
                onToggleFlota={onToggleFlota}
                ordenActivacion={ordenActivacion}
                onCerrarCamion={onCerrarCamion}
                onVerManifiesto={onVerManifiesto}
                onReabrirCamion={onReabrirCamion}
                cerrarSel={cerrarSel}
                onToggleCerrarSel={onToggleCerrarSel}
                onCerrarVarios={onCerrarVarios}
                esCerrada={esCerrada}
                zonasCfg={zonasCfg}
                hideCalcular
                terminadas={terminadas}
                pesaje={pesaje}
                onVerDetalle={onVerDetalle}
                {...gente('seco')}
              />
            </div>
          )}

          {/* MANUAL MODE */}
          {modo === 'man' && (
            <div className="p-6 max-w-[680px]">
              <div className="text-[11px] font-semibold text-kmuted uppercase tracking-wider mb-3">Ingreso manual</div>
              <ManualMode value={manualText} onChange={onManual} calT={calT} modo={modo} />
            </div>
          )}
        </div>
      )}
        </div>
        {/* EL MAPA. Columna propia a la derecha, después de la manija: nunca tapa el contenido.
            SIN condicional de montaje: colapsar es poner el ancho en 0, no sacar el panel del
            árbol. Desmontarlo pierde el dedupe de Directions y cada vuelta se factura de nuevo.
            La manija queda FUERA del panel para seguir visible y pulsable cuando el mapa mide 0.
            `aria-hidden` + `inert` lo sacan del foco y del lector de pantalla mientras mide 0. */}
        {mapPanel && (
          <>
            {mapDivider}
            <div
              className="flex-shrink-0 overflow-hidden border-l border-black/[0.09]"
              style={{
                width: anchoCortina({ colapsada: hideMap, completa: mapCompleta, pct: mapPct }),
                borderLeftWidth: hideMap ? 0 : undefined,
                // SE CORRE, no salta. Mientras se arrastra NO se anima: el ancho sigue al dedo.
                transition: mapArrastrando ? undefined : `width ${CORTINA_MS}ms ease`,
              }}
              aria-hidden={hideMap || undefined}
              inert={hideMap || undefined}
            >
              {mapPanel}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
