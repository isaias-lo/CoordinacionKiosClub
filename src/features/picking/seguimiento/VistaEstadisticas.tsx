'use client';

// Estadísticas de pickers en escritorio: la línea de calidad, los totales y la tabla ordenable.
// Diseño: /mnt/project-files/disenos/picking/Estadisticas.dc.html. Los datos salen de Odoo igual
// que antes (StatsTab); esta vista solo los presenta.
//
// ── EL RANKING A TODO EL ANCHO (28/12/2026) ──────────────────────────────────────────────────
//
// Aprobado sobre la maqueta «Bodega y Estadísticas» (https://claude.ai/artifact/SFxhUGNP1taLkmSifUVzSg):
// el gráfico «Unidades por picker» ocupaba 420 px, ordenaba por unidades de Odoo —que no es la medida del
// ranking— y dejaba columnas fuera de la pantalla. Sale; la barra pasa DENTRO de la columna SKU/h, que es
// la que ordena. Arriba va la calidad de los datos (`calidadDeLosDatos.ts`) y «Imprimir» saca lo que se ve
// (`impresionEstadisticas.ts`).
//
// ── EN EL TELÉFONO, TARJETAS (28/12/2026) ────────────────────────────────────────────────────────────────────
//
// De la misma maqueta. El teléfono mostraba la tabla vieja de `StatsTab` (columnas de antes, orden alfabético, sin
// puesto ni flecha). Ahora usa ESTA vista con `telefono`: los mismos períodos, chips, calidad y cifras, y en vez de
// la tabla una tarjeta por persona (`TarjetasEstadisticas`). En el teléfono corre la página entera y no solo la
// lista: con el encabezado fijo, a las tarjetas les quedaba un tercio de la pantalla.

import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { PickerStatRow } from '../picking-types';
import { PedidosDePersona } from './PedidosDePersona';
import { VistaAuditoria } from './VistaAuditoria';
import { textoDelPeriodo, type DetalleDePedidos } from './desgloseDePedidos';
import {
  rangoDe, totales, unidadesPorOp, miles, textoMinutos, textoSegundos, textoRango, rangoEnPalabras, cifra, type Periodo,
  diaLocal, mismoDia, skuPorHora, textoHoras, type Totales,
} from './estadisticas';
import { compararPeriodos, previoDelChip, resumen, textoDelta, type Direccion, type Tendencia } from './tendencia';
import { textoCuentasFuera } from './filtroPickers';
import { ESPECIALIDADES, NOMBRE_ESPECIALIDAD, type Especialidad } from './especialidad';
import { buscadorDeNombres } from './nombreDeCuenta';
import type { RendimientoPicker } from './rendimiento';
import { chipsDeAtribucion, ordenarConPuestos, parteAscendente, textoOperaciones, type Orden } from './puestosTabla';
import { fechaHoraCorta, filasNoValidadas, textoNoches } from './listaNoValidadas';
import { estadoDelBono, porQueNoSeImprime } from './estadoDelBono';
import type { TandaNoValidada } from './noValidadasATiempo';
import { errorEnPalabras, estadoDeActualizado, type AvisoDeCarga } from './cargaDeEstadisticas';
import { avisoDePeriodoViejo, botonEncendido, type ClasePeriodo } from './periodoGuardado';
import { calidadDeLosDatos } from './calidadDeLosDatos';
import { htmlParaImprimir, type FilaImpresa } from './impresionEstadisticas';
import { htmlDelBono } from './impresionBono';
import { notasDeCelda } from './notasDeCelda';
import { anchoBarra } from './tarjetaEstadisticas';
import { TarjetasEstadisticas } from './TarjetasEstadisticas';
import VistaBono from './VistaBono';
import VistaRevision from './VistaRevision';
import { horasPorPersona } from './flechaBono';
import { useHojaDelBono } from './useHojaDelBono';
import { esUnMes, mesDe, mesParaPedir, tablaBono, type DiaDeLaHoja } from './bonoComoLaHoja';
import { porRevisar, revisionDelPeriodo } from './revisionDelPeriodo';
import { CLAVE_REVISADOS, conRevisadas, leerRevisados, textoRevisados } from './revisadosGuardados';
import { estadoDelPack, type UsoDelPack } from './packsSinReconocer';
import { DIAS_ESPECIALES, FERIADOS_CHILE } from './planillaFormulas';
import { nombreDelMes } from './cierreDelMes';
import { periodoAnterior } from './tendencia';

/** Las pestañas de arriba (30/12/2026): «Rendimiento» es lo de siempre. */
type PestanaEstadisticas = 'rendimiento' | 'bono' | 'revision';

/** Sin el respaldo, los días hábiles con los feriados y días especiales que la app conoce (enteros). */
const DIAS_DE_LA_APP: DiaDeLaHoja[] = [
  ...FERIADOS_CHILE.map(f => ({ fecha: f.fecha, feriado: true, especial: false, vale: 0, salida: '' })),
  ...DIAS_ESPECIALES.map(d => ({ fecha: d.fecha, feriado: false, especial: true, vale: null, salida: '' })),
];

// El orden de las columnas es el del mockup aprobado el 01/12/2026: primero la métrica con la que
// se ordena y los dos ritmos que la acompañan, después los volúmenes, al final el tiempo. Cada
// columna trae su total para que la fila de abajo no se desarme si el orden vuelve a cambiar.
const COLUMNAS: {
  key: Exclude<Orden, 'name'>; label: string; hint: string;
  celda: (r: PickerStatRow) => string; total: (t: Totales) => string;
  /** La métrica con la que se ordena: va resaltada. */
  metrica?: boolean;
}[] = [
  // SKU por hora, decidida con el coordinador sobre el mockup del 01/12/2026: una persona varía
  // 16% de un día a otro en SKU por hora y 42% en unidades por hora, porque las unidades dependen
  // del surtido que le tocó. Ver el encabezado de `tendencia.ts`.
  { key: 'lph', label: 'SKU / HORA', metrica: true,
    hint: 'SKU por hora: SKU pickeados por hora de reloj, sobre las operaciones con hora de asignación. Es la métrica con la que se ordena: casi no depende de cuántas unidades traía cada línea.',
    celda: r => (skuPorHora(r) > 0 ? miles(skuPorHora(r)) : '—'),
    total: t => (t.lph > 0 ? miles(t.lph) : '—') },
  { key: 'avgSecondsPerLine', label: 'T. PROM. / SKU', hint: 'Minutos con tanda abierta ÷ SKU, en minutos:segundos (1:30 es un minuto y medio). Es la misma medida que SKU por hora, al revés.',
    celda: r => textoSegundos(r.avgSecondsPerLine), total: t => textoSegundos(t.segPorSku) },
  // Unidades de Odoo por hora de reloj. Hasta el 27/12/2026 decía ser la «CPH_Real» del bono, y no lo es: la
  // hoja cuenta cada pack cerrado como 1 (Odoo, unas 3,4 veces más) y suma las tandas en vez de unirlas. Debajo
  // va la de la hoja, con las mismas horas. Antes del 01/12/2026 era la métrica de la flecha.
  { key: 'cph', label: 'U / HORA',
    hint: 'Unidades de Odoo por hora de reloj. No es la CPH del bono: la hoja del bono cuenta cada pack cerrado como 1 y suma las tandas en vez de unirlas. Debajo, en ámbar, las mismas horas con las unidades contadas como la hoja. Depende de cuántas unidades traía cada línea, así que compara surtidos además de personas.',
    celda: r => miles(r.cph), total: t => miles(t.cph) },
  { key: 'ops', label: 'OPERACIONES', hint: 'Operaciones completadas',
    celda: r => miles(r.ops), total: t => miles(t.ops) },
  { key: 'lineCount', label: 'SKU', hint: 'SKU del período: los productos distintos de cada movimiento, sumados, como la hoja del bono. Un producto que va a 30 tiendas cuenta 30; uno que Odoo partió en dos líneas del mismo movimiento cuenta 1',
    celda: r => miles(r.lineCount), total: t => miles(t.sku) },
  { key: 'units', label: 'UNIDADES', hint: 'Unidades movidas según Odoo. Debajo, en ámbar, las mismas contadas como la hoja del bono: cada pack cerrado vale 1.',
    celda: r => miles(r.units), total: t => miles(t.unidades) },
  { key: 'porOp', label: 'PROM. / OP.', hint: 'Unidades promedio por operación',
    celda: r => miles(unidadesPorOp(r)), total: t => miles(t.unidadesPorOp) },
  { key: 'avgMinutesPerOp', label: 'T. PROM. / PEDIDO', hint: 'Minutos con tanda abierta ÷ operaciones con hora',
    celda: r => textoMinutos(r.avgMinutesPerOp), total: t => textoMinutos(t.minPorPedido) },
  { key: 'totalMinutes', label: 'HORAS',
    hint: 'Horas de RELOJ: cada tanda se cuenta una vez y los lapsos que se pisan se unen. Donde dice «Tiempo Picking», esa hoja de la jefatura cuenta otro número porque los suma en vez de unirlos.',
    celda: r => textoHoras(r.totalMinutes), total: t => textoHoras(t.minutos) },
];

interface Props {
  rows: PickerStatRow[];
  /** El período anterior (ver `periodoAnterior`). `null` = sin tendencia que mostrar. */
  rowsPrevio: PickerStatRow[] | null;
  canonicalNames: Record<string, string>;
  desde: string;
  hasta: string;
  /** Qué período son esas fechas: «Este mes» de ayer ya no es «Este mes». Ver `periodoGuardado.ts`. */
  clase: ClasePeriodo;
  /** Cambia el período y vuelve a pedir los datos a Odoo. */
  onPeriodo: (desde: string, hasta: string, clase: ClasePeriodo) => void;
  /** `enBono`: se tocó en el bono o en «Revisión», donde un mes que ya terminó se completa. Ver `periodoParaActualizar`. */
  onActualizar: (enBono: boolean) => void;
  cargando: boolean;
  hayDatos: boolean;
  /** Cuándo se cargó lo que se ve (ISO). Va arriba, en ámbar si está atrasado: ver `cargaDeEstadisticas.ts`. */
  actualizadoEn?: string | null;
  /** Lo que no llegó en la carga (nombres, lo anotado, unidades como la hoja, período anterior). */
  avisos?: readonly AvisoDeCarga[];
  /** El texto crudo; en pantalla va en palabras, con este en chico. Ver `errorEnPalabras`. */
  error: string | null;
  /** Aviso cuando Odoo no está; null si está. */
  sinOdoo: { titulo: string; detalle: string } | null;
  /** Operaciones sin hora de asignación en Odoo: se cuentan en «Operaciones» pero no en los promedios.
   *  Se muestra para que el promedio se lea sabiendo sobre cuántas está hecho. */
  sinMedir: number;
  /** El período alcanzó el tope de Odoo y los números están cortados. */
  truncado?: boolean;
  /** Odoo no devolvió la cantidad en ningún grupo: las unidades que se ven son ceros falsos. */
  unidadesDudosas?: boolean;
  /** Lo que el filtro de pickers dejó afuera. Se MUESTRA: un filtro silencioso es lo que hizo
   *  que la pantalla dijera 72 operaciones teniendo Odoo 868 y nadie pudiera notarlo. */
  fueraDeLista?: { opsFuera: number; cuentasFuera: string[] };
  /** Lo mismo dentro de cada área: con un chip puesto, el aviso dice lo que falta en ESA tabla. */
  fueraPorArea?: Record<string, { opsFuera: number; cuentasFuera: string[] }>;
  /** Las filas de Odoo sin el filtro de pickers: la calidad de los datos se mide sobre todo el período. */
  rowsDeOdoo?: PickerStatRow[];
  /** Operaciones sin nadie asignado en Odoo: no están en ninguna fila. */
  sinResponsable?: number;
  /** Lleva a Ajustes → Configuración desde el aviso de cuentas fuera de la lista. Sin esto el
   *  aviso dice qué hacer pero no lleva, y hay que ir a buscarlo a mano. */
  onAbrirConfig?: () => void;
  /** Las áreas SIN el filtro de pickers, este período y el anterior: con estas se calcula el bono, que sigue la hoja de
   *  la jefatura. Las de mostrar son `porEspecialidad`. */
  bonoPorEspecialidad?: Record<string, PickerStatRow[]>;
  bonoPorEspecialidadPrevio?: Record<string, PickerStatRow[]> | null;
  /** Las mismas filas calculadas DENTRO de cada especialidad. Con un chip puesto, la tabla
   *  muestra estas: las operaciones, las unidades Y las horas de esa especialidad, no un
   *  recorte del total. Ver `especialidad.ts`. */
  porEspecialidad?: Record<string, PickerStatRow[]>;
  /** Lo mismo del período anterior, para que con un chip la flecha compare la misma especialidad.
   *  `null` en un cache viejo o sin período anterior vigente: sin flecha. Ver `previoDelChip`. */
  porEspecialidadPrevio?: Record<string, PickerStatRow[]> | null;
  /** Por qué no hay período anterior con qué comparar, corto. Lo dice la flecha del bono. Ver `flechaBono.ts`. */
  impedimentoPrevio?: string | null;
  /** Si la hoja de olas respondió. `false` = los nombres son los dueños ACTUALES de cada cuenta,
   *  no los del registro, y hay que decirlo. Ausente en los cache viejos: no se avisa. */
  registroOlas?: boolean;
  /** Trae los pedidos del período con a quién se contó cada uno: el desglose que se abre tocando un
   *  nombre. Sin esto el nombre no se puede tocar. Ver `PedidosDePersona`. */
  pedirPedidos?: () => Promise<DetalleDePedidos>;
  /** Las tandas abiertas más de 7 h del período (#935). Sin esto —un cache viejo— no hay lista. */
  noValidadas?: TandaNoValidada[];
  /** En el teléfono: tarjetas en vez de la tabla, y corre la página entera (28/12/2026). */
  telefono?: boolean;
  /** Lo de cada pack que la hoja no reconoce en el período (`usoDePacks`), para «Revisión». */
  usoDePacks?: Record<string, UsoDelPack> | null;
}

/**
 * La fecha de hoy, que se vuelve a leer cuando cambia el día. Era `useMemo(() => new Date(), [])`:
 * con la pantalla abierta de un día para otro, «Hoy», «Esta semana» y «Este mes» seguían
 * calculándose con el día en que se abrió.
 */
function useHoy(): Date {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const revisar = () => setAhora(antes => (mismoDia(antes, new Date()) ? antes : new Date()));
    const reloj = window.setInterval(revisar, 60_000);
    document.addEventListener('visibilitychange', revisar);
    return () => { window.clearInterval(reloj); document.removeEventListener('visibilitychange', revisar); };
  }, []);
  return ahora;
}

export function VistaEstadisticas({
  rows: rowsTodas, rowsPrevio, canonicalNames, desde, hasta, clase, onPeriodo, onActualizar, cargando, hayDatos, actualizadoEn, avisos, error, sinOdoo,
  sinMedir, truncado, unidadesDudosas, fueraDeLista: fueraDeTodas, onAbrirConfig, porEspecialidad, porEspecialidadPrevio,
  fueraPorArea, rowsDeOdoo, sinResponsable = 0, bonoPorEspecialidad, bonoPorEspecialidadPrevio,
  impedimentoPrevio = null, registroOlas, pedirPedidos, noValidadas, telefono = false, usoDePacks = null,
}: Props) {
  /** Qué especialidad se está mirando. `todas` junta el trabajo de cada persona en una fila.
   *  Abre en Seco desde el 24/12/2026 (decisión del coordinador sobre la revisión de Estadísticas):
   *  cada especialidad se mide y se ordena por separado, y «Todas» sigue a un toque. */
  const [esp, setEsp] = useState<Especialidad | 'todas'>('seco');
  // «Auditoría» va aparte de las especialidades: no es picking. Ver `VistaAuditoria`.
  const [verAuditoria, setVerAuditoria] = useState(false);
  /** La persona cuyos pedidos se están mirando. `null` = no hay desglose abierto. */
  const [viendo, setViendo] = useState<{ nombre: string; apoyo: boolean } | null>(null);
  // El desglose va en un portal al `body`, como los cuadros de la Planilla: dentro de la tabla,
  // que tiene su propio scroll, se abría recortado. Sin montar no hay `document`.
  const [montado, setMontado] = useState(false);
  useEffect(() => { setMontado(true); }, []);
  const ahora = useHoy();
  const actualizado = estadoDeActualizado(actualizadoEn, ahora, desde, hasta);
  const falla = error ? errorEnPalabras(error) : null;
  /** El tope de «Elegir»: un día que todavía no pasa no tiene nada que medir. */
  const hoy = diaLocal(ahora);
  const periodo = botonEncendido({ clase, desde, hasta }, ahora);
  const [eligiendo, setEligiendo] = useState(false);
  const [d1, setD1] = useState(desde);
  const [d2, setD2] = useState(hasta);
  // Parte ordenada por SKU por hora, la métrica decidida el 01/12/2026. Era «unidades».
  const [orden, setOrden] = useState<Orden>('lph');
  const [asc, setAsc] = useState(false);
  /** Qué significa cada columna. Existía solo como `title` del encabezado: hay que saber que
   *  está para encontrarlo, y en una tablet no hay hover. */
  const [verAyuda, setVerAyuda] = useState(false);

  // ── «Como la hoja del bono» y «Revisión» (30/12/2026) ─────────────────────────────────────
  // Maqueta aprobada: https://claude.ai/artifact/66yD3BDDoJ1URo2kZut79u. Calculan sobre las filas que esta pantalla ya
  // trajo de Odoo; del respaldo se lee solo lo que escribe la jefatura, y solo con una de las dos pestañas abierta.
  const [pestana, setPestana] = useState<PestanaEstadisticas>('rendimiento');
  const mes = useMemo(() => mesDe(hasta), [hasta]);
  const esMes = esUnMes(desde, hasta, hoy);
  // Desde que se abre una de las dos, se mantiene al día: el número de «Revisión» se ve también en «Rendimiento».
  const [bonoAbierto, setBonoAbierto] = useState(false);
  const irA = (k: PestanaEstadisticas) => { setPestana(k); if (k !== 'rendimiento') setBonoAbierto(true); };
  const datosBono = useHojaDelBono(bonoAbierto && esMes, mes.desde, mes.hasta);
  // La primera lectura todavía no llega. Al volver a leerla se sigue viendo lo anterior, no una pantalla vacía.
  const leyendoHoja = datosBono.estadoHoja === 'cargando' && !datosBono.hoja;
  const conUnidadesHoja = !!bonoPorEspecialidad && (rowsDeOdoo ?? []).some(r => r.unidadesHoja !== undefined);
  const estadoBono = estadoDelBono({ cargando, hayDatos, sinOdoo, falla, filas: rowsDeOdoo?.length ?? 0, conUnidadesHoja,
    mes: nombreDelMes(mes.desde).split(' ')[0], enCurso: hoy <= mes.hasta });
  const noImprime = pestana === 'bono' ? porQueNoSeImprime({ esMes, estado: estadoBono, marcas: datosBono.estadoHoja }) : null;
  const tablaDelBono = useMemo(() => {
    if (!esMes || !bonoPorEspecialidad || leyendoHoja) return null;
    return tablaBono({
      porEspecialidad: bonoPorEspecialidad, porEspecialidadAnterior: bonoPorEspecialidadPrevio ?? null,
      marcas: datosBono.hoja?.marcas ?? [], dias: datosBono.hoja?.dias ?? DIAS_DE_LA_APP,
      desde: mes.desde, hasta: mes.hasta, hoy,
    });
  }, [esMes, bonoPorEspecialidad, bonoPorEspecialidadPrevio, leyendoHoja, datosBono.hoja, mes, hoy]);
  const resumenPacks = useMemo(() => {
    if (!datosBono.packs || !usoDePacks) return null;
    const conEfecto = datosBono.packs.filter(p => estadoDelPack(p, usoDePacks[String(p.productoId)]) === 'uno'
      && (usoDePacks[String(p.productoId)]?.deMas ?? 0) > 0);
    return { conEfecto: conEfecto.length, deMas: conEfecto.reduce((t, p) => t + (usoDePacks[String(p.productoId)]?.deMas ?? 0), 0) };
  }, [datosBono.packs, usoDePacks]);
  // «Ya revisado» (30/12/2026): las firmas dadas por revisadas, en este equipo. Ver `revisadosGuardados.ts`.
  const [revisados, setRevisados] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    try { setRevisados(leerRevisados(window.localStorage.getItem(CLAVE_REVISADOS))); } catch { /* sin storage: nada revisado */ }
  }, []);
  const guardarRevisados = useCallback((s: Set<string>) => {
    setRevisados(s);
    try { window.localStorage.setItem(CLAVE_REVISADOS, textoRevisados(s)); } catch { /* sin storage: vale hasta recargar */ }
  }, []);
  const marcarRevisados = useCallback((firmas: string[]) => guardarRevisados(conRevisadas(revisados, firmas)),
    [revisados, guardarRevisados]);
  const revision = useMemo(() => (!esMes || leyendoHoja ? null : revisionDelPeriodo({
    desde: mes.desde, hasta: mes.hasta, hoy, tabla: tablaDelBono, hojaLeida: datosBono.hoja !== null,
    periodoHoja: datosBono.hoja?.periodoHoja ?? null,
    diasSinUnidadesHoja: datosBono.hoja?.diasSinUnidadesHoja ?? [],
    control: datosBono.hoja?.control ?? [], dias: datosBono.hoja?.dias ?? DIAS_DE_LA_APP,
    noValidadas: noValidadas ? noValidadas.length : null, packs: resumenPacks, revisados,
  })), [esMes, leyendoHoja, datosBono.hoja, mes, hoy, tablaDelBono, noValidadas, resumenPacks, revisados]);
  const nRevisar = revision ? porRevisar(revision) : null;
  const horasAnteriores = useMemo(() => horasPorPersona(bonoPorEspecialidadPrevio), [bonoPorEspecialidadPrevio]);
  const anterior = useMemo(() => (bonoPorEspecialidadPrevio ? periodoAnterior(desde, hasta) : null), [bonoPorEspecialidadPrevio, desde, hasta]);
  const verMes = () => {
    const m = mesParaPedir(hasta, hoy), actual = rangoDe('mes', ahora);
    onPeriodo(m.desde, m.hasta, m.desde === actual.desde && m.hasta === actual.hasta ? 'mes' : 'elegido');
  };
  const enRendimiento = pestana === 'rendimiento';
  const periodoViejo = avisoDePeriodoViejo({ clase, desde, hasta }, actualizadoEn, ahora, !enRendimiento);

  // Con un chip puesto, las filas son las de ESA especialidad. Si el servidor todavía no las
  // manda —un cache viejo, por ejemplo—, se cae a «todas» en vez de mostrar una tabla vacía.
  const delChip = esp === 'todas' ? null : porEspecialidad?.[esp];
  const rows = delChip ?? rowsTodas;
  const fueraDeLista = delChip ? fueraPorArea?.[esp] : fueraDeTodas;
  /** «de Seco», o nada con «Todas»: para decir de qué área es lo que se ve. */
  const deArea = delChip && esp !== 'todas' ? ` de ${NOMBRE_ESPECIALIDAD[esp]}` : '';
  /** En qué especialidades trabajó cada persona, para la etiqueta de la fila. */
  const espsDe = useMemo(() => {
    const m = new Map<string, Especialidad[]>();
    for (const e of ESPECIALIDADES)
      for (const f of porEspecialidad?.[e] ?? [])
        m.set(f.name, [...(m.get(f.name) ?? []), e]);
    return m;
  }, [porEspecialidad]);

  // Ordenando por un ritmo, quien tiene pocas operaciones queda abajo y sin puesto; los empates
  // comparten puesto. Ver `puestosTabla.ts`.
  const tabla = useMemo(() => ordenarConPuestos(rows, orden, asc), [rows, orden, asc]);
  // «No validadas a tiempo» del área que se está mirando, como la tabla. Ver `listaNoValidadas.ts`.
  const filasNV = useMemo(() => filasNoValidadas(noValidadas ?? [], esp), [noValidadas, esp]);
  const t = useMemo(() => totales(rows), [rows]);
  // La barra de SKU/h, contra el mayor de los que tienen puesto: los sin puesto no entran al orden.
  const maxSku = useMemo(() => Math.max(0, ...tabla.conPuesto.map(x => skuPorHora(x.fila))), [tabla]);
  // Del período entero y no del chip: las operaciones sin hora y la hoja de olas no son de un área. Y sobre todo lo de
  // Odoo, no solo lo de la lista de pickers, porque las operaciones sin hora también lo cuentan todo (31/12/2026).
  const calidad = useMemo(() => calidadDeLosDatos(rowsDeOdoo ?? rowsTodas, sinMedir, registroOlas, sinResponsable),
    [rowsDeOdoo, rowsTodas, sinMedir, registroOlas, sinResponsable]);
  // Tolerante a mayúsculas y espacios, igual que el filtro y que el resto del flujo: un cache
  // guardado antes del #788 trae la CUENTA en `name`, y «Control Interno» no calzaba con la
  // clave «control interno» de la tabla. Ver `nombreDeCuenta.ts`.
  const buscarNombre = useMemo(() => buscadorDeNombres(canonicalNames), [canonicalNames]);
  const nombre = (r: PickerStatRow) => buscarNombre(r.name) || r.name;

  // La tendencia se indexa por el nombre QUE SE MUESTRA, que es el mismo con el que el servidor
  // agrupó las filas. Indexar por `r.name` crudo fallaría justo en quien usó dos pistolas.
  // Y contra la MISMA especialidad: con «Seco» puesto, el seco del período anterior y no el total.
  // Ver `previoDelChip`.
  const porNombre = useMemo(() => {
    const previo = previoDelChip(esp, rowsPrevio, porEspecialidadPrevio);
    if (!previo) return null;
    const comparadas = compararPeriodos(
      rows as RendimientoPicker[], previo as RendimientoPicker[]);
    return new Map(comparadas.map(t => [t.nombre, t]));
  }, [rows, rowsPrevio, porEspecialidadPrevio, esp]);
  const conteo = useMemo(
    () => (porNombre ? resumen([...porNombre.values()]) : null), [porNombre]);

  const ordenar = (o: Orden) => {
    if (o === orden) setAsc(v => !v);
    else { setOrden(o); setAsc(parteAscendente(o)); }
  };
  const encabezado = (o: Orden, label: ReactNode, hint: string, derecha = true, clase = '') => (
    <th className={[derecha ? 'r' : '', clase].filter(Boolean).join(' ') || undefined} title={hint}
      aria-sort={orden === o ? (asc ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="pk-orden" onClick={() => ordenar(o)}>
        {label}{orden === o && <span className="f" aria-hidden="true">{asc ? '▲' : '▼'}</span>}
      </button>
    </th>
  );
  const elegirPeriodo = (p: Exclude<Periodo, 'elegir'>) => {
    setEligiendo(false);
    // Siempre, también con las mismas fechas: si la carga anterior falló, tocar «Este mes» no hacía nada.
    const r = rangoDe(p, new Date());
    if (!hayDatos || p !== clase || r.desde !== desde || r.hasta !== hasta) onPeriodo(r.desde, r.hasta, p);
  };
  const sinConexion = !!sinOdoo;

  /** Una fila de la tabla. `puesto` en `null` = queda abajo, sin número: ver `puestosTabla.ts`. */
  const filaPicker = (r: PickerStatRow, puesto: number | null) => {
    // Las cuentas de Odoo de la fila. Una guardada antes del #788 se llama como la cuenta y no
    // trae `cuentas`: para esa, la cuenta es su propio nombre.
    const cuentas = r.cuentas?.length ? r.cuentas.join(' + ') : (buscarNombre(r.name) ? r.name : '');
    const chips = chipsDeAtribucion(r.atribucion);
    // Los tres primeros puestos se marcan por su NÚMERO y no por la posición de la fila: con un
    // empate en el segundo, la cuarta fila también es un segundo puesto.
    const marca = puesto === null ? ' vacio' : puesto === 1 ? ' p1' : puesto <= 3 ? ' p3' : '';
    return (
      <tr key={r.name} className={puesto === null ? 'pk-sin-puesto' : undefined}>
        <td className="pk-picker">
          {/* El puesto en la columna por la que está ordenada la tabla. Se recalcula al cambiar
              de columna a propósito: ordenar por u/hora da otro ranking que ordenar por
              unidades, y esa es la gracia. */}
          <span className={`pk-puesto${marca}`} aria-hidden="true">{puesto ?? ''}</span>
          {/* Tocar el nombre abre sus pedidos, con cómo se supo quién hizo cada uno: así se puede
              revisar que lo contado sea de esa persona y no de otra con la misma cuenta. */}
          {pedirPedidos
            ? <button type="button" className="pk-nombre-pedidos" title="Ver sus pedidos y cómo se supo quién los hizo"
                      onClick={() => setViendo({ nombre: nombre(r), apoyo: !!r.apoyo })}>{nombre(r)}</button>
            : <b style={{ fontWeight: 600 }}>{nombre(r)}</b>}
          {r.apoyo && <span className="pk-apoyo-tag">APOYO</span>}
          {/* Tandas que dejó abiertas más de 7 h: sus SKU suman, su tiempo no (#935). El detalle va en
              la lista «No validadas a tiempo», debajo de la tabla. */}
          {(r.noValidadasATiempo ?? 0) > 0 && (
            <span className="pk-novalidada" title="Tandas abiertas más de 7 h: sus SKU y unidades suman, su tiempo no. El detalle está debajo de la tabla.">
              {r.noValidadasATiempo} {r.noValidadasATiempo === 1 ? 'no validada' : 'no validadas'} a tiempo
            </span>
          )}
          {/* La etiqueta de lo que se está mirando va encendida y las otras apagadas: así se lee
              que esta fila es «la parte de congelados de Flores» y no todo Flores. */}
          {(espsDe.get(r.name) ?? []).map(e => (
            <span key={e} className={`pk-tag ${e}${esp === e ? ' on' : ''}${esp !== 'todas' && esp !== e ? ' off' : ''}`}>
              {NOMBRE_ESPECIALIDAD[e].toLowerCase()}
            </span>
          ))}
          {/* De dónde salió el nombre: desde el #838 la persona sale del registro de olas, y
              cuando no hay fila exacta se usa otra vía. Tiene que verse cuál, o un nombre puesto
              «por la cuenta» se lee igual de firme que uno de la hoja. */}
          {(cuentas || chips.length > 0) && (
            <div className="pk-origen">
              {cuentas && <span>{cuentas}</span>}
              {chips.map(c => (
                <span key={c.via} className={`pk-via ${c.via}`} title={c.ayuda}>
                  {c.texto} {textoOperaciones(c.n)}
                </span>
              ))}
            </div>
          )}
        </td>
        {COLUMNAS.map(c => (
          <td key={c.key} className={`pk-n${c.metrica && puesto !== null ? ' pk-prin' : ''}`}>
            {/* La barra va dentro de la columna que ordena (28/12/2026), solo en las filas con puesto. */}
            {c.metrica && puesto !== null && maxSku > 0 ? (
              <span className="pk-barra-sku">
                <span className="pista" aria-hidden="true">
                  <i style={{ width: `${anchoBarra(skuPorHora(r), maxSku)}%` }} />
                </span>
                {c.celda(r)}
              </span>
            ) : c.celda(r)}
            {notasDeCelda(c.key, r).map(n => <span key={n.texto} className="pk-plan" title={n.titulo}>{n.texto}</span>)}
          </td>
        ))}
        {porNombre && (
          <td className="pk-n"><Flecha t={porNombre.get(nombre(r))} /></td>
        )}
      </tr>
    );
  };

  // Quién entra al orden: va debajo de la tabla y de las tarjetas.
  const vara = tabla.minOps !== null && (
    <p className="pk-vara">
      Entra al orden quien tiene {tabla.minOps} o más operaciones con hora de asignación
      en el período: un tercio de las de quien más tiene, con piso de 2 y tope de 10.
    </p>
  );

  // «Imprimir lo que se ve» (28/12/2026): la misma tabla, con el chip, el período y el orden puestos. Antes sacaba
  // otra tabla —columnas viejas, orden alfabético, siempre «Todas»—. Ver `impresionEstadisticas.ts`.
  const imprimir = () => {
    // En «Como la hoja del bono», el bono, solo con el equipo (30/12/2026). Ver `impresionBono.ts`.
    if (pestana === 'bono') {
      if (!tablaDelBono || noImprime || !actualizadoEn) return;
      const win = window.open('', '_blank');
      if (!win) return;
      win.document.write(htmlDelBono({
        tabla: tablaDelBono, mes: nombreDelMes(mes.desde), desde: mes.desde, hasta: mes.hasta, datosHasta: hasta,
        generado: fechaHoraCorta(new Date().toISOString()), cargadoEn: actualizadoEn,
      }));
      win.document.close();
      return;
    }
    const win = window.open('', '_blank');
    if (!win) return;
    const aFila = (r: PickerStatRow, puesto: number | null): FilaImpresa => ({
      puesto,
      nombre: `${nombre(r)}${r.apoyo ? ' (Apoyo)' : ''}`,
      detalle: [r.cuentas?.join(' + ') ?? '', ...chipsDeAtribucion(r.atribucion).map(c => `${c.texto} ${textoOperaciones(c.n)}`)]
        .filter(Boolean).join(' · ') || undefined,
      celdas: COLUMNAS.map(c => ({ valor: c.celda(r), notas: notasDeCelda(c.key, r).map(n => n.texto) })),
      vs: porNombre ? textoTendencia(porNombre.get(nombre(r))) : undefined,
    });
    win.document.write(htmlParaImprimir({
      titulo: esp === 'todas' ? 'Todas' : NOMBRE_ESPECIALIDAD[esp],
      periodo: textoRango(desde, hasta),
      generado: new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
      encabezados: COLUMNAS.map(c => c.label),
      filas: [...tabla.conPuesto.map(({ fila, puesto }) => aFila(fila, puesto)), ...tabla.sinPuesto.map(r => aFila(r, null))],
      total: COLUMNAS.map(c => ({
        valor: c.total(t),
        notas: c.key === 'units' && t.unidadesHoja !== null ? [`como la hoja ${miles(t.unidadesHoja)}`]
          : c.key === 'cph' && t.cphHoja !== null && t.cphHoja > 0 ? [`como la hoja ${miles(t.cphHoja)}`] : [],
      })),
      vsTotal: porNombre && conteo
        ? [conteo.sube ? `▲${conteo.sube}` : '', conteo.baja ? `▼${conteo.baja}` : '', conteo.igual ? `=${conteo.igual}` : ''].filter(Boolean).join(' ')
        : undefined,
      notas: [
        sinMedir > 0 ? `${miles(sinMedir)} ${sinMedir === 1 ? 'operación' : 'operaciones'} sin hora de asignación en todas las áreas del período: cuentan en «Operaciones», no en el ritmo ni en las horas.` : '',
        truncado ? 'El período alcanzó el tope de Odoo: los números están cortados.' : '',
      ].filter(Boolean),
    }));
    win.document.close();
  };

  return (
    <main className={`pk-main pk-seguimiento${telefono ? ' telefono' : ''}`} aria-label="Estadísticas de pickers">
      <div className="pk-head">
        <div className="pk-hrow">
          <span className="pk-h1">Estadísticas de pickers</span>
          <span className="pk-sp" />
          <span className="pk-seg" role="group" aria-label="Período">
            {([['hoy', 'Hoy'], ['semana', 'Esta semana'], ['mes', 'Este mes']] as const).map(([k, l]) => (
              <button key={k} type="button" className={periodo === k && !eligiendo ? 'on' : ''} aria-pressed={periodo === k && !eligiendo}
                disabled={sinConexion || cargando} onClick={() => elegirPeriodo(k)}>{l}</button>
            ))}
            <button type="button" className={periodo === 'elegir' || eligiendo ? 'on' : ''} aria-pressed={periodo === 'elegir' || eligiendo}
              disabled={sinConexion || cargando} onClick={() => { setD1(desde); setD2(hasta); setEligiendo(true); }}>Elegir</button>
          </span>
          {/* El de la ayuda va en la barra fija y NO dentro del panel: si viviera adentro, al
              cerrarlo se iría con él y no habría cómo volver a abrirlo. Lo encontró el
              coordinador en el mockup. */}
          {rows.length > 0 && (
            <button type="button" className="pk-btn" aria-pressed={verAyuda}
              onClick={() => setVerAyuda(v => !v)}>
              {verAyuda ? 'Ocultar la ayuda' : telefono ? '¿Qué es cada número?' : '¿Qué es cada columna?'}
            </button>
          )}
          {/* De qué fechas son los números y hasta cuándo, al lado del botón que los trae: en ámbar si son de otro día
              y el período seguía abierto al cargarlos. Ver `cargaDeEstadisticas.ts`. */}
          <span className={`pk-actualizado${actualizado?.viejo ? ' viejo' : ''}`} title={actualizado?.ayuda}>
            {actualizado?.texto ?? rangoEnPalabras(desde, hasta, ahora)}
          </span>
          {/* En «Revisión» y en «Auditoría» no va (31/12/2026): ahí imprimía la tabla de Rendimiento, que no es lo que se
              está mirando. */}
          {pestana !== 'revision' && !(enRendimiento && verAuditoria) && (
            <button type="button" className="pk-btn" onClick={imprimir} disabled={pestana === 'bono' ? !tablaDelBono || !!noImprime : rows.length === 0}
              aria-describedby={noImprime ? 'pk-no-imprime' : undefined}
              title={pestana === 'bono' ? 'Imprime el bono del mes, solo con el equipo: quien tiene «Sí» en Indefinido o en Termina mes'
                : 'Imprime la tabla que se está mirando, con la especialidad, el período y el orden puestos'}>
              {pestana === 'bono' ? 'Imprimir hoja de Etiquetado' : 'Imprimir lo que se ve'}
            </button>
          )}
          <button type="button" className="pk-btn pri" onClick={() => { onActualizar(!enRendimiento); datosBono.recargar(); }} disabled={cargando || sinConexion}
            title={sinConexion ? 'Las estadísticas salen de Odoo, que ahora no está disponible' : undefined}>
            {cargando ? 'Cargando…' : hayDatos ? 'Actualizar datos' : 'Cargar datos'}
          </button>
        </div>
        {noImprime && <p id="pk-no-imprime" className="pk-noimprime">{noImprime}</p>}
        {/* Lo que vale para las tres pestañas va ARRIBA de ellas (31/12/2026). Estaba dentro de «Rendimiento»: en la del
            bono y en «Revisión», una carga que falló se veía como datos que faltaban. */}
        {sinOdoo && (
          <div className="pk-alert warn" role="status"><span><b>{sinOdoo.titulo}</b> {sinOdoo.detalle}</span></div>
        )}
        {falla && (
          <div className="pk-alert" role="alert"><span>
            <b>{falla.titulo}</b> {falla.detalle}
            {hayDatos && ' Lo que se ve es lo de la carga anterior.'}
            <small className="pk-tecnico">{falla.tecnico}</small>
          </span></div>
        )}
        {periodoViejo && !cargando && (
          <div className="pk-alert warn" role="status"><span><b>{periodoViejo.titulo}</b> {periodoViejo.detalle}</span></div>
        )}
        {truncado && (
          // El período alcanzó el tope de operaciones que Odoo devuelve, así que los números
          // están CORTADOS. Sin este aviso se leerían como completos y serían bajos.
          <div className="pk-alert warn" role="status"><span>
            <b>El período es demasiado largo y los números están cortados.</b>{' '}
            Odoo devuelve como máximo 8.000 operaciones por consulta y este período las alcanzó.
            Mira un rango más corto —un mes entero son unas 3.300— para ver los totales completos.
          </span></div>
        )}
        {/* Las tres pestañas (30/12/2026). «Rendimiento» es la pantalla de siempre. */}
        <div className="pk-tabs pk-est-tabs" role="tablist" aria-label="Qué mirar">
          {([['rendimiento', 'Rendimiento'], ['bono', telefono ? 'Bono' : 'Como la hoja del bono'], ['revision', 'Revisión']] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={pestana === k}
              className={`pk-tab${pestana === k ? ' on' : ''}`} onClick={() => irA(k)}>
              {l}{k === 'revision' && nRevisar !== null && nRevisar > 0 && <span className="n">{nRevisar}</span>}
            </button>
          ))}
        </div>
        {eligiendo && (
          <div className="pk-hrow">
            <label className="pk-sub" htmlFor="stats-desde">Desde</label>
            <span className="pk-field" style={{ width: 170 }}><input id="stats-desde" type="date" value={d1} max={d2 && d2 < hoy ? d2 : hoy} onChange={e => setD1(e.target.value)} /></span>
            <label className="pk-sub" htmlFor="stats-hasta">hasta</label>
            <span className="pk-field" style={{ width: 170 }}><input id="stats-hasta" type="date" value={d2} min={d1} max={hoy} onChange={e => setD2(e.target.value)} /></span>
            <button type="button" className="pk-btn pri" disabled={cargando || sinConexion || !d1 || !d2 || d1 > d2 || d2 > hoy}
              onClick={() => { setEligiendo(false); onPeriodo(d1, d2, 'elegido'); }}>Ver estas fechas</button>
            <button type="button" className="pk-btn" onClick={() => setEligiendo(false)}>Cancelar</button>
          </div>
        )}
        {/* Los chips de especialidad. No son un recorte de la tabla: con uno puesto, las
            filas son el MISMO cálculo corrido sobre los movimientos de esa especialidad, con
            sus horas y su ritmo. Por eso Flores aparece en «Congelados» con 52 u/h y en «Seco»
            con 726, y no con su promedio mezclado. Ver `especialidad.ts`. */}
        {enRendimiento && (
        <div className="pk-esp" role="group" aria-label="Especialidad">
          {porEspecialidad && rowsTodas.length > 0 && (
            <>
              <button type="button" aria-pressed={!verAuditoria && esp === 'todas'}
                onClick={() => { setVerAuditoria(false); setEsp('todas'); }}>
                Todas <span className="c">{rowsTodas.length}</span>
              </button>
              {ESPECIALIDADES.map(e => (
                <button key={e} className={e} aria-pressed={!verAuditoria && esp === e}
                  onClick={() => { setVerAuditoria(false); setEsp(e); }}
                  disabled={!(porEspecialidad[e]?.length)}>
                  <i aria-hidden="true" /> {NOMBRE_ESPECIALIDAD[e]}{' '}
                  <span className="c">{porEspecialidad[e]?.length ?? 0}</span>
                </button>
              ))}
              <span className="sep" aria-hidden="true" />
            </>
          )}
          {/* «Auditoría» va aparte: una auditoría no es picking, y no suma en las especialidades ni
              en el bono. Tiene su propia cuenta (mockup del 11/12/2026, sección 8). */}
          <button type="button" className="auditoria" aria-pressed={verAuditoria}
            onClick={() => setVerAuditoria(v => !v)}>
            <i aria-hidden="true" /> Auditoría
          </button>
        </div>
        )}
        {enRendimiento && !verAuditoria && calidad.length > 0 && (
          // Cuánto de lo que se ve está bien medido (28/12/2026). Ver `calidadDeLosDatos.ts`.
          <div className="pk-calidad" role="group" aria-label="Calidad de los datos">
            <b>Calidad de los datos</b>
            <span className="alcance">todo el período, todas las áreas</span>
            {calidad.map(i => (
              <span key={i.texto} className={`cq ${i.tono}`} title={i.ayuda}><i aria-hidden="true" />{i.texto}</span>
            ))}
          </div>
        )}
        {enRendimiento && !verAuditoria && (
        <div className="pk-kpis seis">
          <div className="pk-kpi"><span className="l">Operaciones</span><span className="v">{cifra(t.ops, hayDatos)}</span></div>
          {/* «SKU» a secas: suma los productos de cada movimiento, y un SKU que va a 30 tiendas cuenta 30 veces,
              así que «distintos» decía otra cosa. Una sola palabra en pantalla, papel y planilla: SKU (decisión
              del 24/12/2026). Desde el 30/12/2026, un producto partido en dos líneas cuenta 1. */}
          <div className="pk-kpi"><span className="l">SKU</span><span className="v">{cifra(t.sku, hayDatos)}</span></div>
          <div className="pk-kpi"><span className="l">Unidades</span><span className="v">{cifra(t.unidades, hayDatos)}</span>
            {t.unidadesHoja !== null && <span className="pk-plan">como la hoja {miles(t.unidadesHoja)}</span>}</div>
          <div className="pk-kpi"><span className="l">Horas con tanda abierta</span>
            <span className="v">{textoHoras(t.minutos)} <small>h</small></span></div>
          {/* La métrica de productividad del período, al lado de los volúmenes. */}
          <div className="pk-kpi"><span className="l">Unidades por hora</span>
            <span className="v">{t.cph > 0 ? <>{miles(t.cph)} <small>u/h</small></> : '—'}</span>
            {t.cphHoja !== null && t.cphHoja > 0 && <span className="pk-plan">como la hoja {miles(t.cphHoja)}</span>}</div>
          {/* La métrica con la que se ordena, resaltada igual que su columna. Sale del mismo
              cálculo que la columna, así que no se contradicen. Ver `skuPorHoraDelPeriodo`. */}
          <div className="pk-kpi metrica"><span className="l">SKU por hora</span>
            <span className="v">{t.lph > 0 ? <>{miles(t.lph)} <small>SKU/h</small></> : '—'}</span></div>
        </div>
        )}
      </div>

      {!enRendimiento ? (
        <div className="pk-content">
          {pestana === 'bono' ? (
            <VistaBono tabla={tablaDelBono} esMes={esMes} mesTexto={nombreDelMes(mes.desde)} onVerMes={verMes}
              desde={esMes ? mes.desde : desde} hasta={esMes ? mes.hasta : hasta} periodoHoja={datosBono.hoja?.periodoHoja ?? null}
              sinHoja={datosBono.estadoHoja === 'error'} cargandoHoja={esMes && datosBono.estadoHoja === 'cargando'}
              horasAnteriores={horasAnteriores} impedimento={impedimentoPrevio}
              estado={estadoBono} cargando={cargando || sinConexion} onReintentar={datosBono.recargar}
              anterior={anterior} telefono={telefono} />
          ) : esMes ? (
            <VistaRevision grupos={revision} cargando={datosBono.estadoHoja === 'cargando'} sinHoja={datosBono.estadoHoja === 'error'}
              packs={hayDatos || !cargando ? datosBono.packs : null} packsError={datosBono.estadoPacks === 'error'} uso={usoDePacks}
              periodoTexto={nombreDelMes(mes.desde)} hoy={hoy} telefono={telefono}
              onRevisar={marcarRevisados} revisados={revision?.revisados ?? 0}
              onReintentar={datosBono.recargar}
              onVolverAMostrar={() => guardarRevisados(new Set())} />
          ) : (
            <VistaBono tabla={null} esMes={false} mesTexto={nombreDelMes(mes.desde)} onVerMes={verMes}
              desde={desde} hasta={hasta} periodoHoja={null} sinHoja={false} cargandoHoja={false}
              horasAnteriores={horasAnteriores} impedimento={impedimentoPrevio}
              estado={estadoBono} cargando={cargando || sinConexion} onReintentar={datosBono.recargar}
              anterior={null} telefono={telefono} />
          )}
        </div>
      ) : verAuditoria ? <VistaAuditoria desde={desde} hasta={hasta} /> : (
      <div className="pk-content">
        {unidadesDudosas && (
          // Odoo dejó de devolver la cantidad agregada. Los ceros de «Unidades», «Prom./op.» y
          // la barra NO significan que no se movió nada: significan que el dato no llegó. Sin
          // este aviso son ceros perfectamente creíbles, que es como pasaron inadvertidos.
          <div className="pk-alert warn" role="status"><span>
            <b>Odoo no está devolviendo las unidades.</b>{' '}
            Los ceros de «Unidades» y «Prom./op.» no son el dato: es que el campo no llegó.
            Las operaciones, los SKU y los tiempos sí son correctos.
          </span></div>
        )}
        {fueraDeLista && fueraDeLista.opsFuera > 0 && (
          // No es un error: son cuentas de Odoo que no están en la lista de pickers de Config,
          // y la pantalla no las muestra a propósito. Lo que no puede pasar es que se vayan sin
          // decirlo, porque entonces el total de la pantalla no calza con Odoo y no se sabe por qué.
          <div className="pk-alert" role="status"><span>
            <b>{miles(fueraDeLista.opsFuera)} {fueraDeLista.opsFuera === 1 ? 'operación' : 'operaciones'}{deArea} fuera de la tabla.</b>{' '}
            Son de {fueraDeLista.cuentasFuera.length === 1 ? 'una cuenta de Odoo que no está' : 'cuentas de Odoo que no están'}{' '}
            en la lista de pickers: {textoCuentasFuera(fueraDeLista.cuentasFuera)}.
            {' '}Se agregan en Ajustes → Configuración.
          </span>
          {/* El aviso decía qué hacer pero no llevaba. */}
          {onAbrirConfig && (
            <button type="button" className="pk-btn" style={{ marginLeft: 'auto', flexShrink: 0 }}
              onClick={onAbrirConfig}>Abrir Configuración</button>
          )}</div>
        )}
        {sinMedir > 0 && (
          <div className="pk-alert warn" role="status"><span>
            <b>{miles(sinMedir)} {sinMedir === 1 ? 'operación' : 'operaciones'} sin hora de asignación en Odoo.</b>{' '}
            Son de todo el período, en todas las áreas. Cuentan en «Operaciones» pero no en el ritmo ni en las horas,
            porque no se sabe cuándo empezaron.
          </span></div>
        )}
        {registroOlas === false && (
          // Sin la hoja, cada cuenta va a su dueño ACTUAL: es como estaba antes del #838, y es
          // justo lo que mandó noviembre entero de Pickers 1 a quien la recibió el 30/11. Los
          // números se ven creíbles, así que hay que decirlo. Ver `atribucion.ts`.
          <div className="pk-alert warn" role="status"><span>
            <b>La hoja de olas no respondió.</b>{' '}
            Los nombres son los dueños actuales de cada cuenta, no los del registro: si una pistola
            cambió de manos en el período, su trabajo puede estar en otra persona.
            «Actualizar datos» lo vuelve a intentar.
          </span></div>
        )}
        {/* Lo que no llegó en la carga: antes se tragaba sin decir nada (revisión del 21/12/2026). */}
        {(avisos ?? []).map(a => (
          <div key={a.titulo} className="pk-alert warn" role="status"><span><b>{a.titulo}</b> {a.detalle}</span></div>
        ))}

        {!hayDatos && !cargando && !error ? (
          <div className="pk-vacio">
            <b>Sin datos cargados</b>
            <span>{sinOdoo ? 'Cuando Odoo vuelva, se cargan desde aquí.' : 'Toca «Cargar datos» para traer las estadísticas del período desde Odoo.'}</span>
          </div>
        ) : cargando && rows.length === 0 ? (
          <div className="pk-vacio"><span>Cargando desde Odoo…</span></div>
        ) : hayDatos && rows.length === 0 ? (
          <div className="pk-vacio"><b>Sin operaciones{deArea} en el período</b></div>
        ) : rows.length > 0 && (
          <>
          {verAyuda && (
            // Las mismas definiciones que el `title` del encabezado, pero desplegadas: hay que
            // saber que el tooltip está para encontrarlo, y en una tablet no hay hover.
            <div className="pk-ayuda">
              <div><b>PICKER</b><span>La persona que dice el registro de olas. Debajo, la cuenta de
                Odoo con la que trabajó —si usó dos pistolas, la fila es la suma de las dos— y de
                dónde salió el nombre: «registro», la fila exacta de la hoja; «la cuenta ese día», que
                ese día solo esa persona usó esa pistola; «repartido», trabajo de congelados dividido
                en partes iguales; «día vecino», tomado del día registrado anterior y el siguiente;
                «sin registro», el dueño actual de la cuenta, porque ese día todavía no se registra.
                El número es cuántas operaciones entraron así.</span></div>
              <div><b>PUESTO</b><span>El número de la izquierda es el puesto en la columna por la que
                está ordenada la tabla: el 1 es el mejor —en los tiempos promedio, el más rápido— y no
                cambia al invertir el orden. Dos valores iguales comparten puesto. Ordenando por un ritmo
                o un promedio, quien tiene menos operaciones con hora de asignación que la vara del
                período queda abajo y sin puesto: un tercio de las de quien más tiene, con piso de 2
                y tope de 10. Sin esto, una sola tanda rápida quedaba primera.</span></div>
              {COLUMNAS.map(c => <div key={c.key}><b>{c.label}</b><span>{c.hint}</span></div>)}
              <div><b>VS. PERÍODO ANTERIOR</b><span>SKU por hora comparados con el período anterior,
                del mismo largo; si es de menos de una semana, los mismos días de la semana pasada, y
                si es un mes desde el día 1, los mismos días del mes anterior. Menos de 5% de
                diferencia se considera igual.</span></div>
              {/* Sin esto, el «Tiempo Picking 238,8» de una fila no se puede interpretar. */}
              {/* Pedido por el coordinador el 28/12/2026: que diga claro que «Tiempo Picking» y «como la hoja» siguen la
                  regla de la hoja «Tiempo Picking», calculadas desde Odoo, y qué usa el bono nuevo. */}
              <div><b>TIEMPO PICKING</b><span>Cuando aparece debajo de las horas, son las horas con la regla de
                la hoja «Tiempo Picking» de la jefatura: cada tanda una vez y después sumadas, sin unir
                los ratos que se pisan. Se calculan desde Odoo con esa regla; no se leen de la hoja. Aquí
                esos ratos se unen, así que quien arma tandas en paralelo —chocolate y congelados— tiene
                en la hoja horas que no existen. Del 1 al 16/11 pasó en 6 de 30 cuentas; en las demás los
                dos números son iguales y no se muestra.</span></div>
              <div><b>COMO LA HOJA</b><span>En ámbar, debajo de las unidades y de las unidades por hora:
                las unidades con la regla de la misma hoja «Tiempo Picking», donde cada pack cerrado vale
                1. Se calculan desde Odoo con la lista de materiales de cada producto; no se leen de la
                hoja. Odoo cuenta cada unidad del pack, así que su número es varias veces el de la
                hoja.</span></div>
              <div><b>EL BONO DESDE ENERO</b><span>El bono nuevo (Productividad pickers · Respaldo) usa
                «Unidades hoja», que son las de «como la hoja», y «Horas reales», que son las horas de
                esta pantalla. No usa las de «Tiempo Picking».</span></div>
            </div>
          )}
          {telefono ? (
            <>
              <p className="pk-sub pk-tarjetas-orden">
                Por SKU por hora, la medida del ranking.
                {porNombre && conteo && (
                  <> Contra el período anterior:{' '}
                    {[
                      conteo.sube > 0 && <span key="s" style={{ color: '#15803D', fontWeight: 600 }}>▲{conteo.sube}</span>,
                      conteo.baja > 0 && <span key="b" style={{ color: '#B91C1C', fontWeight: 600 }}>▼{conteo.baja}</span>,
                      conteo.igual > 0 && <span key="i" style={{ color: '#64748B', fontWeight: 600 }}>={conteo.igual}</span>,
                    ].filter(Boolean).flatMap((x, i) => (i ? [' ', x] : [x]))}.
                  </>
                )}
                {pedirPedidos && ' Toca una persona para ver sus pedidos.'}
              </p>
              <TarjetasEstadisticas tabla={tabla} maxSku={maxSku} nombre={nombre}
                flecha={porNombre ? r => <Flecha t={porNombre.get(nombre(r))} /> : null}
                onAbrir={pedirPedidos ? r => setViendo({ nombre: nombre(r), apoyo: !!r.apoyo }) : undefined} />
              {vara}
            </>
          ) : (
          <div className="pk-dos stats ancho">
            <div className="pk-card tabla">
              <table className="pk-tabla" aria-label="Estadísticas por picker">
                <thead>
                  <tr>
                    {encabezado('name', 'PICKER', 'Responsable en Odoo y nombre configurado', false)}
                    {COLUMNAS.map(c => <Fragment key={c.key}>
                      {encabezado(c.key, c.label, c.hint, true, c.metrica ? 'metrica' : '')}</Fragment>)}
                    {porNombre && (
                      <th className="r" title="SKU por hora comparados con el período anterior, del mismo largo (si es de menos de una semana, los mismos días de la semana pasada; si es un mes desde el día 1, los mismos días del mes anterior). Menos de 5% de diferencia se considera igual.">
                        VS. PERÍODO ANTERIOR
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {tabla.conPuesto.map(({ fila: r, puesto }) => filaPicker(r, puesto))}
                  {tabla.sinPuesto.length > 0 && (
                    // Siguen a la vista: escondidas, el total de abajo no calzaría con las filas.
                    <tr className="pk-sep">
                      <td colSpan={COLUMNAS.length + (porNombre ? 2 : 1)}>
                        Con pocas operaciones · menos de {tabla.minOps} con hora de asignación, sin puesto
                      </td>
                    </tr>
                  )}
                  {tabla.sinPuesto.map(r => filaPicker(r, null))}
                  <tr className="tot">
                    <td>Total / promedio</td>
                    {COLUMNAS.map(c => (
                      <td key={c.key} className="pk-n">{c.total(t)}
                        {c.key === 'units' && t.unidadesHoja !== null && <span className="pk-plan">como la hoja {miles(t.unidadesHoja)}</span>}
                        {c.key === 'cph' && t.cphHoja !== null && t.cphHoja > 0 && <span className="pk-plan">como la hoja {miles(t.cphHoja)}</span>}
                      </td>
                    ))}
                    {porNombre && conteo && (
                      <td className="pk-n" style={{ fontWeight: 600 }}>
                        {conteo.sube > 0 && <span style={{ color: '#15803D' }}>▲{conteo.sube} </span>}
                        {conteo.baja > 0 && <span style={{ color: '#B91C1C' }}>▼{conteo.baja} </span>}
                        {conteo.igual > 0 && <span style={{ color: '#64748B' }}>={conteo.igual}</span>}
                      </td>
                    )}
                  </tr>
                </tbody>
              </table>
              {vara}
            </div>
          </div>
          )}
          {/* Mockup aprobado el 26/12/2026: una fila por tanda, con las dos fechas, para ver quién se
              olvidó de validar y cuántas veces sin que ese tiempo le ensucie la productividad. */}
          {filasNV.length > 0 && (
            <section className="pk-card pk-novalidadas" aria-labelledby="pk-nv-titulo">
              <span className="pk-ttl" id="pk-nv-titulo">No validadas a tiempo · {filasNV.length}</span>
              <p className="pk-sub">
                Tandas que quedaron abiertas más de 7 h. Sus SKU y unidades suman el día en que se validaron;
                su tiempo no cuenta en las horas ni en el ritmo.
              </p>
              <div className="pk-nv-scroll">
                <table className="pk-tabla" aria-label="Tandas no validadas a tiempo">
                  <thead>
                    <tr>
                      <th>PERSONA</th><th>CUENTA</th><th>ÁREA</th><th>TIENDA</th><th>ASIGNADA</th>
                      <th>VALIDADA</th><th className="r">ABIERTA</th><th>DE UN DÍA A OTRO</th><th className="r">SKU</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filasNV.map(f => (
                      <tr key={f.tanda}>
                        <td title={f.tanda}>{f.persona}</td>
                        <td>{f.cuenta}</td>
                        <td>{f.area}</td>
                        <td>{f.tienda}</td>
                        <td className="pk-nv-fecha">{f.asignada}</td>
                        <td className="pk-nv-fecha">{f.validada}</td>
                        <td className="pk-n">{f.abierta}</td>
                        <td>{f.noches > 0 ? <span className="pk-novalidada">{textoNoches(f.noches)}</span> : textoNoches(0)}</td>
                        <td className="pk-n">{miles(f.sku)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          </>
        )}
      </div>
      )}
      {montado && viendo && pedirPedidos && createPortal(
        <PedidosDePersona persona={viendo.nombre} apoyo={viendo.apoyo} area={delChip ? esp : 'todas'}
                          fila={rows.find(r => nombre(r) === viendo.nombre)} periodo={textoDelPeriodo(desde, hasta)}
                          pedir={pedirPedidos} onCerrar={() => setViendo(null)} />,
        document.body)}
    </main>
  );
}

/**
 * La variación de una persona contra el período anterior.
 *
 * Lleva flecha Y número Y palabra, no solo color: una de cada doce personas no distingue el rojo
 * del verde, y esta columna decide conversaciones sobre el desempeño de alguien. Con el texto
 * también funciona impresa en blanco y negro, que es como se mira en el CD.
 *
 * Cuando no se puede comparar, el `title` dice por qué. Un guion sin explicación hace pensar que
 * la pantalla está rota.
 */
const ESTILO_TENDENCIA: Record<Direccion, { signo: string; texto: string; color: string }> = {
  sube:         { signo: '▲', texto: 'sube',  color: '#15803D' },
  baja:         { signo: '▼', texto: 'baja',  color: '#B91C1C' },
  igual:        { signo: '=', texto: 'igual', color: '#64748B' },
  nuevo:        { signo: '·', texto: 'nuevo', color: '#1E40AF' },
  'sin-datos':  { signo: '—', texto: '',      color: '#5B6472' },
};

/** Lo mismo que dice `Flecha`, en texto, para el papel: «▲ +14,9%», «· nuevo», «—». */
function textoTendencia(t: Tendencia | undefined): string {
  if (!t) return '—';
  const e = ESTILO_TENDENCIA[t.direccion];
  if (t.delta === null) return `${e.signo} ${e.texto}`.trim();
  return `${e.signo} ${textoDelta(t.delta)}`;
}

function Flecha({ t }: { t: Tendencia | undefined }) {
  if (!t) return <span style={{ color: '#5B6472' }}>—</span>;

  const e = ESTILO_TENDENCIA[t.direccion];

  if (t.delta === null) {
    return (
      <span style={{ color: e.color }} title={t.motivo ?? 'sin datos para comparar'}>
        {e.signo} {e.texto}
      </span>
    );
  }
  // SKU por hora, igual que la columna por la que se ordena. Ver el encabezado de `tendencia.ts`.
  const antes = t.previo ? skuPorHora(t.previo) : 0, ahora = t.actual ? skuPorHora(t.actual) : 0;
  return (
    <span style={{ color: e.color, fontWeight: 600, whiteSpace: 'nowrap' }}
          title={`${antes} SKU por hora antes, ${ahora} ahora`}>
      {e.signo} {textoDelta(t.delta)}
    </span>
  );
}
