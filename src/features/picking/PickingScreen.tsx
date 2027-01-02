'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { usePestanaRecordada } from '@/hooks/usePestanaRecordada';
import { panelAlAbrir, pestanaDesdeUrl, urlConPestana } from './marco/pestanaEnUrl';
import { claveSesion, parseClaveSesion, TIPO_NOMBRE } from '@/lib/sessionStateKeys';
import { CSS_IMPRESION_ETIQUETAS } from '@/features/despacho/shared/impresionEtiqueta';
import { pesoVolumetrico } from '@/features/despacho/shared/medidasPallet';
import {
  pesoTotalValido, repartirPeso, serializarPesoTotal, leerPesoTotal,
  type TipoCaja, type PesoTotalGuardado,
} from './pesoTotal';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { useApp } from '@/context/AppContext';
import { Bell, AlertTriangle } from 'lucide-react';
import { EnCampana } from '@/components/campana/EnCampana';
import { cerrarCampana } from '@/components/campana/avisosCampana';

import { refreshCalendario, subscribeToCalendarChanges } from '@/features/despacho/utils/useCalendario';
import { fetchCalendarioCongelados, subscribeToCalendarioCongelados, type CalRecord } from '@/lib/calendarioCongeladosSync';
import { LabelConfig, DEFAULT_LABEL_CONFIG, BarcodeCard } from '@/features/despacho/shared/BarcodeCard';
import { aperturaDelPallet, type AperturaEtiqueta } from '@/features/despacho/shared/aperturaEnEtiqueta';
import { urgenciaDelPallet, type UrgenciaEtiqueta } from '@/features/despacho/shared/urgenciaEnEtiqueta';
import { zonaDeTienda, etiquetaTipoTienda } from '@/features/despacho/shared/zonaTienda';
import { subtipoDeCaja, claveUnidad, partirClave, medidasDeCaja } from '@/features/despacho/shared/subtipoCaja';
import { cajaDeLaEtiqueta, type CajaEtiqueta } from '@/features/despacho/shared/cajaEnLaEtiqueta';
import type { ClaveUnidad } from './tiposUnidad';

/** Cómo se llama cada unidad en pantalla, por CLAVE. El chocolate va abierto en sus dos cajas. */
const NOMBRE_UNIDAD: Record<string, string> = {
  P: 'Pallet', C: 'Contenedor', B: 'Bulto',
  'CH:negra': 'Chocolate · Caja Negra', 'CH:carton': 'Chocolate · Caja Cartón',
  CC: 'Caja Cartón', CN: 'Caja Negra',
};
/** Lo mismo, corto, para los botones de «Nace con»: la clave cruda (CH:negra) no se entiende. */
const NOMBRE_CORTO_UNIDAD: Record<string, string> = {
  P: 'Pallet', C: 'Contenedor', B: 'Bulto',
  'CH:negra': 'Choc. negra', 'CH:carton': 'Choc. cartón',
  CC: 'Caja cartón', CN: 'Caja negra',
};
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useResizablePanel } from '@/hooks/useResizablePanel';
import { supabase } from '@/lib/supabase';
import { fetchNotificacionesPendientes, subscribeToNotificaciones } from '@/lib/calendarioArmadoSync';

// ─── Local modules ────────────────────────────────────────────────────────────
import type {
  PickingOperation, PickerGroup, TodayStore,
  PickingSession, PalletSlot, PrintRecord, SessionStateRow,
  SupervisorPrint, PickerNameChange, SupervisorPresence, PickerType, SectionFilter,
} from './picking-types';
import {
  SAVED_NAMES_KEY, SESSION_KEY, SECTION_FILTER_KEY, COLS_PER_ROW_KEY,
  LABEL_CONFIG_KEY, CANONICAL_NAMES_KEY,
} from './picking-types';
import {
  todayISO, getStoreName, isPickeableState, isFetchedToday,
  buildCanonicalId, sanitizeForBarcode,
  computePalletNums, claveNumeracion, esSlotDeBodega, avisoNumerosDeBodega, isSinAsignar, buildPickerKeyList,
  parseSavedNames, serializeSavedNames,
} from './picking-utils';
import type { PickingEvento } from './picking-utils';
import { seccionDeSlot, filtrarOpsPorSeccion, categoriasDeSlotsManual, categoriasDelGrupo, categoriasDelPallet, type Seccion } from './picking-secciones';
import { palletsDeOtraSeccion, textoDelAviso, destinoDelAviso, textoDelBoton } from './palletEnOtraSeccion';
import { unidadAQuitar } from './quitarUnidad';
import { pideSeccion, seccionYContenidoManual, normalizarBatch } from './encargadoManual';
import { slotsYaImpresos } from './reimpresion';
import { etiquetasDeLaSeleccion } from './seleccionImpresion';
import { seccionEfectiva, seccionesDeLaPestana, tiposDeUnidad, primeraUnidadPorDefecto } from './tiposUnidad';
import { esDeLaPestana, ladoDeUnidad, opsDeLaPestana, tieneLosDosLados, unidadNuevaDeLaPestana } from './ladoDeUnidad';
import { usePickingOdoo }     from './hooks/usePickingOdoo';
import { StatsTab }           from './components/StatsTab';
import { HistorialTab }       from './components/HistorialTab';
import { ActivityTab } from './components/ActivityTab';
import { anotarLectura, fallo, llego, reintentando, type LecturaDeHoy, type LecturasDeHoy } from './seguimiento/diaMirado';
import { PlanillaTab } from './components/PlanillaTab';
import { faltaTrazaDelNombre, notaDeTarjeta } from './planilla/nombreDePicking';
import {
  esTipoDeNombre, nombreParaTandas, palletsDelCambio, tandaDelTipo, tandasDeOperaciones, tandasDelBatch,
  tandasDistintas, tipoNombreDeTanda, type TandaDeOperaciones,
} from './planilla/nombrePorTanda';
import { ConfigTab }          from './components/ConfigTab';
import CalendarioColumnas     from '@/features/control-interno/CalendarioColumnas';
import { PickerGroupCard }    from './components/PickerGroupCard';
import { StoreListPanel }     from './components/StoreListPanel';
import { BarraSuperior }      from './marco/BarraSuperior';
import { AyudaPanel }         from './marco/AyudaPanel';
import { EVENTO_ABRIR_GUIA }  from './marco/ayudaContexto';
import { accionDeTecla, estaEscribiendo } from './marco/ayuda';
import { VistaSeco }          from './seco/VistaSeco';
import { VistaTelefono }      from './telefono/VistaTelefono';
import { BarraInferior }      from './telefono/BarraInferior';
import { VistaCalendario }    from './ajustes/VistaCalendario';
import type { FilaSeco }      from './seco/TablaEncargados';
import { seccionesDeFila, unidadesDeFila, notaUnidades, totalesPorTipo, sinImprimir, formatoKg, COLOR_SECCION } from './seco/filaEncargado';
import { AgregarAdelantoDialog } from './components/AgregarAdelantoDialog';
import { enqueuePickingItem, flushPickingQueue, migrarColaVieja, contarPendientesPicking, altasEnCola, sacarAltaDeLaCola, loadPickingQueue } from './picking-offline-queue';
import type { MedidasPallet } from '@/features/despacho/shared/medidasPallet';
import { subscribeToPickingPallets } from '@/lib/pickingPalletsChannel';
import {
  getTiendasAdelantoHoy, deleteTiendaAdelanto, todayISO as adelantoTodayISO,
  type TiendaAdelanto,
} from '@/features/despacho/shared/tiendasAdelanto';
import { TIENDAS_INICIAL } from '@/features/despacho/rutas/data/tiendas';
import { tipoTienda } from '@/features/despacho/rutas/utils/tipoTienda';
import { avisoOdoo, motivoOdoo } from './avisoOdoo';
import { textoSinConexion } from './avisoSinConexion';
import { ocultarSinAsignar } from './sinAsignar';
import { usaSelectorDeTiendas, seleccionVencida } from './selectorTiendas';
import { unirBatches } from '@/features/despacho/shared/hojaDespacho';
import { limitesDiaChile } from '@/lib/fechaChile';
import { mismosPallets, sumarNovedades, unPocoAntes } from '@/lib/filasQueCambiaron';
import { pestanaALaVista, tocaCompleta } from '@/lib/ritmoDePoll';
import { ProveedorPersonas } from './ajustes/PersonasContext';
import { usePersonasPicking } from './ajustes/usePersonasPicking';
import { resolvedorDeDuenos, seccionDeLado } from './ajustes/duenosPorSeccion';


// ─── Session helpers ──────────────────────────────────────────────────────────

function loadSession(): Partial<PickingSession> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return {};
    const s = JSON.parse(raw) as PickingSession;
    if (s.date !== todayISO()) return {};
    // El semáforo (opsMap) solo se restaura si fue traído de Odoo HOY. Con la pestaña abierta
    // cruzando la medianoche, la sesión se re-guarda con la fecha de hoy pero el opsMap sigue
    // siendo de ayer ("lavado de fecha"); isFetchedToday lo descarta para no mostrar el verde de ayer.
    return isFetchedToday(s.opsMapFetchedAt) ? s : { ...s, opsMap: {} };
  } catch { return {}; }
}

function saveSession(data: PickingSession): void {
  if (typeof window === 'undefined') return;
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(data)); } catch { /* ignore */ }
}

// ─── Main Screen ──────────────────────────────────────────────────────────────

export function PickingScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const { showToast } = useApp();

  // Auth token for authenticated picking API calls
  const tokenRef = useRef<string>('');
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { tokenRef.current = data.session?.access_token ?? ''; });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => {
      tokenRef.current = s?.access_token ?? '';
    });
    return () => subscription.unsubscribe();
  }, []);

  const pickingFetch = useCallback((url: string, init: RequestInit = {}): Promise<Response> =>
    fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string> | undefined),
        Authorization: `Bearer ${tokenRef.current}`,
      },
    }), []);

  const [notifCount, setNotifCount] = useState(0);
  useEffect(() => {
    fetchNotificacionesPendientes().then(n => setNotifCount(n.length));
    return subscribeToNotificaciones(n => setNotifCount(n.length));
  }, []);

  const [panelView, setPanelView] = useState<'stores' | 'planilla'>('stores');
  // [M-08] El panel de tiendas se pliega solo donde no se usa (Calendario, Estadísticas, Actividad,
  // Historial, Config). `selectorAbiertoManual` deja reabrirlo ahí mismo, y se olvida al cambiar de
  // pestaña para volver al comportamiento automático.
  const [selectorAbiertoManual, setSelectorAbiertoManual] = useState(false);
  const [rightTab, setRightTab]   = usePestanaRecordada('picking_tab',
    ['monitoreo', 'congelados', 'actividad', 'hoja', 'estadisticas', 'historial', 'configuracion', 'calendario'] as const, 'monitoreo');
  // [MARCADOR] (30/12/2026) La pestaña que pide la dirección (`?pestana=planilla`), leída UNA vez al abrir: así el
  // doble efecto de desarrollo no la vuelve a leer después de que el efecto de abajo la reescribe. Y al abrir, el panel
  // del teléfono sigue a la pestaña: antes arrancaba siempre en la lista de tiendas, y un marcador de la Planilla
  // mostraba la lista de Seco con el título «Planilla». Ver `marco/pestanaEnUrl.ts`.
  const [pestanaDeUrl] = useState(() => (typeof window === 'undefined' ? null : pestanaDesdeUrl(window.location.search)));
  useEffect(() => {
    const tab = pestanaDeUrl ?? rightTab;
    if (pestanaDeUrl && pestanaDeUrl !== rightTab) setRightTab(pestanaDeUrl);
    setPanelView(panelAlAbrir(tab, 0));
    // Solo al abrir: después manda la barra de abajo (`irAPestanaTelefono`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // La dirección dice siempre la pestaña que se ve: un marcador o un ícono guardado desde cualquier pantalla abre en esa.
  useEffect(() => {
    try { window.history.replaceState(null, '', urlConPestana(window.location.href, rightTab)); }
    catch { /* sin history: solo no queda en la dirección */ }
  }, [rightTab]);
  // [P6] El monitoreo se separó en dos tabs que comparten la MISMA vista: 'monitoreo' (Seco:
  // aseo/comida, hogar y chocolates) y 'congelados'. `esTabCongelados` decide qué operaciones
  // se muestran y de qué calendario salen las tiendas del panel izquierdo.
  const esTabCongelados = rightTab === 'congelados';

  // Resizable left panel
  const { width: leftWidth, isDesktop, handleMouseDown: handlePanelMouseDown, handleTouchStart: handlePanelTouchStart } =
    useResizablePanel({ storageKey: 'picking_left_panel_width', defaultWidth: 290, min: 180, max: 480 });
  // [M-08] Plegado automático del panel de tiendas donde la selección no cambia lo que se ve.
  const selectorColapsado = isDesktop && !usaSelectorDeTiendas(rightTab) && !selectorAbiertoManual;
  // Al cambiar de pestaña vuelve al automático: haberlo abierto en Calendario no debería dejarlo
  // abierto para siempre en las demás.
  useEffect(() => { setSelectorAbiertoManual(false); }, [rightTab]);

  // Seco en escritorio: la tienda que se ve (con varias elegidas se pasa de una a otra) y el
  // encargado con el panel lateral abierto.
  const [tiendaActiva, setTiendaActiva] = useState<string | null>(null);
  const [encargadoAbierto, setEncargadoAbierto] = useState<string | null>(null);

  // «Ayuda y atajos» (menú lateral, «Más» en teléfono, o la tecla ?).
  const [ayudaAbierta, setAyudaAbierta] = useState(false);

  // Online/offline detection + flush de cola offline al reconectar
  // Nace en línea y se corrige al montar. Node 21+ también tiene `navigator` (sin `onLine`), así
  // que leerlo acá hacía que el servidor pintara «Sin conexión» y la hidratación fallara.
  const [isOnline, setIsOnline] = useState(true);
  // Para los callbacks memorizados: leer `isOnline` del closure dejaba el valor del primer render.
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  // Cada vuelta de la cola avisa acá, para poner al día lo encolado en pantalla (ver más abajo).
  const [vueltasCola, setVueltasCola] = useState(0);
  const vaciando = useRef(false);
  const vaciarCola = useCallback(() => {
    // Una vuelta a la vez: el reintento de abajo y el evento `online` pueden coincidir.
    if (vaciando.current) return;
    vaciando.current = true;
    void flushPickingQueue(
      pickingFetch,
      (count) => {
        showToast(`✓ ${count} acción${count !== 1 ? 'es' : ''} sincronizada${count !== 1 ? 's' : ''} al reconectar`, '#16A34A');
      },
      // Un rechazo definitivo del servidor no se puede seguir reintentando en silencio: la cola
      // vive en este navegador, así que si no se dice acá no se entera nadie y el supervisor sigue
      // creyendo que quedó registrado.
      (count) => {
        showToast(`⚠ ${count} acción${count !== 1 ? 'es' : ''} rechazada${count !== 1 ? 's' : ''} por el servidor — hay que volver a registrarla${count !== 1 ? 's' : ''}`, '#DC2626');
      },
    ).finally(() => { vaciando.current = false; setVueltasCola(n => n + 1); });
  }, [pickingFetch, showToast]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      vaciarCola();
    };
    const handleOffline = () => setIsOnline(false);
    if (!navigator.onLine) setIsOnline(false);
    window.addEventListener('online',  handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online',  handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [vaciarCola]);

  // Cuántas acciones esperan en la cola de este equipo. La franja superior lo muestra siempre:
  // «todo guardado» solo si de verdad no queda nada. Sin conexión se cuenta más seguido, porque es
  // cuando la cola crece; con señal basta para ver que se vació.
  const [pendientesCola, setPendientesCola] = useState(0);
  useEffect(() => {
    let vivo = true;
    const contar = () => { void contarPendientesPicking().then(n => {
      if (!vivo) return;
      setPendientesCola(n);
      // El evento `online` llega a veces antes que la red de verdad, y ese único intento fallaba:
      // lo encolado se quedaba esperando hasta volver a abrir la pantalla. Con señal y algo
      // pendiente, se vuelve a intentar en cada conteo.
      if (n > 0 && isOnline && navigator.onLine) vaciarCola();
    }).catch(() => {}); };
    contar();
    const id = setInterval(contar, isOnline ? 15000 : 3000);
    return () => { vivo = false; clearInterval(id); };
  }, [isOnline, vaciarCola]);

  // Al abrir: traer lo que haya quedado en la cola vieja de localStorage y vaciar la cola.
  //
  // El vaciado al montar no estaba y hace falta: el evento `online` solo se dispara si la conexión
  // vuelve CON la pestaña abierta. Quien cerraba el navegador sin señal y lo volvía a abrir ya con
  // señal no disparaba nada, y lo encolado se quedaba ahí hasta la próxima vez que se cortara la
  // conexión — que es el peor momento posible para que aparezca.
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const migrados = await migrarColaVieja();
      if (!vivo) return;
      if (migrados > 0) {
        showToast(`${migrados} acción${migrados !== 1 ? 'es' : ''} pendiente${migrados !== 1 ? 's' : ''} de antes, se envía${migrados !== 1 ? 'n' : ''} ahora`, '#D97706');
      }
      if (navigator.onLine) vaciarCola();
    })();
    return () => { vivo = false; };
  }, [vaciarCola, showToast]);

  // Restaurar sesión al montar
  const session = useMemo(() => loadSession(), []);

  const [selectedCods, setSelectedCods] = useState<string[]>([]);
  // Día al que pertenecen las tiendas elegidas. La sesión se guarda con ESTE día y no con el de
  // cada guardado: antes se re-sellaba con hoy en cada cambio, así que una pestaña abierta de un
  // día para otro arrastraba las tiendas de ayer para siempre (caso 59EGN, 14/10/2026).
  const diaSeleccionRef = useRef<string>(todayISO());
  const selectedCodsRef = useRef(selectedCods);
  selectedCodsRef.current = selectedCods;
  // El reloj del cambio de día se arma una sola vez: si dependiera de showToast, cada render que
  // cambie su identidad lo rearmaría y el intervalo de un minuto nunca llegaría a sonar.
  const avisarRef = useRef(showToast);
  avisarRef.current = showToast;
  // Modo manual: tienda con el campo "+ Encargado manual" abierto + lo que se está escribiendo.
  const [addingManualCod, setAddingManualCod] = useState<string | null>(null);
  const [manualName, setManualName]           = useState('');
  const [manualSeccion, setManualSeccion]     = useState<SectionFilter>('all');
  // Batch escrito al crear el encargado. Solo se pide dentro de una sección, donde ocupa el
  // lugar que tenía el selector de sección (ver `pideSeccion`).
  const [manualBatch, setManualBatch]         = useState('');
  // Con qué unidad nace el encargado. Antes siempre un Pallet — también en Congelados, que solo
  // maneja cajas, y en Chocolates, donde el 99% de lo que se prepara es CH.
  const [manualTipo, setManualTipo]           = useState<ClaveUnidad>('P');
  // Bug 5 reportado: el botón de imprimir toda una tienda disparaba la impresión de una al
  // toque, sin confirmar — un click accidental imprimía una etiqueta real de más. Armar/
  // confirmar: el primer click solo "arma" el botón (2.5 s); el segundo click, dentro de esa
  // ventana, imprime. Un click suelto sin seguimiento no hace nada.
  const [armedPrintCod, setArmedPrintCod] = useState<string | null>(null);
  const armedPrintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (armedPrintTimerRef.current) clearTimeout(armedPrintTimerRef.current); }, []);

  // Las tiendas agregadas al día. Se declara ACÁ y no más abajo porque de ella sale el mapa de
  // aperturas que necesita `usePickingOdoo`, que se monta justo después.
  const [adelantos, setAdelantos]         = useState<TiendaAdelanto[]>([]);
  // [APERTURA] `cod` → el día de Odoo del que vienen SUS movimientos. Solo las tiendas de apertura
  // están acá; para el resto el mapa no las tiene y se les pide hoy. Ver `consultasPorDia.ts`.
  const aperturasPorCod = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of adelantos) {
      const dia = String(a.dia_movimientos ?? '').trim();
      if (dia) m.set(String(a.store_cod ?? '').toUpperCase(), dia);
    }
    return m;
  }, [adelantos]);

  const {
    hasOdoo, odooDesactivado, opsMap, loadingCods, errorCods, lastRefresh, refreshingId,
    fetchBatchOps, fetchOpsForStore, refreshOp,
  } = usePickingOdoo({ selectedCods, initialOpsMap: session.opsMap ?? {}, aperturas: aperturasPorCod });
  const [calStores, setCalStores]         = useState<TodayStore[]>([]);
  const [adelantoDialogOpen, setAdelantoDialogOpen] = useState(false);
  const [storesLoading, setStoresLoading] = useState(false);
  // Nombres de tiendas desde Supabase — sobreescriben el hardcoded TIENDAS_INICIAL
  const [tiendaOverrides, setTiendaOverrides] = useState<Record<string, string>>({});
  // Tipo/dirección/zona desde Supabase — para el badge de tipo de tienda (Mall/Strip/…) del header.
  const [tiendaTipoInfo, setTiendaTipoInfo] = useState<Record<string, { tipo: string; d: string; z: string }>>({});

  const [sectionFilterGuardado, setSectionFilter] = useLocalStorage<SectionFilter>(SECTION_FILTER_KEY, 'all');
  // El filtro que APLICA en esta pestaña (ver seccionEfectiva). El guardado no se reinicia al cambiar
  // de pestaña: un "Chocolates" guardado mandaba dentro de Congelados — contaba las cajas en 0, la
  // impresión salía vacía y una caja agregada con el + se grababa con section='chocolates'.
  const sectionFilter = seccionEfectiva(sectionFilterGuardado, esTabCongelados);
  // El calendario de la pestaña Calendario tiene su propio selector. Antes seguía al chip
  // "Congelados" de Seco, que ya no existe (Congelados tiene su pestaña).
  const [calFuente, setCalFuente] = useLocalStorage<'despacho' | 'congelados'>('picking_cal_fuente', 'despacho');
  const [colsPerRow, setColsPerRow]       = useLocalStorage<number>(COLS_PER_ROW_KEY, 3);


  const [pickerDisplayNames, setPickerDisplayNames] = useState<Record<string, string>>(() => {
    const fromSession = session.pickerDisplayNames;
    if (fromSession && Object.keys(fromSession).length > 0) return fromSession;
    if (typeof window === 'undefined') return {};
    return parseSavedNames(localStorage.getItem(SAVED_NAMES_KEY));
  });
  // El nombre de cada TANDA de un encargado, con clave `${stateKey}|${tanda}`. Manda sobre el de la
  // tarjeta: cuando la cuenta tuvo varias tandas en la tienda, cada una lleva el suyo (65POF, 10/12:
  // Demian Sierra en Aseo 2 y Javiera Gonzalez en Hogar 1). Ver `planilla/nombrePorTanda.ts`.
  const [nombresDeTanda, setNombresDeTanda] = useState<Record<string, string>>({});
  // Para `renamePickerSlots`, que no se rearma con cada tecla.
  const nombresDeTandaRef = useRef(nombresDeTanda);
  useEffect(() => { nombresDeTandaRef.current = nombresDeTanda; }, [nombresDeTanda]);
  const [palletSlots, setPalletSlots] = useState<PalletSlot[]>([]);
  // Números que Bodega ya dio a sus slots (pallet web, adquisiciones), por tienda::tipo. Picking no
  // muestra esos slots, pero sus números están tomados: sin esto, 06MQH (12/10/2026) imprimió una
  // etiqueta con el mismo código de barras que un pallet web.
  const [seqsBodega, setSeqsBodega] = useState<Record<string, number[]>>({});
  const palletSlotsRef = useRef<PalletSlot[]>([]);
  palletSlotsRef.current = palletSlots;
  const pendingDeleteIds = useRef<Set<number>>(new Set());
  // Decreasing counter for optimistic (temp) slot IDs — negative to never collide with real DB ids
  const tempIdRef = useRef(-1);
  // Altas en viaje que alguien ya quitó con el «−»: al volver, se borra la unidad real en vez de
  // mostrarla. Ver `quitarUnidad.ts`.
  const cancelarAltas = useRef<Set<number>>(new Set());
  // Unidades agregadas sin señal: se quedan en pantalla (id provisorio → clientOpId de la cola)
  // hasta que la cola las mande. Antes desaparecían al instante y el contador volvía atrás, así
  // que lo natural era tocar «+» de nuevo y terminar con dos.
  const encoladas = useRef<Map<number, string>>(new Map());

  // Derived: count per (state_key, tipo) — feeds the 3 independent counters
  // Las unidades del LADO de esta pestaña: en Congelados, las cajas; en Seco, el resto. La tarjeta es
  // una por tienda y cuenta (`state_key`), y una cuenta puede hacer los dos lados en la misma tienda
  // («Movimiento interno», 22-23/12/2026): sin este corte, cada pestaña contaba, numeraba, imprimía y
  // renombraba también las unidades de la otra. La NUMERACIÓN no se corta: es por tienda y tipo, y
  // sigue saliendo de todas (`palletNumsBySlotId`). Ver `ladoDeUnidad.ts`.
  const slotsDeLaPestana = useMemo(
    () => palletSlots.filter(s => esDeLaPestana(s, esTabCongelados)), [palletSlots, esTabCongelados]);

  const palletsByTipoAndStateKey = useMemo(() => {
    const result: Record<string, Record<string, number>> = {};
    for (const s of slotsDeLaPestana) {
      // Por CLAVE (`CH:negra` / `CH:carton` / el tipo pelado): dos botones escriben el mismo tipo
      // 'CH', así que contar por tipo les daría a los dos el mismo número.
      const t = claveUnidad(s.tipo || 'P', s.subtipo);
      if (!result[s.state_key]) result[s.state_key] = {};
      result[s.state_key][t] = (result[s.state_key][t] ?? 0) + 1;
    }
    return result;
  }, [slotsDeLaPestana]);

  // Derived: pallet_num for each slot = its rank (1-based) within (store_cod, tipo) independently.
  // P slots count P-1, P-2...; C slots count C-1, C-2...; B slots count B-1, B-2...
  // Excluye el bucket "Sin asignar" (nunca se imprime) para no correr la numeración de los CH
  // reales (P6), y ordena por created_at+id de forma determinista (P7). Lógica en computePalletNums.
  const palletNumsBySlotId = useMemo(() => computePalletNums(palletSlots, seqsBodega), [palletSlots, seqsBodega]);

  // Derived: sorted list of pallet numbers per state_key
  const assignedNumsByStateKey = useMemo(() => {
    const result: Record<string, number[]> = {};
    for (const s of slotsDeLaPestana) {
      const num = palletNumsBySlotId[s.id];
      if (num !== undefined) {
        if (!result[s.state_key]) result[s.state_key] = [];
        result[s.state_key].push(num);
      }
    }
    for (const key of Object.keys(result)) result[key].sort((a, b) => a - b);
    return result;
  }, [slotsDeLaPestana, palletNumsBySlotId]);

  // Slots per state_key sorted by pallet number (same order as assignedNumsByStateKey)
  const slotsByStateKey = useMemo(() => {
    const result: Record<string, PalletSlot[]> = {};
    for (const s of slotsDeLaPestana) {
      if (!result[s.state_key]) result[s.state_key] = [];
      result[s.state_key].push(s);
    }
    for (const key of Object.keys(result)) {
      result[key].sort((a, b) => (palletNumsBySlotId[a.id] ?? 0) - (palletNumsBySlotId[b.id] ?? 0));
    }
    return result;
  }, [slotsDeLaPestana, palletNumsBySlotId]);

  const [labelConfig, setLabelConfig]     = useLocalStorage<LabelConfig>(LABEL_CONFIG_KEY, DEFAULT_LABEL_CONFIG);
  const [canonicalNames, setCanonicalNames] = useLocalStorage<Record<string, string>>(CANONICAL_NAMES_KEY, {});
  // El nombre de la planilla del bono, por cuenta. No se guarda en el navegador: no se usa
  // para dibujar nada fuera de Configuración y lo que vale es lo que diga la base.
  const [nombresOlas, setNombresOlas] = useState<Record<string, string>>({});

  // ── Shared session state: picker names + types visible across all supervisor desktops ──
  const [sessionStateRows, setSessionStateRows] = useState<SessionStateRow[]>([]);
  const dirtyStateKeys  = useRef<Set<string>>(new Set());
  const upsertTimers    = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // Con la traza del nombre —quién lo cambió y desde dónde, paso 3c— si la base ya la tiene. Si no
  // (sql/2026-12-02_nombre_quien_y_donde.sql sin correr), la primera lectura falla: se recuerda y se
  // lee como antes. Sin este respaldo Picking dejaría de recibir los nombres de los otros equipos.
  const sinTrazaRef = useRef(false);
  const loadSessionState = useCallback(async () => {
    try {
      const leer = (campos: string) => supabase
        .from('picking_session_state')
        .select(campos)
        .eq('date', todayISO())
        // El progreso de Odoo vive en la misma tabla y acá no se usa: es la mitad de las filas.
        .neq('tipo', 'odoo-progress');
      const BASICO = 'state_key, picker_label, tipo, updated_at';
      let { data, error } = await leer(sinTrazaRef.current ? BASICO : `${BASICO}, origen, cambiado_por`);
      if (error && !sinTrazaRef.current && faltaTrazaDelNombre(error.message)) {
        sinTrazaRef.current = true;
        ({ data, error } = await leer(BASICO));
      }
      if (data) setSessionStateRows(data as unknown as SessionStateRow[]);
    } catch { /* silent */ }
  }, []);

  useEffect(() => { void loadSessionState(); }, [loadSessionState]);
  // Debounce 1 s: upsertSessionState fires on every keystroke (500 ms debounced writes),
  // so the subscriber would reload on every character typed by any supervisor.
  useRealtimeRefresh('picking_session_state:tipo=neq.odoo-progress', loadSessionState, true, 15000, 1000);

  // La fila del nombre de cada tarjeta: de ahí sale «Cambiado en la Planilla a las 12:41» (paso 3c).
  const filaNombrePorClave = useMemo(() => {
    const m = new Map<string, SessionStateRow>();
    for (const r of sessionStateRows) {
      const { stateKey, tipo } = parseClaveSesion(r);
      if (tipo === TIPO_NOMBRE) m.set(stateKey, r);
    }
    return m;
  }, [sessionStateRows]);
  // Y la de cada tanda: «Aseo 2 cambiado en la Planilla a las 12:41».
  const filaNombrePorTanda = useMemo(() => {
    const m = new Map<string, SessionStateRow>();
    for (const r of sessionStateRows) {
      const { stateKey, tipo } = parseClaveSesion(r);
      const tanda = tandaDelTipo(tipo);
      if (tanda) m.set(`${stateKey}|${tanda}`, r);
    }
    return m;
  }, [sessionStateRows]);

  // Merge server state into local — skip keys actively being edited by this client
  // Only names son sincronizados cross-client; tipos son manejados localmente por cliente (date-scoped localStorage)
  // Filtra por tipo==='P' (el que ya usaba onNameChange para el nombre) para no mezclarse con
  // otros "usos" de esta misma tabla con el mismo state_key — ver pickerBatch (tipo='batch') abajo.
  useEffect(() => {
    if (!sessionStateRows.length) return;
    setPickerDisplayNames(prev => {
      const next = { ...prev };
      for (const r of sessionStateRows) {
        const { stateKey, tipo } = parseClaveSesion(r);
        if (tipo === TIPO_NOMBRE && !dirtyStateKeys.current.has(`${stateKey}::${TIPO_NOMBRE}`) && r.picker_label) next[stateKey] = r.picker_label;
      }
      return next;
    });
    // Los de cada tanda viajan igual, con su propio `tipo` (`P:<tanda>`).
    setNombresDeTanda(prev => {
      const next = { ...prev };
      for (const r of sessionStateRows) {
        const { stateKey, tipo } = parseClaveSesion(r);
        const tanda = tandaDelTipo(tipo);
        if (tanda && !dirtyStateKeys.current.has(`${stateKey}::${tipo}`) && r.picker_label) next[`${stateKey}|${tanda}`] = r.picker_label;
      }
      return next;
    });
  }, [sessionStateRows]);

  // Batch (Transferir Agrupación) manual — opcional, para encargados sin ese dato de Odoo
  // (típicamente los manuales). Mismo mecanismo que el nombre (picking_session_state), con un
  // tipo distinto ('batch') para no pisarse con el nombre en el mismo state_key.
  const [pickerBatch, setPickerBatch] = useState<Record<string, string>>({});
  // Peso TOTAL de las cajas de un encargado, por tipo (CH, CC, CN), con clave `${stateKey}::${tipo}`.
  // `raw` es lo que se escribe (para no pelear con el cursor); `guardado` es el total que se repartió
  // y cuántas cajas había al pesar — si la cantidad cambia después, la tarjeta pide volver a pesar.
  // Viaja como el batch: `tipo` propio en picking_session_state (ver sessionStateKeys).
  const [pesoTotalRaw, setPesoTotalRaw]           = useState<Record<string, string>>({});
  const [pesoTotalGuardado, setPesoTotalGuardado] = useState<Record<string, PesoTotalGuardado>>({});
  const pesoTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  useEffect(() => {
    if (!sessionStateRows.length) return;
    setPickerBatch(prev => {
      const next = { ...prev };
      for (const r of sessionStateRows) {
        // `parseClaveSesion` le quita el sufijo, y de paso sigue entendiendo las filas guardadas
        // ANTES de este arreglo (clave pelada con tipo='batch'): así no se pierde lo ya cargado.
        const { stateKey, tipo } = parseClaveSesion(r);
        if (tipo === 'batch' && !dirtyStateKeys.current.has(`${stateKey}::batch`)) next[stateKey] = r.picker_label ?? '';
      }
      return next;
    });
    // El peso total de las cajas viaja igual que el batch, con su propio `tipo` por clase de caja.
    const guardados: Record<string, PesoTotalGuardado> = {};
    for (const r of sessionStateRows) {
      const { stateKey, tipo } = parseClaveSesion(r);
      const m = /^peso-total-(CH|CC|CN)$/.exec(tipo);
      if (!m || dirtyStateKeys.current.has(`${stateKey}::${tipo}`)) continue;
      const g = leerPesoTotal(r.picker_label);
      if (g) guardados[`${stateKey}::${m[1]}`] = g;
    }
    if (Object.keys(guardados).length) {
      setPesoTotalGuardado(prev => ({ ...prev, ...guardados }));
      setPesoTotalRaw(prev => {
        const next = { ...prev };
        for (const [k, g] of Object.entries(guardados)) next[k] = String(g.total).replace('.', ',');
        return next;
      });
    }
  }, [sessionStateRows]);

  // Debounced upsert — waits 500ms of inactivity before writing to server
  // dirtyKey incluye el `tipo` — nombre y batch comparten state_key pero son ediciones
  // independientes; sin esto, tipear el batch bloqueaba (por "dirty") la sync del nombre y
  // viceversa.
  const upsertSessionState = useCallback((stateKey: string, pickerLabel: string, tipo: string) => {
    const dirtyKey = `${stateKey}::${tipo}`;
    dirtyStateKeys.current.add(dirtyKey);
    clearTimeout(upsertTimers.current[dirtyKey]);
    upsertTimers.current[dirtyKey] = setTimeout(() => {
      void pickingFetch('/api/picking-session-state', {
        method: 'POST',
        // La clave lleva el tipo. La PK de la tabla es (state_key, date) SIN tipo, así que sin
        // esto el batch y el nombre compiten por la misma fila y el último gana: guardar el
        // batch borraba el nombre del encargado. El nombre conserva su clave pelada para no
        // mover las cientos de filas que ya existen (ver sessionStateKeys.ts).
        // El nombre dice que lo cambió Picking: la Planilla también lo escribe desde el paso 3c, y
        // cada lado avisa cuando lo cambió el otro.
        body: JSON.stringify({ state_key: claveSesion(stateKey, tipo), date: todayISO(), picker_label: pickerLabel, tipo,
                               ...(esTipoDeNombre(tipo) ? { origen: 'picking' } : {}) }),
      })
        // Antes no miraba la respuesta: sin red la promesa fallaba, la clave quedaba «sucia» para
        // siempre y ese encargado dejaba de recibir lo que escribían los otros equipos. Y un error
        // del servidor pasaba callado: el nombre o el batch parecían guardados y no lo estaban.
        .then(res => { if (!res.ok) showToast('⚠ No se pudo guardar el nombre/batch/peso — vuelve a escribirlo', '#D97706'); })
        .catch(() => showToast('⚠ Sin conexión: el nombre/batch/peso no se guardó en el servidor', '#D97706'))
        .finally(() => { dirtyStateKeys.current.delete(dirtyKey); });
    }, 500);
  }, [pickingFetch, showToast]);

  // Setea el batch manual de un encargado y lo persiste — mismo patrón que onNameChange.
  // Solo dígitos: se guarda el número crudo, el formato "BATCH/N" se aplica al mostrarlo.
  const setPickerBatchValue = useCallback((stateKey: string, raw: string) => {
    const num = raw.replace(/\D/g, '');
    setPickerBatch(prev => ({ ...prev, [stateKey]: num }));
    upsertSessionState(stateKey, num, 'batch');
  }, [upsertSessionState]);

  // Los slots del grupo al momento de repartir (el reparto corre en un timer: no puede leer una foto vieja).
  const slotsByStateKeyRef = useRef(slotsByStateKey);
  useEffect(() => { slotsByStateKeyRef.current = slotsByStateKey; }, [slotsByStateKey]);

  /**
   * Peso TOTAL de las cajas de un tipo (todas juntas en la balanza), repartido entre ellas.
   *
   * En el andén se suben todas las cajas juntas; antes había que pesar cada chocolate por separado
   * (#458) y las cajas de congelado no tenían dónde anotarse. El total se reparte con `repartirPeso`,
   * que hace que la suma dé exacto lo que marcó la balanza — lo que importa aguas abajo.
   *
   * Se aplica a las cajas YA creadas del grupo, y espera 700 ms de quietud: escribir "180" pasa por
   * "1" y "18", y sin la espera se reescribirían todas las cajas en cada tecla (y Bodega vería el
   * peso bailar por realtime). Se guarda junto con cuántas cajas había, para detectar si cambia.
   */
  const setPesoTotalValue = useCallback((stateKey: string, tipo: TipoCaja, raw: string) => {
    const limpio = raw.replace(/[^\d.,]/g, '').slice(0, 8);
    const k = `${stateKey}::${tipo}`;
    setPesoTotalRaw(prev => ({ ...prev, [k]: limpio }));
    clearTimeout(pesoTimers.current[k]);
    pesoTimers.current[k] = setTimeout(() => {
      const cajas = (slotsByStateKeyRef.current[stateKey] ?? []).filter(sl => (sl.tipo || 'P') === tipo && sl.id > 0);
      const v = pesoTotalValido(limpio, cajas.length, tipo);
      if (!v.ok) return;   // el error se ve en la tarjeta; no se escribe nada
      const guardado = { total: v.total, n: cajas.length };
      setPesoTotalGuardado(prev => ({ ...prev, [k]: guardado }));
      upsertSessionState(stateKey, serializarPesoTotal(guardado), `peso-total-${tipo}`);
      const partes = repartirPeso(v.total, cajas.length);
      // Las medidas fijas son de la CAJA NEGRA. La de cartón varía de tamaño, así que no se le
      // escribe ninguna — inventarlas sería peor que no tenerlas. Las de congelado, solo peso.
      // Caja por caja: antes se miraba solo la primera, y con negras y de cartón mezcladas las de
      // cartón quedaban con las medidas de la negra.
      const extraDe = (sl: PalletSlot) => {
        const dims = tipo === 'CH' ? medidasDeCaja(subtipoDeCaja(sl.subtipo)) : null;
        return dims ? { ...dims, peso_v: pesoVolumetrico(dims.alto, dims.largo, dims.ancho) } : {};
      };
      // Antes un error solo iba a la consola: la tarjeta mostraba el peso como guardado y Bodega
      // nunca lo veía. Ahora se avisa una vez.
      void Promise.all(cajas.map((sl, i) =>
        supabase.from('picking_pallets').update({ peso_kg: partes[i], ...extraDe(sl) }).eq('id', sl.id)
          .then(({ error }) => { if (error) console.error('[peso-total]', error.message); return !error; }, () => false),
      )).then(oks => {
        if (oks.some(ok => !ok)) showToast('⚠ El peso no llegó a todas las cajas — vuelve a escribirlo con conexión', '#D97706');
      });
    }, 700);
  }, [upsertSessionState, showToast]);

  // Al renombrar un picker, propaga el nombre a los slots YA creados de ese grupo. Su
  // picker_label queda congelado al crearse; sin esto, un equipo sin el nombre en sesión
  // imprimía el nombre viejo del slot (caso 39PSB: se imprimió "Fabian" tras renombrar a
  // "Zervens"). El UPDATE se propaga por realtime a los demás equipos.
  //
  // Por tanda (11/12/2026): con varias tandas, solo los pallets de la tanda elegida; para toda la
  // tarjeta, todos menos los de otra tanda que ya tiene su propio nombre (`palletsDelCambio`). El
  // filtro de la tanda va en la base, así alcanza también a los pallets de otro equipo que todavía
  // no llegaron acá.
  const renamePickerSlots = useCallback((stateKey: string, name: string,
    alcance: { tanda: string | null; soloTanda: boolean; congelados: boolean }) => {
    if (!name.trim()) return;
    let q = supabase.from('picking_pallets')
      .update({ picker_label: name })
      .eq('date', todayISO())
      .eq('state_key', stateKey)
      .eq('is_active', true);
    // Solo el lado de la pestaña: la misma tarjeta (tienda + cuenta) puede tener las cajas de
    // Congelados de una persona y los pallets de Seco de otra. Ver `ladoDeUnidad.ts`.
    q = alcance.congelados ? q.in('tipo', ['CC', 'CN']) : q.or('tipo.is.null,tipo.not.in.(CC,CN)');
    if (alcance.soloTanda && alcance.tanda) {
      q = q.eq('batch', alcance.tanda);
    } else {
      const slots = (slotsByStateKeyRef.current[stateKey] ?? []).filter(s => s.id > 0);
      const propios = new Map(Object.entries(nombresDeTandaRef.current)
        .filter(([k, v]) => k.startsWith(`${stateKey}|`) && v.trim())
        .map(([k, v]) => [k.slice(stateKey.length + 1), v]));
      const renombrar = new Set(palletsDelCambio(slots, { nombre: name, tanda: alcance.tanda, soloTanda: false }, propios));
      const saltar = slots.filter(s => !renombrar.has(s.id)).map(s => s.id);
      if (saltar.length) q = q.not('id', 'in', `(${saltar.join(',')})`);
    }
    q.then(({ error }) => { if (error) console.error('[picking rename slots]', error.message); });
  }, []);

  const [printOnlyStore, setPrintOnlyStore]       = useState<string | null>(null);
  const [printOnlyStateKey, setPrintOnlyStateKey] = useState<string | null>(null);
  // Sección a imprimir cuando se imprime UNA card estando en un filtro de sección: limita las
  // etiquetas a los pallets de esa sección (consistente con el contador de la card). null = todo.
  const [printOnlySection, setPrintOnlySection]   = useState<Seccion | null>(null);
  const [doPrint, setDoPrint]                     = useState(false);
  // La selección viaja como IDS de pallet. Antes eran números de pallet sueltos, y como cada tipo
  // numera por separado, P1 y B1 comparten el 1: seleccionar B1 imprimía también P1.
  const [selectionPrint, setSelectionPrint]       = useState<{ stateKey: string; slotIds: Set<number> } | null>(null);
  // Pallets que YA estaban impresos al hacer clic en imprimir: sus etiquetas salen marcadas COPIA.
  // Es una foto tomada ANTES de asignar códigos (ver slotsYaImpresos): si se mirara al dibujar, una
  // primera impresión podría salir como copia.
  const [slotsCopia, setSlotsCopia]               = useState<Set<number>>(() => new Set());
  const [mounted, setMounted]                     = useState(false);

  // De qué día es cada lectura de hoy y si llegó, para que Actividad e Historial no digan «cero» mientras carga, si
  // falló, ni con las filas de ayer. Cada una lo anota al terminar. Ver `seguimiento/diaMirado.ts`.
  const [lecturas, setLecturas] = useState<LecturasDeHoy>({});
  const lecturasRef = useRef(lecturas);
  lecturasRef.current = lecturas;
  const anotar = useCallback((cual: LecturaDeHoy, dia: string, ok: boolean): boolean => {
    setLecturas(l => anotarLectura(l, cual, dia, ok));
    return ok;
  }, []);

  // Cross-desktop print visibility — single source of truth for both printedKeys and HistorialTab
  const [printRecords, setPrintRecords] = useState<PrintRecord[]>([]);
  const printedKeys       = useMemo(() => new Set(printRecords.map(r => r.state_key)), [printRecords]);
  // Map state_key → last PrintRecord — para mostrar advertencia "ya impreso por X" en cada card
  const printRecordByKey  = useMemo(() => new Map(printRecords.map(r => [r.state_key, r])), [printRecords]);
  // Ref que guarda la promesa de recordPrints en vuelo — el efecto doPrint la espera antes de llamar window.print()
  const pendingPrintRef   = useRef<Promise<number> | null>(null);

  // ── Supervisor presence — quién más está activo y qué está imprimiendo ──────
  const [otherSupervisors, setOtherSupervisors] = useState<Record<string, SupervisorPresence>>({});
  const presenceRef  = useRef<SupervisorPresence>({ name: '', userId: '', recentPrints: [], lastActive: '' });
  const channelRef   = useRef<ReturnType<typeof supabase.channel> | null>(null);
  useEffect(() => {
    if (!profile?.id) return;
    const myId  = profile.id;
    const myName = profile.full_name ?? 'Supervisor';
    presenceRef.current = { name: myName, userId: myId, recentPrints: [], lastActive: new Date().toISOString() };

    const ch = supabase.channel(`picking-supervisors-${todayISO()}`, {
      config: { presence: { key: myId } },
    });

    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState<SupervisorPresence>();
      const others: Record<string, SupervisorPresence> = {};
      for (const [uid, metas] of Object.entries(state)) {
        if (uid === myId) continue;
        const meta = (metas as SupervisorPresence[])[0];
        if (meta) others[uid] = meta;
      }
      setOtherSupervisors(others);
    });

    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await ch.track(presenceRef.current);
      }
    });

    channelRef.current = ch;
    return () => { void supabase.removeChannel(ch); channelRef.current = null; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  // Se baja el día entero una vez y después solo lo nuevo: estas tablas no se borran nunca, y una
  // reimpresión mueve `printed_at` a la hora actual. Bajarlas enteras cada minuto en cada equipo era
  // de lo que más tráfico gastaba (21/12/2026: 180 KB por vuelta). Ver `sumarNovedades`.
  const ultimaImpresionRef = useRef<{ dia: string; hasta: string } | null>(null);
  const loadPrintRecords = useCallback(async (): Promise<boolean> => {
    const dia = todayISO();
    try {
      const desde = ultimaImpresionRef.current?.dia === dia ? ultimaImpresionRef.current.hasta : null;
      let consulta = supabase
        .from('picking_prints')
        .select('state_key, printed_at, picker_label, pallets, tipo, printed_by_name, print_count, batch')
        .eq('date', dia);
      if (desde) consulta = consulta.gte('printed_at', unPocoAntes(desde));
      const { data } = await consulta.order('printed_at', { ascending: true });
      if (!data) return anotar('impresiones', dia, false);
      if (dia !== todayISO()) return false; // pasó la medianoche mientras venía: son las de ayer
      const filas = data as PrintRecord[];
      setPrintRecords(prev => (desde ? sumarNovedades(prev, filas, f => f.state_key, f => f.printed_at) : filas));
      const ultima = filas[filas.length - 1]?.printed_at;
      if (ultima) ultimaImpresionRef.current = { dia, hasta: ultima };
      else if (!desde) ultimaImpresionRef.current = null;
      return anotar('impresiones', dia, true);
    } catch { return anotar('impresiones', dia, false); }
  }, [anotar]);

  useEffect(() => { void loadPrintRecords(); }, [loadPrintRecords]);
  useEffect(() => { setMounted(true); }, []);

  // ── Name change history ────────────────────────────────────────────────────
  const [nameChanges, setNameChanges] = useState<PickerNameChange[]>([]);

  const loadNameChanges = useCallback(async (): Promise<boolean> => {
    const date = todayISO();
    try {
      const { data } = await supabase
        .from('picker_name_changes')
        .select('id, picker_key, old_name, new_name, changed_by_name, changed_at')
        // Límites del día en Chile, no UTC (ver limitesDiaChile).
        .gte('changed_at', limitesDiaChile(date).desde)
        .lt('changed_at', limitesDiaChile(date).hasta)
        .order('changed_at', { ascending: false });
      if (!data) return anotar('nombres', date, false);
      if (date !== todayISO()) return false;
      setNameChanges(data as PickerNameChange[]);
      return anotar('nombres', date, true);
    } catch { return anotar('nombres', date, false); }
  }, [anotar]);

  useEffect(() => { void loadNameChanges(); }, [loadNameChanges]);

  // ── Auditoría de altas/bajas de pallets (crear / eliminar) ──────────────────
  const [pickingEventos, setPickingEventos] = useState<PickingEvento[]>([]);

  const ultimoEventoRef = useRef<{ dia: string; hasta: string } | null>(null);
  const loadEventos = useCallback(async (): Promise<boolean> => {
    const dia = todayISO();
    try {
      const desde = ultimoEventoRef.current?.dia === dia ? ultimoEventoRef.current.hasta : null;
      let consulta = supabase
        .from('picking_eventos')
        .select('id, date, event_type, pallet_id, state_key, store_cod, tipo, picker_label, actor_name, created_at')
        .eq('date', dia);
      if (desde) consulta = consulta.gte('created_at', unPocoAntes(desde));
      const { data } = await consulta.order('created_at', { ascending: true });
      if (!data) return anotar('eventos', dia, false);
      if (dia !== todayISO()) return false;
      const filas = data as PickingEvento[];
      setPickingEventos(prev => (desde ? sumarNovedades(prev, filas, f => f.id, f => f.created_at) : filas));
      const ultimo = filas[filas.length - 1]?.created_at;
      if (ultimo) ultimoEventoRef.current = { dia, hasta: ultimo };
      else if (!desde) ultimoEventoRef.current = null;
      return anotar('eventos', dia, true);
    } catch { return anotar('eventos', dia, false); }
  }, [anotar]);

  useEffect(() => { void loadEventos(); }, [loadEventos]);

  // Single channel for prints, name changes and pallet audit — reduces WebSocket channels.
  // A change on any is infrequent enough that reloading all callbacks is acceptable.
  useRealtimeRefresh('picking_prints,picker_name_changes,picking_eventos', useCallback(() => {
    void loadPrintRecords();
    void loadNameChanges();
    void loadEventos();
  }, [loadPrintRecords, loadNameChanges, loadEventos]));

  // ── Pallet slots: DB-backed, real-time ──────────────────────────────────────
  // Uses the browser Supabase client directly to avoid the Next.js API round-trip on
  // every realtime-triggered reload. RLS on picking_pallets allows all authenticated users.
  const slotsDeBodegaRef = useRef<Map<number, number | null>>(new Map());
  const loadPalletSlots = useCallback(async (): Promise<boolean> => {
    const dia = todayISO();
    try {
      const { data } = await supabase
        .from('picking_pallets')
        .select('id, store_cod, state_key, picker_label, tipo, subtipo, contenido, section, refs, batch, created_at, seq, canonical_id, peso_kg, alto, largo, ancho, peso_v')
        .eq('date', dia)
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true });
      if (!data) return anotar('pallets', dia, false);
      if (dia !== todayISO()) return false;
      // Excluir IDs creados desde Bodega (origen "<cod>__bodega") — solo viven en Bodega/Enrutador/Seguimiento.
      // Sus números sí se guardan: están tomados y Picking no puede repetirlos.
      const slots: PalletSlot[] = [];
      const deBodega: Record<string, number[]> = {};
      const idsDeBodega = new Map<number, number | null>();
      for (const s of data as PalletSlot[]) {
        if (!esSlotDeBodega(s)) { slots.push(s); continue; }
        idsDeBodega.set(s.id, s.peso_kg ?? null);
        if (s.seq != null) (deBodega[claveNumeracion(s.store_cod, s.tipo)] ??= []).push(s.seq);
      }
      setSeqsBodega(deBodega);
      slotsDeBodegaRef.current = idsDeBodega;
      // Una recarga mientras algo viaja no puede deshacerlo en pantalla: la unidad que se está
      // quitando no vuelve (si volvía, el siguiente «−» se llevaba OTRA), y la provisoria que
      // todavía no tiene respuesta sigue contando (si se iba, invitaba a apretar «+» de nuevo).
      setPalletSlots(prev => [
        ...slots.filter(s => !pendingDeleteIds.current.has(s.id)),
        ...prev.filter(s => s.id < 0 && (encoladas.current.has(s.id) || !cancelarAltas.current.has(s.id))),
      ]);
      return anotar('pallets', dia, true);
    } catch { return anotar('pallets', dia, false); }
  }, [anotar]);

  // «Actualizar» y «Reintentar» de Actividad e Historial: las impresiones siempre (son pocas filas nuevas), y de lo
  // demás solo lo que falló, porque los pallets son ~150 KB y ya se mantienen solos.
  const recargarHoy = useCallback(async (): Promise<boolean> => {
    const dia = todayISO();
    const mal = (cual: LecturaDeHoy) => fallo(lecturasRef.current, cual, dia);
    const pedidos = [loadPrintRecords(), mal('eventos') && loadEventos(), mal('pallets') && loadPalletSlots(),
                     mal('nombres') && loadNameChanges()].filter(p => p !== false);
    setLecturas(reintentando);
    return (await Promise.all(pedidos)).every(Boolean);
  }, [loadPrintRecords, loadEventos, loadPalletSlots, loadNameChanges]);

  // Después de cada vuelta de la cola: lo que ya salió deja de ser provisorio y se recarga lo real.
  useEffect(() => {
    if (vueltasCola === 0) return;
    let vivo = true;
    void (async () => {
      const siguen = await altasEnCola().catch(() => null);
      if (!vivo || !siguen) return;
      void contarPendientesPicking().then(n => { if (vivo) setPendientesCola(n); }).catch(() => {});
      const salieron = new Set<number>();
      for (const [id, op] of encoladas.current) if (!siguen.has(op)) { encoladas.current.delete(id); salieron.add(id); }
      if (salieron.size === 0) return;
      setPalletSlots(prev => prev.filter(s => !salieron.has(s.id)));
      void loadPalletSlots();
    })();
    return () => { vivo = false; };
  }, [vueltasCola, loadPalletSlots]);

  useEffect(() => { void loadPalletSlots(); }, [loadPalletSlots]);
  // Al abrir, lo que quedó en la cola de este equipo vuelve a la pantalla como provisorio. Las
  // unidades encoladas vivían solo en memoria: tras recargar seguían en la cola pero no se veían, el
  // contador bajaba (invitando a un «+» de más) y el «−» no podía cancelarlas. La vuelta de la cola
  // las suelta cuando salen, igual que a las de antes de recargar.
  useEffect(() => {
    let vivo = true;
    void loadPickingQueue().then(items => {
      if (!vivo) return;
      const hoy = todayISO();
      const nuevas: PalletSlot[] = [];
      for (const it of items) {
        const op = it.payload;
        if (op.op !== 'add' || it.bloqueado || op.date !== hoy) continue;
        if ([...encoladas.current.values()].includes(it.clientOpId)) continue;
        const tempId = tempIdRef.current--;
        encoladas.current.set(tempId, it.clientOpId);
        nuevas.push({
          id: tempId, store_cod: op.storeCod, state_key: op.stateKey, picker_label: op.pickerLabel,
          tipo: op.tipo, subtipo: op.subtipo ?? null, contenido: op.contenido, section: op.section ?? null,
          refs: op.refs, batch: op.batch ?? '', created_at: new Date(it.createdAt).toISOString(),
          ...(op.medidas ?? {}),
        } as PalletSlot);
      }
      if (nuevas.length) setPalletSlots(prev => [...prev, ...nuevas]);
    }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  // Polling fallback: si algún evento de INSERT fue perdido por el WebSocket
  // (corte breve, throttle de Supabase), el ciclo de 60 s lo recupera.
  useEffect(() => {
    // Primero se pregunta barato (id y peso, ~8 KB) y se baja todo (~150 KB) solo si algo no calza
    // con lo que hay en pantalla. Cada cinco vueltas, completo igual: un cambio de número o de
    // referencia que se perdió no se ve en esa pregunta.
    let vuelta = 0;
    const revisar = async () => {
      if (!pestanaALaVista()) return;
      vuelta += 1;
      if (tocaCompleta(vuelta, 5)) { await loadPalletSlots(); return; }
      const { data, error } = await supabase
        .from('picking_pallets')
        .select('id, peso_kg')
        .eq('date', todayISO())
        .eq('is_active', true);
      if (error || !data) return;
      const local = new Map(slotsDeBodegaRef.current);
      for (const s of palletSlotsRef.current) if (s.id > 0) local.set(s.id, s.peso_kg ?? null);
      if (!mismosPallets(local, data)) await loadPalletSlots();
    };
    const siSeVe = () => { void revisar().catch(() => {}); };
    const id = setInterval(siSeVe, 60_000);
    document.addEventListener('visibilitychange', siSeVe);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', siSeVe); };
  }, [loadPalletSlots]);
  // Incremental realtime: apply INSERT/UPDATE/DELETE deltas directly to local state
  // instead of doing a full DB reload on every event. Eliminates the query storm where
  // N supervisors each reload the full table on every change.
  // onReconnect = loadPalletSlots ensures a full reload if the WebSocket was disconnected
  // (catching any events missed during the gap).
  useEffect(() => {
    const unsub = subscribeToPickingPallets(
      ({ eventType, new: newRow, old: oldRow }) => {
        // Extract only the PalletSlot fields we care about from the full payload row
        const toSlot = (r: Record<string, unknown>): PalletSlot => ({
          id:           r.id as number,
          store_cod:    r.store_cod as string,
          state_key:    r.state_key as string,
          picker_label: (r.picker_label as string) ?? '',
          tipo:         (r.tipo as string) ?? 'P',
          // Sin estos tres, cualquier evento (un peso, el código al imprimir) dejaba el slot local sin
          // su caja (una de cartón pasaba a contarse como negra) y sin su código: el aviso de
          // «esto ya se imprimió» no aparecía hasta la recarga completa de cada minuto.
          subtipo:      (r.subtipo as string | null) ?? null,
          seq:          (r.seq as number | null) ?? null,
          canonical_id: (r.canonical_id as string | null) ?? null,
          contenido:    (r.contenido as string) ?? 'hogar',
          section:      (r.section as string | null) ?? null,
          refs:         (r.refs as string) ?? '',
          batch:        (r.batch as string) ?? '',
          created_at:   r.created_at as string,
          // Sin estas cinco, el evento de Realtime PISABA el peso recién guardado con undefined:
          // el slot local volvía a quedar sin pesar hasta la próxima recarga completa.
          peso_kg:      (r.peso_kg as number | null) ?? null,
          alto:         (r.alto as number | null) ?? null,
          largo:        (r.largo as number | null) ?? null,
          ancho:        (r.ancho as number | null) ?? null,
          peso_v:       (r.peso_v as number | null) ?? null,
        });

        if (eventType === 'INSERT') {
          const isActive   = (newRow as { is_active?: boolean }).is_active;
          const stateKey   = (newRow as { state_key?: string }).state_key ?? '';
          const pickerLbl  = (newRow as { picker_label?: string }).picker_label ?? '';
          const isBodega   = esSlotDeBodega({ state_key: stateKey, picker_label: pickerLbl });
          // Uno nuevo de Bodega no se muestra, pero su número queda tomado: recargar para verlo.
          if (isActive !== false && isBodega) void loadPalletSlots();
          if (isActive !== false && !isBodega) {
            const slot = toSlot(newRow as Record<string, unknown>);
            setPalletSlots(prev =>
              prev.some(s => s.id === slot.id) ? prev : [...prev, slot]
            );
          }
        } else if (eventType === 'UPDATE') {
          const row = newRow as Record<string, unknown> & { is_active?: boolean };
          const id  = row.id as number;
          if (!row.is_active) {
            // Slot deactivated (e.g. combine operation) — remove from visible state
            setPalletSlots(prev => prev.filter(s => s.id !== id));
          } else {
            setPalletSlots(prev =>
              prev.map(s => s.id !== id ? s : toSlot(row))
            );
          }
        } else if (eventType === 'DELETE') {
          const id = (oldRow as { id?: number }).id;
          if (id !== undefined) setPalletSlots(prev => prev.filter(s => s.id !== id));
        }
      },
      loadPalletSlots, // full reload on WebSocket reconnect
    );
    return unsub;
  }, [loadPalletSlots]);

  const addPalletSlot = useCallback(async (stateKey: string, storeCod: string, pickerLabel: string, tipo: string, contenido = 'hogar', refs = '', section: string | null = null, medidas?: MedidasPallet, subtipo: string | null = null, batch = '') => {
    const date = todayISO();
    // Idempotencia: id de operación único por click. Si el POST se reintenta (red,
    // doble-click, replay de cola offline), el server deduplica por client_op_id.
    const clientOpId = crypto.randomUUID();
    const actorName = presenceRef.current.name;
    // Optimistic update: add a temp slot immediately so the counter in PickerGroupCard
    // reflects the in-flight add. This prevents the rapid-click race condition where
    // clicking + multiple times before the POST returns creates duplicate slots.
    const tempId = tempIdRef.current--;
    const tempSlot: PalletSlot = {
      id: tempId, store_cod: storeCod, state_key: stateKey,
      picker_label: pickerLabel, tipo, subtipo, contenido, section, refs, batch,
      created_at: new Date().toISOString(),
      ...(medidas ?? {}),
    };
    setPalletSlots(prev => [...prev, tempSlot]);
    // Sin señal (o con el servidor fallando) la unidad queda en pantalla como provisoria y viaja
    // por la cola. Las dos salidas antes se olvidaban de algo: una no llevaba el peso y ninguna la
    // caja del chocolate. Tampoco el batch (16/10/2026): la unidad llegaba con batch vacío.
    const encolarAlta = () => {
      encoladas.current.set(tempId, clientOpId);
      void enqueuePickingItem({ op: 'add', stateKey, storeCod, pickerLabel, tipo, subtipo, contenido, section, refs, batch, date, clientOpId, actorName, medidas });
    };
    try {
      const res = await pickingFetch('/api/picking-pallets', {
        method: 'POST',
        body: JSON.stringify({ date, store_cod: storeCod, state_key: stateKey, picker_label: pickerLabel, tipo, subtipo, contenido, section, refs, batch, actor_name: actorName, client_op_id: clientOpId, ...(medidas ?? {}) }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({})) as { error?: string };
        console.error('[picking] addPalletSlot error', res.status, err.error ?? '');
        // Ya la habían quitado: no hay nada que reintentar.
        if (cancelarAltas.current.delete(tempId)) { setPalletSlots(prev => prev.filter(s => s.id !== tempId)); return; }
        showToast('⚠ No se pudo agregar el pallet — se reintentará al reconectar', '#D97706');
        encolarAlta();
        return;
      }
      const json = await res.json() as { data?: PalletSlot };
      if (json.data && cancelarAltas.current.delete(tempId)) {
        // La quitaron mientras viajaba: se borra la real y no se muestra (ni aunque Realtime ya la
        // haya traído).
        const realId = json.data.id;
        pendingDeleteIds.current.add(realId);
        setPalletSlots(prev => prev.filter(s => s.id !== tempId && s.id !== realId));
        try {
          const del = await pickingFetch('/api/picking-pallets', {
            method: 'DELETE',
            body: JSON.stringify({ id: realId, actor_name: actorName }),
          });
          if (!del.ok) {
            setPalletSlots(prev => prev.some(s => s.id === realId) ? prev : [...prev, json.data!]);
            showToast('⚠ No se pudo quitar la unidad — revisa el contador', '#D97706');
          } else void loadEventos();
        } catch {
          setPalletSlots(prev => prev.some(s => s.id === realId) ? prev : [...prev, json.data!]);
          showToast('⚠ No se pudo quitar la unidad — revisa el contador', '#D97706');
        } finally {
          pendingDeleteIds.current.delete(realId);
        }
        return;
      }
      if (json.data) {
        // 4-case dedup: the incremental INSERT handler may have already added the real slot
        // (realtime via WebSocket arrives faster than the HTTP response).
        // Possible states: (A) only temp, (B) temp + real, (C) only real, (D) neither.
        setPalletSlots(prev => {
          const hasTemp = prev.some(s => s.id === tempId);
          const hasReal = prev.some(s => s.id === json.data!.id);
          if (hasTemp && hasReal) return prev.filter(s => s.id !== tempId); // (B) drop temp
          if (hasTemp)            return prev.map(s => s.id === tempId ? json.data! : s); // (A) swap
          if (!hasReal)           return [...prev, json.data!]; // (D) add real
          return prev;           // (C) real already there, nothing to do
        });
        pickingFetch('/api/despacho-picking', {
          method: 'POST',
          body: JSON.stringify({ slot_id: json.data.id, store_cod: storeCod, tipo, contenido, date }),
        }).catch(err => console.error('[picking] despacho-picking error', err));
        // Recargar mis propios eventos: así el usuario ve su propia alta en Actividad al
        // instante (la presencia solo se transmite a otros supervisores).
        void loadEventos();
      } else {
        setPalletSlots(prev => prev.filter(s => s.id !== tempId));
      }
    } catch (e) {
      console.error('[picking] addPalletSlot network error', e);
      if (cancelarAltas.current.delete(tempId)) { setPalletSlots(prev => prev.filter(s => s.id !== tempId)); return; }
      showToast('⚠ Sin conexión — el pallet se agregará al reconectar', '#D97706');
      encolarAlta();
    }
  }, [pickingFetch, showToast, loadEventos]);

  // Modo manual: crea el PRIMER pallet (tipo P) de un encargado escrito a mano — mismo
  // addPalletSlot que ya usa el stepper +/-, así que no hace falta nada nuevo del lado del
  // servidor. En cuanto exista esta fila, `allGroups` levanta la tarjeta sola (ver arriba) y
  // de ahí en más el supervisor ajusta P/B/C/CH con el stepper normal de la card.
  const crearEncargadoManual = useCallback((cod: string) => {
    const nombre = manualName.trim();
    if (!nombre) return;
    const stateKey = `${cod}__${nombre.toLowerCase()}`;
    // Misma sección/contenido que ya deriva el stepper real (onTipoPalletsChange) a partir del
    // filtro activo — acá no hay categorías de Odoo de las que derivarlo, así que se elige a
    // mano: 'all' ("Todas") ⇒ sin sección (mixto — 'todas' significa "sin sección específica",
    // NO "una operación por cada sección"), o una de las 4 secciones reales.
    // BUG 7 corregido: antes 'all' caía en contenido='hogar' por defecto, así que
    // seccionDeSlot (sin `section`, cae al contenido) lo clasificaba como Hogar en vez de
    // dejarlo sin clasificar — 'mixto' no matchea ninguna sección en seccionDeContenido.
    // `manualTipo` es una CLAVE (puede traer la caja del chocolate): se parte antes de crear.
    const { tipo: tipoManual, subtipo: subManual } = partirClave(manualTipo);
    const { seccion, contenido } = seccionYContenidoManual(manualSeccion, tipoManual);
    // El batch del formulario va también en la primera unidad, no solo en la sesión.
    void addPalletSlot(stateKey, cod, nombre, tipoManual, contenido, '', seccion, undefined, subManual, normalizarBatch(manualBatch));
    // BUG 1/2 corregido: sin esto, el campo "Nombre del picker" del card recién creado
    // aparecía vacío (solo el placeholder mostraba el nombre) y la advertencia de fallback
    // salía de entrada aunque el encargado ya tuviera nombre real. Al sembrar el nombre acá
    // queda guardado desde el principio, igual que si alguien lo hubiera escrito a mano.
    setPickerDisplayNames(prev => ({ ...prev, [stateKey]: nombre }));
    upsertSessionState(stateKey, nombre, 'P');
    // El batch escrito en el formulario se guarda como si se hubiera tipeado en la card, así la
    // etiqueta sale con BATCH/N desde la primera impresión y no hay que volver a entrar a ponerlo.
    const batch = normalizarBatch(manualBatch);
    if (batch) setPickerBatchValue(stateKey, batch);
    setManualName('');
    setManualBatch('');
    setAddingManualCod(null);
  }, [manualName, manualSeccion, manualTipo, manualBatch, addPalletSlot, upsertSessionState, setPickerBatchValue]);

  // section: cuando hay filtro de sección activo, elimina un slot DE ESA sección (para que el
  // "−" del stepper baje el conteo de la sección visible, no cualquier pallet del picker).
  const removePalletSlot = useCallback(async (stateKey: string, tipo: string, section: Seccion | null = null, subtipo: string | null = null) => {
    // Read from ref (avoids stale closure) and skip pending deletes; filters by tipo for 3-counter accuracy
    const candidatas = palletSlotsRef.current
      .filter(s => s.state_key === stateKey && (s.tipo || 'P') === tipo
        && (section == null || seccionDeSlot(s) === section)
        // Con dos cajas bajo el mismo tipo CH, el "−" tiene que sacar una de LA CAJA que se está
        // descontando. Sin esto, bajar el contador de cartón podía borrar una caja negra.
        && (subtipo == null || subtipoDeCaja(s.subtipo) === subtipoDeCaja(subtipo))
        && !pendingDeleteIds.current.has(s.id) && !cancelarAltas.current.has(s.id));
    const quitar = unidadAQuitar(candidatas);
    if (quitar.tipo === 'nada') return;
    const enCola = quitar.tipo === 'cancelar-alta' ? encoladas.current.get(quitar.slot.id) : undefined;
    if (enCola !== undefined) {
      // Agregada sin señal y todavía sin enviar: quitarla es sacarla de la cola. Funciona sin red.
      const tempId = quitar.slot.id;
      encoladas.current.delete(tempId);
      setPalletSlots(prev => prev.filter(s => s.id !== tempId));
      const sacada = await sacarAltaDeLaCola(enCola).catch(() => false);
      // Ya había salido: la unidad es real y la trae la recarga. Se quita como cualquier otra.
      if (!sacada) { await loadPalletSlots(); showToast('Esa unidad ya se había enviado — vuelve a quitarla', '#D97706'); }
      else void contarPendientesPicking().then(setPendientesCola).catch(() => {});
      return;
    }
    if (quitar.tipo === 'cancelar-alta') {
      // Todavía viajando: se cancela acá y se borra al volver (ver addPalletSlot).
      cancelarAltas.current.add(quitar.slot.id);
      setPalletSlots(prev => prev.filter(s => s.id !== quitar.slot.id));
      return;
    }
    // Antes salía sin decir nada: el «−» parecía no responder.
    if (!isOnlineRef.current) { showToast('⚠ Sin conexión: no se puede quitar ahora', '#D97706'); return; }
    const slot = quitar.slot;
    pendingDeleteIds.current.add(slot.id);
    setPalletSlots(prev => prev.filter(s => s.id !== slot.id));
    try {
      const res = await pickingFetch('/api/picking-pallets', {
        method: 'DELETE',
        body: JSON.stringify({ id: slot.id, actor_name: presenceRef.current.name }),
      });
      if (res.status === 404) {
        // Ya la había quitado otro equipo: no se devuelve a la pantalla; la recarga muestra lo real.
        void loadPalletSlots();
        showToast('Esa unidad ya la había quitado otro equipo', '#D97706');
      } else if (!res.ok) {
        setPalletSlots(prev => [...prev, slot].sort((a, b) => a.id - b.id));
        // Bodega ya la pesó y guardó: desde acá no se borra (ver DELETE /api/picking-pallets).
        if (res.status === 409) showToast('⚠ Bodega ya registró esa unidad: si sobra, se elimina desde Bodega', '#D97706');
      }
      else void loadEventos(); // ver mi propia baja en Actividad al instante
    } catch {
      setPalletSlots(prev => [...prev, slot].sort((a, b) => a.id - b.id));
    } finally {
      pendingDeleteIds.current.delete(slot.id);
    }
  }, [loadEventos, loadPalletSlots, pickingFetch, showToast]);

  // sectionFilter y labelConfig persistidos automáticamente por useLocalStorage

  // ── Canonical names: shared across all supervisor desktops ────────────────────
  const loadCanonicalNames = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('picker_canonical_names')
        .select('key, display_name, nombre_olas')
        .order('key');
      if (!data?.length) return;
      const next: Record<string, string> = {};
      // `nombre_olas` va en su PROPIO mapa y no mezclado: son dos nombres distintos de la misma
      // persona —el de la aplicación y el que escribe la planilla del bono— y confundirlos es lo
      // que deja un bono en cero sin ningún error. Ver `ajustes/nombresDePicker.ts`.
      const olas: Record<string, string> = {};
      // Una fila con el nombre VACÍO es una pistola que existe y no usa nadie. Descartarla acá
      // la hacía desaparecer de Configuración y de Estadísticas al recargar, aunque la fila
      // estuviera en la base. Ver `ajustes/nombresDePicker.ts`.
      for (const r of data) {
        next[r.key] = r.display_name ?? '';
        olas[r.key] = r.nombre_olas ?? '';
      }
      setCanonicalNames(next);
      setNombresOlas(olas);
    } catch { /* silent */ }
  }, []);

  // Cargar canonical names una vez que el token esté disponible (profile cargado)
  useEffect(() => { if (profile) void loadCanonicalNames(); }, [loadCanonicalNames, profile]);
  // Cambian pocas veces al mes: cada 5 minutos alcanza.
  useRealtimeRefresh('picker_canonical_names', loadCanonicalNames, true, 75_000);

  // Cargar nombres de tiendas desde Supabase — mismo patrón que CalendarioColumnas.
  // Sobreescribe TIENDAS_INICIAL con los datos editados en /admin/tiendas.
  const loadTiendaOverrides = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('tiendas')
        .select('codigo, nombre, tipo, direccion, sector_comuna');
      if (!data) return;
      const overrides: Record<string, string> = {};
      const tipoInfo: Record<string, { tipo: string; d: string; z: string }> = {};
      for (const t of data) {
        if (t.codigo && t.nombre) overrides[t.codigo] = t.nombre;
        if (t.codigo) tipoInfo[t.codigo] = { tipo: t.tipo ?? '', d: t.direccion ?? '', z: t.sector_comuna ?? '' };
      }
      setTiendaOverrides(overrides);
      setTiendaTipoInfo(tipoInfo);
    } catch { /* silent */ }
  }, []);
  useEffect(() => { void loadTiendaOverrides(); }, [loadTiendaOverrides]);
  // tiendas is a static lookup table — no realtime subscription needed
  // (los nombres con override y la fusión con adelantos se resuelven en el memo
  //  `todayStores` más abajo)

  // `accion` dice si se guardó un nombre o se quitó la pistola. El servidor ya no lo deduce de
  // un nombre vacío: así era como borrarle el nombre a una cuenta la eliminaba entera.
  const handleCanonicalNamesChange = useCallback((names: Record<string, string>, changedKey?: string, changedVal?: string, byName?: string, accion: 'nombre' | 'quitar' | 'olas' = 'nombre') => {
    // `olas` no cambia el nombre de la aplicación: cambia el de la planilla del bono, que vive en
    // su propio mapa. Mandarlo a `setCanonicalNames` renombraría a la persona en toda la pantalla.
    if (accion === 'olas') setNombresOlas(names);
    else setCanonicalNames(names); // persisted automatically by useLocalStorage
    if (changedKey !== undefined) {
      void pickingFetch('/api/picker-canonical-names', {
        method: 'POST',
        body: JSON.stringify({ key: changedKey, display_name: changedVal ?? '', updated_by_name: byName ?? '', accion }),
      });
    }
  }, []);

  const handleColsPerRowChange = useCallback((n: number) => {
    setColsPerRow(n); // persisted automatically by useLocalStorage
  }, [setColsPerRow]);

  // Case-insensitive lookup: Odoo may return "pickers 3" while canonical key is "Pickers 3".
  // Busca contra la lista fusionada (built-in + custom agregados) para que los pickers nuevos
  // resuelvan su nombre configurado igual que los de fábrica.
  const getCanonicalName = useCallback((key: string): string => {
    if (canonicalNames[key]) return canonicalNames[key];
    const lower = key.toLowerCase().trim();
    const match = buildPickerKeyList(canonicalNames).find(k => k.toLowerCase().trim() === lower);
    return match ? (canonicalNames[match] ?? '') : '';
  }, [canonicalNames]);

  // La lista de «Pickers y apoyos» se carga ACÁ y se pasa al proveedor (`ProveedorPersonas`): esta
  // pantalla también la necesita, para el dueño de cada sección, y está por encima del proveedor.
  const personasPk = usePersonasPicking();
  const resolverDueno = useMemo(() => resolvedorDeDuenos(personasPk.duenos, canonicalNames), [personasPk.duenos, canonicalNames]);
  // Quién arma la sección de ESTA pestaña con cada cuenta, hoy: el último escalón de «tanda >
  // tarjeta > dueño» (`planilla/nombrePorTanda.ts`). Sin configurar por sección es el dueño de
  // siempre —lo mismo que `getCanonicalName`—, así que nada cambia hasta que alguien elija por
  // sección en Ajustes. Del 21 al 23/12/2026 las 144 cajas de Congelados de «Movimiento interno»
  // salieron con «Josue Suazo», el dueño de la cuenta, que armaba Seco. Ver `ajustes/duenosPorSeccion.ts`.
  const duenoDeLaPestana = useCallback(
    (key: string): string => resolverDueno(key, seccionDeLado(esTabCongelados), todayISO()).persona,
    [resolverDueno, esTabCongelados]);

  // Nombres ya conocidos (built-in de Picking + agregados en Config) para sugerir al crear un
  // encargado manual — el datalist permite elegir uno existente O escribir uno nuevo con el
  // mismo campo, sin un selector aparte.
  const nombresConocidos = useMemo(
    () => buildPickerKeyList(canonicalNames).map(k => getCanonicalName(k) || k),
    [canonicalNames, getCanonicalName],
  );

  // Persistir nombres en localStorage (cross-session), delimitado por fecha — ver
  // parseSavedNames/serializeSavedNames. Evita que nombres de ayer (misma state_key,
  // ya que los responsables de Odoo son slots fijos que se repiten cada día) reaparezcan hoy.
  useEffect(() => {
    localStorage.setItem(SAVED_NAMES_KEY, serializeSavedNames(pickerDisplayNames));
  }, [pickerDisplayNames]);

  // Persistir sesión en sessionStorage cuando cambia el estado relevante.
  // opsMapFetchedAt = hora real del último fetch a Odoo (lastRefresh), para que loadSession
  // pueda descartar un opsMap de otro día aunque la sesión se re-guarde con la fecha de hoy.
  useEffect(() => {
    saveSession({ date: diaSeleccionRef.current, selectedCods, opsMap, pickerDisplayNames, opsMapFetchedAt: lastRefresh?.toISOString() });
  }, [selectedCods, opsMap, pickerDisplayNames, lastRefresh]);

  // Disparar impresión después del re-render:
  // 1) espera a que recordPrints termine (registro en Supabase)
  // 2) doble rAF para que JsBarcode (dynamic import) haya pintado los SVG
  useEffect(() => {
    if (!doPrint) return;
    setDoPrint(false);
    void (async () => {
      if (pendingPrintRef.current) {
        const failures = await pendingPrintRef.current;
        pendingPrintRef.current = null;
        if (failures > 0) showToast(`⚠ ${failures} etiqueta(s) no se pudieron registrar`, '#D97706');
      }
      const handleAfterPrint = () => {
        setPrintOnlyStore(null);
        setPrintOnlyStateKey(null);
        setPrintOnlySection(null);
        setSelectionPrint(null);
        setSlotsCopia(new Set());
        window.removeEventListener('afterprint', handleAfterPrint);
      };
      window.addEventListener('afterprint', handleAfterPrint);
      // Double rAF: primer frame aplica el render de React, segundo frame
      // garantiza que JsBarcode (dynamic import async) terminó de dibujar los SVG
      requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
    })();
  }, [doPrint, showToast]);

  // Cargar tiendas del calendario (bust caché para evitar datos viejos del merge)
  // Nombre de tienda: Supabase override primero, luego hardcoded
  const nameFor = useCallback((cod: string): string =>
    tiendaOverrides[cod] || getStoreName(cod), [tiendaOverrides]);

  // Tipo de tienda (Mall / Strip / Street / …) para el badge del header — Supabase primero,
  // luego el catálogo hardcoded TIENDAS_INICIAL (mismo patrón que nameFor).
  const tipoFor = useCallback((cod: string) => {
    const info = tiendaTipoInfo[cod];
    const base = TIENDAS_INICIAL[cod];
    return tipoTienda(info?.tipo || base?.tipo, info?.d || base?.d, info?.z || base?.z);
  }, [tiendaTipoInfo]);

  const applyCalendar = useCallback((cal: Record<string, { rm: string[]; costa: string[]; fal: string[] }>) => {
    const DAY_CODES = ['DO', 'LU', 'MA', 'MI', 'JU', 'VI', 'SA'];
    const today = DAY_CODES[new Date().getDay()];
    const day = cal[today];
    if (!day) return;
    setCalStores([
      ...day.fal.map(cod   => ({ cod, name: nameFor(cod), sources: ['regiones'] as ('rm' | 'regiones')[] })),
      ...day.costa.map(cod => ({ cod, name: nameFor(cod), sources: ['rm']       as ('rm' | 'regiones')[] })),
      ...day.rm.map(cod    => ({ cod, name: nameFor(cod), sources: ['rm']       as ('rm' | 'regiones')[] })),
    ]);
  }, [nameFor]);

  // [P6] Tiendas del CALENDARIO DE CONGELADOS de hoy. El tab Congelados no puede alimentarse del
  // calendario seco: una tienda con congelados hoy que no esté en el seco no aparecería en el panel
  // y su picking quedaría invisible. Se usa DAY_CODES (incluye DOMINGO, que el calendario de
  // congelados sí contempla) — no `getDia`, que pliega el domingo al lunes.
  const [calStoresCong, setCalStoresCong] = useState<TodayStore[]>([]);
  const applyCalendarCong = useCallback((cal: CalRecord) => {
    const DAY_CODES = ['DO', 'LU', 'MA', 'MI', 'JU', 'VI', 'SA'];
    const day = cal[DAY_CODES[new Date().getDay()]];
    if (!day) { setCalStoresCong([]); return; }
    setCalStoresCong([
      ...(day.fal   ?? []).map(cod => ({ cod, name: nameFor(cod), sources: ['regiones'] as ('rm' | 'regiones')[] })),
      ...(day.costa ?? []).map(cod => ({ cod, name: nameFor(cod), sources: ['rm']       as ('rm' | 'regiones')[] })),
      ...(day.rm    ?? []).map(cod => ({ cod, name: nameFor(cod), sources: ['rm']       as ('rm' | 'regiones')[] })),
    ]);
  }, [nameFor]);

  useEffect(() => {
    fetchCalendarioCongelados().then(applyCalendarCong).catch(() => {});
    return subscribeToCalendarioCongelados(applyCalendarCong);
  }, [applyCalendarCong]);

  // ── Tiendas de adelanto (extra del día, fuera del calendario de abastecimiento) ──────
  const loadAdelantos = useCallback(async () => {
    setAdelantos(await getTiendasAdelantoHoy());
  }, []);
  useEffect(() => { void loadAdelantos(); }, [loadAdelantos]);
  useRealtimeRefresh('tiendas_adelanto', loadAdelantos, true, 30000, 1000);

  const handleDeleteAdelanto = useCallback(async (id: number) => {
    const ok = await deleteTiendaAdelanto(id);
    if (ok) setAdelantos(prev => prev.filter(a => a.id !== id));
    else showToast('No se pudo eliminar el adelanto');
  }, [showToast]);

  // [PLANILLA] La foto del calendario de hoy (30/12/2026). Cuando cambia el calendario de Seco, el de Congelados o
  // los adelantos, se le avisa al servidor y él arma la foto con lo que dice la base: no se manda la lista de este
  // equipo, así que da igual lo que tenga cargado o que avisen varios. Sirve para que la Planilla de un día pasado
  // use la lista de ESE día y no la plantilla vigente. Ver `api/calendario-dia` y `planilla/fotoDelCalendario.ts`.
  const firmaDelDia = `${calStores.map(s => s.cod).join(',')}|${calStoresCong.map(s => s.cod).join(',')}|`
    + adelantos.map(a => a.store_cod).join(',');
  useEffect(() => {
    // Unos segundos de espera: al abrir llegan el calendario y los adelantos casi juntos, y basta un aviso.
    const t = setTimeout(() => {
      void fetch('/api/calendario-dia', { method: 'POST' }).catch(() => { /* sin foto hoy: la Planilla sigue igual */ });
    }, 4000);
    return () => clearTimeout(t);
  }, [firmaDelDia]);

  // todayStores = calendario (con overrides de nombre) + tiendas de adelanto de hoy.
  const todayStores = useMemo<TodayStore[]>(() => {
    // [P6] En el tab Congelados la lista sale del calendario de CONGELADOS; en el resto, del seco.
    const fuente = esTabCongelados ? calStoresCong : calStores;
    const base = fuente.map(s => ({ ...s, name: tiendaOverrides[s.cod] || getStoreName(s.cod) }));
    const present = new Set(base.map(s => s.cod));
    const extra: TodayStore[] = adelantos.map(a => ({
      cod:      a.store_cod,
      name:     tiendaOverrides[a.store_cod] || getStoreName(a.store_cod),
      sources:  (a.zona === 'fal' ? ['regiones'] : ['rm']) as ('rm' | 'regiones')[],
      adelanto: { id: a.id, zona: a.zona, fecha_despacho: a.fecha_despacho },
    }));
    // Anota como adelanto las que ya estuvieran en el calendario; agrega las nuevas.
    for (const e of extra) {
      if (present.has(e.cod)) {
        const i = base.findIndex(s => s.cod === e.cod);
        if (i >= 0) base[i] = { ...base[i], adelanto: e.adelanto };
      } else {
        base.push(e);
      }
    }
    return base;
  }, [calStores, calStoresCong, esTabCongelados, adelantos, tiendaOverrides]);

  // [PLANILLA] Los códigos del día, memoizados: `todayStores.map(...)` suelto en el JSX crea un
  // arreglo nuevo en cada render y el tab volvería a pedirle el día a Odoo cada vez.
  const codsPlanilla = useMemo(() => todayStores.map(s => s.cod), [todayStores]);

  // Lookup store_cod → adelanto (para marcar la etiqueta de esa tienda).
  const adelantoByCod = useMemo(() => {
    const m: Record<string, { fecha_despacho: string | null }> = {};
    for (const a of adelantos) m[a.store_cod] = { fecha_despacho: a.fecha_despacho };
    return m;
  }, [adelantos]);

  // Resizable divider logic is handled by useResizablePanel hook above.

  useEffect(() => {
    setStoresLoading(true);
    // refreshCalendario busts both in-memory and localStorage cache → always gets live Sheets data
    refreshCalendario()
      .then(cal => { applyCalendar(cal); setStoresLoading(false); })
      .catch(() => setStoresLoading(false));
    // Re-apply when admin updates calendar from another tab
    return subscribeToCalendarChanges(applyCalendar);
  }, [applyCalendar]);

  // Restaurar las tiendas elegidas al recargar, mostrar la planilla y recargar ops frescos.
  //
  // La sesión las guardaba pero nadie las leía: `selectedCods` nace vacío, así que este efecto
  // nunca entraba y una recarga (o una actualización de la app) dejaba al supervisor eligiendo
  // todo de nuevo. Se restauran acá y no en el `useState` inicial porque el servidor no ve
  // sessionStorage: arrancar con tiendas en el cliente y sin ellas en el servidor no hidrata.
  useEffect(() => {
    const guardadas = (session.selectedCods ?? []).filter(c => typeof c === 'string' && c);
    if (guardadas.length > 0) {
      setSelectedCods(guardadas);
      setPanelView('planilla');
      void fetchBatchOps(guardadas); // un solo request en vez de N paralelos
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // [APERTURA] El efecto de arriba corre UNA vez al montar, y ahí `adelantos` todavía está
  // vacío: esa primera consulta sale sin el mapa y pide el día de hoy. Para una apertura eso es
  // cero movimientos, y nadie volvía a preguntar — la tienda se quedaba vacía con la carga ahí.
  //
  // Cuando el mapa aparece se vuelve a pedir SOLO las tiendas que tienen día propio. La firma
  // evita el bucle: sin ella, cada respuesta cambiaría el estado y dispararía otra consulta.
  const aperturasPedidas = useRef<string>('');
  useEffect(() => {
    const conDiaPropio = selectedCods.filter(c => aperturasPorCod.has(c.toUpperCase()));
    if (!conDiaPropio.length) return;
    const firma = conDiaPropio.map(c => `${c}:${aperturasPorCod.get(c.toUpperCase())}`).sort().join('|');
    if (firma === aperturasPedidas.current) return;
    aperturasPedidas.current = firma;
    void fetchBatchOps(conDiaPropio);
  }, [aperturasPorCod, selectedCods, fetchBatchOps]);

  // Cambio de día con la pestaña abierta: las tiendas elegidas son del día en que se eligieron, y
  // las de ayer no están en la lista de hoy (no se podrían quitar). Se sueltan y se vuelve a la
  // lista. Revisa cada minuto y al volver a la app; el picking se hace entre 9 y 20 h (medido en
  // picking_pallets, 28/09–14/10/2026), así que la medianoche nunca cae a mitad de una carga.
  // Lo de un encargado (nombre, batch, peso total) es DEL DÍA: las claves se repiten cada día, así
  // que con la pestaña abierta cruzando la medianoche el nombre o el BATCH/N de ayer salía en la
  // etiqueta de hoy. Al cambiar de día se suelta y se vuelve a pedir todo lo del día nuevo.
  const recargarDiaRef = useRef<() => void>(() => {});
  recargarDiaRef.current = () => {
    setPickerDisplayNames({});
    setNombresDeTanda({});
    setPickerBatch({});
    setPesoTotalRaw({});
    setPesoTotalGuardado({});
    setSessionStateRows([]);
    void loadSessionState();
    // Lo de ayer se suelta aunque la recarga falle; lo que ya llegó del día nuevo se queda.
    const diaNuevo = todayISO();
    const esViejo = (cual: LecturaDeHoy) => !llego(lecturasRef.current, cual, diaNuevo);
    if (esViejo('impresiones')) { setPrintRecords([]); ultimaImpresionRef.current = null; }
    if (esViejo('eventos')) { setPickingEventos([]); ultimoEventoRef.current = null; }
    if (esViejo('nombres')) setNameChanges([]);
    if (esViejo('pallets')) setPalletSlots(prev => prev.filter(s => s.id < 0));
    void loadPalletSlots();
    void loadPrintRecords();
    void loadNameChanges();
    void loadEventos();
  };
  useEffect(() => {
    const revisar = () => {
      const hoy = todayISO();
      if (diaSeleccionRef.current === hoy) return;
      const vencida = seleccionVencida(diaSeleccionRef.current, hoy, selectedCodsRef.current.length);
      diaSeleccionRef.current = hoy;
      recargarDiaRef.current();
      if (!vencida) return;
      setSelectedCods([]);
      setTiendaActiva(null);
      setEncargadoAbierto(null);
      setPanelView('stores');
      avisarRef.current('Empezó un día nuevo: se quitaron las tiendas de ayer', '#2B4BC8');
    };
    const alVolver = () => { if (document.visibilityState === 'visible') revisar(); };
    const t = setInterval(revisar, 60_000);
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', revisar);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', alVolver); window.removeEventListener('focus', revisar); };
  }, []);

  const allGroups = useMemo((): PickerGroup[] => {
    const result: PickerGroup[] = [];
    for (const cod of selectedCods) {
      const ops = opsMap[cod] ?? [];
      // Group by normalized (lowercase/trim) name → same picker regardless of casing entered on each desktop
      const map: Record<string, { displayKey: string; ops: PickingOperation[] }> = {};
      for (const op of ops) {
        const raw        = op.responsible || 'Sin asignar';
        const normalized = raw.toLowerCase().trim();
        if (!map[normalized]) map[normalized] = { displayKey: raw, ops: [] };
        map[normalized].ops.push(op);
      }
      // Modo manual (Odoo apagado, o un encargado fuera de Odoo): sin operación de Odoo detrás,
      // pero SÍ con pallets reales en picking_pallets — `addPalletSlot` (más abajo) ya es 100%
      // manual, así que basta con levantar la tarjeta desde los pallets ya guardados en vez de
      // desde `opsMap`. Sin tabla ni endpoint nuevo: `palletSlots` ya excluye lo creado en
      // Bodega (ver loadPalletSlots), así que todo lo que llega acá es de Picking.
      const prefix = `${cod}__`;
      for (const slot of palletSlots) {
        if (slot.store_cod !== cod || !slot.state_key.startsWith(prefix)) continue;
        const normalized = slot.state_key.slice(prefix.length);
        if (!map[normalized]) {
          // `key` (el badge/placeholder) tiene que quedar CONGELADO desde la creación — ni
          // `slot.picker_label` ni `pickerDisplayNames` sirven de fuente acá porque los edita
          // en vivo, carácter a carácter, el campo "Nombre del picker" (onNameChange/
          // renamePickerSlots): usarlos hacía que el badge (y su placeholder) fueran mostrando
          // "a", "ma", "mar"… mientras alguien escribía, y que si borraba el campo el badge se
          // quedara pegado en lo último tipeado en vez de volver al nombre real. Se deriva del
          // propio `state_key` (inmutable) — mismo criterio que un `group.key` de Odoo, que
          // tampoco cambia si se edita el nombre mostrado.
          const nombreEstable = normalized.replace(/\b\p{L}/gu, c => c.toUpperCase());
          map[normalized] = { displayKey: nombreEstable, ops: [] };
        }
      }
      for (const [normKey, { displayKey, ops: gOps }] of Object.entries(map).sort(([a], [b]) => a.localeCompare(b))) {
        result.push({ key: displayKey, storeCod: cod, stateKey: `${cod}__${normKey}`, operations: gOps });
      }
    }
    return result;
  }, [selectedCods, opsMap, palletSlots]);

  // NOTA: el progreso de Odoo para el semáforo de Bodega lo calcula ahora UNA sola fuente
  // —el refresco batch del servidor en GET /api/picking-store-progress, que atribuye los
  // pickings por tienda con `resolveStoreCode` sobre TODAS las tiendas—. Antes PickingScreen
  // también posteaba un conteo (total = ops cargadas por el picker), calculado con un criterio
  // distinto; los dos escritores se pisaban con totales diferentes y el semáforo saltaba entre
  // verde y naranja al cambiar de pestaña. Con fuente única el estado es estable (refresco ≤60s).

  // [m-12] Elegir o quitar un grupo entero (REGIONES / COSTA / SANTIAGO) de una vez.
  //
  // Las operaciones de cada tienda se piden a Odoo al elegirla, así que un grupo de 18 serían 18
  // consultas. Se piden EN SERIE: tarda un poco más, pero no golpea Odoo con 18 en paralelo — y
  // cada tienda va mostrando su propio estado de carga mientras llegan.
  const handleToggleGrupo = useCallback(async (cods: string[], seleccionar: boolean) => {
    if (!seleccionar) {
      setSelectedCods(prev => prev.filter(c => !cods.includes(c)));
      return;
    }
    const faltantes = cods.filter(c => !selectedCods.includes(c));
    if (!faltantes.length) return;
    setSelectedCods(prev => [...prev, ...faltantes]);
    for (const cod of faltantes) {
      if (!opsMap[cod]) await fetchOpsForStore(cod);
    }
  }, [selectedCods, opsMap, fetchOpsForStore]);

  const handleToggleStore = useCallback(async (cod: string) => {
    const isSelected = selectedCods.includes(cod);
    if (isSelected) {
      setSelectedCods(prev => prev.filter(c => c !== cod));
    } else {
      setSelectedCods(prev => [...prev, cod]);
      if (!opsMap[cod]) await fetchOpsForStore(cod);
    }
    // Ya no salta a la planilla al tocar una tienda: en el teléfono eso obligaba a volver con
    // «← Tiendas» por cada una. Se eligen todas y se pasa con «Ver N tiendas» (StoreListPanel).
  }, [selectedCods, opsMap, fetchOpsForStore]);

  // Calendario → «Usar tiendas de hoy»: elige las tiendas del día (las que falten) y abre la
  // pestaña de ese calendario. Es lo mismo que «Elegir todas» en la lista, para todos los grupos.
  const usarTiendasDeHoy = useCallback((cods: string[], fuente: 'despacho' | 'congelados') => {
    void handleToggleGrupo(cods, true);
    setRightTab(fuente === 'congelados' ? 'congelados' : 'monitoreo');
  }, [handleToggleGrupo, setRightTab]);

  // Barra de abajo del teléfono: Seco y Congelados muestran la planilla si ya hay tiendas elegidas,
  // y si no, la lista para elegirlas. El resto de las pestañas no usa tiendas.
  const irAPestanaTelefono = useCallback((k: typeof rightTab) => {
    setRightTab(k);
    setPanelView(usaSelectorDeTiendas(k) && selectedCods.length === 0 ? 'stores' : 'planilla');
  }, [setRightTab, selectedCods.length]);

  // Historial → «Reimprimir»: abre al encargado en Seco o Congelados (según lo que se imprimió),
  // con su tienda elegida y el panel lateral abierto, donde está el botón de imprimir.
  const abrirEncargado = useCallback((stateKey: string, tipo: string) => {
    const cod = stateKey.split('__')[0];
    setRightTab(tipo === 'CC' || tipo === 'CN' ? 'congelados' : 'monitoreo');
    if (!selectedCods.includes(cod)) void handleToggleStore(cod);
    setTiendaActiva(cod);
    setEncargadoAbierto(stateKey);
  }, [selectedCods, handleToggleStore, setRightTab]);

  // Grupos cuyo texto de "Documento origen" trae una fecha distinta a hoy (typo o plantilla
  // vieja en Odoo). YA vienen filtrados por scheduled_date=hoy (campo estructurado, confiable)
  // al traerlos de Odoo, así que esta fecha de texto libre es solo una señal de advertencia —
  // no se ocultan, se muestran igual con un aviso para que el supervisor decida.
  // Conservador: si la fecha está vacía/ilegible NO se marca como advertencia (beneficio de la duda).
  const otroDiaGroupKeys = useMemo(() => {
    const d = new Date();
    const todayDMY = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    const validDate = (s: string) => /^\d{2}\/\d{2}\/\d{4}$/.test(s);
    const keys = new Set<string>();
    for (const g of allGroups) {
      if (g.operations.length > 0 && g.operations.every(o => validDate(o.originDate) && o.originDate !== todayDMY))
        keys.add(g.stateKey);
    }
    return keys;
  }, [allGroups]);

  const filteredGroups = useMemo(() => {
    // [P6] Cada tab ve solo lo suyo: Congelados muestra únicamente las ops congeladas, y Seco las
    // excluye. Antes 'Todas' mezclaba ambas y los conteos se cruzaban entre tabs.
    //
    // Modo manual: un grupo creado a mano nunca tiene "operations" de Odoo (siempre `[]`), así que
    // un filtro de `operations.length > 0` lo hacía desaparecer. Cuando no hay operaciones se
    // decide por sus pallets reales de picking_pallets, tanto para el tab como para la sección.
    const base = allGroups
      .map(g => {
        const congeladas = new Set(filtrarOpsPorSeccion(g.operations, 'congelados'));
        return { ...g, operations: g.operations.filter(op => congeladas.has(op) === esTabCongelados) };
      })
      .filter(g => {
        if (g.operations.length > 0) return true;
        // `slotsByStateKey` ya trae solo las unidades de esta pestaña (`slotsDeLaPestana`).
        return (slotsByStateKey[g.stateKey] ?? []).length > 0;
      });
    if (esTabCongelados || sectionFilter === 'all') return base;
    // Recorta las operaciones de cada grupo a la sección activa y descarta los grupos sin ops
    // en ella. Antes era un test de inclusión (dejaba ops de otras secciones dentro de un picker
    // mixto → se mostraba/contaba la suma cruzada). Ahora cada sección es independiente.
    return base
      .map(g => ({ ...g, operations: filtrarOpsPorSeccion(g.operations, sectionFilter) }))
      .filter(g => {
        if (g.operations.length > 0) return true;
        const slots = slotsByStateKey[g.stateKey] ?? [];
        return slots.length > 0 && slots.some(s => seccionDeSlot(s) === sectionFilter);
      });
  }, [allGroups, sectionFilter, esTabCongelados, slotsByStateKey]);

  // Grupos de TODAS las secciones por tienda — para calcular offsets globales
  const allGroupedByStore = useMemo(() => {
    const map: Record<string, PickerGroup[]> = {};
    for (const g of allGroups) { if (!map[g.storeCod]) map[g.storeCod] = []; map[g.storeCod].push(g); }
    return map;
  }, [allGroups]);

  const groupedByStore = useMemo(() => {
    const map: Record<string, PickerGroup[]> = {};
    for (const g of filteredGroups) { if (!map[g.storeCod]) map[g.storeCod] = []; map[g.storeCod].push(g); }
    return map;
  }, [filteredGroups]);

  // Las tandas de cada encargado en la PESTAÑA (Seco o Congelados, todas sus secciones), con lo que
  // lleva cada una. Con dos o más, el nombre va por tanda: ver `planilla/nombrePorTanda.ts`.
  const tandasPorEncargado = useMemo(() => {
    const m = new Map<string, TandaDeOperaciones[]>();
    for (const g of allGroups) {
      const congeladas = new Set(filtrarOpsPorSeccion(g.operations, 'congelados'));
      m.set(g.stateKey, tandasDeOperaciones(g.operations.filter(op => congeladas.has(op) === esTabCongelados)));
    }
    return m;
  }, [allGroups, esTabCongelados]);

  // Los nombres propios de las tandas, por encargado: `stateKey` → tanda → nombre.
  const nombresDeTandaPorEncargado = useMemo(() => {
    const m = new Map<string, Map<string, string>>();
    for (const [k, v] of Object.entries(nombresDeTanda)) {
      const corte = k.indexOf('|');
      if (corte <= 0 || !v.trim()) continue;
      const sk = k.slice(0, corte);
      const deEse = m.get(sk) ?? new Map<string, string>();
      deEse.set(k.slice(corte + 1), v);
      m.set(sk, deEse);
    }
    return m;
  }, [nombresDeTanda]);

  // Guarda seq y canonical_id en picking_pallets al momento de imprimir
  // Solo actualiza slots que aún no tienen canonical_id (idempotente en re-impresión)
  // `soloIds`: al imprimir una selección, SOLO esos pallets. El código de barras marca "ya impreso"
  // (ver reimpresion.ts): asignárselo a los que no se imprimieron los haría salir como COPIA en su
  // primera impresión de verdad.
  const assignCanonicalIds = useCallback(async (groups: PickerGroup[], soloIds?: Set<number>) => {
    const date = todayISO();
    const slots: { id: number; seq: number; canonical_id: string }[] = [];
    for (const group of groups) {
      const groupSlots = slotsByStateKey[group.stateKey] ?? [];
      for (const slot of groupSlots) {
        if (!slot.id || slot.id < 0) continue;  // saltar slots temporales (aún no persistidos)
        if (soloIds && !soloIds.has(slot.id)) continue;
        const pNum = palletNumsBySlotId[slot.id];
        if (pNum === undefined) continue;
        const tipo = (slot.tipo as PickerType) ?? 'P';
        slots.push({
          id:           slot.id,
          seq:          pNum,
          canonical_id: buildCanonicalId(tipo, pNum, group.storeCod, date),
        });
      }
    }
    if (!slots.length) return true;
    // Sin red o error del servidor se imprime igual (como antes): el número es el que se calculó con
    // todo lo conocido. Si la base dice que el número ya es de otro pallet, NO se imprime: esa
    // etiqueta repetiría el código de barras. Se recarga para numerar con lo nuevo.
    const res = await pickingFetch('/api/picking-pallets', {
      method: 'PATCH',
      body:   JSON.stringify({ slots }),
    }).catch(() => null);
    if (res?.status !== 409) return true;
    await loadPalletSlots();
    showToast('⚠ Otro pallet de la tienda ya tenía ese número. Se actualizó la numeración: revisa y vuelve a imprimir', '#DC2626');
    return false;
  }, [slotsByStateKey, palletNumsBySlotId, pickingFetch, loadPalletSlots, showToast]);

  const recordPrints = useCallback(async (groups: PickerGroup[], section: Seccion | null = null): Promise<number> => {
    const date = todayISO();
    // Slots de un grupo, recortados a la sección si se imprime una card en un filtro activo.
    const slotsOf = (stateKey: string) => {
      const all = slotsByStateKey[stateKey] ?? [];
      return section == null ? all : all.filter(s => seccionDeSlot(s) === section);
    };
    const candidates = groups.filter(group => slotsOf(group.stateKey).length > 0);
    if (candidates.length === 0) return 0;
    // Un id por impresión, el mismo en el intento online y en el reenvío de la cola: si el POST
    // llegó y lo que se perdió fue la respuesta, el servidor no la cuenta como reimpresión.
    const opIds = candidates.map(() => crypto.randomUUID());

    const results = await Promise.allSettled(
      candidates.map((group, gi) => {
        const pallets     = slotsOf(group.stateKey).length;
        // El `picker_label` del slot como respaldo: si el nombre en sesión se perdió —les pasó a
        // 25 encargados cuando el batch pisaba esa fila— el slot todavía lo tiene. Mismo orden
        // que ya usaba la tarjeta al mostrarlo.
        const pickerLabel = pickerDisplayNames[group.stateKey] || duenoDeLaPestana(group.key)
          || slotsOf(group.stateKey)[0]?.picker_label || group.key;
        // Tipo dominante entre los slots (de la sección) del picker (evita perder grupos mixtos P+B)
        const slotTipos = slotsOf(group.stateKey).map(s => s.tipo || 'P');
        const tipo = slotTipos.length === 0 ? 'P' :
          slotTipos.reduce((acc, t) =>
            slotTipos.filter(x => x === t).length > slotTipos.filter(x => x === acc).length ? t : acc
          , slotTipos[0]);
        // BATCH (Transferir Agrupación): de Odoo si hay, o el que se ingresó a mano (pickerBatch).
        const batch = group.operations.find(o => o.batch)?.batch || (pickerBatch[group.stateKey] ? `BATCH/${pickerBatch[group.stateKey]}` : '');
        return pickingFetch('/api/picking-prints', {
          method: 'POST',
          body: JSON.stringify({ stateKey: group.stateKey, pickerLabel, pallets, tipo, date, printedByName: profile?.full_name ?? '', batch, client_op_id: opIds[gi] }),
        }).then(res => {
          if (!res.ok) throw new Error(`picking-prints ${res.status}`);
          return { storeCod: group.storeCod, pickerLabel, pallets, tipo, printedAt: new Date().toISOString() } satisfies SupervisorPrint;
        });
      })
    );

    const newPrints = results
      .filter((r): r is PromiseFulfilledResult<SupervisorPrint> => r.status === 'fulfilled')
      .map(r => r.value);
    const failures = results.filter(r => r.status === 'rejected').length;

    if (failures > 0) {
      console.error(`[picking] ${failures} registro(s) de impresión no guardados`);
      // Encolar prints fallidos para reintentar al reconectar
      results.forEach((r, i) => {
        if (r.status === 'rejected') {
          const group     = candidates[i];
          const pallets   = slotsOf(group.stateKey).length;
          const pickerLabel = pickerDisplayNames[group.stateKey] || duenoDeLaPestana(group.key)
            || slotsOf(group.stateKey)[0]?.picker_label || group.key;
          const slotTipos = slotsOf(group.stateKey).map(s => s.tipo || 'P');
          const tipo = slotTipos.length === 0 ? 'P' :
            slotTipos.reduce((acc, t) =>
              slotTipos.filter(x => x === t).length > slotTipos.filter(x => x === acc).length ? t : acc
            , slotTipos[0]);
          const batch = group.operations.find(o => o.batch)?.batch || (pickerBatch[group.stateKey] ? `BATCH/${pickerBatch[group.stateKey]}` : '');
          void enqueuePickingItem({ op: 'print', stateKey: group.stateKey, pickerLabel, pallets, tipo, date, printedByName: profile?.full_name ?? '', batch, clientOpId: opIds[i] });
        }
      });
    }

    if (newPrints.length > 0 && channelRef.current) {
      const updated: SupervisorPresence = {
        ...presenceRef.current,
        recentPrints: [...newPrints, ...presenceRef.current.recentPrints].slice(0, 8),
        lastActive:   new Date().toISOString(),
      };
      presenceRef.current = updated;
      void channelRef.current.track(updated);
    }

    // Recargar los registros propios: la presencia solo se transmite a OTROS supervisores,
    // así que sin esto el usuario actual no vería sus propias impresiones/reimpresiones en
    // Actividad (sí las vería un compañero que recarga). El reload lo hace determinista.
    void loadPrintRecords();

    return failures;
  }, [pickerDisplayNames, duenoDeLaPestana, pickingFetch, slotsByStateKey, isOnline, loadPrintRecords, pickerBatch]);

  // Las provisorias no se imprimen (ver printableLabels): se avisa cuántas quedaron fuera.
  const avisarProvisorias = useCallback((stateKeys: Set<string> | null, cods: string[] | null) => {
    const n = palletSlots.filter(s => s.id < 0
      && (stateKeys == null || stateKeys.has(s.state_key))
      && (cods == null || cods.includes(s.store_cod))).length;
    if (n > 0) showToast(`⚠ ${n} unidad${n !== 1 ? 'es' : ''} todavía no llega${n !== 1 ? 'n' : ''} al servidor: su etiqueta sale cuando llegue${n !== 1 ? 'n' : ''}`, '#D97706');
  }, [palletSlots, showToast]);

  // Imprime y registra SOLO los labels de un picker específico.
  // Evita que un supervisor "reclame" los pickers de otro al hacer click en su propia card.
  const printGroupLabels = useCallback(async (group: PickerGroup) => {
    // Bloquear impresión si el grupo no tiene slots PERSISTIDOS (id real > 0).
    // Evita el Caso 1: registrar un print sin pallet real → queda en Actividad pero
    // sin slot en Monitoreo/Bodega y sin código.
    const persisted = (slotsByStateKey[group.stateKey] ?? []).filter(s => (s.id ?? 0) > 0).length;
    if (persisted === 0) {
      showToast('⚠ Agrega al menos un pallet (con conexión) antes de imprimir', '#D97706');
      return;
    }
    setSelectionPrint(null);
    setPrintOnlyStore(null);
    setPrintOnlyStateKey(group.stateKey);
    // Si hay filtro de sección activo, imprimir SOLO esa sección de la card (consistente con su contador).
    const section: Seccion | null = sectionFilter === 'all' ? null : (sectionFilter as Seccion);
    setPrintOnlySection(section);
    // 1) Asignar seq + canonical ANTES de registrar/imprimir → la etiqueta lleva código y queda en BD.
    if (!await assignCanonicalIds([group])) return;
    setSlotsCopia(slotsYaImpresos(palletSlots));
    avisarProvisorias(new Set([group.stateKey]), null);
    // 2) Registrar la impresión y disparar el print del navegador.
    pendingPrintRef.current = recordPrints([group], section);
    setDoPrint(true);
  }, [slotsByStateKey, showToast, recordPrints, assignCanonicalIds, sectionFilter, palletSlots, avisarProvisorias]);

  const printStoreLabels = useCallback(async (cod: string) => {
    setSlotsCopia(slotsYaImpresos(palletSlots));
    setSelectionPrint(null);
    setPrintOnlyStateKey(null);
    setPrintOnlySection(null);
    setPrintOnlyStore(cod);
    const groups = groupedByStore[cod] ?? [];
    // Igual que al imprimir un encargado: el código va a la base ANTES de imprimir. Sin el await,
    // la impresión de la tienda corría contra el guardado del código.
    if (!await assignCanonicalIds(groups)) return;
    avisarProvisorias(null, [cod]);
    pendingPrintRef.current = recordPrints(groups);
    setDoPrint(true);
  }, [groupedByStore, recordPrints, assignCanonicalIds, palletSlots, avisarProvisorias]);

  const printSelectedLabels = useCallback(async (stateKey: string, slotIds: Set<number>) => {
    if (slotIds.size === 0) return;             // nunca imprimir "todas" por una selección vacía
    // Código de barras SOLO para los seleccionados (el comentario de antes lo decía; el código no),
    // y antes de imprimir, como en las otras impresiones.
    const allGroups = Object.values(groupedByStore).flat().filter(g => g.stateKey === stateKey);
    if (!await assignCanonicalIds(allGroups, slotIds)) return;
    setSlotsCopia(slotsYaImpresos(palletSlots));
    setSelectionPrint({ stateKey, slotIds });
    setPrintOnlyStore(null);
    setPrintOnlyStateKey(null);
    setPrintOnlySection(null); // la selección ya está acotada por ids
    setDoPrint(true);
  }, [groupedByStore, assignCanonicalIds, palletSlots]);

  const printAll = useCallback(async () => {
    // El código va a la base antes de imprimir, como en las otras impresiones.
    const asignados = await Promise.all(selectedCods.map(cod => assignCanonicalIds(groupedByStore[cod] ?? [])));
    if (asignados.includes(false)) return;
    setSlotsCopia(slotsYaImpresos(palletSlots));
    avisarProvisorias(null, selectedCods);
    setPrintOnlyStore(null);
    setPrintOnlyStateKey(null);
    setPrintOnlySection(null);
    pendingPrintRef.current = Promise.all(
      selectedCods.map(cod => recordPrints(groupedByStore[cod] ?? []))
    ).then(counts => counts.reduce((s, n) => s + n, 0));
    setDoPrint(true);
  }, [selectedCods, groupedByStore, recordPrints, assignCanonicalIds, palletSlots, avisarProvisorias]);

  // EL TIPO Y LA ZONA DE CADA TIENDA, PARA LA ETIQUETA.
  //
  // No salen de `TIENDAS_INICIAL`: ese catálogo es estático y NINGUNA de sus entradas trae `tipo`
  // ni `sector` (verificado: cero de cada uno). Los carga Config. Tiendas, así que hay que pedirlos.
  //
  // Una sola vez al montar: es un dato de catálogo, no cambia durante un turno, y si la llamada
  // falla la etiqueta sale sin los dos rótulos en vez de no salir.
  const [catalogoTiendas, setCatalogoTiendas] = useState<Record<string, { sector?: string; corredor?: string; tipo?: string }>>({});
  useEffect(() => {
    let vivo = true;
    fetch('/api/tiendas')
      .then(r => r.json())
      .then(({ tiendas }: { tiendas?: Array<Record<string, unknown>> }) => {
        if (!vivo || !Array.isArray(tiendas)) return;
        const mapa: Record<string, { sector?: string; corredor?: string; tipo?: string }> = {};
        for (const t of tiendas) {
          const cod = String(t.codigo ?? '').trim().toUpperCase();
          if (!cod) continue;
          mapa[cod] = {
            sector:   String(t.sector_comuna ?? ''),
            corredor: String(t.corredor ?? ''),
            tipo:     String(t.tipo ?? ''),
          };
        }
        setCatalogoTiendas(mapa);
      })
      .catch(() => { /* sin catálogo la etiqueta sale igual, sin los dos rótulos */ });
    return () => { vivo = false; };
  }, []);

  // Datos de impresión — una etiqueta por slot, sección activa del supervisor
  const printableLabels = useMemo(() => {
    type LabelData = {
      value: string; palletNum: number; total: number;
      storeCod: string; pickerLabel: string; responsibleKey: string;
      allCategories: string[]; totalPickers: number; stateKey: string; tipo: string; slotId: number;
      canonicalId: string; footerExtra?: string;
      batch?: string; finishedAt?: string | null;
      secSlot: Seccion | null; // sección del pallet (para imprimir SOLO una sección de una card)
      tipoTienda: string | null; zonaTienda: string | null;
      caja: CajaEtiqueta | null; // negra / cartón, para que la etiqueta diga cuál es
      // [APERTURA] el día de sus movimientos (tienda agregada) y cuáles lleva el pallet.
      aperturaDia: string | null;
      apertura: AperturaEtiqueta | null;
      // [URGENCIA] si el pallet lleva movimientos «Urgencia …» (19/12/2026).
      urgencia: UrgenciaEtiqueta | null;
    };
    const labels: LabelData[] = [];
    for (const cod of selectedCods) {
      const storeGroups    = groupedByStore[cod] ?? [];       // respects section filter
      const allStoreGroups = allGroupedByStore[cod] ?? [];    // for totalPickers count
      const storeSlots     = palletSlots.filter(s => s.store_cod === cod);
      if (storeSlots.length === 0 || storeGroups.length === 0) continue;
      // Pre-compute total per tipo for this store (P count, C count, B count independently).
      // Excluye "Sin asignar" para que el total de la etiqueta ("X de Y") coincida con la numeración (P6).
      const totalByTipo: Record<string, number> = {};
      for (const s of storeSlots) {
        if (isSinAsignar(s.picker_label)) continue;
        totalByTipo[s.tipo || 'P'] = (totalByTipo[s.tipo || 'P'] ?? 0) + 1;
      }
      const maxNumByTipo: Record<string, number> = {};
      for (const s of storeSlots) {
        const n = palletNumsBySlotId[s.id];
        if (n !== undefined) maxNumByTipo[s.tipo || 'P'] = Math.max(maxNumByTipo[s.tipo || 'P'] ?? 0, n);
      }

      const firstSlotTime: Record<string, number> = {};
      for (const s of storeSlots) {
        const t = new Date(s.created_at).getTime();
        if (firstSlotTime[s.state_key] === undefined || t < firstSlotTime[s.state_key])
          firstSlotTime[s.state_key] = t;
      }
      const sortedGroups = [...storeGroups].sort((a, b) =>
        (firstSlotTime[a.stateKey] ?? Infinity) - (firstSlotTime[b.stateKey] ?? Infinity)
      );

      for (const group of sortedGroups) {
        // Solo las unidades del lado de esta pestaña: desde Seco no salen las cajas de Congelados de
        // la misma cuenta, ni al revés. Ver `ladoDeUnidad.ts`.
        const groupSlots = storeSlots.filter(s => s.state_key === group.stateKey && esDeLaPestana(s, esTabCongelados));
        if (!groupSlots.length) continue;
        // Las categorias salen del grupo COMPLETO, no del recortado por la seccion activa: la
        // etiqueta describe el PALLET, y eso no cambia segun que pestana mire la persona. El
        // `contenido` que se guarda en la base ya se calculaba asi. Ver `categoriasDelGrupo`.
        // Completo DENTRO de su lado: un pallet de Seco no lleva congelados, ni una caja lleva Comida.
        const fullOps = opsDeLaPestana((allGroupedByStore[cod] ?? []).find(g => g.stateKey === group.stateKey)?.operations
          ?? group.operations, esTabCongelados);
        const allCategories = categoriasDelGrupo(fullOps, groupSlots);
        const refs  = group.operations.map(o => o.name).join('+');
        const cats  = allCategories.join(',');
        // Prioridad: 1) nombre del supervisor en esta sesión, 2) canónico de Supabase, 3) label del slot (histórico), 4) clave Odoo
        const label = pickerDisplayNames[group.stateKey] || duenoDeLaPestana(group.key) || groupSlots[0]?.picker_label || group.key;
        // Batch (Transferir Agrupación): de Odoo si hay, o el que se ingresó a mano (pickerBatch).
        const batch = group.operations.find(o => o.batch)?.batch ?? (pickerBatch[group.stateKey] ? `BATCH/${pickerBatch[group.stateKey]}` : undefined);
        // Hora de término: solo si TODAS las operaciones del grupo ya cerraron (state 'done') —
        // si alguna sigue abierta, no se imprime un "término" prematuro/engañoso. Entre las
        // operaciones cerradas, la más reciente (comparación lexicográfica válida en
        // 'YYYY-MM-DD HH:MM:SS') marca cuándo terminó el grupo completo.
        const allOpsDone = group.operations.length > 0 && group.operations.every(o => o.state === 'done');
        const finishedAt = allOpsDone
          ? group.operations.reduce<string | null>((max, o) => (o.dateDone && (!max || o.dateDone > max) ? o.dateDone : max), null)
          : null;
        for (const slot of groupSlots) {
          // Provisoria (todavía no llega al servidor): su número no queda guardado, y otro equipo
          // puede tomarlo mientras tanto — dos pallets con la misma etiqueta. Se imprime cuando llegue.
          if (slot.id < 0) continue;
          const pNum  = palletNumsBySlotId[slot.id];
          if (pNum === undefined) continue; // slot sin numerar (bucket "Sin asignar") — no se imprime [P6]
          const tipo  = (slot.tipo as PickerType) ?? 'P';
          // Nunca «P2 de 1»: si Bodega ya usó un número (un pallet web), la numeración lo salta y
          // el total tiene que alcanzar al número más alto.
          const total = Math.max(totalByTipo[tipo] ?? 1, maxNumByTipo[tipo] ?? 0);
          // [Req 1] Un slot de chocolate (CH, o pallet con contenido chocolate) muestra "Chocolate"
          // como contenido en la etiqueta, aunque las categorías del grupo no lo incluyan.
          const esChoc   = tipo === 'CH' || String((slot as { contenido?: string }).contenido ?? '').toLowerCase().includes('chocolate');
          // Un pallet creado dentro de Comida, Aseo u Hogar dice solo esa (caso 20CTC, `categoriasDelPallet`).
          const delPallet = categoriasDelPallet(slot, allCategories);
          const slotCats = esChoc && !delPallet.some(c => /chocolate/i.test(c)) ? ['Chocolate', ...delPallet] : delPallet;
          // El nombre y la agrupación de SU tanda (65POF, 10/12/2026: Aseo 2 de Demian Sierra en la
          // 73961, Hogar 1 de Javiera Gonzalez en la 73940). Antes todas las etiquetas de la tarjeta
          // llevaban un solo nombre y la agrupación del PRIMER movimiento. Un pallet con varias tandas
          // —armado en «Todas»— o sin tanda sigue con lo de la tarjeta. Ver `nombrePorTanda.ts`.
          const suyas = tandasDelBatch(slot.batch);
          const nombre = nombreParaTandas(suyas, nombresDeTandaPorEncargado.get(group.stateKey) ?? new Map<string, string>(), label);
          const agrupacion = suyas.length === 1 && fullOps.some(o => o.batch === suyas[0]) ? suyas[0] : batch;
          labels.push({
            value: `${group.storeCod};${sanitizeForBarcode(nombre)};${refs};${tipo}${pNum};${cats}`,
            palletNum: pNum,
            total,
            storeCod: group.storeCod,
            pickerLabel: nombre,
            responsibleKey: group.key,
            allCategories: slotCats,
            totalPickers: allStoreGroups.length,
            stateKey: group.stateKey,
            tipo,
            slotId: slot.id,
            canonicalId: buildCanonicalId(tipo, pNum, group.storeCod, todayISO()),
            footerExtra: slot.refs || undefined,
            batch: agrupacion,
            finishedAt,
            secSlot: seccionDeSlot(slot),
            tipoTienda: etiquetaTipoTienda(catalogoTiendas[group.storeCod]?.tipo),
            zonaTienda: zonaDeTienda(catalogoTiendas[group.storeCod]),
            caja: cajaDeLaEtiqueta(tipo, slot.subtipo),
            // Lo impreso tiene que decir lo mismo que la vista previa de la tarjeta, que ya mostraba
            // la banda: este camino no le pasaba el día de la apertura.
            aperturaDia: aperturasPorCod.get(group.storeCod) ?? null,
            apertura: aperturaDelPallet(fullOps, slot.refs),
            // Por SU tanda y su sección, no por los refs: esos son los de todo el grupo.
            urgencia: urgenciaDelPallet(fullOps, { refs: slot.refs, tandas: suyas, seccion: seccionDeSlot(slot) }),
          });
        }
      }
    }
    return labels;
  }, [selectedCods, groupedByStore, allGroupedByStore, palletSlots, palletNumsBySlotId, pickerDisplayNames, duenoDeLaPestana, pickerBatch, catalogoTiendas, aperturasPorCod, nombresDeTandaPorEncargado, esTabCongelados]);

  // Formulario «Encargado manual» de una tienda (lo abre el botón del encabezado de la tienda).
  const renderFormManual = (cod: string) => addingManualCod !== cod ? null : (
      <div className="px-3 py-2.5 flex flex-wrap items-center gap-2 print:hidden" style={{ borderBottom: '1px solid var(--color-border)', background: '#fff' }}>
        <input
          type="text"
          autoFocus
          list="picking-nombres-conocidos"
          value={manualName}
          onChange={e => setManualName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') crearEncargadoManual(cod); if (e.key === 'Escape') setAddingManualCod(null); }}
          placeholder="Nombre del encargado (elige uno o escribe uno nuevo)"
          className="flex-1 text-[13px] px-3 py-1.5 rounded border"
          style={{ borderColor: 'var(--color-border)', maxWidth: 280 }}
        />
        {/* La sección solo se pregunta en "Todas". Dentro de una sección ya se sabe
            cuál es, así que ese espacio lo ocupa el Batch — el dato que ahí sí falta. */}
        {pideSeccion(sectionFilter, esTabCongelados) ? (
          <select
            value={manualSeccion}
            onChange={e => {
              const sec = e.target.value as SectionFilter;
              setManualSeccion(sec);
              // Si la unidad elegida no existe en la sección nueva, vuelve a su default.
              setManualTipo(t => (tiposDeUnidad(false, sec).includes(t) ? t : primeraUnidadPorDefecto(sec)));
            }}
            aria-label="Sección del encargado"
            className="text-[13px] px-2 py-1.5 rounded border cursor-pointer"
            style={{ borderColor: 'var(--color-border)', color: '#374151', background: '#fff' }}>
            <option value="all">Todas</option>
            <option value="comida">Comida</option>
            <option value="aseo">Aseo</option>
            <option value="hogar">Hogar</option>
            <option value="chocolates">Chocolates</option>
          </select>
        ) : (
          <input
            type="text"
            inputMode="numeric"
            value={manualBatch}
            onChange={e => setManualBatch(normalizarBatch(e.target.value))}
            onKeyDown={e => { if (e.key === 'Enter') crearEncargadoManual(cod); if (e.key === 'Escape') setAddingManualCod(null); }}
            placeholder="Batch (opcional)"
            aria-label="Número de batch"
            className="text-[13px] px-2 py-1.5 rounded border"
            style={{ borderColor: 'var(--color-border)', width: 130 }}
          />
        )}
        {/* Con qué unidad nace. Viene preseleccionada según la sección (Congelados →
            Caja Cartón, Chocolates → CH, el resto → P) y se puede cambiar. */}
        <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Primera unidad del encargado">
          <span className="text-[11px] text-slate-400 mr-0.5">Nace con</span>
          {tiposDeUnidad(manualSeccion === 'congelados', manualSeccion).map(t => {
            const nombre = NOMBRE_UNIDAD[t] ?? t;
            const activo = manualTipo === t;
            return (
              <button key={t} type="button" role="radio" aria-checked={activo}
                onClick={() => setManualTipo(t)} title={nombre}
                className="text-[12px] font-bold px-2 py-1 rounded cursor-pointer transition-all border"
                style={{
                  background:  activo ? 'var(--color-info)' : '#fff',
                  color:       activo ? '#fff' : '#64748B',
                  borderColor: activo ? 'var(--color-info)' : 'var(--color-border)',
                }}>
                {NOMBRE_CORTO_UNIDAD[t] ?? t}
              </button>
            );
          })}
        </div>
        <button onClick={() => crearEncargadoManual(cod)} disabled={!manualName.trim()}
          className="text-[13px] font-bold px-3 py-1.5 rounded cursor-pointer transition-all disabled:opacity-40"
          style={{ background: 'rgba(37,99,235,0.1)', color: '#2563EB', border: '1px solid rgba(37,99,235,0.3)' }}>
          Agregar
        </button>
        <button onClick={() => setAddingManualCod(null)}
          className="text-[13px] font-medium px-3 py-1.5 rounded cursor-pointer transition-all"
          style={{ color: '#64748B', background: 'transparent', border: 'none' }}>
          Cancelar
        </button>
      </div>
  );

  const abrirFormManual = (cod: string) => {
    const sec: SectionFilter = esTabCongelados ? 'congelados' : sectionFilter;
    setAddingManualCod(addingManualCod === cod ? null : cod);
    setManualName(''); setManualBatch(''); setManualSeccion(sec); setManualTipo(primeraUnidadPorDefecto(sec));
  };

  // Imprimir las etiquetas de una tienda: el primer toque arma, el segundo imprime.
  const tocarImprimirTienda = (cod: string) => {
    if (armedPrintTimerRef.current) clearTimeout(armedPrintTimerRef.current);
    if (armedPrintCod === cod) { setArmedPrintCod(null); void printStoreLabels(cod); return; }
    setArmedPrintCod(cod);
    armedPrintTimerRef.current = setTimeout(() => setArmedPrintCod(null), 2500);
  };

  // Seco y Congelados en escritorio (diseño empresarial): una tienda a la vez, en tabla. Arma los
  // datos con lo mismo que usan las tarjetas (propsDeTarjeta), así la tabla y el panel escriben
  // igual que ellas.
  const renderVistaOperacion = () => {
    const cong = esTabCongelados;
    const cod = tiendaActiva && selectedCods.includes(tiendaActiva) ? tiendaActiva : selectedCods[0];
    const allStore = allGroupedByStore[cod] ?? [];
    const storeGroups = (groupedByStore[cod] ?? []).filter(g => !ocultarSinAsignar(g, slotsByStateKey[g.stateKey]));
    const filas: FilaSeco[] = storeGroups.map(group => {
      const tarjeta = propsDeTarjeta(group, cod, allStore);
      const todas = group.operations.length > 0
        ? [...new Set(group.operations.flatMap(o => o.categories))]
        : categoriasDeSlotsManual(slotsByStateKey[group.stateKey] ?? []);
      const categorias = cong ? ['Congelados'] : todas.filter(c => c !== 'Congelados');
      const secciones = cong ? ['congelados' as SectionFilter] : seccionesDeFila(categorias);
      // Congelados solo cuenta cajas (tiposUnidad.ts); Seco, según las secciones de la fila.
      const unidades = cong ? tiposDeUnidad(true, 'all', tarjeta.palletsByTipo) : unidadesDeFila(secciones, sectionFilter, tarjeta.palletsByTipo);
      const escrito = pickerDisplayNames[group.stateKey];
      return {
        group, tarjeta, categorias, secciones, unidades,
        nota: cong ? null : notaUnidades(sectionFilter !== 'all' ? [sectionFilter] : secciones, unidades),
        nombre: tarjeta.displayName || group.key,
        subNombre: group.operations.length === 0 ? 'Encargado manual'
          : (tarjeta.tandas?.length ?? 0) > 1 ? `En Odoo: ${group.key} · ${tarjeta.tandas?.length} tandas`
          : escrito && escrito !== group.key ? `En Odoo: ${group.key}` : cong ? '' : 'Nombre de Odoo',
      };
    });

    // Operaciones de la pestaña: Seco sin las congeladas, Congelados solo esas.
    const ops = opsMap[cod] ?? [];
    const congeladas = new Set(filtrarOpsPorSeccion(ops, 'congelados'));
    const opsSeco = ops.filter(o => congeladas.has(o) === cong);
    const pickeables = opsSeco.filter(o => isPickeableState(o.state));
    const opsVista = filtrarOpsPorSeccion(opsSeco, sectionFilter);
    const sinAsignarOps = filtrarOpsPorSeccion(
      allStore.filter(g => g.key === 'Sin asignar').flatMap(g => g.operations).filter(o => congeladas.has(o) === cong), sectionFilter);

    const tot = filas.reduce((a, f) => {
      const t = totalesPorTipo(f.tarjeta.palletsByTipo);
      const kg = (['CC', 'CN'] as TipoCaja[]).reduce((x, k) => x + (f.tarjeta.pesoTotal?.[k]?.guardado?.total ?? 0), 0);
      return { P: a.P + t.P, B: a.B + t.B, CH: a.CH + t.CH, CC: a.CC + t.CC, CN: a.CN + t.CN, kg: a.kg + kg,
        total: a.total + t.total, sin: a.sin + sinImprimir(f.tarjeta.slots) };
    }, { P: 0, B: 0, CH: 0, CC: 0, CN: 0, kg: 0, total: 0, sin: 0 });
    const detalle = [tot.P && `${tot.P} P`, tot.B && `${tot.B} B`, tot.CH && `${tot.CH} CH`].filter(Boolean).join(' · ');
    const storeLabels = printableLabels.filter(l => l.storeCod === cod);
    const etiquetaSeccion: Record<string, string> = { all: 'Todas', comida: 'Comida', aseo: 'Aseo', hogar: 'Hogar', chocolates: 'Chocolates' };
    const hora = lastRefresh ? lastRefresh.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) : null;
    // Teléfono y handheld: las mismas filas en tarjetas con botones grandes (VistaTelefono).
    // Reciben lo mismo; VistaSeco ignora onElegirTiendas (en escritorio la lista está al lado).
    const Vista = (isDesktop ? VistaSeco : VistaTelefono) as typeof VistaTelefono;

    return (
      <>
        {/* Sugerencias del datalist "Encargado manual" — una sola vez, no por tienda */}
        <datalist id="picking-nombres-conocidos">
          {nombresConocidos.map(n => <option key={n} value={n} />)}
        </datalist>
        <Vista
          onElegirTiendas={() => setPanelView('stores')}
          onQuitarTienda={c => {
            void handleToggleStore(c);
            setEncargadoAbierto(null);
            if (selectedCods.length <= 1) setPanelView('stores'); // era la última: volver a elegir
          }}
          modo={cong ? 'congelados' : 'seco'}
          encabezado={{
            cod, nombre: nameFor(cod), tipo: tipoFor(cod),
            marca: cong ? { texto: 'Congelados', fondo: '#E3F6F9', color: '#0B6170' } : null,
            acento: cong ? '#1098AD' : undefined,
            tiendas: selectedCods.map(c => ({ cod: c, nombre: nameFor(c) })),
            onElegirTienda: c => { setTiendaActiva(c); setEncargadoAbierto(null); },
            onManual: () => abrirFormManual(cod),
            onActualizar: () => void fetchOpsForStore(cod),
            actualizando: loadingCods.includes(cod),
            actualizadoA: hora,
            // En una pestaña de sección, el botón igual imprime TODA la tienda: tiene que decirlo, o
            // «Imprimir 4» al lado de una tabla en 0 parece un error.
            imprimir: storeLabels.length > 0 ? { n: storeLabels.length, todaLaTienda: sectionFilter !== 'all', armado: armedPrintCod === cod, onClick: () => tocarImprimirTienda(cod) } : null,
            kpis: [
              { etiqueta: 'Operaciones realizadas', valor: pickeables.filter(o => o.state === 'done').length, detalle: `de ${pickeables.length}` },
              ...(cong ? [
                { etiqueta: 'Cajas contadas', valor: tot.CC + tot.CN,
                  detalle: [tot.CC && `${tot.CC} cartón`, tot.CN && `${tot.CN} negra${tot.CN !== 1 ? 's' : ''}`].filter(Boolean).join(' · ') },
                { etiqueta: 'Peso anotado', valor: formatoKg(tot.kg), detalle: 'kg' },
              ] : [
                { etiqueta: 'Encargados', valor: filas.length },
                { etiqueta: 'Unidades contadas', valor: tot.total, detalle },
              ]),
              { etiqueta: 'Etiquetas sin imprimir', valor: tot.sin, destacado: tot.sin > 0 },
            ],
            secciones: cong ? undefined : seccionesDeLaPestana(false).map(k => ({
              key: k, label: etiquetaSeccion[k] ?? k, color: COLOR_SECCION[etiquetaSeccion[k]],
              cuenta: filtrarOpsPorSeccion(opsSeco, k).length,
            })),
            seccion: sectionFilter,
            onSeccion: k => setSectionFilter(k as SectionFilter),
          }}
          sinAsignar={sinAsignarOps.length === 0 ? null : {
            n: sinAsignarOps.length,
            texto: `${sinAsignarOps.length} operación${sinAsignarOps.length !== 1 ? 'es' : ''} sin responsable en Odoo.`,
            detalle: `${sinAsignarOps.slice(0, 3).map(o => `${o.name} (${[o.categories.join(', '), o.lineCount ? `${o.lineCount} líneas` : ''].filter(Boolean).join(', ')})`).join(', ')}${sinAsignarOps.length > 3 ? ' y otras' : ''} no ${sinAsignarOps.length !== 1 ? 'generan' : 'genera'} etiqueta hasta que se asigne un picker en Odoo.`,
            onActualizar: () => void fetchOpsForStore(cod),
          }}
          otroDia={filas.filter(f => f.tarjeta.otroDia).length}
          numerosDeBodega={avisoNumerosDeBodega(cod, seqsBodega, cong ? ['CC', 'CN'] : ['P', 'B', 'CH'])}
          formManual={renderFormManual(cod)}
          cargando={loadingCods.includes(cod)}
          filas={filas}
          opsConEncargado={{ con: opsVista.length - sinAsignarOps.length, total: opsVista.length }}
          abierta={encargadoAbierto}
          onAbrir={setEncargadoAbierto}
          imprimirTodas={selectedCods.length > 1 && printableLabels.length > 0
            ? { tiendas: selectedCods.length, etiquetas: printableLabels.length, onClick: printAll } : null}
          actualizadoA={hora}
        />
      </>
    );
  };

  // Lo que necesita la tarjeta (o el panel) de un encargado: conteos y números recortados a la
  // sección activa, y los manejadores que escriben en la base. Lo usan la tarjeta del teléfono,
  // la de Congelados y la tabla de Seco con su panel lateral, para que las tres hagan lo mismo.
  const propsDeTarjeta = (group: PickerGroup, cod: string, allStore: PickerGroup[], stickerBelow = false): React.ComponentProps<typeof PickerGroupCard> => {
    // Slots/conteos/números RECORTADOS a la sección activa (o completos en "Todas"),
    // para que contador, chips e impresión de la card sean independientes por sección.
    const seccionActiva: Seccion | null = sectionFilter === 'all' ? null : (sectionFilter as Seccion);
    const allCardSlots = slotsByStateKey[group.stateKey] ?? [];
    const cardSlots = seccionActiva == null ? allCardSlots : allCardSlots.filter(s => seccionDeSlot(s) === seccionActiva);
    const nums = seccionActiva == null
      ? (assignedNumsByStateKey[group.stateKey] ?? [])
      : cardSlots.map(s => palletNumsBySlotId[s.id]).filter((n): n is number => n !== undefined).sort((a, b) => a - b);
    const cardPalletsByTipo = seccionActiva == null
      ? (palletsByTipoAndStateKey[group.stateKey] ?? {})
      : cardSlots.reduce<Record<string, number>>((acc, s) => { const t = claveUnidad(s.tipo || 'P', s.subtipo); acc[t] = (acc[t] ?? 0) + 1; return acc; }, {});
    // Congelados se determina por las categorías del propio grupo (no por el
    // filtro de página): en la vista "Todas" cada card debe mostrar SOLO Caja
    // Cartón/Caja Negra si es de Congelados, sin importar en qué columna cae.
    // Modo manual: sin operaciones de Odoo, cae a la sección real de sus pallets.
    const isCongelados = group.operations.length > 0
      ? group.operations.some(o => o.categories.includes('Congelados'))
      : allCardSlots.some(s => ladoDeUnidad(s) === 'congelados');
    // Para el CONTENIDO/refs del pallet (que lee Bodega/Sheets) usamos las operaciones
    // del grupo COMPLETO (no las recortadas por sección), para NO cambiar lo que Bodega
    // ve/escribe respecto a antes. La sección va aparte, en la columna `section`.
    // Completo DENTRO de la pestaña: sin recortar por la sección de Seco, pero sin las operaciones
    // del otro lado. Antes era la cuenta entera en la tienda, y una operación de Congelados volvía de
    // Congelados a los pallets de Seco (22-23/12/2026, ver `ladoDeUnidad.ts`).
    const opsDeLaCuenta = (allGroupedByStore[group.storeCod] ?? []).find(g => g.stateKey === group.stateKey)?.operations ?? group.operations;
    const fullOps = opsDeLaPestana(opsDeLaCuenta, esTabCongelados);
    const fullGroupCats = categoriasDelGrupo(fullOps, allCardSlots);
    // Un pallet MIXTO de este picker que lleva carga de esta pestaña pero se
    // cuenta en otra (o en ninguna). Sin aviso, acá se ve «0» y alguien lo
    // arma de nuevo: dos slots para una unidad. Ver `palletEnOtraSeccion.ts`.
    const ajenos = seccionActiva == null ? [] : palletsDeOtraSeccion(allCardSlots, seccionActiva);
    const destinoAviso = destinoDelAviso(ajenos);
    const textoAviso = textoDelAviso(ajenos);
    const botonAviso = textoDelBoton(destinoAviso);
    const avisoOtraSeccion = textoAviso && botonAviso && destinoAviso
      ? { texto: textoAviso, boton: botonAviso, onIr: () => setSectionFilter(destinoAviso) }
      : null;
    // El nombre por TANDA (11/12/2026). Con dos o más tandas de la cuenta en la tienda, cada una lleva
    // el suyo y la tarjeta muestra una fila por tanda. Con una, la tarjeta se ve como siempre, pero
    // muestra el nombre de esa tanda si lo tiene: manda sobre el de la tarjeta y pudo escribirlo la
    // Planilla. Ver `planilla/nombrePorTanda.ts`.
    const tandasDelEncargado = tandasPorEncargado.get(group.stateKey) ?? [];
    const propiosDeTanda = nombresDeTandaPorEncargado.get(group.stateKey) ?? new Map<string, string>();
    const deLaTarjeta = pickerDisplayNames[group.stateKey] || duenoDeLaPestana(group.key);
    const variasTandas = tandasDelEncargado.length > 1;
    const unaTanda = tandasDelEncargado.length === 1 ? tandasDelEncargado[0].tanda : null;
    const claveTanda = (t: string) => `${group.stateKey}|${t}`;
    const nombreDeLaTanda = (t: string) => nombresDeTanda[claveTanda(t)] || deLaTarjeta;
    const notaDeLaTanda = (t: string) => notaDeTarjeta(filaNombrePorTanda.get(claveTanda(t)));
    return {
      group: group,
      displayName: variasTandas
        ? tandasDistintas(tandasDelEncargado.map(t => nombreDeLaTanda(t.tanda))).join(' · ')
        : unaTanda ? nombreDeLaTanda(unaTanda) : deLaTarjeta,
      notaNombre: (unaTanda ? notaDeLaTanda(unaTanda) : null) ?? notaDeTarjeta(filaNombrePorClave.get(group.stateKey)),
      tandas: variasTandas ? tandasDelEncargado.map(t => {
        const nota = notaDeLaTanda(t.tanda);
        return { tanda: t.tanda, titulo: t.titulo, nombre: nombreDeLaTanda(t.tanda),
                 nota: nota ? `${t.titulo} ${nota.charAt(0).toLowerCase()}${nota.slice(1)}` : null };
      }) : undefined,
      // Elegir en una tanda escribe SOLO esa tanda y renombra solo sus pallets.
      onTandaNameChange: variasTandas ? (tanda: string, name: string) => {
        setNombresDeTanda(prev => ({ ...prev, [claveTanda(tanda)]: name }));
        upsertSessionState(group.stateKey, name, tipoNombreDeTanda(tanda));
        renamePickerSlots(group.stateKey, name, { tanda, soloTanda: true, congelados: esTabCongelados });
      } : undefined,
      // La vista previa de cada etiqueta, con el nombre de su tanda: lo mismo que se imprime.
      nombreDelSlot: (slot?: PalletSlot) => nombreParaTandas(tandasDelBatch(slot?.batch), propiosDeTanda, deLaTarjeta) || group.key,
      palletsByTipo: cardPalletsByTipo,
      avisoOtraSeccion: avisoOtraSeccion,
      sectionFilter: sectionFilter,
      isCongelados: isCongelados,
      adelanto: adelantoByCod[group.storeCod],
      otroDia: otroDiaGroupKeys.has(group.stateKey),
      batchValue: pickerBatch[group.stateKey] ?? '',
      onBatchChange: raw => setPickerBatchValue(group.stateKey, raw),
      pesoTotal: Object.fromEntries((['CH', 'CC', 'CN'] as TipoCaja[]).map(t => [t, {
                                raw: pesoTotalRaw[`${group.stateKey}::${t}`] ?? '',
                                guardado: pesoTotalGuardado[`${group.stateKey}::${t}`] ?? null,
                              }])),
      onPesoTotalChange: (t, raw) => setPesoTotalValue(group.stateKey, t, raw),
      onNameChange: name => {
                                // Si la cuenta tiene operaciones de los dos lados en esta tienda, la tarjeta
                                // la ven las dos pestañas: como nombre de la TARJETA, lo elegido acá lo
                                // tomaría también la otra antes que al dueño de su sección. Con una tanda,
                                // va solo a esa tanda, que es de este lado. Ver `tieneLosDosLados`.
                                const soloLaTanda = unaTanda !== null && tieneLosDosLados(opsDeLaCuenta);
                                if (!soloLaTanda) {
                                  setPickerDisplayNames(prev => ({ ...prev, [group.stateKey]: name }));
                                  upsertSessionState(group.stateKey, name, 'P');
                                }
                                // Con una tanda, también la suya: su nombre manda sobre el de la tarjeta,
                                // y una fila vieja de la tanda taparía lo que se acaba de elegir.
                                if (unaTanda) {
                                  setNombresDeTanda(prev => ({ ...prev, [claveTanda(unaTanda)]: name }));
                                  upsertSessionState(group.stateKey, name, tipoNombreDeTanda(unaTanda));
                                }
                                renamePickerSlots(group.stateKey, name, { tanda: unaTanda, soloTanda: false, congelados: esTabCongelados });
                              },
      onTipoPalletsChange: (clave, n) => {
                                // La interfaz cuenta por clave; la base guarda tipo y subtipo aparte.
                                const { tipo, subtipo } = partirClave(clave);
                                const current = cardPalletsByTipo[clave] ?? 0;
                                const delta = n - current;
                                const label = pickerDisplayNames[group.stateKey] || duenoDeLaPestana(group.key) || group.key;
                                // [Req 1] En la sección Chocolates el pallet ES de chocolate → forzar el
                                // contenido (aunque las categorías del grupo digan otra cosa). El tipo (P)
                                // no cambia; solo el contenido, que en la card de bodega se ve como "CH".
                                // `contenido`/refs se derivan del grupo COMPLETO de la pestaña (fullGroupCats/
                                // fullOps) para NO cambiar lo que Bodega/Sheets ve; la sección va aparte, en
                                // `section`. Dentro de Comida, Aseo u Hogar el pallet es de esa sección: lleva su
                                // contenido y solo sus operaciones (caso 20CTC, ver `cargaDePalletNuevo`).
                                // La unidad nueva es del lado de la PESTAÑA donde se arma: en Seco nunca nace
                                // «congelados» (22-23/12/2026). Ver `unidadNuevaDeLaPestana`.
                                const carga = unidadNuevaDeLaPestana({ esTabCongelados, sectionFilter, seccionActiva,
                                  opsDeLaPestana: fullOps, categorias: fullGroupCats });
                                const contenido = carga.contenido;
                                const seccionSlot: string | null = carga.section;
                                const groupRefs = carga.ops.map(o => o.name).join('+');
                                // El batch de Odoo del grupo. Se unen igual que las referencias,
                                // pero SIN repetir: varios movimientos del mismo batch son lo
                                // normal y escribirlo tres veces no agrega nada. Ver
                                // `hojaDespacho.ts`. Medido el 14/10: 84% de los movimientos
                                // traen batch, 84 distintos entre 126.
                                const groupBatch = unirBatches(carga.ops.map(o => o.batch));
                                // Nace con el nombre de SU tanda, si tiene uno propio. Ver `nombrePorTanda.ts`.
                                const nombreNuevo = nombreParaTandas(tandasDelBatch(groupBatch), propiosDeTanda, label);
                                if (delta > 0) {
                                  // Una caja nueva nace SIN peso: el total ya pesado era para las que
                                  // había, y repartirlo entre más sería inventar. La tarjeta avisa que
                                  // cambió la cantidad y pide volver a pesar (ver avisoCantidad).
                                  for (let i = 0; i < delta; i++) void addPalletSlot(group.stateKey, cod, nombreNuevo, tipo, contenido, groupRefs, seccionSlot, undefined, subtipo, groupBatch);
                                } else if (delta < 0) {
                                  for (let i = 0; i < -delta; i++) void removePalletSlot(group.stateKey, tipo, seccionActiva, subtipo);
                                }
                              },
      onRefreshOp: (op) => void refreshOp(op, cod),
      onPrint: () => printGroupLabels(group),
      refreshingId: refreshingId,
      totalPickers: allStore.length,
      assignedNums: nums,
      // Impreso = hay registro de impresión, O alguna etiqueta ya tiene su código (se le pone justo
      // al imprimir). Si el registro falló —sin señal, cola offline— las etiquetas igual salieron, y
      // el «−» tiene que pedir confirmación antes de borrar una unidad que ya lleva etiqueta pegada.
      isPrinted: printedKeys.has(group.stateKey) || allCardSlots.some(s => !!s.canonical_id),
      colsPerRow: colsPerRow,
      onPrintSelected: (slotIds) => printSelectedLabels(group.stateKey, slotIds),
      slots: cardSlots,
      stickerBelow: stickerBelow,
      lastPrint: printRecordByKey.get(group.stateKey),
      myName: profile?.full_name ?? '',
    };
  };

  // Un «?» (marco/Ayudita.tsx) pide la guía completa con un evento: así no hay que pasarle nada.
  useEffect(() => {
    const abrir = () => setAyudaAbierta(true);
    window.addEventListener(EVENTO_ABRIR_GUIA, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_GUIA, abrir);
  }, []);

  // Atajos de teclado (ver marco/ayuda.ts). No actúan mientras se escribe ni con un diálogo abierto.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ayudaAbierta || adelantoDialogOpen) return;
      const accion = accionDeTecla(e, estaEscribiendo(document.activeElement));
      if (!accion) return;
      e.preventDefault();
      if (accion.tipo === 'ayuda') { setAyudaAbierta(true); return; }
      if (accion.tipo === 'pestana') { setRightTab(accion.key); return; }
      // Buscar: la lista de tiendas solo está en Seco y Congelados.
      if (!usaSelectorDeTiendas(rightTab)) setRightTab('monitoreo');
      setPanelView('stores');
      setTimeout(() => document.getElementById('store-search')?.focus(), 0);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ayudaAbierta, adelantoDialogOpen, rightTab, setRightTab]);

  return (
    // Una sola lista de «Pickers y apoyos» para toda la pantalla: el selector de cada tarjeta y la
    // pestaña de Ajustes leen la misma. Ver `ajustes/PersonasContext.tsx`.
    <ProveedorPersonas duenos={canonicalNames} datos={personasPk}>
    <style dangerouslySetInnerHTML={{ __html: CSS_IMPRESION_ETIQUETAS }} />

    {/* Portal a document.body — escapa AppShell (overflow:hidden + transform:translateZ)
        y permite que break-after:page funcione con múltiples etiquetas */}
    {mounted && createPortal(
      <div id="picking-print-root" style={{ display: 'none' }}>
        {(selectionPrint
          ? etiquetasDeLaSeleccion(printableLabels, selectionPrint)
          : printOnlyStateKey
            ? printableLabels.filter(l => l.stateKey === printOnlyStateKey && (printOnlySection == null || l.secSlot === printOnlySection))
            : printOnlyStore
              ? printableLabels.filter(l => l.storeCod === printOnlyStore)
              : printableLabels
        ).map((label, idx) => (
          <BarcodeCard key={idx} {...label} labelConfig={labelConfig} copia={slotsCopia.has(label.slotId)} />
        ))}
      </div>,
      document.body
    )}

    <div className="pk fixed inset-0 flex flex-col overflow-hidden">

      {/* ── Franja superior ── */}
      <BarraSuperior tab={rightTab} online={isOnline} pendientes={pendientesCola}
        onVolverATiendas={panelView === 'planilla' && usaSelectorDeTiendas(rightTab) ? () => setPanelView('stores') : undefined}
        // Solo en escritorio: en teléfono el menú es la barra de abajo.
        menu={isDesktop
          ? { onTab: setRightTab, tiendasElegidas: selectedCods.length, onAyuda: () => setAyudaAbierta(true) }
          : undefined} />

      {/* ── Alerta cambios calendario ── vive en la campana de la barra desde el 10/11/2026. */}
      {notifCount > 0 && (
        <EnCampana id="picking-calendario" nivel="info"
          titulo={`Control Interno realizó ${notifCount} cambio${notifCount !== 1 ? 's' : ''} al calendario`}>
        <div className="flex-shrink-0 flex items-center gap-3 px-4 py-2.5 print:hidden"
          style={{ background: 'rgba(255,149,0,0.10)', borderBottom: '1px solid rgba(255,149,0,0.25)' }}>
          <Bell size={14} className="text-amber-600 shrink-0" />
          <div className="flex-1 text-[12px] text-amber-700 font-medium">
            Control Interno realizó {notifCount} cambio{notifCount !== 1 ? 's' : ''} al calendario
          </div>
          <button
            onClick={() => { cerrarCampana(); router.push('/despacho/config-tiendas'); }}
            className="text-[12px] font-semibold px-3 py-1 rounded shrink-0 cursor-pointer border"
            style={{ borderColor: 'rgba(217,119,6,0.35)', color: '#92400E', background: 'transparent' }}>
            Revisar
          </button>
        </div>
        </EnCampana>
      )}

      {/* ── Split body ── */}
      <div className="flex-1 flex overflow-hidden">

        {/* LEFT PANEL */}
        <div
          className={[
            'flex flex-col bg-white shrink-0 overflow-hidden',
            panelView === 'planilla' ? 'hidden lg:flex' : 'flex',
            isDesktop ? '' : 'w-full',
          ].join(' ')}
          style={isDesktop ? { width: selectorColapsado ? 0 : leftWidth } : undefined}
          aria-hidden={selectorColapsado || undefined}
          inert={selectorColapsado || undefined}
        >
          <StoreListPanel
            selectedCods={selectedCods}
            loadingCods={loadingCods}
            errorCods={errorCods}
            opsMap={opsMap}
            todayStores={todayStores}
            storesLoading={storesLoading}
            onToggleStore={handleToggleStore}
            onToggleGrupo={handleToggleGrupo}
            tiendaOverrides={tiendaOverrides}
            onOpenAdelanto={() => setAdelantoDialogOpen(true)}
            onDeleteAdelanto={handleDeleteAdelanto}
            onVerElegidas={() => setPanelView('planilla')}
            titulo={esTabCongelados ? 'Tiendas de congelados' : undefined}
          />
        </div>

        {ayudaAbierta && (
          <AyudaPanel onClose={() => setAyudaAbierta(false)} nombre={profile?.full_name}
            estado={() => ({
              pestana: rightTab, seccion: sectionFilter, tiendasElegidas: selectedCods, tiendaActiva,
              encargadoAbierto, vista: panelView, escritorio: isDesktop, enLinea: isOnline,
            })} />
        )}

        {adelantoDialogOpen && (
          <AgregarAdelantoDialog
            date={adelantoTodayISO()}
            creadoPor={profile?.full_name ?? undefined}
            onClose={() => setAdelantoDialogOpen(false)}
            onAdded={loadAdelantos}
            yaHoy={new Set(todayStores.map(t => t.cod))}
          />
        )}

        {/* RESIZE DIVIDER — desktop only */}
        {isDesktop && (
          <div
            role="button"
            tabIndex={0}
            aria-expanded={!selectorColapsado}
            aria-label={selectorColapsado ? 'Mostrar las tiendas' : 'Esconder las tiendas'}
            title={selectorColapsado ? 'Mostrar las tiendas' : 'Arrastra para ajustar · toca para esconder'}
            className="group flex-shrink-0 flex flex-col items-center justify-center gap-1.5 relative select-none z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"
            style={{ width: selectorColapsado ? 14 : 6, background: selectorColapsado ? '#FFFFFF' : 'transparent', borderLeft: '1px solid #E4E7EC', borderRight: selectorColapsado ? '1px solid #E4E7EC' : undefined, cursor: selectorColapsado ? 'pointer' : 'col-resize' }}
            onMouseDown={e => { if (selectorColapsado) return; handlePanelMouseDown(e); }}
            onTouchStart={e => { if (selectorColapsado) return; handlePanelTouchStart(e); }}
            onClick={() => setSelectorAbiertoManual(v => !v)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectorAbiertoManual(v => !v); } }}
          >
            <div className="absolute inset-0 group-hover:bg-blue-500/10 transition-colors duration-150" />
            <div className="flex flex-col gap-1 relative z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
              {[0, 1, 2].map(i => (
                <div key={i} className="w-[4px] h-[4px] rounded-full" style={{ background: '#94A3B8' }} />
              ))}
            </div>
            <span className="relative z-10 text-[10px] leading-none opacity-50 group-hover:opacity-100 transition-opacity" style={{ color: '#64748B' }} aria-hidden="true">
              {selectorColapsado ? '›' : '‹'}
            </span>
            <div className="flex flex-col gap-1 relative z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
              {[0, 1, 2].map(i => (
                <div key={i} className="w-[4px] h-[4px] rounded-full" style={{ background: '#94A3B8' }} />
              ))}
            </div>
          </div>
        )}

        {/* RIGHT PANEL */}
        <div className={[
          'flex flex-col flex-1 overflow-hidden min-w-0',
          panelView === 'stores' ? 'hidden lg:flex' : 'flex',
        ].join(' ')}>

          {/* Offline banner */}
          {!isOnline && (
            <div className="flex items-center gap-2 px-4 py-2 text-[12px] font-medium text-amber-800 bg-amber-50 border-b border-amber-200 print:hidden flex-shrink-0">
              <AlertTriangle size={13} className="shrink-0" />
              {/* Agregar pallets e imprimir SÍ se guardan: quedan en la cola de este equipo y se
                  envían al volver la señal. El aviso anterior decía lo contrario. */}
              <span>{textoSinConexion(pendientesCola)}</span>
            </div>
          )}


          {/* ── Tab content: Estadísticas ── */}
          {rightTab === 'estadisticas' && (
            <StatsTab hasOdoo={hasOdoo} odooDesactivado={odooDesactivado} canonicalNames={canonicalNames} escritorio={isDesktop}
              onAbrirConfig={() => setRightTab('configuracion')} />
          )}

          {/* ── Tab content: Actividad ── */}
          {rightTab === 'actividad' && (
            // En escritorio tiene que ser flex: VistaActividad (.pk-main, flex:1) solo queda del alto
            // de la pantalla —y su lista puede bajar— si este contenedor la estira. Sin flex crecía al
            // alto de todas las filas y este overflow-hidden cortaba las últimas (14 oct 2026).
            <div className={`flex-1 overflow-hidden min-h-0${isDesktop ? ' flex flex-col' : ''}`}>
              <ActivityTab
                live={{ printRecords, nameChanges, palletSlots, eventos: pickingEventos, supervisors: otherSupervisors }}
                lecturas={lecturas}
                onReintentar={() => void recargarHoy()}
                today={todayISO()}
                escritorio={isDesktop}
                nombreTienda={nameFor}
              />
            </div>
          )}

          {/* ── Tab content: Planilla (clave 'hoja': 'planilla' ya es un valor de `panelView`) ── */}
          {rightTab === 'hoja' && (
            // Mismo envoltorio que Actividad: el panel recorta y el hijo scrollea adentro. Acá el
            // `flex flex-col` va SIEMPRE, no solo en escritorio, porque la hoja tiene su propia
            // cabecera y pie fijos y necesita la cadena de altos también en el teléfono.
            <div className="flex-1 overflow-hidden min-h-0 flex flex-col">
              <PlanillaTab cods={codsPlanilla} aperturas={aperturasPorCod} />
            </div>
          )}

          {/* ── Tab content: Historial ── */}
          {rightTab === 'historial' && <HistorialTab allGroups={allGroups} nameChanges={nameChanges} records={printRecords} palletSlots={palletSlots} lecturas={lecturas} onRefresh={recargarHoy}
            escritorio={isDesktop} nombreTienda={nameFor} onAbrir={abrirEncargado} />}

          {/* ── Tab content: Configuración ── */}
          {rightTab === 'configuracion' && (
            <ConfigTab
              labelConfig={labelConfig}
              onLabelConfigChange={setLabelConfig}
              canonicalNames={canonicalNames}
              nombresOlas={nombresOlas}
              onCanonicalNamesChange={handleCanonicalNamesChange}
              colsPerRow={colsPerRow}
              onColsPerRowChange={handleColsPerRowChange}
              currentUserName={profile?.full_name ?? ''}
              escritorio={isDesktop}
            />
          )}

          {/* ── Tab content: Calendario (general, solo lectura) ──
             Sigue la sección activa: en Congelados muestra el Calendario de Congelados;
             en el resto (Seco/Aseo-Comida/Hogar/Chocolates/Todas), el Central. */}
          {rightTab === 'calendario' && isDesktop && (
            <VistaCalendario fuente={calFuente} onFuente={setCalFuente} nombreTienda={nameFor}
              onUsarHoy={usarTiendasDeHoy}
              vistaPorDia={<CalendarioColumnas readOnly forceGeneral source={calFuente} />} />
          )}
          {rightTab === 'calendario' && !isDesktop && (
            <div className="flex-1 overflow-y-auto min-h-0 p-3">
              <div className="flex gap-1.5 mb-3 print:hidden" role="group" aria-label="Calendario a mostrar">
                {([['despacho', 'Central'], ['congelados', 'Congelados']] as const).map(([k, label]) => (
                  <button key={k} onClick={() => setCalFuente(k)} aria-pressed={calFuente === k}
                    className="px-3.5 py-1.5 rounded text-[12px] font-medium cursor-pointer transition-all border"
                    style={{
                      background:  calFuente === k ? 'var(--color-info)' : '#fff',
                      color:       calFuente === k ? '#fff' : '#64748B',
                      borderColor: calFuente === k ? 'var(--color-info)' : 'var(--color-border)',
                    }}>
                    {label}
                  </button>
                ))}
              </div>
              <CalendarioColumnas readOnly forceGeneral source={calFuente} />
            </div>
          )}

          {/* ── Tab content: Monitoreo ── */}
          {(rightTab === 'monitoreo' || rightTab === 'congelados') && selectedCods.length > 0 && renderVistaOperacion()}
          {(rightTab === 'monitoreo' || rightTab === 'congelados') && selectedCods.length === 0 && (
            <div className="flex-1 overflow-y-auto min-h-0">
              <div className="flex flex-col items-center justify-center text-center px-8 py-12">
                <div className="mb-4 text-slate-200"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg></div>
                <div className="text-[16px] font-semibold text-slate-500 mb-1.5">Selecciona una o más tiendas</div>
                <div className="text-[13px] text-slate-400 max-w-sm mx-auto">
                  Elige las tiendas del panel izquierdo para gestionar sus operaciones.
                </div>
                {!hasOdoo && (() => {
                  // [M-07] Informativo, no error: el sistema está bien, Odoo está fuera. Mismo
                  // texto que Estadísticas, cambiando solo qué se pierde acá (ver avisoOdoo.ts).
                  const a = avisoOdoo(motivoOdoo(odooDesactivado), 'no se cargan las operaciones del día');
                  return (
                    <div className="mt-6 max-w-sm rounded-xl px-4 py-3 text-left inline-block"
                      style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                      <div className="text-[14px] font-bold text-slate-700">{a.titulo}</div>
                      <div className="text-[13px] text-slate-500 mt-0.5 leading-snug">{a.detalle}</div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Teléfono y handheld: las pestañas van abajo, al alcance del pulgar. */}
      {!isDesktop && <BarraInferior tab={rightTab} onTab={irAPestanaTelefono} onAyuda={() => setAyudaAbierta(true)} />}
    </div>
    </ProveedorPersonas>
  );
}
