'use client';
import { useState, useEffect, useRef, useMemo, useCallback, type Dispatch, type SetStateAction } from 'react';
import { usePestanaRecordada } from '@/hooks/usePestanaRecordada';
import { useAuth } from '../../../components/AuthProvider';
import { useAsignacionAutomatica } from '@/hooks/useAsignacionAutomatica';
import { puedeCambiarAuto, motivoBloqueoAuto, puedeAsignarSolo } from './utils/autoAsignar';
import InputSection   from './components/InputSection';
import DespachoHeader, { HeaderFields, AutoAsignarToggle, RefreshButton } from './components/DespachoHeader';
import MarcoEnrutador, { AccionMenu } from './components/MarcoEnrutador';
import { useVistaEnrutador } from './utils/vistaEnrutador';
import { detalleTipo, type TipoDespacho } from './utils/despachoUnificado';
import { pesajePorTienda, type PesajeTienda, type FilaPesaje } from './utils/pesajePicking';
import { detallesPorTienda, type DetalleTienda, type FilaPickingDetalle, type FilaRegistroDetalle } from './utils/detalleCarga';
import { DetalleTiendaPanel } from './components/DetalleTiendaPanel';
import CamionesDeHoy from './components/CamionesDeHoy';
import { TripulacionEditor, useCatalogoPersonal } from './components/TripulacionCampos';
import {
  vacia as tripulacionVacia, parseTripulacion, mergeTripulacion, mismaTripulacion, conCampo, deCamion,
  conTripulacion, tituloPendientes, type DiaPendiente,
  type TripulacionDia, type TableroTripulacion, type CampoTripulacion,
} from './utils/tripulacion';
import { TIENDAS as TIENDAS_NACIONAL } from '../regiones/data/tiendas';
import { bandaTablero, bandaCongelados, bandaSegundaVuelta, bandaCalendario, FUENTES_CALENDARIO, type FuenteCalendario, bandaFlota, bandaPlan, SUBS_FLOTA, type SubFlota, type ResumenPlan, fechaCabecera, diaSemana, type Banda, type AccionBanda } from './utils/bandaEnrutador';
import { useIsMobile } from './utils/useIsMobile';
import MapSection     from './components/MapSection';
import ResultsSection from './components/ResultsSection';
import ManualDispatch from './components/ManualDispatch';
import ManifiestoPanel from './components/ManifiestoPanel';
import ReimprimirManifiestos, { type PedidoReimpresion } from './components/ReimprimirManifiestos';
import CierreJornadaPanel from './components/CierreJornadaPanel';
import PreflightCierrePanel from './components/PreflightCierrePanel';
import TableroVivo from './components/TableroVivo';
import ComparisonView from './components/ComparisonView';
import ParadasAdicionales, { type Parada } from './components/ParadasAdicionales';

import { TIENDAS_INICIAL, GPS_INICIAL, CD_INICIAL } from './data/tiendas';
import { FLOTA_INICIAL } from './data/flota';
import { CAL_INICIAL, DNOM } from './data/calendar';
import { getDia, norm, todayStr, fechaTxt, poolPendiente, fechaTrasMedianoche } from './utils/helpers';
import { grupoArmada } from './utils/flujoArmada';
import { patentesSinManifiesto } from './utils/preflightCierre';
import { recordarFila, filaCombinada, type MemoriaSesion } from './utils/conteosPorFuente';
import { grupoCongelados } from './utils/congeladosPool';
import { reconstruirAsignaciones, type ManifiestoGuardado } from './utils/reconstruirAsignaciones';
import { esFantasmaCalT } from './utils/calTFantasma';
import { enElPool, codsEnPool, tieneCarga } from './utils/pool';
import { resumenCierre, textoResumenCierre, type ResumenCierre } from './utils/resumenCierre';
import { preflightCierre, type Preflight } from './utils/preflightCierre';
import { porTienda, aplicarRemoto, type TableroPorTienda } from './utils/tableroSync';
import { refrescarCargaTablero } from './utils/cargaDelTablero';
import { useVisibilityRefetch } from '@/hooks/useVisibilityRefetch';
import { pendientesDelPool, flotaConCapacidadRestante, fusionarAsignaciones, tableroConTrabajo, liberarCamion } from './utils/asignacionIncremental';
import { enPool, flotaDePool, type PoolScope } from './utils/poolsSeparados';
import { ordenarCalT } from './utils/ordenarCalT';
import { tiendasArmadasSinRutear } from './utils/tiendasSinRutear';
import { asignar, nn, rutasDesdeAsignaciones } from './utils/routing';
import type { Ruta, StoreItem } from './utils/routing';
import { enrutarV2, type ResultadoEnrutador } from './utils/enrutadorV2';
import { poolDesdeCalT } from './utils/poolDespacho';
import { useTiendaTerminada } from '../shared/useTiendaTerminada';
import type { ConfigZonas } from './utils/zonasTransporte';
import type { CentroideCluster } from './utils/asignarPorClusters';
import { faseEnrutador } from './utils/faseEnrutador';
import type { IAStore, IATruck } from './ia/types';
import { rutasAAsignacion, contarEdiciones } from './ia/feedback';
import { fetchAuthenticatedSheet, parseTSheetAuth, parseFSheetAuth, parseCalendarioAuth, guardarDespachoSplitFn, actualizarPionetasRMFn } from './utils/sheets';
import { splitRoutingPorTabla, buildControlRows, type Grupo, type RutaControl, type PendienteControl } from './utils/vueltaRegistro';
import { fechasBacklogV2, poolV2ParaFecha, conteoPorFecha, codsDeCierreV2 } from './utils/segundaVueltaFechas';
import { parseCerradas, serializeCerradas, mergeCerradas, parseEstadoCierres, serializeEstadoCierres, mergeEstadoCierres, firmaEstadoCierres, marcarCerradas, marcarReabierta, type MarcasCierre, isCerrada, rutasNoCerradas, todasCerradas, normPatente, codsEnCerradas, preservarCerradas } from './utils/cierrePorVehiculo';
import { fetchCounts, subscribeToSesion } from '../../../lib/despachoSesion';
import { pushSessionState, pushSessionStateResult, fetchSessionState, subscribeToSessionState, fetchUnregisteredRutasDays, fetchPendientesV2Pasadas, type PendienteV2 } from '../../../lib/userSessionState';
import { supabase } from '../../../lib/supabase';
import { fetchCalendarioSupa, subscribeToCalendarioSupa } from '../../../lib/calendarioSync';
import { writeCalendario } from '../utils/useCalendario';
import { reaplicarCounts } from './utils/reaplicarCounts';
import { useDayRollover } from '@/hooks/useDayRollover';
import type { SesionRow } from '../../../lib/despachoSesion';
import type { TiendaInfo } from './data/tiendas';
import type { Vehiculo } from './data/flota';
import { fechaChile } from '@/lib/fechaChile';
import { fechaSalida, type TipoCarga } from './utils/fechaSalida';
import { buildControlCongeladosRows } from '../congelados/utils/controlCongelados';
import {
  seleccionInicial, alternar, serializarSeleccion, parseSeleccion,
  mergeSeleccion, mismaSeleccion, firmaSeleccion, debeAplicarRemoto,
  leerCacheSeleccion, guardarCacheSeleccion,
} from './utils/flotaPorTablero';
import { aplicarCargaDelDia } from './utils/cargaFechaPasada';
import { unirBacklog } from './utils/backlogSegundaVuelta';
import { fetchBacklogCalculado } from '@/lib/backlogV2';
import { toast } from 'sonner';
import { confirmar } from '../shared/confirmar';
import { pedidoReabrirCamion, avisoNoReabierto } from './utils/reabrirCamion';
import { EnCampana } from '@/components/campana/EnCampana';
import { cerrarCampana } from '@/components/campana/avisosCampana';

type CalRecord = Record<string, { rm: string[]; costa: string[]; fal: string[] }>;
// [Enrutador V2] Interruptor del motor geográfico nuevo. En true usa enrutarV2 (medido: 14% menos
// km que el armado manual, 31% menos que asignar(), cero llegadas fuera de ventana); en false cae a
// asignar() sin revertir el commit. asignar()/asignarPorClusters quedan como respaldo.
const ENRUTADOR_V2 = true;

/** [Fase 0] Se muestra cuando el tablero no llegó a guardarse: la pantalla dejaría de reflejar la base. */
/** [Revisión fase 3] El cierre de un camión no llegó a los demás equipos: pueden moverle carga. */
const AVISO_CIERRE_NO_SINCRONIZADO = 'El cierre del camión no se sincronizó. Otros dispositivos pueden no verlo como cerrado — revisa tu conexión.';
const AVISO_NO_GUARDADO = 'No se pudo guardar el tablero. Lo que ves puede no estar en la base — revisa tu conexión y vuelve a mover algo para reintentar.';

type CalData   = { on: boolean; p: number; b: number; c: number; ch: number; g?: string };

/** Mañana, `AAAA-MM-DD`, igual que la cabecera clásica. */
function mananaStr(): string {
  const d = new Date(); d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function mergeCalT(
  newCal: CalRecord,
  fechaStr: string,
  prevCalT: Record<string, CalData>,
): Record<string, CalData> {
  const dia = getDia(fechaStr);
  const calDia = (newCal[dia] || newCal.LU || {}) as Record<string, string[]>;

  // Build map cod → grp for all stores in newCal for this day
  const newStoreMap = new Map<string, string>();
  ['rm', 'costa', 'fal'].forEach(grp => {
    (calDia[grp] || []).forEach(c => {
      if (c && c.length >= 2) newStoreMap.set(c, grp);
    });
  });

  const next: Record<string, CalData> = {};

  // Phase 1: keep prevCalT stores still in newCal — preserves prevCalT insertion order
  Object.keys(prevCalT).forEach(c => {
    const grp = newStoreMap.get(c);
    if (grp !== undefined) {
      next[c] = { ...prevCalT[c], g: grp };
      newStoreMap.delete(c);
    }
  });

  // Phase 2: append brand-new stores from newCal not previously seen
  // `on: true` = "está en el pool de hoy". Sin carga todavía no entra a ningún cálculo (todos los
  // consumidores piden `enElPool`, que exige carga), así que esto no ensancha nada: solo deja de
  // depender del filtro de grupo, que no tiene por qué decidir qué se despacha.
  newStoreMap.forEach((grp, c) => {
    next[c] = { on: true, p: 0, b: 0, c: 0, ch: 0, g: grp };
  });

  // Phase 3: preserve manual / non-empty stores removed from newCal
  Object.keys(prevCalT).forEach(c => {
    // Antes preguntaba solo por pallets y bultos: una tienda con SOLO chocolates o SOLO
    // contenedores que salía del calendario a mitad de día se descartaba entera.
    if (!next[c] && (prevCalT[c].g === 'manual' || tieneCarga(prevCalT[c]))) {
      next[c] = prevCalT[c];
    }
  });

  return next;
}

interface Results {
  ts: StoreItem[];
  rutas: Ruta[];
  extGps?: Record<string, number[]>;
  extTiendas?: Record<string, TiendaInfo & { _parada?: boolean; _tipo?: string; _desc?: string }>;
}

interface ComparisonData {
  manual: Ruta[];
  optima: Ruta[];            // columna alternativa: propuesta IA o, si la IA no está, optimizador GPS
  ts: StoreItem[];
  extGps?: Record<string, number[]>;
  extTiendas?: Record<string, TiendaInfo>;
  rebalanceada?: boolean;
  // Fase 4 PR-B: transparencia del motor de la columna alternativa.
  fuenteAlt: 'ia' | 'gps';   // qué motor produjo `optima` (IA o el optimizador GPS de respaldo)
  iaCargando?: boolean;      // true mientras se consulta la IA en segundo plano (muestra GPS entretanto)
  iaError?: string;          // si la IA falló → se cayó a GPS; se avisa al usuario
  // Feedback: tiendas que el motor dejó fuera A PROPÓSITO (no caben / sin flota). Se guardan para
  // EXCLUIRLAS del cálculo de coincidencia: bien mandadas a 2ª vuelta no son un desacuerdo.
  segundaVuelta?: StoreItem[];
  sinFlota?: StoreItem[];
}

type PendientesGuardados = { savedAt: string; stores: { c: string; p: number; b: number; ch: number }[] };

// Los modos del Enrutador. Los seis primeros son las pestañas de InputSection (ver MODES ahí).
//
// 'man' NO está en los recordables a propósito: es un modo al que se ENTRA por una acción
// —cargar los pendientes de 2ª vuelta—, no una pestaña. Volver ahí tras recargar dejaría una
// pantalla de texto vacía, porque el texto no se guarda.
type ModoEnrutador = 'drag' | 'cong' | 'v2' | 'flota' | 'plan' | 'cal' | 'man';
const MODOS_RECORDABLES: readonly ModoEnrutador[] = ['drag', 'cong', 'v2', 'flota', 'plan', 'cal'];

export default function RutasScreen() {
  const { user, profile } = useAuth();
  const userId = user?.id;
  useDayRollover();  // recarga al cruzar medianoche → evita arrastrar tiendas/cantidades de ayer

  const [pendientes, setPendientes] = useState<PendientesGuardados | null>(() => {
    try {
      if (typeof window === 'undefined') return null;
      const raw = localStorage.getItem('despacho_pendientes');
      if (!raw) return null;
      const data = JSON.parse(raw) as PendientesGuardados;
      const today = fechaChile();
      return data.savedAt && data.savedAt !== today && data.stores?.length > 0 ? data : null;
    } catch { return null; }
  });
  const [showPendientesModal, setShowPendientesModal] = useState(false);

  // 2ª vuelta: pendientes cross-device (keyed by dispatch fecha, NOT today)
  const [pendientesV2, setPendientesV2] = useState<{ c: string; p: number; b: number; ch: number }[]>([]);
  // Cierre de jornada: marca cross-device de "listo por hoy" (keyed by dispatch fecha)
  const [cerrado, setCerrado] = useState(false);

  const [tiendas, setTiendas] = useState<Record<string, TiendaInfo>>(() => ({ ...TIENDAS_INICIAL }));
  const [gps,     setGps]     = useState<Record<string, number[]>>(() => ({ ...GPS_INICIAL }));
  const cdRef                 = useRef<number[]>([...CD_INICIAL]);
  const [flota,   setFlota]   = useState<Vehiculo[]>(() => FLOTA_INICIAL.map(v => ({ ...v })));
  // [E8] Config de zonas (capa 3): etiqueta zona·modo y aviso de transportista por camión en el tablero.
  const [zonasCfg, setZonasCfg] = useState<ConfigZonas | undefined>(undefined);
  // [F2] patente→ts de activación (ordena los camiones). Persiste en localStorage → sobrevive al
  // recargar en este equipo (no se sincroniza cross-device: es una comodidad de armado local).
  const [flotaActivadaEn, setFlotaActivadaEn] = useState<Record<string, number>>(() => {
    if (typeof window === 'undefined') return {};
    try { return JSON.parse(localStorage.getItem('flotaOrdenActivacion') || '{}') as Record<string, number>; } catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem('flotaOrdenActivacion', JSON.stringify(flotaActivadaEn)); } catch {}
  }, [flotaActivadaEn]);
  // [Asignación automática] Interruptor para el efecto de más abajo que completa el tablero solo
  // cuando llega carga nueva de Bodega. Por defecto ON (comportamiento de siempre); apagarlo deja
  // que el coordinador arme todo a mano sin que el sistema le "adelante" camiones.
  //
  // COMPARTIDO por todo el equipo (`config_despacho`), no una preferencia de este navegador. Antes
  // vivía en localStorage y eso rompía justo en el caso que importa: alguien lo apagaba para armar
  // a mano, y en el equipo de al lado seguía en ON adelantando camiones sobre su armado.
  const { activo: asignacionAutomatica, confirmado: autoConfirmado, guardar: guardarAuto } = useAsignacionAutomatica();
  const puedeAuto = puedeCambiarAuto(profile?.role);
  const [cal,     setCal]     = useState<CalRecord>(() => {
    // Fast-path: use localStorage cache written by the Calendario de Abastecimiento (if fresh)
    try {
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem('_calCentral');
        if (raw) {
          const { cal: cached, ts } = JSON.parse(raw) as { cal: CalRecord; ts: number };
          if (Date.now() - ts < 60 * 60 * 1000) return cached;
        }
      }
    } catch {}
    return JSON.parse(JSON.stringify(CAL_INICIAL));
  });

  // Las pestañas del Enrutador. Se recuerda cuál mirabas: recargar estando en PLAN te devolvía
  // a DESPACHO, y recargar es lo primero que uno hace cuando algo se ve raro.
  const [modo,       setModo]       = usePestanaRecordada<ModoEnrutador>('enrutador_modo', MODOS_RECORDABLES, 'drag');
  // Vista clásica o nueva («Un paso a la vez»). Solo cambia lo que se dibuja arriba del tablero.
  const [vista, setVista] = useVistaEnrutador();
  // [Vista nueva · Flota] La sección de Flota se elige en la banda, y «Quién maneja» le cuenta
  // a la banda qué rutas siguen sin conductor.
  const [flotaSub, setFlotaSub] = useState<SubFlota>('dia');
  // [Vista nueva · Calendario] Seco o Congelados se elige en la banda; el calendario que muestra
  // la pestaña le dice a la banda cuántas tiendas reparte el día que sale.
  const [calFuente, setCalFuente] = useState<FuenteCalendario>('despacho');
  const [calResumen, setCalResumen] = useState<CalRecord | null>(null);
  // [Vista nueva · Calendario] El día elegido en la lista; sin elegir, el que sale en la cabecera.
  const [calDiaElegido, setCalDiaElegido] = useState<string | null>(null);
  // [Vista nueva · Plan] Lo que el Planificador tiene armado; hasta que monta, «sin rutas».
  const [resumenPlan, setResumenPlan] = useState<ResumenPlan>({ rutas: 0, paradas: 0, activa: 'Ruta 1', orden: 'ventanas', conEtas: false, tarde: [] });
  const [resumenFlota, setResumenFlota] = useState<{ rutas: number | null; sinConductor: string[] }>({ rutas: null, sinConductor: [] });
  const [calT,       setCalT]       = useState<Record<string, CalData>>({});
  // "Tienda Terminada" (marcador manual de Bodega, ver useTiendaTerminada) — filtro ORTOGONAL a
  // enElPool, solo para el tablero y la generación de rutas: sin esto, un despachador podía
  // armar una ruta con una tienda que Bodega seguía cargando, y el conteo crecía después de
  // armada la ruta (el camión terminaba necesitando más pallets de los planeados). A propósito
  // NO afecta preflightCierre/resumenCierre ni el backlog de tiendasArmadasSinRutear — esos deben
  // seguir viendo TODO lo que tiene carga hoy, para que se note si algo quedó sin marcar.
  const { terminadas: terminadasInfo } = useTiendaTerminada();
  const terminadas = useMemo(
    () => new Set([...terminadasInfo.entries()].filter(([, v]) => v.terminada).map(([cod]) => norm(cod))),
    [terminadasInfo],
  );
  const [supervisor, setSupervisor] = useState('');
  const [fecha,      setFecha]      = useState(todayStr);
  // [Fecha atascada en "ayer"] `fecha` arranca en `todayStr()` una sola vez al montar y nadie la
  // revisa de nuevo — si la pestaña queda abierta de un día para el otro (el puesto de despacho
  // no se recarga), todo lo que se cierre/guarde esa mañana queda con la fecha vieja: invisible
  // para /conductor-hub, que filtra por el día real. Caso real: VKDZ85, 2026-09-22.
  // `useDayRollover()` (abajo) ya recarga la página al cruzar medianoche, pero depende de que el
  // navegador dispare visibilitychange/focus — verificado en producción que eso puede no pasar.
  // Este chequeo es el respaldo directo sobre `fecha`, con su propio intervalo (no depende de
  // que el reload de arriba haya disparado): solo la adelanta si seguía apuntando al "hoy" viejo,
  // nunca si alguien abrió a mano un día pasado (`fechaTrasMedianoche` explica la regla).
  const creidaHoyRef = useRef(todayStr());
  useEffect(() => {
    const check = () => {
      const real = todayStr();
      setFecha(prev => fechaTrasMedianoche(prev, creidaHoyRef.current, real));
      creidaHoyRef.current = real;
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    const id = setInterval(check, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      clearInterval(id);
    };
  }, []);
  // Corrección manual del día de despacho. null = usar el calculado por `fechaSalida`. Existe
  // porque los feriados NO están modelados: el viernes 18/09/2026 es Fiestas Patrias y la regla
  // de "día hábil siguiente" lo daría por bueno.
  const [salidaManual, setSalidaManual] = useState<string | null>(null);
  const tipoCargaActivo: TipoCarga = modo === 'cong' ? 'congelados' : 'seco';
  /** El día de despacho de un armado dado. La corrección manual solo vale para el día abierto en
   *  la cabecera: arrastrarla a otro día (la 2ª vuelta arma sobre el de hoy) sería inventar. */
  const despachoDe = (armado: string) =>
    (salidaManual && armado === fecha) ? salidaManual : fechaSalida(armado, tipoCargaActivo);
  /** El de un manifiesto de CONGELADOS, mirando la pestaña que sea. `despachoDe` sigue la pestaña
   *  abierta, y el manifiesto de congelados se guardaba con la regla del seco cuando no era la de
   *  Congelados: todos los viernes de oct–nov 2026 (2, 16, 23 oct; 6, 13, 20 nov) quedaron saliendo
   *  el sábado, que la flota interna no trabaja. /conductor-hub busca por ese día. */
  const despachoCongDe = (armado: string) =>
    (salidaManual && armado === fecha && modo === 'cong') ? salidaManual : fechaSalida(armado, 'congelados');
  const [manualText, setManualText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [iaLoading] = useState(false); // (LLM parkeado; el botón "Asignar" usa clusters instantáneos)
  // Días PASADOS con asignaciones en el Enrutador pero sin registrar (aviso de recuperación).
  const [unregisteredDays, setUnregisteredDays] = useState<string[]>([]);

  const [results, setResults]           = useState<Results | null>(null);
  const kmTotalRealRef                  = useRef<number | null>(null);
  // Filtro de grupo (RM/COSTA/REGIONES) de DespachoHeader — antes vivía dentro de
  // InputSection (sidebarFilter); ahora la barra global lo controla y el board DESPACHO
  // (ManualDispatch, vía InputSection) solo lo consume para filtrar el pool "Sin asignar".
  // [Pools] Pool activo del tablero. Regiones y RM/Costa se arman en momentos distintos del día.
  const [pool, setPool] = useState<PoolScope>('rm-costa');
  // Escape hatch: mostrar camiones de transportistas no habilitadas para el pool (casos puntuales).
  const [todaLaFlota, setTodaLaFlota] = useState(false);
  // Camión elegido en el tablero DESPACHO (click en la tarjeta) para previsualizar su ruta
  // en el mapa ANTES de calcular — se limpia al cambiar de tab o al limpiar el tablero.
  const [camionSeleccionado, setCamionSeleccionado] = useState<string | null>(null);
  // [Cerrar en masa] Patentes marcadas para cerrar de una en el tablero DESPACHO. Se limpia al cambiar de fecha.
  const [cerrarSel, setCerrarSel] = useState<Set<string>>(new Set());
  // Km real (Google Directions) de esa preview — se muestra en la tarjeta del camión
  // elegido. null mientras el mapa todavía no resuelve la ruta (o no hay camión elegido).
  const [previewKm, setPreviewKm] = useState<number | null>(null);
  // [Planificador] Ruta ordenada + partida del tab PLAN, para dibujarla en el MapSection fijo.
  const [planRutas, setPlanRutas] = useState<Ruta[]>([]);
  const [planCd,    setPlanCd]    = useState<number[] | null>(null);
  // Paradas por DIRECCIÓN del planificador (coords + nombre) que el mapa no conoce por catálogo.
  const [planExt,   setPlanExt]   = useState<{ gps: Record<string, number[]>; tiendas: Record<string, TiendaInfo>; horario?: { salidaMin: number; servicioMin: number } }>({ gps: {}, tiendas: {} });
  // Km real + tiempo por tramo (Google Directions) de las rutas del Planificador, POR ÍNDICE de
  // ruta (el mapa dibuja varias). Se calculan al dibujar y suben por onKmReady.
  const [planLegsByRoute, setPlanLegsByRoute] = useState<Record<number, { dist: string; dur: string; durSec?: number }[]>>({});
  const [planKmByRoute,   setPlanKmByRoute]   = useState<Record<number, number>>({});
  // (El divisor board ↔ mapa vive ahora en InputSection: el mapa es la columna derecha del
  //  contenido, con los tabs a ancho completo arriba.)
  // Km real + detalle por tramo del mapa persistente (MapSection) — antes vivía dentro de
  // ResultsSection (que montaba su propio MapSection); ahora el mapa es un panel fijo fuera
  // de ResultsSection, así que el resultado se sube acá y baja a ResultsSection por props.
  const [kmPorRuta,      setKmPorRuta]      = useState<Record<number, number>>({});
  const [legDataPorRuta, setLegDataPorRuta] = useState<Record<number, {dist: string; dur: string; durSec?: number}[]>>({});
  const comparacionTokenRef             = useRef(0); // evita que una respuesta IA vieja pise una comparación nueva
  // [Feedback motor] fecha para la que ya se grabó feedback en esta sesión — evita que "Terminar día"
  // (cobertura modo drag) duplique la fila cuando el día ya se registró desde la vista de comparación.
  const feedbackFechaRef                = useRef<string | null>(null);
  const [updateStatus,  setUpdateStatus]  = useState('idle');
  const [historialStatus, setHistorialStatus] = useState('idle');
  const [flotaStatus, setFlotaStatus]     = useState('idle');
  const [historialMsg,  setHistorialMsg]  = useState('');
  // [Fase 1] Resumen de lo que se acaba de cerrar. Estado y banner propios: `historialMsg` se
  // renderiza dentro de ResultsSection, que solo se monta si hay resultados calculados — en el
  // flujo del tablero no los hay, así que ahí el mensaje sería invisible.
  const [cierreResumen, setCierreResumen] = useState<(ResumenCierre & { error?: string }) | null>(null);
  // [Fase 5] Lo que se va a registrar, revisado ANTES de escribir. El resumen de la fase 1 llega
  // tarde por definición: para cuando lo lees, los manifiestos ya salieron. Mientras esto no sea
  // null, el panel de confirmación está arriba y nada se ha escrito todavía.
  const [preflight, setPreflight] = useState<Preflight | null>(null);

  const [manualAsignaciones, setManualAsignaciones] = useState<Record<string, StoreItem[]>>({});
  // [E4·4b] Clusters históricos ("líneas" del coordinador) para la auto-asignación instantánea.
  const [clusters, setClusters] = useState<{ clusterDeTienda: Record<string, number>; centroides: Record<number, CentroideCluster> } | null>(null);
  const clustersRef = useRef<typeof clusters>(null);
  clustersRef.current = clusters;
  // ── Tab CONGELADOS (Enrutador): pool + asignación PARALELOS al despacho SECO ──
  // calTCong se alimenta SOLO de las filas de despacho_sesion con fuente 'congelados-*'
  // (bodega CONGELADOS, PR #341) — las cajas vienen en `bultos`. asignacionesCong es local
  // (v1 efímero: la asignación de congelados a camiones todavía no genera manifiesto; ese es
  // el follow-up 7b-iii). NO comparte estado con el pool seco (calT/manualAsignaciones).
  const [calTCong,         setCalTCong]         = useState<Record<string, CalData>>({});
  // [Fase 3] El tablero de CONGELADOS ahora se guarda y se sincroniza igual que el seco. Antes era
  // `useState` a secas: las cantidades sí llegaban a la base, pero A QUÉ CAMIÓN va cada tienda se
  // perdía al recargar la página — no digamos entre dispositivos. El propio comentario de arriba lo
  // admitía ("es local, v1 efímero"). Usa la misma fuente por fecha y el mismo merge por tienda.
  const [asignacionesCong, setAsignacionesCong] = useState<Record<string, StoreItem[]>>({});
  const baseCongRef       = useRef<TableroPorTienda>({});
  /** Fecha cuyo tablero de CONGELADOS se cargó con éxito. Propia: si la comparara con la del
   *  tablero seco, un fallo al cargar el seco dejaría a congelados sin poder guardarse. */
  const fechaCargadaCongRef = useRef<string | null>(null);
  const lastPushedCongRef = useRef<string>('');
  const isCongInitRef     = useRef(false);
  const debounceCongRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Manifiestos YA guardados para la fecha (fuente de verdad persistente, cross-device). Se usan
  // para un banner "ya hay manifiestos guardados" y para reconstruir el tablero si hiciera falta
  // (p. ej. al abrir desde otro dispositivo y ver el lienzo vacío). No pisa el flujo de armado.
  const [manifiestosGuardados, setManifiestosGuardados] = useState<ManifiestoGuardado[]>([]);
  // Se sube al cerrar un panel de manifiestos: lo recién cerrado tiene que aparecer en
  // «Ver manifiestos» sin recargar la página.
  const [recargaGuardados, setRecargaGuardados] = useState(0);
  // [Reimprimir manifiestos] Lista de manifiestos ya guardados de un día, para volver a verlos e
  // imprimirlos después de cerrar el camión. Ver components/ReimprimirManifiestos.
  const [reimpresion, setReimpresion] = useState<PedidoReimpresion | null>(null);
  // Fase B: patentes CERRADAS individualmente en 1ª vuelta (cierre por vehículo), keyed por fecha.
  // Cross-device vía shared_session_state fuente 'rutas_cerradas'. El registro global SALTA estas
  // rutas (HISTORIAL append-only) y el día se marca 'rutas_reg' solo cuando TODAS están cerradas.
  const [cerradasV1, setCerradasV1] = useState<Set<string>>(new Set());
  // ── Qué camiones usa cada tablero ────────────────────────────────────────────────────────
  // `en_servicio` (v.on) es global y se queda así: un camión roto está roto para los dos. Lo que
  // se separa es CUÁL uso en cada tablero — antes eran el mismo interruptor, y apagar los de Luis
  // Fica en Congelados los apagaba también en Despacho, para todos y para el día siguiente.
  // `null` = todavía no se leyó lo guardado; ahí no se pinta selección para no esconder camiones.
  //
  // Arranca de la COPIA LOCAL del día, no en `null`. Sin eso, la primera pintada mostraba todos los
  // camiones activos —`visiblesEnTablero` con `undefined` cae al `v.on`— y un segundo después, al
  // llegar lo guardado, la lista cambiaba sola: los "vehículos que aparecen y desaparecen" cada vez
  // que se abre el Enrutador. La copia es por día, así que otro día no hereda nada y se comporta
  // como antes. El servidor sigue mandando; solo se arranca mucho más cerca.
  const [selSeco, setSelSeco] = useState<Set<string> | null>(() => leerCacheSeleccion('seco', fecha));
  const [selCong, setSelCong] = useState<Set<string> | null>(() => leerCacheSeleccion('congelados', fecha));
  // Base del merge de tres vías + corta-ecos, por tablero. Misma mecánica que `baseManualRef`:
  // la base es lo que el SERVIDOR tiene, nunca el resultado del merge.
  // `listo` = el fetch inicial de este tablero ya volvió. Sin eso, un evento del canal que llegue
  // antes fusionaría contra una base VACÍA, y con base vacía el merge devuelve la unión de los dos
  // lados (no puede distinguir "no lo toqué" de "lo agregué yo"): un camión que el otro equipo
  // acaba de sacar volvía, y encima se empujaba. Ver `debeAplicarRemoto`.
  const selSyncRef = useRef<Record<'seco' | 'congelados', { base: Set<string>; firma: string; listo: boolean }>>({
    seco:       { base: new Set(), firma: '', listo: false },
    congelados: { base: new Set(), firma: '', listo: false },
  });
  // Espejo de la selección vigente. El merge remoto necesita leer lo local, y hacerlo dentro de un
  // `setState(prev => …)` obligaría a empujar y guardar DENTRO del updater — que React puede correr
  // dos veces y mandaría el push duplicado. Mismo patrón que `cerradasV1Ref`.
  const selSecoRef = useRef(selSeco);
  const selCongRef = useRef(selCong);
  useEffect(() => { selSecoRef.current = selSeco; }, [selSeco]);
  useEffect(() => { selCongRef.current = selCong; }, [selCong]);

  // [Fondo/cola] Camiones cuyo orden de carga lo decidió una persona. Viaja entre equipos con el
  // mismo contrato que las cerradas —un conjunto de patentes— porque tiene el mismo problema: si el
  // otro dispositivo no se entera, cierra el camión recalculando y le pisa el orden que se armó a
  // mano mirando el andén.
  const [ordenManual, setOrdenManual] = useState<Set<string>>(new Set());
  const ordenManualRef = useRef<Set<string>>(ordenManual);
  useEffect(() => { ordenManualRef.current = ordenManual; }, [ordenManual]);
  const marcarOrdenManual = useCallback((patente: string) => {
    setOrdenManual(prev => {
      if (prev.has(normPatente(patente))) return prev;
      const next = new Set(prev).add(normPatente(patente));
      void pushSessionState('orden_manual', serializeCerradas(next), userId, fecha);
      return next;
    });
  }, [userId, fecha]);

  const [cerradasCong, setCerradasCong] = useState<Set<string>>(new Set());
  const cerradasCongRef = useRef<Set<string>>(cerradasCong);
  useEffect(() => { cerradasCongRef.current = cerradasCong; }, [cerradasCong]);
  /** Manifiestos de congelados recién cerrados, para abrir el panel. */
  const [manifiestoCong, setManifiestoCong] = useState<Ruta[] | null>(null);
  const [cerrarSelCong, setCerrarSelCong] = useState<Set<string>>(new Set());
  // Espejo síncrono de `cerradasV1`. El cierre EN MASA cierra N camiones en un mismo tick (forEach):
  // si cada cierre mergeara sobre el `cerradasV1` del closure (congelado del render), cada uno pisaría
  // al anterior y quedaría solo la última patente (bug "solo se cierra uno"). El ref acumula al toque.
  const cerradasV1Ref = useRef<Set<string>>(cerradasV1);
  useEffect(() => { cerradasV1Ref.current = cerradasV1; }, [cerradasV1]);
  // ── Tab "2ª VUELTA": pendientes de días anteriores, board y manifiesto AISLADOS del día actual ──
  const [pendientesV2Origen, setPendientesV2Origen] = useState<PendienteV2[]>([]);
  // Tablero V2 por FECHA de origen: fecha → (patente → tiendas). Antes era plano (patente → tiendas)
  // y sumaba todas las fechas por código; ahora cada fecha se asigna y cierra por separado.
  const [asignacionesV2, setAsignacionesV2]         = useState<Record<string, Record<string, StoreItem[]>>>({});
  const [v2Fecha, setV2Fecha]                       = useState<string>(''); // sub-pestaña de fecha activa
  // [Cerrar en masa · 2ª vuelta] Despacho y Congelados ya podían elegir varios camiones y cerrarlos
  // de una; 2ª Vuelta no, y había que cerrarlos de a uno. `ManualDispatch` ya sabe hacerlo —solo
  // hay que darle `cerrarSel`/`onCerrarVarios`—, así que lo que faltaba era esto y el lote de abajo.
  const [cerrarSelV2, setCerrarSelV2] = useState<Set<string>>(new Set());
  // Con la fecha de ORIGEN: el camión se cierra hoy pero lleva la carga de ese día (ver cargaEnCamion).
  const [manifiestoV2, setManifiestoV2]             = useState<{ rutas: Ruta[]; fechaOrigen: string } | null>(null);
  // Fase B: manifiesto de un solo camión cerrado en 1ª vuelta (cierre por vehículo).
  const [manifiestoV1, setManifiestoV1]             = useState<Ruta[] | null>(null);
  // Coordenadas para la "Salida sugerida" del manifiesto de 1ª vuelta. Memoizado: el panel lo tiene
  // en las dependencias de su rebuild, y un objeto nuevo por render lo reconstruiría en cada render.
  const salidaManifiesto = useMemo(
    () => ({ gps: results?.extGps || gps, cd: cdRef.current }),
    [results?.extGps, gps],
  );
  const [comparisonData, setComparisonData] = useState<ComparisonData | null>(null);

  const [paradasAdicionales, setParadasAdicionales] = useState<Parada[]>([]);
  const paradaCounter = useRef(0);
  const [paradasOpen, setParadasOpen] = useState(false);
  // Panel de Cierre de Jornada — compartido entre ResultsSection (post-Calcular) y el
  // botón "Terminar día" del tablero DESPACHO (ver CierreJornadaPanel más abajo).
  const [cierreOpen, setCierreOpen] = useState(false);
  // Tablero vivo (motor incremental) — panel de la fase "Asignado".
  const [tableroOpen, setTableroOpen] = useState(false);
  // Contenedor con scroll real del board de 2ª vuelta — mismo motivo que en InputSection:
  // auto-scroll al arrastrar cerca del borde más confiable que buscarlo por DOM-walk.
  const v2ScrollRef = useRef<HTMLDivElement>(null);

  // [Fase 0] Última fecha cuyo tablero se leyó CON ÉXITO. El guardado solo escribe si coincide con
  // la que está en pantalla: así es imposible escribir un día que no se cargó.
  const fechaCargadaRef = useRef<string | null>(null);
  /** [Fase 0] Fecha para la que se construyó el pool actual, para rehacerlo al cambiar de día. */
  const calTFechaRef = useRef<string | null>(null);
  /** [Fase 2] Base del merge de tres vías: el tablero tal como estaba en el último sync. */
  const baseManualRef = useRef<TableroPorTienda>({});

  const fechaRef = useRef(fecha);
  useEffect(() => { fechaRef.current = fecha; }, [fecha]);
  const tiendasRef = useRef(tiendas);
  useEffect(() => { tiendasRef.current = tiendas; }, [tiendas]);

  // "Actualizar datos" ahora vive en la barra superior (app/despacho/page.tsx), no en un menú.
  // Se comunica por eventos: escuchamos `enrutador-refresh` (clic) → recargamos; y publicamos
  // `enrutador-status` para que el botón refleje loading/success/error + total de tiendas.
  const actualizarRef = useRef<() => void>(() => {});
  actualizarRef.current = () => { void handleActualizarDatos(); };
  useEffect(() => {
    const h = () => actualizarRef.current();
    window.addEventListener('enrutador-refresh', h);
    return () => window.removeEventListener('enrutador-refresh', h);
  }, []);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('enrutador-status', {
      detail: { status: updateStatus, total: Object.keys(tiendas).length },
    }));
  }, [updateStatus, tiendas]);
  // Últimas filas de despacho_sesion (de otros equipos), por cod normalizado.
  // Se re-aplican al inicializar calT desde el calendario (evita perder counts si
  // los counts llegan antes de que cargue el calendario). #4
  //
  // Son DOS memorias a propósito:
  //
  //   · `sesionPorFuenteRef` guarda las filas crudas, una por espejo de Bodega. Una tienda puede
  //     tener dos —`regiones` y `santiago`—, y antes la segunda pisaba a la primera: así 36CHL
  //     mostraba 2P·0B teniendo 4P·8B.
  //   · `sesionRowsRef` guarda UNA fila por tienda, ya combinada. Conserva la forma de siempre,
  //     así que el re-aplicado del calendario, el backlog y el cierre del día la leen igual.
  //
  // La regla de combinación (el máximo por envase, y por qué no la suma) vive en
  // `utils/conteosPorFuente.ts`, con los ocho casos reales del 29/09 como tests.
  const sesionPorFuenteRef = useRef<MemoriaSesion>(new Map());
  const sesionRowsRef      = useRef<Map<string, SesionRow>>(new Map());

  // Anota la fila cruda y deja en `sesionRowsRef` la combinada de esa tienda.
  const recordarSesion = (cod: string, row: SesionRow): SesionRow => {
    recordarFila(sesionPorFuenteRef.current, cod, row);
    const combinada = filaCombinada(sesionPorFuenteRef.current, cod) ?? row;
    sesionRowsRef.current.set(cod, combinada);
    return combinada;
  };

  const sessionRestoredRef = useRef(false);
  const restoringRef       = useRef(false);

  // ── Real-time sync: manualAsignaciones across devices ────────────
  const lastPushedManualRef = useRef<string>('');
  const debounceManualRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isManualInitRef     = useRef(false);
  // ── Real-time sync: asignacionesV2 (2ª vuelta) across devices ────
  const lastPushedV2Ref     = useRef<string>('');
  const debounceV2Ref       = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isV2InitRef         = useRef(false);

  // ── Real-time sync: cerradasV1 (patentes cerradas por vehículo) across devices ──
  const lastPushedCerradasRef = useRef<string>('');
  const isCerradasInitRef      = useRef(false);
  // [Reabrir camión] Cuándo se cerró y se reabrió cada patente. Con la unión sola, reabrir no
  // duraba: el eco del otro equipo devolvía la patente al set. Ver `mergeEstadoCierres`.
  const marcasV1Ref   = useRef<MarcasCierre>({});
  const marcasCongRef = useRef<MarcasCierre>({});

  // ── Lo mismo para CONGELADOS. Set aparte, clave aparte: los dos tableros corren en paralelo
  //    sobre la misma fecha, y una patente puede llevar seco y congelado el mismo día. Compartir
  //    el set haría que cerrar el camión en un tablero lo diera por cerrado en el otro. ──
  const lastPushedCerradasCongRef = useRef<string>('');

  // ── Sync cal from the Calendario de Abastecimiento (cross-tab) ────
  useEffect(() => {
    const handler = (e: StorageEvent) => {
      if (e.key !== '_calCentral' || !e.newValue) return;
      try {
        const { cal: newCal } = JSON.parse(e.newValue) as { cal: CalRecord; ts: number };
        setCal(newCal);
        // Merge new calendar into calT, preserving manually-entered p/b counts
        setCalT(prev => mergeCalT(newCal, fechaRef.current, prev));
      } catch {}
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }, []);

  // ── Calendario autoritativo desde la BD + Realtime cross-device ───
  // Antes el Enrutador SOLO leía el cache localStorage (_calCentral) y, si faltaba o expiraba,
  // caía al estático CAL_INICIAL. Cuando la BD tenía tiendas que el estático no (p. ej. 26ALC en
  // martes o 57CAS en Regiones), esas tiendas: (a) no aparecían en un equipo, o (b) entraban por
  // despacho_sesion pero como "extras" AL FINAL, rompiendo el orden Regiones→Costa→Santiago — y el
  // resultado difería entre PC y Mac (cada uno con su cache). Ahora traemos la verdad de la BD al
  // montar y escuchamos cambios cross-device; nunca degradamos a estático (si la BD no responde,
  // fetch=null y se conserva el cal actual).
  useEffect(() => {
    let alive = true;
    const aplicarCalBD = (dbCal: CalRecord) => {
      if (!alive) return;
      writeCalendario(dbCal);   // coherencia del cache in-memory + _calCentral (beneficia otras pestañas)
      setCal(dbCal);
      setCalT(prev => reaplicarCounts(
        mergeCalT(dbCal, fechaRef.current, prev),
        sesionRowsRef.current,
        new Set(),
        (cod) => tiendasRef.current[cod]?.sector || tiendasRef.current[cod]?.z,
      ));
    };
    fetchCalendarioSupa().then(dbCal => { if (dbCal) aplicarCalBD(dbCal); }).catch(() => {});
    const unsub = subscribeToCalendarioSupa(dbCal => aplicarCalBD(dbCal));
    return () => { alive = false; unsub(); };
  }, []);

  // ── Pre-load from Santiago dispatch ──────────────────────────────
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem('rutasInput');
      if (raw) {
        const items: StoreItem[] = JSON.parse(raw);
        if (items.length) {
          const newCalT: Record<string, CalData> = {};
          items.forEach(t => {
            newCalT[norm(t.c)] = { on: true, p: t.p, b: t.b, c: 0, ch: (t as { ch?: number }).ch ?? 0, g: 'rm' };
          });
          setCalT(newCalT);
          localStorage.removeItem('rutasInput');
        }
      }
    } catch (_) {}
  }, []);

  // ── Sync in real-time with Santiago dispatch ───────────────────
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncFromSantiago = () => {
      // One-shot: user clicked "Enrutar" in Santiago
      try {
        const raw = localStorage.getItem('rutasInput');
        if (raw) {
          const items: StoreItem[] = JSON.parse(raw);
          if (items.length) {
            const newCalT: Record<string, CalData> = {};
            items.forEach(t => {
              newCalT[norm(t.c)] = { on: true, p: t.p, b: t.b, c: 0, ch: (t as { ch?: number }).ch ?? 0, g: 'rm' };
            });
            setCalT(prev => {
              const merged = { ...prev };
              Object.keys(newCalT).forEach(key => {
                if (!merged[key] || merged[key].p !== newCalT[key].p || merged[key].b !== newCalT[key].b || merged[key].ch !== newCalT[key].ch) {
                  merged[key] = newCalT[key];
                }
              });
              return merged;
            });
            localStorage.removeItem('rutasInput');
          }
        }
      } catch (_) {}

      // Live: continuous sync from Santiago bodega item registration
      try {
        const rawCounts = localStorage.getItem('santiagoCounts');
        if (rawCounts) {
          const sc: { date?: string; counts?: Record<string, { p: number; b: number; c?: number; ch?: number }> } = JSON.parse(rawCounts);
          const todayKey = fechaChile();
          const counts = (sc.date && sc.date === todayKey)
            ? (sc.counts ?? null)
            : (!sc.date ? null : null); // reject legacy or wrong-date data
          if (counts) {
            setCalT(prev => {
              const merged = { ...prev };
              let changed = false;
              Object.entries(counts).forEach(([cod, data]) => {
                const c = norm(cod);
                const newC  = data.c  ?? 0;
                const newCh = data.ch ?? 0;
                if (merged[c]) {
                  if (merged[c].p !== data.p || merged[c].b !== data.b || merged[c].c !== newC || merged[c].ch !== newCh) {
                    merged[c] = { ...merged[c], p: data.p, b: data.b, c: newC, ch: newCh, on: data.p > 0 || data.b > 0 || newC > 0 || newCh > 0 };
                    changed = true;
                  }
                }
              });
              return changed ? merged : prev;
            });
          }
        }
      } catch (_) {}

      // Live: continuous sync from Regiones bodega item registration
      try {
        const rawRegiones = localStorage.getItem('regionesCounts');
        if (rawRegiones) {
          const rc: { date?: string; counts?: Record<string, { p: number; b: number; c?: number; ch?: number }> } = JSON.parse(rawRegiones);
          const todayKey = fechaChile();
          const counts = (rc.date && rc.date === todayKey) ? (rc.counts ?? null) : null;
          if (counts) {
            setCalT(prev => {
              const merged = { ...prev };
              let changed = false;
              Object.entries(counts).forEach(([cod, data]) => {
                const c = norm(cod);
                const newC  = data.c  ?? 0;
                const newCh = data.ch ?? 0;
                if (merged[c]) {
                  if (merged[c].p !== data.p || merged[c].b !== data.b || merged[c].c !== newC || merged[c].ch !== newCh) {
                    merged[c] = { ...merged[c], p: data.p, b: data.b, c: newC, ch: newCh, on: data.p > 0 || data.b > 0 || newC > 0 || newCh > 0 };
                    changed = true;
                  }
                } else if (data.p > 0 || data.b > 0 || newC > 0 || newCh > 0) {
                  merged[c] = { on: true, p: data.p, b: data.b, c: newC, ch: newCh, g: 'fal' };
                  changed = true;
                }
              });
              return changed ? merged : prev;
            });
          }
        }
      } catch (_) {}
    };

    syncFromSantiago();
    window.addEventListener('storage', syncFromSantiago);
    const interval = setInterval(syncFromSantiago, 2000);

    return () => {
      window.removeEventListener('storage', syncFromSantiago);
      clearInterval(interval);
    };
  }, []);

  // ── Supabase Realtime: cross-device sync ───────────────────────
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const today = todayStr();

    function applyRow(row: SesionRow) {
      // Congelados NO fluye al pool SECO del Enrutador: tiene su propio flujo (fuentes
      // 'congelados-santiago'/'congelados-regiones' → tab CONGELADOS). Sin este guard, los
      // counts de la bodega Congelados inflaban el pool seco (una tienda congelada aparecía
      // como si fuera despacho seco).
      if ((row.fuente ?? '').startsWith('congelados')) return;
      // [Fase 0] Esta suscripción es del día de HOY (`today`, fijo al montar). Si se está mirando
      // otro día, sus conteos no pueden entrar al pool: esa mezcla es la que terminaba guardándose
      // bajo la fecha abierta. Se siguen recordando en `sesionRowsRef` para cuando se vuelva a hoy.
      if (fechaRef.current !== today) { recordarSesion(norm(row.tienda_cod), row); return; }
      const c = norm(row.tienda_cod);
      // Se anota la fila CRUDA y se sigue con la COMBINADA: si esta tienda también existe en el
      // otro espejo, aplicar la cruda borraría lo que aquel reportó (el bug de los bultos en 0).
      const fila = recordarSesion(c, row);
      setCalT(prev => {
        const rowCh = fila.chocolates ?? 0;
        const cc = fila.contenedores ?? 0;
        const hasCounts = fila.pallets > 0 || fila.bultos > 0 || cc > 0 || rowCh > 0;
        if (!prev[c]) {
          // Cualquier tienda ARMADA hoy en Bodega con carga fluye al Enrutador aunque no esté en el
          // calendario del día (p. ej. 55ITA agregada desde Picking), colocada en su GRUPO. Guard:
          // solo HOY, con cantidades, y con el calendario ya cargado (calT no vacío) para no
          // saltarse el init. El orden lo resuelve `ordenarCalT` (extras van en su grupo).
          if (fechaRef.current !== today || !hasCounts || Object.keys(prev).length === 0) return prev;
          // La fuente sale de la fila combinada —la del espejo que trajo más carga—, así que una
          // tienda de Región no cae en el grupo de Santiago por una fila menor de RM/Costa.
          const g = grupoArmada(fila.fuente, tiendasRef.current[c]?.sector || tiendasRef.current[c]?.z);
          return { ...prev, [c]: { on: true, p: fila.pallets, b: fila.bultos, c: cc, ch: rowCh, g } };
        }
        if (prev[c].p === fila.pallets && prev[c].b === fila.bultos && prev[c].c === cc && (prev[c].ch ?? 0) === rowCh) return prev;
        return {
          ...prev,
          [c]: { ...prev[c], p: fila.pallets, b: fila.bultos, c: cc, ch: rowCh, on: hasCounts },
        };
      });
    }

    // Alimenta SOLO el pool CONGELADOS (tab del Enrutador) desde las filas 'congelados-*'.
    // Las cajas vienen en `bultos` (p/c/ch = 0). Es el espejo inverso del guard de applyRow.
    function applyRowCong(row: SesionRow) {
      if (!(row.fuente ?? '').startsWith('congelados')) return;
      const c = norm(row.tienda_cod);
      const boxes = row.bultos ?? 0;
      setCalTCong(prev => {
        if (!prev[c]) {
          if (boxes <= 0) return prev;
          // Grupo para el filtro RM/Costa/Regiones (helper puro, testeado).
          const g = grupoCongelados(row.fuente ?? '', tiendasRef.current[c]?.sector || tiendasRef.current[c]?.z);
          return { ...prev, [c]: { on: true, p: 0, b: boxes, c: 0, ch: 0, g } };
        }
        if (prev[c].b === boxes) return prev;
        return { ...prev, [c]: { ...prev[c], b: boxes, on: boxes > 0 } };
      });
    }

    // Initial load: fetch any counts already in Supabase (from other devices today)
    const initTimeout = setTimeout(() => {
      fetchCounts(today).then(rows => rows.forEach(row => { applyRow(row); applyRowCong(row); })).catch(() => {});
    }, 1500);

    // Subscribe to real-time changes from other devices
    const unsub = subscribeToSesion(today, row => { applyRow(row); applyRowCong(row); });

    return () => {
      clearTimeout(initTimeout);
      unsub();
    };
  }, []);

  // ── One-time restore: merge saved despachoCounts into calT ────────
  // Only restores if the saved payload was written for the same fecha;
  // stale data from a previous day is silently discarded.
  useEffect(() => {
    if (sessionRestoredRef.current || Object.keys(calT).length === 0) return;
    sessionRestoredRef.current = true;
    try {
      const saved = localStorage.getItem('despachoCounts');
      if (!saved) return;
      const payload: { date?: string; counts?: Record<string, { p: number; b: number; c?: number }> } = JSON.parse(saved);
      const savedDate = payload.date;
      const session   = payload.counts ?? (payload as Record<string, { p: number; b: number; c?: number }>);
      // Reject if no date stamp (legacy) or if date doesn't match current session
      if (!savedDate || savedDate !== fecha) return;
      const entries = Object.entries(session).filter(([, d]) => d.p > 0 || d.b > 0 || (d.c ?? 0) > 0);
      if (!entries.length) return;
      restoringRef.current = true;
      setCalT(prev => {
        const merged = { ...prev };
        entries.forEach(([cod, data]) => {
          const c = norm(cod);
          // Only restore counts for stores already in today's calendar — never inject
          // stores from a different day's session into the current day's view.
          if (merged[c]) merged[c] = { ...merged[c], p: data.p, b: data.b, c: data.c ?? 0, ch: (data as { ch?: number }).ch ?? 0, on: true };
        });
        return merged;
      });
    } catch {}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calT]);

  // ── Write despachoCounts → Santiago bodega ────────────────────────
  // Skipped during the restore cycle so we never overwrite the saved session
  // with the transient all-zero calendar state that exists before restore applies.
  useEffect(() => {
    if (typeof window === 'undefined' || !sessionRestoredRef.current) return;
    if (restoringRef.current) { restoringRef.current = false; return; }
    const counts: Record<string, { p: number; b: number; c: number }> = {};
    Object.entries(calT).forEach(([cod, data]) => {
      if (data.p > 0 || data.b > 0 || data.c > 0) counts[cod] = { p: data.p, b: data.b, c: data.c };
    });
    localStorage.setItem('despachoCounts', JSON.stringify({ date: fecha, counts }));
  }, [calT, fecha]);

  // [E8] Config de zonas de transporte (capa 3): alimenta las etiquetas zona·modo y los avisos de
  // transportista de cada camión en el tablero. Si falla, el tablero cae al default geográfico.
  // Se revalida al volver el foco a la pestaña (refresh=1 saltea el caché de 60 s del endpoint), así
  // un cambio de transportista desde Config se ve sin recargar la página.
  useEffect(() => {
    const cargarZonas = (force = false) => {
      fetch(`/api/zonas-transporte${force ? '?refresh=1' : ''}`)
        .then(r => r.ok ? r.json() : null)
        .then((j: { data?: ConfigZonas } | null) => { if (j?.data) setZonasCfg(j.data); })
        .catch(() => {});
    };
    cargarZonas();
    const onFocus = () => cargarZonas(true);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // ── Load fleet from Supabase (source of truth) ───────────────────
  useEffect(() => {
    fetch('/api/flota')
      .then(r => r.ok ? r.json() : null)
      .then((json: { flota: Vehiculo[] } | null) => {
        if (json?.flota && json.flota.length > 0) {
          setFlota(json.flota);
        } else if (json?.flota && json.flota.length === 0) {
          // Table is empty — seed it with FLOTA_INICIAL
          FLOTA_INICIAL.forEach(v => {
            fetch('/api/flota', {
              method:  'POST',
              headers: { 'Content-Type': 'application/json' },
              body:    JSON.stringify(v),
            }).catch(() => {});
          });
        }
      })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Load sheets data ──────────────────────────────────────────────
  useEffect(() => { handleActualizarDatos(); }, []);

  // ── Load tiendas from Supabase (source of truth) ─────────────────
  // Merges Supabase records over TIENDAS_INICIAL/GPS_INICIAL (which stay as fallback).
  // Skips inactive stores (activo === false), same criterion as CalendarioColumnas.
  // Resilient: silently ignores errors so the router keeps working on failure.
  useEffect(() => {
    fetch('/api/tiendas')
      .then(r => r.ok ? r.json() : null)
      .then((json: {
        tiendas?: Array<{
          codigo: string;
          nombre: string;
          direccion?: string;
          region?: string;
          sector_comuna?: string;
          corredor?: string;
          tipo?: string;
          ventana?: string;
          ventana_congelados?: string;
          observacion?: string;
          frecuencia?: string;
          lat?: number | null;
          lon?: number | null;
          activo?: boolean;
        }>
      } | null) => {
        if (!json?.tiendas?.length) return;
        const tiendasPatch: Record<string, TiendaInfo> = {};
        const gpsPatch: Record<string, number[]> = {};
        for (const t of json.tiendas) {
          if (t.activo === false) continue;
          const cod = norm(t.codigo);
          if (!cod) continue;
          tiendasPatch[cod] = {
            n: t.nombre,
            z: t.sector_comuna || t.corredor || '',
            // [E8] `sector` alimenta la zona (santiago/costa/sur/norte) en el tablero. Antes NO se
            // escribía: sector_comuna caía en `z` y se perdía, así que zonaCamion siempre daba null
            // y toda la capa E8 quedaba inerte (sin etiquetas, km inflados por consolidación).
            sector: t.sector_comuna || '',
            v: t.ventana || '',
            vCong: t.ventana_congelados || '',
            observacion: t.observacion || '',
            d: t.direccion,
            region: t.region,
            corredor: t.corredor,
            tipo: t.tipo,
            frecuencia: t.frecuencia,
          };
          // Valid Chile GPS range (same bounds as parseTSheetAuth)
          if (
            t.lat != null && t.lon != null &&
            !isNaN(t.lat) && !isNaN(t.lon) &&
            t.lat > -60 && t.lat < -17 &&
            t.lon > -76 && t.lon < -66
          ) {
            gpsPatch[cod] = [t.lat, t.lon];
          }
        }
        if (Object.keys(tiendasPatch).length > 0) {
          setTiendas(prev => ({ ...prev, ...tiendasPatch }));
        }
        if (Object.keys(gpsPatch).length > 0) {
          setGps(prev => ({ ...prev, ...gpsPatch }));
        }
      })
      .catch(() => {}); // Resilient: never break the router on API failure
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Sync manual assignments when calT changes ────────────────────
  // La regla vive en `refrescarCargaTablero` (pura, con tests). Lo que hay que saber acá es de
  // dónde sale `reporto`: `calT` se arma del CALENDARIO, que no trae cantidades —cada tienda entra
  // en p/b/ch = 0— y las cantidades llegan después (fetchCounts sale con 1,5 s de retraso). El
  // tablero, en cambio, se lee entero y con sus conteos buenos. En esa ventana este efecto pisaba
  // 3P con 0P, y como el push del tablero espera 800 ms, el cero alcanzaba a guardarse y a
  // propagarse a los demás equipos. `sesionRowsRef` es la memoria de lo que `despacho_sesion`
  // realmente dijo: si no habló de esa tienda, el cero es ignorancia y no se aplica.
  useEffect(() => {
    setManualAsignaciones(prev =>
      refrescarCargaTablero(prev, calT, cod => sesionRowsRef.current.has(cod)));
  }, [calT]);

  // ── Fetch + subscribe manualAsignaciones (cross-device, por fecha) ──────────
  // Depende de `fecha`: al cambiar el día (p. ej. a uno pasado que quedó sin registrar),
  // recarga las asignaciones de ESE día. El guard isManualInitRef evita que el push
  // debounced pise el día recién cargado con las asignaciones del día anterior.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    isManualInitRef.current = false;

    // [Fase 0] Se anota QUÉ fecha quedó realmente cargada. Si la lectura falla NO se habilita el
    // guardado y el tablero se vacía: antes se marcaba como listo igual, así que el tablero del día
    // anterior seguía en pantalla y el primer cambio de conteos lo escribía bajo la fecha nueva.
    // Fue el mecanismo exacto por el que el 03/09 se sobrescribió el tablero del 30/08.
    fetchSessionState('rutas', fecha).then(remote => {
      const remoteObj = (remote && typeof remote === 'object') ? remote as Record<string, StoreItem[]> : {};
      setManualAsignaciones(remoteObj);
      lastPushedManualRef.current = JSON.stringify(remoteObj);
      baseManualRef.current = porTienda(remoteObj);   // base del merge de tres vías
      fechaCargadaRef.current = fecha;
      isManualInitRef.current = true;
    }).catch(() => {
      setManualAsignaciones({});
      baseManualRef.current = {};
      fechaCargadaRef.current = null;
      setErrors(prev => [...prev, 'No se pudo cargar el tablero de esta fecha. Recarga la página: por seguridad no se va a guardar nada hasta entonces.']);
    });

    // [Fase 2] Lo remoto se FUSIONA, no reemplaza. Antes se adoptaba el tablero del otro equipo tal
    // cual: con dos personas trabajando a la vez, la última en escribir borraba todo el trabajo de
    // la otra sin aviso. Ahora se hace un merge de tres vías POR TIENDA —el mismo patrón que Bodega
    // usa por ítem— con `baseManualRef` como base. Si un equipo asigna 40LIL y el otro 26ALC,
    // quedan las dos.
    const unsub = subscribeToSessionState('rutas', userId ?? '', (state) => {
      if (!state || typeof state !== 'object') return;
      const remoteJson = JSON.stringify(state);
      if (remoteJson === lastPushedManualRef.current) return;
      setManualAsignaciones(prev => {
        // `previo` se calcula UNA vez: `mergeTablero` llama a `protegida` por cada tienda, y
        // recalcularlo dentro recorría el tablero entero en cada llamada.
        const previo = porTienda(prev);
        const { merged, base, debePushear } = aplicarRemoto(
          state as Record<string, StoreItem[]>,
          prev,
          baseManualRef.current,
          // Un camión cerrado ya emitió manifiesto y QR: su carga no la mueve nadie, ni remoto.
          cod => { const p = previo[cod]?.patente; return !!p && isCerrada(cerradasV1Ref.current, p); },
        );
        baseManualRef.current = base;
        // Solo se marca como guardado si el servidor YA lo tiene. Antes se marcaba siempre, así
        // que un movimiento manual conservado por el merge nunca se escribía y el siguiente
        // evento remoto lo revertía: es el bug del 04/09 (una tienda volvía sola a su patente).
        if (!debePushear) lastPushedManualRef.current = JSON.stringify(merged);
        return merged;
      });
    }, undefined, fecha);

    return unsub;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha]);

  // ── [Fase 3] Congelados: cargar, suscribir y guardar ──────────────────────
  // Mismo contrato que el tablero seco (fase 0 + fase 2): no se escribe una fecha que no se leyó,
  // solo se marca guardado cuando la base confirma, y lo remoto se FUSIONA por tienda.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    isCongInitRef.current = false;

    fetchSessionState('rutas_congelados', fecha).then(remote => {
      const obj = (remote && typeof remote === 'object') ? remote as Record<string, StoreItem[]> : {};
      setAsignacionesCong(obj);
      lastPushedCongRef.current = JSON.stringify(obj);
      baseCongRef.current = porTienda(obj);
      fechaCargadaCongRef.current = fecha;
      isCongInitRef.current = true;
    }).catch(() => {
      setAsignacionesCong({});
      baseCongRef.current = {};
      fechaCargadaCongRef.current = null;
    });

    return subscribeToSessionState('rutas_congelados', userId ?? '', (state) => {
      if (!state || typeof state !== 'object') return;
      if (JSON.stringify(state) === lastPushedCongRef.current) return;
      setAsignacionesCong(prev => {
        const { merged, base, debePushear } = aplicarRemoto(state as Record<string, StoreItem[]>, prev, baseCongRef.current);
        baseCongRef.current = base;
        if (!debePushear) lastPushedCongRef.current = JSON.stringify(merged);
        return merged;
      });
    }, undefined, fecha);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha, userId]);

  useEffect(() => {
    if (!isCongInitRef.current) return;
    if (fechaCargadaCongRef.current !== fecha) return;
    const json = JSON.stringify(asignacionesCong);
    if (json === lastPushedCongRef.current) return;
    if (debounceCongRef.current) clearTimeout(debounceCongRef.current);
    debounceCongRef.current = setTimeout(() => {
      const previo = lastPushedCongRef.current;
      lastPushedCongRef.current = json;
      pushSessionStateResult('rutas_congelados', asignacionesCong, userId, fecha)
        .then(({ ok }) => {
          if (ok) {
            baseCongRef.current = porTienda(asignacionesCong);
            setErrors(prev => prev.filter(e => e !== AVISO_NO_GUARDADO));
            return;
          }
          if (lastPushedCongRef.current === json) lastPushedCongRef.current = previo;
          setErrors(prev => prev.includes(AVISO_NO_GUARDADO) ? prev : [...prev, AVISO_NO_GUARDADO]);
        })
        .catch(() => { if (lastPushedCongRef.current === json) lastPushedCongRef.current = previo; });
    }, 800);
    return () => { if (debounceCongRef.current) clearTimeout(debounceCongRef.current); };
  }, [asignacionesCong, userId, fecha]);

  // [Fase 2] Ponerse al día al volver al dispositivo.
  //
  // Hasta acá el Enrutador dependía SOLO del WebSocket: si el móvil se bloquea o se pierde la red,
  // el socket muere y el tablero queda congelado sin que nada lo indique. Bodega ya tenía este
  // catch-up (`useVisibilityRefetch`) y el hook incluso menciona el caso móvil↔desktop — el
  // Enrutador simplemente no lo usaba.
  //
  // Al volver el foco se relee el tablero y se FUSIONA con lo que haya local, para no pisar lo que
  // se movió mientras tanto.
  const releerTablero = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (fechaCargadaRef.current !== fechaRef.current) return;   // fase 0: no tocar otra fecha
    fetchSessionState('rutas', fechaRef.current).then(remote => {
      if (!remote || typeof remote !== 'object') return;
      setManualAsignaciones(prev => {
        const previo = porTienda(prev);
        const { merged, base, debePushear } = aplicarRemoto(
          remote as Record<string, StoreItem[]>, prev, baseManualRef.current,
          cod => { const p = previo[cod]?.patente; return !!p && isCerrada(cerradasV1Ref.current, p); });
        // La base se actualiza SIEMPRE, aunque la pantalla no cambie: es lo que el servidor tiene,
        // y dejarla vieja haría que el próximo merge decidiera sobre información caducada.
        baseManualRef.current = base;
        if (!debePushear) lastPushedManualRef.current = JSON.stringify(merged);
        const json = JSON.stringify(merged);
        if (json === JSON.stringify(prev)) return prev;   // nada cambió: no re-render
        return merged;
      });
    }).catch(() => {});
  }, []);
  // Congelados tenía el mismo problema que el seco: dependía solo del WebSocket, así que un móvil
  // bloqueado se quedaba con el tablero congelado sin que nada lo indicara.
  const releerCongelados = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (fechaCargadaCongRef.current !== fechaRef.current) return;
    fetchSessionState('rutas_congelados', fechaRef.current).then(remote => {
      if (!remote || typeof remote !== 'object') return;
      setAsignacionesCong(prev => {
        const { merged, base, debePushear } = aplicarRemoto(remote as Record<string, StoreItem[]>, prev, baseCongRef.current);
        baseCongRef.current = base;
        if (!debePushear) lastPushedCongRef.current = JSON.stringify(merged);
        const json = JSON.stringify(merged);
        if (json === JSON.stringify(prev)) return prev;
        return merged;
      });
    }).catch(() => {});
  }, []);

  useVisibilityRefetch(useCallback(() => { releerTablero(); releerCongelados(); }, [releerTablero, releerCongelados]));

  // ── Manifiestos ya guardados para la fecha (persistente, cross-device) ──────
  // Independiente del lienzo efímero: si abres el Enrutador desde otro equipo y el tablero se ve
  // vacío pero el despacho ya está guardado, este fetch lo detecta (banner + "Cargar en tablero").
  useEffect(() => {
    let cancel = false;
    fetch(`/api/rutas-despacho?fecha=${encodeURIComponent(fecha)}`)
      .then(r => (r.ok ? r.json() : { data: [] }))
      .then((j: { data?: ManifiestoGuardado[] }) => { if (!cancel) setManifiestosGuardados(Array.isArray(j.data) ? j.data : []); })
      .catch(() => { if (!cancel) setManifiestosGuardados([]); });
    return () => { cancel = true; };
  }, [fecha, recargaGuardados]);

  // Reconstruir el tablero desde los manifiestos guardados (opt-in, no pisa trabajo en curso):
  // activa esas patentes y coloca sus tiendas. Fuente de verdad = rutas_despacho (igual en todo
  // dispositivo). No re-guarda nada; solo llena el lienzo para que veas lo que ya quedó registrado.
  function handleCargarManifiestosGuardados() {
    const asig = reconstruirAsignaciones(manifiestosGuardados);
    if (!Object.keys(asig).length) return;
    const patentes = new Set(Object.keys(asig).map(p => normPatente(p)));
    setFlota(prev => prev.map(v => (patentes.has(normPatente(v.p)) ? { ...v, on: true } : v)));
    setManualAsignaciones(asig);
  }

  // [Ver manifiestos del día] Reabre el panel con TODOS los manifiestos ya guardados de la fecha,
  // reconstruidos desde `rutas_despacho` (la fuente persistente). Sirve para reimprimir después de
  // haber cerrado el panel: `manifiestoV1` es estado de la pantalla y se limpia al cerrarlo, así
  // que sin esto no había forma de volver a ver/imprimir un manifiesto ya registrado.
  // No re-guarda nada: el panel recibe los códigos y tokens QR REALES vía `guardados`.
  // «✓ Cerrado · ver manifiesto» en la tarjeta del camión: abre su manifiesto guardado (todas sus
  // vueltas del día de armado abierto), con su código y su QR reales.
  function abrirManifiestoCamion(patente: string) {
    setReimpresion({ por: 'armado', dia: fecha, patente });
  }

  function handleVerManifiestosDia() {
    const asig = reconstruirAsignaciones(manifiestosGuardados);
    if (!Object.keys(asig).length) return;
    const { extGps, extTiendas } = buildExtendidos(gps, tiendas);
    const rutas = rutasDesdeAsignaciones(asig, flota, extGps, cdRef.current, extTiendas);
    if (rutas.length) setManifiestoV1(rutas);
  }

  // ── Debounced push manualAsignaciones → Supabase ─────────────────
  useEffect(() => {
    if (!isManualInitRef.current) return;
    // [Fase 0] Nunca escribir una fecha que no se leyó. Sin este guard, el tablero de un día podía
    // terminar guardado bajo otro — y como nadie había leído ese otro día, se perdía lo que tenía.
    if (fechaCargadaRef.current !== fecha) return;
    const json = JSON.stringify(manualAsignaciones);
    if (json === lastPushedManualRef.current) return;
    if (debounceManualRef.current) clearTimeout(debounceManualRef.current);
    debounceManualRef.current = setTimeout(() => {
      // Se marca ANTES solo para no re-disparar mientras el guardado vuela; si no llega, se revierte
      // y el próximo cambio lo reintenta. Antes se marcaba y el error se tragaba: un guardado
      // fallido quedaba dado por bueno para siempre y la pantalla mostraba lo que la base no tenía.
      const previo = lastPushedManualRef.current;
      lastPushedManualRef.current = json;
      const fechaDelPush = fecha;
      pushSessionStateResult('rutas', manualAsignaciones, userId, fechaDelPush)
        .then(({ ok }) => {
          if (ok) {
            baseManualRef.current = porTienda(manualAsignaciones);
            // El aviso se retira al primer guardado bueno: si quedara pegado, dejaría de significar
            // algo y la próxima vez que importe nadie lo va a mirar.
            setErrors(prev => prev.filter(e => e !== AVISO_NO_GUARDADO));
            return;
          }
          if (lastPushedManualRef.current === json) lastPushedManualRef.current = previo;
          setErrors(prev => prev.includes(AVISO_NO_GUARDADO) ? prev : [...prev, AVISO_NO_GUARDADO]);
        })
        .catch(() => { if (lastPushedManualRef.current === json) lastPushedManualRef.current = previo; });
    }, 800);
    return () => {
      if (debounceManualRef.current) clearTimeout(debounceManualRef.current);
    };
  }, [manualAsignaciones, userId, fecha]);

  // ── Fetch + subscribe asignacionesV2 (2ª vuelta) cross-device ─────
  // La 2ª vuelta se trabaja "hoy" (independiente de la fecha seleccionada). Se sincroniza para que
  // lo asignado en un dispositivo (p. ej. el móvil) aparezca en el otro (el desktop) y se pueda
  // cerrar el camión desde cualquiera. Mismo patrón que manualAsignaciones, fuente 'rutas_v2'.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hoy = todayStr();
    isV2InitRef.current = false;

    // Migración: la forma vieja del board V2 era plana (patente → tiendas, valores = array).
    // Ahora es por fecha (fecha → patente → tiendas). Si llega la vieja se descarta (es efímero;
    // el backlog real vive en pendientesV2Origen, solo se resetea la asignación en curso).
    const esFormaVieja = (raw: Record<string, unknown>) => Object.values(raw).some(v => Array.isArray(v));

    fetchSessionState('rutas_v2', hoy).then(remote => {
      const raw = (remote && typeof remote === 'object') ? remote as Record<string, unknown> : {};
      const remoteObj = esFormaVieja(raw) ? {} : raw as Record<string, Record<string, StoreItem[]>>;
      setAsignacionesV2(remoteObj);
      lastPushedV2Ref.current = JSON.stringify(remoteObj);
      isV2InitRef.current = true;
    }).catch(() => { isV2InitRef.current = true; });

    const unsub = subscribeToSessionState('rutas_v2', userId ?? '', (state) => {
      if (!state || typeof state !== 'object') return;
      if (esFormaVieja(state as Record<string, unknown>)) return; // forma vieja → ignorar
      const remoteJson = JSON.stringify(state);
      if (remoteJson === lastPushedV2Ref.current) return;
      lastPushedV2Ref.current = remoteJson;
      setAsignacionesV2(state as Record<string, Record<string, StoreItem[]>>);
    }, undefined, hoy);

    return unsub;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // ── Debounced push asignacionesV2 → Supabase ─────────────────────
  useEffect(() => {
    if (!isV2InitRef.current) return;
    const json = JSON.stringify(asignacionesV2);
    if (json === lastPushedV2Ref.current) return;
    if (debounceV2Ref.current) clearTimeout(debounceV2Ref.current);
    debounceV2Ref.current = setTimeout(() => {
      lastPushedV2Ref.current = json;
      pushSessionState('rutas_v2', asignacionesV2, userId, todayStr()).catch(() => {});
    }, 800);
    return () => {
      if (debounceV2Ref.current) clearTimeout(debounceV2Ref.current);
    };
  }, [asignacionesV2, userId]);

  // ── Fetch + subscribe cerradasV1 (cross-device, por fecha) ─────────────────
  // Mismo patrón que manualAsignaciones: fetch al montar/cambiar fecha + subscribe realtime.
  // El merge es la UNIÓN (cerrar es monótono) para no perder cierres locales ante ecos viejos.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    isCerradasInitRef.current = false;
    marcasV1Ref.current = {};

    fetchSessionState('rutas_cerradas', fecha).then(remote => {
      const estado = parseEstadoCierres(remote);
      marcasV1Ref.current = estado.marcas;
      setCerradasV1(estado.patentes);
      lastPushedCerradasRef.current = firmaEstadoCierres(estado);
      isCerradasInitRef.current = true;
    }).catch(() => { isCerradasInitRef.current = true; });

    const unsub = subscribeToSessionState('rutas_cerradas', userId ?? '', (state) => {
      const remote = parseEstadoCierres(state);
      setCerradasV1(prev => {
        const merged = mergeEstadoCierres({ patentes: prev, marcas: marcasV1Ref.current }, remote);
        marcasV1Ref.current = merged.marcas;
        lastPushedCerradasRef.current = firmaEstadoCierres(merged);
        return merged.patentes;
      });
    }, undefined, fecha);

    return unsub;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha]);

  // ── Fetch + subscribe ordenManual: mismo contrato que las cerradas ─────────
  // La unión y no el reemplazo, por el mismo motivo: marcar un camión como manual es monótono, y un
  // eco viejo del otro equipo no puede desmarcar el que se acaba de ordenar en el andén.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    fetchSessionState('orden_manual', fecha)
      .then(remote => setOrdenManual(parseCerradas(remote)))
      .catch(() => {});
    return subscribeToSessionState('orden_manual', userId ?? '', (state) => {
      const remote = parseCerradas(state);
      setOrdenManual(prev => mergeCerradas(prev, remote));
    }, undefined, fecha);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha]);

  // ── Fetch + subscribe cerradasCong: mismo contrato que el seco, otra clave ──
  useEffect(() => {
    if (typeof window === 'undefined') return;
    marcasCongRef.current = {};
    fetchSessionState('rutas_cerradas_cong', fecha).then(remote => {
      const estado = parseEstadoCierres(remote);
      marcasCongRef.current = estado.marcas;
      setCerradasCong(estado.patentes);
      lastPushedCerradasCongRef.current = firmaEstadoCierres(estado);
    }).catch(() => {});

    return subscribeToSessionState('rutas_cerradas_cong', userId ?? '', (state) => {
      const remote = parseEstadoCierres(state);
      setCerradasCong(prev => {
        const merged = mergeEstadoCierres({ patentes: prev, marcas: marcasCongRef.current }, remote);
        marcasCongRef.current = merged.marcas;
        lastPushedCerradasCongRef.current = firmaEstadoCierres(merged);
        return merged.patentes;
      });
    }, undefined, fecha);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha]);

  // Selección por tablero: se lee al abrir la fecha y se sincroniza entre dispositivos, igual que
  // las cerradas. Si nunca se guardó, arranca con la preselección por empresa (congelados = flota
  // interna, seco = externas) para que nadie tenga que configurar nada antes de trabajar.
  useEffect(() => {
    if (typeof window === 'undefined' || flota.length === 0) return;
    let vivo = true;
    // Día nuevo: la base y el corta-ecos del día anterior no valen, y hasta que vuelva su fetch no
    // se aplica nada remoto.
    selSyncRef.current = {
      seco:       { base: new Set(), firma: '', listo: false },
      congelados: { base: new Set(), firma: '', listo: false },
    };
    const cargar = async (fuente: 'flota_sel' | 'flota_sel_cong', tablero: 'seco' | 'congelados',
                          set: (s: Set<string>) => void) => {
      const remoto = await fetchSessionState(fuente, fecha).catch(() => null);
      if (!vivo) return;
      const leida = parseSeleccion(remoto) ?? new Set(seleccionInicial(flota, tablero));
      selSyncRef.current[tablero] = { base: new Set(leida), firma: firmaSeleccion(leida), listo: true };
      guardarCacheSeleccion(tablero, fecha, leida);
      set(leida);
    };
    void cargar('flota_sel',      'seco',       setSelSeco);
    void cargar('flota_sel_cong', 'congelados', setSelCong);

    // Lo remoto se FUSIONA, no reemplaza. Antes se adoptaba la selección del otro equipo tal cual:
    // con dos personas eligiendo camiones, la última en escribir borraba la elección de la otra —
    // y a esa se le movía la flota debajo de las manos. Mismo merge de tres vías que el tablero.
    const aplicar = (tablero: 'seco' | 'congelados', set: Dispatch<SetStateAction<Set<string> | null>>) => (estado: unknown) => {
      const remoto = parseSeleccion(estado);
      if (!remoto) return;
      const sync = selSyncRef.current[tablero];
      // Todavía sin la base del servidor, o es el eco de mi propio push. Descartar acá no pierde
      // nada: el fetch en vuelo trae el estado del servidor, que ya incluye este cambio.
      if (!debeAplicarRemoto(sync.listo, firmaSeleccion(remoto), sync.firma)) return;
      const local  = (tablero === 'seco' ? selSecoRef.current : selCongRef.current) ?? remoto;
      const fusion = mergeSeleccion(remoto, local, sync.base);
      // La base del PRÓXIMO merge es lo remoto, no el resultado (ver `aplicarRemoto`).
      selSyncRef.current[tablero] = { base: new Set(remoto), firma: firmaSeleccion(remoto), listo: true };
      guardarCacheSeleccion(tablero, fecha, fusion);
      // Si el merge conservó algo mío que el servidor todavía no tiene, hay que escribirlo: si no,
      // el próximo evento remoto lo revierte (es el bug del 04/09, una capa más afuera).
      if (!mismaSeleccion(fusion, remoto)) {
        selSyncRef.current[tablero].firma = firmaSeleccion(fusion);
        void pushSessionState(tablero === 'seco' ? 'flota_sel' : 'flota_sel_cong',
          serializarSeleccion(fusion), userId, fecha);
      }
      set(fusion);
    };
    const u1 = subscribeToSessionState('flota_sel',      userId ?? '', aplicar('seco',       setSelSeco), undefined, fecha);
    const u2 = subscribeToSessionState('flota_sel_cong', userId ?? '', aplicar('congelados', setSelCong), undefined, fecha);
    return () => { vivo = false; u1(); u2(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha, flota.length]);

  const toggleSeleccion = (tablero: 'seco' | 'congelados') => (patente: string) => {
    const actual = tablero === 'seco' ? selSeco : selCong;
    if (!actual) return;                       // todavía no cargó: no escribir sobre lo desconocido
    const next = alternar(actual, patente);
    (tablero === 'seco' ? setSelSeco : setSelCong)(next);
    // La firma se anota ANTES de empujar: el canal devuelve el propio push y sin esto se volvería
    // a fusionar contra una base vieja.
    selSyncRef.current[tablero].firma = firmaSeleccion(next);
    guardarCacheSeleccion(tablero, fecha, next);
    void pushSessionState(tablero === 'seco' ? 'flota_sel' : 'flota_sel_cong',
      serializarSeleccion(next), userId, fecha);
  };

  // [Tripulación · 16 dic 2026] Conductor y pionetas de cada camión, por día y por tablero. Se
  // ponen en Flota → Camiones de hoy (o desde la tarjeta del camión) y sin ellos no se cierra.
  // Ver `utils/tripulacion.ts`. Se sincroniza entre equipos como la selección de camiones: lo
  // remoto se JUNTA por camión (gana el cambio más nuevo) y, si lo mío tenía algo que el servidor
  // no, se vuelve a escribir para que no lo revierta el próximo evento.
  const [tripulacion, setTripulacion] = useState<TripulacionDia>(tripulacionVacia);
  const tripRef = useRef<TripulacionDia>(tripulacionVacia());
  useEffect(() => {
    let vivo = true;
    tripRef.current = tripulacionVacia();
    setTripulacion(tripRef.current);
    const aplicar = (estado: unknown) => {
      if (!vivo) return;
      const remota = parseTripulacion(estado);
      const fusion = mergeTripulacion(tripRef.current, remota);
      tripRef.current = fusion;
      setTripulacion(fusion);
      if (!mismaTripulacion(fusion, remota)) void pushSessionState('tripulacion', fusion, userId, fecha);
    };
    fetchSessionState('tripulacion', fecha).then(aplicar).catch(() => {});
    const u = subscribeToSessionState('tripulacion', userId ?? '', aplicar, undefined, fecha);
    return () => { vivo = false; u(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha]);
  const cambiarTripulacion = useCallback((tablero: TableroTripulacion, patente: string, campo: CampoTripulacion, valor: string) => {
    const next = conCampo(tripRef.current, tablero, patente, campo, valor, Date.now());
    tripRef.current = next;
    setTripulacion(next);
    void pushSessionState('tripulacion', next, userId, fecha);
  }, [userId, fecha]);
  /**
   * El vehículo con la gente del día. Ya no bloquea (Isaias, 16 dic): la gente se asigna a la
   * mañana siguiente, y lo que falte sale en la campana al otro día (ver utils/tripulacion.ts).
   */
  const conGenteParaCerrar = (tablero: TableroTripulacion, v: Vehiculo): Vehiculo | null =>
    conTripulacion(v, deCamion(tripRef.current, tablero, v.p));
  const catalogoPersonal = useCatalogoPersonal();
  const [tableroFlota, setTableroFlota] = useState<TableroTripulacion>('seco');
  const [editandoGente, setEditandoGente] = useState<{ tablero: TableroTripulacion; patente: string } | null>(null);
  // Recordatorio: rutas de días anteriores que quedaron sin conductor o pioneta 1.
  const [gentePendiente, setGentePendiente] = useState<DiaPendiente[]>([]);
  const [fechaQuienManeja, setFechaQuienManeja] = useState<string | undefined>(undefined);
  const cargarGentePendiente = useCallback(() => {
    fetch('/api/control-flota?pendientes=1')
      .then(r => (r.ok ? r.json() : null))
      .then((j: { dias?: DiaPendiente[] } | null) => { if (j?.dias) setGentePendiente(j.dias); })
      .catch(() => {});
  }, []);
  // Al entrar, y cada vez que «Quién maneja» vuelve a leer sus rutas (p. ej. después de guardar).
  useEffect(() => { cargarGentePendiente(); }, [cargarGentePendiente, resumenFlota]);
  const completarGente = (f: string) => {
    setFechaQuienManeja(f); setFlotaSub('gestionar'); setModo('flota'); setCamionSeleccionado(null);
  };
  const irAFlota = (t: TableroTripulacion) => { setTableroFlota(t); setFlotaSub('dia'); setModo('flota'); setCamionSeleccionado(null); };
  // Isaias (16 dic): la gente se puede cambiar siempre, por si hay un problema con el chofer o un
  // pioneta. Abierto, en su ventana; cerrado, en «Quién maneja», que edita la ruta ya guardada
  // (rutas_despacho) — cambiar acá no tocaría un manifiesto ya emitido.
  const camionCerrado = (t: TableroTripulacion, p: string) =>
    t === 'seco' ? isCerrada(cerradasV1, p) : t === 'cong' ? isCerrada(cerradasCong, p) : false;
  const editarGente = (t: TableroTripulacion, p: string) => {
    if (camionCerrado(t, p)) { setFlotaSub('gestionar'); setModo('flota'); setCamionSeleccionado(null); return; }
    setEditandoGente({ tablero: t, patente: p });
  };
  const tripulacionDe = (t: TableroTripulacion) => (patente: string) => deCamion(tripulacion, t, patente);
  /** Del grupo, los que se cierran: todos (la gente ya no bloquea, ver conGenteParaCerrar). */
  const cerrablesConGente = (_tablero: TableroTripulacion, patentes: string[]): string[] => patentes;

  const pushCerradasCong = (next: Set<string>) => {
    const estado = { patentes: next, marcas: marcasCongRef.current };
    const json = firmaEstadoCierres(estado);
    if (json === lastPushedCerradasCongRef.current) return;
    lastPushedCerradasCongRef.current = json;
    void pushSessionStateResult('rutas_cerradas_cong', serializeEstadoCierres(estado), userId, fecha)
      .then(({ ok }) => {
        if (ok) return;
        setErrors(prev => prev.includes(AVISO_CIERRE_NO_SINCRONIZADO) ? prev : [...prev, AVISO_CIERRE_NO_SINCRONIZADO]);
      })
      .catch(() => {});
  };

  // Persistir cerradasV1 (cross-device). Se llama tras cada cierre por vehículo.
  const pushCerradasV1 = (next: Set<string>) => {
    const estado = { patentes: next, marcas: marcasV1Ref.current };
    const json = firmaEstadoCierres(estado);
    if (json === lastPushedCerradasRef.current) return;
    lastPushedCerradasRef.current = json;
    // Que esto falle en silencio es peligroso: los otros dispositivos no se enteran de que el
    // camión se cerró y le pueden mover carga, con el manifiesto ya emitido.
    void pushSessionStateResult('rutas_cerradas', serializeEstadoCierres(estado), userId, fecha)
      .then(({ ok }) => {
        if (ok) return;
        setErrors(prev => prev.includes(AVISO_CIERRE_NO_SINCRONIZADO) ? prev : [...prev, AVISO_CIERRE_NO_SINCRONIZADO]);
      })
      .catch(() => {});
  };

  // ── Días pasados con asignaciones sin registrar (aviso de recuperación) ──
  useEffect(() => {
    fetchUnregisteredRutasDays().then(setUnregisteredDays).catch(() => {});
  }, []);

  // Descartar un día del aviso de forma PERMANENTE (no solo ocultar): marca ese día como
  // cerrado en el Enrutador (p. ej. ya se registró a mano en las hojas). Usa el mismo marcador
  // que el registro ('rutas_reg') para que fetchUnregisteredRutasDays deje de listarlo.
  const dismissUnregisteredDay = (d: string) => {
    setUnregisteredDays(prev => prev.filter(x => x !== d));
    void pushSessionState('rutas_reg', { dismissed: true, at: new Date().toISOString() }, userId, d);
  };

  // ── Sync manual text → calT ───────────────────────────────────────
  useEffect(() => {
    if (modo !== 'man') return;
    const txt = manualText.trim();
    if (!txt) return;
    const result = parseManual(txt);
    if (result.ts.length === 0) return;
    setCalT(prev => {
      const next = { ...prev };
      let changed = false;
      result.ts.forEach(t => {
        if (!next[t.c]) { next[t.c] = { on: true, p: t.p, b: t.b, c: 0, ch: 0, g: 'manual' }; changed = true; }
        else if (next[t.c].p !== t.p || next[t.c].b !== t.b) { next[t.c] = { ...next[t.c], on: true, p: t.p, b: t.b }; changed = true; }
      });
      return changed ? next : prev;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manualText, modo]);

  // ── Init calT desde el calendario ────────────────────────────────
  // [Fase 0] Se reconstruye también al CAMBIAR DE FECHA. Antes solo corría con el pool vacío, así
  // que al abrir un día pasado el pool de hoy sobrevivía y se mezclaba con el del día abierto —
  // y de ahí salía escrito bajo la fecha equivocada.
  useEffect(() => {
    const cambioDeFecha = calTFechaRef.current !== null && calTFechaRef.current !== fecha;
    if (Object.keys(calT).length > 0 && !cambioDeFecha) return;
    calTFechaRef.current = fecha;
    const dia    = getDia(fecha);
    const calDia = cal[dia] || cal.LU || {};
    const newCalT: Record<string, CalData> = {};
    ['rm','costa','fal'].forEach(grp => {
      ((calDia as Record<string, string[]>)[grp] || []).forEach(c => {
        if (c && c.length >= 2) newCalT[c] = { on: true, p: 0, b: 0, c: 0, ch: 0, g: grp };
      });
    });
    // #4: re-aplicar counts de despacho_sesion ya recibidos. Cubre la carrera "counts llegan
    // antes que el calendario". A las tiendas del calendario les actualiza los counts; a OFIKC
    // (excepción, fuera del calendario) la inyecta si fue armada hoy con cantidades.
    sesionRowsRef.current.forEach((row, c) => {
      const cc = row.contenedores ?? 0;
      const chh = row.chocolates ?? 0;
      const hasCounts = row.pallets > 0 || row.bultos > 0 || cc > 0 || chh > 0;
      if (newCalT[c]) {
        newCalT[c] = { ...newCalT[c], p: row.pallets, b: row.bultos, c: cc, ch: chh, on: hasCounts };
      } else if (hasCounts) {
        // Armada hoy fuera del calendario → inyectar en su grupo (ver applyRow / reaplicarCounts).
        const g = grupoArmada(row.fuente, tiendasRef.current[c]?.sector || tiendasRef.current[c]?.z);
        newCalT[c] = { on: true, p: row.pallets, b: row.bultos, c: cc, ch: chh, g };
      }
    });
    setCalT(newCalT);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha, cal]);

  // ── Sorted calT — orden del calendario: Regiones (fal) → Costa → Santiago (rm) ──
  // Lógica pura extraída a utils/ordenarCalT (testeable). Oculta "fantasmas" (fuera de catálogo
  // y sin cantidades, ej. "ALC" tecleado en vez de "26ALC"). El orden depende del calendario del
  // día → por eso el Enrutador ahora trae el calendario autoritativo de la BD (efecto de arriba).
  const sortedCalT = useMemo(() => {
    const dia    = getDia(fecha);
    const calDia = (cal[dia] || cal.LU || {}) as Record<string, string[]>;
    return ordenarCalT<CalData>(
      calT,
      { rm: calDia.rm || [], costa: calDia.costa || [], fal: calDia.fal || [] },
      (c) => !!tiendas[c],
      esFantasmaCalT,
    );
  }, [calT, cal, fecha, tiendas]);

  // Orden del pool CONGELADOS. No hay orden de calendario cargado para congelados en el
  // Enrutador (v1): las tiendas se ordenan por grupo (RM/Costa/Regiones) como "extras".
  const sortedCalTCong = useMemo(() => ordenarCalT<CalData>(
    calTCong,
    { rm: [], costa: [], fal: [] },
    (c) => !!tiendas[c],
    esFantasmaCalT,
  ), [calTCong, tiendas]);

  // ── Sync calT → manual text ───────────────────────────────────────
  // La generación del texto (con tabs RM/COSTA/REGIONES, CH y totales)
  // ahora vive en ManualMode, que recibe sortedCalT como prop.

  // ── Calendar handlers ─────────────────────────────────────────────


  // Los conteos del Enrutador son SOLO-LECTURA (se definen en Bodega) — no hay edición manual.

  // ── Fleet handlers ────────────────────────────────────────────────
  function handleToggleFlota(idx: number) {
    const v = flota[idx];
    if (!v) return;
    const newOn = !v.on;

    // Apagar un camión CARGADO dejaba sus tiendas en tierra: la columna deja de dibujarse, el
    // camión no emite manifiesto (`rutasDesdeAsignaciones` filtra por `v.on`) y esa carga no sale
    // — pero el tablero la seguía dando por asignada, así que tampoco volvía al pool.
    //
    // No se bloquea el apagado: un camión se puede romper a las 7 y hay que poder sacarlo YA.
    // Se dice qué cuesta, y las tiendas vuelven a quedar sin asignar (donde el auto-asignar las
    // reparte entre los camiones encendidos). Un camión ya cerrado no entra: su manifiesto salió.
    if (!newOn && !isCerrada(cerradasV1, v.p)) {
      const enElCamion = manualAsignaciones[v.p]?.filter(t => t?.c) ?? [];
      if (enElCamion.length) {
        const detalle = enElCamion.map(t => `${t.c} (${t.p}P)`).join(', ');
        const cuantas = enElCamion.length === 1 ? '1 tienda asignada' : `${enElCamion.length} tiendas asignadas`;
        if (!window.confirm(
          `${v.p} tiene ${cuantas}:\n\n${detalle}\n\n` +
          'Si lo apagas, esa carga NO sale hoy. Vuelve a quedar sin asignar para que la repartas ' +
          'entre los camiones encendidos.\n\n¿Apagar y liberar esas tiendas?')) return;
        setManualAsignaciones(prev => liberarCamion(prev, v.p).asignaciones);
      }
    }

    setFlota(prev => prev.map((x, i) => i === idx ? { ...x, on: newOn } : x));
    // [F2] Al activar, registrar el momento → los camiones se ordenan por recencia (último primero).
    if (newOn) setFlotaActivadaEn(prev => ({ ...prev, [v.p]: Date.now() }));
    // Persistir "en servicio" (memoria permanente). Fire-and-forget; el toggle solo
    // {p,on} no requiere admin (ver /api/flota PATCH).
    fetch('/api/flota', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p: v.p, on: newOn }),
    }).catch(() => {});
  }
  function handleToggleTlbd(idx: number) {
    setFlota(prev => prev.map((v, i) => i === idx ? { ...v, tlbd: !v.tlbd } : v));
  }
  // [Fase 3] Conductor/pionetas ya no se editan en la tarjeta de Vehículos: se asignan por
  // ruta en FLOTA → Gestionar (post-registro). handleChoferChange (RouteCard) sigue existiendo.
  function handleAgregarVehiculo(vehiculo: Vehiculo) {
    setFlota(prev => [...prev, vehiculo]);
    setFlotaStatus('saving');
    // Persist to Supabase + sync to Sheets
    fetch('/api/flota', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(vehiculo),
    }).then(async r => {
      if (r.status === 409) {
        // Already exists — update instead
        await fetch('/api/flota', {
          method:  'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify(vehiculo),
        });
      } else if (!r.ok) {
        throw new Error(`Error ${r.status}`);
      }
      // Sync fleet to Google Sheets
      return fetch('/api/flota/export-sheets', { method: 'POST' });
    }).then(r => {
      if (r && !r.ok) throw new Error('Error sincronizando Sheets');
      setFlotaStatus('success');
      setTimeout(() => setFlotaStatus('idle'), 3000);
    }).catch(e => {
      console.error('[handleAgregarVehiculo]', e);
      setFlotaStatus('error');
      setTimeout(() => setFlotaStatus('idle'), 4000);
    });
  }
  function handleEliminarVehiculo(idx: number) {
    setFlota(prev => {
      const vehiculoEliminado = prev[idx];
      const newFlota = prev.filter((_, i) => i !== idx);
      if (vehiculoEliminado?.p) {
        setFlotaStatus('saving');
        fetch(`/api/flota?patente=${encodeURIComponent(vehiculoEliminado.p)}`, { method: 'DELETE' })
          .then(r => { if (!r.ok) throw new Error(`Error ${r.status}`); return fetch('/api/flota/export-sheets', { method: 'POST' }); })
          .then(r => { if (r && !r.ok) throw new Error('Error sincronizando Sheets'); setFlotaStatus('success'); setTimeout(() => setFlotaStatus('idle'), 3000); })
          .catch(e => { console.error('[handleEliminarVehiculo]', e); setFlotaStatus('error'); setTimeout(() => setFlotaStatus('idle'), 4000); });
      }
      return newFlota;
    });
  }
  const handleActualizarVehiculoRef = useRef<((v: Partial<Vehiculo> & { p: string }) => void) | null>(null);
  handleActualizarVehiculoRef.current = function handleActualizarVehiculo(vehiculo: Partial<Vehiculo> & { p: string }) {
    setFlotaStatus('saving');
    setFlota(prev => prev.map(v => v.p === vehiculo.p ? { ...v, ...vehiculo } : v));
    fetch('/api/flota', {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(vehiculo),
    }).then(r => { if (!r.ok) throw new Error(`Error ${r.status}`); return fetch('/api/flota/export-sheets', { method: 'POST' }); })
      .then(() => { setFlotaStatus('success'); setTimeout(() => setFlotaStatus('idle'), 3000); })
      .catch(e => { console.error('[handleActualizarVehiculo]', e); setFlotaStatus('error'); setTimeout(() => setFlotaStatus('idle'), 4000); });
  };
  function handleActualizarVehiculo(patente: string, updates: Partial<Vehiculo>) {
    handleActualizarVehiculoRef.current?.({ p: patente, ...updates });
  }

  // ── Manual text parser ────────────────────────────────────────────
  function parseManual(txt: string): { ts: StoreItem[]; errs: string[] } {
    const ts: StoreItem[] = [], errs: string[] = [];
    txt = txt.replace(/[⁠​‌‍﻿   ]/g, '');
    txt.split('\n').forEach((ln, i) => {
      const raw = ln.trim(); if (!raw) return;
      const m = raw.match(/^([A-Za-záéíóúÁÉÍÓÚñÑ0-9]+)\s*:?\s*(\d+)\s*[Pp]\s*(?:[+\-]?\s*(\d+)\s*[Bb])?/);
      if (m) {
        const c = norm(m[1]);
        if (!tiendas[c]) { errs.push(`"${m[1]}" no reconocido (línea ${i+1})`); return; }
        ts.push({ c, p: parseInt(m[2]), b: parseInt(m[3] || '0') });
      } else {
        errs.push(`Línea ${i+1}: "${raw}" — formato incorrecto`);
      }
    });
    return { ts, errs };
  }

  // ── Segunda vuelta: pendientes Supabase ──────────────────────────
  // ACUMULA en vez de sobrescribir: mantiene las pendientes previas de esa fecha que NO se
  // asignaron en esta ronda, les une las nuevas no asignadas (counts frescos) y quita las que
  // se asignaron. Así un registro parcial (p. ej. la 2ª vuelta de un subconjunto) NO borra las
  // demás pendientes del día; y al asignarlas por fin, dejan de ser pendientes.
  async function savePendientesV2(
    fechaDespacho: string,
    noAsignadas: { c: string; p: number; b: number; ch: number }[],
    asignadas: Set<string>,
  ): Promise<void> {
    const byCod = new Map<string, { c: string; p: number; b: number; ch: number }>();
    try {
      const { data } = await supabase
        .from('shared_session_state')
        .select('state')
        .eq('fecha', fechaDespacho)
        .eq('fuente', 'segunda_vuelta')
        .maybeSingle();
      const prev = ((data?.state as { stores?: { c: string; p: number; b: number; ch: number }[] } | null)?.stores) ?? [];
      for (const s of prev) if (!asignadas.has(s.c)) byCod.set(s.c, s); // previas que siguen sin asignar
    } catch {}
    for (const s of noAsignadas) byCod.set(s.c, s); // nuevas no asignadas (counts frescos)
    const stores = [...byCod.values()];

    const payload = { savedAt: new Date().toISOString(), fecha: fechaDespacho, stores };
    try { localStorage.setItem('despacho_pendientes_v2', JSON.stringify(payload)); } catch {}
    supabase
      .from('shared_session_state')
      .upsert({ fecha: fechaDespacho, fuente: 'segunda_vuelta', state: payload }, { onConflict: 'fecha,fuente' })
      .then(({ error }) => { if (error) console.error('[pendientes-v2]', error.message); });
    setPendientesV2(stores);
  }

  useEffect(() => {
    // 1. Quick path: localStorage
    try {
      const raw = localStorage.getItem('despacho_pendientes_v2');
      if (raw) {
        const saved = JSON.parse(raw) as { fecha: string; stores: { c: string; p: number; b: number; ch: number }[] };
        if (saved.fecha === fecha && saved.stores.length > 0) {
          setPendientesV2(saved.stores);
          return;
        }
      }
    } catch {}
    // 2. Cross-device path: Supabase keyed by dispatch fecha
    void (async () => {
      try {
        const { data } = await supabase
          .from('shared_session_state')
          .select('state')
          .eq('fecha', fecha)
          .eq('fuente', 'segunda_vuelta')
          .maybeSingle();
        const s = data?.state as { stores?: { c: string; p: number; b: number; ch: number }[] } | null;
        setPendientesV2(s?.stores?.length ? s.stores : []);
      } catch {}
    })();
  }, [fecha]);

  // [Punto 2] Al abrir una fecha PASADA, cargar en el pool TODAS las tiendas de bodega de ese
  // día (despacho_sesion), no solo las asignadas. Así las que quedaron sin asignar (p. ej. las
  // que se apartaron para 2ª vuelta) aparecen y se pueden asignar/registrar de forma retroactiva.
  // Solo AGREGA tiendas que no estén ya en calT (no pisa las asignaciones cargadas).
  useEffect(() => {
    if (fecha >= todayStr()) return; // solo días pasados
    let cancelled = false;
    void (async () => {
      const rows = await fetchCounts(fecha).catch(() => [] as SesionRow[]);
      if (cancelled || !rows.length) return;
      const dia = getDia(fecha);
      const calDia = (cal[dia] || cal.LU || {}) as Record<string, string[]>;
      const grpOf = (c: string): string => {
        for (const g of ['rm', 'costa', 'fal']) if ((calDia[g] || []).some(x => norm(x) === c)) return g;
        return 'rm';
      };
      const esCong = (row: SesionRow) => (row.fuente ?? '').startsWith('congelados');

      // SECO. El guard de congelados faltaba acá (sí está en la carga en vivo): sin él, al abrir
      // una fecha pasada las CAJAS de congelados entraban al pool del seco como bultos.
      // La regla NO es "agregar lo que falta" sino "completar lo que está vacío": las tiendas del
      // calendario de ese día ya están en calT con p:0/b:0 (los conteos llegan por la suscripción,
      // que es solo de HOY), así que el `if (!next[c])` de antes las dejaba vacías para siempre.
      // Y sin carga no entran al pool → "Terminar día" calculaba cero sobrantes y no mandaba nada
      // a 2ª vuelta. Ver utils/cargaFechaPasada.
      setCalT(prev => aplicarCargaDelDia(
        prev,
        rows.filter(r => !esCong(r)).map(r => ({
          cod: norm(r.tienda_cod), pallets: r.pallets, bultos: r.bultos,
          contenedores: r.contenedores ?? 0, chocolates: r.chocolates ?? 0,
        })),
        grpOf,
      ));

      // CONGELADOS. El pool de la pestaña Congelados solo se llenaba con el día de HOY, así que
      // una carga armada otro día era irrecuperable desde la interfaz. Y eso no es un caso raro:
      // congelados se despacha al día hábil siguiente, así que lo del viernes se rutea el fin de
      // semana — justo cuando "hoy" ya no es el día en que se armó.
      setCalTCong(prev => {
        const next = { ...prev };
        let changed = false;
        for (const row of rows) {
          if (!esCong(row)) continue;
          const c = norm(row.tienda_cod);
          const cajas = row.bultos ?? 0;   // las cajas viajan en `bultos` (ver applyRowCong)
          if (cajas <= 0 || next[c]) continue;
          const g = grupoCongelados(row.fuente ?? '', tiendasRef.current[c]?.sector || tiendasRef.current[c]?.z);
          next[c] = { on: true, p: 0, b: cajas, c: 0, ch: 0, g };
          changed = true;
        }
        return changed ? next : prev;
      });
    })();
    return () => { cancelled = true; };
  }, [fecha, cal]);

  function handleCargarPendientes() {
    if (!pendientesV2.length) return;
    const txt = pendientesV2.map(s => `${s.c} ${s.p}P${s.b ? ' ' + s.b + 'B' : ''}`).join('\n');
    setManualText(txt);
    setModo('man');
  }

  // ── Tab "2ª VUELTA": cargar pendientes de días anteriores (aislado del día actual) ──
  // Dos fuentes: lo que quedó GUARDADO al cerrar un día, y lo que se deduce de los datos (carga
  // registrada en bodega menos lo que entró a un manifiesto).
  //
  // El cálculo pregunta si la tienda quedó con PATENTE en Control Despacho — el registro que deja
  // cerrar un camión. Antes preguntaba por el manifiesto maestro, que es opcional, y por eso
  // inventaba pendientes; ya no hace falta desconfiar de él ni mirar qué días se cerraron.
  useEffect(() => {
    void (async () => {
      const [guardado, calculado] = await Promise.all([
        fetchPendientesV2Pasadas().catch(() => [] as PendienteV2[]),
        fetchBacklogCalculado().catch(() => [] as PendienteV2[]),
      ]);
      setPendientesV2Origen(unirBacklog(guardado, calculado));
    })();
  }, []);

  // Tab V2 POR FECHA: fechas del backlog + pool de la sub-pestaña activa (sin sumar entre fechas).
  const fechasV2 = useMemo(() => fechasBacklogV2(pendientesV2Origen), [pendientesV2Origen]);
  const conteoV2 = useMemo(() => conteoPorFecha(pendientesV2Origen), [pendientesV2Origen]);
  const calTV2 = useMemo<Record<string, CalData>>(() => {
    const dia = getDia(todayStr());
    const calDia = (cal[dia] || cal.LU || {}) as Record<string, string[]>;
    const grpOf = (cod: string): string => {
      for (const g of ['rm', 'costa', 'fal']) if ((calDia[g] || []).some(x => norm(x) === norm(cod))) return g;
      return 'rm';
    };
    return poolV2ParaFecha(pendientesV2Origen, v2Fecha, norm, grpOf);
  }, [pendientesV2Origen, v2Fecha, cal]);
  // Mantener la sub-pestaña activa válida (default: la fecha más antigua del backlog).
  useEffect(() => {
    if (fechasV2.length === 0) { if (v2Fecha) setV2Fecha(''); return; }
    if (!fechasV2.includes(v2Fecha)) setV2Fecha(fechasV2[0]);
  }, [fechasV2, v2Fecha]);

  // ── «YA RESUELTO»: lo que se despachó fuera del sistema ─────────────────────────────────────
  //
  // El backlog es una resta que se recalcula sola, así que no tiene cómo enterarse de una tienda
  // que salió a mano o se consolidó con otro envío: la muestra para siempre. Esto es el único
  // lugar donde una persona puede decirle «esto ya está».
  //
  // NO borra la carga: la fila de `despacho_sesion` queda intacta —es el registro de que Bodega
  // la armó— y lo que se guarda es la decisión, con quién la tomó y cuándo (`/api/backlog-resuelto`).
  // Por eso se puede deshacer sin haber perdido nada.
  async function marcarResueltas(fecha: string, cods: string[], deshacer = false) {
    if (!fecha || !cods.length) return;
    try {
      const res = await fetch('/api/backlog-resuelto', {
        method:  deshacer ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ fecha, cods }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      // Se relee del servidor en vez de sacarlas de la lista local: así lo que queda en pantalla
      // es lo que el cálculo dice ahora, y un fallo en la escritura se ve en el acto en vez de
      // esconderse detrás de una lista optimista que ya no coincide con la base.
      setPendientesV2Origen(await fetchBacklogCalculado().catch(() => [] as PendienteV2[]));
      const n = cods.length;
      if (deshacer) { toast.success(`${n} ${n === 1 ? 'tienda vuelve' : 'tiendas vuelven'} al backlog`); return; }
      toast.success(`${n} ${n === 1 ? 'tienda marcada' : 'tiendas marcadas'} como resuelta${n === 1 ? '' : 's'}`, {
        description: 'Sale del backlog. La carga registrada no se tocó.',
        action: { label: 'Deshacer', onClick: () => { void marcarResueltas(fecha, cods, true); } },
      });
    } catch (e) {
      console.error('[marcarResueltas]', e);
      toast.error('No se pudo marcar. La lista sigue como estaba.');
    }
  }

  // Cerrar un camión de 2ª vuelta de UNA fecha de origen: registra SOLO ese camión (vuelta 2 →
  // patente en columna "2ª Vuelta"), genera su manifiesto y quita esas tiendas de las pendientes
  // de ESA fecha. Se registra bajo la FECHA DE ORIGEN (no "hoy") para rellenar la "Patente 2. Vuelta"
  // de la fila existente (upsert por fecha::cod) en vez de crear una fila nueva bajo hoy.
  // `lote`: al cerrar VARIOS, cada camión aporta al lote su ruta y sus códigos en vez de publicar
  // el manifiesto y guardar las pendientes por su cuenta. Las dos cosas por el mismo motivo:
  //   · Manifiesto: sin esto, cerrar cuatro dejaba a la vista el del último y los otros tres se
  //     registraban sin que nadie los viera — justo lo que hay que revisar antes de despachar.
  //   · Pendientes: `savePendientesV2` LEE el estado, le saca sus códigos y lo vuelve a ESCRIBIR
  //     entero. Cuatro llamadas en el mismo tick leen las cuatro la misma lista previa, cada una
  //     quita solo lo suyo y gana la última: tres camiones quedaban registrados y despachados pero
  //     sus tiendas seguían figurando como pendientes. Una sola escritura con la unión.
  function cerrarCamionV2(fecha: string, patente: string, lote?: { rutas: Ruta[]; cods: Set<string> }) {
    const stores = asignacionesV2[fecha]?.[patente] || [];
    if (!stores.length) return;
    const delCatalogo = flota.find(v => v.p === patente);
    if (!delCatalogo) return;
    const vehicle = conGenteParaCerrar('v2', delCatalogo);
    if (!vehicle) return;
    const conductor = vehicle.ch || '';
    const grupoPorCod = (cod: string): Grupo | undefined =>
      (calTV2[norm(cod)]?.g ?? calT[norm(cod)]?.g) as Grupo | undefined;
    const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

    // Todas las tiendas del camión son de ESTA fecha de origen (sub-pestaña activa).
    const porFecha = new Map<string, StoreItem[]>([[fecha, stores]]);
    const manifiestoRutas: Ruta[] = [];

    for (const [fechaReg, grupoStores] of porFecha) {
      const ruta: Ruta = {
        v: { ...vehicle, tlbd: true }, // TLBD → 2ª vuelta (patente a columna v2)
        ts: grupoStores,
        tp: grupoStores.reduce((s, t) => s + t.p, 0),
        tb: grupoStores.reduce((s, t) => s + t.b + (t.ch ?? 0), 0),
      };
      manifiestoRutas.push(ruta);

      // 1) despacho_rm / despacho_regiones: conductor/patente/ruta (vuelta 2) bajo la fecha ORIGEN
      const routingUpdates = grupoStores.map(t => ({
        cod: t.c, conductor, patente, transporte: vehicle.empresa || 'Luis Fica',
        ruta: '1', supervisor, vuelta: 2, pioneta_1: vehicle.p1 ?? null, pioneta_2: vehicle.p2 ?? null,
      }));
      const porTabla = splitRoutingPorTabla(routingUpdates, grupoPorCod);
      (['despacho_rm', 'despacho_regiones'] as const).forEach(table => {
        if (!porTabla[table].length) return;
        fetch('/api/despacho-records', {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fecha: fechaReg, table, updates: porTabla[table] }),
        }).catch(e => console.error(`[v2 despacho-records ${table}]`, e));
      });

      // 2) Hojas DESPACHO RM/REGIONES (1 ruta) + pionetas — bajo la fecha ORIGEN
      void guardarDespachoSplitFn({ fecha: fechaReg, supervisor, rutas: [ruta], tiendas, grupoPorCod });
      actualizarPionetasRMFn({ fecha: fechaReg, rutas: [ruta] });

      // 3) CONTROL DESPACHO: patente en columna "2ª Vuelta" (tlbd=true) → upsert sobre la fila origen
      const fechaDDMM = fechaReg.split('-').reverse().join('/');
      const diaCD = DIAS[new Date(fechaReg + 'T12:00').getDay()];
      const rutasControl: RutaControl[] = [{ patente, tlbd: true, ts: grupoStores.map(t => ({ c: t.c, p: t.p, b: t.b, ch: t.ch ?? 0 })) }];
      const controlRows = buildControlRows(fechaDDMM, diaCD, rutasControl, [] as PendienteControl[]);
      if (controlRows.length) {
        fetch('/api/sheets-write', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sheet: 'CONTROL DESPACHO', rows: controlRows }) }).catch(e => console.error('[v2 control]', e));
      }

      // 4) HISTORIAL (marca vuelta 2) — bajo la fecha ORIGEN
      const histRow: (string | number)[] = [fechaDDMM, fechaTxt(fechaReg), supervisor, patente, conductor, '2', grupoStores.length, ruta.tp, ruta.tb, 0, grupoStores.map(t => t.c).join(', '), '1'];
      fetch('/api/sheets-write', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sheet: 'HISTORIAL', rows: [histRow] }) }).catch(e => console.error('[v2 historial]', e));
    }

    // 5) Quitar las despachadas SOLO de las pendientes de ESTA fecha (otras fechas de la misma
    //    tienda se conservan). Los códigos van tal cual están guardados, para casar en savePendientesV2.
    const codsFecha = codsDeCierreV2(pendientesV2Origen, fecha, stores);
    if (lote) codsFecha.forEach(c => lote.cods.add(c));
    else if (codsFecha.size) void savePendientesV2(fecha, [], codsFecha);

    // 6) Limpiar estado local (solo el camión de esta fecha) + abrir manifiesto
    setAsignacionesV2(prev => {
      const n = { ...prev };
      const f = { ...(n[fecha] || {}) };
      delete f[patente];
      n[fecha] = f;
      return n;
    });
    setPendientesV2Origen(prev => prev.filter(p => !(p.fechaOrigen === fecha && codsFecha.has(p.c))));
    if (lote) lote.rutas.push(...manifiestoRutas);
    else setManifiestoV2({ rutas: manifiestoRutas, fechaOrigen: fecha });
  }

  // [Cerrar en masa · 2ª vuelta] Cierra todos los seleccionados y abre UN manifiesto con todos.
  //
  // El estado se lee del render (`asignacionesV2`), no del que van dejando los `setState` de cada
  // cierre: cada camión toma SUS tiendas por patente, así que la foto del render alcanza para el
  // lote entero. Los `setAsignacionesV2` son funcionales y se encadenan bien.
  function cerrarVariosV2(patentes: string[]) {
    if (!v2Fecha || patentes.length === 0) return;
    // `cerrarCamionV2` sale temprano si el camión no tiene tiendas, así que lo que queda en el lote
    // es exactamente lo que se cerró: un manifiesto con todas las rutas y UNA escritura de
    // pendientes con la unión de los códigos.
    const lote = { rutas: [] as Ruta[], cods: new Set<string>() };
    cerrablesConGente('v2', patentes).forEach(p => cerrarCamionV2(v2Fecha, p, lote));
    setCerrarSelV2(new Set());
    if (lote.cods.size) void savePendientesV2(v2Fecha, [], lote.cods);
    if (lote.rutas.length) setManifiestoV2({ rutas: lote.rutas, fechaOrigen: v2Fecha });
  }

  // ── Fase B: postear el summary del día (INSERT en historial_despacho, primario) ──
  // Nota: /api/historial-despacho hace INSERT (append), NO upsert → hay que postearlo UNA sola
  // vez por día. Por eso el cierre por vehículo NO postea summary por camión (igual que V2), y
  // el summary del día se postea solo (a) en el registro global, o (b) al cerrar el ÚLTIMO camión.
  async function postSummaryDiaFn(rutas: Ruta[]): Promise<void> {
    const totalPallets = rutas.reduce((acc, r) => acc + r.ts.reduce((a, t) => a + t.p, 0), 0);
    const totalBultos  = rutas.reduce((acc, r) => acc + r.ts.reduce((a, t) => a + t.b + ((t as { ch?: number }).ch ?? 0), 0), 0);
    const totalTiendas = new Set(rutas.flatMap(r => r.ts.map(t => t.c))).size;
    const totalRutas   = rutas.length;
    const kmTotal      = Math.round((rutas.reduce((acc, r) => acc + (r._kmReal ?? 0), 0)) * 10) / 10;
    await fetch('/api/historial-despacho', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fecha, supervisor, totalTiendas, totalPallets, totalBultos, totalRutas, kmTotal,
        resumen: rutas.map(r => ({
          patente: r.v.p, conductor: deCamion(tripRef.current, 'seco', r.v.p)?.ch || r._choferAsignado || r.v.ch,
          tiendas: r.ts.map(t => t.c), pallets: r.tp, bultos: r.tb,
        })),
      }),
    });
  }

  // ── Fase B: Cerrar un camión de 1ª VUELTA (cierre por vehículo) ──────────────────
  // Registra SOLO ese camión (fecha del día, vuelta 1 → patente en columna v1), genera su
  // manifiesto y lo añade a `cerradasV1` (cross-device). NO postea el summary del día por
  // camión (append-only) salvo que con este cierre queden TODAS las rutas cerradas: en ese caso
  // postea el summary una vez y marca el día `rutas_reg` (igual que el registro global).
  // rutaOverride: para cerrar desde el board DESPACHO (sin "Calcular"), pasando la ruta armada
  // desde las asignaciones crudas. Sin override, usa la ruta ya calculada de `results`.
  function cerrarCamionV1(patente: string, rutaOverride?: Ruta, skipPush = false) {
    if (isCerrada(cerradasV1Ref.current, patente)) return; // ya cerrado → idempotente, no re-escribir
    const rutaBase = rutaOverride ?? results?.rutas.find(r => normPatente(r.v.p) === normPatente(patente));
    if (!rutaBase || rutaBase.ts.length === 0) return;
    const vConGente = conGenteParaCerrar('seco', rutaBase.v);
    if (!vConGente) return;
    const ruta: Ruta = { ...rutaBase, v: vConGente };

    const conductor = ruta._choferAsignado || ruta.v.ch || '';
    const empresa   = ruta.v.empresa || 'Luis Fica';
    const grupoPorCod = (cod: string): Grupo | undefined => calT[norm(cod)]?.g as Grupo | undefined;

    // 1) despacho_rm / despacho_regiones: conductor/patente/ruta (vuelta 1)
    const routingUpdates = ruta.ts.map(t => ({
      cod: t.c, conductor, patente, transporte: empresa,
      ruta: '1', supervisor, vuelta: 1, pioneta_1: ruta.v.p1 ?? null, pioneta_2: ruta.v.p2 ?? null,
    }));
    const porTabla = splitRoutingPorTabla(routingUpdates, grupoPorCod);
    (['despacho_rm', 'despacho_regiones'] as const).forEach(table => {
      if (!porTabla[table].length) return;
      fetch('/api/despacho-records', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fecha, table, updates: porTabla[table] }),
      }).catch(e => console.error(`[v1 despacho-records ${table}]`, e));
    });

    // 2) Hojas DESPACHO RM/REGIONES (1 ruta) + pionetas
    void guardarDespachoSplitFn({ fecha, supervisor, rutas: [ruta], tiendas, grupoPorCod });
    actualizarPionetasRMFn({ fecha, rutas: [ruta] });

    // 3) CONTROL DESPACHO: patente en columna "1ª Vuelta" (tlbd=false)
    const fechaDDMM = fecha.split('-').reverse().join('/');
    const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const diaCD = DIAS[new Date(fecha + 'T12:00').getDay()];
    const rutasControl: RutaControl[] = [{ patente, tlbd: false, ts: ruta.ts.map(t => ({ c: t.c, p: t.p, b: t.b, ch: (t as { ch?: number }).ch ?? 0 })) }];
    const controlRows = buildControlRows(fechaDDMM, diaCD, rutasControl, [] as PendienteControl[]);
    if (controlRows.length) {
      fetch('/api/sheets-write', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sheet: 'CONTROL DESPACHO', rows: controlRows }) }).catch(e => console.error('[v1 control]', e));
    }

    // 4) HISTORIAL (append, marca vuelta 1) — 1 fila para este camión
    const histRow: (string | number)[] = [fechaDDMM, fechaTxt(fecha), supervisor, patente, conductor, '1', ruta.ts.length, ruta.tp, ruta.tb, ruta._kmReal ?? 0, ruta.ts.map(t => t.c).join(', '), '1'];
    fetch('/api/sheets-write', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sheet: 'HISTORIAL', rows: [histRow] }) }).catch(e => console.error('[v1 historial]', e));

    // 5) Marcar la patente como cerrada (cross-device) y abrir su manifiesto.
    //    Merge sobre el REF (no el closure): así el cierre en masa acumula en vez de pisarse. En masa
    //    el push se hace una sola vez al final con el set completo (skipPush) para no correr N upserts.
    const cierre = marcarCerradas({ patentes: cerradasV1Ref.current, marcas: marcasV1Ref.current }, [patente], new Date().toISOString());
    const next = cierre.patentes;
    marcasV1Ref.current = cierre.marcas;
    cerradasV1Ref.current = next;
    setCerradasV1(next);
    if (!skipPush) pushCerradasV1(next);
    // ACUMULA los manifiestos del día en vez de reemplazar. Antes era `setManifiestoV1([ruta])`:
    // al cerrar varios camiones (uno a uno o en masa) solo sobrevivía el ÚLTIMO, y como es
    // ManifiestoPanel quien persiste a rutas_despacho/ruta_tiendas y genera el token_qr, los
    // demás camiones quedaban SIN manifiesto guardado y sin QR de fiscalización.
    // El updater funcional es obligatorio: el cierre en masa hace forEach en un mismo tick de
    // React, así que con el closure congelado los setState se pisarían igual (mismo motivo por
    // el que `cerradasV1` usa un ref). Se agrega al FINAL (append) y se deduplica por patente:
    // el orden de cierre es el que numera las rutas vía `offsetSeq`.
    setManifiestoV1(prev => [
      ...(prev ?? []).filter(r => normPatente(r.v.p) !== normPatente(ruta.v.p)),
      ruta,
    ]);

    // 6) Si con este cierre quedan TODAS las rutas cerradas → completar el día:
    //    postear summary (una vez) y marcar 'rutas_reg' (igual que el registro global).
    if (results && todasCerradas(results.rutas, next)) {
      void postSummaryDiaFn(results.rutas).catch(e => console.error('[v1 summary día]', e));
      void pushSessionState('rutas_reg', { at: new Date().toISOString(), supervisor, byVehiculo: true }, userId, fecha);
      setUnregisteredDays(prev => prev.filter(d => d !== fecha));
    }
  }

  /**
   * Cierra un camión del tablero CONGELADOS: emite su manifiesto y deja el ruteo escrito.
   *
   * Es un flujo PARALELO al del seco, no el mismo con otro nombre. Las diferencias no son de
   * forma:
   *
   *  · Las filas de estas cajas YA están en DESPACHO CONGELADOS y en despacho_rm/regiones desde
   *    que Bodega registró. El cierre NO vuelve a escribir la hoja de despacho —eso duplicaría—;
   *    solo completa el ruteo (transporte, patente, conductor) sobre las filas que ya existen.
   *  · El resumen va a CONTROL DESPACHO CONG., no a CONTROL DESPACHO, y con la patente sobre la
   *    fila que Bodega dejó vacía (upsert por Fecha Despacho + Tienda).
   *  · No hay 2ª vuelta: la flota interna no la da.
   *  · El manifiesto lleva la fecha de DESPACHO además de la de armado — que para congelados es
   *    el día hábil siguiente, no mañana.
   */
  function cerrarCamionCongelados(patente: string, skipPush = false) {
    if (isCerrada(cerradasCongRef.current, patente)) return;  // idempotente
    const stores = asignacionesCong[patente] || [];
    if (!stores.length) return;
    const delCatalogo = flota.find(v => normPatente(v.p) === normPatente(patente));
    if (!delCatalogo) return;
    const vehicle = conGenteParaCerrar('cong', delCatalogo);
    if (!vehicle) return;

    // [Fondo/cola] Si alguien ordenó este camión a mano, su orden MANDA: recalcular acá borraría
    // en silencio una decisión tomada mirando el camión. Los que nadie tocó se siguen calculando
    // por cercanía, igual que siempre.
    const ordered = ordenManualRef.current.has(normPatente(patente)) ? stores
                  : stores.length > 1 ? nn(stores, gps, cdRef.current) : stores;
    const ruta: Ruta = {
      v: vehicle,
      ts: ordered,
      tp: ordered.reduce((s, t) => s + t.p, 0),
      tb: ordered.reduce((s, t) => s + t.b + ((t as { ch?: number }).ch ?? 0), 0),
    };

    const conductor = ruta._choferAsignado || vehicle.ch || '';
    const empresa   = vehicle.empresa || 'Flota interna';
    const grupoPorCod = (cod: string): Grupo | undefined => calTCong[norm(cod)]?.g as Grupo | undefined;

    // 1) Ruteo sobre las filas que Bodega ya escribió. `fecha` es la de ARMADO, que es con la que
    //    se guardaron — ver construirItemsCongelados.
    const routingUpdates = ordered.map(t => ({
      cod: t.c, conductor, patente, transporte: empresa,
      ruta: '1', supervisor, vuelta: 1, pioneta_1: vehicle.p1 ?? null, pioneta_2: vehicle.p2 ?? null,
    }));
    const porTabla = splitRoutingPorTabla(routingUpdates, grupoPorCod);
    (['despacho_rm', 'despacho_regiones'] as const).forEach(table => {
      if (!porTabla[table].length) return;
      fetch('/api/despacho-records', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fecha, table, updates: porTabla[table] }),
      }).catch(e => console.error(`[cong despacho-records ${table}]`, e));
    });

    // 2) CONTROL DESPACHO CONG.: la patente sobre la fila que Bodega dejó vacía.
    const filasControl = buildControlCongeladosRows(
      ordered.map(t => ({ cod: t.c, cc: 0, cn: t.b + ((t as { ch?: number }).ch ?? 0), patente })),
      { fechaArmado: fecha, fechaDespacho: despachoCongDe(fecha) },
      (cod: string) => tiendas[norm(cod)]?.region ?? '',
    );
    if (filasControl.length) {
      fetch('/api/sheets-write', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // soloPatente: el cierre NO sabe el desglose CC/CN (pushCounts solo guarda el total), así
        // que toca únicamente la columna de patente. Ver utils/ruteoControlCong.
        body: JSON.stringify({ sheet: 'CONTROL DESPACHO CONG.', rows: filasControl, soloPatente: true }),
      }).catch(e => console.error('[cong control]', e));
    }

    // 3) Marcar cerrada (cross-device) y acumular el manifiesto. Mismo motivo que en el seco para
    //    usar el ref y el updater funcional: el cierre en masa corre en un solo tick.
    const cierre = marcarCerradas({ patentes: cerradasCongRef.current, marcas: marcasCongRef.current }, [patente], new Date().toISOString());
    const next = cierre.patentes;
    marcasCongRef.current = cierre.marcas;
    cerradasCongRef.current = next;
    setCerradasCong(next);
    if (!skipPush) pushCerradasCong(next);
    setManifiestoCong(prev => [
      ...(prev ?? []).filter(r => normPatente(r.v.p) !== normPatente(ruta.v.p)),
      ruta,
    ]);
  }

  const cerrarVariosCongelados = (patentes: string[]) => {
    cerrablesConGente('cong', patentes).forEach(p => cerrarCamionCongelados(p, true));
    pushCerradasCong(cerradasCongRef.current);
    setCerrarSelCong(new Set());
  };

  // [Fase 3] Cierre por camión desde el board DESPACHO (1ª vuelta) SIN "Calcular": arma la ruta
  // desde las asignaciones crudas (manualAsignaciones) + nn (secuencia del manifiesto) y reutiliza
  // cerrarCamionV1 vía rutaOverride. Mismo modelo que cerrarCamionV2 (2ª vuelta). El "completar
  // día" se hace con "Listo por hoy" o el registro global.
  function cerrarCamionV1Board(patente: string, skipPush = false) {
    const stores = manualAsignaciones[patente] || [];
    if (!stores.length) return;
    const vehicle = flota.find(v => normPatente(v.p) === normPatente(patente));
    if (!vehicle) return;
    // [Fondo/cola] Si alguien ordenó este camión a mano, su orden MANDA: recalcular acá borraría
    // en silencio una decisión tomada mirando el camión. Los que nadie tocó se siguen calculando
    // por cercanía, igual que siempre.
    const ordered = ordenManualRef.current.has(normPatente(patente)) ? stores
                  : stores.length > 1 ? nn(stores, gps, cdRef.current) : stores;
    const ruta: Ruta = {
      v: vehicle,
      ts: ordered,
      tp: ordered.reduce((s, t) => s + t.p, 0),
      tb: ordered.reduce((s, t) => s + t.b + ((t as { ch?: number }).ch ?? 0), 0),
    };
    cerrarCamionV1(patente, ruta, skipPush);
    // NOTA: el "leftover → 2ª vuelta" NO se hace aquí (en cada cierre de camión) porque mandaba a
    // 2ª vuelta todo lo que aún no se había asignado a los OTROS camiones, cortando el flujo. Se
    // hace una sola vez al cerrar la jornada ("Listo por hoy", ver handleListoPorHoy).
  }

  // [Cerrar en masa] Marca/desmarca una patente para cerrar en grupo.
  const toggleCerrarSel = (patente: string) => setCerrarSel(prev => {
    const next = new Set(prev);
    if (next.has(patente)) next.delete(patente); else next.add(patente);
    return next;
  });
  // Cierra todos los camiones seleccionados de una (cerrarCamionV1Board ya es idempotente; los que
  // no tienen tiendas o exceden capacidad simplemente no se cierran adentro).
  const cerrarVariosCamiones = (patentes: string[]) => {
    cerrablesConGente('seco', patentes).forEach(p => cerrarCamionV1Board(p, true)); // skipPush: acumulan en el ref
    pushCerradasV1(cerradasV1Ref.current);               // un solo push con TODAS las cerradas
    setCerrarSel(new Set());
  };

  // [Reabrir camión · 16/11/2026] Lo contrario de cerrar, para corregir un camión cerrado antes de
  // que salga. Primero el servidor anula su manifiesto (y se niega si el camión ya salió); recién
  // con eso confirmado se saca la patente de las cerradas. Al revés quedaría un camión abierto en el
  // tablero con un manifiesto vivo en /conductor-hub y en Bodega, que es lo que «Un camión cerrado
  // está CONGELADO» (utils/cierrePorVehiculo.ts) prohíbe.
  //
  // Las tiendas se quedan en el camión: reabrir no es vaciarlo. Al volver a cerrar se reescribe el
  // ruteo y sale un manifiesto nuevo con otro código y otro QR.
  //
  // 2ª vuelta no tiene reabrir: ese tablero saca el camión al cerrarlo y le borra las pendientes,
  // así que no queda un camión cerrado que reabrir.
  const reabriendoRef = useRef<Set<string>>(new Set());
  async function reabrirCamion(tablero: 'seco' | 'congelados', patente: string) {
    const pat = normPatente(patente);
    if (reabriendoRef.current.has(`${tablero}:${pat}`)) return;
    const stores = (tablero === 'seco' ? manualAsignaciones : asignacionesCong)[patente] ?? [];
    if (!(await confirmar(pedidoReabrirCamion(patente, stores.length)))) return;
    reabriendoRef.current.add(`${tablero}:${pat}`);
    const fechaDelPedido = fecha;
    let idAnulado: number | null = null;
    try {
      const res = await fetch('/api/rutas-despacho', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fecha: fechaDelPedido, patente, tipo: tablero === 'seco' ? 'seco' : 'congelado',
          cods: stores.map(t => t.c),
        }),
      });
      const json = await res.json().catch(() => ({})) as { error?: string; id?: number };
      if (!res.ok) throw new Error(json.error ?? `error ${res.status}`);
      idAnulado = json.id ?? null;
    } catch (e) {
      // Toast largo y no el banner de errores: el banner no se puede cerrar, y esto no es un estado
      // del tablero sino la respuesta a un clic. El camión sigue cerrado, que es lo seguro.
      toast.error(avisoNoReabierto(patente, e instanceof Error ? e.message : 'sin conexión'), { duration: 10000 });
      return;
    } finally {
      reabriendoRef.current.delete(`${tablero}:${pat}`);
    }
    // Cambió el día mientras volaba: lo de la base ya está hecho, pero las cerradas en pantalla son
    // de otra fecha y no se tocan. Al volver a ese día se leen del servidor.
    if (fechaDelPedido !== fecha) return;
    const ahora = new Date().toISOString();
    if (tablero === 'seco') {
      const e = marcarReabierta({ patentes: cerradasV1Ref.current, marcas: marcasV1Ref.current }, patente, ahora);
      marcasV1Ref.current = e.marcas;
      cerradasV1Ref.current = e.patentes;
      setCerradasV1(e.patentes);
      pushCerradasV1(e.patentes);
      setManifiestoV1(prev => prev?.filter(r => normPatente(r.v.p) !== pat) ?? null);
    } else {
      const e = marcarReabierta({ patentes: cerradasCongRef.current, marcas: marcasCongRef.current }, patente, ahora);
      marcasCongRef.current = e.marcas;
      cerradasCongRef.current = e.patentes;
      setCerradasCong(e.patentes);
      pushCerradasCong(e.patentes);
      setManifiestoCong(prev => prev?.filter(r => normPatente(r.v.p) !== pat) ?? null);
    }
    // Se saca al tiro de lo guardado, sin esperar la relectura: si se vuelve a cerrar antes de que
    // llegue, el panel tomaría el id y el QR del manifiesto recién anulado y no guardaría el nuevo.
    if (idAnulado != null) setManifiestosGuardados(prev => prev.filter(m => m.id !== idAnulado));
    setRecargaGuardados(n => n + 1);
    toast.success(`${patente} quedó abierto. Al volver a cerrarlo sale un manifiesto nuevo.`);
  }

  // [Cerrar en masa] al cambiar de fecha, limpiar la selección de camiones para cerrar.
  useEffect(() => { setCerrarSel(new Set()); setCerrarSelCong(new Set()); }, [fecha]);
  // La selección de 2ª vuelta vive por FECHA DE ORIGEN: al cambiar de sub-pestaña se limpia, o se
  // arrastraría una patente elegida para otro día.
  useEffect(() => { setCerrarSelV2(new Set()); }, [v2Fecha]);

  // ── Cierre de jornada: marca "listo por hoy" cross-device ─────────
  useEffect(() => {
    setCerrado(false);
    void (async () => {
      try {
        const { data } = await supabase
          .from('shared_session_state')
          .select('state')
          .eq('fecha', fecha)
          .eq('fuente', 'cierre')
          .maybeSingle();
        if (data?.state) setCerrado(true);
      } catch {}
    })();
  }, [fecha]);

  // [Fase 5] "Listo por hoy" ya no escribe: arma el preflight y lo pone a confirmar.
  //
  // Casi todos los incidentes de estas semanas —40LIL sin patente, los registros dobles, los
  // manifiestos perdidos— se detectan mirando lo mismo que el resumen de cierre, un segundo antes
  // de escribir. No bloquea nada: el coordinador puede registrar igual (ver `PreflightCierrePanel`).
  async function handleListoPorHoy() {
    const registrado = [...sesionRowsRef.current.keys()];
    // Los manifiestos se RELEEN acá, no se usan los del montaje.
    //
    // El efecto que los carga depende solo de `fecha`, así que se consulta una vez al abrir el
    // Enrutador y nunca más. Entre eso y apretar "Listo por hoy" pasa la jornada entera, y cada
    // camión que se cierra guarda el suyo. La lista seguía siendo la del principio —vacía si ese
    // día todavía no se había cerrado nada— y el chequeo acusaba de "cerrado sin manifiesto" a
    // TODOS los camiones cerrados. Pasó el 22/09 con seis, y los seis estaban guardados.
    //
    // Releer cubre además lo que se cerró desde otro equipo, que el montaje tampoco vería.
    let manifiestos = manifiestosGuardados;
    try {
      const r = await fetch(`/api/rutas-despacho?fecha=${encodeURIComponent(fecha)}`);
      if (r.ok) {
        const j = await r.json();
        if (Array.isArray(j?.data)) { manifiestos = j.data as ManifiestoGuardado[]; setManifiestosGuardados(manifiestos); }
      }
    } catch { /* si la relectura falla se usa lo último que se sabía: mejor que acusar en falso */ }
    setPreflight(preflightCierre({
      fecha,
      enElPool: codsEnPool(calT),
      asignaciones: manualAsignaciones,
      conDatosDeBodega: registrado,
      // La capacidad sale de la flota del día: sin ella el chequeo no corre, en vez de inventarse.
      capacidades: Object.fromEntries(flota.map(v => [v.p, v.c])),
      cerradas: cerradasV1Ref.current,
      manifiestos,
      // Apagar un camión no saca sus tiendas del tablero, pero sí impide que emita manifiesto:
      // esa carga no sale y hasta acá nada lo decía.
      patentesActivas: flota.filter(v => v.on).map(v => v.p),
    }));
  }

  function ejecutarCierre() {
    setPreflight(null);
    // [Feedback motor — cobertura modo drag] En el tablero DESPACHO el coordinador arma a mano y
    // nunca pasa por la vista de comparación, así que `handleUsarRuta` no graba nada: sin esto, los
    // días 100% drag no entran al corpus. Al terminar el día calculamos qué HABRÍA propuesto el motor
    // y lo comparamos con lo que quedó armado. Solo si el día no se grabó ya desde la comparación.
    if (feedbackFechaRef.current !== fecha && Object.keys(manualAsignaciones).length > 0) {
      const { extGps, extTiendas } = buildExtendidos(gps, tiendas);
      const paradasItems = paradasAdicionales.filter(p => p.gps).map(p => ({ c: p.id, p: p.p, b: p.b }));
      const allItems     = [...poolDesdeCalT(calT, terminadas), ...paradasItems];
      const finalRutas    = rutasDesdeAsignaciones(manualAsignaciones, flota, extGps, cdRef.current, extTiendas);
      if (finalRutas.length) {
        const { rutas: propuesta, segundaVuelta, sinFlota } = enrutar(allItems, extGps, extTiendas);
        registrarFeedback({ propuestaRutas: propuesta, motor: 'v2', finalRutas, segundaVuelta, sinFlota, elegida: 'mia' });
      }
    }
    // Al cerrar la JORNADA (no en cada camión), lo que quedó SIN asignar a ningún camión pasa a
    // pendiente de 2ª vuelta — así no se pierde, pero sin cortar el flujo de asignación mientras
    // todavía estás cerrando camiones.
    // [P10] Se pasa además la carga REGISTRADA del día (`despacho_sesion`) como respaldo de `calT`:
    // una tienda armada y registrada que no esté en el `calT` del momento igual queda pendiente.
    // Sin esto, 40LIL del 01/09 (3 pallets + 4 chocolates ya registrados, sin patente) desapareció
    // del backlog y no se podía designar a 2ª vuelta pese a tener toda su data en la BD.
    const registrado = [...sesionRowsRef.current.entries()].map(([cod, r]) => ({
      cod, pallets: r.pallets, bultos: r.bultos, contenedores: r.contenedores, chocolates: r.chocolates,
    }));
    const { leftover, asignadas } = poolPendiente(calT, manualAsignaciones, registrado);
    if (leftover.length) void savePendientesV2(fecha, leftover, asignadas);
    // [Fase 1] Cerrar el día es la acción MÁS irreversible del Enrutador —emite manifiestos, genera
    // los QR y escribe el registro— y no devolvía nada: la pantalla volvía al tablero igual que
    // antes. El 03/09 cuatro tiendas quedaron en el manifiesto y fuera del registro, y se descubrió
    // al día siguiente. Con el resumen se ve en el momento, con los camiones todavía en el patio.
    const resumen = resumenCierre(
      fecha,
      codsEnPool(calT),
      manualAsignaciones,
      registrado.map(r => r.cod),
    );

    const payload = { closedAt: new Date().toISOString(), by: supervisor || '' };
    supabase
      .from('shared_session_state')
      .upsert({ fecha, fuente: 'cierre', state: payload }, { onConflict: 'fecha,fuente' })
      .then(({ error }) => {
        if (error) {
          // Antes se marcaba cerrado ANTES de guardar y el error solo iba a consola: la pantalla
          // decía que el día cerró aunque la escritura nunca llegara.
          console.error('[cierre-jornada]', error.message);
          setCierreResumen({ ...resumen, error: 'No se pudo cerrar el día: la marca de cierre no llegó a guardarse. Revisa tu conexión y vuelve a intentar.' });
          return;
        }
        setCerrado(true);
        setCierreResumen(resumen);
        // El registro del día vive en la HOJA; la copia de Supabase que alimenta el panel Estado y
        // la recepción en tienda solo se refresca cuando alguien corre el sync. Encadenarlo acá
        // —el mismo patrón que ya usa Bodega al terminar— evita que esas pantallas muestren menos
        // de lo que realmente salió. `keepalive` para que sobreviva si se cierra la pestaña.
        fetch('/api/sync-despacho', { method: 'POST', keepalive: true }).catch(() => {});
      });
  }

  // ── Extra stops helpers ───────────────────────────────────────────
  function buildExtendidos(baseGps: Record<string, number[]>, baseTiendas: Record<string, TiendaInfo>) {
    const extGps     = { ...baseGps };
    const extTiendas: Record<string, TiendaInfo & { _parada?: boolean; _tipo?: string; _desc?: string }> = { ...baseTiendas };
    paradasAdicionales.filter(p => p.gps).forEach(p => {
      extGps[p.id] = p.gps;
      extTiendas[p.id] = { n: p.direccion, z: p.tipo === 'entrega' ? 'Entrega' : 'Retiro', v: '', _parada: true, _tipo: p.tipo, _desc: p.descripcion };
    });
    return { extGps, extTiendas };
  }

  // [Enrutador V2] Enruta un pool con el motor geográfico nuevo (o cae a asignar() con el flag
  // apagado). Devuelve { rutas, fueraDeRadio, avisos }. enrutarV2 recibe el pool COMPLETO y hace
  // el triage de radio RM solo — NO hay que filtrarle las tiendas lejanas antes.
  // `zonas` es la capa 3 (quién cubre cada zona, configurable en Config → Transportistas). Hasta
  // acá se descargaba y solo alimentaba las etiquetas y avisos del tablero: el motor seguía usando
  // ZONAS_DEFAULT, así que cambiar un transportista en Config no movía ni una tienda. Pasarla acá
  // es lo que hace que esa pantalla signifique algo. Si no cargó todavía, `undefined` → el default.
  // `enrutarCon` recibe la flota explícita para poder excluir camiones (p. ej. los ya cerrados);
  // `enrutar` es el caso normal, con la flota ACTIVA (nunca con toda: un camión apagado no sale
  // hoy, y proponerle una ruta terminaba asignándole tiendas que después el tablero esconde —
  // bug reportado 2026-09-08, "10 tiendas asignadas a camiones que tuve que activar para ver-
  // las". `completarAsignacion`/`flotaConCapacidadRestante` ya filtraban por `.on`; esto empareja
  // el resto de los flujos (Reasignar todo, Calcular manual) con ese mismo criterio).
  const enrutarCon = (
    flotaUsada: Vehiculo[], pool: StoreItem[],
    egps: Record<string, number[]>, etiendas: Record<string, TiendaInfo>,
  ): ResultadoEnrutador =>
    ENRUTADOR_V2
      ? enrutarV2(pool, flotaUsada, egps, cdRef.current, etiendas, zonasCfg ? { zonas: zonasCfg } : {})
      : { rutas: asignar(pool, flotaUsada, egps, cdRef.current, null, null, null, etiendas, false),
          consolidacion: [], fueraDeRadio: [], costa: [], segundaVuelta: [], sinFlota: [], avisos: [] };
  const enrutar = (pool: StoreItem[], egps: Record<string, number[]>, etiendas: Record<string, TiendaInfo>): ResultadoEnrutador =>
    enrutarCon(flota.filter(v => v.on), pool, egps, etiendas);

  // ── Calculate routes (modo MANUAL) ───────────────────────────────
  // Nota: el tab CALCULAR fue eliminado; este handler sólo se activa desde el modo MANUAL.
  function handleCalcular() {
    const errs: string[] = [];
    const tx = manualText.trim();
    if (!tx) { setErrors(['Ingresa al menos una tienda.']); return; }
    const r = parseManual(tx);
    let ts: StoreItem[] = r.ts; errs.push(...r.errs);

    if (errs.length) setErrors(errs); else setErrors([]);
    if (!ts.length) { setErrors(prev => [...prev, 'No hay tiendas válidas.']); return; }

    const { extGps, extTiendas } = buildExtendidos(gps, tiendas);
    paradasAdicionales.filter(p => p.gps).forEach(p => ts.push({ c: p.id, p: p.p, b: p.b }));

    const { rutas, avisos } = enrutar(ts, extGps, extTiendas);
    if (avisos.length) setErrors(prev => [...prev, ...avisos]);
    setResults({ ts, rutas, extGps, extTiendas });
    kmTotalRealRef.current = null;
    setKmPorRuta({}); setLegDataPorRuta({});

    // Guardar tiendas sin asignar para segunda vuelta (cross-device via Supabase, keyed by fecha dispatch)
    const asignadas = new Set(rutas.flatMap(r => r.ts.map(t => t.c)));
    const noAsignadas = ts.filter(t => !asignadas.has(t.c) && !t.c.startsWith('_P'));
    const pendV2 = noAsignadas.map(t => ({ c: t.c, p: t.p, b: t.b, ch: (calT[t.c]?.ch ?? 0) }));
    void savePendientesV2(fecha, pendV2, asignadas);
  }

  // ── Calculate manual routes ───────────────────────────────────────
  // ── IA: helpers compartidos (asignación por IA para el tablero y para la comparación) ────────
  // Payload para /api/asignar-ia: tiendas activas con carga, camiones disponibles (no-2ªvuelta) y la
  // referencia por cercanía GPS del optimizador (cómputo local, gratis; pista no obligatoria).
  function construirPayloadIA(): { stores: IAStore[]; trucks: IATruck[]; gpsRef?: Record<string, string[]> } {
    // [PASO 2] Pool con los CUATRO tipos: contenedores (calT[c].c) suman a p (ocupan piso como un
    // pallet), chocolates van en ch. El filtro incluye tiendas de solo cont./choc. (antes se perdían).
    const stores: IAStore[] = Object.keys(calT)
      .filter(c => enElPool(calT[c]) && terminadas.has(c))
      .map(c => ({ cod: c, p: calT[c].p + (calT[c].c ?? 0), b: calT[c].b, ch: calT[c].ch ?? 0, zona: tiendas[c]?.z || tiendas[c]?.corredor || '' }));
    const trucks: IATruck[] = flota
      .filter(v => v.on && !v.tlbd)
      .map(v => ({ patente: v.p, tipo: v.t, capP: v.c, capB: v.b, refrigerado: !!v.refrigerado, porton: !!v.porton }));

    let gpsRef: Record<string, string[]> | undefined;
    try {
      const { extGps, extTiendas } = buildExtendidos(gps, tiendas);
      const items: StoreItem[] = stores.map(s => ({ c: s.cod, p: s.p, b: s.b, ch: s.ch }));
      const gpsRutas = enrutar(items, extGps, extTiendas).rutas;
      const truckSet = new Set(trucks.map(t => t.patente));
      const ref: Record<string, string[]> = {};
      gpsRutas.forEach(r => { if (r.ts.length && truckSet.has(r.v.p)) ref[r.v.p] = r.ts.map(t => t.c); });
      gpsRef = Object.keys(ref).length ? ref : undefined;
    } catch { gpsRef = undefined; }

    return { stores, trucks, gpsRef };
  }

  // Llama a la IA y devuelve la propuesta (patente→tiendas). Lanza si la API falla.
  async function solicitarAsignacionIA(
    payload: { stores: IAStore[]; trucks: IATruck[]; gpsRef?: Record<string, string[]> },
  ): Promise<{ asignaciones: Record<string, StoreItem[]>; warnings: string[] }> {
    const res  = await fetch('/api/asignar-ia', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fecha, ...payload }),
    });
    const json = await res.json() as { asignaciones?: Record<string, StoreItem[]>; warnings?: string[]; error?: string };
    if (!res.ok) throw new Error(json.error ?? `error ${res.status}`);
    return { asignaciones: json.asignaciones ?? {}, warnings: json.warnings ?? [] };
  }

  function handleCalcularManual() {
    const { extGps, extTiendas } = buildExtendidos(gps, tiendas);

    // [PASO 2] Pool con los cuatro tipos (contenedores suman a p, chocolates en ch, incluye tiendas
    // de solo cont./choc.) — antes armaba {c,p,b} y perdía contenedores y chocolates.
    const tiendasActivas = poolDesdeCalT(calT, terminadas);

    const paradasItems = paradasAdicionales.filter(p => p.gps).map(p => ({ c: p.id, p: p.p, b: p.b }));
    const allItems     = [...tiendasActivas, ...paradasItems];

    const manualRutas   = rutasDesdeAsignaciones(manualAsignaciones, flota, extGps, cdRef.current, extTiendas);
    const rebalanceadas = rebalanceIfOver(manualRutas, extGps, extTiendas);

    // Columna alternativa: se muestra YA con el optimizador GPS (síncrono) y, en segundo plano, se
    // consulta la IA para reemplazarla. Si la IA falla o tarda, queda el GPS con aviso — el usuario
    // siempre sabe qué motor ve (etiqueta "Ruta IA" 🤖 vs "Ruta Óptima (GPS)" 🗺️ + aviso de caída).
    // Los avisos del motor (tiendas fuera del radio RM, sin coordenadas, camión sobrecargado) se
    // muestran ACÁ, al calcular. Antes se descartaban en esta rama y la tienda desaparecía de la
    // propuesta sin explicación: recién se enteraba al registrar, y sin el motivo.
    const { rutas: gpsRutas, avisos, segundaVuelta, sinFlota } = enrutar(allItems, extGps, extTiendas);
    if (avisos.length) setErrors(avisos);
    const token    = ++comparacionTokenRef.current;
    const payload  = construirPayloadIA();
    const usaIA    = payload.stores.length > 0 && payload.trucks.length > 0;

    setComparisonData({
      manual: rebalanceadas, optima: gpsRutas, ts: allItems, extGps, extTiendas,
      rebalanceada: rebalanceadas !== manualRutas,
      fuenteAlt: 'gps', iaCargando: usaIA,
      segundaVuelta, sinFlota,
    });
    if (!usaIA) return;

    void (async () => {
      try {
        const { asignaciones } = await solicitarAsignacionIA(payload);
        if (comparacionTokenRef.current !== token) return; // llegó una comparación más nueva
        const iaRutas = rutasDesdeAsignaciones(asignaciones, flota, extGps, cdRef.current, extTiendas);
        if (!iaRutas.length) {
          setComparisonData(prev => prev ? { ...prev, iaCargando: false, iaError: 'La IA no devolvió asignaciones' } : prev);
          return;
        }
        setComparisonData(prev => prev ? { ...prev, optima: iaRutas, fuenteAlt: 'ia', iaCargando: false, iaError: undefined } : prev);
      } catch (e) {
        if (comparacionTokenRef.current !== token) return;
        const msg = e instanceof Error ? e.message : 'IA no disponible';
        setComparisonData(prev => prev ? { ...prev, iaCargando: false, iaError: msg } : prev);
      }
    })();
  }

  // ── [E4·4b] Auto-asignación por CLUSTERS históricos (instantánea, local, sin LLM) ─────
  // Carga los clusters una vez al montar. `autoAsignar` arma el pool del día y llena el tablero
  // replicando las "líneas" históricas (asignarPorClusters). El botón "Asignar" lo re-genera;
  // el efecto de más abajo lo dispara SOLO con el tablero vacío (nunca pisa lo que ya se tocó).
  useEffect(() => {
    let cancel = false;
    fetch('/api/rutas-clusters')
      .then(r => r.ok ? r.json() : null)
      .then(j => { if (!cancel && j?.clusterDeTienda) setClusters({ clusterDeTienda: j.clusterDeTienda, centroides: j.centroides ?? {} }); })
      .catch(() => {});
    return () => { cancel = true; };
  }, []);

  // [E7] El tablero pasa a usar `enrutarV2`. Antes usaba `asignarPorClusters`, que agrupa por
  // co-ocurrencia histórica y rellena por capacidad — sin ninguna noción de distancia ni de
  // transportista. Eso producía camiones con Castro (1.045 km) y Puente Alto (18 km) en el mismo
  // viaje, y mandaba tiendas de Regiones a camiones que nunca las llevan.
  // Medido sobre 49 días reales: 143 km/día y 5,8 camiones con el viejo, contra 117 y 4,3 con este.
  const autoAsignar = () => {
    // [Camión cerrado = congelado] Lo que ya salió en un manifiesto no se vuelve a repartir: sus
    // tiendas se sacan del pool a rutear y sus camiones, de la flota disponible. Antes esta función
    // reemplazaba el tablero ENTERO, así que una re-asignación después de cerrar dejaba la pantalla
    // contradiciendo el manifiesto y el registro ya escritos.
    const congeladas = codsEnCerradas(manualAsignaciones, cerradasV1);
    const stores = poolDesdeCalT(calT, terminadas).filter(t => !congeladas.has(t.c));
    if (!stores.length) { setErrors(['No hay tiendas con carga para asignar.']); return; }
    // Solo camiones ACTIVOS: uno apagado no sale hoy, así que no se le propone carga nueva (ver
    // comentario en `enrutar`, mismo bug — un camión apagado con carga asignada queda invisible).
    const flotaLibre = flota.filter(v => v.on && !isCerrada(cerradasV1, v.p));
    if (!flotaLibre.length) { setErrors(['No hay camiones activos para asignar.']); return; }
    const { extGps, extTiendas } = buildExtendidos(gps, tiendas);
    const { rutas, consolidacion, avisos } = enrutarCon(flotaLibre, stores, extGps, extTiendas);
    const asig: Record<string, StoreItem[]> = {};
    // Las de consolidación también van al tablero: son camiones con transportista asignado, aunque
    // no lleven ruta calculada. Si no se agregaran, las tiendas de Regiones quedarían sin camión.
    for (const r of [...rutas, ...consolidacion])
      if (r.ts.length) asig[r.v.p] = r.ts.map(t => ({ c: t.c, p: t.p, b: t.b, ch: t.ch ?? 0 }));
    setManualAsignaciones(prev => preservarCerradas(asig, prev, cerradasV1));
    setErrors(avisos);
  };

  // "Reasignar todo" REEMPLAZA el tablero: deshace cada movimiento manual del día. Antes esto
  // pasaba sin preguntar nada (era el mismo botón que hoy completa), así que una hora de trabajo
  // se podía perder de un clic. Los camiones cerrados igual quedan intactos (preservarCerradas).
  const reasignarTodo = () => {
    if (tableroConTrabajo(manualAsignaciones) &&
        !window.confirm('Reasignar todo rehace el tablero desde cero: se pierden los cambios que hiciste a mano.\n\n¿Seguro? Si solo quieres asignar lo que falta, usa "Asignar".')) return;
    autoAsignar();
  };
  // [P4] Completar el tablero SIN deshacer lo armado a mano.
  //
  // La carga no llega toda junta: Bodega registra durante la mañana y el pool crece de a poco. Por
  // eso "asignar" no puede ser una foto única — pero tampoco puede rehacer el tablero cada vez, o
  // pisaría el trabajo del coordinador. Acá se rutea SOLO lo pendiente sobre la capacidad que
  // queda en cada camión (flota sombra), y el resultado se SUMA: nada se mueve de lugar.
  const completarAsignacion = (scopes: PoolScope[] = [pool]) => {
    const todo = poolDesdeCalT(calT, terminadas);
    const { extGps, extTiendas } = buildExtendidos(gps, tiendas);
    // Los pools se recorren contra un tablero que se va ACUMULANDO, no contra el del render. Si se
    // llamara una vez por pool con `setManualAsignaciones` en medio, la segunda pasada leería el
    // tablero viejo y un camión que sirve a los dos pools —posible cuando una empresa cubre ambas
    // zonas— se sobrecargaría sin que nada avisara.
    let acumulado = manualAsignaciones;
    for (const scope of scopes) {
      // Solo lo pendiente DE ESTE POOL, sobre los camiones que este pool ofrece. Sin esto,
      // completar Regiones repartiría también las tiendas de RM que todavía se están armando.
      const pendientes = pendientesDelPool(todo, acumulado).filter(t => enPool(calT[t.c]?.g, scope));
      if (!pendientes.length) continue;
      const habilitados = todaLaFlota ? flota : flotaDePool(flota, scope, zonasCfg);
      const flotaLibre = flotaConCapacidadRestante(habilitados, acumulado, p => isCerrada(cerradasV1, p));
      if (!flotaLibre.length) continue;
      const { rutas, consolidacion } = enrutarCon(flotaLibre, pendientes, extGps, extTiendas);
      const propuesta: Record<string, StoreItem[]> = {};
      for (const r of [...rutas, ...consolidacion])
        if (r.ts.length) propuesta[r.v.p] = r.ts.map(t => ({ c: t.c, p: t.p, b: t.b, ch: t.ch ?? 0 }));
      if (Object.keys(propuesta).length) acumulado = fusionarAsignaciones(acumulado, propuesta);
    }
    if (acumulado === manualAsignaciones) return;
    setManualAsignaciones(prev =>
      prev === manualAsignaciones ? acumulado : fusionarAsignaciones(prev, acumulado));
  };
  const completarRef = useRef(completarAsignacion);
  completarRef.current = completarAsignacion;

  // Se dispara cuando cambia el pool o la flota. Antes corría UNA sola vez, con el tablero
  // "vacío" — y "vacío" se medía contando LLAVES del objeto, no camiones con tiendas. Como el
  // tablero deja llaves con lista vacía al sacar una tienda, bastaba mover una para que nunca más
  // volviera a estar vacío: desde ahí ninguna tienda nueva de Bodega se asignaba sola. Y como el
  // tablero se guarda, el bloqueo sobrevivía a recargar y se propagaba a los otros dispositivos.
  // Ahora el disparador es "hay pendientes", y como solo AGREGA, correr de más es inofensivo.
  const poolSig   = useMemo(() => codsEnPool(calT).join(','), [calT]);
  const trucksSig = useMemo(() => flota.filter(v => v.on && !v.tlbd).map(v => v.p).sort().join(','), [flota]);
  useEffect(() => {
    // `autoConfirmado` no es un detalle: el flag arranca en ON por optimismo y solo se corrige si
    // el servidor contesta. En `config_despacho` está en `false` desde el 10/09, y aun así el
    // tablero se seguía completando solo — porque mientras el GET no vuelve (o vuelve 401), el
    // cliente cree que está encendido. Mover carga sobre una suposición es justo lo que el
    // interruptor existe para impedir: con "todavía no sé", no se toca nada.
    if (!puedeAsignarSolo(autoConfirmado, asignacionAutomatica) || !poolSig || !trucksSig) return;
    // Los DOS pools, no solo el que se está mirando: las tiendas que Bodega registra para Regiones
    // tienen que asignarse solas aunque el coordinador esté trabajando RM en ese momento. El
    // `scope` es para las acciones que se piden a mano; esto corre en segundo plano y solo agrega.
    const t = setTimeout(() => completarRef.current(['rm-costa', 'regiones']), 1000);
    return () => clearTimeout(t);
  }, [autoConfirmado, asignacionAutomatica, poolSig, trucksSig]);

  // [E4·4c] Fase actual del Enrutador para el indicador visible (Pool→Asignado→Revisar→Registrar→Cierre).
  const faseInfo = useMemo(() => {
    const poolCount = codsEnPool(calT).length;
    const asignadas = new Set(Object.values(manualAsignaciones).flat().map(s => s.c));
    const camionesConAsig = Object.values(manualAsignaciones).filter(a => a.length > 0).length;
    return faseEnrutador({ poolCount, asignadasCount: asignadas.size, camionesConAsig, cerradasCount: cerradasV1.size, diaCerrado: cerrado });
  }, [calT, manualAsignaciones, cerradasV1, cerrado]);

  // [Fase] La misma función pura para los otros dos tableros: Congelados y 2ª Vuelta también
  // muestran en qué etapa del día están. Antes el indicador existía solo en Despacho, y quien
  // trabajaba frío no tenía forma de saberlo sin cambiar de pestaña.
  //
  // `diaCerrado` no se les pasa a propósito: "terminar el día" es una acción del despacho seco, y
  // marcarles la fase 5 por algo que no ocurrió en su tablero sería mentirles.
  const faseInfoCong = useMemo(() => {
    const asignadas = new Set(Object.values(asignacionesCong).flat().map(s => s.c));
    const camionesConAsig = Object.values(asignacionesCong).filter(a => a.length > 0).length;
    return faseEnrutador({
      poolCount: codsEnPool(calTCong).length, asignadasCount: asignadas.size,
      camionesConAsig, cerradasCount: cerradasCong.size, diaCerrado: false,
    });
  }, [calTCong, asignacionesCong, cerradasCong]);

  // [Vista nueva] La banda de arriba: qué falta ahora en la pestaña abierta. Mira el mismo estado
  // que la fase (ver utils/bandaEnrutador); solo agrega cuántas de las tiendas sin camión ya las
  // terminó Bodega, que es lo que «Asignar» puede mover.
  // El día que sale, como lo guarda el calendario ('LU' … 'SA'): el de la cabecera.
  const diaSaleCal = calDiaElegido ?? getDia(despachoDe(fecha));
  const banda: Banda = useMemo(() => {
    if (modo === 'drag' || modo === 'man') {
      const enPoolHoy = codsEnPool(calT);
      const asignadas = new Set(Object.values(manualAsignaciones).flat().map(s => s.c));
      const sinCamion = enPoolHoy.filter(c => !asignadas.has(c));
      return bandaTablero({
        poolCount: enPoolHoy.length, asignadasCount: asignadas.size,
        camionesConAsig: Object.values(manualAsignaciones).filter(a => a.length > 0).length,
        cerradasCount: cerradasV1.size, diaCerrado: cerrado,
        listasSinAsignar: sinCamion.filter(c => terminadas.has(c)).length,
        esperandoBodega: sinCamion.filter(c => !terminadas.has(c)).length,
      }, { seco: true });
    }
    if (modo === 'cong') {
      const enPoolHoy = codsEnPool(calTCong);
      const enCamion = Object.values(asignacionesCong).flat();
      const asignadas = new Set(enCamion.map(s => s.c));
      return bandaCongelados({
        poolCount: enPoolHoy.length, asignadasCount: asignadas.size,
        camionesConAsig: Object.values(asignacionesCong).filter(a => a.length > 0).length,
        cerradasCount: cerradasCong.size, diaCerrado: false,
        listasSinAsignar: enPoolHoy.filter(c => !asignadas.has(c)).length, esperandoBodega: 0,
        bultosAsignados: enCamion.reduce((t, s) => t + s.b + ((s as { ch?: number }).ch ?? 0), 0),
      });
    }
    if (modo === 'v2') {
      // Del día de origen elegido: las que siguen sin camión y los camiones todavía abiertos
      // (al cerrar uno, sus tiendas y él mismo salen del tablero).
      const delDia = asignacionesV2[v2Fecha] ?? {};
      const asignadas = new Set(Object.values(delDia).flat().map(s => s.c));
      return bandaSegundaVuelta({
        pendientes: pendientesV2Origen.length, dias: fechasBacklogV2(pendientesV2Origen).length,
        dia: v2Fecha ? diaSemana(v2Fecha) : '',
        sinCamion: Object.keys(calTV2).filter(c => !asignadas.has(c)).length,
        camiones: Object.values(delDia).filter(a => a.length > 0).length,
      });
    }
    if (modo === 'flota') {
      return bandaFlota({ sub: flotaSub, ...resumenFlota, encendidos: flota.filter(v => v.on).length, vehiculos: flota.length });
    }
    if (modo === 'plan') return bandaPlan(resumenPlan);
    const delDia = calResumen?.[diaSaleCal];
    return bandaCalendario({
      fuente: calFuente, dia: diaSaleCal,
      grupos: calResumen ? { rm: delDia?.rm?.length ?? 0, costa: delDia?.costa?.length ?? 0, fal: delDia?.fal?.length ?? 0 } : null,
    });
  }, [calFuente, calResumen, diaSaleCal, resumenPlan, flotaSub, resumenFlota, flota, modo, calT, manualAsignaciones, cerradasV1, cerrado, terminadas, calTCong, asignacionesCong, cerradasCong, pendientesV2Origen, asignacionesV2, v2Fecha, calTV2]);

  // [Despacho unificado] El último tablero abierto (a ese vuelve la pestaña Despacho) y lo que le
  // falta a cada uno, para el selector Seco · Congelados · 2ª vuelta. Mismas cuentas que la banda.
  const [ultimoTipo, setUltimoTipo] = useState<TipoDespacho>('drag');
  useEffect(() => {
    if (modo === 'drag' || modo === 'cong' || modo === 'v2') setUltimoTipo(modo);
  }, [modo]);
  const tiposDespacho = useMemo(() => {
    const asigSeco = new Set(Object.values(manualAsignaciones).flat().map(s => s.c));
    const sinSeco = codsEnPool(calT).filter(c => !asigSeco.has(c));
    const asigCong = new Set(Object.values(asignacionesCong).flat().map(s => s.c));
    const sinCong = codsEnPool(calTCong).filter(c => !asigCong.has(c));
    return [
      { id: 'drag' as const, detalle: detalleTipo('drag', {
        sinCamion: sinSeco.filter(c => terminadas.has(c)).length,
        enBodega: sinSeco.filter(c => !terminadas.has(c)).length }) },
      { id: 'cong' as const, detalle: detalleTipo('cong', { sinCamion: sinCong.length }) },
      { id: 'v2' as const, detalle: detalleTipo('v2', { sinCamion: 0, pendientes: pendientesV2Origen.length }),
        badge: pendientesV2Origen.length },
    ];
  }, [calT, manualAsignaciones, terminadas, calTCong, asignacionesCong, pendientesV2Origen]);

  // [Despacho unificado] El mapa arranca cerrado cada vez que se entra (vista nueva) y se abre con
  // «Ver mapa». No se guarda: abrirlo una vez no lo deja abierto para la próxima.
  const [mapaAbierto, setMapaAbierto] = useState(false);

  // [Despacho unificado] Pallets pesados y por pesar, desde Picking (ver `utils/pesajePicking.ts`).
  // Solo para el tablero Seco de la vista nueva, solo para mirar: no toca conteos ni capacidad.
  // Se refresca cada minuto mientras el tablero está abierto, y con «Actualizar datos».
  const [pesaje, setPesaje] = useState<Record<string, PesajeTienda>>({});
  useEffect(() => {
    if (vista !== 'nueva' || modo !== 'drag') return;
    let vivo = true;
    const cargar = () => {
      fetch(`/api/picking-pallets?date=${encodeURIComponent(fecha)}`)
        .then(r => (r.ok ? r.json() : null))
        .then((j: { data?: FilaPesaje[] } | null) => {
          // Si falla, se queda lo anterior: sin dato de Picking la tienda muestra el de Bodega.
          if (vivo && j?.data) setPesaje(pesajePorTienda(j.data, norm));
        })
        .catch(() => {});
    };
    cargar();
    const id = setInterval(cargar, 60_000);
    window.addEventListener('enrutador-refresh', cargar);
    return () => { vivo = false; clearInterval(id); window.removeEventListener('enrutador-refresh', cargar); };
  }, [vista, modo, fecha]);

  // [Despacho unificado, 15 dic 2026] La lupa de cada tienda: qué lleva, unidad por unidad (ver
  // `utils/detalleCarga.ts`). Se lee al abrirla, no en cada minuto: es el estado completo de Bodega
  // de los dos espejos y solo hace falta cuando alguien pregunta.
  // La fecha viaja con la tienda: en 2ª vuelta es la del día en que quedó pendiente, no la de hoy.
  const [lupa, setLupa] = useState<{ cod: string; fecha: string } | null>(null);
  const lupaCod = lupa?.cod ?? null;
  const lupaFecha = lupa?.fecha ?? fecha;
  const [detalles, setDetalles] = useState<Record<string, DetalleTienda> | null>(null);
  const [lupaCargando, setLupaCargando] = useState(false);
  const [lupaError, setLupaError] = useState<string | null>(null);
  const cargarDetalles = useCallback(async () => {
    setLupaCargando(true); setLupaError(null);
    try {
      const [santiago, regiones, pk, reg] = await Promise.all([
        fetchSessionState('santiago', lupaFecha),
        fetchSessionState('regiones', lupaFecha),
        fetch(`/api/picking-pallets?date=${encodeURIComponent(lupaFecha)}`)
          .then(r => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ data?: FilaPickingDetalle[] } | null>,
        // Lo registrado ese día de armado: respaldo para tiendas que Bodega ya no tiene (días
        // pasados, como el de origen de la 2ª vuelta). Ver detalleCarga.ts.
        fetch(`/api/detalle-carga?fecha=${encodeURIComponent(lupaFecha)}`)
          .then(r => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ data?: FilaRegistroDetalle[] } | null>,
      ]);
      const porNombre = new Map(Object.entries(tiendas).map(([c, t]) => [norm(t.n ?? ''), c]));
      setDetalles(detallesPorTienda({
        santiago, regiones, picking: pk?.data ?? [], registro: reg?.data ?? [], norm,
        codDeNombre: n => TIENDAS_NACIONAL[n]?.cod ?? porNombre.get(norm(n)),
      }));
    } catch {
      setLupaError('No se pudo leer Bodega. Prueba con Actualizar.');
    } finally {
      setLupaCargando(false);
    }
  }, [lupaFecha, tiendas]);
  useEffect(() => { if (lupaCod) void cargarDetalles(); }, [lupaCod, cargarDetalles]);
  // Otro día, otros datos: lo leído para la fecha anterior no sirve.
  useEffect(() => { setDetalles(null); }, [lupaFecha]);

  const faseInfoV2 = useMemo(() => {
    const delDia = asignacionesV2[v2Fecha] ?? {};
    const asignadas = new Set(Object.values(delDia).flat().map(s => s.c));
    const camionesConAsig = Object.values(delDia).filter(a => a.length > 0).length;
    // El "pool" de 2ª vuelta son las pendientes de esa fecha MÁS lo ya asignado: sin sumarlas,
    // asignar la última tienda dejaría el pool en cero y la fase saltaría a "Esperando Bodega"
    // justo cuando el camión está listo para cerrar.
    const pendientes = pendientesV2Origen.filter(p => p.fechaOrigen === v2Fecha).length;
    return faseEnrutador({
      poolCount: pendientes + asignadas.size, asignadasCount: asignadas.size,
      camionesConAsig, cerradasCount: 0, diaCerrado: false,
    });
  }, [asignacionesV2, v2Fecha, pendientesV2Origen]);

  // [Fondo/cola] El orden de ENTREGA ya calculado, por patente. Alimenta el pie de cada tarjeta.
  // Mientras no se haya calculado nada queda vacío y la tarjeta dice "sin ruta calculada", que es
  // la verdad la mayor parte del día.
  const ordenRutaPorPatente = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const r of results?.rutas ?? []) out[r.v.p] = r.ts.map(t => t.c);
    return out;
  }, [results]);

  // [E4·4b] El botón "Asignar" del tablero ahora usa el motor por clusters históricos
  // (autoAsignar, instantáneo). El asistente LLM (construirPayloadIA/solicitarAsignacionIA)
  // queda como columna alternativa opcional en "Calcular" (handleCalcularManual); su botón
  // dedicado se retiró porque el historial mostró que nunca se usaba (42/42 "mía").

  function rebalanceIfOver(manualRutas: Ruta[], gpsMap: Record<string, number[]>, tiendasData: Record<string, TiendaInfo>): Ruta[] {
    const over = manualRutas.filter(r => r.tp > r.v.c);
    if (!over.length) return manualRutas;

    const result = manualRutas.map(r => ({ ...r, ts: [...r.ts] }));
    const disp   = flota.filter(v => v.on);

    over.forEach(ruta => {
      const excedente = ruta.ts.filter(t => t.p > ruta.v.c);
      excedente.forEach(t => {
        ruta.ts = ruta.ts.filter(x => x.c !== t.c);
        ruta.tp -= t.p; ruta.tb -= t.b;
      });

      const capRestante = ruta.v.c - ruta.tp;
      if (capRestante > 0) {
        ruta.ts = ruta.ts.filter(x => x.p <= capRestante);
        ruta.tp = ruta.ts.reduce((s, x) => s + x.p, 0);
        ruta.tb = ruta.ts.reduce((s, x) => s + x.b, 0);
      }

      excedente.forEach(x => {
        const cands = disp
          .filter(v => v.p !== ruta.v.p && v.c >= x.p)
          .map(v => ({ v, usedP: (result.find(r2 => r2.v.p === v.p)?.tp) || 0 }))
          .filter(c => c.usedP + x.p <= c.v.c)
          .sort((a, b) => (a.usedP / a.v.c) - (b.usedP / b.v.c));

        if (cands.length) {
          const dest    = result.find(r2 => r2.v.p === cands[0].v.p)!;
          const enriched: StoreItem = { ...x, _v: tiendasData[x.c]?.v || '' };
          if (dest.ts.length > 1) dest.ts = nn([...dest.ts, enriched], gpsMap, cdRef.current);
          else dest.ts.push(enriched);
          dest.tp += x.p; dest.tb += x.b + ((x as { ch?: number }).ch ?? 0);
        }
      });
    });

    return result.filter(r => r.ts.length > 0);
  }

  // ── Extra stops ───────────────────────────────────────────────────
  function handleOpenParadas()  { setParadasOpen(true);  document.body.style.overflow = 'hidden'; }
  function handleCloseParadas() { setParadasOpen(false); document.body.style.overflow = ''; }
  function handleAgregarParada(parada: Omit<Parada, 'id'>) {
    paradaCounter.current++;
    setParadasAdicionales(prev => [...prev, { ...parada, id: `_P${paradaCounter.current}` }]);
  }
  function handleEliminarParada(id: string) {
    setParadasAdicionales(prev => prev.filter(p => p.id !== id));
    setManualAsignaciones(prev => {
      const next: Record<string, StoreItem[]> = {};
      Object.keys(prev).forEach(plate => { next[plate] = prev[plate].filter(s => s.c !== id); });
      return next;
    });
  }
  // [Feedback motor] Graba una fila de feedback: qué PROPUSO el motor (venga de v2 o del LLM), la
  // asignación FINAL y cuál se eligió → corpus para medir y aprender. Fire-and-forget: nunca bloquea.
  // Antes solo se guardaba la propuesta si la había producido el LLM ('ia'), que casi nunca corre;
  // por eso el corpus estaba vacío de propuestas. Ahora se guarda SIEMPRE, con `motor` para saber
  // quién la produjo, y `segunda_vuelta`/`sin_flota` para no contar como desacuerdo lo que el motor
  // dejó fuera a propósito.
  function registrarFeedback(args: {
    propuestaRutas: Ruta[]; motor: 'v2' | 'ia'; finalRutas: Ruta[];
    segundaVuelta?: StoreItem[]; sinFlota?: StoreItem[]; elegida: 'mia' | 'ia' | 'gps';
  }) {
    const propuesta_ia = rutasAAsignacion(args.propuestaRutas);
    const final        = rutasAAsignacion(args.finalRutas);
    const edit_count   = contarEdiciones(propuesta_ia, final);
    feedbackFechaRef.current = fecha;
    fetch('/api/ia-feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fecha, fuente: 'despacho', propuesta_ia, motor: args.motor, final, elegida: args.elegida, edit_count,
        segunda_vuelta: (args.segundaVuelta ?? []).map(s => s.c),
        sin_flota:      (args.sinFlota ?? []).map(s => s.c),
        supervisor,
      }),
    }).catch(e => console.error('[ia-feedback]', e));
  }

  function handleUsarRuta(rutas: Ruta[], ts: StoreItem[], elegida: 'mia' | 'ia' | 'gps') {
    const comp = comparisonData;
    if (comp) {
      // La propuesta que se mostró SIEMPRE es `comp.optima` (columna alternativa). `fuenteAlt` dice
      // qué motor la produjo: 'ia' = LLM, 'gps' = optimizador geográfico v2.
      registrarFeedback({
        propuestaRutas: comp.optima, motor: comp.fuenteAlt === 'ia' ? 'ia' : 'v2', finalRutas: rutas,
        segundaVuelta: comp.segundaVuelta, sinFlota: comp.sinFlota, elegida,
      });
    }
    setResults({
      ts, rutas,
      extGps:     comparisonData?.extGps,
      extTiendas: comparisonData?.extTiendas,
    });
    setComparisonData(null);
    kmTotalRealRef.current = null;
    setKmPorRuta({}); setLegDataPorRuta({});
  }
  function handleVolverEditar() { setComparisonData(null); }

  // ── Clean ─────────────────────────────────────────────────────────
  function handleLimpiar() {
    // Limpiar vacía el tablero, pero un camión cerrado ya tiene manifiesto, QR y registro escritos:
    // borrarlo de la pantalla no lo des-registra, solo esconde lo que de verdad va a salir.
    setResults(null); setErrors([]); setManualText('');
    setManualAsignaciones(prev => preservarCerradas({}, prev, cerradasV1));
    setComparisonData(null); setParadasAdicionales([]); kmTotalRealRef.current = null;
    setKmPorRuta({}); setLegDataPorRuta({});
    setCamionSeleccionado(null);
    setHistorialMsg(''); setHistorialStatus('idle');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ── Volver a edición (keeps paradas and calT) ──────────────────────
  function handleVolverAEdicion() {
    setResults(null); setComparisonData(null);
    setHistorialMsg(''); setHistorialStatus('idle');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ── PDF ───────────────────────────────────────────────────────────
  function handleGenerarPDF() { setTimeout(() => window.print(), 100); }

  // ── Preview de ruta al elegir un camión en el tablero DESPACHO (antes de "Calcular") ──
  // Mismo patrón que cerrarCamionV1Board: arma UN Ruta con nn() a partir de lo ya asignado.
  const previewRutas = useMemo<Ruta[]>(() => {
    if (!camionSeleccionado) return [];
    const vehicle = flota.find(v => v.p === camionSeleccionado);
    const stores  = manualAsignaciones[camionSeleccionado] || [];
    if (!vehicle || !stores.length) return [];
    const { extGps } = buildExtendidos(gps, tiendas);
    const ordered = stores.length > 1 ? nn(stores, extGps, cdRef.current) : stores;
    return [{
      v: vehicle,
      ts: ordered,
      tp: ordered.reduce((s, t) => s + t.p, 0),
      tb: ordered.reduce((s, t) => s + t.b + ((t as { ch?: number }).ch ?? 0), 0),
    }];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camionSeleccionado, manualAsignaciones, flota, gps, tiendas]);

  // Al elegir otro camión (o deseleccionar), el km real anterior queda obsoleto hasta
  // que el mapa resuelva la nueva ruta.
  useEffect(() => { setPreviewKm(null); }, [camionSeleccionado]);

  // ── Mapa persistente: km real + detalle por tramo (movido desde ResultsSection,
  //    que antes montaba su propio MapSection — ver DespachoHeader/MapSection en el render) ──
  function handleKmReady(kmMap: Record<number, number>, legMap: Record<number, {dist: string; dur: string; durSec?: number}[]>) {
    if (modo === 'plan') {
      // Modo Planificador: no hay `results`; guardar el km real + tramos por índice de ruta.
      setPlanLegsByRoute(legMap ?? {});
      setPlanKmByRoute(kmMap ?? {});
      return;
    }
    if (!results) {
      // Preview de camión seleccionado (sin "Calcular" todavía): no toca kmPorRuta/
      // legDataPorRuta (esos se leen por índice en ResultsSection, son de resultados ya
      // calculados) — solo guarda el km real de esa única ruta para mostrarlo en su tarjeta.
      setPreviewKm(camionSeleccionado && previewRutas.length ? (kmMap[0] ?? null) : null);
      return;
    }
    setKmPorRuta(kmMap);
    setLegDataPorRuta(legMap || {});
    const total = Object.values(kmMap).reduce((s, v) => s + v, 0);
    kmTotalRealRef.current = Math.round(total * 10) / 10;
    results.rutas.forEach((r, ri) => { if (kmMap[ri] !== undefined) r._kmReal = kmMap[ri]; });
  }

  // ── Update from Sheets (Authenticated) ───────────────────────────
  async function handleActualizarDatos() {
    setUpdateStatus('loading');
    try {
      const [t1, t2, t3] = await Promise.all([
        fetchAuthenticatedSheet('TIENDAS'),
        fetchAuthenticatedSheet('FLOTA'),
        fetchAuthenticatedSheet('CALENDARIO'),
      ]);
      const newTiendas = { ...tiendas };
      const newGps     = { ...gps };
      // F3: la lista de vehículos es la de /api/flota (fuente de verdad, solo activo=true), NO el
      // closure (FLOTA_INICIAL re-introducía vehículos ya borrados, p. ej. SPJP88). Sheets solo
      // actualiza campos/pionetas sobre esa base; los borrados no vuelven.
      const flotaResp = await fetch('/api/flota').then(r => (r.ok ? r.json() : null)).catch(() => null) as { flota?: Vehiculo[] } | null;
      const baseFlota  = (flotaResp?.flota && flotaResp.flota.length > 0) ? flotaResp.flota : flota;
      const newFlota   = baseFlota.map(v => ({ ...v }));
      if (t1?.values) parseTSheetAuth(t1.values, newTiendas, newGps);
      if (t2?.values) parseFSheetAuth(t2.values, newFlota);
      if (t3?.values) {
        // El catálogo (recién actualizado por parseTSheetAuth) decide el grupo de cada tienda.
        const sheetsCal = parseCalendarioAuth(t3.values, newTiendas);
        if (sheetsCal) {
          // Re-order Sheets data to match the Calendario de Abastecimiento order from localStorage
          let newCal = sheetsCal;
          try {
            if (typeof window !== 'undefined') {
              const lsRaw = localStorage.getItem('_calCentral');
              if (lsRaw) {
                const { cal: lsCal } = JSON.parse(lsRaw) as { cal: CalRecord; ts: number };
                const ordered: CalRecord = {};
                ['LU','MA','MI','JU','VI','SA'].forEach(dia => {
                  ordered[dia] = { rm: [], costa: [], fal: [] };
                  (['rm','costa','fal'] as const).forEach(grp => {
                    const sheetsSet = new Set(sheetsCal[dia]?.[grp] || []);
                    // First: stores in Calendario de Abastecimiento order (if also in Sheets)
                    (lsCal[dia]?.[grp] || []).forEach(c => {
                      if (sheetsSet.has(c)) { ordered[dia][grp].push(c); sheetsSet.delete(c); }
                    });
                    // Then: any remaining in Sheets not yet in the Calendario de Abastecimiento
                    sheetsSet.forEach(c => ordered[dia][grp].push(c));
                  });
                });
                newCal = ordered;
              }
            }
          } catch {}
          setCal(newCal);
          setCalT(prev => mergeCalT(newCal, fecha, prev));
        }
      }
      // Fusionar, NO reemplazar. `newTiendas` sale de `{ ...tiendas }` del CLOSURE, que al montar
      // es el catálogo estático: reemplazar el estado descartaba lo que hubiera traído la BD si su
      // fetch llegó primero — y la BD es la única fuente de `sector`, `tipo` y los datos de Sendu.
      // Los dos fetch corren en paralelo al montar, así que cuál ganaba dependía de la red.
      setTiendas(prev => {
        const out = { ...prev };
        for (const [cod, t] of Object.entries(newTiendas)) out[cod] = { ...out[cod], ...t };
        return out;
      });
      setGps(prev => ({ ...prev, ...newGps }));
      // Preservar el estado "en servicio" (on) que ya está en memoria/Supabase: la carga de Sheets
      // NO debe resetear qué camiones dejó activos el coordinador (persistencia + cross-device).
      setFlota(prev => {
        const onByPat = new Map(prev.map(v => [v.p.toUpperCase(), v.on]));
        return newFlota.map(v => ({ ...v, on: onByPat.get(v.p.toUpperCase()) ?? v.on }));
      });
      setUpdateStatus('success');
      setTimeout(() => setUpdateStatus('idle'), 3000);
    } catch (e) {
      console.error('Error actualizando:', e);
      setUpdateStatus('error');
      setTimeout(() => setUpdateStatus('idle'), 4000);
    }
  }

  // ── Save fleet ────────────────────────────────────────────────────
  function handleGuardarFlota() {
    setFlotaStatus('saving');
    fetch('/api/flota/export-sheets', { method: 'POST' })
      .then(r => { if (!r.ok) throw new Error('Error sincronizando Sheets'); setFlotaStatus('success'); setTimeout(() => setFlotaStatus('idle'), 3000); })
      .catch(e => { console.error('[handleGuardarFlota]', e); setFlotaStatus('error'); setTimeout(() => setFlotaStatus('idle'), 4000); });
  }

  // ── Save history ──────────────────────────────────────────────────
  async function handleGuardarHistorial(): Promise<boolean> {
    if (!results) { setHistorialStatus('warn'); setHistorialMsg('⚠️ No hay rutas calculadas.'); return false; }
    // Guard: tiendas armadas en Bodega (con carga) que NO quedaron en ninguna ruta se perderían del
    // registro EN SILENCIO (fue lo que pasó con 02SCL/05LP/30PHU/56PZA el 04/08 y de nuevo el 10/08
    // con PHU/NUC/LP). Pasa cuando se arma una tienda en Bodega DESPUÉS del último "Calcular": queda
    // en calT (en vivo) pero no en results.ts (foto congelada al calcular). Avisamos antes de
    // guardar para que el usuario las asigne, o confirme registrar el resto de todos modos.
    const sinRutear = tiendasArmadasSinRutear(calT, results.rutas);
    if (sinRutear.length > 0 && typeof window !== 'undefined') {
      const ok = window.confirm(
        `⚠️ ${sinRutear.length} tienda(s) tienen carga en Bodega pero NO están en ninguna ruta, ` +
        `así que NO se registrarán:\n\n${sinRutear.join(', ')}\n\n` +
        `Quedarán guardadas como pendientes de 2ª vuelta. Asígnalas a un camión primero, ` +
        `o presiona Aceptar para registrar el resto y dejarlas pendientes.`
      );
      if (!ok) {
        setHistorialStatus('warn');
        setHistorialMsg(`⚠️ Registro cancelado · ${sinRutear.length} tienda(s) sin asignar: ${sinRutear.join(', ')}`);
        return false;
      }
      // [Fix fuga de datos] Antes, si se confirmaba igual, estas tiendas no se guardaban (correcto,
      // no rutearon) pero TAMPOCO entraban a pendientes 2ª vuelta —desaparecían sin dejar rastro—
      // porque ese cálculo (más abajo) usa results.ts, la misma foto congelada que este guard ya
      // detectó como desactualizada. Las mandamos a pendientes aquí, con los datos en vivo de calT.
      const asignadasActuales = new Set(results.rutas.flatMap(r => r.ts.map(t => t.c)));
      const sinRutearStores = sinRutear.map(c => ({
        c, p: calT[c]?.p ?? 0, b: calT[c]?.b ?? 0, ch: calT[c]?.ch ?? 0,
      }));
      void savePendientesV2(fecha, sinRutearStores, asignadasActuales);
    }

    setHistorialStatus('loading');
    setHistorialMsg('');

    const totalPallets = results.rutas.reduce((acc, r) => acc + r.ts.reduce((a, t) => a + t.p, 0), 0);
    const totalBultos  = results.rutas.reduce((acc, r) => acc + r.ts.reduce((a, t) => a + t.b + ((t as { ch?: number }).ch ?? 0), 0), 0);
    const totalTiendas = new Set(results.rutas.flatMap(r => r.ts.map(t => t.c))).size;
    const totalRutas   = results.rutas.length;
    const kmTotal      = Math.round((results.rutas.reduce((acc, r) => acc + (r._kmReal ?? 0), 0)) * 10) / 10;

    // 1. PRIMARY: guardar en Supabase — de aquí viene el feedback al usuario
    try {
      const res = await fetch('/api/historial-despacho', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fecha, supervisor, totalTiendas, totalPallets, totalBultos, totalRutas, kmTotal,
          resumen: results.rutas.map(r => ({
            patente:   r.v.p,
            conductor: deCamion(tripRef.current, 'seco', r.v.p)?.ch || r._choferAsignado || r.v.ch,
            tiendas:   r.ts.map(t => t.c),
            pallets:   r.tp,
            bultos:    r.tb,
          })),
        }),
      });
      const json = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(json.error ?? `Error ${res.status}`);

      setHistorialMsg(`✓ Guardado · ${fecha} · ${totalTiendas} tiendas · ${totalPallets}P+${totalBultos}B · ${kmTotal}km`);
      setHistorialStatus('success');
      try { localStorage.removeItem('despacho_pendientes'); } catch {}
      setPendientes(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      setHistorialMsg(`⚠️ Error guardando: ${msg}`);
      setHistorialStatus('error');
      return false; // No continuar con las sincronizaciones secundarias si Supabase falló
    }

    // Fase B: para las escrituras append-only / de registro por camión, SALTAR las rutas cuyas
    // patentes ya se cerraron individualmente (cerradasV1) — así el global no DUPLICA en HISTORIAL
    // (append-only) ni re-registra lo ya cerrado. El summary del día (arriba) sí incluye TODO.
    const rutasReg = rutasNoCerradas(results.rutas, cerradasV1);

    // 2. SECONDARY (fire-and-forget): actualiza conductor/ruta en despacho_rm y picking_pallets
    const routingUpdates = rutasReg.flatMap((ruta, ri) => {
      const gente     = deCamion(tripRef.current, 'seco', ruta.v.p);
      const conductor = gente?.ch || ruta._choferAsignado || ruta.v.ch || '';
      const patente   = ruta.v.p;
      const empresa   = ruta.v.empresa || 'Luis Fica';
      const rutaNum   = String(ri + 1);
      const vuelta    = ruta.v.tlbd ? 2 : 1;
      const pioneta_1 = gente?.p1 || ruta.v.p1 || null;
      const pioneta_2 = gente?.p2 || ruta.v.p2 || null;
      return ruta.ts.map(ts => ({ cod: ts.c, conductor, patente, transporte: empresa, ruta: rutaNum, supervisor, vuelta, pioneta_1, pioneta_2 }));
    });
    // #9: separar por grupo → RM/Costa a despacho_rm, Regiones a despacho_regiones
    // (antes todo iba a despacho_rm y la patente de Regiones se perdía).
    const porTabla = splitRoutingPorTabla(routingUpdates, c => calT[c]?.g as Grupo | undefined);
    (['despacho_rm', 'despacho_regiones'] as const).forEach(table => {
      const updates = porTabla[table];
      if (updates.length === 0) return;
      fetch('/api/despacho-records', {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ fecha, table, updates }),
      }).catch(e => console.error(`[despacho-records PATCH ${table}]`, e));
    });

    // 3. SECONDARY: sincroniza DESPACHO RM y DESPACHO REGIONES en Sheets. Si alguna tienda
    //    ruteada no tenía fila de Bodega, el server la AGREGA y devuelve su cod → avisamos
    //    (antes esas tiendas se perdían en silencio, ej. 56PZA).
    if (rutasReg.length > 0) {
      actualizarPionetasRMFn({ fecha, rutas: rutasReg });
      guardarDespachoSplitFn({ fecha, supervisor, rutas: rutasReg, tiendas, grupoPorCod: c => calT[c]?.g as Grupo | undefined })
        .then(appended => {
          if (appended.length > 0) {
            const uniq = [...new Set(appended)];
            setHistorialMsg(`✓ Guardado · ⚠ ${uniq.length} tienda${uniq.length !== 1 ? 's' : ''} sin datos de Bodega se registró solo con ruteo: ${uniq.join(', ')}`);
            setHistorialStatus('warn');
          }
        })
        .catch(e => console.error('[guardarDespachoSplit]', e));
    }

    // 4. SECONDARY (fire-and-forget): escribe en HISTORIAL de Google Sheets directamente
    const fechaDDMM = fecha.split('-').reverse().join('/'); // YYYY-MM-DD → DD/MM/YYYY
    const fechaLeg  = fechaTxt(fecha);
    // Solo las rutas NO cerradas individualmente (evita duplicar en HISTORIAL, append-only).
    const historialRows: (string | number)[][] = rutasReg.map((r, ri) => [
      fechaDDMM,
      fechaLeg,
      supervisor,
      r.v.p,
      deCamion(tripRef.current, 'seco', r.v.p)?.ch || r._choferAsignado || r.v.ch || '',
      r.v.tlbd ? '2' : '1',
      r.ts.length,
      r.tp,
      r.tb,
      r._kmReal ?? 0,
      r.ts.map(t => t.c).join(', '),
      String(ri + 1),
    ]);
    if (historialRows.length > 0) {
      fetch('/api/sheets-write', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ sheet: 'HISTORIAL', rows: historialRows }),
      }).catch(e => console.error('[historial-sheets]', e));
    }

    // 5. SECONDARY (fire-and-forget): escribe en CONTROL DESPACHO (upsert por fecha::cod).
    // #9: las pendientes (lo NO ruteado) se calculan AQUÍ desde results.ts − results.rutas, así
    // funciona sin importar el modo (auto/manual/arrastrar). Antes solo se poblaban en modo 'cal',
    // por eso al asignar arrastrando no aparecían en CONTROL DESPACHO ni se guardaban.
    const DIAS = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
    const diaCD = DIAS[new Date(fecha + 'T12:00').getDay()];
    const asignadasReg = new Set(results.rutas.flatMap(r => r.ts.map(t => t.c)));
    const pendientesReg = results.ts
      .filter(t => !asignadasReg.has(t.c) && !t.c.startsWith('_P'))
      .map(t => ({ c: t.c, p: t.p, b: t.b, ch: (calT[t.c]?.ch ?? (t as { ch?: number }).ch ?? 0) }));
    // Solo las rutas NO cerradas individualmente (las cerradas ya escribieron su fila en CONTROL;
    // upsert-by-cod es idempotente, pero saltarlas mantiene consistencia con HISTORIAL).
    const rutasControl: RutaControl[] = rutasReg.map(ruta => ({
      patente: ruta.v.p,
      tlbd:    !!ruta.v.tlbd,
      ts:      ruta.ts.map(t => ({ c: t.c, p: t.p, b: t.b, ch: (t as { ch?: number }).ch ?? 0 })),
    }));
    const pendientesControl: PendienteControl[] = pendientesReg.map(s => ({ c: s.c, p: s.p, b: s.b, ch: s.ch }));
    const controlRows = buildControlRows(fechaDDMM, diaCD, rutasControl, pendientesControl);
    if (controlRows.length > 0) {
      fetch('/api/sheets-write', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ sheet: 'CONTROL DESPACHO', rows: controlRows }),
      }).catch(e => console.error('[control-despacho]', e));
    }

    // 6. Guardar las pendientes de 2ª vuelta (cross-device, keyed by fecha) — lo NO ruteado.
    //    Acumula con las previas y quita las que se asignaron en esta ronda (no sobrescribe).
    void savePendientesV2(fecha, pendientesReg, asignadasReg);

    // 7. Marca este día como REGISTRADO → apaga el aviso de "sin registrar" para esta fecha.
    void pushSessionState('rutas_reg', { at: new Date().toISOString(), supervisor }, userId, fecha);
    setUnregisteredDays(prev => prev.filter(d => d !== fecha));

    return true; // guardado primario OK → habilita encadenar con manifiestos
  }

  const isMobile = useIsMobile();
  // [E4·A5] En DESPACHO sin `results` (flujo auto-asignar, sin "Calcular"), dibujar TODAS las
  // rutas asignadas en vivo desde `manualAsignaciones` — no solo la del camión seleccionado.
  const dragLive = (modo === 'drag' && !results && Object.keys(manualAsignaciones).length > 0)
    ? (() => {
        const { extGps, extTiendas } = buildExtendidos(gps, tiendas);
        return { rutas: rutasDesdeAsignaciones(manualAsignaciones, flota, extGps, cdRef.current, extTiendas), extGps, extTiendas };
      })()
    : null;

  const hayPanelDerecho = !!results || !!comparisonData;
  // [Vista nueva] El botón de la banda. Cada acción es una que la pantalla ya tenía.
  const accionBanda = (id: AccionBanda) => {
    if (id === 'actualizar') window.dispatchEvent(new CustomEvent('enrutador-refresh'));
    // Los dos pools, como la asignación automática: la banda cuenta las tiendas de los dos.
    else if (id === 'asignar') completarAsignacion(['rm-costa', 'regiones']);
    else if (id === 'terminar-dia') setCierreOpen(true);
    else if (id === 'ver-manifiestos') setReimpresion({ por: 'armado', dia: fecha });
    else if (id === 'cerrar-camiones') {
      // No cierra: marca los furgones abiertos en la barra «Cerrar seleccionados», que es la que
      // avisa uno por uno los que van pasados y pide confirmar. Cerrar sigue siendo un toque más.
      if (modo === 'v2') {
        // En la 2ª vuelta un camión cerrado sale del tablero: los que quedan con tiendas están abiertos.
        setCerrarSelV2(new Set(Object.entries(asignacionesV2[v2Fecha] ?? {}).filter(([, a]) => a.length > 0).map(([p]) => p)));
      } else {
        const abiertos = Object.entries(asignacionesCong)
          .filter(([p, a]) => a.length > 0 && !isCerrada(cerradasCong, p)).map(([p]) => p);
        setCerrarSelCong(new Set(abiertos));
      }
      requestAnimationFrame(() => document.querySelector('[data-cerrar-varios]')
        ?.scrollIntoView({ behavior: 'smooth', block: 'end' }));
    }
    else if (id === 'ordenar-horarios' || id === 'compartir') window.dispatchEvent(new CustomEvent('plan-accion', { detail: id }));
    else if (id === 'ir-sin-conductor') {
      document.querySelector('[data-sin-conductor]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    else if (id === 'ver-camiones') {
      document.querySelector('[data-dropzone]:not([data-dropzone="pool"])')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const mapPanel = (
    <MapSection
      rutas={modo === 'plan' ? planRutas : (results?.rutas ?? dragLive?.rutas ?? previewRutas)}
      // En modo plan sumamos las paradas por dirección (coords + nombre) al catálogo base;
      // en DESPACHO sin results mandan los extendidos de dragLive (rutas asignadas en vivo);
      // con results mandan los extendidos de results (paradas del flujo manual).
      gps={modo === 'plan' ? { ...gps, ...planExt.gps } : (results?.extGps || dragLive?.extGps || gps)}
      cd={modo === 'plan' && planCd ? planCd : cdRef.current}
      tiendas={(modo === 'plan' ? { ...tiendas, ...planExt.tiendas } : (results?.extTiendas || dragLive?.extTiendas || tiendas)) as Record<string, TiendaInfo>}
      onKmReady={handleKmReady}
      onCdUpdate={coords => { if (modo !== 'plan') cdRef.current = coords; }}
      statMode={modo === 'plan' ? 'stops' : 'load'}
      // [D] En el tablero DESPACHO, tocar la tarjeta del camión filtra el mapa a su ruta (y se
      // sincroniza con los chips) — antes la tarjeta no filtraba porque dragLive dibuja todas.
      selectedPatente={modo === 'drag' ? camionSeleccionado : undefined}
      onSelectPatente={modo === 'drag' ? setCamionSeleccionado : undefined}
      // Solo el Planificador tiene una hora de salida en pantalla que respetar. En DESPACHO la
      // salida es por camión (la sugerida de #467), así que la tarjeta no inventa una hora.
      horario={modo === 'plan' ? planExt.horario : undefined}
    />
  );

  return (
    <div className="despacho-inner h-full flex flex-col overflow-hidden bg-kbg font-sans text-ktext">
      {/* Pill de pendientes del día anterior */}
      {/* Este y los dos avisos de días/camiones pendientes viven en la campana de la cabecera desde el
          10/11/2026 (en la vista clásica, sin campana, se ven aquí). Ver `avisosCampana.ts`. */}
      {pendientes && pendientes.stores.length > 0 && (
        <EnCampana id="enrutador-pendientes-ayer" nivel="info" titulo={`Tiendas pendientes de ayer (${pendientes.stores.length})`}>
        <div className="flex-shrink-0 px-4 py-1.5 bg-amber-500/10 border-b border-amber-500/20 flex">
          <button
            onClick={() => { cerrarCampana(); setShowPendientesModal(true); }}
            className="flex items-center gap-2 px-3 py-1 rounded text-xs font-bold bg-amber-500/20 text-amber-700 border border-amber-500/40 hover:bg-amber-500/30 transition-all active:scale-95"
          >
            📦 Tiendas pendientes de ayer ({pendientes.stores.length})
          </button>
        </div>
        </EnCampana>
      )}

      {/* [Fase 1] Qué quedó cerrado. Cerrar el día es lo más irreversible del Enrutador y no
          devolvía nada: la pantalla volvía al tablero igual que antes, así que una falla parcial
          se descubría al día siguiente en vez de con los camiones todavía en el patio. */}
      {cierreResumen && (
        <div className={`flex-shrink-0 px-4 py-2 border-b flex items-start gap-2 flex-wrap ${
          cierreResumen.error       ? 'bg-red-50 border-red-200'
          : cierreResumen.hayAvisos ? 'bg-amber-50 border-amber-200'
          : 'bg-emerald-50 border-emerald-200'}`}>
          <span className={`text-[11px] font-bold ${
            cierreResumen.error       ? 'text-red-700'
            : cierreResumen.hayAvisos ? 'text-amber-800'
            : 'text-emerald-700'}`}>
            {cierreResumen.error ?? textoResumenCierre(cierreResumen)}
          </span>
          <button
            onClick={() => setCierreResumen(null)}
            aria-label="Cerrar aviso"
            className="ml-auto text-[11px] font-bold px-2 py-0.5 rounded-[6px] border border-black/[0.15] text-kmuted hover:text-ktext hover:border-black/[0.3] transition-colors"
          >
            ✕
          </button>
        </div>
      )}

      {/* Banner: manifiestos YA guardados para la fecha (fuente de verdad persistente, cross-device).
          Evita el susto de "0 asignadas" al abrir desde otro equipo con el lienzo vacío. */}
      {/* CERRADO SIN MANIFIESTO — el aviso que faltaba, en el momento y no al cerrar el día.
          El 29/09/2026 VRYL52 y VXSX43 quedaron cerrados sin manifiesto —ocho tiendas entre los
          dos, sin papeles ni QR— y nadie se enteró hasta mirar la base al día siguiente: el único
          chequeo que lo detecta vive en el preflight de «Terminar día», y ese día no se apretó.
          Ver `patentesSinManifiesto`. */}
      {(() => {
        const sinManif = patentesSinManifiesto(cerradasV1, manifiestosGuardados);
        if (!sinManif.length) return null;
        return (
          <EnCampana id="enrutador-sin-manifiesto" nivel="error"
            titulo={sinManif.length === 1 ? 'Un camión cerrado no dejó manifiesto' : `${sinManif.length} camiones cerrados no dejaron manifiesto`}>
          <div className="flex-shrink-0 px-4 py-1.5 bg-kred/10 border-b border-kred/30 flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold text-kred">
              ⚠ {sinManif.length === 1
                ? 'Un camión cerrado no dejó manifiesto'
                : `${sinManif.length} camiones cerrados no dejaron manifiesto`}: {sinManif.join(', ')}
            </span>
            <span className="text-[10px] text-kred/80 font-semibold">
              salieron sin papeles y sin QR — abre su manifiesto y guárdalo
            </span>
            <button
              onClick={() => { cerrarCampana(); handleVerManifiestosDia(); }}
              className="text-[10px] font-bold px-2.5 py-1 rounded-[8px] border border-kred text-kred bg-kred/10 hover:bg-kred/20 transition-colors active:scale-95 ml-auto"
            >
              Ver manifiestos
            </button>
          </div>
          </EnCampana>
        );
      })()}

      {manifiestosGuardados.length > 0 && (() => {
        const asig = reconstruirAsignaciones(manifiestosGuardados);
        const nCam = Object.keys(asig).length;
        const nT   = new Set(Object.values(asig).flat().map(s => s.c)).size;
        if (!nCam) return null;
        return (
          <div className="flex-shrink-0 px-4 py-1.5 bg-emerald-50 border-b border-emerald-200 flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold text-emerald-700">
              ✓ {nCam} manifiesto{nCam !== 1 ? 's' : ''} guardado{nCam !== 1 ? 's' : ''} para {fechaTxt(fecha)} · {nT} tienda{nT !== 1 ? 's' : ''}
            </span>
            <span className="text-[10px] text-emerald-600/70 font-semibold">despacho registrado</span>
            <button
              onClick={() => setReimpresion({ por: 'armado', dia: fecha })}
              className="text-[10px] font-bold px-2.5 py-1 rounded-[8px] border border-emerald-500 text-emerald-700 bg-emerald-500/10 hover:bg-emerald-500/20 transition-colors active:scale-95 ml-auto"
            >
              Ver manifiestos
            </button>
            <button
              onClick={handleCargarManifiestosGuardados}
              className="text-[10px] font-bold px-2.5 py-1 rounded-[8px] border border-emerald-500/50 text-emerald-700/80 hover:bg-emerald-500/10 transition-colors active:scale-95"
            >
              Cargar en el tablero
            </button>
          </div>
        );
      })()}

      {/* Pill de pendientes 2ª vuelta (misma fecha) */}
      {pendientesV2.length > 0 && (
        <div className="flex-shrink-0 px-4 py-1.5 bg-kred/10 border-b border-kred/20 flex items-center gap-2">
          <button
            onClick={handleCargarPendientes}
            className="text-[11px] font-bold px-2.5 py-1 rounded-[8px] border-2 border-kred text-kred bg-kred/[0.08] hover:bg-kred/[0.15] transition-colors active:scale-95"
          >
            ⚠ {pendientesV2.length} pendiente{pendientesV2.length !== 1 ? 's' : ''} 2ª vuelta — Cargar
          </button>
          <span className="text-[10px] text-kred/60 font-semibold">salida {fechaTxt(fecha)}</span>
          <span className="text-[10px] text-kred/50">· {pendientesV2.map(s => s.c).join(', ')}</span>
        </div>
      )}

      {/* Modal de pendientes */}
      {showPendientesModal && pendientes && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={e => { if (e.target === e.currentTarget) setShowPendientesModal(false); }}
        >
          <div className="bg-[#1a1a1a] border border-amber-500/30 rounded-2xl w-full max-w-md mx-4 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 border-b border-amber-500/20 flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-amber-300">Tiendas pendientes</div>
                <div className="text-xs text-amber-500/70 mt-0.5">{pendientes.savedAt}</div>
              </div>
              <button
                onClick={() => setShowPendientesModal(false)}
                className="text-white/40 hover:text-white/80 text-lg leading-none transition-colors"
              >
                ×
              </button>
            </div>

            {/* Lista de tiendas */}
            <div className="px-5 py-4 max-h-64 overflow-y-auto space-y-2">
              {pendientes.stores.map(s => (
                <div key={s.c} className="flex items-center justify-between bg-white/5 rounded-lg px-3 py-2">
                  <span className="font-mono text-sm font-bold text-white">{s.c}</span>
                  <div className="flex gap-2 text-xs text-white/60">
                    {s.p > 0 && <span>{s.p}P</span>}
                    {s.b > 0 && <span>{s.b}B</span>}
                    {s.ch > 0 && <span>{s.ch}CH</span>}
                  </div>
                </div>
              ))}
            </div>

            {/* Acciones */}
            <div className="px-5 py-4 border-t border-white/10 flex gap-3">
              <button
                onClick={() => {
                  setCalT(prev => {
                    const next = { ...prev };
                    pendientes.stores.forEach(s => {
                      if (!next[s.c]) {
                        next[s.c] = { on: true, p: s.p, b: s.b, c: 0, ch: s.ch ?? 0, g: 'pendiente' };
                      } else {
                        next[s.c] = { ...next[s.c], on: true, p: s.p, b: s.b, ch: s.ch ?? 0, g: 'pendiente' };
                      }
                    });
                    return next;
                  });
                  localStorage.removeItem('despacho_pendientes');
                  setPendientes(null);
                  setShowPendientesModal(false);
                }}
                className="flex-1 py-2.5 rounded-xl text-sm font-bold bg-amber-500 text-white hover:bg-amber-400 active:scale-95 transition-all"
              >
                ✅ Incluir en esta sesión
              </button>
              <button
                onClick={() => {
                  localStorage.removeItem('despacho_pendientes');
                  setPendientes(null);
                  setShowPendientesModal(false);
                }}
                className="py-2.5 px-4 rounded-xl text-sm font-semibold bg-white/10 text-white/70 hover:bg-white/20 active:scale-95 transition-all"
              >
                🗑 Descartar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Recordatorio: camiones de días anteriores que cerraron sin conductor o pioneta 1. Isaias
          (16 dic): se carga en la tarde y la gente se asigna a la mañana siguiente. */}
      {vista === 'nueva' && gentePendiente.length > 0 && (
        <EnCampana id="enrutador-gente-pendiente" nivel="aviso" titulo={tituloPendientes(gentePendiente)}>
        <div className="mx-3 mt-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
          <div className="text-[13px] font-bold text-amber-900">{tituloPendientes(gentePendiente)}</div>
          <div className="text-[12px] text-amber-700 mt-0.5">
            Se cerraron sin su gente. Complétalos en <b>Quién maneja</b>: queda en la ruta, el registro y la planilla.
          </div>
          <div className="flex flex-col gap-1.5 mt-2">
            {gentePendiente.map(d => (
              <div key={d.fecha} className="flex items-center gap-2 flex-wrap">
                <button type="button" onClick={() => { cerrarCampana(); completarGente(d.fecha); }}
                  className="min-h-[36px] px-3 rounded-lg bg-amber-500 text-white text-[12px] font-bold hover:bg-amber-400 active:scale-95 transition-all">
                  📅 {d.fecha.split('-').reverse().join('/')} · completar
                </button>
                <span className="text-[12px] text-amber-800">
                  {d.camiones.map(c => `${c.patente} (${c.falta.map(f => (f === 'ch' ? 'conductor' : 'pioneta 1')).join(' y ')})`).join(' · ')}
                </span>
              </div>
            ))}
          </div>
        </div>
        </EnCampana>
      )}

      {/* Aviso: días pasados con asignaciones que quedaron SIN registrar (recuperación) */}
      {unregisteredDays.length > 0 && (
        <EnCampana id="enrutador-dias-sin-registrar" nivel="aviso"
          titulo={unregisteredDays.length === 1 ? 'Un día quedó con asignaciones sin registrar' : `${unregisteredDays.length} días quedaron con asignaciones sin registrar`}>
        <div className="mx-3 mt-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
          <div className="flex items-start gap-2.5">
            <span className="text-[18px] leading-none mt-0.5">⚠️</span>
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-bold text-amber-900">
                {unregisteredDays.length === 1
                  ? 'Un día quedó con asignaciones sin registrar'
                  : `${unregisteredDays.length} días quedaron con asignaciones sin registrar`}
              </div>
              <div className="text-[12px] text-amber-700 mt-0.5">
                Las asignaciones se guardaron pero no se creó el manifiesto. <b>Abrir</b> para registrarlas,
                o <b>✕</b> en un día para descartarlo si ya lo manejaste (no vuelve a avisar).
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {unregisteredDays.map(d => (
                  <div key={d} className="flex items-stretch rounded-lg overflow-hidden bg-amber-500 text-white">
                    <button onClick={() => { cerrarCampana(); setFecha(d); }}
                      className="px-2.5 py-1 text-[12px] font-bold hover:bg-amber-400 active:scale-95 transition-all">
                      📅 {d.split('-').reverse().join('/')} — abrir
                    </button>
                    <button onClick={() => dismissUnregisteredDay(d)}
                      title="Descartar este día — no volver a avisar"
                      className="px-2 border-l border-amber-300/70 text-[13px] font-bold leading-none hover:bg-amber-600 active:scale-95 transition-all">
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <button onClick={() => setUnregisteredDays([])} title="Ocultar por ahora (vuelve a aparecer al recargar)"
              className="text-amber-500 hover:text-amber-700 text-[16px] leading-none flex-shrink-0">✕</button>
          </div>
        </div>
        </EnCampana>
      )}

      {/* La corrección manual vale para el día de armado que está abierto en la cabecera. Si un
          manifiesto se arma sobre OTRO día (la 2ª vuelta usa el de hoy), ese recalcula el suyo:
          arrastrar la corrección a un día distinto sería inventar. */}
      {vista === 'nueva' ? (
        <MarcoEnrutador
          armado={fechaCabecera(fecha)}
          sale={fechaCabecera(despachoDe(fecha))}
          modo={modo}
          onModo={m => { setModo(m as ModoEnrutador); if (m !== 'drag') setCamionSeleccionado(null); }}
          pestanaBloqueada={m => hayPanelDerecho && m === 'drag'}
          pendientesBacklog={pendientesV2Origen.length}
          banda={banda}
          onAccion={accionBanda}
          esMovil={isMobile}
          cabecera={modo === 'v2' ? { etiqueta: 'Hoy', fecha: fechaCabecera(todayStr()), nota: 'la 2ª vuelta sale hoy mismo' } : undefined}
          tipos={tiposDespacho}
          ultimoTipo={ultimoTipo}
          mapa={isMobile ? undefined : { abierto: mapaAbierto, onAlternar: () => setMapaAbierto(v => !v) }}
          bandaInicio={modo === 'cal' ? (
            <div className="grid grid-cols-2 bg-kbg rounded-[10px] p-[3px] gap-[3px] flex-shrink-0" role="group" aria-label="Calendario de">
              {FUENTES_CALENDARIO.map(f => {
                const on = calFuente === f.id;
                return (
                  <button key={f.id} type="button" aria-pressed={on}
                    onClick={() => { if (!on) { setCalResumen(null); setCalFuente(f.id); } }}
                    className={`rounded-[8px] min-h-[40px] px-4 text-apoyo whitespace-nowrap transition-colors ${on ? 'bg-white font-bold text-ktext shadow-[0_1px_2px_rgba(20,30,60,0.12)]' : 'font-semibold text-kmuted hover:text-ktext'}`}>
                    {f.texto}
                  </button>
                );
              })}
            </div>
          ) : modo === 'flota' ? (
            <div className="grid grid-cols-2 md:flex bg-kbg rounded-[10px] p-[3px] gap-[3px] flex-shrink-0" role="group" aria-label="Sección de Flota">
              {SUBS_FLOTA.map(sb => {
                const on = flotaSub === sb.id;
                return (
                  <button key={sb.id} type="button" aria-pressed={on} onClick={() => setFlotaSub(sb.id)}
                    className={`rounded-[8px] min-h-[40px] px-3.5 text-apoyo whitespace-nowrap transition-colors ${on ? 'bg-white font-bold text-ktext shadow-[0_1px_2px_rgba(20,30,60,0.12)]' : 'font-semibold text-kmuted hover:text-ktext'}`}>
                    {sb.texto}
                  </button>
                );
              })}
            </div>
          ) : modo === 'v2' && fechasV2.length > 0 ? (
            // Las fechas de origen, que en la vista clásica son sub-pestañas sobre el tablero.
            <div className="flex flex-col gap-1.5 flex-shrink-0 min-w-0">
              <span className="text-rotulo font-bold uppercase text-kmuted">Quedaron pendientes de</span>
              <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
                {fechasV2.map(f => {
                  const activa = f === v2Fecha;
                  const pallets = pendientesV2Origen.filter(p => p.fechaOrigen === f).reduce((t, p) => t + p.p, 0);
                  const nombre = fechaCabecera(f);
                  return (
                    <button key={f} type="button" onClick={() => setV2Fecha(f)} aria-pressed={activa}
                      className={`flex-shrink-0 text-left rounded-[10px] px-3 py-1.5 min-h-[44px] border-[1.5px] transition-colors ${
                        activa ? 'border-[#5B21B6] bg-[#5B21B6]/[0.06]' : 'border-black/[0.12] bg-white hover:border-[#5B21B6]/40'}`}>
                      <span className={`block text-apoyo font-bold ${activa ? 'text-[#5B21B6]' : 'text-ktext'}`}>
                        {nombre.charAt(0).toUpperCase() + nombre.slice(1)}
                      </span>
                      <span className="block text-rotulo tracking-normal text-kmuted whitespace-nowrap">
                        {conteoV2[f] ?? 0} {(conteoV2[f] ?? 0) === 1 ? 'tienda' : 'tiendas'}{pallets > 0 ? ` · ${pallets} P` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : undefined}
          menu={cerrar => (
            <div className="p-4 flex flex-col gap-4">
              <HeaderFields
                supervisor={supervisor} onSupervisor={setSupervisor}
                fecha={fecha} onFecha={setFecha} hoy={todayStr()} manana={mananaStr()}
                tipoCarga={tipoCargaActivo}
                salidaOverride={salidaManual} onSalida={setSalidaManual}
                stacked
              />
              <div className="flex items-center gap-2">
                <AutoAsignarToggle on={asignacionAutomatica} onToggle={() => { void guardarAuto(!asignacionAutomatica); }}
                  puedeCambiar={puedeAuto} motivoBloqueo={motivoBloqueoAuto(profile?.role)} />
                <RefreshButton />
              </div>
              <div className="flex flex-col gap-2">
                <AccionMenu onClick={() => { cerrar(); handleOpenParadas(); }}>
                  + Parada{paradasAdicionales.length > 0 ? ` · ${paradasAdicionales.length}` : ''}
                </AccionMenu>
                <AccionMenu onClick={() => { cerrar(); setReimpresion({ por: 'salida', dia: todayStr() }); }}>
                  Manifiestos guardados
                </AccionMenu>
                {modo === 'drag' && !hayPanelDerecho && (
                  <AccionMenu onClick={() => { cerrar(); setTableroOpen(true); }}>Tablero vivo</AccionMenu>
                )}
                {modo === 'drag' && !hayPanelDerecho && (
                  <AccionMenu onClick={() => { cerrar(); setCierreOpen(true); }}>Terminar día</AccionMenu>
                )}
                {modo === 'man' && !hayPanelDerecho && (
                  <AccionMenu onClick={() => { cerrar(); handleCalcular(); }}>Calcular rutas</AccionMenu>
                )}
                {modo !== 'cong' && modo !== 'flota' && modo !== 'cal' && modo !== 'plan' && (
                  <AccionMenu onClick={() => { cerrar(); handleLimpiar(); }}>Limpiar</AccionMenu>
                )}
              </div>
              {/* En el teléfono el mapa vive acá, como en el cajón de la vista clásica. */}
              {isMobile && <div className="min-h-[360px] rounded-[12px] overflow-hidden border border-black/[0.09]">{mapPanel}</div>}
              <AccionMenu tono="suave" onClick={() => { cerrar(); setVista('clasica'); }}>Volver a la vista clásica</AccionMenu>
            </div>
          )}
        />
      ) : (
      <DespachoHeader
        supervisor={supervisor} onSupervisor={setSupervisor}
        fecha={fecha} onFecha={setFecha}
        onOpenParadas={handleOpenParadas} paradasCount={paradasAdicionales.length}
        dnom={DNOM} calT={sortedCalT}
        mapContent={isMobile ? mapPanel : undefined}
        terminadas={terminadas}
        asignacionAutomatica={asignacionAutomatica}
        onToggleAsignacionAutomatica={() => { void guardarAuto(!asignacionAutomatica); }}
        puedeCambiarAuto={puedeAuto}
        motivoBloqueoAuto={motivoBloqueoAuto(profile?.role)}
        tipoCarga={tipoCargaActivo}
        fechaSalidaOverride={salidaManual}
        onFechaSalida={setSalidaManual}
        onVistaNueva={() => setVista('nueva')}
        onManifiestos={() => setReimpresion({ por: 'salida', dia: todayStr() })}
      />
      )}

      <main className="flex-1 overflow-hidden">
        {/* Tabs a ancho completo arriba; el contenido a la izquierda y el mapa a la DERECHA
            (el split contenido↔mapa + su divisor viven dentro de InputSection, vía mapPanel). */}
          <InputSection
            flota={flota}
            modo={modo} fase={faseInfo} faseCong={faseInfoCong} calT={sortedCalT}
            ordenRuta={ordenRutaPorPatente} ordenManual={ordenManual} onOrdenManual={marcarOrdenManual}
            calTCong={sortedCalTCong}
            asignacionesCong={asignacionesCong}
            onAsignacionesCong={setAsignacionesCong}
            manualText={manualText} errors={errors}
            tiendas={tiendas} gps={gps} cd={cdRef.current}
            manualAsignaciones={manualAsignaciones}
            paradasAdicionales={paradasAdicionales}
            pool={pool} onPool={setPool}
            fecha={fecha} userId={userId}
            todaLaFlota={todaLaFlota} onTodaLaFlota={setTodaLaFlota}
            camionSeleccionado={camionSeleccionado}
            camionSeleccionadoKm={previewKm}
            onSelectTruck={setCamionSeleccionado}
            onModo={m => { setModo(m as ModoEnrutador); if (m !== 'drag') setCamionSeleccionado(null); }}
            flotaStatus={flotaStatus}
            onToggleFlota={handleToggleFlota}
            ordenActivacion={flotaActivadaEn}
            onToggleTlbd={handleToggleTlbd}
            onAgregarVehiculo={handleAgregarVehiculo}
            onEliminarVehiculo={handleEliminarVehiculo}
            onActualizarVehiculo={handleActualizarVehiculo}
            onGuardarFlota={handleGuardarFlota}
            onManual={setManualText}
            onAsignaciones={setManualAsignaciones}
            onCalcular={handleCalcular}
            onCalcularManual={handleCalcularManual}
            onAsignar={() => completarAsignacion([pool])}
            onReasignarTodo={reasignarTodo}
            iaLoading={iaLoading}
            onCerrarCamion={cerrarCamionV1Board}
            onVerManifiesto={abrirManifiestoCamion}
            onReabrirCamion={p => { void reabrirCamion('seco', p); }}
            onReabrirCamionCong={p => { void reabrirCamion('congelados', p); }}
            cerrarSel={cerrarSel}
            onToggleCerrarSel={toggleCerrarSel}
            onCerrarVarios={cerrarVariosCamiones}
            esCerrada={p => isCerrada(cerradasV1, p)}
            onLimpiar={handleLimpiar}
            onEliminarParada={handleEliminarParada}
            onPlanRutas={(rutas, cdArr, ext) => { setPlanRutas(rutas); setPlanCd(cdArr); setPlanExt(ext ?? { gps: {}, tiendas: {} }); }}
            planLegsByRoute={planLegsByRoute} planKmByRoute={planKmByRoute}
            onTerminarDia={() => setCierreOpen(true)}
            seleccionSeco={selSeco ?? undefined}
            onToggleSeleccionSeco={toggleSeleccion('seco')}
            seleccionCong={selCong ?? undefined}
            onToggleSeleccionCong={toggleSeleccion('congelados')}
            onCerrarCamionCong={p => cerrarCamionCongelados(p)}
            cerrarSelCong={cerrarSelCong}
            onToggleCerrarSelCong={p => setCerrarSelCong(prev => {
              const next = new Set(prev);
              if (next.has(p)) next.delete(p); else next.add(p);
              return next;
            })}
            onCerrarVariosCong={cerrarVariosCongelados}
            esCerradaCong={p => isCerrada(cerradasCong, p)}
            onAbrirTablero={() => setTableroOpen(true)}
            zonasCfg={zonasCfg}
            pendientesBacklogCount={pendientesV2Origen.length}
            sinBarra={vista === 'nueva'}
            mapaAbierto={vista === 'nueva' ? mapaAbierto : undefined}
            onMapaAbierto={vista === 'nueva' ? setMapaAbierto : undefined}
            pesaje={vista === 'nueva' ? pesaje : undefined}
            onVerDetalle={vista === 'nueva' ? (c: string) => setLupa({ cod: c, fecha }) : undefined}
            tripulacionDe={(t, p) => deCamion(tripulacion, t, p)}
            onEditarTripulacion={editarGente}
            onIrAFlota={irAFlota}
            panelCamionesDeHoy={vista === 'nueva' ? (
              <CamionesDeHoy
                flota={flota}
                tablero={tableroFlota} onTablero={setTableroFlota}
                habilitado={(t, v) => t === 'seco' ? (selSeco ? selSeco.has(v.p) : v.on)
                  : t === 'cong' ? (selCong ? selCong.has(v.p) : v.on) : v.on}
                onAlternar={(t, v) => {
                  if (t === 'seco') toggleSeleccion('seco')(v.p);
                  else if (t === 'cong') toggleSeleccion('congelados')(v.p);
                  else handleToggleFlota(flota.findIndex(x => x.p === v.p));
                }}
                tripulacion={tripulacion}
                onCambio={cambiarTripulacion}
                tiendasDe={(t, p) => (t === 'seco' ? manualAsignaciones[p] : t === 'cong' ? asignacionesCong[p] : asignacionesV2[v2Fecha]?.[p])?.length ?? 0}
                cerradoDe={camionCerrado}
                onIrAQuienManeja={() => setFlotaSub('gestionar')}
                catalogo={catalogoPersonal}
              />
            ) : undefined}
            flotaSub={vista === 'nueva' ? flotaSub : undefined}
            fechaQuienManeja={fechaQuienManeja}
            onResumenFlota={vista === 'nueva' ? setResumenFlota : undefined}
            onResumenPlan={vista === 'nueva' ? setResumenPlan : undefined}
            calFuente={vista === 'nueva' ? calFuente : undefined}
            onResumenCal={vista === 'nueva' ? setCalResumen : undefined}
            calDia={vista === 'nueva' ? diaSaleCal : undefined}
            onCalDia={vista === 'nueva' ? setCalDiaElegido : undefined}
            rightPanelContent={
              results ? (
                <div className="h-full overflow-y-auto">
                  <div className="px-3.5 py-5">
                    <ResultsSection
                      results={results}
                      supervisor={supervisor}
                      fecha={fecha}
                      tiendas={(results.extTiendas || tiendas) as Parameters<typeof ResultsSection>[0]['tiendas']}
                      gps={results.extGps || gps}
                      cd={cdRef.current}
                      flota={flota}
                      onLimpiar={handleLimpiar}
                      onVolver={handleVolverAEdicion}
                      onGenerarPDF={handleGenerarPDF}
                      onGuardarHistorial={handleGuardarHistorial}
                      historialStatus={historialStatus}
                      historialMsg={historialMsg}
                      kmPorRuta={kmPorRuta}
                      legDataPorRuta={legDataPorRuta}
                      pendientesV2={pendientesV2}
                      cerrado={cerrado}
                      cerradasV1={cerradasV1}
                      onAbrirCierre={() => setCierreOpen(true)}
                    />
                  </div>
                  <footer className="no-print border-t border-black/[0.09] py-[14px] text-center text-[11px] text-kmuted font-mono">
                    KiosClub · Sistema de Enrutamiento v4.3 · {Object.keys(tiendas).length} tiendas
                  </footer>
                </div>
              ) : comparisonData ? (
                <div className="h-full overflow-y-auto">
                  <div className="px-3.5 py-5">
                    <ComparisonView
                      data={comparisonData}
                      gps={comparisonData.extGps || gps}
                      cd={cdRef.current}
                      tiendas={(comparisonData.extTiendas || tiendas) as Record<string, TiendaInfo>}
                      onUsar={handleUsarRuta}
                      onVolver={handleVolverEditar}
                    />
                  </div>
                </div>
              ) : undefined
            }
            segundaVueltaContent={
              <div ref={v2ScrollRef} className="h-full overflow-y-auto p-4">
                {pendientesV2Origen.length === 0 ? (
                  <div className="bg-kbg border border-black/[0.09] rounded-kios2 px-3 py-4 text-[13px] text-kmuted text-center">
                    No hay pendientes de 2ª vuelta de días anteriores.
                  </div>
                ) : (
                  <>
                    {/* Sub-pestañas por FECHA DE ORIGEN: cada día se ve, asigna y cierra por separado
                        (antes se sumaban todas las fechas por código y se perdía el detalle). */}
                    {vista !== 'nueva' && <div className="flex gap-2 mb-3 flex-wrap">
                      {fechasV2.map(f => {
                        const active = f === v2Fecha;
                        return (
                          <button key={f} onClick={() => setV2Fecha(f)}
                            className={`px-3 py-1.5 rounded-kios2 text-[12px] font-semibold border transition-colors flex items-center gap-1.5 ${
                              active ? 'bg-knavy text-white border-knavy' : 'bg-kbg text-ktext border-black/[0.12] hover:border-knavy/40'}`}>
                            {fechaTxt(f)}
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${active ? 'bg-white/25 text-white' : 'bg-black/[0.06] text-kmuted'}`}>
                              {conteoV2[f] ?? 0}
                            </span>
                          </button>
                        );
                      })}
                    </div>}
                    {vista !== 'nueva' && <div className="mb-3 flex items-start gap-3 flex-wrap">
                      <div className="text-[12px] text-kmuted flex-1 min-w-[260px]">
                        Pendientes del <span className="font-semibold text-ktext">{v2Fecha ? fechaTxt(v2Fecha) : '—'}</span>: asigná
                        un camión y cerralo — se registra como 2ª vuelta (hoy) con su manifiesto, bajo esa fecha de origen.
                        <span className="block mt-0.5">¿Ya salieron por fuera? Marcalas resueltas y dejan de aparecer, sin tocar la carga registrada.</span>
                      </div>
                      {/* El alcance de DÍA entero. El de una tienda sola vive en la barra de
                          selección del pool (`accionPool`): se marcan las que sean y se toca ahí.
                          Las dos puntas guardan lo mismo —una marca por tienda y día—, así que una
                          tienda registrada más tarde vuelve a aparecer, que es lo correcto. */}
                      {v2Fecha && (() => {
                        const delDia = pendientesV2Origen.filter(x => x.fechaOrigen === v2Fecha).map(x => x.c);
                        if (!delDia.length) return null;
                        return (
                          <button
                            onClick={() => { void marcarResueltas(v2Fecha, delDia); }}
                            title={`Saca del backlog las ${delDia.length} tiendas del ${fechaTxt(v2Fecha)}. La carga registrada no se toca y se puede deshacer.`}
                            className="px-3 py-1.5 rounded-kios2 text-[12px] font-semibold border border-black/[0.12] bg-kbg text-ktext hover:border-knavy/40 whitespace-nowrap">
                            Marcar el día resuelto · {delDia.length}
                          </button>
                        );
                      })()}
                    </div>}
                    <ManualDispatch
                      vistaA={vista === 'nueva'}
                      vuelta={v2Fecha ? { poolTitulo: `Del ${diaSemana(v2Fecha)} ${Number(v2Fecha.slice(8, 10))}`, poolNota: 'No salieron en su día' } : undefined}
                      // EL SELECTOR DE POOL. Sin estas dos props `poolScope` caia en su valor por
                      // defecto —'rm-costa'— y el selector no se dibujaba (`{onPool && …}`), asi
                      // que esta pestana quedaba CLAVADA en RM/Costa y ninguna tienda de Regiones
                      // pendiente se podia alcanzar. Lo unico que se veia era «2 pendientes en el
                      // otro», sin forma de llegar al otro. Ver `poolsSeparados.ts`.
                      pool={pool} onPool={setPool}
                      accionPool={{ label: 'Ya resuelto', onClick: cods => { void marcarResueltas(v2Fecha, cods); } }}
                      calT={calTV2}
                      flota={flota}
                      gps={gps}
                      tiendas={tiendas}
                      cd={cdRef.current}
                      asignaciones={asignacionesV2[v2Fecha] || {}}
                      onAsignaciones={a => setAsignacionesV2(prev => ({ ...prev, [v2Fecha]: a }))}
                      onCalcular={() => {}}
                      onCerrarCamion={patente => cerrarCamionV2(v2Fecha, patente)}
                      fase={faseInfoV2}
                      ordenManual={ordenManual}
                      onOrdenManual={marcarOrdenManual}
                      cerrarSel={cerrarSelV2}
                      onToggleCerrarSel={p => setCerrarSelV2(prev => {
                        const next = new Set(prev);
                        if (next.has(p)) next.delete(p); else next.add(p);
                        return next;
                      })}
                      onCerrarVarios={cerrarVariosV2}
                      onToggleFlota={handleToggleFlota}
                      hideCalcular={true}
                      scrollContainerRef={v2ScrollRef}
                      // [16 dic 2026] Lupa también acá: lo que lleva la tienda, del día en que quedó.
                      onVerDetalle={vista === 'nueva' && v2Fecha ? (c: string) => setLupa({ cod: c, fecha: v2Fecha }) : undefined}
                      tripulacionDe={tripulacionDe('v2')}
                      onEditarTripulacion={p => editarGente('v2', p)}
                      onIrAFlota={vista === 'nueva' ? () => irAFlota('v2') : undefined}
                    />
                  </>
                )}
              </div>
            }
            mapPanel={!isMobile ? mapPanel : undefined}
            terminadas={terminadas}
          />
      </main>

      {manifiestoV2 && (
        <ManifiestoPanel
          rutas={manifiestoV2.rutas}
          fecha={todayStr()}
          fechaSalida={despachoDe(todayStr())}
          fechaOrigen={manifiestoV2.fechaOrigen}
          supervisor={supervisor}
          tiendas={tiendas as Record<string, TiendaInfo & { _parada?: boolean }>}
          isOpen={true}
          onClose={() => { setManifiestoV2(null); setRecargaGuardados(n => n + 1); }}
          offsetSeq={manifiestosGuardados.length}
        />
      )}

      {/* Manifiesto de CONGELADOS. Lleva la fecha de despacho —el día hábil siguiente— además de
          la de armado, que es la diferencia que importa contra el seco. */}
      {manifiestoCong && (
        <ManifiestoPanel
          rutas={manifiestoCong}
          fecha={fecha}
          fechaSalida={despachoCongDe(fecha)}
          supervisor={supervisor}
          tiendas={tiendas as Record<string, TiendaInfo & { _parada?: boolean }>}
          isOpen={true}
          onClose={() => { setManifiestoCong(null); setRecargaGuardados(n => n + 1); }}
          offsetSeq={Math.max(0, cerradasCong.size - manifiestoCong.length)}
        />
      )}

      {reimpresion && (
        <ReimprimirManifiestos
          pedido={reimpresion}
          hoy={todayStr()}
          supervisor={supervisor}
          tiendas={tiendas as Record<string, TiendaInfo & { _parada?: boolean }>}
          flota={flota}
          onClose={() => setReimpresion(null)}
        />
      )}

      {manifiestoV1 && (
        <ManifiestoPanel
          rutas={manifiestoV1}
          fecha={fecha}
          fechaSalida={despachoDe(fecha)}
          supervisor={supervisor}
          tiendas={(results?.extTiendas || tiendas) as Record<string, TiendaInfo & { _parada?: boolean }>}
          // 1ª vuelta: el camión sale del CD a la hora base, así que se le sugiere cuándo salir.
          // El de 2ª vuelta (arriba) no lo recibe: esos camiones no salen a las 08:00.
          salida={salidaManifiesto}
          isOpen={true}
          onClose={() => { setManifiestoV1(null); setRecargaGuardados(n => n + 1); }}
          // Consecutivo global: cada camión cerrado uno a uno toma el siguiente número
          // (antes todos salían -01 porque cada cierre era un lote nuevo con índice 0).
          offsetSeq={Math.max(0, cerradasV1.size - manifiestoV1.length)}
          guardados={manifiestosGuardados}
        />
      )}

      {/* Cierre de jornada — alcanzable desde ResultsSection (post-Calcular) Y desde el
          tablero DESPACHO ("Terminar día", sin haber calculado). Antes solo vivía dentro de
          ResultsSection: si el supervisor cerraba camiones uno por uno con "Cerrar camión"
          y nunca calculaba, "Listo por hoy" —el único lugar que manda el pool sin asignar a
          pendientes 2ª vuelta— quedaba inalcanzable y esas tiendas no se guardaban en ningún
          lado. Sin resultados calculados, el resumen usa lo armado en vivo en el tablero. */}
      <CierreJornadaPanel
        isOpen={cierreOpen}
        onClose={() => setCierreOpen(false)}
        rutas={results?.rutas ?? rutasDesdeAsignaciones(manualAsignaciones, flota, gps, cdRef.current, tiendas)}
        fecha={fecha}
        supervisor={supervisor}
        pendientesV2={pendientesV2}
        pendientesBacklog={pendientesV2Origen}
        onCargarPendientes={handleCargarPendientes}
        onListoPorHoy={handleListoPorHoy}
      />

      {/* [Fase 5] "Esto se va a registrar así, ¿confirmas?" — lo último antes de la acción más
          irreversible del Enrutador. Va encima del panel de cierre (z mayor) porque ese se
          cierra solo al pulsar "Listo por hoy". */}
      <PreflightCierrePanel
        isOpen={preflight !== null}
        preflight={preflight}
        supervisor={supervisor}
        onRevisar={() => setPreflight(null)}
        onConfirmar={ejecutarCierre}
      />

      <TableroVivo
        isOpen={tableroOpen}
        onClose={() => setTableroOpen(false)}
        flota={flota}
        gps={gps}
        tiendas={tiendas}
        cd={cdRef.current}
        fecha={fecha}
        zonasCfg={zonasCfg}
      />

      {editandoGente && (
        <TripulacionEditor
          patente={editandoGente.patente}
          valor={deCamion(tripulacion, editandoGente.tablero, editandoGente.patente)}
          catalogo={catalogoPersonal}
          onCambio={(c, v) => cambiarTripulacion(editandoGente.tablero, editandoGente.patente, c, v)}
          onCerrar={() => setEditandoGente(null)}
        />
      )}

      {lupaCod && (
        <DetalleTiendaPanel
          cod={lupaCod}
          nombre={tiendas[lupaCod]?.n}
          detalle={detalles ? (detalles[lupaCod] ?? null) : undefined}
          cargando={lupaCargando}
          error={lupaError}
          onCerrar={() => setLupa(null)}
          onRecargar={() => void cargarDetalles()}
        />
      )}

      <ParadasAdicionales
        isOpen={paradasOpen}
        paradas={paradasAdicionales}
        onAgregar={handleAgregarParada}
        onEliminar={handleEliminarParada}
        onClose={handleCloseParadas}
      />
    </div>
  );
}
