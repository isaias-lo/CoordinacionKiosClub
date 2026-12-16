'use client';
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, Loader2, Truck, Check, RefreshCw, Search } from 'lucide-react';
import { nn } from '../utils/routing';
import { dkm, formatCod } from '../utils/helpers';
import { agruparCamionesPorEmpresa } from '../utils/empresaFlota';
import { tipoTienda } from '../utils/tipoTienda';
import { etiquetaCamion, avisosCamionNoHabilitado } from '../utils/zonaCamion';
import { puedeMoverCarga } from '../utils/cierrePorVehiculo';
import { enPool, flotaDePool, camionesExtra, grupoIndefinido, tiendasDelPool, POOLS, type PoolScope } from '../utils/poolsSeparados';
import { enElPool } from '../utils/pool';
import { podarVacias, tableroConTrabajo } from '../utils/asignacionIncremental';
import type { ConfigZonas } from '../utils/zonasTransporte';
import type { Vehiculo } from '../data/flota';
import type { TiendaInfo } from '../data/tiendas';
import type { Parada } from './ParadasAdicionales';
import { fechaChile } from '@/lib/fechaChile';
import { etiquetaTipoVehiculo } from '../utils/tipoVehiculo';
import { esVehiculoDePrueba, AVISO_PRUEBA } from '../utils/vehiculoPrueba';
import { excesoDe, confirmacionSobreCapacidad, confirmacionCargaSobreCapacidad, textoBotonCerrar, confirmacionVarios } from '../utils/sobreCapacidad';
import { visiblesEnTablero } from '../utils/flotaPorTablero';
import { resumenEmpresa, empiezaPlegada, alternarEmpresa, textoResumen } from '../utils/plegadoEmpresa';
import { FaseEnrutador } from './FaseEnrutador';
import type { FaseInfo } from '../utils/faseEnrutador';
import { estadoDeCarga, acomodarSegunRuta, moverEnLista, textoEstadoCarga } from '../utils/ordenCarga';
import { estadoCamion } from '../utils/estadoCamion';
import { palletsVisibles, type PesajeTienda } from '../utils/pesajePicking';
import { faltantes, textoFaltan, textoTripulacion, type Tripulacion } from '../utils/tripulacion';

interface StoreTag { c: string; p: number; b: number; }

interface Props {
  calT: Record<string, { on: boolean; p: number; b: number; c: number; ch: number; g?: string }>;
  flota: Vehiculo[];
  gps: Record<string, number[]>;
  tiendas: Record<string, TiendaInfo>;
  cd: number[];
  paradas?: Parada[];
  asignaciones: Record<string, StoreTag[]>;
  onAsignaciones: (a: Record<string, StoreTag[]>) => void;
  onCalcular: () => void;
  onEliminarParada?: (id: string) => void;
  /** [2ª VUELTA] Si se provee, cada camión con tiendas muestra "Cerrar camión" (registro por
   *  camión) y se OCULTA el botón batch de calcular. */
  /** Patentes elegidas para ESTE tablero. undefined = sin selección (comportamiento anterior).
   *  Separar esto de `on` es lo que hace que DESPACHO y CONGELADOS sean independientes. */
  seleccion?: ReadonlySet<string>;
  /** Agrega/saca un camión de este tablero. Con esto presente, los chips dejan de tocar el estado
   *  GLOBAL (`en servicio`) y pasan a mandar solo acá. */
  onToggleSeleccion?: (patente: string) => void;
  onCerrarCamion?: (patente: string) => void;
  /** Con un camión ya cerrado, abre su manifiesto guardado para verlo o reimprimirlo. Antes el
   *  botón decía «ver manifiesto» pero quedaba desactivado: no abría nada. */
  onVerManifiesto?: (patente: string) => void;
  /** Con un camión ya cerrado, lo reabre para corregirle la carga. Pregunta y valida afuera: acá
   *  solo se ofrece el botón. Sin esto (2ª vuelta) no se dibuja. */
  onReabrirCamion?: (patente: string) => void;
  /** [P4] Asigna lo que falta SIN tocar lo ya armado. Es el botón primario del pool. */
  onAsignar?: () => void;
  /** [P4] Rehace el tablero desde cero (destructivo). Secundario, y solo si ya hay trabajo. */
  onReasignarTodo?: () => void;
  iaLoading?: boolean;
  /** [Fase 2] Si se provee, muestra una tira para activar/desactivar camiones sin ir a FLOTA.
   *  El índice es el de `flota` (mismo que usa FLOTA → Vehículos). */
  onToggleFlota?: (idx: number) => void;
  /** [F2] patente → timestamp de última activación; ordena los camiones (el último marcado va primero). */
  ordenActivacion?: Record<string, number>;
  /** [Fase 3] Oculta el botón batch "Calcular" (para el tab 2ª VUELTA, que solo cierra por camión).
   *  En DESPACHO se deja visible aunque haya cierre por camión, para que Calcular sea opcional. */
  hideCalcular?: boolean;
  /** [Reestructura] Filtro de grupo: filtra qué tiendas se ven en el pool "Sin asignar"
   *  (RM/Costa/Regiones). No cambia las asignaciones ni los conteos totales. Sus pills se
   *  muestran en el header del pool (se movieron aquí desde el DespachoHeader). */
  /** [Pools] Pool activo. Regiones y RM/Costa se arman en momentos distintos del día. */
  pool?: PoolScope;
  onPool?: (p: PoolScope) => void;
  /** [Pools] Si el coordinador pidió ver toda la flota, no solo la habilitada para el pool. */
  todaLaFlota?: boolean;
  onTodaLaFlota?: (v: boolean) => void;
  /** Grupos activos del calendario (para el estado visual de las pills). */
  /** Click en una pill de grupo (Todas/RM/COSTA/REGIONES) — togglea y filtra. */
  /** Camión elegido para previsualizar su ruta en el mapa (antes de "Calcular"). */
  camionSeleccionado?: string | null;
  /** Km real (Google Directions) de esa preview, cuando el mapa ya la resolvió. */
  camionSeleccionadoKm?: number | null;
  onSelectTruck?: (patente: string | null) => void;
  /** Ref explícito al contenedor con scroll real (lo crea y lo attachea el padre —
   *  InputSection o RutasScreen — al div `overflow-y-auto` que envuelve este tablero).
   *  Reemplaza la búsqueda del ancestro scrolleable por DOM-walking, que podía fallar si
   *  el tablero estaba vacío al montar. Sin este prop cae al DOM-walk como fallback. */
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  /** [Cerrar en masa] Si se provee `onCerrarVarios`, cada tarjeta de camión cerrable muestra un
   *  checkbox y aparece una barra "Cerrar seleccionados" para cerrarlos todos de una. `cerrarSel`
   *  = patentes seleccionadas; `esCerrada(p)` = true si ya está cerrada (tarjeta en verde). */
  /** [2ª vuelta · «Ya resuelto»] Acción extra en la barra que ya aparece al seleccionar tiendas
   *  del pool. Se cuelga de esa selección en vez de poner un control en cada tarjeta: el gesto
   *  —marcar varias y tocar una acción— ya existe acá para mover a un camión, y agregarle una
   *  segunda salida no cambia nada para quien no la usa. Sin esta prop, la barra queda igual que
   *  antes, así que la pestaña de Despacho no se entera. */
  accionPool?: { label: string; onClick: (cods: string[]) => void };
  /** [Fase] Indicador 1-5 arriba de la columna de flota. Vivía FUERA del componente y solo en
   *  Despacho; acá lo ven los tres tableros. El cálculo sigue en `utils/faseEnrutador`. */
  fase?: FaseInfo;
  /** [Fondo/cola] Orden de ENTREGA por patente, cuando ya se calculó. Sin esto la tarjeta dice
   *  "sin ruta calculada" — que es la verdad la mayor parte del tiempo. */
  ordenRuta?: Record<string, string[]>;
  /** [Fondo/cola] Avisa que esta patente quedó con orden MANUAL: al cerrar no se recalcula. */
  onOrdenManual?: (patente: string) => void;
  /** Patentes cuyo orden de carga lo decidió una persona. */
  ordenManual?: Set<string>;
  cerrarSel?: Set<string>;
  onToggleCerrarSel?: (patente: string) => void;
  onCerrarVarios?: (patentes: string[]) => void;
  esCerrada?: (patente: string) => boolean;
  /** [E8] Config de zonas (capa 3): para la etiqueta zona·modo y el aviso de transportista por
   *  camión. Si no viene, la etiqueta cae al default geográfico y no se muestran avisos de zona. */
  zonasCfg?: ConfigZonas;
  /** [Tienda Terminada] Códigos (normalizados) que Bodega ya marcó terminada — SOLO para el
   *  tablero principal de DESPACHO. Sin esto (undefined), no se aplica ningún filtro extra: es
   *  el caso de Congelados y de 2ª VUELTA, que a propósito siguen mostrando todo lo que tiene
   *  carga, terminada o no. */
  terminadas?: ReadonlySet<string>;
  /** [Vista nueva] Diseño A («Un paso a la vez»): las mismas tiendas, camiones y acciones, con otra
   *  presentación — pool en filas, tarjetas con estado y cabina→puerta numerada. Solo cambia cómo se
   *  dibuja: cada botón y cada arrastre llama a lo mismo que en la vista clásica. */
  vistaA?: boolean;
  /** [Vista A · Congelados] Furgones de frío: la carga se mide en bultos (las cajas de Bodega
   *  Congelados llegan así) y el acento es el de la pestaña. La regla de exceso no cambia. */
  frio?: boolean;
  /** [Vista A · 2ª vuelta] Tablero de pendientes de un día anterior: acento morado, título del
   *  pool con su día de origen y, en cada camión abierto, cuánto le cabe todavía. */
  vuelta?: { poolTitulo: string; poolNota: string };
  /** [Despacho unificado] Pallets pesados y por pesar por tienda, desde Picking. Solo para mostrar:
   *  la tienda gris anticipa su carga y la verde avisa si quedó algo sin pesar. No entra a la
   *  capacidad, al arrastre ni al registro (ver `utils/pesajePicking.ts`). */
  pesaje?: Record<string, PesajeTienda>;
  /** [Despacho unificado, 15 dic 2026] Abre la lupa con lo que lleva la tienda (pallets por tipo,
   *  bultos con su producto, web, chocolates). Sin esto no se dibuja la lupa. */
  onVerDetalle?: (cod: string) => void;
  /** [Tripulación · 16 dic 2026] Conductor y pionetas del día de cada camión. Con esto la tarjeta
   *  los muestra y, si falta lo obligatorio, el botón de cerrar lleva a completarlos en vez de
   *  cerrar. Ver `utils/tripulacion.ts`. */
  tripulacionDe?: (patente: string) => Tripulacion | undefined;
  onEditarTripulacion?: (patente: string) => void;
  /** [Vista A] Los camiones se habilitan en Flota: en vez de «+ Sumar camión», un botón que lleva
   *  allá. Sin esto queda la tira de siempre. */
  onIrAFlota?: () => void;
}

function estimarKm(stores: StoreTag[], gps: Record<string, number[]>, cd: number[]): number {
  if (!stores.length) return 0;
  const enriched = stores.map(s => ({ ...s, _v: '' }));
  const ordered  = nn(enriched, gps, cd);
  let km = 0, prev = cd;
  ordered.forEach(t => { const g = gps[t.c]; if (g) { km += dkm(prev, g); prev = g; } });
  if (ordered.length && gps[ordered[ordered.length - 1].c]) km += dkm(prev, cd);
  return Math.round(km);
}

interface DraggingState extends StoreTag { from: string; }

/** Un toque sobre una tienda que todavía no se convierte en arrastre (ver handleTouchStart). */
interface EsperaToque {
  timer: number; el: HTMLElement; item: StoreTag; from: string;
  x0: number; y0: number; x: number; y: number;
}
/** Cuánto hay que mantener apretada una tienda para levantarla con el dedo. Con 250 ms, quien
 *  apoya el dedo, se detiene un instante y recién después desliza, levantaba la tienda en vez de
 *  hacer scroll (21/10/2026). 400 ms queda cerca del «mantener apretado» del propio teléfono. */
const ESPERA_TOQUE_MS = 400;
/** Lo que puede temblar el dedo durante la espera sin que cuente como scroll. */
const TOLERANCIA_TOQUE_PX = 10;

/* ── Pill de filtro de grupo del pool "Sin asignar" (Todas/RM/COSTA/REGIONES) — se movió aquí
   desde el DespachoHeader (barra global, al lado de Supervisor). ── */
// Dos estados, no tres: el pill filtra la vista y nada más. El tercer estado ("apagado", en gris)
// existía cuando además sacaba tiendas del despacho — y en gris no se distinguía "no estoy
// mirando este grupo" de "este grupo no va a salir hoy", que era justamente el problema.
function GroupPill({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={e => { e.stopPropagation(); onClick(); }}
      className={`h-[28px] px-2.5 rounded-[8px] text-[11px] font-bold transition-all border
        ${selected
          ? 'bg-knavy text-white border-knavy'
          : 'bg-white border-knavy/40 text-knavy/70 hover:border-knavy hover:text-knavy'}`}
    >
      {label}
    </button>
  );
}

export default function ManualDispatch({
  calT, flota, gps, tiendas, cd,
  paradas = [],
  asignaciones, onAsignaciones,
  onCalcular,
  onEliminarParada,
  seleccion,
  onToggleSeleccion,
  onCerrarCamion,
  onVerManifiesto,
  onReabrirCamion,
  onAsignar,
  onReasignarTodo,
  iaLoading,
  onToggleFlota,
  ordenActivacion,
  hideCalcular,
  pool: poolScope,
  onPool,
  todaLaFlota = false,
  onTodaLaFlota,
  camionSeleccionado = null,
  camionSeleccionadoKm = null,
  onSelectTruck,
  accionPool,
  scrollContainerRef,
  fase,
  ordenRuta,
  onOrdenManual,
  ordenManual,
  cerrarSel,
  onToggleCerrarSel,
  onCerrarVarios,
  esCerrada,
  zonasCfg,
  terminadas,
  pesaje,
  onVerDetalle,
  tripulacionDe,
  onEditarTripulacion,
  onIrAFlota,
  vistaA = false,
  frio = false,
  vuelta,
}: Props) {
  const A = vistaA;
  // [Vista A] Palabras y acento del tablero: Despacho arma camiones, Congelados arma furgones.
  const furgon = A && frio;
  const vehiculo = furgon ? 'furgón' : 'camión';
  const deVuelta = A && !!vuelta;
  const acento = furgon ? '#0E7490' : deVuelta ? '#5B21B6' : '#1B2A6B';
  // [Vista A] La tira de «Camiones activos» se abre con «+ Sumar camión». Solo es mostrar u ocultar.
  const [verActivos, setVerActivos] = useState(false);
  const [dragging,          setDragging]          = useState<DraggingState | null>(null);
  const [dragOver,          setDragOver]          = useState<string | null>(null);
  const [selected,          setSelected]          = useState<Set<string>>(new Set()); // P10b: multi-selección del pool
  const scrollRaf    = useRef<number | null>(null);
  const touchState   = useRef<{ active: boolean; item: StoreTag | null; from: string | null; ghost: HTMLElement | null }>({ active: false, item: null, from: null, ghost: null });
  const touchEspera  = useRef<EsperaToque | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // [Flota plegable] Qué empresas están plegadas. Se recuerda por navegador: con seis empresas, la
  // persona que trabaja siempre con dos no tiene por qué volver a plegar las otras cuatro cada vez.
  // La regla por defecto —plegada si no tiene carga— vive en utils/plegadoEmpresa.
  // [Fondo/cola] Qué fila se está arrastrando para reordenar DENTRO de un camión. Es un arrastre
  // distinto del de mover una tienda a otro camión: ese lo dispara el chip, este solo el asa.
  const [reordenando, setReordenando] = useState<{ patente: string; idx: number } | null>(null);

  function reordenarCarga(patente: string, desde: number, hasta: number) {
    const lista = asignaciones[patente] ?? [];
    if (desde === hasta) return;
    emitir({ ...asignaciones, [patente]: moverEnLista(lista, desde, hasta) });
    // Queda marcado como manual: a partir de acá el cierre NO recalcula este camión.
    onOrdenManual?.(patente);
  }

  const [plegadas, setPlegadas] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return {};
    try { return JSON.parse(localStorage.getItem('enrutador_empresas_plegadas') ?? '{}') as Record<string, boolean>; }
    catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem('enrutador_empresas_plegadas', JSON.stringify(plegadas)); } catch {}
  }, [plegadas]);
  const scrollerRef  = useRef<HTMLElement | null>(null);
  const ejecutarDropRef = useRef<((target: string, item: DraggingState) => void) | null>(null);

  // Contenedor con scroll real para el auto-scroll al arrastrar cerca del borde. Prioridad:
  // el ref explícito del padre (siempre correcto, no depende de que el tablero ya tenga
  // contenido). Fallback: DOM-walk buscando el ancestro con overflow-y scrolleable — menos
  // confiable (podía fallar si el tablero estaba vacío al montar), se mantiene por si algún
  // consumidor de ManualDispatch todavía no pasa scrollContainerRef.
  useEffect(() => {
    if (scrollContainerRef?.current) { scrollerRef.current = scrollContainerRef.current; return; }
    if (!dragging) return;
    let el = containerRef.current?.parentElement ?? null;
    while (el) {
      const { overflowY } = window.getComputedStyle(el);
      if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
        scrollerRef.current = el;
        break;
      }
      el = el.parentElement;
    }
  }, [dragging, scrollContainerRef]);

  // [Tienda Terminada] Se MUESTRAN todas las tiendas con carga de hoy, terminadas o no — así el
  // que arma rutas sabe de entrada cuántas van a salir, en vez de descubrirlas de a poco. Las que
  // Bodega no marcó terminada se pintan más claras y NO se pueden arrastrar a un camión (ver
  // `StoreTagComp`/`ejecutarDrop`/`moveSelectedTo`): entran al pool recién cuando Bodega confirma
  // que la tienda está cerrada. Antes se ocultaban del todo, pero eso escondía carga real que el
  // coordinador necesitaba anticipar (pedido 2026-09-08).
  const tiendasActivas = Object.keys(calT)
    .filter(c => enElPool(calT[c]))
    .map(c => ({ c, p: calT[c].p + (calT[c].c ?? 0), b: calT[c].b, ch: calT[c].ch ?? 0 }));

  const paradasConGps = paradas.filter(p => p.gps);

  const asignadasSet = new Set(Object.values(asignaciones).flat().map(s => s.c));
  const pool         = tiendasActivas.filter(t => !asignadasSet.has(t.c));
  const paradasPool  = paradasConGps.filter(p => !asignadasSet.has(p.id));
  // [Pools] Solo se muestran las tiendas del pool activo. Es un filtro de VISTA: los conteos, la
  // capacidad y el registro siguen viendo el día completo.
  // Sin selector de pool se muestra TODO: filtrar a un default escondía tiendas sin forma de
  // llegar a ellas. Ver `tiendasDelPool`.
  const poolMostrado = tiendasDelPool(pool, c => calT[c]?.g, poolScope);
  // De lo mostrado, lo que YA se puede arrastrar a un camión (terminada en Bodega, o sin filtro
  // configurado — Congelados/2ª vuelta). Es lo que cuenta "Asignar N"/"restantes": lo demás está
  // visible pero todavía no es carga real para rutear.
  const poolAsignable = poolMostrado.filter(t => !terminadas || terminadas.has(t.c));
  // ¿Hay algo armado? Cuenta CONTENIDO, no llaves: el tablero deja patentes con lista vacía.
  const hayTrabajo = tableroConTrabajo(asignaciones);

  const extGps: Record<string, number[]> = { ...gps };
  paradasConGps.forEach(p => { extGps[p.id] = p.gps; });

  // [F2] Orden por recencia de activación: el último camión marcado va primero (izq→der).
  const ordAct = ordenActivacion ?? {};
  const porRecencia = (a: Vehiculo, b: Vehiculo) => (ordAct[b.p] ?? 0) - (ordAct[a.p] ?? 0);
  // [Pools] Cada pool ofrece los camiones de las empresas habilitadas para sus zonas (Config →
  // Transportistas). Se suman los que ya llevan carga aunque no correspondan: o se tomaron como
  // excepción, o cambió la config con el día armado — esconderlos dejaría carga fuera de la vista.
  // Los camiones de ESTE tablero: en servicio Y elegidos acá. Sin `seleccion` se comporta como
  // antes (todos los que están en servicio) — ver utils/flotaPorTablero.
  const activos    = visiblesEnTablero(flota, seleccion);
  const ofrecidos  = todaLaFlota || !poolScope ? activos : flotaDePool(activos, poolScope, zonasCfg);
  const extraZona  = todaLaFlota ? [] : camionesExtra(activos, ofrecidos, asignaciones);
  // [Bug carga invisible] Apagar un camión no le saca la carga (el tablero solo se ACUMULA, ver
  // `flotaConCapacidadRestante`/preflightCierre): si ese camión desaparecía del tablero, sus
  // tiendas quedaban invisibles — ni en su columna (no se dibuja) ni en el pool (siguen en
  // `asignadasSet`). Reportado 2026-09-08: 10 tiendas asignadas repartidas en varios camiones,
  // con solo 2 activos, se veían solo 4. Se muestran igual, para que el coordinador las note y
  // decida: reactivar el camión o mover la carga a uno activo.
  // "Apagado" ahora es "fuera de ESTE tablero": un camión que se sacó de acá pero todavía tiene
  // carga se sigue mostrando, o sus tiendas quedarían invisibles (ni en su columna ni en el pool).
  const fueraDelTablero = (v: Vehiculo) => (seleccion ? !seleccion.has(v.p) : !v.on);
  const extraApagados = flota.filter(v => fueraDelTablero(v) && (asignaciones[v.p]?.length ?? 0) > 0);
  const extra      = [...extraZona, ...extraApagados];
  const flotaDisp  = [...ofrecidos, ...extra].sort(porRecencia);
  const ocultos    = activos.length - (ofrecidos.length + extraZona.length);

  // [Despacho unificado] Tocar el renglón marca la tienda. Un dedo que mantuvo, levantó la tienda y
  // la soltó en el mismo lugar también termina en un `click`: sin este corte, soltar una tienda la
  // dejaba marcada sin querer.
  const finArrastreRef = useRef(0);

  // P10b: mover todas las tiendas seleccionadas a una patente (o de vuelta al pool) de una vez
  function toggleSelect(code: string) {
    if (Date.now() - finArrastreRef.current < 600) return;
    setSelected(prev => {
      const n = new Set(prev);
      if (n.has(code)) n.delete(code); else n.add(code);
      return n;
    });
  }
  function clearSel() { setSelected(new Set()); }

  // [Camión cerrado = congelado] Un camión cerrado ya emitió su manifiesto y su QR: la carga que
  // lleva es un hecho registrado, no una propuesta. Mover tiendas después del cierre deja el papel
  // y la pantalla diciendo cosas distintas, sin ningún aviso — una tienda agregada no va en el
  // manifiesto (nadie la carga) y una sacada sí (el chofer la busca y no está). Por eso se bloquean
  // las dos direcciones: no se le puede meter carga NI sacársela.
  // Publica el tablero PODADO. Las patentes con lista vacía no son ruido inocente: el tablero se
  // guarda en `shared_session_state` y se sincroniza entre dispositivos, y eran justo las que
  // hacían que "¿el tablero está vacío?" —que contaba llaves— diera false para siempre, dejando
  // sin asignar todo lo que Bodega registrara después.
  const emitir = (a: Record<string, StoreTag[]>) => onAsignaciones(podarVacias(a));

  const bloqueada = (patente: string) => !puedeMoverCarga(esCerrada ?? (() => false), patente);
  const avisarCerrado = (patente: string) =>
    alert(`🔒 ${patente} ya está cerrado: su manifiesto y su QR están emitidos.\n\nPara cambiar su carga hay que reabrirlo desde el manifiesto.`);
  // [Tienda Terminada] Defensa además del `draggable={false}` del chip: aunque algo dispare un
  // drop igual (touch, selección múltiple), una tienda sin terminar no puede entrar a un camión.
  const noTerminada = (code: string) => !!terminadas && !terminadas.has(code);
  const avisarNoTerminada = (code: string) =>
    alert(`⏳ ${formatCod(code)} todavía no está marcada "Tienda Terminada" en Bodega.\n\nSu carga puede seguir creciendo — recién se puede asignar a un camión cuando Bodega la cierre.`);

  function moveSelectedTo(target: string) {
    const codes = [...selected];
    if (codes.length === 0) return;
    if (bloqueada(target)) { avisarCerrado(target); return; }
    // Ninguna de las seleccionadas puede venir de un camión ya cerrado.
    const origenCerrado = Object.keys(asignaciones).find(
      plate => bloqueada(plate) && (asignaciones[plate] || []).some(s => codes.includes(s.c)),
    );
    if (origenCerrado) { avisarCerrado(origenCerrado); return; }
    const newAsig: Record<string, StoreTag[]> = {};
    Object.keys(asignaciones).forEach(plate => {
      newAsig[plate] = (asignaciones[plate] || []).filter(s => !codes.includes(s.c));
    });
    const findTag = (code: string): StoreTag | null => {
      const inPool = pool.find(t => t.c === code);
      if (inPool) return inPool;
      const inParada = paradasPool.find(p => p.id === code);
      if (inParada) return { c: inParada.id, p: inParada.p, b: inParada.b };
      for (const plate of Object.keys(asignaciones)) {
        const f = (asignaciones[plate] || []).find(s => s.c === code);
        if (f) return f;
      }
      return null;
    };
    const tags = codes.map(findTag).filter((t): t is StoreTag => !!t);
    if (target !== 'pool') {
      const sinTerminar = codes.find(noTerminada);
      if (sinTerminar) { avisarNoTerminada(sinTerminar); return; }
      const vehicle = flota.find(v => v.p === target);
      const cap     = vehicle?.c || 10;
      const current = newAsig[target] || [];
      const usedP   = current.reduce((s, t) => s + t.p, 0);
      const addP    = tags.reduce((s, t) => s + t.p, 0);
      // El exceso avisa, no bloquea — el mismo criterio que ya rige al cerrar. Ver
      // utils/sobreCapacidad: la capacidad de la flota es una referencia, y la salida que quedaba
      // (subirle la capacidad al camión en Flota) le cambia la regla al motor para siempre.
      // `current` ya viene sin las seleccionadas, así que `usedP + addP` es el total que quedaría.
      const excesoCarga = excesoDe(usedP + addP, cap);
      if (excesoCarga && !confirm(confirmacionCargaSobreCapacidad(target, excesoCarga))) return;
      const existing = new Set(current.map(s => s.c));
      newAsig[target] = [...current, ...tags.filter(t => !existing.has(t.c))];
    }
    emitir(newAsig);
    clearSel();
    setDragging(null);
    setDragOver(null);
  }

  function ejecutarDrop(target: string, item: DraggingState) {
    // Si arrastras una tienda que está en la selección múltiple, mueve todo el grupo
    if (selected.size > 0 && selected.has(item.c)) { moveSelectedTo(target); return; }
    const { from, ...store } = item;
    // Ver `bloqueada`: un camión cerrado no admite carga nueva ni suelta la que ya lleva.
    if (bloqueada(target)) { avisarCerrado(target); setDragging(null); setDragOver(null); return; }
    if (bloqueada(from))   { avisarCerrado(from);   setDragging(null); setDragOver(null); return; }
    if (target !== 'pool' && noTerminada(store.c)) {
      avisarNoTerminada(store.c); setDragging(null); setDragOver(null); return;
    }
    const newAsig = { ...asignaciones };
    if (from !== 'pool') {
      newAsig[from] = (newAsig[from] || []).filter(s => s.c !== store.c);
    }
    if (target !== 'pool') {
      const currentP = (newAsig[target] || []).filter(s => s.c !== store.c);
      const vehicle  = flota.find(v => v.p === target);
      const cap      = vehicle?.c || 10;
      const usedP    = currentP.reduce((s, t) => s + t.p, 0);
      // Igual que arriba: se avisa y decide quien está en el andén. Dos cuidados:
      //   · Mover una tienda DENTRO del mismo camión no cambia su carga — no hay nada que preguntar.
      //     Sin esto, un camión que ya venía pasado (la carga crece en Bodega DESPUÉS de asignar)
      //     preguntaba por un reordenamiento que no suma ni un pallet.
      //   · Al cancelar hay que soltar el arrastre. El bloqueo anterior volvía sin limpiarlo y el
      //     resaltado del camión quedaba pegado.
      const excesoCarga = target === from ? null : excesoDe(usedP + store.p, cap);
      if (excesoCarga && !confirm(confirmacionCargaSobreCapacidad(target, excesoCarga))) {
        setDragging(null); setDragOver(null); return;
      }
      newAsig[target] = [...currentP, store];
    } else {
      if (from !== 'pool') newAsig[from] = (newAsig[from] || []).filter(s => s.c !== store.c);
    }
    emitir(newAsig);
    setDragging(null);
    setDragOver(null);
  }

  ejecutarDropRef.current = ejecutarDrop;

  function handleDragStart(e: React.DragEvent, store: StoreTag, from: string) {
    // No se arrastra desde un camión cerrado: se corta acá para que ni siquiera arranque el gesto.
    if (bloqueada(from)) { e.preventDefault(); return; }
    setDragging({ ...store, from });
    e.dataTransfer.effectAllowed = 'move';
  }

  function handleDrop(e: React.DragEvent, target: string) {
    e.preventDefault();
    if (!dragging) return;
    ejecutarDrop(target, dragging);
  }

  function handleDragLeave(e: React.DragEvent) {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(null);
  }

  function handleDragEnd() { setDragging(null); setDragOver(null); }

  // [Scroll en tablet] El arrastre con el dedo arranca recién al MANTENER apretada la tienda.
  // Antes arrancaba apenas se tocaba, y como en la vista nueva cada tienda del pool es una fila de
  // todo el ancho, casi cualquier toque caía sobre una: el dedo agarraba la tienda en vez de mover
  // la página y no había forma de hacer scroll. Ahora, si el dedo se desliza antes de la espera, es
  // un scroll normal; si se queda quieto, se levanta la tienda como siempre.
  function handleTouchStart(e: React.TouchEvent, store: StoreTag, from: string) {
    if (bloqueada(from)) return; // ver handleDragStart: un camión cerrado no suelta carga
    const touch = e.touches[0];
    if (!touch) return;
    cancelarEspera();
    const el = e.currentTarget as HTMLElement;
    const espera = touchEspera.current = {
      timer: 0, el, item: store, from,
      x0: touch.clientX, y0: touch.clientY, x: touch.clientX, y: touch.clientY,
    };
    espera.timer = window.setTimeout(() => {
      if (touchEspera.current !== espera) return;
      touchEspera.current = null;
      levantarTienda(espera);
    }, ESPERA_TOQUE_MS);
  }

  function cancelarEspera() {
    if (touchEspera.current) window.clearTimeout(touchEspera.current.timer);
    touchEspera.current = null;
  }

  function levantarTienda({ el, item: store, from, x, y }: EsperaToque) {
    if (!el.isConnected) return;
    const rect  = el.getBoundingClientRect();
    const w     = Math.min(rect.width, 150);

    const ghost = el.cloneNode(true) as HTMLElement;
    ghost.style.cssText = [
      'position:fixed',
      `left:${x - w / 2}px`,
      `top:${y - rect.height / 2}px`,
      `width:${w}px`,
      'pointer-events:none',
      'opacity:0.88',
      'z-index:9999',
      'border-radius:6px',
      'transform:scale(1.08)',
      'box-shadow:0 8px 28px rgba(0,0,0,0.22)',
      'transition:none',
    ].join(';');
    document.body.appendChild(ghost);
    navigator.vibrate?.(10);

    touchState.current = { active: true, item: store, from, ghost };
    setDragging({ ...store, from });
  }

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    function onTouchMove(e: TouchEvent) {
      const espera = touchEspera.current;
      if (espera && e.touches[0]) {
        // Todavía no se levantó la tienda: si el dedo ya se movió, es scroll y se deja pasar.
        espera.x = e.touches[0].clientX; espera.y = e.touches[0].clientY;
        if (Math.hypot(espera.x - espera.x0, espera.y - espera.y0) > TOLERANCIA_TOQUE_PX) cancelarEspera();
        return;
      }
      if (!touchState.current.active) return;
      e.preventDefault();
      const touch = e.touches[0];
      const { ghost } = touchState.current;

      if (ghost) {
        const w = parseFloat(ghost.style.width) || 120;
        ghost.style.left = `${touch.clientX - w / 2}px`;
        ghost.style.top  = `${touch.clientY - 18}px`;
        ghost.style.pointerEvents = 'none';
      }

      const el = document.elementFromPoint(touch.clientX, touch.clientY);
      if (ghost) ghost.style.pointerEvents = '';
      const zone = el?.closest('[data-dropzone]') as HTMLElement | null;
      // Un camión cerrado no se resalta: el drop se va a rechazar, no hay que insinuar lo contrario.
      setDragOver(zone && !zone.dataset.cerrado ? zone.dataset.dropzone! : null);

      const ZONE = 80, SPEED = 7;
      const scroller = scrollerRef.current ?? window;
      if (touch.clientY < ZONE) scroller.scrollBy(0, -SPEED);
      else if (touch.clientY > window.innerHeight - ZONE) scroller.scrollBy(0, SPEED);
    }

    function onTouchEnd(e: TouchEvent) {
      cancelarEspera();
      if (!touchState.current.active) return;
      finArrastreRef.current = Date.now();
      const touch = e.changedTouches[0];
      const { ghost, item, from } = touchState.current;

      if (ghost) {
        ghost.style.pointerEvents = 'none';
        const el   = document.elementFromPoint(touch.clientX, touch.clientY);
        const zone = el?.closest('[data-dropzone]') as HTMLElement | null;
        if (zone && item && from) {
          ejecutarDropRef.current?.(zone.dataset.dropzone!, { ...item, from });
        }
        ghost.remove();
      }

      touchState.current = { active: false, item: null, from: null, ghost: null };
      setDragging(null);
      setDragOver(null);
    }

    // El sistema cortó el gesto (llamada, alerta): se suelta la tienda sin moverla.
    function onTouchCancel() {
      cancelarEspera();
      if (!touchState.current.active) return;
      touchState.current.ghost?.remove();
      touchState.current = { active: false, item: null, from: null, ghost: null };
      setDragging(null);
      setDragOver(null);
    }

    container.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd);
    document.addEventListener('touchcancel', onTouchCancel);
    return () => {
      cancelarEspera();
      container.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('touchcancel', onTouchCancel);
    };
  }, []);

  useEffect(() => {
    function onDragOver(e: DragEvent) {
      const ZONE = 80, SPEED = 8;
      cancelAnimationFrame(scrollRaf.current!);
      const scroller = scrollerRef.current ?? window;
      if (e.clientY < ZONE) {
        scrollRaf.current = requestAnimationFrame(function scroll() {
          scroller.scrollBy(0, -SPEED);
          scrollRaf.current = requestAnimationFrame(scroll);
        });
      } else if (e.clientY > window.innerHeight - ZONE) {
        scrollRaf.current = requestAnimationFrame(function scroll() {
          scroller.scrollBy(0, SPEED);
          scrollRaf.current = requestAnimationFrame(scroll);
        });
      }
    }
    function stopScroll() { cancelAnimationFrame(scrollRaf.current!); }
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('dragend', stopScroll);
    document.addEventListener('drop', stopScroll);
    return () => {
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('dragend', stopScroll);
      document.removeEventListener('drop', stopScroll);
      cancelAnimationFrame(scrollRaf.current!);
    };
  }, []);

  function removeStore(plate: string, cod: string) {
    // La X de un chip es otra forma de sacar carga: si el camión ya cerró, la tienda seguiría en el
    // manifiesto impreso aunque desaparezca de la pantalla.
    if (bloqueada(plate)) { avisarCerrado(plate); return; }
    emitir({ ...asignaciones, [plate]: (asignaciones[plate] || []).filter(s => s.c !== cod) });
  }

  function getMetrics(plate: string, vehicle: Vehiculo) {
    const stores = asignaciones[plate] || [];
    const tp  = stores.reduce((s, t) => s + t.p, 0);
    const tb  = stores.reduce((s, t) => s + t.b + ((t as { ch?: number }).ch ?? 0), 0);
    const cap = vehicle?.c || 10;
    const pct = cap > 0 ? tp / cap : 0;
    const kmEst = estimarKm(stores, extGps, cd);
    return { tp, tb, cap, pct, kmEst, overCap: tp > cap };
  }

  const pendientesTotal = pool.length + paradasPool.length;
  const issues: string[] = [];
  if (pendientesTotal > 0) issues.push(`${pendientesTotal} parada${pendientesTotal > 1 ? 's' : ''} sin asignar`);
  flotaDisp.forEach(v => {
    const m = getMetrics(v.p, v);
    if (m.overCap) issues.push(`${v.p} excede capacidad (${m.tp}/${m.cap}p)`);
  });

  // El total del día suma solo las RUTAS. Los camiones de consolidación (Regiones) se cuentan
  // aparte: sus km no son un recorrido y arruinaban el número.
  // [E8] Consolidación = una SOLA definición: la etiqueta zona·modo del camión (config-driven, con la
  // zona por latitud). El encabezado excluye del total de km los mismos camiones que la tarjeta oculta.
  const esConsol      = (p: string) => etiquetaCamion(asignaciones[p] || [], tiendas, gps, cd, zonasCfg)?.modo === 'consolidacion';
  const totalEstKm    = flotaDisp.filter(v => !esConsol(v.p)).reduce((s, v) => s + getMetrics(v.p, v).kmEst, 0);
  const camsConsol    = flotaDisp.filter(v => (asignaciones[v.p] || []).length && esConsol(v.p));
  const tiendasConsol = camsConsol.reduce((s, v) => s + (asignaciones[v.p] || []).length, 0);
  const tiendasCount  = tiendasActivas.length + paradasConGps.length;
  const isSelected    = dragging !== null;
  const hasSelection  = selected.size > 0;

  return (
    <div className={`space-y-3 ${A ? 'contenedor' : ''}`} ref={containerRef}>
      {!A && tiendasCount > 0 && (
        <div className="flex gap-2 text-[11px] text-kmuted bg-kbg rounded-kios2 px-3 py-2">
          <span><span className="font-semibold text-ktext">{tiendasCount}</span> tiendas ·</span>
          <span><span className="font-semibold text-ktext">{tiendasCount - pool.length}</span> asignadas</span>
          {totalEstKm > 0 && <><span>·</span><span><span className="font-semibold text-ktext">~{totalEstKm} km</span> en ruta</span></>}
          {tiendasConsol > 0 && <><span>·</span><span><span className="font-semibold text-ktext">{tiendasConsol}</span> a Regiones (sin ruta)</span></>}
        </div>
      )}



      {/* [Rediseño] Dos columnas: las tiendas a la izquierda, la flota a la derecha.
          Antes era una sola columna apilada —chips, pool, tarjetas—, así que asignar obligaba a
          scrollear entre la tienda y el camión al que iba: el origen y el destino del arrastre no
          cabían juntos en pantalla.
          La izquierda queda pegada (`sticky`) para que el pool siga a la vista mientras se recorre
          la flota. En teléfono se apila igual que siempre, en una sola columna.
          Las tres pestañas —Despacho, Congelados y 2ª Vuelta— usan ESTE componente, así que las
          tres cambian juntas. */}
      {/* En la vista nueva las dos columnas dependen del ancho real del tablero (`cq-md`), no de la
          pantalla: en una tablet vertical con el mapa plegado caben lado a lado, y con el mapa
          abierto se apilan en vez de quedar en dos columnas de 200 px. */}
      <div className={`grid grid-cols-1 gap-3 items-start ${A ? 'cq-md:grid-cols-[300px_minmax(0,1fr)] cq-md:gap-4' : 'lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]'}`}>
        <div className={`min-w-0 ${A ? 'cq-md:sticky cq-md:top-0' : 'lg:sticky lg:top-0'}`}>
          {/* [Rediseño] El rótulo y el aviso viven en ESTA columna, no a lo ancho.
              Con el aviso centrado arriba, la columna izquierda quedaba vacía y no se entendía para
              qué era: parecía espacio desaprovechado en vez de el lugar de las tiendas. */}
          {!A && <div className="flex items-center gap-2 mb-2 px-0.5">
            <span className="text-[12px] font-extrabold uppercase tracking-wide text-ktext">Tiendas</span>
            {tiendasCount > 0 && (
              <span className="text-[11px] text-kmuted font-semibold">
                · {pool.length} sin asignar de {tiendasCount}
              </span>
            )}
          </div>}
          {tiendasCount === 0 && (
            <div className="bg-kbg border border-dashed border-black/[0.14] rounded-kios2 px-3 py-6 text-[13px] text-kmuted text-center">
              Acá van a aparecer las tiendas.
              <div className="mt-1 text-[12px] text-kmuted/70">Activalas arriba e ingresá sus pallets para comenzar.</div>
            </div>
          )}
      {tiendasCount > 0 && (
        <div
          data-dropzone="pool"
          style={{
            boxShadow: dragOver === 'pool'
              ? '0 0 0 2px rgba(27,42,107,0.25), 0 2px 12px rgba(27,42,107,0.10)'
              : '0 1px 3px rgba(0,0,0,0.06)',
          }}
          className={`${A ? 'rounded-[16px]' : 'rounded-[14px]'} border-[1.5px] transition-all mb-4 ${dragOver === 'pool' ? 'border-knavy bg-knavy/[0.03]' : 'border-black/[0.09] bg-white'}`}
          onDragOver={e => { e.preventDefault(); setDragOver('pool'); }}
          onDrop={e => { e.preventDefault(); if (dragging) ejecutarDrop('pool', dragging); }}
          onDragLeave={handleDragLeave}
          onClick={() => { if (dragging) ejecutarDrop('pool', dragging); }}
        >
          {A ? (
            <div className="px-4 pt-3.5 pb-3 border-b border-black/[0.07] flex flex-col gap-2.5">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-cuerpo font-bold text-ktext">{deVuelta ? vuelta!.poolTitulo : 'Sin asignar'}</span>
                {deVuelta && !dragging && <span className="text-apoyo text-kmuted">{vuelta!.poolNota} ·</span>}
                {dragging
                  ? <span className="text-apoyo text-knavy font-semibold animate-pulse">← Suelta aquí</span>
                  : <span className={`text-apoyo font-semibold ${poolAsignable.length > 0 ? 'text-kmuted' : 'text-green-700'}`}>
                      {poolAsignable.length > 0 ? `${poolAsignable.length} por asignar` : '✓ Todas asignadas'}
                    </span>}
              </div>
              {onPool && (
                <div className="grid grid-cols-2 bg-kbg rounded-[10px] p-[3px] gap-[3px]" role="group" aria-label="Grupo de tiendas">
                  {POOLS.map(({ id, label }) => {
                    const n = pool.filter(t => enPool(calT[t.c]?.g, id)).length;
                    const on = poolScope === id;
                    return (
                      <button key={id} type="button" aria-pressed={on}
                        onClick={e => { e.stopPropagation(); onPool(id); }}
                        className={`rounded-[8px] min-h-[34px] text-apoyo transition-colors ${on ? 'bg-white font-bold text-ktext shadow-[0_1px_2px_rgba(20,30,60,0.12)]' : 'font-semibold text-kmuted hover:text-ktext'}`}>
                        {label} · {n}
                      </button>
                    );
                  })}
                </div>
              )}
              {((onAsignar && poolAsignable.length > 0) || (onReasignarTodo && hayTrabajo) || (onTodaLaFlota && (ocultos > 0 || todaLaFlota))) && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {onAsignar && poolAsignable.length > 0 && (
                    <button type="button"
                      onClick={e => { e.stopPropagation(); if (!iaLoading) onAsignar(); }}
                      disabled={iaLoading}
                      className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-[9px] text-apoyo font-bold text-knavy border border-knavy/30 bg-white hover:border-knavy transition-colors disabled:opacity-70 ${iaLoading ? 'ai-glow' : ''}`}
                      title="Asigna las tiendas que faltan de este grupo usando la capacidad que queda. No mueve lo que ya armaste.">
                      {iaLoading
                        ? <><Loader2 size={14} className="animate-spin" aria-hidden="true" /> Asignando…</>
                        : <><Sparkles size={14} aria-hidden="true" /> Asignar {poolAsignable.length}</>}
                    </button>
                  )}
                  {onReasignarTodo && hayTrabajo && (
                    <button type="button"
                      onClick={e => { e.stopPropagation(); onReasignarTodo(); }}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-[9px] text-apoyo font-semibold text-kmuted border border-black/[0.12] bg-white hover:border-black/[0.25] hover:text-ktext transition-colors"
                      title="Rehace el tablero desde cero con el motor. Descarta los cambios hechos a mano.">
                      <RefreshCw size={13} aria-hidden="true" /> Reasignar todo
                    </button>
                  )}
                  {onTodaLaFlota && (ocultos > 0 || todaLaFlota) && (
                    <button type="button"
                      onClick={e => { e.stopPropagation(); onTodaLaFlota(!todaLaFlota); }}
                      className="min-h-[34px] px-2.5 rounded-[9px] text-rotulo tracking-normal font-semibold border border-black/[0.12] bg-white text-kmuted hover:border-black/[0.25] hover:text-ktext transition-colors"
                      title="Config → Transportistas define qué empresas cubren cada zona. Esto muestra el resto, para tomar un camión de otra transportista como excepción.">
                      {todaLaFlota ? 'Ver solo los habilitados' : `+ Camión de otra empresa (${ocultos})`}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
          <div className="px-4 py-3 border-b border-black/[0.07] flex items-center gap-3 flex-wrap">
            <div className="min-w-[110px]">
              <span className="text-[14px] font-bold text-ktext">📦 Sin asignar</span>
              {dragging && <span className="ml-2 text-[12px] text-knavy font-semibold animate-pulse">← Suelta aquí</span>}
            </div>
            {/* [Pools] Regiones y RM/Costa se arman en momentos distintos del día y las llevan
                empresas distintas. Cada pool muestra sus tiendas y los camiones habilitados para
                sus zonas; los botones de conjunto actúan solo sobre el pool activo. */}
            {onPool && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {POOLS.map(({ id, label }) => {
                  const n = pool.filter(t => enPool(calT[t.c]?.g, id)).length;
                  return (
                    <GroupPill
                      key={id}
                      label={n > 0 ? `${label} · ${n}` : label}
                      selected={poolScope === id}
                      onClick={() => onPool(id)}
                    />
                  );
                })}
              </div>
            )}
            <div className="flex-1 min-w-[8px]" />
            {/* [P4] Dos acciones distintas, antes eran una sola. "Asignar" completa lo que falta y
                nunca mueve lo ya armado; "Reasignar todo" rehace el tablero y por eso pregunta.
                Cuenta solo lo ASIGNABLE (terminada): lo demás está visible pero Bodega todavía no
                lo cerró, así que ni el botón ni el motor lo van a tocar. */}
            {onAsignar && poolAsignable.length > 0 && (
              <button
                type="button"
                onClick={e => { e.stopPropagation(); if (!iaLoading) onAsignar(); }}
                disabled={iaLoading}
                className={`inline-flex items-center gap-1.5 h-[30px] px-3 rounded text-[12px] font-bold text-white transition-all disabled:opacity-90 active:scale-[0.97] ${iaLoading ? 'ai-glow' : ''}`}
                style={{ background: '#8B5CF6' }}
                title="Asigna las tiendas que faltan usando la capacidad que queda. No mueve lo que ya armaste."
              >
                {iaLoading
                  ? <><Loader2 size={14} className="animate-spin" aria-hidden="true" /> Asignando…</>
                  : <><Sparkles size={14} aria-hidden="true" /> Asignar {poolAsignable.length}</>}
              </button>
            )}
            {onReasignarTodo && hayTrabajo && (
              <button
                type="button"
                onClick={e => { e.stopPropagation(); onReasignarTodo(); }}
                className="inline-flex items-center gap-1.5 h-[30px] px-2.5 rounded text-[12px] font-semibold text-kmuted border border-black/[0.12] bg-white hover:border-black/[0.25] hover:text-ktext transition-all active:scale-[0.97]"
                title="Rehace el tablero desde cero con el motor. Descarta los cambios hechos a mano."
              >
                <RefreshCw size={13} aria-hidden="true" /> Reasignar todo
              </button>
            )}
            {onTodaLaFlota && (ocultos > 0 || todaLaFlota) && (
              <button
                type="button"
                onClick={e => { e.stopPropagation(); onTodaLaFlota(!todaLaFlota); }}
                className="h-[28px] px-2.5 rounded-[8px] text-[11px] font-semibold border border-black/[0.12] bg-white text-kmuted hover:border-black/[0.25] hover:text-ktext transition-all"
                title="Config → Transportistas define qué empresas cubren cada zona. Esto muestra el resto, para tomar un camión de otra transportista como excepción."
              >
                {todaLaFlota ? 'Ver solo los habilitados' : `+ Camión de otra empresa (${ocultos})`}
              </button>
            )}
            <span className={`text-[13px] font-bold ${poolAsignable.length > 0 ? 'text-amber-600' : 'text-green-600'}`}>
              {poolAsignable.length > 0 ? `${poolAsignable.length} restantes` : '✓ Todas asignadas'}
            </span>
            {poolMostrado.length > poolAsignable.length && (
              <span className="text-[11px] font-semibold text-kmuted" title="Tienen carga pero Bodega todavía no marcó la tienda como Terminada">
                · {poolMostrado.length - poolAsignable.length} por terminar en Bodega
              </span>
            )}
          </div>
          )}
          {hasSelection && A && (() => {
            // [Despacho unificado] En la vista nueva la barra va abajo, fija y grande: en la tablet
            // el dedo está en los camiones, no arriba del pool. Mismo gesto que antes: marcar y
            // tocar el camión (`moveSelectedTo`), con la carga de lo marcado a la vista.
            const marcadas = pool.filter(t => selected.has(t.c));
            const p = marcadas.reduce((n, t) => n + t.p, 0);
            const b = marcadas.reduce((n, t) => n + t.b + ((t as { ch?: number }).ch ?? 0), 0);
            const carga = frio ? `${b} B` : [`${p} P`, b > 0 ? `${b} B` : ''].filter(Boolean).join(' · ');
            // Va al <body> con un portal: el tablero es un contenedor de consultas por ancho
            // (`contenedor`), y eso hace que un `fixed` adentro se mida contra el tablero y no
            // contra la pantalla, así que la barra quedaba al fondo de la lista, fuera de vista.
            if (typeof document === 'undefined') return null;
            return createPortal(
              <div role="status" aria-live="polite"
                className="fixed z-[60] left-1/2 -translate-x-1/2 bottom-[max(16px,env(safe-area-inset-bottom))] w-[min(640px,calc(100vw-24px))] rounded-[16px] bg-knavy text-white shadow-[0_12px_32px_rgba(20,30,60,0.28)] px-4 py-2.5 flex items-center gap-3">
                <span className="flex-1 min-w-0 text-apoyo">
                  <strong className="text-cuerpo">{selected.size} {selected.size === 1 ? 'tienda marcada' : 'tiendas marcadas'}</strong>
                  <span className="opacity-80"> · {carga} · toca un {vehiculo}</span>
                </span>
                {accionPool && (
                  <button type="button"
                    onClick={e => { e.stopPropagation(); accionPool.onClick([...selected]); clearSel(); }}
                    className="min-h-[44px] px-3.5 rounded-[11px] border border-white/40 text-apoyo font-bold flex-shrink-0">
                    {accionPool.label}
                  </button>
                )}
                <button type="button" onClick={e => { e.stopPropagation(); clearSel(); }}
                  className="min-h-[44px] px-3.5 rounded-[11px] border border-white/40 text-apoyo font-bold flex-shrink-0">
                  Desmarcar
                </button>
              </div>,
              document.body,
            );
          })()}
          {hasSelection && !A && (
            <div className="px-4 py-2 bg-knavy/[0.05] border-b border-knavy/15 flex items-center gap-2 text-[12px]">
              <span className="font-bold text-knavy">{selected.size} seleccionada{selected.size > 1 ? 's' : ''}</span>
              <span className="text-kmuted">— toca una patente para mover todas a la vez</span>
              {accionPool && (
                <button
                  onClick={e => { e.stopPropagation(); accionPool.onClick([...selected]); clearSel(); }}
                  className="ml-auto px-2.5 py-1 rounded-kios2 bg-knavy text-white font-semibold hover:bg-knavy/90">
                  {accionPool.label}
                </button>
              )}
              <button onClick={e => { e.stopPropagation(); clearSel(); }} className={`${accionPool ? '' : 'ml-auto '}text-kmuted underline font-semibold`}>Limpiar</button>
            </div>
          )}
          <div className={A ? 'p-2.5 flex flex-col gap-1.5 min-h-[64px]' : 'p-3 flex flex-wrap gap-[6px] min-h-[64px] items-start'}>
            {pool.length === 0 && paradasPool.length === 0 && A ? (
              <div className="flex flex-col items-center text-center gap-1.5 py-5 px-3">
                <span className="w-11 h-11 rounded-full bg-est-ok-suave text-est-ok flex items-center justify-center text-[22px] font-bold" aria-hidden="true">✓</span>
                <span className="text-cuerpo font-bold text-ktext">Todas las tiendas tienen {vehiculo}</span>
                <span className="text-apoyo text-kmuted">Las que Bodega termine después aparecen acá.</span>
              </div>
            ) : pool.length === 0 && paradasPool.length === 0 ? (
              <div className="flex items-center gap-2 text-green-600">
                <span className="text-[18px]">✓</span>
                <span className="text-[13px] font-semibold">Todo asignado</span>
              </div>
            ) : (
              <>
                {(() => {
                  const chipPool = (t: StoreTag) => {
                  // [Tienda Terminada] Se dibuja SIEMPRE (para que se sepa que la tienda va a salir
                  // hoy), pero solo se puede arrastrar si Bodega ya la marcó terminada — antes de
                  // eso el peso/cantidad de pallets puede seguir creciendo.
                  const lista = !terminadas || terminadas.has(t.c);
                  // [Despacho unificado] Lo que se DIBUJA: la gris anticipa con Picking, la verde
                  // manda Bodega. `t` (lo que se arrastra y se registra) no cambia.
                  const vis = A && !frio ? palletsVisibles({ bodega: t.p, pesaje: pesaje?.[t.c], terminada: lista }) : null;
                  return (
                    <StoreTagComp
                      key={t.c} store={t} tiendas={tiendas}
                      isDragging={dragging?.c === t.c}
                      selected={selected.has(t.c)}
                      pendienteTerminar={!lista}
                      palletsMostrar={vis?.pallets}
                      porPesar={vis && pesaje?.[t.c] ? vis.porPesar : undefined}
                      onToggleSelect={lista ? () => toggleSelect(t.c) : undefined}
                      onDragStart={lista ? e => handleDragStart(e, t, 'pool') : e => e.preventDefault()}
                      onDragEnd={handleDragEnd}
                      onTouchStart={lista ? e => handleTouchStart(e, t, 'pool') : undefined}
                      onRemove={null}
                      fila={A}
                      onLupa={A && onVerDetalle ? () => onVerDetalle(t.c) : undefined}
                    />
                  );
                };
                  if (!A) return poolMostrado.map(chipPool);
                  // [Vista A] Primero las que ya se pueden asignar; abajo, aparte, las que Bodega
                  // todavía no termina. Son las mismas tiendas y se arrastran igual que antes.
                  const listas = poolMostrado.filter(t => !terminadas || terminadas.has(t.c));
                  const enBodega = poolMostrado.filter(t => !!terminadas && !terminadas.has(t.c));
                  return (
                    <>
                      {listas.map(chipPool)}
                      {enBodega.length > 0 && (
                        <div className="mt-2 px-1 text-rotulo font-bold uppercase text-kmuted">Esperando a Bodega</div>
                      )}
                      {enBodega.map(chipPool)}
                    </>
                  );
                })()}
                {(() => {
                  // Una tienda sin grupo se muestra en RM/Costa porque es donde el registro la va
                  // a escribir. Se avisa para que nadie la dé por sentada en Regiones.
                  const n = poolMostrado.filter(t => grupoIndefinido(calT[t.c]?.g)).length;
                  return n > 0 ? (
                    <div className="w-full text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-[8px] px-2 py-1 font-medium">
                      {n} tienda{n > 1 ? 's' : ''} sin grupo definido · se muestra{n > 1 ? 'n' : ''} acá porque es donde se registra{n > 1 ? 'n' : ''}
                    </div>
                  ) : null;
                })()}
                {poolMostrado.length === 0 && pool.length > 0 && (
                  <div className="self-center text-[12px] text-kmuted font-medium">
                    Todo asignado en este pool · {pool.length} pendiente{pool.length > 1 ? 's' : ''} en el otro
                  </div>
                )}
                {paradasPool.map(p => (
                  <ParadaTagComp
                    key={p.id} parada={p}
                    isDragging={dragging?.c === p.id}
                    selected={selected.has(p.id)}
                    onToggleSelect={() => toggleSelect(p.id)}
                    onDragStart={e => handleDragStart(e, { c: p.id, p: p.p, b: p.b }, 'pool')}
                    onDragEnd={handleDragEnd}
                    onTouchStart={e => handleTouchStart(e, { c: p.id, p: p.p, b: p.b }, 'pool')}
                    onRemove={onEliminarParada ? () => onEliminarParada(p.id) : null}
                  />
                ))}
              </>
            )}
          </div>
          {A && (
            <div className="px-4 py-3 border-t border-black/[0.07] text-rotulo tracking-normal text-kmuted">
              Toca las tiendas y después el {vehiculo}. También puedes arrastrarlas.
            </div>
          )}
        </div>
      )}
        </div>
        <div className="min-w-0 space-y-3">
      {/* [Fase] Primero el indicador: la columna derecha es donde se decide, y saber en qué etapa
          del día está el despacho es lo primero que hay que ver al llegar acá. */}
      {fase && <FaseEnrutador fase={fase} />}
      {/* [Fase 2] Camiones activos — PRIMERO (activar/desactivar sin salir de DESPACHO) */}
      {A && (
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-cuerpo font-bold text-ktext">{furgon ? 'Furgones de frío' : deVuelta ? 'Camiones para la 2ª vuelta' : 'Camiones'}</span>
          <span className="text-apoyo text-kmuted">
            {flotaDisp.filter(v => (asignaciones[v.p] || []).length > 0).length} en uso
            {totalEstKm > 0 ? ` · ~${totalEstKm} km en ruta` : ''}
            {tiendasConsol > 0 ? ` · ${tiendasConsol} a Regiones sin ruta` : ''}
          </span>
          <div className="flex-1" />
          {onIrAFlota ? (
            // [16 dic 2026] Isaias: los camiones se suman en Flota, donde además se les pone la
            // gente. Acá solo se lleva allá.
            <button type="button" onClick={onIrAFlota}
              className="min-h-[36px] px-3 rounded-[10px] border border-black/[0.14] bg-white text-apoyo font-semibold text-knavy hover:border-knavy/40 transition-colors">
              Habilitar {furgon ? 'furgones' : 'camiones'} en Flota
            </button>
          ) : onToggleFlota && flota.length > 0 && (
            <button type="button" onClick={() => setVerActivos(v => !v)} aria-expanded={verActivos}
              className="min-h-[36px] px-3 rounded-[10px] border border-black/[0.14] bg-white text-apoyo font-semibold text-knavy hover:border-knavy/40 transition-colors">
              {verActivos ? 'Listo' : `+ Sumar ${vehiculo}`}
            </button>
          )}
        </div>
      )}
      {onToggleFlota && flota.length > 0 && (!A || (verActivos && !onIrAFlota)) && (
        <div className="rounded-[14px] border border-black/[0.09] bg-white px-3 py-2.5">
          <div className="flex items-center gap-2 mb-2">
            <Truck size={13} className="text-kmuted" aria-hidden="true" />
            <span className="text-[12px] font-bold text-ktext uppercase tracking-wide">Camiones activos</span>
            <span className="text-[12px] text-kmuted">· {flotaDisp.length}/{flota.length}</span>
            <span className="ml-auto text-[11px] text-kmuted hidden sm:inline">
              {onToggleSeleccion ? 'toca para usarlo en este tablero' : 'toca para activar / desactivar'}
            </span>
          </div>
          {/* Agrupados por empresa (preserva el índice original para onToggleFlota); la empresa
              con la patente activada más reciente va primero. */}
          <div className="space-y-2">
            {agruparCamionesPorEmpresa(
              flota.map((v, i) => ({ v, i })).sort((a, b) => porRecencia(a.v, b.v)),
              x => x.v.empresa,
              x => ordAct[x.v.p] ?? 0,
            ).map(g => (
              <div key={g.empresa}>
                <div className="flex items-center gap-1.5 mb-1 px-0.5">
                  <span className="w-[7px] h-[7px] rounded-full flex-shrink-0" style={{ background: g.color }} aria-hidden="true" />
                  <span className="text-[10px] font-bold uppercase tracking-wide" style={{ color: g.color }}>{g.empresa}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {g.items.map(({ v, i }) => {
                      // Con selección de tablero el chip manda solo ACÁ, y manda SIEMPRE: no hay
                      // candado por encima. `en_servicio` nunca significó "operativo" —la UI
                      // siempre dijo "activos"— así que usarlo para bloquear dejaba camiones
                      // tachados e intocables sin ninguna razón real.
                      const porTablero = !!onToggleSeleccion;
                      const elegido = porTablero ? !!seleccion?.has(v.p) : v.on;
                      return (
                        <button
                          key={v.p} type="button"
                          onClick={() => (porTablero ? onToggleSeleccion!(v.p) : onToggleFlota(i))}
                          title={porTablero
                            ? (elegido ? `${v.p} — quitar de este tablero` : `${v.p} — usar en este tablero`)
                            : (v.on ? `${v.p} activo — toca para desactivar` : `${v.p} inactivo — toca para activar`)}
                          className={`inline-flex items-center gap-1 h-[28px] px-2.5 rounded text-[12px] font-bold font-mono border transition-all active:scale-95
                            ${elegido ? 'bg-knavy text-white border-knavy' : 'bg-white text-kmuted border-black/[0.15] hover:border-knavy/40'}
                            ${v.tlbd ? 'border-dashed' : ''}`}
                        >
                          {elegido && <Check size={12} strokeWidth={3} aria-hidden="true" />}{v.p}
                        </button>
                      );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {flotaDisp.length === 0 ? (
        <div className="text-[13px] text-kmuted text-center py-4 bg-white rounded-kios border border-black/[0.09]">
          No hay vehículos activos.
        </div>
      ) : (
        <div className="space-y-4">
        {agruparCamionesPorEmpresa(flotaDisp, v => v.empresa, v => ordAct[v.p] ?? 0).map(g => {
          const resumen = resumenEmpresa(g.items.map(v => v.p), asignaciones);
          const plegada = empiezaPlegada(g.empresa, resumen, plegadas);
          return (
          <div key={g.empresa}>
            {/* Encabezado de sección por empresa (color de marca / determinista / gris "Sin empresa").
                Es un botón: pliega y despliega su grilla. Plegada sigue diciendo cuánto lleva — si no,
                esconder una empresa escondería carga y el resumen del día dejaría de cuadrar con lo
                que se ve. */}
            <button
              type="button"
              onClick={() => setPlegadas(prev => alternarEmpresa(prev, g.empresa, !plegada))}
              aria-expanded={!plegada}
              className="w-full flex items-center gap-2 mb-2 px-0.5 py-1 rounded-[6px] hover:bg-black/[0.03] transition-colors text-left"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke={g.color} strokeWidth="3"
                   strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                   style={{ flexShrink: 0, transform: plegada ? 'rotate(-90deg)' : 'none', transition: 'transform .15s' }}>
                <path d="M6 9l6 6 6-6" />
              </svg>
              <span className="w-[10px] h-[10px] rounded-full flex-shrink-0" style={{ background: g.color }} aria-hidden="true" />
              <span className="text-[12px] font-extrabold uppercase tracking-wide" style={{ color: g.color }}>{g.empresa}</span>
              <span className="text-[11px] text-kmuted font-semibold">· {g.items.length}</span>
              {plegada && (
                <span className="ml-auto text-[11px] text-kmuted font-semibold truncate">{textoResumen(resumen)}</span>
              )}
            </button>
            {/* Grilla ADAPTABLE al ancho real del board (no al viewport): antes era grid-cols-2/3/4
                por breakpoint, así que al arrastrar el divisor board↔mapa las columnas NO bajaban y
                las tarjetas se aplastaban (el chip de tienda se estiraba y clipeaba el badge/×). Con
                auto-fill+minmax, al angostar el board bajan las columnas y la tarjeta nunca cae por
                debajo de ~186px legibles. */}
            {!plegada && (
            <div className={`grid gap-3 ${A ? '[grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]' : '[grid-template-columns:repeat(auto-fill,minmax(186px,1fr))]'}`}>
            {g.items.map((v) => {
          const m       = getMetrics(v.p, v);
          const stores  = asignaciones[v.p] || [];
          const isOver  = dragOver === v.p;
          const isPreview = camionSeleccionado === v.p;
          const pctColor = m.overCap ? 'bg-red-400' : m.pct > 0.85 ? 'bg-amber-400' : 'bg-green-500';
          // [Cerrar en masa] estado por camión: cerrado (verde), modo selección, si se puede cerrar,
          // y si está marcado para cerrar en masa.
          const cerrado    = esCerrada?.(v.p) ?? false;
          const selMode    = !!onCerrarVarios;
          // El exceso YA NO bloquea: se avisa y se deja decidir. La capacidad de la flota es una
          // referencia, no una ley física — un pallet chico va encima de otro y entra. Ver
          // utils/sobreCapacidad.
          const exceso = excesoDe(m.tp, m.cap);
          // [Tripulación] Lo que le falta para poder cerrar («Falta conductor»), o null.
          const faltaGente = tripulacionDe && !cerrado ? textoFaltan(faltantes(tripulacionDe(v.p))) : null;
          const puedeCerrar = !!onCerrarCamion && stores.length > 0 && !cerrado && !faltaGente;
          // Vehículo de prueba: se marca, no se esconde ni se bloquea (ver utils/vehiculoPrueba).
          const esPrueba = esVehiculoDePrueba(v.p, v.empresa);
          // El cartel tiene que hablar del MISMO criterio que decide qué se ve acá. Con selección
          // por tablero, `v.on` ya no manda: un camión elegido en congelados aparecía a la vez
          // seleccionado y marcado "Apagado" — dos capas contradiciéndose en pantalla.
          const fueraDeEsteTablero = seleccion ? !seleccion.has(v.p) : !v.on;
          const selForClose = cerrarSel?.has(v.p) ?? false;
          // [E8] Zona·modo del camión (según sus tiendas + config) y aviso si su empresa no está
          // habilitada para esa zona. Un camión de consolidación NO es un recorrido: sin km ni horas.
          const etiquetaZona  = etiquetaCamion(stores, tiendas, gps, cd, zonasCfg);
          const avisosZona    = avisosCamionNoHabilitado(v.p, v.empresa, stores, tiendas, gps, cd, zonasCfg);
          const esConsolidado = etiquetaZona?.modo === 'consolidacion';

          // Un camión cerrado NO se ilumina como destino (`ejecutarDrop` lo rechaza igual, pero si
          // se resaltara la pantalla estaría prometiendo un movimiento que no va a ocurrir).
          // Ojo: conserva su `data-dropzone`. Sin él, el `closest()` del arrastre táctil subiría al
          // contenedor y resolvería el drop como "pool", sacando la tienda del camión en silencio —
          // exactamente el daño que se quiere evitar. Mejor que la zona exista y avise.
          return (
            <div
              key={v.p}
              data-dropzone={v.p}
              data-cerrado={cerrado ? '1' : undefined}
              style={{
                boxShadow: cerrado
                  ? '0 1px 4px rgba(22,163,74,0.14)'
                  : selForClose
                    ? '0 0 0 2px rgba(27,42,107,0.4)'
                    : isOver
                      ? '0 0 0 2px rgba(27,42,107,0.25), 0 4px 20px rgba(27,42,107,0.12)'
                      : isPreview
                        ? '0 0 0 2px rgba(27,42,107,0.35)'
                        : m.overCap
                          ? '0 2px 10px rgba(245,158,11,0.18)'
                          : A ? '0 1px 2px rgba(20,30,60,0.06)' : '0 1px 4px rgba(0,0,0,0.06), 0 2px 12px rgba(0,0,0,0.04)',
                // [Vista A] Sin franja de color de empresa (la empresa va escrita bajo la patente);
                // la franja queda solo para lo que avisa: fuera del tablero o vehículo de prueba.
                borderLeftWidth: A && !fueraDeEsteTablero && !esPrueba ? undefined : '4px',
                borderLeftColor: cerrado ? '#16A34A' : fueraDeEsteTablero ? '#DC2626' : esPrueba ? '#D97706' : g.color,
                // Punteado: se lee "esto no es un camión de verdad" antes de leer el badge, y no
                // le quita el color a ningún estado real (cerrado, apagado, sobre capacidad).
                ...(esPrueba && !cerrado ? { borderStyle: 'dashed' as const } : {}),
              }}
              className={`${A ? 'rounded-[16px]' : 'rounded-[14px]'} border-[1.5px] transition-all flex flex-col min-w-0 ${
                cerrado ? 'bg-green-50/70 border-green-500/50'
                : fueraDeEsteTablero ? 'bg-red-50/60 border-red-400/60'
                : isOver || isPreview || selForClose ? 'bg-white border-knavy'
                // [Despacho unificado] Con tiendas marcadas, los camiones abiertos se ven como destino.
                : A && hasSelection ? 'bg-knavy/[0.03] border-knavy/60 border-dashed'
                : m.overCap ? 'bg-white border-amber-400'
                : 'bg-white border-black/[0.08]'}`}
              onDragOver={e => { e.preventDefault(); if (!cerrado) setDragOver(v.p); }}
              onDrop={e => handleDrop(e, v.p)}
              onDragLeave={handleDragLeave}
              onClick={() => {
                if (hasSelection) moveSelectedTo(v.p);
                else if (isSelected && dragging) ejecutarDrop(v.p, dragging);
                else onSelectTruck?.(camionSeleccionado === v.p ? null : v.p);
              }}
            >
              {/* ── Cabecera: patente + badges (el conductor se asigna en FLOTA → Gestionar) ── */}
              <div className={A ? 'px-3.5 pt-3 pb-2' : 'px-2.5 pt-2 pb-1.5 border-b border-black/[0.06]'}>
                <div className="flex items-center gap-2">
                  {selMode && puedeCerrar && (
                    <button
                      onClick={e => { e.stopPropagation(); onToggleCerrarSel?.(v.p); }}
                      onMouseDown={e => e.stopPropagation()}
                      title="Seleccionar para cerrar en masa"
                      className={`w-[20px] h-[20px] rounded-full border-2 flex items-center justify-center flex-shrink-0 text-[11px] font-bold leading-none ${selForClose ? 'bg-knavy border-knavy text-white' : 'bg-white border-knavy/40 text-transparent'}`}
                    >✓</button>
                  )}
                  <span className={`font-mono font-bold ${A ? 'text-[20px]' : 'text-[17px]'} leading-none tracking-tight ${cerrado ? 'text-green-700' : 'text-ktext'}`}>{v.p}</span>
                  <div className="flex gap-1 flex-wrap justify-end ml-auto">
                    {/* Lo que se le asigne a este vehículo se registra IGUAL que en uno real:
                        planilla, despacho_rm y seguimiento. No se esconde ni se bloquea —se usa a
                        propósito para ensayar— pero tiene que verse distinto. */}
                    {esVehiculoDePrueba(v.p, v.empresa) && (
                      <span className="text-[9px] bg-amber-100 text-amber-800 border border-amber-300 px-1.5 py-[2px] rounded font-bold"
                        title={AVISO_PRUEBA}>🧪 Prueba</span>
                    )}
                    {fueraDeEsteTablero && (
                      <span className="text-[9px] bg-red-100 text-red-700 px-1.5 py-[2px] rounded font-bold"
                        title={seleccion
                          ? `${v.p} no está en este tablero — su carga sigue asignada pero no va a salir así. Tócalo arriba para usarlo acá.`
                          : 'Este camión está apagado — su carga sigue asignada pero no va a salir así'}>
                        ⚠ {seleccion ? 'Fuera de este tablero' : 'Apagado'}
                      </span>
                    )}
                    {cerrado && !A && <span className="text-[9px] bg-green-100 text-green-700 px-1.5 py-[2px] rounded font-bold">✓ Cerrado</span>}
                    {A && (() => {
                      const e = estadoCamion({ cerrado, exceso, tiendas: stores.length });
                      const tono = { cerrado: 'bg-green-100 text-green-800', exceso: 'bg-orange-100 text-orange-800', armando: 'bg-knavy/[0.08] text-knavy', vacio: 'bg-kbg text-kmuted' }[e.tono];
                      return <span className={`text-rotulo tracking-normal font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap ${tono}`}>{e.texto}</span>;
                    })()}
                    {isPreview && !cerrado && <span className="text-[9px] bg-knavy text-white px-1.5 py-[2px] rounded font-bold">En el mapa</span>}
                    {v.tlbd      && <span className="text-[9px] bg-purple-50 text-purple-600 px-1.5 py-[2px] rounded font-bold">2ª v.</span>}
                  </div>
                </div>
                {/* [m-08] Qué ES el vehículo: tipo + atributos, juntos y en un solo renglón. Antes
                    Portón y Frío iban arriba mezclados con el estado (Apagado / Cerrado / En el
                    mapa), así que la misma ranura decía a veces una cosa y a veces la otra. */}
                {/* Tipo, atributos y zona en UN SOLO renglón. Estaban en dos, y cada renglón del
                    encabezado se le resta a lo único que la tarjeta existe para mostrar: las tiendas
                    cargadas. Con 14 tiendas, el encabezado empujaba la lista fuera de la pantalla. */}
                {(() => {
                  const tipo = etiquetaTipoVehiculo(v.t);
                  return (
                    <div className={`flex items-center gap-1 flex-wrap ${A ? 'mt-1' : 'mt-0.5'}`}>
                      {A && <span className="text-rotulo tracking-normal text-kmuted whitespace-nowrap">{v.empresa || 'Sin empresa'} ·</span>}
                      <span className={`${A ? 'text-rotulo tracking-normal' : 'text-[10px]'} truncate ${tipo.definido ? 'text-kmuted/60' : 'text-kmuted/40 italic'}`}>
                        {tipo.texto}
                      </span>
                      {v.porton      && <span className="text-[9px] bg-blue-50 text-blue-600 px-1.5 py-[2px] rounded font-semibold">Portón</span>}
                      {v.refrigerado && <span className="text-[9px] bg-cyan-50 text-cyan-600 px-1.5 py-[2px] rounded font-semibold">❄ Frío</span>}
                      {etiquetaZona && (
                        <span className={`text-[9px] font-bold uppercase tracking-[0.3px] px-1.5 py-[2px] rounded ${
                          esConsolidado ? 'bg-purple-50 text-purple-700' : 'bg-emerald-50 text-emerald-700'}`}>
                          {etiquetaZona.label}
                        </span>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* ── Tripulación del día. Sin lo obligatorio no se cierra (ver utils/tripulacion.ts). ── */}
              {tripulacionDe && !fueraDeEsteTablero && (() => {
                const gente = tripulacionDe(v.p);
                const falta = textoFaltan(faltantes(gente));
                const texto = textoTripulacion(gente);
                return (
                  <div className={A ? 'px-3.5 pb-2' : 'px-2.5 py-1 border-b border-black/[0.06]'}>
                    <button type="button"
                      // Cerrado también: un chofer que se enferma después de cerrar se cambia en
                      // «Quién maneja», sobre la ruta ya guardada. Quien abre decide adónde llevar.
                      onClick={e => { e.stopPropagation(); onEditarTripulacion?.(v.p); }}
                      onMouseDown={e => e.stopPropagation()}
                      disabled={!onEditarTripulacion}
                      className={`w-full text-left rounded-[10px] px-2.5 py-1.5 min-h-[36px] flex items-center gap-2 text-apoyo ${
                        falta && !cerrado ? 'bg-amber-50 border border-dashed border-amber-400 text-amber-800 hover:border-amber-600'
                        : 'bg-kbg text-ktext2 border border-transparent hover:border-black/[0.12]'}`}>
                      <span className="text-[13px]" aria-hidden="true">👤</span>
                      <span className="flex-1 min-w-0 truncate">
                        {texto || <span className="text-kmuted">Sin conductor ni pionetas</span>}
                      </span>
                      {falta && !cerrado && <span className="font-bold whitespace-nowrap">{falta}</span>}
                      {!falta && onEditarTripulacion && <span className="text-kmuted text-rotulo tracking-normal whitespace-nowrap">{cerrado ? 'Cambiar en Quién maneja' : 'Cambiar'}</span>}
                    </button>
                  </div>
                );
              })()}

              {/* ── Métricas: carga + km (compacto) ── */}
              <div className={A ? 'px-3.5 pb-2.5 space-y-1.5' : 'px-2.5 py-1.5 border-b border-black/[0.06] space-y-1'}>
                {/* Capacidad */}
                {A ? (
                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      {furgon ? (
                        // Congelados: lo que se cuenta son cajas. Los pallets, si hay, van al lado.
                        <span className={`text-apoyo ${m.overCap ? 'text-orange-700' : 'text-ktext'}`}>
                          <strong className="text-cuerpo">{m.tb}</strong>{v.b > 0 ? ` de ${v.b}` : ''} bultos{m.tp > 0 ? ` · ${m.tp} p` : ''}
                        </span>
                      ) : (
                        <span className={`text-apoyo ${m.overCap ? 'text-orange-700' : 'text-ktext'}`}>
                          <strong className="text-cuerpo">{m.tp}</strong> de {v.c} pallets{m.tb > 0 ? ` · ${m.tb} b` : ''}
                        </span>
                      )}
                      {!esConsolidado && m.kmEst > 0 && <span className="text-apoyo text-kmuted whitespace-nowrap">~{m.kmEst} km</span>}
                    </div>
                    <div className="h-2 rounded bg-kbg overflow-hidden">
                      <div className="h-full rounded transition-all duration-300"
                        style={{
                          width: `${Math.min((furgon ? (v.b > 0 ? m.tb / v.b : 0) : m.pct) * 100, 100)}%`,
                          background: cerrado ? '#15803D' : m.overCap ? '#C2410C' : acento,
                        }} />
                    </div>
                    {/* 2ª vuelta: lo que sirve saber al sumar una tienda más es cuánto queda. */}
                    {deVuelta && !cerrado && stores.length > 0 && m.cap > m.tp && (
                      <span className="block mt-1.5 text-apoyo font-semibold text-[#5B21B6]">
                        Le {m.cap - m.tp === 1 ? 'cabe 1 pallet' : `caben ${m.cap - m.tp} pallets`} más
                      </span>
                    )}
                  </div>
                ) : (
                <div>
                  <div className="flex items-baseline justify-between mb-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className={`text-[16px] font-bold leading-none ${m.overCap ? 'text-red-500' : 'text-ktext'}`}>{m.tp}</span>
                      <span className="text-[11px] text-kmuted font-semibold">/ {v.c} p</span>
                      {m.tb > 0 && <span className="text-[10px] text-kmuted">· {m.tb}b</span>}
                    </div>
                    <span className={`text-[12px] font-bold ${m.overCap ? 'text-red-500' : m.pct > 0.85 ? 'text-amber-500' : 'text-green-600'}`}>
                      {Math.round(m.pct * 100)}%{m.overCap && ' ⚠'}
                    </span>
                  </div>
                  <div className="h-[5px] bg-kbg rounded-full overflow-hidden">
                    <div className={`h-full rounded-full transition-all duration-300 ${pctColor}`} style={{ width: `${Math.min(m.pct * 100, 100)}%` }} />
                  </div>
                </div>
                )}
                {/* KM estimado (línea recta) + km real de Google si este camión está en preview.
                    Un camión de consolidación NO recorre: se muestra el nº de tiendas, sin km ni horas
                    (sus "km" serían destinos en puntas opuestas del país y no significan nada). */}
                {(!A || esConsolidado || isPreview || stores.length === 0) && <div className="flex items-center gap-2 flex-wrap">
                  {esConsolidado ? (
                    // Sin "· sin recorrido": en una tarjeta angosta envolvía a dos renglones, y ya
                    // lo dice la palabra "Consolidación" —que además tiene su propio color—. El
                    // texto completo sigue en el `title`.
                    <span className="text-[11px] text-purple-700 truncate min-w-0"
                      title={`Consolidación · ${stores.length} tienda${stores.length !== 1 ? 's' : ''} · sin recorrido`}>
                      Consolidación · {stores.length} tienda{stores.length !== 1 ? 's' : ''}
                    </span>
                  ) : m.kmEst > 0 ? (
                    <span className="text-[11px] text-kmuted"><span className="font-bold text-ktext">~{m.kmEst} km</span> · {stores.length} parada{stores.length !== 1 ? 's' : ''}</span>
                  ) : (
                    <span className="text-[10px] text-kmuted/40 italic">Sin tiendas aún</span>
                  )}
                  {isPreview && !esConsolidado && (
                    <span className="text-[10px] font-bold text-knavy">
                      {camionSeleccionadoKm != null ? `· ${camionSeleccionadoKm} km reales` : '· calculando km real…'}
                    </span>
                  )}
                </div>}
                {/* [E8] Avisos de transportista, específicos de ESTE camión (uno por zona que lleva y
                    que su empresa no cubre) — no van a la lista general de avisos. */}
                {avisosZona.map(aviso => (
                  <div key={aviso} className="flex items-start gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-[6px] px-2 py-1 leading-snug">
                    <span aria-hidden="true">⚠</span><span>{aviso}</span>
                  </div>
                ))}
              </div>

              {/* ── Tiendas asignadas ──
                  En COLUMNA y no en chips envueltos: el eje fondo→cola tiene que leerse en una sola
                  dirección. Envuelto, la segunda fila empieza otra vez por la izquierda y el eje
                  deja de significar nada. */}
              {stores.length > 0 && (
                <div className={`${A ? 'px-3.5' : 'px-2.5'} pt-1 flex items-center gap-1.5`} aria-hidden="true">
                  <span className={`${A ? 'text-rotulo' : 'text-[9px] tracking-wider'} font-extrabold text-kmuted`}>{A ? 'CABINA' : 'FONDO · cabina'}</span>
                  <span className="flex-1 h-px" style={{ background: 'linear-gradient(to right, rgba(27,42,107,.35), rgba(27,42,107,.06))' }} />
                </div>
              )}
              <div className={`${A ? 'px-3.5 gap-1' : 'px-2.5 gap-[5px]'} pb-2 pt-1.5 flex flex-col min-h-[42px] flex-1 min-w-0`}>
                {stores.length === 0 ? (
                  <div className={`w-full flex items-center justify-center rounded-[10px] border-[1.5px] border-dashed transition-colors min-h-[34px] ${isOver ? 'border-knavy/50 bg-knavy/[0.04]' : 'border-black/[0.12]'}`}>
                    <span className={`text-[12px] font-semibold transition-colors ${isOver ? 'text-knavy' : 'text-kmuted/50'}`}>
                      {isOver || isSelected ? '↓ Suelta aquí' : hasSelection ? '↓ Toca para mover selección' : 'Arrastra tiendas aquí'}
                    </span>
                  </div>
                ) : (
                  stores.map((t, idx) => {
                    const parada = paradas.find(p => p.id === t.c);
                    const reordenandoAqui = reordenando?.patente === v.p;
                    const chip = parada ? (
                      <ParadaTagComp
                        key={t.c} parada={parada}
                        isDragging={dragging?.c === t.c}
                        selected={selected.has(t.c)}
                        onToggleSelect={() => toggleSelect(t.c)}
                        onDragStart={e => handleDragStart(e, t, v.p)}
                        onDragEnd={handleDragEnd}
                        onTouchStart={e => handleTouchStart(e, t, v.p)}
                        onRemove={() => removeStore(v.p, t.c)}
                        requireConfirm
                      />
                    ) : (
                      <StoreTagComp
                        key={t.c} store={t} tiendas={tiendas}
                        isDragging={dragging?.c === t.c}
                        selected={selected.has(t.c)}
                        onToggleSelect={() => toggleSelect(t.c)}
                        onDragStart={e => handleDragStart(e, t, v.p)}
                        onDragEnd={handleDragEnd}
                        onTouchStart={e => handleTouchStart(e, t, v.p)}
                        onRemove={() => removeStore(v.p, t.c)}
                        requireConfirm
                        fila={A}
                        onLupa={A && onVerDetalle ? () => onVerDetalle(t.c) : undefined}
                      />
                    );
                    return (
                      <div
                        key={t.c}
                        className="flex items-center gap-1 min-w-0"
                        onDragOver={e => { if (reordenandoAqui) { e.preventDefault(); e.stopPropagation(); } }}
                        onDrop={e => {
                          if (!reordenandoAqui) return;
                          // `stopPropagation`: sin esto el drop sube a la tarjeta del camión y se
                          // resuelve como "soltar carga acá", que no es lo que se está haciendo.
                          e.preventDefault(); e.stopPropagation();
                          reordenarCarga(v.p, reordenando!.idx, idx);
                          setReordenando(null);
                        }}
                      >
                        {/* El asa es el ÚNICO disparador del reordenamiento. El chip conserva su
                            propio arrastre, que es el que mueve la tienda a otro camión. */}
                        <span
                          draggable
                          onDragStart={e => { e.stopPropagation(); setReordenando({ patente: v.p, idx }); }}
                          onDragEnd={() => setReordenando(null)}
                          title="Arrastra para cambiar el orden de carga"
                          aria-label={`Mover ${t.c} en el orden de carga`}
                          className={A
                            ? 'flex-shrink-0 w-6 h-6 rounded-full bg-white border border-black/[0.16] flex items-center justify-center text-rotulo tracking-normal font-bold text-ktext2 cursor-grab active:cursor-grabbing hover:border-knavy/50'
                            : 'flex-shrink-0 grid grid-cols-2 gap-[2px] px-[3px] py-1 rounded cursor-grab active:cursor-grabbing opacity-35 hover:opacity-90 transition-opacity'}
                        >
                          {/* [Vista A] El número de orden ES el asa: dice en qué lugar va y se arrastra. */}
                          {A ? idx + 1 : [0, 1, 2, 3, 4, 5].map(i => (
                            <span key={i} className="w-[2.5px] h-[2.5px] rounded-full bg-knavy" />
                          ))}
                        </span>
                        <div className="min-w-0 flex-1">{chip}</div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* [Fondo/cola] El pie: dónde está la puerta y cómo quedó la carga. */}
              {stores.length > 0 && (() => {
                const diag = estadoDeCarga(stores.map(x => x.c), ordenRuta?.[v.p]);
                const manual = ordenManual?.has(v.p) ?? false;
                const color = diag.estado === 'en-orden' ? '#15803D' : diag.estado === 'contradice' ? '#B45309' : '#8E8E93';
                return (
                  <div className={`${A ? 'px-3.5' : 'px-2.5'} pb-1.5 -mt-1`}>
                    <div className="flex items-center gap-1.5 mb-1" aria-hidden="true">
                      <span className="flex-1 h-px" style={{ background: 'linear-gradient(to right, rgba(27,42,107,.06), rgba(27,42,107,.35))' }} />
                      <span className={`${A ? 'text-rotulo' : 'text-[9px] tracking-wider'} font-extrabold text-kmuted`}>{A ? 'PUERTA · se baja primero' : 'COLA · puerta (sale 1ª)'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="w-[6px] h-[6px] rounded-full flex-shrink-0" style={{ background: color }} />
                      <span className="text-[10.5px] font-semibold" style={{ color }}>{textoEstadoCarga(diag.estado)}</span>
                      {manual && (
                        <span className="text-[9.5px] font-bold px-1.5 py-[1px] rounded" style={{ background: 'rgba(27,42,107,.08)', color: '#1B2A6B' }}
                              title="Este camión se cierra con el orden que le diste, sin recalcular">
                          orden manual
                        </span>
                      )}
                      {diag.estado === 'contradice' && (
                        <button
                          onClick={() => { emitir({ ...asignaciones, [v.p]: acomodarSegunRuta(stores.map(x => x.c), ordenRuta?.[v.p]).map(c => stores.find(x => x.c === c)!).filter(Boolean) }); onOrdenManual?.(v.p); }}
                          className="ml-auto text-[10px] font-bold px-2 py-[2px] rounded border border-amber-300 text-amber-700 bg-amber-50"
                        >
                          Acomodar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Cerrar camión y generar su manifiesto (registro por camión). Cerrado → verde. */}
              {onCerrarCamion && stores.length > 0 && (
                <div className={`${A ? 'px-3.5 pb-3' : 'px-2.5 pb-2.5'} pt-0.5 flex gap-1.5`}>
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      if (cerrado) { onVerManifiesto?.(v.p); return; }
                      // Sin conductor o pioneta no se cierra: el botón lleva a ponerlos.
                      if (faltaGente) { onEditarTripulacion?.(v.p); return; }
                      // Sobre capacidad se pregunta, con los números reales y aclarando que el
                      // conteo no se toca — que es justo la duda de quien cierra.
                      if (exceso && !confirm(confirmacionSobreCapacidad(v.p, exceso))) return;
                      onCerrarCamion(v.p);
                    }}
                    disabled={cerrado && !onVerManifiesto}
                    title={cerrado ? (onVerManifiesto ? 'Abrir su manifiesto para verlo o imprimirlo' : undefined) : exceso ? `Lleva ${exceso.pallets} y caben ${exceso.capacidad}. Se registra tal cual.` : undefined}
                    className={`flex-1 min-w-0 ${A ? 'min-h-[44px] text-apoyo' : 'h-[38px] text-[12px]'} rounded-[10px] font-bold flex items-center justify-center gap-1.5 transition-all ${
                      cerrado ? `bg-green-50 text-green-700 border-[1.5px] border-green-500/40 ${onVerManifiesto ? 'hover:bg-green-100 active:scale-[0.98]' : 'cursor-default'}`
                      : faltaGente ? 'bg-white text-amber-800 border-[1.5px] border-dashed border-amber-400 active:scale-[0.98]'
                      : exceso ? 'bg-amber-500 text-white active:scale-[0.98]'
                      : `${furgon ? 'bg-[#0E7490]' : deVuelta ? 'bg-[#5B21B6]' : 'bg-knavy'} text-white active:scale-[0.98]`}`}
                  >
                    {cerrado ? (onVerManifiesto ? '✓ Cerrado · ver manifiesto' : '✓ Cerrado') : faltaGente ? `${faltaGente} para cerrar` : furgon && !exceso ? 'Cerrar furgón y manifiesto' : textoBotonCerrar(!!exceso)}
                  </button>
                  {/* Reabrir: secundario y al lado, no en lugar de «ver manifiesto». Lo de un camión
                      cerrado que más se usa es mirar su manifiesto; reabrir es la excepción. */}
                  {cerrado && onReabrirCamion && (
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); onReabrirCamion(v.p); }}
                      title="Anular su manifiesto y volver a abrirlo para mover carga. Solo si no ha salido."
                      aria-label={`Reabrir ${v.p}`}
                      className={`flex-shrink-0 ${A ? 'min-h-[44px] px-3 text-apoyo' : 'h-[38px] px-2.5 text-[12px]'} rounded-[10px] font-bold border-[1.5px] border-black/[0.15] text-ktext bg-white hover:border-amber-500 hover:text-amber-700 active:scale-[0.98] transition-all`}
                    >
                      Reabrir
                    </button>
                  )}
                </div>
              )}
            </div>
          );
            })}
            </div>
            )}
          </div>
          );
        })}
        </div>
      )}
        </div>
      </div>

      {issues.length > 0 && (
        <div
          style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}
          className="bg-amber-50 border border-amber-200 rounded-[12px] px-4 py-3 text-[13px] text-amber-800 leading-relaxed"
        >
          ⚠️ {issues.join(' · ')}
        </div>
      )}

      {/* [Fase 3] Calcular. Con cierre por camión (board DESPACHO) es SECUNDARIO/opcional: el flujo
          primario es cerrar cada camión arriba. Calcular sigue sirviendo para comparar rutas y
          definir los pendientes de 2ª vuelta. Sin cierre por camión, se muestra prominente. */}
      {tiendasCount > 0 && !hideCalcular && (
        <div className={onCerrarCamion ? 'space-y-1.5' : ''}>
          <button
            onClick={() => {
              if (pendientesTotal > 0) {
                const ok = confirm(
                  `Quedan ${pendientesTotal} parada${pendientesTotal > 1 ? 's' : ''} sin asignar.\n\n` +
                  `¿Calcular ruta parcial con lo asignado hasta ahora?\n\n` +
                  `Las paradas sin asignar quedarán guardadas para el día siguiente.`
                );
                if (!ok) return;
                // Guardar tiendas pendientes para el día siguiente
                try {
                  localStorage.setItem('despacho_pendientes', JSON.stringify({
                    savedAt: fechaChile(),
                    stores: pool.map(t => ({ c: t.c, p: t.p, b: t.b, ch: (t as { ch?: number }).ch ?? 0 })),
                  }));
                } catch {}
              } else {
                // Todo asignado: limpiar pendientes anteriores si los hubiera
                try { localStorage.removeItem('despacho_pendientes'); } catch {}
              }
              onCalcular();
            }}
            disabled={issues.some(i => i.includes('excede'))}
            className={`w-full font-bold transition-all flex items-center justify-center gap-2
              ${onCerrarCamion ? 'h-[44px] text-[14px] rounded-[12px]' : 'h-[56px] text-[16px] rounded-[14px] mt-1'}
              ${issues.some(i => i.includes('excede'))
                ? 'bg-gray-100 text-gray-400 cursor-not-allowed border border-gray-200'
                : pendientesTotal > 0
                  ? (onCerrarCamion ? 'bg-amber-50 text-amber-700 border-[1.5px] border-amber-300 active:scale-[0.98]' : 'bg-amber-500 text-white active:scale-[0.98]')
                  : (onCerrarCamion ? 'bg-white text-knavy border-[1.5px] border-knavy/40 active:scale-[0.98]' : 'bg-knavy text-white active:scale-[0.98]')}`}
          >
            {pendientesTotal > 0
              ? `⚠️ Calcular ruta parcial (${pendientesTotal} sin asignar)`
              : '🔍 Calcular y Comparar Rutas'}
          </button>
          {onCerrarCamion && (
            <p className="text-[11px] text-kmuted text-center leading-snug px-2">
              Opcional · o cierra cada camión arriba. Calcular compara rutas y define los pendientes de 2ª vuelta.
            </p>
          )}
        </div>
      )}

      {/* [Cerrar en masa] Barra flotante para cerrar todos los camiones seleccionados de una. */}
      {onCerrarVarios && cerrarSel && cerrarSel.size > 0 && (
        <div data-cerrar-varios className="sticky bottom-0 z-20 px-3 py-2.5 rounded-[12px] flex items-center gap-2 flex-wrap"
          style={{ background: '#1B2A6B', boxShadow: '0 -2px 18px rgba(0,0,0,0.14)' }}>
          <span className="text-[13px] font-bold text-white flex-1 min-w-[130px]">
            {cerrarSel.size} {cerrarSel.size === 1 ? vehiculo : (furgon ? 'furgones' : 'camiones')} seleccionado{cerrarSel.size === 1 ? '' : 's'}
          </span>
          <button onClick={() => { const sel = [...cerrarSel]; sel.forEach(p => onToggleCerrarSel?.(p)); }}
            className="text-[12px] font-semibold text-white/75 underline cursor-pointer">Deseleccionar</button>
          <button onClick={() => {
              const sel = [...cerrarSel];
              // Los que van pasados se nombran uno por uno antes de cerrar: saber CUÁLES es lo que
              // permite decidir, y un cierre en masa es justo donde se cuela el que no debía.
              const conExceso = sel.flatMap(pat => {
                const veh = flotaDisp.find(x => x.p === pat);
                const e = veh ? excesoDe(getMetrics(pat, veh).tp, getMetrics(pat, veh).cap) : null;
                return e ? [{ patente: pat, exceso: e }] : [];
              });
              if (conExceso.length && !confirm(confirmacionVarios(conExceso))) return;
              onCerrarVarios(sel);
            }}
            className="h-[36px] px-4 rounded-[9px] bg-green-500 hover:bg-green-600 text-white text-[13px] font-bold flex items-center gap-1.5 active:scale-[0.98] transition-all">
            🚚 Cerrar seleccionados
          </button>
        </div>
      )}
    </div>
  );
}

function ParadaTagComp({ parada, isDragging, selected, onToggleSelect, onDragStart, onDragEnd, onTouchStart, onRemove, requireConfirm }: {
  parada: Parada; isDragging: boolean;
  selected?: boolean; onToggleSelect?: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: (e: React.DragEvent) => void;
  onTouchStart: (e: React.TouchEvent) => void;
  onRemove: (() => void) | null;
  /** Pide "¿Quitar? Sí/No" antes de ejecutar onRemove — para paradas ya asignadas a un camión. */
  requireConfirm?: boolean;
}) {
  const isEntrega = parada.tipo === 'entrega';
  const short = parada.direccion.split(',')[0].substring(0, 20);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (!confirmOpen) return;
    const t = setTimeout(() => setConfirmOpen(false), 4000);
    return () => clearTimeout(t);
  }, [confirmOpen]);

  if (confirmOpen) {
    return (
      <div className="flex items-center gap-1 rounded-[6px] px-2 py-[5px] border border-kred/40 bg-kred/[0.06] min-h-[36px]">
        <span className="text-[11px] font-bold text-kred">¿Quitar?</span>
        <button onClick={e => { e.stopPropagation(); setConfirmOpen(false); onRemove?.(); }} onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
          className="text-[10px] font-bold text-white bg-kred rounded px-1.5 py-0.5">Sí</button>
        <button onClick={e => { e.stopPropagation(); setConfirmOpen(false); }} onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
          className="text-[10px] font-bold text-kmuted border border-black/[0.15] rounded px-1.5 py-0.5">No</button>
      </div>
    );
  }

  return (
    <div
      draggable onDragStart={onDragStart} onDragEnd={onDragEnd} onTouchStart={onTouchStart}
      className={`flex items-center gap-1 rounded-[6px] px-2 py-[3px] cursor-grab select-none [-webkit-touch-callout:none] transition-all border min-h-[30px] min-w-0 max-w-full touch-manipulation ${isDragging
        ? 'opacity-30 scale-95'
        : selected
          ? `ring-2 ring-knavy/40 ${isEntrega ? 'bg-blue-100 border-blue-400 text-blue-800' : 'bg-orange-100 border-orange-400 text-orange-800'}`
          : isEntrega
            ? 'bg-blue-50 border-blue-200 text-blue-700 active:bg-blue-100'
            : 'bg-orange-50 border-orange-200 text-orange-700 active:bg-orange-100'}`}
    >
      {onToggleSelect && (
        <button
          onClick={e => { e.stopPropagation(); onToggleSelect(); }}
          onMouseDown={e => e.stopPropagation()}
          onTouchStart={e => e.stopPropagation()}
          draggable={false}
          title="Seleccionar para mover en grupo"
          className={`w-[16px] h-[16px] rounded-full border flex items-center justify-center text-[9px] font-bold leading-none flex-shrink-0 ${selected ? 'bg-knavy border-knavy text-white' : 'bg-white border-black/25 text-transparent'}`}
        >✓</button>
      )}
      <span className="text-[11px] font-bold flex-shrink-0">{isEntrega ? '↓' : '↑'}</span>
      <span className="text-[11px] font-semibold truncate min-w-0 max-w-[80px]">{short}</span>
      {(parada.p > 0 || parada.b > 0) && (
        <span className="text-[10px] opacity-60 flex-shrink-0">{parada.p > 0 ? `${parada.p}p` : ''}{parada.b > 0 ? `${parada.b}b` : ''}</span>
      )}
      {onRemove && (
        <button
          onClick={e => { e.stopPropagation(); if (requireConfirm) setConfirmOpen(true); else onRemove(); }}
          onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
          className="text-[11px] opacity-40 hover:opacity-80 font-bold leading-none ml-auto pl-1 w-[14px] h-[14px] flex items-center justify-center flex-shrink-0">×</button>
      )}
    </div>
  );
}

function StoreTagComp({ store, tiendas, isDragging, selected, onToggleSelect, onDragStart, onDragEnd, onTouchStart, onRemove, requireConfirm, pendienteTerminar, fila, palletsMostrar, porPesar, onLupa }: {
  store: StoreTag; tiendas: Record<string, TiendaInfo>; isDragging: boolean;
  selected?: boolean; onToggleSelect?: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: (e: React.DragEvent) => void;
  onTouchStart?: (e: React.TouchEvent) => void;
  onRemove: (() => void) | null;
  /** Pide "¿Quitar? Sí/No" antes de ejecutar onRemove — para tiendas ya asignadas a un camión. */
  requireConfirm?: boolean;
  /** [Tienda Terminada] Tiene carga hoy pero Bodega todavía no la marcó terminada: se ve más clara,
   *  no se puede arrastrar ni seleccionar en grupo. Sirve para anticipar cuánto va a salir, sin
   *  dejar que se rutee con un conteo que todavía puede seguir creciendo. */
  pendienteTerminar?: boolean;
  /** [Vista A] Renglón completo (código, nombre, carga) en vez de chip. Mismos manejadores. */
  fila?: boolean;
  /** [Despacho unificado] Pallets a mostrar si difieren de `store.p` (tienda gris: incluye los que
   *  Picking tiene y Bodega todavía no guardó). Solo dibujo. */
  palletsMostrar?: number;
  /** [Despacho unificado] Cuántos pallets faltan por pesar. `undefined` = no se sabe (sin Picking). */
  porPesar?: number;
  /** [Despacho unificado] Abre el detalle de la carga (la lupa). Solo en el renglón. */
  onLupa?: () => void;
}) {
  const info = tiendas[store.c];
  // Tipo de tienda (Mall / Strip / Street / …) para el badge del chip — mismo helper que el Planificador.
  const tp = info ? tipoTienda(info.tipo, info.d, info.z) : null;
  const tipoLabel = tp ? tp.label.replace(' Center', '') : '';  // compacto: "Strip Center" → "Strip"
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (!confirmOpen) return;
    const t = setTimeout(() => setConfirmOpen(false), 4000);
    return () => clearTimeout(t);
  }, [confirmOpen]);

  if (confirmOpen) {
    return (
      <div className="flex items-center gap-1.5 rounded-[8px] px-2.5 py-[6px] border border-kred/40 bg-kred/[0.06] min-h-[38px]">
        <span className="text-[12px] font-bold text-kred">¿Quitar {formatCod(store.c)}?</span>
        <button onClick={e => { e.stopPropagation(); setConfirmOpen(false); onRemove?.(); }} onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
          className="text-[11px] font-bold text-white bg-kred rounded px-2 py-0.5">Sí</button>
        <button onClick={e => { e.stopPropagation(); setConfirmOpen(false); }} onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
          className="text-[11px] font-bold text-kmuted border border-black/[0.15] rounded px-2 py-0.5">No</button>
      </div>
    );
  }

  if (fila) {
    const b = (store.b + ((store as { ch?: number }).ch ?? 0));
    const p = palletsMostrar ?? store.p;
    // [Despacho unificado, 1 dic 2026] En el pool: VERDE = lista (Bodega la terminó, se puede
    // asignar), GRIS = sigue en Bodega. Las dos muestran su carga: antes la gris decía solo «En
    // Bodega» y quien arma los camiones no sabía cuánto venía. Dentro del camión (`onRemove`) el
    // renglón sigue neutro: ahí el color lo lleva la tarjeta del camión.
    const enPool = !onRemove;
    const verde = enPool && !pendienteTerminar;
    const carga = [p > 0 || b === 0 ? `${p} P` : '', b > 0 ? `${b} B` : ''].filter(Boolean).join(' · ');
    const detalle = porPesar === undefined ? null
      : porPesar > 0 ? `${porPesar} por pesar` : p > 0 ? 'todo pesado' : null;
    // Tocar el renglón marca la tienda (en la tablet es «toca las tiendas, toca el camión»). El
    // arrastre sigue igual: en el computador no dispara click, y en el dedo pide mantener.
    const alTocar = enPool && onToggleSelect ? () => onToggleSelect() : undefined;
    return (
      <div
        draggable={!pendienteTerminar} onDragStart={onDragStart} onDragEnd={onDragEnd} onTouchStart={onTouchStart}
        onClick={alTocar}
        // El teclado ya tiene el ✓ de adentro (enfocable); esto solo le da al renglón la misma tecla.
        onKeyDown={alTocar ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alTocar(); } } : undefined}
        tabIndex={alTocar ? -1 : undefined}
        role={alTocar ? 'button' : undefined}
        aria-pressed={alTocar ? !!selected : undefined}
        title={pendienteTerminar ? 'Bodega todavía no la termina: el conteo puede seguir creciendo' : undefined}
        className={`flex-1 flex items-center gap-2.5 rounded-[12px] border-[1.5px] px-2.5 py-2 min-h-[52px] min-w-0 select-none [-webkit-touch-callout:none] touch-manipulation transition-all ${isDragging
          ? 'opacity-30 scale-95 cursor-grab bg-knavy/[0.05] border-knavy/20'
          : pendienteTerminar
            ? 'cursor-not-allowed bg-[#EDEEF1] border-transparent text-kmuted'
            : selected
              ? `cursor-pointer ${verde ? 'bg-[#E7F6EC]' : 'bg-white'} border-knavy ring-2 ring-knavy/30 text-ktext`
              : verde
                ? 'cursor-pointer bg-[#E7F6EC] border-[#86D19F] text-ktext hover:border-[#15803D]'
                : 'cursor-grab bg-kbg border-black/[0.09] text-ktext hover:border-knavy/30'}`}
      >
        {onToggleSelect ? (
          <button
            onClick={e => { e.stopPropagation(); onToggleSelect(); }}
            onMouseDown={e => e.stopPropagation()}
            onTouchStart={e => e.stopPropagation()}
            draggable={false}
            aria-pressed={!!selected}
            aria-label={`Seleccionar ${formatCod(store.c)}`}
            className={`w-6 h-6 rounded-[7px] border-[1.5px] flex items-center justify-center text-[12px] font-bold leading-none flex-shrink-0 ${selected ? 'bg-knavy border-knavy text-white' : verde ? 'bg-[#15803D] border-[#15803D] text-white' : 'bg-white border-black/[0.22] text-transparent'}`}
          >✓</button>
        ) : pendienteTerminar ? (
          <span className="w-6 h-6 rounded-[7px] border-2 border-dashed border-black/[0.22] flex-shrink-0" aria-hidden="true" />
        ) : null}
        <span className="flex-1 min-w-0 flex flex-col leading-tight">
          <span className={`font-mono font-bold text-apoyo whitespace-nowrap ${pendienteTerminar ? 'text-[#5F6368]' : verde ? 'text-[#15803D]' : 'text-knavy'}`}>{formatCod(store.c)}</span>
          <span className="truncate text-rotulo tracking-normal font-medium text-kmuted">
            {pendienteTerminar ? 'En Bodega · ' : ''}{info?.n ?? ''}
          </span>
        </span>
        <span className="flex flex-col items-end leading-tight flex-shrink-0">
          {/* Congelados llega solo en bultos: «0 P · 3 B» es ruido, «3 B» dice lo mismo. */}
          <span className={`text-apoyo font-bold whitespace-nowrap ${pendienteTerminar ? 'text-ktext2' : verde ? 'text-ktext' : 'text-knavy'}`}>{carga}</span>
          {detalle && (
            <span className={`text-rotulo tracking-normal whitespace-nowrap ${porPesar ? 'font-semibold text-amber-700' : 'font-medium text-kmuted'}`}>{detalle}</span>
          )}
        </span>
        {onLupa && (
          // Se puede abrir aunque la tienda siga en Bodega: es justo cuando más sirve saber qué viene.
          <button
            onClick={e => { e.stopPropagation(); onLupa(); }}
            onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
            draggable={false}
            aria-label={`Ver lo que lleva ${formatCod(store.c)}`}
            title="Ver lo que lleva"
            className="w-9 h-9 -my-1 rounded-full flex items-center justify-center text-kmuted hover:text-knavy hover:bg-knavy/[0.06] active:bg-knavy/[0.1] flex-shrink-0 cursor-pointer">
            <Search size={17} strokeWidth={2.4} aria-hidden="true" />
          </button>
        )}
        {onRemove && (
          <button
            onClick={e => { e.stopPropagation(); if (requireConfirm) setConfirmOpen(true); else onRemove(); }}
            onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
            aria-label={`Quitar ${formatCod(store.c)} del camión`}
            className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[18px] font-bold text-kmuted hover:text-kred hover:bg-kred/[0.06] flex-shrink-0">×</button>
        )}
      </div>
    );
  }

  return (
    <div
      draggable={!pendienteTerminar} onDragStart={onDragStart} onDragEnd={onDragEnd} onTouchStart={onTouchStart}
      style={!isDragging ? { boxShadow: '0 1px 3px rgba(27,42,107,0.15)' } : undefined}
      className={`flex items-center gap-1.5 rounded-[8px] px-2 py-[3px] select-none [-webkit-touch-callout:none] transition-all border min-h-[30px] min-w-0 max-w-full touch-manipulation ${isDragging
        ? 'opacity-30 scale-95 cursor-grab bg-knavy/[0.05] border-knavy/20'
        : pendienteTerminar
          ? 'opacity-45 cursor-not-allowed bg-knavy/[0.03] border-knavy/[0.12] text-knavy/70 border-dashed'
          : selected
            ? 'cursor-grab bg-knavy/[0.15] border-knavy text-knavy ring-2 ring-knavy/40'
            : 'cursor-grab bg-knavy/[0.07] border-knavy/[0.25] text-knavy active:bg-knavy/[0.15]'}`}
      title={pendienteTerminar
        ? `Pendiente de "Tienda Terminada" en Bodega — el conteo puede seguir creciendo, todavía no se puede asignar a un camión`
        : (info ? `${info.n} · ${store.p}p ${store.b + ((store as { ch?: number }).ch ?? 0)}b` : `${store.c} · ${store.p}p ${store.b + ((store as { ch?: number }).ch ?? 0)}b`)}
    >
      {onToggleSelect && (
        <button
          onClick={e => { e.stopPropagation(); onToggleSelect(); }}
          onMouseDown={e => e.stopPropagation()}
          onTouchStart={e => e.stopPropagation()}
          draggable={false}
          title="Seleccionar para mover en grupo"
          className={`w-[17px] h-[17px] rounded-full border flex items-center justify-center text-[10px] font-bold leading-none flex-shrink-0 ${selected ? 'bg-knavy border-knavy text-white' : 'bg-white border-knavy/40 text-transparent'}`}
        >✓</button>
      )}
      {/* [Opción A] Contenido pegado a la izquierda (código · tipo · carga), sin hueco muerto, y la ×
          fija al borde derecho (ml-auto). El alto bajó de 38 a 30px.

          PRIORIDAD ANTE ANGOSTURA — corregida el 29/09/2026. Antes cedía la CARGA, y era la peor
          elección posible: en una tarjeta angosta `2p·1b` se recortaba a una astilla de un carácter
          —se veía `46 TRE Mall ⌄ ×`— y desaparecía justo el número con el que se decide qué cabe en
          el camión. El TIPO de la tienda (Mall / Strip / Tienda) es contexto y además sigue entero
          en el `title` del chip; los pallets y bultos no se pueden adivinar.

          Ahora el orden de quién cede es: primero el TIPO, después nadie. El código, la carga y la
          × no se achican nunca. */}
      {pendienteTerminar && <span className="text-[11px] flex-shrink-0" aria-hidden="true">⏳</span>}
      <span className="font-mono font-bold text-[13px] flex-shrink-0 whitespace-nowrap">{formatCod(store.c)}</span>
      {tp && (
        <span className="text-[9.5px] font-bold px-1 py-px rounded leading-none min-w-0 truncate"
          style={{ color: tp.color, background: `${tp.color}1A`, border: `1px solid ${tp.color}40` }}
          title={tp.label}>
          {tipoLabel}
        </span>
      )}
      <span className="text-[11px] text-knavy/60 font-semibold flex-shrink-0 whitespace-nowrap">
        {store.p}p{(store.b + ((store as { ch?: number }).ch ?? 0)) > 0 ? `·${store.b + ((store as { ch?: number }).ch ?? 0)}b` : ''}
      </span>
      {onRemove && (
        <button
          onClick={e => { e.stopPropagation(); if (requireConfirm) setConfirmOpen(true); else onRemove(); }}
          onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
          className="text-[13px] text-knavy/40 hover:text-knavy font-bold leading-none ml-auto pl-1 w-[16px] h-[16px] flex items-center justify-center flex-shrink-0">×</button>
      )}
    </div>
  );
}
