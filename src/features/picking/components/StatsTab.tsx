'use client';

import { useState, useMemo, useCallback, useRef } from 'react';
import type { PickerStatRow, StatsCache } from '../picking-types';
import type { TandaNoValidada } from '../seguimiento/noValidadasATiempo';
import { comparables, periodoAnterior, previoVigente } from '../seguimiento/tendencia';
import { STATS_CACHE_KEY } from '../picking-types';
import { rangoDe } from '../seguimiento/estadisticas';
import {
  copiaDelPeriodo, crearTurnos, periodoGuardado, periodoParaActualizar, type ClasePeriodo, type PeriodoPedido,
} from '../seguimiento/periodoGuardado';
import type { DetalleDePedidos } from '../seguimiento/desgloseDePedidos';
import { isAllowedPicker, buildPickerKeyList } from '../picking-utils';
import { avisoOdoo, motivoOdoo } from '../avisoOdoo';
import { VistaEstadisticas } from '../seguimiento/VistaEstadisticas';
import { avisosDeLaCarga } from '../seguimiento/cargaDeEstadisticas';
import { repartirPorAreas, repartirPorListaDePickers, type Reparto } from '../seguimiento/filtroPickers';

interface Props {
  hasOdoo:        boolean;
  /** Odoo apagado a propósito por el administrador (distinto de nunca configurado) — M-07. */
  odooDesactivado?: boolean;
  canonicalNames: Record<string, string>;
  /** Escritorio: la tabla. Teléfono: una tarjeta por persona (28/12/2026). Las dos en `VistaEstadisticas`. */
  escritorio?: boolean;
  /** Lleva a Ajustes → Configuración desde el aviso de cuentas fuera de la lista de pickers.
   *  El aviso decía qué hacer y no llevaba. */
  onAbrirConfig?: () => void;
}

/** Lo guardado en este navegador. Sin espacio o sin permiso no es un error de la carga: los números ya están en pantalla. */
function guardar(c: StatsCache) {
  try { localStorage.setItem(STATS_CACHE_KEY, JSON.stringify(c)); } catch { /* vale hasta recargar */ }
}

/** Lo último que se guardó, o `null`. */
function leerGuardado(): StatsCache | null {
  try {
    const c = JSON.parse(localStorage.getItem(STATS_CACHE_KEY) ?? 'null') as StatsCache | null;
    // Sin fechas no se sabe de qué período son esos números: como si no hubiera nada.
    return periodoGuardado(c) ? c : null;
  } catch { return null; }
}

/** Las filas que entran de cada área. */
const soloDentro = <T,>(areas: Record<string, Reparto<T>>): Record<string, T[]> =>
  Object.fromEntries(Object.entries(areas).map(([area, r]) => [area, r.dentro]));

export function StatsTab({ hasOdoo, odooDesactivado = false, canonicalNames, escritorio = false,
                          onAbrirConfig }: Props) {
  const [cacheInicial] = useState<StatsCache | null>(() => (typeof window === 'undefined' ? null : leerGuardado()));
  const [cache, setCache] = useState<StatsCache | null>(cacheInicial);
  /** Los pedidos del período, para el desglose por persona: se piden recién al abrirlo y se guardan
   *  por período. Ver `pedirPedidos`. */
  const pedidosRef = useRef<{ clave: string; promesa: Promise<DetalleDePedidos> } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  // Lo que se PIDIÓ por última vez, para cuando no hay filas. Sin nada guardado, «Este mes» calculado al abrir la
  // pantalla. Era una constante del módulo, fijada al cargar la página: con la aplicación abierta de un mes a otro
  // quedaba en el anterior.
  const [pedido, setPedido] = useState<PeriodoPedido>(
    () => periodoGuardado(cacheInicial) ?? { clase: 'mes', ...rangoDe('mes', new Date()) });
  // Lo que se VE: con filas, su período, para que las fechas y los números digan siempre lo mismo —también mientras
  // «Actualizar datos» trae unas fechas nuevas, o si falla—. Ver `periodoGuardado.ts`.
  const visto = useMemo(() => periodoGuardado(cache) ?? pedido, [cache, pedido]);
  const dateFrom = visto.desde, dateTo = visto.hasta;
  // Solo el último pedido escribe: cambiando de período rápido, la respuesta del primero llegaba tarde y quedaba bajo
  // las fechas del segundo (31/12/2026).
  const [turnos] = useState(crearTurnos);

  const loadStats = useCallback(async (p: PeriodoPedido) => {
    if (!hasOdoo) return;
    const sigoSiendoElUltimo = turnos.tomar();
    setPedido(p);
    setLoading(true); setError(null);
    const from = p.desde, to = p.hasta;
    // La hora en que se PREGUNTÓ: lo validado mientras Odoo respondía puede no venir, y «hasta hoy 18:00» lo prometería.
    const pedidoEn = new Date().toISOString();
    try {
      // Los DOS períodos a la vez: el que se mira y el anterior (`periodoAnterior`: del mismo largo,
      // o los mismos días del mes anterior si es un mes), que es con el que se dice si cada persona
      // subió o bajó. En paralelo y no uno después del
      // otro: son dos consultas pesadas y en serie la pantalla tardaría el doble.
      const previo = periodoAnterior(from, to);
      // `conPacks` trae también las unidades como la hoja del bono (decisión del 24/12/2026). Desde el
      // 30/12/2026 también para el período anterior: la flecha de «Como la hoja del bono» va con CPH
      // (unidades hoja ÷ horas), y el coordinador decidió tenerla aunque cueste de 5 a 13 s más.
      const pedir = (d: string, h: string, conPacks = false) => fetch('/api/odoo', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ action: 'picking_stats_range', dateFrom: d, dateTo: h, ...(conPacks ? { conPacks: true } : {}) }),
        signal:  AbortSignal.timeout(90_000),
      });
      const [res, resPrevio] = await Promise.all([
        pedir(from, to, true),
        pedir(previo.desde, previo.hasta, true).catch(() => null),
      ]);
      const data = (await res.json()) as {
        stats?: PickerStatRow[]; error?: string; sinMedir?: number; sinResponsable?: number; truncado?: boolean;
        unidadesDudosas?: boolean; porEspecialidad?: Record<string, PickerStatRow[]>;
        /** `false` = la hoja de olas no respondió y los nombres son los dueños actuales. */
        registroOlas?: boolean;
        /** `false` = no se pudo leer (27/12/2026): la tabla de nombres, lo anotado, las unidades como la hoja. */
        nombres?: boolean; anotado?: boolean; conPacks?: boolean;
        /** Las tandas abiertas más de 7 h (#935): la lista «No validadas a tiempo». */
        noValidadasATiempo?: TandaNoValidada[];
        /** Lo de cada pack que la hoja no reconoce en el período (30/12/2026), para «Revisión». */
        usoDePacks?: StatsCache['usoDePacks'] };
      if (!res.ok || data.error) throw new Error(data.error ?? 'Error Odoo');
      // Si el período anterior falla, la pantalla sigue andando SIN tendencia. Es un dato de
      // contexto: que falte no puede dejar sin ver los números del período que se pidió.
      const dPrevio = resPrevio?.ok
        ? await resPrevio.json().catch(() => null) as { stats?: PickerStatRow[]; porEspecialidad?: Record<string, PickerStatRow[]> } | null
        : null;
      if (!sigoSiendoElUltimo()) return;
      const newCache: StatsCache = { cachedAt: pedidoEn, rows: data.stats ?? [], desde: from, hasta: to, periodo: p.clase,
        rowsPrevio: dPrevio?.stats ?? undefined, previoDesde: previo.desde, previoHasta: previo.hasta,
        sinMedir: data.sinMedir, sinResponsable: data.sinResponsable, truncado: data.truncado, unidadesDudosas: data.unidadesDudosas,
        porEspecialidad: data.porEspecialidad, porEspecialidadPrevio: dPrevio?.porEspecialidad ?? undefined,
        registroOlas: data.registroOlas, noValidadasATiempo: data.noValidadasATiempo, usoDePacks: data.usoDePacks,
        // Qué llegó, para avisar lo que no (`cargaDeEstadisticas.ts`). El período anterior falla en
        // silencio a propósito —la pantalla sigue sin flechas—, pero ahora se dice.
        llegoPrevio: Array.isArray(dPrevio?.stats), llegaronNombres: data.nombres, llegoAnotado: data.anotado,
        llegoConPacks: data.conPacks };
      setCache(newCache);
      // Números nuevos: el desglose guardado ya no es el de esta tabla.
      pedidosRef.current = null;
      guardar(newCache);
    } catch (e) {
      if (sigoSiendoElUltimo()) {
        setError(e instanceof Error ? e.message : 'Error desconocido');
        // Al cambiar de período la pantalla se vació: si lo guardado es de estas mismas fechas, vuelve.
        setCache(c => c ?? copiaDelPeriodo(leerGuardado(), p));
      }
    } finally {
      if (sigoSiendoElUltimo()) setLoading(false);
    }
  }, [hasOdoo, turnos]);

  // Pickers "conocidos" = built-in + custom agregados desde Config → así los pickers nuevos
  // (Pickers 19, Mario Patiño…) también aparecen en Estadísticas.
  const knownPickers = useMemo(
    () => new Set(buildPickerKeyList(canonicalNames).map(k => k.toLowerCase().trim())),
    [canonicalNames],
  );

  // La pregunta se le hace a la CUENTA de Odoo, no al nombre de la fila. Desde el #788 la fila
  // se llama como la PERSONA, y ninguna persona está en una lista de cuentas: preguntando por el
  // nombre se caían todas menos «control interno» —la única entrada cuyo `key` es igual a su
  // `display_name`—, y eso era lo único que quedaba en pantalla. Ver `filtroPickers.ts`.
  const esDePickers = useCallback(
    (cuenta: string) => isAllowedPicker(cuenta) || knownPickers.has(cuenta.toLowerCase().trim()),
    [knownPickers],
  );

  const reparto = useMemo(
    () => repartirPorListaDePickers(cache?.rows ?? [], esDePickers),
    [cache, esDePickers],
  );

  const admitidas = useMemo(() => new Set(reparto.dentro.map(f => f.name)), [reparto]);

  // El período anterior se filtra IGUAL, y con quienes ya entraron en este (`admitidas`). Comparar filas filtradas contra filas sin filtrar
  // metía en el resumen «▲ subieron / ▼ bajaron» a gente que la tabla no muestra. Y solo si es
  // el período que hoy corresponde (`previoVigente`): un cache viejo puede traer el de otra regla.
  // Y solo si los dos períodos cuentan igual el SKU y las unidades (31/12/2026): ver `comparables`.
  const previoComparable = !cache?.rowsPrevio || comparables(cache.rows, cache.rowsPrevio);
  const previoFiltrado = useMemo(
    () => (cache?.rowsPrevio && previoComparable && previoVigente(cache)
      ? repartirPorListaDePickers(cache.rowsPrevio, esDePickers, admitidas).dentro : null),
    [cache, previoComparable, esDePickers, admitidas],
  );
  // Sin filtrar, para el bono: se calcula con TODOS los de Odoo, como la hoja de la jefatura.
  const porEspecialidadPrevio = useMemo(
    () => (cache?.porEspecialidadPrevio && previoComparable && previoVigente(cache) ? cache.porEspecialidadPrevio : null),
    [cache, previoComparable],
  );

  // Y filtrado por la lista de pickers, para MOSTRAR: los chips, la tabla y su flecha, que compara contra la MISMA
  // especialidad del período anterior (`previoDelChip`). Hasta el 31/12/2026 las áreas no pasaban por la lista y
  // «Todas» sí. Ver `repartirPorAreas`.
  const areas = useMemo(
    () => (cache?.porEspecialidad ? repartirPorAreas(cache.porEspecialidad, cache.rows, esDePickers) : undefined),
    [cache, esDePickers],
  );
  const areasPrevio = useMemo(
    () => (porEspecialidadPrevio
      ? soloDentro(repartirPorAreas(porEspecialidadPrevio, cache?.rowsPrevio ?? [], esDePickers, admitidas)) : null),
    [porEspecialidadPrevio, cache, esDePickers, admitidas],
  );
  const areasVistas = useMemo(() => (areas ? soloDentro(areas) : undefined), [areas]);

  // Por nombre, como llegaban antes: la vista ordena por su cuenta (SKU por hora, con puestos), y con un orden de
  // entrada fijo los empates salen siempre en el mismo orden.
  const filas = useMemo(
    () => [...reparto.dentro].sort((a, b) => a.name.localeCompare(b.name)),
    [reparto],
  );

  // El desglose por persona: los pedidos del período con a quién se contó cada uno. Se pide recién
  // al abrirlo —un mes son miles de pedidos y no hacen falta para mirar la tabla— y se guarda por
  // período, así abrir a otra persona no lo vuelve a pedir. Un error no se guarda: se reintenta.
  const pedirPedidos = useCallback((): Promise<DetalleDePedidos> => {
    const clave = `${dateFrom}|${dateTo}`;
    if (pedidosRef.current?.clave === clave) return pedidosRef.current.promesa;
    const promesa = fetch('/api/odoo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Con `conPacks`, como la tabla (31/12/2026): sin él, el SKU de cada pedido son líneas de Odoo y no productos
      // distintos, y la suma del desglose no daba la de la fila.
      body: JSON.stringify({ action: 'picking_stats_range', dateFrom, dateTo, detalle: true, conPacks: true }),
      signal: AbortSignal.timeout(90_000),
    }).then(async r => {
      const d = await r.json().catch(() => ({})) as Partial<DetalleDePedidos> & { error?: string };
      if (!r.ok || d.error) throw new Error(d.error ?? `No se pudo traer el detalle (error ${r.status})`);
      return { pedidos: d.pedidos ?? [], conPacks: d.conPacks };
    });
    promesa.catch(() => { if (pedidosRef.current?.clave === clave) pedidosRef.current = null; });
    pedidosRef.current = { clave, promesa };
    return promesa;
  }, [dateFrom, dateTo]);

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <VistaEstadisticas rows={filas} rowsPrevio={previoFiltrado} onAbrirConfig={onAbrirConfig}
      telefono={!escritorio}
      pedirPedidos={pedirPedidos}
      porEspecialidad={areasVistas} porEspecialidadPrevio={areasPrevio}
      bonoPorEspecialidad={cache?.porEspecialidad} bonoPorEspecialidadPrevio={porEspecialidadPrevio}
      rowsDeOdoo={cache?.rows} sinResponsable={cache?.sinResponsable ?? 0}
      canonicalNames={canonicalNames} desde={dateFrom} hasta={dateTo} clase={visto.clase}
      onPeriodo={(desde: string, hasta: string, clase: ClasePeriodo) => {
        // Las mismas fechas con otro nombre —el día 1, «Hoy» y «Este mes»—: los números ya están. «Ver estas fechas» sí
        // las vuelve a pedir: es como se completa un mes que se cargó antes de que terminara.
        if (cache && clase !== 'elegido' && desde === dateFrom && hasta === dateTo) {
          const c = { ...cache, periodo: clase };
          setCache(c); guardar(c); setPedido({ clase, desde, hasta });
          return;
        }
        // De pantalla sale al tiro: no se ven números de un período bajo el botón de otro. Lo guardado en el navegador
        // queda hasta que llegue lo nuevo: con Odoo caído, tocar un período borraba lo último bueno (31/12/2026).
        setCache(null);
        void loadStats({ clase, desde, hasta });
      }}
      // «Este mes» guardado ayer llega hasta ayer: las fechas se calculan de nuevo con el día de hoy.
      onActualizar={enBono => void loadStats(periodoParaActualizar(visto, new Date(), enBono))}
      cargando={loading} hayDatos={!!cache} actualizadoEn={cache?.cachedAt ?? null} error={error}
      avisos={avisosDeLaCarga({ previo: cache?.llegoPrevio, nombres: cache?.llegaronNombres,
                                anotado: cache?.llegoAnotado, conPacks: cache?.llegoConPacks, previoComparable })}
      impedimentoPrevio={porEspecialidadPrevio ? null : previoComparable ? 'sin período anterior' : 'el anterior se contó distinto'}
      sinMedir={cache?.sinMedir ?? 0}
      truncado={cache?.truncado} unidadesDudosas={cache?.unidadesDudosas}
      registroOlas={cache?.registroOlas}
      noValidadas={cache?.noValidadasATiempo}
      usoDePacks={cache?.usoDePacks ?? null}
      fueraDeLista={reparto} fueraPorArea={areas}
      sinOdoo={hasOdoo ? null : avisoOdoo(motivoOdoo(odooDesactivado), 'no se pueden cargar las estadísticas')} />
  );
}
