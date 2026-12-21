'use client';

import { createContext, useContext, useReducer, useCallback, useEffect, useRef, useState, ReactNode } from 'react';
import { debeConsultar, pestanaALaVista, tocaCompleta, TICK_MS } from '@/lib/ritmoDePoll';
import { esperaDePush } from '@/lib/esperaDePush';
import { renumerarSoloSinOrden } from '@/features/despacho/shared/numeroCard';
import type { AppState, DispatchItem, TipoContenido, TipoPaquete, PdfData } from '../types';
import { useAuth } from '@/components/AuthProvider';
import { pushSessionStateResult, REINTENTO_PUSH_MS, subscribeToSessionState, fetchSessionStateMeta, remotoEsMasViejo } from '@/lib/userSessionState';
import { useVisibilityRefetch } from '@/hooks/useVisibilityRefetch';
import { pedirKeepalive } from '@/lib/subidaAlCerrar';
import { mergeEntriesByKey, mergeItemsByTienda } from '@/features/despacho/santiago/context/mergeItems';
import { agregarSinDuplicar } from '@/features/despacho/shared/itemPorUnidad';
import { stableItemKey } from '@/features/despacho/shared/formRowsReconcile';
import { crearLoQueTieneElServidor, esperaDeRescate, mismasTiendas, huellaNacional } from '@/features/despacho/shared/loQueTieneElServidor';
import { serializarBase } from '@/features/despacho/shared/syncBase';
import { tieneLapida, lapidasComoLista, absorberLapidas, anotarItemSinUnidad } from '@/features/despacho/shared/lapidasBorrado';
import { elegirVersion, sellarCambios } from '@/features/despacho/shared/versionDeItem';
import { estaRegistrado, marcarRegistro, fusionarRegistros, migrarRegistroViejo, traeRegistrosNuevos, decidir, fusionarDecisiones, aplicarDecisiones, type RegistroPorFecha, type DecisionPorFecha } from '@/features/despacho/shared/registroPorFecha';
import { diaDeTrabajoActual } from '@/features/despacho/shared/diaDeTrabajoActual';
import { fechaDespachoBodega, mediodiaDe } from '@/features/despacho/shared/fechaLocal';

const today = new Date();
const days = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
const months = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const dispatchDate = `${days[today.getDay()]} ${today.getDate()} ${months[today.getMonth()]}`;

const initialState: AppState = {
  activeTab: 0,
  selectedTienda: null,
  currentTipo: 'comida',
  currentPkg: 'pallet',
  dispatch: {},
  pdfData: {},
  selection: {},
  sheetsUrl: typeof window !== 'undefined' ? (localStorage.getItem('sheetsUrl') || '') : '',
  dispatchDate,
  toast: null,
};

type Action =
  /** Solo para el `dispatch` del provider: el estado ya calculado contra `stateRef`. */
  | { type: '__ESTADO'; estado: AppState }
  | { type: 'SET_TAB'; payload: number }
  | { type: 'SET_TIENDA'; payload: string | null }
  | { type: 'SET_TIPO'; payload: TipoContenido }
  | { type: 'SET_PKG'; payload: TipoPaquete }
  | { type: 'ADD_ITEM'; tienda: string; item: DispatchItem }
  | { type: 'DELETE_ITEM'; tienda: string; idx: number }
  | { type: 'RENUMBER'; tienda: string }
  | { type: 'CLEAR_TIENDA'; tienda: string }
  | { type: 'CLEAR_ALL' }
  | { type: 'SET_PDF'; tienda: string; data: PdfData }
  | { type: 'CLEAR_PDF'; tienda: string }
  | { type: 'UPDATE_ITEMS'; tienda: string; items: DispatchItem[] }
  | { type: 'TOGGLE_SELECTION'; tienda: string; idx: number }
  | { type: 'TOGGLE_ALL_SELECTION'; tienda: string; count: number }
  | { type: 'SELECT_ALL_GLOBAL'; selectAll: boolean }
  | { type: 'SET_SHEETS_URL'; payload: string }
  | { type: 'SHOW_TOAST'; msg: string; color?: string }
  | { type: 'HIDE_TOAST' }
  | { type: 'LOAD_STATE'; payload: { dispatch?: Record<string, DispatchItem[]>; pdfData?: Record<string, PdfData>; registrado?: boolean; registros?: RegistroPorFecha; decisiones?: DecisionPorFecha; fechaDespacho?: string } }
  | { type: 'SET_FECHA_DESPACHO'; payload: string }
  | { type: 'SET_REGISTRADO'; payload: boolean };

// [E3b/C1] Garantiza un `id` estable a cada ítem (los ítems Nacional no lo traían y `renumber`
// crea objetos nuevos, así que `orden` no sirve como llave). Preserva el id existente (viaja en
// el objeto entre dispositivos vía shared_session_state), solo asigna si falta.
let _idCounter = 0;
function conId(item: DispatchItem): DispatchItem {
  return item.id ? item : { ...item, id: `di-${Date.now().toString(36)}-${(_idCounter++).toString(36)}` };
}

/**
 * Renumera tras un alta o un borrado.
 *
 * Antes lo hacía por POSICIÓN para las cuatro clases, chocolates incluidos. Eso deshacía, en la
 * acción siguiente, lo que el componente había calculado bien: el CH conserva el número que quedó
 * IMPRESO en su etiqueta (`seq`), y el reducer se lo reescribía como si fuera uno más de la fila.
 * Es el bug que `numeroCard` documenta en su cabecera —"el CH3 pasaba a llamarse CH1"— reapareciendo
 * por la puerta de atrás.
 *
 * El reducer no puede ver el `seq` (vive en el estado del componente), pero no le hace falta:
 * alcanza con NO tocar a los chocolates, que ya traen su número puesto.
 */
function renumber(items: DispatchItem[]): DispatchItem[] {
  return renumerarSoloSinOrden(items).map(conId);
}

/** Sella los ítems cuya carga cambió en esta acción LOCAL. Ver `shared/versionDeItem.ts`. */
function sellar(antes: DispatchItem[] | undefined, despues: DispatchItem[]): DispatchItem[] {
  return sellarCambios(antes ?? [], despues, stableItemKey, Date.now());
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case '__ESTADO':
      return action.estado;
    case 'SET_TAB':
      return { ...state, activeTab: action.payload };
    case 'SET_TIENDA':
      // Al cambiar de tienda, volver el tipo de paquete a sus defaults para que el
      // form de la nueva tienda no herede el tipo de la anterior (defaults de initialState).
      return { ...state, selectedTienda: action.payload, currentPkg: 'pallet', currentTipo: 'comida' };
    case 'SET_TIPO':
      return { ...state, currentTipo: action.payload };
    case 'SET_PKG':
      return { ...state, currentPkg: action.payload };
    case 'ADD_ITEM': {
      const prev = state.dispatch[action.tienda] || [];
      anotarItemSinUnidad(action.item, 'vivo');
      // Si la unidad de Picking ya tiene ítem (lo guardó otro equipo), se reemplaza: no se suma otro.
      const updated = sellar(prev, renumber(agregarSinDuplicar(prev, action.item)));
      const pos = updated.findIndex(i => action.item.pickingSlotId != null && i.pickingSlotId === action.item.pickingSlotId);
      const sel = new Set(state.selection[action.tienda] || []);
      sel.add(pos >= 0 ? pos : updated.length - 1);
      return {
        ...state,
        dispatch: { ...state.dispatch, [action.tienda]: updated },
        selection: { ...state.selection, [action.tienda]: sel },
      };
    }
    case 'DELETE_ITEM': {
      // Sin unidad de Picking no hay slot que deje lápida: la deja el ítem. Ver `anotarItemSinUnidad`.
      anotarItemSinUnidad((state.dispatch[action.tienda] || [])[action.idx], 'borrado');
      const items = (state.dispatch[action.tienda] || []).filter((_, i) => i !== action.idx);
      const updated = renumber(items);
      const sel = new Set<number>();
      (state.selection[action.tienda] || new Set()).forEach(i => {
        if (i < action.idx) sel.add(i);
        else if (i > action.idx) sel.add(i - 1);
      });
      return {
        ...state,
        dispatch: { ...state.dispatch, [action.tienda]: updated },
        selection: { ...state.selection, [action.tienda]: sel },
      };
    }
    case 'UPDATE_ITEMS':
      return { ...state, dispatch: { ...state.dispatch, [action.tienda]: sellar(state.dispatch[action.tienda], action.items.map(conId)) } };
    case 'CLEAR_TIENDA': {
      const d = { ...state.dispatch }; delete d[action.tienda];
      const p = { ...state.pdfData }; delete p[action.tienda];
      const s = { ...state.selection }; delete s[action.tienda];
      return { ...state, dispatch: d, pdfData: p, selection: s };
    }
    case 'CLEAR_ALL':
      return { ...state, dispatch: {}, pdfData: {}, selection: {} };
    case 'SET_PDF':
      return { ...state, pdfData: { ...state.pdfData, [action.tienda]: action.data } };
    case 'CLEAR_PDF': {
      const p = { ...state.pdfData }; delete p[action.tienda];
      return { ...state, pdfData: p };
    }
    case 'TOGGLE_SELECTION': {
      const sel = new Set(state.selection[action.tienda] || []);
      sel.has(action.idx) ? sel.delete(action.idx) : sel.add(action.idx);
      return { ...state, selection: { ...state.selection, [action.tienda]: sel } };
    }
    case 'TOGGLE_ALL_SELECTION': {
      const cur = state.selection[action.tienda];
      const allSel = cur && cur.size === action.count;
      const sel = allSel ? new Set<number>() : new Set(Array.from({ length: action.count }, (_, i) => i));
      return { ...state, selection: { ...state.selection, [action.tienda]: sel } };
    }
    case 'SELECT_ALL_GLOBAL': {
      // Selecciona (o limpia) TODOS los items de TODAS las tiendas con items.
      if (!action.selectAll) return { ...state, selection: {} };
      const selection: Record<string, Set<number>> = {};
      for (const [tienda, items] of Object.entries(state.dispatch)) {
        if (items.length > 0) selection[tienda] = new Set(items.map((_, i) => i));
      }
      return { ...state, selection };
    }
    case 'SET_SHEETS_URL':
      if (typeof window !== 'undefined') localStorage.setItem('sheetsUrl', action.payload);
      return { ...state, sheetsUrl: action.payload };
    case 'SHOW_TOAST':
      return { ...state, toast: { msg: action.msg, color: action.color } };
    case 'HIDE_TOAST':
      return { ...state, toast: null };
    case 'LOAD_STATE': {
      // Se ADOPTAN los registros del otro equipo (un `true` nunca se pierde) y se conserva el
      // booleano viejo que traen los estados ya guardados. Ver shared/registroPorFecha.
      // Las decisiones explícitas se unen por hora —gana la más nueva— y se aplican DESPUÉS de
      // todo lo demás: si fueran antes, el booleano viejo que migra del remoto volvería a marcar
      // el día que se acaba de reabrir. Ver shared/registroPorFecha.
      const decisiones = fusionarDecisiones(state.decisiones, action.payload.decisiones);
      const registros = aplicarDecisiones(migrarRegistroViejo(
        fusionarRegistros(state.registros, action.payload.registros),
        action.payload.registrado, action.payload.fechaDespacho,
      ), decisiones);
      return {
        ...state,
        dispatch:   action.payload.dispatch
          ? Object.fromEntries(Object.entries(action.payload.dispatch).map(([k, v]) => [k, v.map(conId)]))
          : state.dispatch,
        pdfData:    action.payload.pdfData     ?? state.pdfData,
        registros,
        decisiones,
        // `registrado` pasa a ser DERIVADO del mapa: los componentes lo siguen leyendo igual.
        registrado: estaRegistrado(registros, fechaDespachoBodega(state.fechaDespacho, mediodiaDe(SESSION_DATE))),
      };
    }
    case 'SET_FECHA_DESPACHO':
      // Cambiar la fecha YA NO borra el registro. Acá iba `registrado: false`, y mover la fecha
      // para dejar lista la carga de mañana desregistraba el día que sí se había registrado — y
      // ese false se empujaba a todos los equipos. Es el caso del 28/09 en Nacional.
      return {
        ...state,
        fechaDespacho: action.payload,
        registrado: estaRegistrado(state.registros, action.payload),
      };
    case 'SET_REGISTRADO': {
      // LA FECHA DE DESPACHO SE CALCULA, NO SE LEE CRUDA.
      //
      // `state.fechaDespacho` está VACÍO mientras nadie toque el selector a mano — verificado en vivo el
      // 01/10: los dos espejos tenían `(VACIO)` en el estado compartido mientras la pantalla mostraba
      // 02/10/2026, porque la pantalla CALCULA el día hábil siguiente para mostrarlo.
      //
      // Marcar el registro con esa fecha vacía no hace nada: `marcarRegistro` devuelve el mapa sin
      // cambios, así que `registros` quedaba en `{}` y el día se leía como NO registrado. El botón
      // volvía a rojo y al otro día salía el banner «DESPACHO SIN REGISTRAR» sobre un día que sí se
      // había registrado — que es lo que el #643 creyó arreglar y no arregló.
      //
      // `fechaDespachoBodega` es la MISMA función que usan el selector y la escritura de la planilla.
      //
      // REABRIR TAMBIÉN SE ASIENTA. Borrar la fecha del mapa no alcanzaba: la fila compartida
      // seguía con el `true` y el merge lo re-adoptaba al primer evento (12/10/2026, el botón
      // volvía solo a Completado). La hora sale de acá y no de la acción para no tocar los seis
      // sitios que despachan esto; la parte decidible es pura y está testeada (`decidir`).
      const fecha = fechaDespachoBodega(state.fechaDespacho, mediodiaDe(SESSION_DATE));
      const registros  = marcarRegistro(state.registros, fecha, action.payload);
      const decisiones = decidir(state.decisiones, fecha, action.payload, Date.now());
      return { ...state, registros, decisiones, registrado: action.payload };
    }
    default:
      return state;
  }
}

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  showToast: (msg: string, color?: string) => void;
  getStats: () => { pallets: number; bultos: number; contenedores: number; chocolates: number; tiendas: number };
  /** `extra` pisa campos del estado: hace falta cuando se llama en la misma vuelta que un
   *  `dispatch`, porque ahí `stateRef` todavía tiene el valor viejo. */
  flushPending: (extra?: { registrado?: boolean; registros?: RegistroPorFecha }) => void;
  /** [Bodega · indicador visible] El canal de tiempo real puede quedar unido y mudo sin avisar
   *  (reinicio/rebalanceo del servidor, throttle) — el respaldo por polling ya no se apaga en ese
   *  caso (ver lib/ritmoDePoll.ts), pero hasta ahora nadie en pantalla se enteraba. `canalSano`
   *  expone la misma señal que ya se rastreaba en un closure, para que un componente la muestre. */
  canalSano: boolean;
  /** [Bodega · tarjeta "llena pero no guardada" al entrar] Ver el mismo campo en
   *  SantiagoContext.tsx — misma señal, mismo motivo: abrir una tienda usaba lo que ya hubiera en
   *  memoria; si el compañero guardó mientras este equipo estaba en background, el peso llegaba
   *  rápido por picking_pallets pero el ítem "guardado" podía demorar minutos. */
  catchUp: () => void;
  /** `true` cuando ya se bajó el estado del día desde el servidor (o la bajada falló). Antes de eso
   *  el estado es el arranque de localStorage, que puede tener horas: no hay que publicar conteos
   *  con él. Ver `features/despacho/shared/conteosDeBodega.ts`. */
  hidratado: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

// Día del CD (America/Santiago), el mismo que usan los helpers del servidor. Con el día del reloj
// del equipo, el servidor (que corre en UTC) generaba OTRA clave que el navegador al hidratar.
// El día que esta pantalla trabaja: hoy, o el que venga en `?dia=` (ver `diaDeTrabajo.ts`).
const SESSION_DATE = diaDeTrabajoActual();
const REGIONES_KEY = `regionesState_${SESSION_DATE}`;

function loadInitialState(): AppState {
  if (typeof window === 'undefined') return initialState;
  try {
    const raw = localStorage.getItem(REGIONES_KEY);
    if (!raw) return initialState;
    const saved = JSON.parse(raw);
    return { ...initialState, dispatch: saved.dispatch || {}, pdfData: saved.pdfData || {}, registrado: saved.registrado ?? false };
  } catch { return initialState; }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatchReact] = useReducer(reducer, undefined, loadInitialState);
  const { user } = useAuth();
  const userId = user?.id;
  // [Bodega · indicador visible] Espeja el `realtimeConnected` de closure de más abajo, sin
  // tocar la lógica que ya usa ese closure (el polling de respaldo) — esto es solo para que un
  // componente pueda mostrarlo, nunca decide nada por sí mismo.
  const [canalSano, setCanalSano] = useState(true);

  // Always-current ref so async callbacks never see stale state
  const stateRef        = useRef(state);
  stateRef.current      = state;
  // `stateRef` se adelanta en el MISMO instante del dispatch, no recién en el próximo render. Entre
  // un dispatch y su render (después de un `await`, React no pinta en el acto) podía llegar un
  // remoto, mezclarse contra el estado de ANTES y su LOAD_STATE borraba lo recién agregado: la
  // unidad volvía «sin guardar» con sus datos. El reducer es puro, así que calcularlo dos veces
  // (acá y en React) da lo mismo.
  //
  // React recibe el estado ya calculado (`__ESTADO`), no la acción: el reducer asigna ids con
  // `Date.now()`, y calcularlo dos veces daría dos ids distintos para el mismo ítem.
  const dispatch = useCallback((action: Action) => {
    const siguiente = reducer(stateRef.current, action);
    stateRef.current = siguiente;
    dispatchReact({ type: '__ESTADO', estado: siguiente });
  }, []);
  // [P5] Base del merge / corta-ecos. SIEMPRE con `serializarBase` (misma forma en todos los
  // puntos): antes cada sitio serializaba una forma distinta del mismo objeto, así que la
  // comparación no coincidía nunca y cada equipo re-empujaba todo remoto que adoptaba.
  const lastPushedRef   = useRef<string>((() => {
    if (typeof window === 'undefined') return '';
    try {
      const raw = localStorage.getItem(REGIONES_KEY);
      if (!raw) return '';
      return serializarBase(JSON.parse(raw));
    } catch { return ''; }
  })());
  // Payload COMPLETO del último push (incluye fechaDespacho/registrado): solo para el chequeo de
  // "¿cambió algo que haya que empujar?". No se usa como base del merge.
  const lastPushedFullRef = useRef<string>('');
  const debounceRef     = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPushingRef    = useRef(false); // true while the async Supabase upsert is in-flight
  const isInitializedRef = useRef(false);
  // Lo mismo que `isInitializedRef`, pero como estado: los efectos que publican conteos tienen que
  // volver a correr cuando cambia. Ver `hidratado` en AppContextValue.
  const [hidratado, setHidratado] = useState(false);
  const clearedAtRef    = useRef<number>(0); // timestamp of last intentional CLEAR_ALL push
  const lastPushCompletedAtRef = useRef<number>(0); // timestamp when last Supabase push completed
  const lastPushTimestampRef   = useRef<number>(0); // pushedAt value included in last push payload
  const lastServerStampRef     = useRef<number>(0); // [C3/RC-6] updated_at (reloj SERVIDOR) del último push/adopción
  const catchUpRef        = useRef<(completa?: boolean) => void>(() => {}); // [P9] re-fetch + apply remoto (catch-up)
  // Qué tiene el servidor, para no volver a subir lo que ya está. Ver `loQueTieneElServidor.ts`.
  const servidorRef = useRef(crearLoQueTieneElServidor());
  // Si tras fusionar tengo algo que la base no, hay que volver a subirlo aunque ya lo haya subido
  // antes. Ver «El rescate» en `loQueTieneElServidor.ts`.
  const rescatesRef = useRef<number[]>([]);
  const rescateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rescatarSiFalta = (tengo: unknown, llego: unknown) => {
    if (mismasTiendas(tengo, llego)) return;
    const { espera, previos } = esperaDeRescate(rescatesRef.current, Date.now());
    rescatesRef.current = previos;
    if (espera === 0) { lastPushedFullRef.current = ''; return; }   // lo sube el efecto de siempre
    if (rescateTimerRef.current) return;
    rescateTimerRef.current = setTimeout(() => {
      rescateTimerRef.current = null;
      lastPushedFullRef.current = '';
      flushRef.current();
    }, espera);
  };
  useEffect(() => () => { if (rescateTimerRef.current) clearTimeout(rescateTimerRef.current); }, []);
  // Un push que falla NO se da por hecho. `pushSessionState` devolvía `null` ante un error y nunca
  // rechazaba, así que el `.catch` que debía deshacer la marca de «ya empujado» no corría jamás:
  // si se cortaba el Wi-Fi en el último cambio (o en el de REGISTRAR), el equipo lo daba por
  // guardado y no volvía a intentarlo. Ahora se deshace la marca —solo si nada más nuevo salió
  // después— y se reintenta solo, con lo que haya en ese momento.
  const reintentoPushRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushRef         = useRef<() => void>(() => {});
  const pushFallido = (enviado: string, prevBase: string, prevFull: string) => {
    if (lastPushedFullRef.current === enviado) { lastPushedRef.current = prevBase; lastPushedFullRef.current = prevFull; }
    if (reintentoPushRef.current) return;
    reintentoPushRef.current = setTimeout(() => { reintentoPushRef.current = null; flushRef.current(); }, REINTENTO_PUSH_MS);
  };
  useEffect(() => () => { if (reintentoPushRef.current) clearTimeout(reintentoPushRef.current); }, []);
  const pendingCatchupRef = useRef(false);                // [P9] remoto llegó durante push local → catch-up al terminar
  // [P5] Catch-up programado cuando un remoto cae dentro de la ventana de 3 s post-push.
  const ventanaCatchupRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vencimientoPushRef = useRef<number>(0);  // tope del debounce (ver lib/esperaDePush)

  // Load + subscribe + poll (Realtime fires instantly; poll is the guaranteed fallback)
  useEffect(() => {
    isInitializedRef.current = false;
    setHidratado(false);
    if (!userId) return;

    const handleRemote = (remoteState: unknown, updatedAt?: number) => {
      // Solo se difiere mientras el upsert está EN VUELO: aplicar una fusión a mitad de la escritura
      // competiría con su `finally`. Un push meramente AGENDADO (el debounce) ya no bloquea nada.
      //
      // Esa era la causa de que se perdiera trabajo con varias personas: mientras tu equipo tenía un
      // guardado pendiente, el cambio del compañero se descartaba — y después tu equipo escribía el
      // blob COMPLETO, sin el pallet de él. La fila es una sola por día y gana el último que escribe,
      // así que el ítem se borraba. Peor: para quien lo había ingresado, ese ítem estaba en su base y
      // ya no venía en el remoto, así que el merge lo leía como "lo borró el otro" y se lo quitaba
      // también. Medido el 16/09: de 78 unidades registradas, 16 hubo que reingresarlas.
      //
      // Fusionar acá es seguro: el corta-ecos de más abajo descarta el remoto que es nuestro propio
      // push, y si lo local está limpio se adopta el remoto como nueva base (no se re-empuja).
      if (isPushingRef.current) { pendingCatchupRef.current = true; return; }
      // Block for 3 s after push completes — Supabase propagation lag can cause stale remote to overwrite our data.
      // [P5] Pero NO se descarta: se PROGRAMA un catch-up para cuando la ventana expire. Antes era un
      // `return` seco y el cambio del compañero se perdía para siempre (el `pendingCatchupRef` de
      // arriba solo se consume al terminar un push, y acá el push ya terminó). Con varias personas
      // registrando —cada una empuja cada ~2.5 s— es muy probable que un push ajeno caiga justo en
      // esta ventana; sin esto, se perdían registros de otros en silencio.
      const restante = 3_000 - (Date.now() - lastPushCompletedAtRef.current);
      if (restante > 0) {
        if (ventanaCatchupRef.current === null) {
          ventanaCatchupRef.current = setTimeout(() => {
            ventanaCatchupRef.current = null;
            catchUpRef.current();
          }, restante + 50);
        }
        return;
      }
      // Block for 30 s after an intentional CLEAR_ALL to prevent remote from restoring cleared data
      if (Date.now() - clearedAtRef.current < 30_000) return;
      const remote = remoteState as { dispatch?: Record<string, DispatchItem[]>; pdfData?: Record<string, PdfData>; sessionDate?: string; pushedAt?: number; registrado?: boolean; registros?: RegistroPorFecha; decisiones?: DecisionPorFecha; fechaDespacho?: string };
      // Reject data from a different calendar day — prevents stale sessions from other devices
      // from pushing yesterday's guides into today's view. Old records without sessionDate are also rejected.
      if (remote.sessionDate !== SESSION_DATE) return;
      // Las lápidas son acumulativas: se incorporan aunque el remoto sea viejo o sea mi eco.
      absorberLapidas((remoteState as { borrados?: unknown }).borrados);
      // [C3/RC-6] Rechaza un remoto MÁS VIEJO que lo último que ya incorporé, ordenando por reloj del
      // SERVIDOR (updated_at) para no depender del reloj de cada equipo; sin server-stamp cae al
      // pushedAt del cliente (comportamiento previo). Evita que un push stale pise lo ya guardado.
      if (remotoEsMasViejo(updatedAt, lastServerStampRef.current, remote.pushedAt, lastPushTimestampRef.current)) return;
      // [P5] Corta-ecos con la MISMA serialización que la base (antes se comparaba el remoto crudo
      // —con sessionDate/pushedAt— contra una base sin esos campos, así que no coincidía nunca y
      // cada equipo re-empujaba lo que adoptaba: tormenta de escrituras que no converge).
      const huellaRemota = huellaNacional(remoteState as Parameters<typeof huellaNacional>[0]);
      servidorRef.current.llego(huellaRemota);
      // Es exactamente lo que ya tengo (casi siempre, mi propio eco): no hay nada que fusionar.
      const local = { ...stateRef.current, borrados: lapidasComoLista() };
      if (huellaNacional(local) === huellaRemota) {
        lastPushedRef.current = serializarBase(stateRef.current);
        if (updatedAt != null && updatedAt > lastServerStampRef.current) lastServerStampRef.current = updatedAt;
        return;
      }
      const remoteStr = serializarBase(remoteState as { dispatch?: unknown; pdfData?: unknown });
      if (remoteStr === lastPushedRef.current) {
        // Mismos ítems, pero el otro equipo puede haber REGISTRADO el día. Eso sí se adopta: ver
        // `traeRegistrosNuevos`.
        if (traeRegistrosNuevos(stateRef.current.registros, remote.registros, stateRef.current.decisiones)) {
          dispatch({ type: 'LOAD_STATE', payload: { registros: remote.registros, decisiones: remote.decisiones } });
        }
        if (updatedAt != null && updatedAt > lastServerStampRef.current) lastServerStampRef.current = updatedAt;
        return; // already in sync
      }
      // Voy a incorporar este remoto → avanzo el reloj de servidor de referencia.
      if (updatedAt != null && updatedAt > lastServerStampRef.current) lastServerStampRef.current = updatedAt;

      // Per-tienda merge: local dirty (changed since last push) → local wins; clean → remote wins.
      let lastPushed: { dispatch?: Record<string, DispatchItem[]>; pdfData?: Record<string, PdfData> } = {};
      try { lastPushed = JSON.parse(lastPushedRef.current); } catch { lastPushed = {}; }
      const lastDispatch = lastPushed.dispatch ?? {};
      const lastPdfData  = lastPushed.pdfData  ?? {};

      // ── dispatch merge ──────────────────────────────────────────────
      // [E3b/C2] Merge POR-ÍTEM (misma función que RM/Costa). Antes era por TIENDA completa (dirty ⇒
      // gana toda la local), lo que hacía que dos personas editando la MISMA tienda se pisaran (A
      // editaba dims mientras B agregaba un bulto ⇒ uno perdía su cambio). Ahora, en las tiendas que
      // edité, reconcilia ítem por ítem con `stableItemKey` (id estable de C1); las tiendas que no
      // toqué siguen adoptando la remota tal cual (ausencia remota = borrado intencional).
      const remoteDispatch = remote.dispatch ?? {};
      const localDispatch  = stateRef.current.dispatch;
      // [Aviso de conflicto 2026-09-09] Igual que Santiago: si A y B cambiaron el MISMO ítem de
      // forma distinta desde el último sync de cada uno, se avisa vía evento (el toast vive en
      // TiendasPage.tsx, no en este provider). Gana local igual, pero ya no en silencio.
      const mergedDispatch = mergeItemsByTienda(remoteDispatch, localDispatch, lastDispatch, stableItemKey,
        (tiendaNombre, item) => {
          if (typeof window === 'undefined') return;
          // `dispatch` está indexado por NOMBRE de tienda (no cod) en este contexto — se manda tal
          // cual, el listener ya lo usa directo para el mensaje.
          window.dispatchEvent(new CustomEvent('bodega-conflicto-edicion', { detail: { tiendaNombre, orden: item.orden } }));
        },
        // [Lápidas] Lo que se borró (acá o en otro equipo) no vuelve. Es la única señal de borrado
        // que respeta el merge: desde el 29/09 la ausencia en el remoto ya no borra nada.
        // [Versión] Y entre dos versiones del mismo ítem gana la buena, no la del último que
        // escribió la fila. Ver `shared/versionDeItem.ts`.
        tieneLapida, elegirVersion);
      rescatarSiFalta(mergedDispatch, remoteDispatch);

      // ── pdfData merge ── mismo criterio por-clave que las guías de RM/Costa (mergeEntriesByKey):
      // dirty ⇒ gana la local (subida/borrado sin empujar); limpia ⇒ manda la remota; y si el remoto
      // NO trae una clave limpia que yo sí tengo, la CONSERVO. Antes esto la borraba ("cleared
      // remotely"), pero un remoto stale/parcial —p. ej. el catch-up que re-consulta justo tras subir
      // un PDF— hacía DESAPARECER el PDF recién subido (el bug reportado: aparece el card verde y a
      // los segundos se va). El reset diario NO depende de esto (usa claves localStorage por día +
      // sessionDate), así que conservar es seguro.
      const remotePdf = remote.pdfData ?? {};
      const localPdf  = stateRef.current.pdfData;
      const mergedPdf: Record<string, PdfData> = mergeEntriesByKey(remotePdf, localPdf, lastPdfData);

      // Si lo local no cambió desde el último push, adoptamos el remoto como nueva base (y así no
      // se re-empuja). Ambos lados con `serializarBase` → la comparación ahora sí puede coincidir.
      const localStr = serializarBase({ dispatch: localDispatch, pdfData: localPdf });
      if (localStr === lastPushedRef.current) lastPushedRef.current = remoteStr;

      // Adoptar "registrado" desde otro equipo (solo si el remoto está registrado; nunca
      // des-registrar localmente con un remoto viejo).
      // Los registros del otro equipo se adoptan enteros: el merge es una unión donde un `true`
      // nunca se pierde, así que no hace falta el filtro que sí necesitaba el booleano suelto.
      dispatch({ type: 'LOAD_STATE', payload: { dispatch: mergedDispatch, pdfData: mergedPdf, registrado: remote.registrado === true ? true : undefined, registros: remote.registros, decisiones: remote.decisiones, fechaDespacho: remote.fechaDespacho } });
    };

    // [P9] Catch-up: re-consulta el estado y lo aplica (usado al volver a la pestaña/app y tras un push)
    // Solo baja el estado si es más nuevo que lo incorporado, salvo que se pida completo.
    catchUpRef.current = (completa = false) => {
      fetchSessionStateMeta('regiones', SESSION_DATE, completa ? 0 : lastServerStampRef.current).then((m) => { if (m?.state) handleRemote(m.state, m.updatedAt ?? undefined); }).catch(() => {});
    };

    // Initial fetch: use same per-tienda dirty merge as handleRemote.
    // lastPushedRef is pre-seeded from localStorage so the baseline reflects last session's state.
    // Items added since page load (dirty) → local wins; unchanged items → remote wins.
    fetchSessionStateMeta('regiones', SESSION_DATE)
      .then((m) => {
        isInitializedRef.current = true;
        if (m?.state) handleRemote(m.state, m.updatedAt ?? undefined);
        setHidratado(true);
      })
      .catch(() => { isInitializedRef.current = true; setHidratado(true); });

    // Realtime subscription (instant when WebSocket works). Track connection health so the
    // polling fallback below only runs when Realtime is actually down — otherwise we'd
    // re-download the full state blob every 15 s on every open tab (wasted egress).
    let realtimeConnected = false;
    const unsub = subscribeToSessionState('regiones', userId, handleRemote, (connected) => {
      const reconnected = connected && !realtimeConnected;
      realtimeConnected = connected;
      setCanalSano(connected); // solo espejo para UI — el closure de arriba sigue siendo la fuente que usa el polling
      // On (re)connect, fetch once to catch any change missed while the socket was down.
      if (reconnected) {
        fetchSessionStateMeta('regiones', SESSION_DATE, lastServerStampRef.current).then((m) => { if (m?.state) handleRemote(m.state, m.updatedAt ?? undefined); }).catch(() => {});
      }
    }, SESSION_DATE);

    // Respaldo: con el canal caído, cada 15 s. Con el canal SANO ya no se apaga — pasa a una vez
    // por minuto, solo para detectar que el canal quedó mudo. Antes el respaldo se apagaba del
    // todo mientras el canal dijera "conectado", y ese "conectado" solo cambia si el canal AVISA.
    // La caída muda (reinicio del servidor de tiempo real, rebalanceo, throttle) dejaba al equipo
    // ciego para siempre, y ciego se ve igual que "no pasó nada en bodega". Ver lib/ritmoDePoll.
    let tickPoll = 0;
    let consultas = 0;
    const pollId = setInterval(async () => {
      tickPoll += 1;
      if (!pestanaALaVista() || !debeConsultar(realtimeConnected, tickPoll)) return;
      consultas += 1;
      try {
        const m = await fetchSessionStateMeta('regiones', SESSION_DATE, tocaCompleta(consultas) ? 0 : lastServerStampRef.current);
        if (m?.state) handleRemote(m.state, m.updatedAt ?? undefined);
      } catch {}
    }, TICK_MS);

    return () => {
      unsub(); clearInterval(pollId);
      if (ventanaCatchupRef.current) { clearTimeout(ventanaCatchupRef.current); ventanaCatchupRef.current = null; }
    };
  }, [userId]);

  // Debounced push to Supabase (2.5 s after last change) + localStorage fallback.
  // The debounce window also throttles how often the full row is re-broadcast over Realtime
  // to every subscriber — a longer window means fewer rebroadcasts of the whole blob (egress).
  // Al DESMONTAR (navegar fuera) el debounce pendiente se cancela. El cleanup guarda en
  // localStorage —igual que RM/Costa— para no perder el trabajo en este equipo, pero NO empuja a
  // Supabase: un push async durante el desmontaje no es confiable. Por eso quien navega llama
  // `flushPending()` ANTES del router.push, y el cambio de visibilidad de la pestaña también lo
  // dispara. (Este comentario decía que el desmontaje ya garantizaba las dos cosas; no era así:
  // el cleanup solo hacía clearTimeout, sin guardar nada.)
  useEffect(() => {
    if (!isInitializedRef.current) return;
    const payload = { dispatch: state.dispatch, pdfData: state.pdfData, fechaDespacho: state.fechaDespacho, registrado: state.registrado, registros: state.registros, decisiones: state.decisiones, borrados: lapidasComoLista() };
    // [P5] "¿Hay algo que empujar?" mira el payload COMPLETO (incluye fechaDespacho/registrado);
    // la BASE del merge y del corta-ecos se guarda aparte con `serializarBase`.
    const current = JSON.stringify(payload);
    if (current === lastPushedFullRef.current) { vencimientoPushRef.current = 0; return; }
    // Esto ya está en el servidor: lo trajo otro equipo y acá solo se adoptó. Volver a subirlo era
    // el eco que multiplicaba cada cambio por la cantidad de equipos abiertos.
    const huella = huellaNacional(payload);
    if (servidorRef.current.tiene(huella)) {
      vencimientoPushRef.current = 0;
      lastPushedRef.current     = serializarBase(payload);
      lastPushedFullRef.current = current;
      try { localStorage.setItem(REGIONES_KEY, JSON.stringify(state)); } catch {}
      return;
    }

    // Debounce CON TOPE: se espera a que amaine, pero nunca más de 2,5 s desde el primer cambio
    // pendiente. Sin el tope, ahora que cada fusión remota es un cambio de estado más, cinco
    // personas empujando bastarían para que el push propio no saliera nunca.
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const { espera, vencimiento } = esperaDePush(vencimientoPushRef.current, Date.now());
    vencimientoPushRef.current = vencimiento;
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      vencimientoPushRef.current = 0;
      // Mark a clear so handleRemote won't restore data for 30 s
      const isEmpty = Object.keys(payload.dispatch).length === 0 && Object.keys(payload.pdfData).length === 0;
      if (isEmpty) clearedAtRef.current = Date.now();
      const prevLastPushed = lastPushedRef.current;
      const prevLastFull   = lastPushedFullRef.current;
      lastPushedRef.current     = serializarBase(payload);
      lastPushedFullRef.current = current;
      isPushingRef.current = true; // block handleRemote during the async upsert
      const pushedAt = Date.now();
      lastPushTimestampRef.current = pushedAt;
      const subida = servidorRef.current.sale();
      // Include sessionDate and pushedAt so other devices/tabs can reject stale pushes
      pushSessionStateResult('regiones', { ...payload, sessionDate: SESSION_DATE, pushedAt }, userId ?? undefined, SESSION_DATE)
        .then(({ ok, updatedAt: serverTs }) => {
          servidorRef.current.termino(subida, ok, huella);
          if (!ok) { pushFallido(current, prevLastPushed, prevLastFull); return; }
          if (serverTs != null) lastServerStampRef.current = Math.max(lastServerStampRef.current, serverTs); // [C3/RC-6] reloj de servidor de mi push
        })
        .catch(() => { servidorRef.current.termino(subida, false, huella); pushFallido(current, prevLastPushed, prevLastFull); })
        .finally(() => {
          isPushingRef.current = false; lastPushCompletedAtRef.current = Date.now();
          // [P9] Si llegó un remoto mientras empujábamos, ponerse al día ahora (no se descarta).
          if (pendingCatchupRef.current) { pendingCatchupRef.current = false; catchUpRef.current(); }
        });
      try { localStorage.setItem(REGIONES_KEY, JSON.stringify(state)); } catch {}
    }, espera);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
        // Guardado local sincrónico: lo que no alcanzó a empujarse no se pierde en este equipo.
        try { localStorage.setItem(REGIONES_KEY, JSON.stringify(stateRef.current)); } catch {}
      }
    };
  }, [state.dispatch, state.pdfData, state.fechaDespacho, state.registrado, state.decisiones]);

  const showToast = useCallback((msg: string, color?: string) => {
    dispatch({ type: 'SHOW_TOAST', msg, color });
    setTimeout(() => dispatch({ type: 'HIDE_TOAST' }), 3000);
  }, []);

  const getStats = useCallback(() => {
    let pallets = 0, bultos = 0, contenedores = 0, chocolates = 0, tiendas = 0;
    for (const items of Object.values(state.dispatch)) {
      if (items.length > 0) tiendas++;
      for (const item of items) {
        if (item.pkg === 'pallet') pallets++;
        else if (item.pkg === 'contenedor') contenedores++;
        else if (item.pkg === 'chocolate') chocolates++;
        else bultos++;
      }
    }
    return { pallets, bultos, contenedores, chocolates, tiendas };
  }, [state.dispatch]);

  // Flush any pending debounced push immediately — call before navigating away so data is never lost.
  /**
   * Empuja YA lo que estuviera pendiente. Se llama antes de navegar.
   *
   * `extra` pisa campos del estado. NO es un adorno: `stateRef.current` se actualiza en un efecto,
   * así que justo después de un `dispatch` todavía tiene el estado VIEJO. Quien llama a esto en la
   * misma vuelta que un dispatch —el modal de REGISTRAR— empujaba el estado de ANTES.
   *
   * El 30/09 los dos registros del día quedaron en `actividad_bodega` y en la planilla, pero el
   * estado compartido siguió diciendo `registrado: false` y `registros: {}`. Al día siguiente el
   * banner avisaba «DESPACHO SIN REGISTRAR · 30 SEP» sobre un día que sí se había registrado — y
   * ofrecía registrarlo otra vez.
   */
  const flushPending = useCallback((extra?: { registrado?: boolean; registros?: RegistroPorFecha }) => {
    if (!isInitializedRef.current) return;
    const payload = { dispatch: stateRef.current.dispatch, pdfData: stateRef.current.pdfData, fechaDespacho: stateRef.current.fechaDespacho, registrado: stateRef.current.registrado, registros: stateRef.current.registros, decisiones: stateRef.current.decisiones, borrados: lapidasComoLista(), ...extra };
    const current = JSON.stringify(payload);
    const huella = huellaNacional(payload);
    if (current === lastPushedFullRef.current || servidorRef.current.tiene(huella)) return;
    if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null; }
    vencimientoPushRef.current = 0;
    const prevPushed = lastPushedRef.current;
    const prevFull   = lastPushedFullRef.current;
    lastPushedRef.current     = serializarBase(payload);
    lastPushedFullRef.current = current;
    const pushedAt = Date.now();
    lastPushTimestampRef.current = pushedAt;
    const subida = servidorRef.current.sale();
    pushSessionStateResult('regiones', { ...payload, sessionDate: SESSION_DATE, pushedAt }, userId ?? undefined, SESSION_DATE)
      .then(({ ok, updatedAt: serverTs }) => {
        servidorRef.current.termino(subida, ok, huella);
        if (!ok) { pushFallido(current, prevPushed, prevFull); return; }
        if (serverTs != null) lastServerStampRef.current = Math.max(lastServerStampRef.current, serverTs); // [C3/RC-6]
      })
      .catch(() => { servidorRef.current.termino(subida, false, huella); pushFallido(current, prevPushed, prevFull); })
      .finally(() => { lastPushCompletedAtRef.current = Date.now(); });
    try { localStorage.setItem(REGIONES_KEY, JSON.stringify(stateRef.current)); } catch {}
  }, [userId]);

  // [P9] Al volver a la pestaña/app → catch-up con el estado remoto; al ocultarla → flush de pendientes.
  flushRef.current = () => flushPending();
  // Al ocultarse, la subida sale con keepalive: si se está cerrando la app, igual llega. Ver `subidaAlCerrar.ts`.
  useVisibilityRefetch(() => catchUpRef.current(), () => { pedirKeepalive(); flushPending(); });

  const catchUp = useCallback(() => catchUpRef.current(true), []);

  return (
    <AppContext.Provider value={{ state, dispatch, showToast, getStats, flushPending, canalSano, catchUp, hidratado }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
