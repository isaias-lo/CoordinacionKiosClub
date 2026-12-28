'use client';
import { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { formatCod } from '@/features/despacho/rutas/utils/helpers';
import { fetchCalendarioCompleto, writeCalendario } from '@/features/despacho/utils/useCalendario';
import { saveCalendario, fetchCalendarioSupa, subscribeToCalendarioSupa } from '@/lib/calendarioSync';
import {
  fetchCalendarioArmado, saveCalendarioArmado, subscribeToCalendarioArmado,
  computeDiff, crearNotificacion, fetchCalendarioDespacho,
  marcarNotificacionResuelta, type CalRecord as CalRecordType,
} from '@/lib/calendarioArmadoSync';
import {
  fetchCalendarioCongelados, saveCalendarioCongelados, subscribeToCalendarioCongelados,
} from '@/lib/calendarioCongeladosSync';
import { TIENDAS_INICIAL, GPS_INICIAL } from '@/features/despacho/rutas/data/tiendas';
import { tipoTienda } from '@/features/despacho/rutas/utils/tipoTienda';
import { useReordenarTactil } from '@/features/despacho/rutas/utils/useReordenarTactil';
import { ladoDeLinea, moverEnLista } from '@/features/despacho/rutas/utils/reordenarTactil';
import PanelOrdenSugerido from './components/PanelOrdenSugerido';
import CalendarioMovil from './components/CalendarioMovil';
import { useIsMobile } from '@/features/despacho/rutas/utils/useIsMobile';
import {
  grupoCalendario, tipoVisual, buscarTiendas, fueraDeGrupo, moverASuGrupo,
  fusionarCalendario, mismoCalendario, type Sugerencia,
} from './grupoCalendario';
import CalendarioSemanaA from '@/features/despacho/rutas/components/CalendarioSemanaA';
import { esRegionNorte } from '@/lib/sectores';
import CalendarioNotificaciones from '@/components/CalendarioNotificaciones';
import {
  Package, Waves, Building2, ClipboardList,
  CheckCircle2, AlertTriangle, Save, Loader2, Printer, Search,
  Plus, X, Check, ListOrdered,
  type LucideIcon,
} from 'lucide-react';

const DIAS = ['LU', 'MA', 'MI', 'JU', 'VI', 'SA', 'DO'];
const DNOM: Record<string, string> = { LU: 'Lunes', MA: 'Martes', MI: 'Miércoles', JU: 'Jueves', VI: 'Viernes', SA: 'Sábado', DO: 'Domingo' };
// Columna de "hoy" (única distinción por día — el resto de columnas quedan neutras). new
// Date().getDay(): 0=domingo..6=sábado → se remapea a la posición de DIAS (lunes primero).
// Se calcula en cada render: como constante de módulo quedaba fija en el día en que se abrió la
// pestaña, y una pantalla que queda abierta de un día para otro marcaba el día anterior.
const diaDeHoy = () => DIAS[(new Date().getDay() + 6) % 7];

const GRUPOS: [string, string, string][] = [
  ['rm',      'RM',        'Bodega Santiago — RM'],
  ['costa',   'COSTA',     'Bodega Santiago — V Región'],
  ['fal',     'REGIONES',  'Bodega Regiones'],
  ['general', 'GENERAL',   'Vista completa — todos los grupos'],
];
const GRP_ICON: Record<string, LucideIcon> = {
  rm: Package, costa: Waves, fal: Building2, general: ClipboardList,
};


/** Ficha mínima que el calendario necesita de cada tienda. `lat` es para separar norte de sur. */
import { COLOR_ZONA, type ZonaPlanilla } from '@/lib/coloresZona';

/** Los nombres largos de la leyenda impresa: ahí «Ruta Norte» se dice «Zona Norte (Regiones)». */
const NOMBRE_IMPRESO: Record<ZonaPlanilla, string> = {
  rm: 'RM', mall: 'Malls RM', costa: 'Costa Valparaíso',
  norte: 'Zona Norte (Regiones)', sur: 'Zona Sur (Regiones)',
};

/**
 * La leyenda se arma DESDE la tabla de colores, no a mano.
 *
 * Estaba escrita con los hex pegados en el HTML, así que al cambiar la paleta los puntitos de la
 * leyenda habrían seguido mostrando los colores viejos mientras las celdas mostraban los nuevos.
 * Es exactamente la clase de divergencia que la tabla única vino a terminar.
 */
const LEYENDA_ZONAS = (['rm', 'mall', 'costa', 'norte', 'sur'] as const).map(z =>
  `<div class="leg-item"><div class="leg-dot" style="background:${COLOR_ZONA[z].bg};` +
  `border-color:${COLOR_ZONA[z].border}"></div>${NOMBRE_IMPRESO[z]}</div>`).join('\n    ');

type TiendaCal = { n: string; z: string; d: string; tipo: string; lat: number | null };

type CalRecord = Record<string, { rm: string[]; costa: string[]; fal: string[] }>;
type StoreType = 'mall' | 'strip' | 'street' | 'costa' | 'region';

// Chip plano compartido (fondo/texto neutros) + acento de color solo en el borde izquierdo —
// reemplaza los chips pastel con sombra de color por el sistema de diseño enterprise.
const TYPE_STYLE: Record<StoreType, { accent: string; label: string }> = {
  mall:   { accent: '#D42B2B', label: 'MALL' },  // rojo del logo K (kred)
  strip:  { accent: '#7C3AED', label: 'STRIP CENTER' },  // mismo violeta que el Planificador
  street: { accent: '#475569', label: 'STREET CENTER' },
  costa:  { accent: '#2563EB', label: 'COSTA' },
  region: { accent: '#D97706', label: 'REGIÓN' },
};

function displayCode(cod: string): string {
  return formatCod(cod.replace('PEN', 'PEÑ').replace('VIN', 'VIÑ'));
}

export default function CalendarioColumnas({
  readOnly = false,
  source   = 'despacho',
  forceGeneral = false,   // muestra solo la vista General y oculta el selector de grupos
  onResumen,
  vistaA,
}: {
  readOnly?: boolean;
  source?:   'despacho' | 'armado' | 'congelados';
  forceGeneral?: boolean;
  /** [Vista nueva del Enrutador] El calendario que se está mostrando (`null` mientras carga). */
  onResumen?: (cal: CalRecord | null) => void;
  /** [Vista nueva del Enrutador] Dibuja el diseño A (días, tiendas del día, semana en barras) con
   *  el día elegido afuera. Solo lectura. */
  vistaA?: { dia: string; onDia: (dia: string) => void };
}) {
  const [cal, setCal]               = useState<CalRecord | null>(null);
  useEffect(() => { onResumen?.(cal); }, [cal, onResumen]);
  const [local, setLocal]           = useState<CalRecord | null>(null);
  const [loading, setLoading]       = useState(true);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [lastSaved, setLastSaved]   = useState<string | null>(null);
  const [grp, setGrp]               = useState(forceGeneral ? 'general' : 'rm');
  const [search, setSearch]         = useState('');
  const [suggest, setSuggest]       = useState<Sugerencia[]>([]);
  // Lo último que llegó de la base mientras había cambios sin guardar. No se aplica encima de lo
  // que la persona está editando (antes se aplicaba y le borraba el trabajo sin avisar): se avisa,
  // y al guardar se juntan las dos cosas con `fusionarCalendario`.
  const [remotoPendiente, setRemotoPendiente] = useState<CalRecord | null>(null);
  const [showSug, setShowSug]       = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerCod, setPickerCod]   = useState('');
  const [dragOver, setDragOver]     = useState<{ dia: string; idx: number } | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(() => {
    if (typeof window === 'undefined') return 6;
    const s = localStorage.getItem('cal_visible_count');
    const n = s ? parseInt(s, 10) : 6;
    return isNaN(n) ? 6 : Math.min(7, Math.max(1, n));
  });

  const ddRef = useRef<{ dia: string | null; cod: string | null; idx: number }>({ dia: null, cod: null, idx: -1 });
  // En un teléfono el arrastre de mouse (`draggable`) no anda: ahí se arrastra con el dedo,
  // manteniendo presionada la tienda (`ReordenTactil`). Y se apaga `draggable`, para que el
  // mantener presionado no lo tome el sistema como su propio arrastre.
  const [tactil, setTactil] = useState(false);
  // En el teléfono, un día a la vez (Diseño 1, aprobado el 27/12/2026): ver `calendarioMovil.ts`. Por ancho y no
  // por `tactil`: una tablet táctil tiene lugar para el tablero.
  const esTelefono = useIsMobile(640);
  // El panel «Orden sugerido» (ver `components/PanelOrdenSugerido.tsx`): el día con que se abrió, o null.
  const [ordenSugeridoDe, setOrdenSugeridoDe] = useState<string | null>(null);
  useEffect(() => {
    const mq = window.matchMedia('(hover: none) and (pointer: coarse)');
    const ver = () => setTactil(mq.matches);
    ver();
    mq.addEventListener?.('change', ver);
    return () => mq.removeEventListener?.('change', ver);
  }, []);
  const pendingResolveRef = useRef<string[]>([]);
  const [tiendasDB, setTiendasDB] = useState<Record<string, TiendaCal>>({});
  const [apagadas, setApagadas]   = useState<Set<string>>(new Set());
  const firstDayBtnRef = useRef<HTMLButtonElement>(null);

  // Modal de días: cierre con Escape + foco inicial en el primer día (accesibilidad).
  useEffect(() => {
    if (!pickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setPickerOpen(false); setPickerCod(''); }
    };
    document.addEventListener('keydown', onKeyDown);
    firstDayBtnRef.current?.focus();
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [pickerOpen]);

  useEffect(() => {
    fetch('/api/tiendas')
      .then(r => r.json())
      .then((json: { tiendas?: Array<{ codigo: string; nombre: string; sector_comuna?: string; direccion?: string; tipo?: string; lat?: number | null; activo?: boolean }> }) => {
        const db: Record<string, TiendaCal> = {};
        const apagadas = new Set<string>();
        for (const t of (json.tiendas ?? [])) {
          if (t.activo === false) { apagadas.add(t.codigo); continue; }
          db[t.codigo] = { n: t.nombre, z: t.sector_comuna ?? '', d: t.direccion ?? '', tipo: t.tipo ?? '', lat: t.lat ?? null };
        }
        setTiendasDB(db);
        setApagadas(apagadas);
      })
      .catch(() => {});
  }, []);

  // Merged lookup: TIENDAS_INICIAL as base, overridden by active DB stores.
  // Las apagadas en la base se sacan también de la base estática: antes solo se saltaban al leer la
  // BD, y la ficha estática de la misma tienda seguía ofreciéndola en el buscador.
  const tiendasAll = useMemo<Record<string, TiendaCal>>(() => {
    const base: Record<string, TiendaCal> = {};
    for (const [k, v] of Object.entries(TIENDAS_INICIAL)) {
      if (apagadas.has(k)) continue;
      base[k] = { n: v.n, z: v.z, d: v.d ?? '', tipo: v.tipo ?? '', lat: GPS_INICIAL[k]?.[0] ?? null };
    }
    return { ...base, ...tiendasDB };
  }, [tiendasDB, apagadas]);

  function ficha(cod: string): TiendaCal | undefined {
    return tiendasAll[cod] ?? tiendasAll[cod.replace('PEN', 'PEÑ')] ?? tiendasAll[cod.replace('VIN', 'VIÑ')];
  }

  // El tipo sale del CATÁLOGO (`tipo`: MALL / STRIPCENTER / …), que ya viene de /api/tiendas.
  //
  // Antes se decidía con un regex sobre la dirección —"¿dice 'local'?"— teniendo el dato correcto
  // cargado al lado, sin usar. Eso pintaba mal 17 tiendas de RM, en las dos direcciones: Alto Las
  // Condes ("Av. Pdte. Kennedy Lateral 9001") no dice "local" y salía como street, mientras once
  // strip centers cuyo domicilio termina en "Local 5" salían pintados de mall. La heurística de la
  // dirección sobrevive dentro de `tipoTienda`, pero solo como último recurso si el catálogo no
  // trae `tipo`.
  //
  // Regiones y Costa salen del SECTOR con `grupoDeSector` (ver `grupoCalendario.ts`): comparar
  // `z === 'Región'` exacto mandaba a RM toda ficha con «Región Sur» o «Región Norte».
  function getTipo(cod: string): StoreType {
    return tipoVisual(ficha(cod));
  }

  // ¿Consolida al norte? Sale del sector del catálogo, con la latitud de desempate para las fichas
  // que dicen 'Región' a secas — la MISMA regla que usa el motor (`zonaDeSectorOGeo`). Antes era
  // una lista de cuatro códigos escrita a mano: correcta, pero incapaz de enterarse de una tienda
  // nueva en Copiapó o Iquique, que se habría impreso en el camión equivocado sin avisar.
  function esNorte(cod: string): boolean {
    const inf = tiendasAll[cod] ?? tiendasAll[cod.replace('PEN', 'PEÑ')] ?? tiendasAll[cod.replace('VIN', 'VIÑ')];
    return esRegionNorte(inf?.z, inf?.lat);
  }

  function getNombre(cod: string): string {
    return tiendasAll[cod]?.n
      ?? tiendasAll[cod.replace('PEN', 'PEÑ')]?.n
      ?? tiendasAll[cod.replace('VIN', 'VIÑ')]?.n
      ?? cod;
  }

  // Clasifica una tienda en el grupo del calendario usando la metadata real (Supabase + TIENDAS_INICIAL),
  // en vez de los sets hardcodeados COSTA_CODES/FAL_CODES que no se actualizan al agregar nuevas tiendas.
  function getGroup(cod: string): 'rm' | 'costa' | 'fal' {
    return grupoCalendario(ficha(cod));
  }

  // El editor lee SIEMPRE de la base. `fetchCalendarioCompleto` sirve primero un caché de
  // localStorage de hasta una hora, que está bien para quien solo mira el calendario, pero no para
  // quien lo edita: editar una copia de hace 50 minutos y guardarla borraba lo que otro hizo entre
  // medio. El caché queda solo como respaldo si la base no contesta.
  const leerRemoto = (): Promise<CalRecord | null> =>
    source === 'armado'     ? fetchCalendarioArmado()
    : source === 'congelados' ? fetchCalendarioCongelados()
    : fetchCalendarioSupa();

  // Refs para que el aviso de Realtime vea el estado de ahora y no el del primer render.
  const calRef   = useRef<CalRecord | null>(null);
  const localRef = useRef<CalRecord | null>(null);
  calRef.current = cal;
  localRef.current = local;

  useEffect(() => {
    leerRemoto()
      .then(c => c ?? fetchCalendarioCompleto())
      .then(c => { setCal(c); setLocal(JSON.parse(JSON.stringify(c))); setLoading(false); })
      .catch(() => setLoading(false));

    // Llegó un cambio de otra persona. Si acá no hay nada sin guardar, se muestra tal cual; si lo
    // hay, se guarda aparte y se avisa (ver `remotoPendiente`).
    const alLlegar = (c: CalRecord) => {
      const sinCambios = mismoCalendario(localRef.current, calRef.current);
      if (sinCambios) { setCal(c); setRemotoPendiente(null); }
      else if (!mismoCalendario(c, calRef.current)) setRemotoPendiente(c);
    };
    if (source === 'armado') return subscribeToCalendarioArmado(alLlegar);
    if (source === 'congelados') return subscribeToCalendarioCongelados(alLlegar);
    // El central no se escuchaba: dos pestañas de Config. Despacho abiertas no se enteraban una de otra.
    return subscribeToCalendarioSupa(alLlegar);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  useEffect(() => {
    if (cal) setLocal(JSON.parse(JSON.stringify(cal)));
  }, [cal]);

  const hasChanges = !!local && !!cal && !mismoCalendario(local, cal);

  // Tiendas guardadas en la pestaña equivocada según su sector (la 61RIO que se agregó en RM).
  const fuera = useMemo(
    () => fueraDeGrupo(local, cod => (ficha(cod) ? getGroup(cod) : null)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [local, tiendasAll],
  );

  function moverFuera() {
    setLocal(prev => (prev ? moverASuGrupo(prev, fuera) : prev));
  }

  const visibleDias = DIAS.slice(0, visibleCount);

  function updateVisibleCount(n: number) {
    const clamped = Math.min(7, Math.max(1, n));
    setVisibleCount(clamped);
    localStorage.setItem('cal_visible_count', String(clamped));
  }

  function handleSearch(q: string) {
    setSearch(q);
    const res = buscarTiendas(tiendasAll, q, grp as 'rm' | 'costa' | 'fal');
    setSuggest(res);
    setShowSug(res.length > 0);
  }

  // Una tienda de otro grupo se agrega en SU pestaña: se cambia a ella antes de abrir los días.
  // Así no se puede volver a guardar una tienda de Regiones en RM desde el buscador.
  function handleAgregar(s: Sugerencia) {
    setSearch(''); setSuggest([]); setShowSug(false);
    if (s.grupo !== grp) setGrp(s.grupo);
    setPickerCod(s.cod); setPickerOpen(true);
  }

  function handlePickerConfirm(cod: string, dia: string) {
    setLocal(prev => {
      if (!prev) return prev;
      const next: CalRecord = JSON.parse(JSON.stringify(prev));
      if (!next[dia]) next[dia] = { rm: [], costa: [], fal: [] };
      const g = grp as 'rm' | 'costa' | 'fal';
      if (!next[dia][g]) next[dia][g] = [];
      const idx = next[dia][g].indexOf(cod);
      if (idx >= 0) next[dia][g].splice(idx, 1);
      else next[dia][g].push(cod);
      return next;
    });
    // keep modal open for multi-day selection
  }

  function remove(dia: string, cod: string) {
    setLocal(prev => {
      if (!prev) return prev;
      const next: CalRecord = JSON.parse(JSON.stringify(prev));
      const a = next[dia]?.[grp as 'rm' | 'costa' | 'fal'];
      if (a) { const i = a.indexOf(cod); if (i >= 0) a.splice(i, 1); }
      return next;
    });
  }

  function onDragStart(e: React.DragEvent, dia: string, cod: string, idx: number) {
    ddRef.current = { dia, cod, idx };
    e.dataTransfer.effectAllowed = 'move';
  }

  function onDragEnd() {
    setDragOver(null);
    ddRef.current = { dia: null, cod: null, idx: -1 };
  }

  // Drop on a specific chip → insert before that chip's position
  function onDropOnChip(e: React.DragEvent, targetDia: string, targetIdx: number) {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(null);
    const { dia: srcDia, cod } = ddRef.current;
    if (!cod || !srcDia) return;

    setLocal(prev => {
      if (!prev) return prev;
      const next: CalRecord = JSON.parse(JSON.stringify(prev));
      const g = grp as 'rm' | 'costa' | 'fal';
      if (!next[srcDia!]) next[srcDia!] = { rm: [], costa: [], fal: [] };
      if (!next[targetDia]) next[targetDia] = { rm: [], costa: [], fal: [] };
      if (!next[srcDia!][g]) next[srcDia!][g] = [];
      if (!next[targetDia][g]) next[targetDia][g] = [];

      if (srcDia === targetDia) {
        // Reorder within same column
        const arr = next[srcDia!][g];
        const from = arr.indexOf(cod);
        if (from < 0) return prev;
        arr.splice(from, 1);
        const to = targetIdx > from ? targetIdx - 1 : targetIdx;
        arr.splice(Math.max(0, to), 0, cod);
      } else {
        // Move cross-column at specific index
        const src = next[srcDia!][g];
        const dst = next[targetDia][g];
        const from = src.indexOf(cod);
        if (from >= 0) src.splice(from, 1);
        if (!dst.includes(cod)) dst.splice(targetIdx, 0, cod);
      }
      return next;
    });
  }

  // Con el dedo: mover una tienda dentro del mismo día (ver `moverEnLista`).
  function moverEnDia(dia: string, desde: number, hasta: number) {
    setLocal(prev => {
      if (!prev?.[dia]) return prev;
      const g = grp as 'rm' | 'costa' | 'fal';
      const next: CalRecord = JSON.parse(JSON.stringify(prev));
      next[dia][g] = moverEnLista(next[dia][g] ?? [], desde, hasta);
      return next;
    });
  }

  // Drop on td background → append to end (same column or cross-column)
  function onDropOnTd(e: React.DragEvent, targetDia: string) {
    e.preventDefault();
    setDragOver(null);
    const { dia: srcDia, cod } = ddRef.current;
    if (!cod || !srcDia) return;
    setLocal(prev => {
      if (!prev) return prev;
      const next: CalRecord = JSON.parse(JSON.stringify(prev));
      const g = grp as 'rm' | 'costa' | 'fal';
      if (!next[srcDia!]) next[srcDia!] = { rm: [], costa: [], fal: [] };
      if (!next[targetDia]) next[targetDia] = { rm: [], costa: [], fal: [] };
      const src = next[srcDia!][g] || [];
      const idx = src.indexOf(cod);
      if (idx < 0) return prev;
      src.splice(idx, 1);
      if (srcDia === targetDia) {
        // Misma columna: mover al final
        src.push(cod);
        next[srcDia!][g] = src;
      } else {
        // Cross-column: agregar al final de la columna destino
        const dst = next[targetDia][g] || [];
        if (!dst.includes(cod)) dst.push(cod);
        next[srcDia!][g] = src;
        next[targetDia][g] = dst;
      }
      return next;
    });
  }

  async function handleSave() {
    if (!local || !cal) return;
    setSaveStatus('saving');
    try {
      // Lo que hay en la base AHORA, para no pisar lo que otro guardó desde que se abrió la pantalla.
      // Si la base no contesta, se guarda lo local como antes.
      const remoto = await leerRemoto().catch(() => null);
      const aGuardar = remoto && !mismoCalendario(remoto, cal) ? fusionarCalendario(cal, local, remoto) : local;
      if (source === 'armado') {
        await saveCalendarioArmado(aGuardar);
        const calDespacho = await fetchCalendarioDespacho();
        if (calDespacho) {
          const cambios = computeDiff(calDespacho, aGuardar);
          await crearNotificacion(cambios, aGuardar);
        }
      } else if (source === 'congelados') {
        await saveCalendarioCongelados(aGuardar);
        fetch('/api/calendario-congelados-write', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ calendario: aGuardar }),
        }).catch(e => console.error('[CalendarioColumnas:sheets-congelados]', e));
      } else {
        await saveCalendario(aGuardar);
        writeCalendario(aGuardar);
        fetch('/api/calendario-write', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ calendario: aGuardar }),
        }).catch(e => console.error('[CalendarioColumnas:sheets]', e));
        // Resolve notifications that were locally applied
        const toResolve = pendingResolveRef.current.splice(0);
        for (const id of toResolve) void marcarNotificacionResuelta(id);
      }
      setCal(aGuardar);
      setRemotoPendiente(null);
      setSaveStatus('success');
      setLastSaved(new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }));
      setTimeout(() => setSaveStatus('idle'), 3500);
    } catch (err) {
      console.error('[CalendarioColumnas:save]', err);
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 4000);
    }
  }

  const saveLabel = saveStatus === 'saving'  ? 'Guardando...'
    : saveStatus === 'success' ? 'Guardado'
    : saveStatus === 'error'   ? 'Error'
    : hasChanges               ? 'Guardar cambios'
    : 'Sin cambios';
  const SaveIcon: LucideIcon | null = saveStatus === 'saving'  ? Loader2
    : saveStatus === 'success' ? CheckCircle2
    : saveStatus === 'error'   ? AlertTriangle
    : hasChanges               ? Save
    : null;

  /* ── Print ── */
  function handlePrint() {
    if (!local) return;

    // Los cinco colores salen de `@/lib/coloresZona`, la tabla única que comparten esta
    // impresión, la planilla de Picking y lo que se escribe al Google Sheet. Antes estaban
    // copiados acá, y la copia del Sheet tenía el norte y el sur al revés que esta.
    type Zone = ZonaPlanilla;
    const ZONE_COLOR = COLOR_ZONA;

    // Regiones → Costa → RM (igual que la vista General)
    const dayOrdered: Array<Array<{ cod: string; zone: Zone }>> = visibleDias.map(dia => {
      const rm    = local![dia]?.rm    || [];
      const costa = local![dia]?.costa || [];
      const fal   = local![dia]?.fal   || [];
      return [
        ...fal.map(c   => ({ cod: c, zone: (esNorte(c) ? 'norte' : 'sur') as Zone })),
        ...costa.map(c => ({ cod: c, zone: 'costa'                                    as Zone })),
        ...rm.map(c    => ({ cod: c, zone: (getTipo(c) === 'mall' ? 'mall' : 'rm')    as Zone })),
      ];
    });

    const maxRows = Math.max(...dayOrdered.map(d => d.length), 1);

    let bodyRows = '';
    for (let i = 0; i < maxRows; i++) {
      bodyRows += '<tr>';
      for (let j = 0; j < visibleDias.length; j++) {
        const store = dayOrdered[j][i];
        if (store) {
          const c = ZONE_COLOR[store.zone];
          bodyRows += `<td style="background:${c.bg};color:${c.text};border:1px solid ${c.border};font-weight:bold;font-family:monospace;text-align:center;padding:5px 3px;font-size:12px;white-space:nowrap">${displayCode(store.cod)}</td>`;
        } else {
          bodyRows += `<td style="border:1px solid #E2E8F0;background:#FAFAFA"></td>`;
        }
      }
      bodyRows += '</tr>';
    }

    const today = new Date().toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>Calendario de Despacho</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 11px; margin: 16px; }
    h1 { font-size: 16px; font-weight: bold; text-align: center; margin-bottom: 4px; }
    .subtitle { text-align: center; font-size: 10px; color: #777; margin-bottom: 10px; }
    .legend { display: flex; gap: 16px; justify-content: center; margin-bottom: 14px; flex-wrap: wrap; }
    .leg-item { display: flex; align-items: center; gap: 5px; font-size: 10px; color: #444; }
    .leg-dot { width: 14px; height: 14px; border-radius: 3px; flex-shrink: 0; border: 1px solid rgba(0,0,0,0.15); }
    table { border-collapse: collapse; width: 100%; table-layout: fixed; }
    th { background: #111A3E; color: #fff; font-weight: 800; padding: 8px 4px; border: 1px solid #333; text-align: center; font-size: 13px; letter-spacing: 0.05em; }
    td { border: 1px solid #E2E8F0; padding: 4px 3px; height: 26px; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    @media print {
      @page { size: A4 portrait; margin: 0.7cm; }
      body { margin: 0; font-size: 10px; }
    }
  </style>
</head>
<body>
  <h1>Calendario de Despacho — KiosClub</h1>
  <p class="subtitle">Impreso el ${today} &nbsp;·&nbsp; Orden por columna: Regiones → Costa → RM</p>
  <div class="legend">
    ${LEYENDA_ZONAS}
  </div>
  <table>
    <thead>
      <tr>
        ${visibleDias.map(d => `<th>${DNOM[d].toUpperCase()}</th>`).join('')}
      </tr>
    </thead>
    <tbody>
      ${bodyRows}
    </tbody>
  </table>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=1100,height=750');
    if (!win) {
      alert('El navegador bloqueó la ventana emergente. Permite las ventanas emergentes para esta página e intenta de nuevo.');
      return;
    }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 600);
  }

  /* ─── Loading ─── */
  if (loading) {
    return (
      <div style={{
        background: '#fff', borderRadius: 8, border: '1px solid #E2E8F0', padding: '60px 20px',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14,
        boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
      }}>
        <div style={{
          width: 32, height: 32, border: '3px solid #E2E8F0',
          borderTopColor: '#1E40AF', borderRadius: '50%',
          animation: 'spin 0.75s linear infinite',
        }} />
        <div style={{ fontSize: 13, color: '#64748B', fontWeight: 500 }}>Cargando calendario...</div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!local) {
    return (
      <div style={{
        background: '#fff', borderRadius: 8, border: '1px solid #E2E8F0', padding: '40px 20px',
        textAlign: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
      }}>
        <div style={{ marginBottom: 10, display: 'flex', justifyContent: 'center' }}><AlertTriangle size={32} color="#DC2626" aria-hidden="true" /></div>
        <div style={{ fontSize: 14, fontWeight: 600, color: '#DC2626' }}>No se pudo cargar el calendario</div>
        <div style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>Revisa la conexión con Supabase</div>
      </div>
    );
  }

  const notificaciones = source === 'despacho' && (
    <CalendarioNotificaciones
      localCal={local as CalRecordType}
      onApplyToLocal={newCal => setLocal(newCal as CalRecord)}
      onMarkPendingResolve={id => { pendingResolveRef.current.push(id); }}
    />
  );

  if (vistaA) {
    return (
      <>
        {notificaciones}
        <CalendarioSemanaA cal={local} dia={vistaA.dia} onDia={vistaA.onDia} fuente={source} nombre={getNombre} />
      </>
    );
  }

  const grpInfo = GRUPOS.find(g => g[0] === grp);
  const TODAY_DIA = diaDeHoy();

  // Los avisos y el panel «Orden sugerido» son los mismos en el computador y en el teléfono.
  const hayAvisos = (!!remotoPendiente && hasChanges) || fuera.length > 0;
  const avisos = (
    <>
      {remotoPendiente && hasChanges && (
        <div role="status" style={{
          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
          background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 6,
          padding: '8px 12px', marginBottom: 12, fontSize: 13, color: '#1E3A8A',
        }}>
          <span style={{ flex: 1, minWidth: 200 }}>
            Otra persona guardó cambios en este calendario. Al guardar se juntan con los tuyos, sin borrar los de nadie.
          </span>
          <button type="button" onClick={() => { setCal(remotoPendiente); setRemotoPendiente(null); }}
            style={{ height: 30, padding: '0 12px', borderRadius: 6, border: '1px solid #BFDBFE', background: '#fff', color: '#1E40AF', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
            Descartar lo mío y ver lo nuevo
          </button>
        </div>
      )}

      {/* ── Tiendas en la pestaña equivocada ── */}
      {fuera.length > 0 && (
        <div role="alert" style={{
          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
          background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 6,
          padding: '8px 12px', marginBottom: 12, fontSize: 13, color: '#92400E',
        }}>
          <AlertTriangle size={15} aria-hidden="true" />
          <span style={{ flex: 1, minWidth: 200 }}>
            {[...new Set(fuera.map(f => `${displayCode(f.cod)} está en ${GRUPOS.find(g => g[0] === f.esta)?.[1]} y su sector dice ${GRUPOS.find(g => g[0] === f.va)?.[1]}`))].join(' · ')}
          </span>
          {!readOnly && (
            <button type="button" onClick={moverFuera}
              style={{ height: 30, padding: '0 12px', borderRadius: 6, border: 'none', background: '#B45309', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
              Mover a su pestaña
            </button>
          )}
        </div>
      )}
    </>
  );
  const panelOrden = (
    <>
    {/* «Aplicar» solo ordena el día en pantalla: queda como un cambio más, y se guarda con «Guardar». */}
    {ordenSugeridoDe && local && (
      <PanelOrdenSugerido
        local={local}
        dias={DIAS.filter(d => ['rm', 'costa', 'fal'].some(g => (local[d]?.[g as 'rm'] ?? []).length > 0))}
        diaInicial={ordenSugeridoDe}
        onAplicar={(dia, lista) => {
          setLocal(prev => (prev ? { ...prev, [dia]: lista } : prev));
          setOrdenSugeridoDe(null);
        }}
        onCerrar={() => setOrdenSugeridoDe(null)}
      />
    )}
    </>
  );

  if (esTelefono && !forceGeneral && local) {
    return (
      <>
        {notificaciones}
        <CalendarioMovil
          local={local}
          readOnly={readOnly}
          onCambiar={nuevo => setLocal(nuevo)}
          diasVisibles={visibleCount}
          onDiasVisibles={updateVisibleCount}
          hayCambios={hasChanges}
          estadoGuardado={saveStatus}
          textoGuardar={saveLabel}
          ultimoGuardado={lastSaved}
          onGuardar={() => { void handleSave(); }}
          nombre={getNombre}
          color={cod => TYPE_STYLE[getTipo(cod)].accent}
          codigo={displayCode}
          buscar={(q, g) => buscarTiendas(tiendasAll, q, g)}
          leyenda={Object.values(TYPE_STYLE).map(s => ({ color: s.accent, texto: s.label }))}
          onImprimir={handlePrint}
          onOrdenSugerido={!readOnly && source === 'despacho' ? d => setOrdenSugeridoDe(d) : undefined}
          avisos={hayAvisos ? avisos : undefined}
          hoy={TODAY_DIA}
        />
        {panelOrden}
      </>
    );
  }

  return (
    <>
    {notificaciones}
    <div style={{ background: '#F8FAFC', borderRadius: 8, border: '1px solid #E2E8F0', padding: '16px 16px 20px' }}>

      {/* ── Toolbar ── */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
        {!forceGeneral && (
          <div style={{ display: 'flex', borderBottom: '1px solid #E2E8F0' }}>
            {GRUPOS.map(([id, lb]) => {
              const active = grp === id;
              const Icon = GRP_ICON[id];
              return (
                <button key={id}
                  onClick={() => { setGrp(id); setSearch(''); setSuggest([]); setShowSug(false); }}
                  style={{
                    padding: '10px 16px', border: 'none', background: 'transparent', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: 6,
                    fontSize: 13, fontWeight: 500,
                    color: active ? '#1E40AF' : '#64748B',
                    borderBottom: active ? '2px solid #1E40AF' : '2px solid transparent',
                    marginBottom: -1,
                  }}>
                  <Icon size={14} aria-hidden="true" />
                  {lb}
                </button>
              );
            })}
          </div>
        )}

        {/* Day count stepper */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 2,
          background: '#fff', borderRadius: 6, height: 34,
          border: '1px solid #E2E8F0', padding: '0 4px 0 10px',
        }}>
          <span style={{ fontSize: 12, color: '#64748B', fontWeight: 500, marginRight: 4, whiteSpace: 'nowrap' }}>
            Días:
          </span>
          <button
            onClick={() => updateVisibleCount(visibleCount - 1)}
            disabled={visibleCount <= 1}
            aria-label="Mostrar un día menos"
            style={{
              width: 26, height: 26, borderRadius: 4, border: 'none',
              background: 'transparent',
              cursor: visibleCount <= 1 ? 'default' : 'pointer',
              fontSize: 16, color: visibleCount <= 1 ? '#CBD5E1' : '#334155',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: 700,
            }}>−</button>
          <span style={{
            fontSize: 13, fontWeight: 600, color: '#0F172A',
            minWidth: 18, textAlign: 'center',
          }}>{visibleCount}</span>
          <button
            onClick={() => updateVisibleCount(visibleCount + 1)}
            disabled={visibleCount >= 7}
            aria-label="Mostrar un día más"
            style={{
              width: 26, height: 26, borderRadius: 4, border: 'none',
              background: 'transparent',
              cursor: visibleCount >= 7 ? 'default' : 'pointer',
              fontSize: 16, color: visibleCount >= 7 ? '#CBD5E1' : '#334155',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: 700,
            }}>+</button>
          <span style={{
            fontSize: 11, color: '#64748B',
            fontWeight: 600, marginLeft: 4, marginRight: 2,
          }}>{DNOM[visibleDias[visibleDias.length - 1]]?.slice(0, 3).toUpperCase()}</span>
        </div>

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          {lastSaved && (
            <span style={{ fontSize: 11, color: '#94A3B8', fontFamily: 'monospace' }}>
              Guardado {lastSaved}
            </span>
          )}
          {/* Solo en el de Abastecimiento: la sugerencia sale del historial de CONTROL DESPACHO, que es el seco. */}
          {!readOnly && source === 'despacho' && local && (
            <button
              type="button"
              onClick={() => {
                const conTiendas = DIAS.filter(d => ['rm', 'costa', 'fal'].some(g => (local[d]?.[g as 'rm'] ?? []).length > 0));
                setOrdenSugeridoDe(conTiendas.includes(TODAY_DIA) ? TODAY_DIA : conTiendas[0] ?? 'LU');
              }}
              style={{
                height: 34, padding: '0 14px', borderRadius: 6,
                fontSize: 13, fontWeight: 500, border: '1px solid #BFDBFE', cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 6,
                background: '#fff', color: '#1E40AF',
              }}>
              <ListOrdered size={14} aria-hidden="true" /> Orden sugerido
            </button>
          )}
          <button
            onClick={handlePrint}
            style={{
              height: 34, padding: '0 14px', borderRadius: 6,
              fontSize: 13, fontWeight: 500, border: '1px solid #E2E8F0', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 6,
              background: '#fff', color: '#334155',
            }}>
            <Printer size={14} aria-hidden="true" /> Imprimir
          </button>
          {!readOnly && <button
            onClick={handleSave}
            disabled={saveStatus === 'saving' || !hasChanges}
            style={{
              height: 34, padding: '0 16px', borderRadius: 6,
              fontSize: 13, fontWeight: 500, border: 'none',
              cursor: hasChanges && saveStatus !== 'saving' ? 'pointer' : 'default',
              display: 'flex', alignItems: 'center', gap: 6,
              background: saveStatus === 'success'
                ? '#16A34A'
                : saveStatus === 'error'
                ? '#DC2626'
                : hasChanges
                ? '#1E40AF'
                : '#F1F5F9',
              color: hasChanges || saveStatus !== 'idle' ? '#fff' : '#94A3B8',
              opacity: saveStatus === 'saving' ? 0.7 : 1,
            }}>
            {SaveIcon && <SaveIcon size={14} aria-hidden="true" className={saveStatus === 'saving' ? 'animate-spin' : undefined} />}
            {saveLabel}
          </button>}
        </div>
      </div>

      {grpInfo && (
        <div style={{ fontSize: 12, color: '#8E8E93', marginBottom: 10, paddingLeft: 2 }}>
          {grpInfo[2]}
        </div>
      )}

      {/* ── Otra persona guardó mientras se editaba ── */}
      {avisos}

      {/* ── Legend (oculta en General) ── */}
      {grp !== 'general' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
          {(Object.entries(TYPE_STYLE) as [StoreType, typeof TYPE_STYLE[StoreType]][]).map(([type, s]) => (
            <div key={type} style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '4px 10px', borderRadius: 6,
              background: '#F1F5F9', border: '1px solid #E2E8F0', borderLeft: `3px solid ${s.accent}`,
            }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>{s.label}</span>
            </div>
          ))}
        </div>
      )}

      {/* ── Search (oculta en General y en readOnly) ── */}
      {grp !== 'general' && !readOnly && <div style={{ position: 'relative', marginBottom: 16 }}>
        <span style={{
          position: 'absolute', left: 12, top: '50%',
          transform: 'translateY(-50%)', pointerEvents: 'none',
          display: 'flex', color: '#94A3B8',
        }}><Search size={15} aria-hidden="true" /></span>
        <label htmlFor="cal-search-tienda" className="sr-only">Buscar tienda para agregar</label>
        <input
          id="cal-search-tienda"
          type="text" value={search}
          onChange={e => handleSearch(e.target.value)}
          placeholder={`Buscar tienda para agregar — ${grpInfo?.[1] || ''}...`}
          style={{
            width: '100%', height: 38, paddingLeft: 38, paddingRight: 16,
            borderRadius: 6, border: '1px solid #E2E8F0',
            background: '#fff', color: '#0F172A', fontSize: 13,
            outline: 'none', boxSizing: 'border-box',
          }}
        />
        {showSug && (
          <div role="listbox" style={{
            position: 'absolute', top: 42, left: 0, right: 0,
            background: '#fff', border: '1px solid #E2E8F0',
            borderRadius: 6, boxShadow: '0 4px 12px rgba(0,0,0,0.10)',
            zIndex: 50, maxHeight: 260, overflowY: 'auto',
          }}>
            {suggest.map(s => {
              const c = s.cod;
              const tipo = getTipo(c);
              const ts = TYPE_STYLE[tipo];
              const otroGrupo = s.grupo !== grp;
              const yaEsta = DIAS.some(d => local[d]?.[s.grupo]?.includes(c));
              return (
                <div key={c} role="option" aria-selected={false} onClick={() => handleAgregar(s)}
                  style={{
                    padding: '10px 14px', cursor: 'pointer', display: 'flex',
                    alignItems: 'center', justifyContent: 'space-between',
                    borderBottom: '1px solid #F1F5F9', transition: 'background 0.12s',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = '#F8FAFC')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{
                      fontFamily: 'monospace', fontSize: 13, fontWeight: 700,
                      color: '#475569', background: '#F1F5F9',
                      padding: '3px 8px', borderRadius: 4, borderLeft: `3px solid ${ts.accent}`,
                    }}>
                      {displayCode(c)}
                    </span>
                    <span style={{ fontSize: 13, color: '#334155' }}>{getNombre(c)}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {yaEsta && <span style={{ fontSize: 11, color: '#94A3B8', fontStyle: 'italic' }}>ya existe</span>}
                    {otroGrupo && (
                      <span style={{ fontSize: 11, color: '#B45309', fontWeight: 600 }}>
                        es de {GRUPOS.find(g => g[0] === s.grupo)?.[1]}
                      </span>
                    )}
                    <div style={{
                      width: 24, height: 24, borderRadius: 4,
                      background: '#1E40AF',
                      color: '#fff', display: 'flex', alignItems: 'center',
                      justifyContent: 'center',
                    }}><Plus size={14} aria-hidden="true" /></div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>}

      {/* ── General view: days as columns, stores as chips (PDF-style) ── */}
      {grp === 'general' && (() => {
        type GZone = 'rm' | 'mall' | 'costa' | 'norte' | 'sur';
        const GZONE: Record<GZone, { accent: string; label: string }> = {
          rm:    { accent: '#475569', label: 'RM'             },
          mall:  { accent: '#D42B2B', label: 'Mall RM'        },  // rojo del logo K (kred)
          costa: { accent: '#2563EB', label: 'Costa'          },
          norte: { accent: '#D97706', label: 'Regiones Norte' },
          sur:   { accent: '#16A34A', label: 'Regiones Sur'   },
        };
        return (
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {(Object.entries(GZONE) as [GZone, typeof GZONE[GZone]][]).map(([z, zc]) => (
                <div key={z} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 6, background: '#F1F5F9', border: '1px solid #E2E8F0', borderLeft: `3px solid ${zc.accent}` }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>{zc.label}</span>
                </div>
              ))}
            </div>
            <div style={{ overflowX: 'auto', borderRadius: 8, background: '#fff', border: '1px solid #E2E8F0' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 560 }}>
                <thead>
                  <tr>
                    {visibleDias.map(dia => {
                      const count = (local![dia]?.rm?.length || 0) + (local![dia]?.costa?.length || 0) + (local![dia]?.fal?.length || 0);
                      const isToday = dia === TODAY_DIA;
                      return (
                        <th key={dia} style={{
                          background: '#F8FAFC', padding: '13px 10px 10px',
                          borderBottom: isToday ? '2px solid #1E40AF' : '2px solid #E2E8F0',
                          borderRight: '1px solid #E2E8F0', minWidth: 118, textAlign: 'center',
                        }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: isToday ? '#1E40AF' : '#0F172A', letterSpacing: '0.05em' }}>{DNOM[dia].toUpperCase()}</div>
                          <div style={{ fontSize: 12, color: '#64748B', marginTop: 3, fontWeight: 500 }}>{count} tiendas</div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {visibleDias.map(dia => {
                      const rm    = local![dia]?.rm    || [];
                      const costa = local![dia]?.costa || [];
                      const fal   = local![dia]?.fal   || [];
                      const stores: { cod: string; zone: GZone }[] = [
                        ...fal.map(c   => ({ cod: c, zone: (esNorte(c) ? 'norte' : 'sur') as GZone })),
                        ...costa.map(c => ({ cod: c, zone: 'costa'                                    as GZone })),
                        ...rm.map(c    => ({ cod: c, zone: (getTipo(c) === 'mall' ? 'mall' : 'rm')    as GZone })),
                      ];
                      return (
                        <td key={dia} style={{ verticalAlign: 'top', padding: '8px 6px 10px', borderRight: '1px solid #E2E8F0', background: '#fff', minWidth: 118 }}>
                          {stores.length === 0 ? (
                            <div style={{ fontSize: 12, color: '#CBD5E1', fontStyle: 'italic', textAlign: 'center', padding: '18px 6px', border: '2px dashed #E2E8F0', borderRadius: 6, marginTop: 2 }}>
                              Sin tiendas
                            </div>
                          ) : stores.map(({ cod, zone }) => {
                            const zc = GZONE[zone];
                            const inf = tiendasAll[cod];
                            const tp = tipoTienda(inf?.tipo, inf?.d, inf?.z);
                            return (
                              <div key={cod} style={{ background: '#F1F5F9', color: '#334155', border: '1px solid #E2E8F0', borderLeft: `3px solid ${zc.accent}`, borderRadius: 6, padding: '6px 10px', marginBottom: 5, textAlign: 'center' }}>
                                <div style={{ fontSize: 15, fontWeight: 700, fontFamily: 'monospace' }}>{displayCode(cod)}</div>
                                <div style={{ fontSize: 9.5, fontWeight: 800, color: tp.color, background: `${tp.color}22`, borderRadius: 4, padding: '1px 5px', marginTop: 3, display: 'inline-block' }}>
                                  {tp.label.replace(' Center', '')}
                                </div>
                              </div>
                            );
                          })}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {grp !== 'general' && <div style={{
        overflowX: 'auto', borderRadius: 8,
        background: '#fff', border: '1px solid #E2E8F0',
      }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 600 }}>
          <thead>
            <tr>
              {visibleDias.map(dia => {
                const isToday = dia === TODAY_DIA;
                return (
                  <th key={dia} style={{
                    background: '#F8FAFC',
                    padding: '13px 10px 10px',
                    borderBottom: isToday ? '2px solid #1E40AF' : '2px solid #E2E8F0',
                    borderRight: '1px solid #E2E8F0',
                    minWidth: 118, textAlign: 'center',
                  }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: isToday ? '#1E40AF' : '#0F172A', letterSpacing: '0.05em' }}>
                      {DNOM[dia].toUpperCase()}
                    </div>
                    <div style={{ fontSize: 13, color: '#64748B', marginTop: 4, fontWeight: 600 }}>
                      {(local[dia]?.[grp as 'rm' | 'costa' | 'fal'] || []).length} tiendas
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            <tr>
              {visibleDias.map(dia => {
                const tiendas = local[dia]?.[grp as 'rm' | 'costa' | 'fal'] || [];
                const isDragOverCol = dragOver?.dia === dia;
                return (
                  <td key={dia}
                    onDragEnter={readOnly ? undefined : e => {
                      e.preventDefault();
                      setDragOver({ dia, idx: tiendas.length });
                    }}
                    onDragOver={readOnly ? undefined : e => e.preventDefault()}
                    onDragLeave={readOnly ? undefined : e => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        setDragOver(null);
                      }
                    }}
                    onDrop={readOnly ? undefined : e => onDropOnTd(e, dia)}
                    style={{
                      verticalAlign: 'top',
                      padding: '8px 6px 10px',
                      borderRight: '1px solid #E2E8F0',
                      background: isDragOverCol ? '#EFF6FF' : '#fff',
                      boxShadow: isDragOverCol ? 'inset 0 0 0 2px #1E40AF' : 'none',
                      minWidth: 118,
                    }}
                  >
                    <ReordenTactil largo={tiendas.length} onSoltar={(desde, hasta) => moverEnDia(dia, desde, hasta)}>
                    {t => (
                    <div ref={t.contenedorRef}>
                    {tiendas.map((cod, i) => {
                      const tipo = getTipo(cod);
                      const ts   = TYPE_STYLE[tipo];
                      const nombre = getNombre(cod);
                      const showLineBefore = dragOver?.dia === dia && dragOver?.idx === i;
                      // Con el dedo, la línea va arriba o abajo de la tienda de destino según desde dónde
                      // viene: es donde va a quedar (ver `ladoDeLinea`).
                      const ladoTactil = t.destinoIdx === i ? ladoDeLinea(t.arrastrandoIdx, i) : null;
                      const isDragging = (ddRef.current.dia === dia && ddRef.current.cod === cod) || t.arrastrandoIdx === i;
                      return (
                        <div key={cod} data-idx={i}>
                          {(showLineBefore || ladoTactil === 'arriba') && (
                            <div style={{ height: 3, borderRadius: 2, background: '#1E40AF', margin: '2px 2px 4px' }} />
                          )}
                          <div
                            draggable={!readOnly && !tactil}
                            onTouchStart={readOnly ? undefined : e => t.presionar(e, i)}
                            onContextMenu={tactil ? e => e.preventDefault() : undefined}
                            onDragStart={readOnly ? undefined : e => onDragStart(e, dia, cod, i)}
                            onDragEnd={readOnly ? undefined : onDragEnd}
                            onDragEnter={readOnly ? undefined : e => {
                              e.preventDefault();
                              e.stopPropagation();
                              setDragOver({ dia, idx: i });
                            }}
                            onDragOver={readOnly ? undefined : e => e.preventDefault()}
                            onDrop={readOnly ? undefined : e => onDropOnChip(e, dia, i)}
                            title={nombre}
                            style={{
                              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                              background: '#F1F5F9', color: '#334155',
                              border: '1px solid #E2E8F0', borderLeft: `3px solid ${ts.accent}`,
                              borderRadius: 6, padding: '8px 11px', marginBottom: 6,
                              fontSize: 15, fontWeight: 700, fontFamily: 'monospace',
                              cursor: 'grab', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none',
                              opacity: isDragging ? 0.4 : 1,
                              transition: 'background 0.12s ease',
                            }}
                            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = '#E2E8F0'; }}
                            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = '#F1F5F9'; }}
                          >
                            <span style={{ letterSpacing: '0.01em' }}>{displayCode(cod)}</span>
                            {!readOnly && (
                              <button type="button" draggable={false}
                                onClick={e => { e.stopPropagation(); remove(dia, cod); }}
                                onTouchStart={e => e.stopPropagation()}
                                aria-label={`Quitar ${displayCode(cod)} de ${DNOM[dia]}`}
                                style={{
                                  marginLeft: 8, opacity: 0.45,
                                  cursor: 'pointer', lineHeight: 1,
                                  transition: 'opacity 0.15s',
                                  padding: 3, borderRadius: 4,
                                  border: 'none', background: 'transparent', color: '#334155',
                                  display: 'flex', alignItems: 'center',
                                }}
                                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.opacity = '1'; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.opacity = '0.45'; }}
                              ><X size={12} /></button>
                            )}
                          </div>
                          {ladoTactil === 'abajo' && (
                            <div style={{ height: 3, borderRadius: 2, background: '#1E40AF', margin: '2px 2px 4px' }} />
                          )}
                        </div>
                      );
                    })}
                    </div>
                    )}
                    </ReordenTactil>

                    {/* Insert indicator after last chip */}
                    {dragOver?.dia === dia && dragOver?.idx === tiendas.length && (
                      <div style={{ height: 3, borderRadius: 2, background: '#1E40AF', margin: '2px 2px 4px' }} />
                    )}

                    {tiendas.length === 0 && (
                      <div style={{
                        fontSize: 12, color: '#CBD5E1', fontStyle: 'italic',
                        textAlign: 'center', padding: '18px 6px',
                        border: '2px dashed #E2E8F0', borderRadius: 6, marginTop: 2,
                      }}>
                        Sin tiendas
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>}

      {/* ── Day picker modal ── */}
      {pickerOpen && createPortal(
        <div
          role="presentation"
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(15,23,42,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          onClick={e => { if (e.target === e.currentTarget) { setPickerOpen(false); setPickerCod(''); } }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="cal-picker-title" style={{
            background: '#fff', borderRadius: 8, border: '1px solid #E2E8F0',
            padding: '20px 20px 18px', width: 'min(320px, 88vw)',
            boxShadow: '0 4px 12px rgba(0,0,0,0.10)',
          }}>
            {(() => {
              const tipo = getTipo(pickerCod);
              const ts = TYPE_STYLE[tipo];
              return (
                <>
                  <div id="cal-picker-title" style={{ fontSize: 14, fontWeight: 600, color: '#0F172A', marginBottom: 3 }}>
                    Agregar{' '}
                    <span style={{
                      color: '#475569', background: '#F1F5F9',
                      padding: '3px 8px', borderRadius: 4, borderLeft: `3px solid ${ts.accent}`,
                      fontFamily: 'monospace', fontWeight: 700,
                    }}>
                      {displayCode(pickerCod)}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: '#64748B', marginBottom: 3, fontWeight: 500 }}>
                    {getNombre(pickerCod)}
                  </div>
                  <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 16 }}>
                    Elige uno o más días · toca de nuevo para quitar
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
                    {DIAS.map((d, di) => {
                      const yaEsta = local?.[d]?.[grp as 'rm' | 'costa' | 'fal']?.includes(pickerCod);
                      return (
                        <button key={d}
                          ref={di === 0 ? firstDayBtnRef : undefined}
                          onClick={() => handlePickerConfirm(pickerCod, d)}
                          style={{
                            height: 40, borderRadius: 6, fontSize: 13, fontWeight: 500,
                            border: yaEsta ? '1px solid #1E40AF' : '1px solid #E2E8F0',
                            color: yaEsta ? '#fff' : '#334155',
                            background: yaEsta ? '#1E40AF' : '#fff',
                            cursor: 'pointer',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
                          }}>
                          {DNOM[d]}{yaEsta && <Check size={12} aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                  <button onClick={() => { setPickerOpen(false); setPickerCod(''); }}
                    style={{
                      width: '100%', height: 40, borderRadius: 6,
                      fontSize: 13, fontWeight: 600,
                      background: '#1E40AF',
                      color: '#fff', border: 'none',
                      cursor: 'pointer',
                    }}>
                    Listo
                  </button>
                </>
              );
            })()}
          </div>
        </div>,
        document.body
      )}
    </div>

    {panelOrden}
    </>
  );
}

/**
 * El arrastre con el dedo de UNA columna    </>
  );
}

/**
 * El arrastre con el dedo de UNA columna del calendario. Es un componente y no una llamada directa
 * porque cada día necesita su propio `useReordenarTactil`, y los hooks no pueden ir dentro de un `map`.
 */
function ReordenTactil({ largo, onSoltar, children }: {
  largo: number;
  onSoltar: (desde: number, hasta: number) => void;
  children: (t: ReturnType<typeof useReordenarTactil>) => React.ReactNode;
}) {
  const t = useReordenarTactil(largo, onSoltar);
  return <>{children(t)}</>;
}
