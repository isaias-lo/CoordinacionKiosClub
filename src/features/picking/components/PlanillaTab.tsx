'use client';

// La planilla de Picking: la hoja del día, en dos vistas.
//
// ── LA HOJA CAMBIA CON EL DÍA ─────────────────────────────────────────────────────────────────
//
// Hoy muestra las tiendas de hoy. El «hoy» es el día de CHILE y llega de la pantalla de Picking junto con
// las tiendas de ese día (31/12/2026): con el día UTC, que rueda cerca de las 20:00, la planilla habría
// saltado al día siguiente con el CD todavía abierto.
//
// ── POR QUÉ SE PIDEN VARIOS DÍAS A ODOO ───────────────────────────────────────────────────────
//
// Una tienda de apertura tiene sus movimientos fechados en otro día. `agruparConsultasPorDia` ya
// sabe qué día pide cada tienda; de ahí salen las fechas que se le piden a Odoo y el mapa
// `cod → día` con el que `movimientosDesdeOdoo` descarta lo que no corresponde.
//
// Imprimir usa el mismo patrón que `CalendarioColumnas.handlePrint`: se arma el HTML y se abre una
// ventana. Cada vista imprime en SU formato, porque el botón imprime la vista en la que estás. En la
// Planilla además se elige la hoja: Seco (Comida, Aseo y Hogar) o Chocolates, desde el 15/12/2026.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Download, Loader2, RotateCcw, Search, X, ClipboardCheck, ChevronDown, FileText, Clock, MoreHorizontal } from 'lucide-react';
import { useIsMobile } from '@/features/despacho/rutas/utils/useIsMobile';
import { AUTO_REFRESH_MS } from '../picking-types';
import { refreshCalendario } from '@/features/despacho/utils/useCalendario';
import { listaDeDiaPasado } from '../planilla/fotoDelCalendario';
import { diasAPedir, tiendasConCarga } from '../planilla/loDelDia';
import { diasPendientes, detallePendiente, ventanaAviso, type DiaPendiente } from '../planilla/diasPendientes';
import { agruparConsultasPorDia } from '@/features/despacho/shared/consultasPorDia';
import { armarPlanilla, SECCIONES, porAsignacion, type CeldaPlanilla, type MovimientoPlanilla, type Planilla, type SeccionPlanilla } from '../planilla/armarPlanilla';
import { avanceAsignacion, type AvanceAsignacion } from '../planilla/avanceAsignacion';
import { conCorrecciones } from '../planilla/conCorrecciones';
import { avisoDeNombres, conLoQueLlego, correccionesDe, crearTurnos, ESPERANDO_PERSONAS, estadoDeDiaPasado, fallaronLasPersonas,
         filasDe, loDeEseDia, motivoDeOdoo, personasPorLlegar, porQueFaltanTiendas, porQueNoRegistrar, type CargaDelDia,
         type EstadoTiendas, type LecturaDeNombres, type Respuesta, type TiendasDeUnDia } from '../planilla/cargaDelDia';
import { extrasDesdeOdoo, extrasConCorrecciones, DESTINOS_NO_TIENDA,
         type ExtraPlanilla, type ExtrasDelDia } from '../planilla/extrasPlanilla';
import { movimientosDesdeOdoo, type MovimientoOdoo } from '../planilla/desdeOdoo';
import { auditoresPorCelda, claveCelda, seAuditoSolo, type AuditorCelda }
  from '../planilla/auditores';
import { auditadas, auditadoDeOtrosDias, auditoriasPorCelda, conAuditadoCorregido, diaCorto, diaSiDistinto, filasDeCelda,
         type AuditadoDeOtroDia, type AuditoriaFila } from '../planilla/filasDeCelda';
import { auditoresDelBloque, bloquesPorTipo } from '../planilla/tipoMovimiento';
import { CLAVE_VER_HORAS, estadoCompacto, leerVerHoras, mapaDeTandasLargas, type MarcaCelda } from '../planilla/celdaCompacta';
import { marcaDeTarjeta, resumenDeAlertas } from '../planilla/tarjetaPlanilla';
import DetalleCeldaPlanilla, { type DetalleAbierto } from './DetalleCeldaPlanilla';
import { COLOR_ZONA, ZONAS, zonaPlanilla, type ZonaPlanilla } from '../planilla/zonaPlanilla';
import { contarPorZona, describirFiltro, filtrarExtras, filtrarMovimientos, filtrarPlanilla, sinFiltro,
         type FiltroPlanilla } from '../planilla/filtrarPlanilla';
import { textoBackorder, tituloBackorder } from '../planilla/backorders';
import { horaChile, duracionMinutos, formatearDuracion, lineaDeReloj, relojDe, type LineaReloj } from '../planilla/horasPlanilla';
import { ESTADOS_TIENDA, SIMBOLO_ESTADO, contarAuditorias, contarEstados, estadoDeTienda, estadoPorCod,
         textoEstado, type EstadoTienda } from '../planilla/estadoTienda';
import { csvVistaPlanilla, csvVistaDetalle, csvCongelados } from '../planilla/csvPlanilla';
import { filasConChocolates, htmlChocolates, htmlDetalle, htmlPlanilla, textoFechaLarga } from '../planilla/hojaImpresa';
import { alineacionDelMenu, type LadoDelMenu } from '../planilla/menuImprimir';
import { columnasFaltantes, filasReemplazadas, textoRespaldoListo, type EscritasPorPestana, type PestanaRespaldo }
  from '../seguimiento/respaldoProductividad';
import { extrasPorColumna, textoEtiquetaExtra, totalesDeExtras } from '../planilla/columnaExtra';
import { diaDeLaSemana, diaElegible, diaTrasCambiarHoy, moverDia } from '../planilla/elegirDia';
import type { Aviso, Escritura } from '../planilla/registroOlas';
import { claveDeTanda, claveDeTarjeta, conNombresDePicking, etiquetasPorTarjeta, lineaDelNombre, otrasTiendasPorPersona,
         paraContarTandas, quienDiceLaEtiqueta, tandasPorTarjeta, type FilaNombreDePicking } from '../planilla/nombreDePicking';
import { CuadroQuienLoHizo, type PedidoQuien } from './CuadroQuienLoHizo';
import VistaCongelados, { type ModoCongelados } from './VistaCongelados';
import { diaDeCongelados, filasDeCongelados, filtrarCongelados, sinMovimiento, type FilaCongelados } from '../planilla/congeladosDelDia';
import { fetchCalendarioCongelados } from '@/lib/calendarioCongeladosSync';
import { ReporteDelDia } from './ReporteDelDia';
import { usePersonasDisponibles } from '../ajustes/PersonasContext';
import type { Elegible } from '../ajustes/personasPicking';
import { CuadroAuditoria, type RespuestaAuditoria } from './CuadroAuditoria';
import { CuadroQuienAudito, type PedidoAuditor } from './CuadroQuienAudito';
import { auditaronEnElDia, celdasDeLaCuenta, conAuditoresCorregidos, type CorreccionAuditor }
  from '../planilla/correccionAuditor';
import { PRIMER_DIA_DEL_BOTON } from '../planilla/registroAuditoria';
import { resolvedorDeDuenos, seccionDeLado, type CambioDueno } from '../ajustes/duenosPorSeccion';
import { alertasDePicking, type AlertasDePicking, type SinTanda } from '../planilla/alertasDePicking';
import { aColacion, aplicarQuitados, claveQuitados, clavesViejas, devolver, leerQuitados, quitar, type Quitado } from '../planilla/quitarDelAviso';
import { celdasDelDestino, destinoDeSinTanda, destinoDeTandaLarga, hayQueSoltarElFiltro, type Destino } from '../planilla/irAlMovimiento';
import { AvisoDeshacer, BotonColacion, BotonQuitar, LineaEnColacion } from './QuitarDelAviso';
import { CerrarMes } from './CerrarMes';
import { NOMBRE_ESPECIALIDAD, type Especialidad } from '../seguimiento/especialidad';
import { fmtHoraChile } from '@/lib/fechaChile';

export interface PlanillaTabProps {
  /** El día de Chile, `YYYY-MM-DD`. Es el día de `cods`: la pantalla cambia los dos en el mismo paso. */
  hoy: string;
  /** Los códigos de las tiendas del día, en el orden del calendario. */
  cods: string[];
  /** `cod → día de sus movimientos en Odoo`, solo para las tiendas de apertura. */
  aperturas: ReadonlyMap<string, string>;
  /** Si `cods` ya es la lista de `hoy`. Sin ella no se registra, baja ni imprime. */
  estadoTiendas: EstadoTiendas;
  /** Volver a pedir el calendario de hoy, si no llegó. */
  onPedirTiendas: () => void;
}

type Vista = 'planilla' | 'detalle' | 'congelados';
/** Las tres vistas, en el orden de los botones. Congelados es la tercera desde el 30/12/2026 (`VistaCongelados.tsx`). */
const VISTAS: Vista[] = ['planilla', 'detalle', 'congelados'];
const ETIQUETA_VISTA: Record<Vista, string> = { planilla: 'Planilla', detalle: 'Detalle', congelados: 'Congelados' };
interface FichaTienda {
  codigo: string; sector_comuna?: string | null; tipo?: string | null; lat?: number | null;
  /** Para el buscador: escribir «peñalolen» encuentra 23PEÑ sin saberse el código. */
  nombre?: string | null;
}

/** Sin la lista de «Pickers y apoyos», los nombres de Picking salen tal como se escribieron. */
const SIN_PERSONAS: Elegible[] = [];
const SIN_DUENOS: CambioDueno[] = [];
/** Lo de un día que todavía no llegó. Constantes, para no crear un arreglo nuevo en cada render. */
const SIN_AUDITORIAS: MovimientoOdoo[] = [];
const SIN_GUARDADOS: CargaDelDia['guardados'] = [];
const SIN_NOMBRES: FilaNombreDePicking[] = [];
const SIN_FALLAS: LecturaDeNombres[] = [];

export function PlanillaTab({ hoy, cods: codsHoy, aperturas, estadoTiendas: estadoTiendasHoy, onPedirTiendas }: PlanillaTabProps) {
  // El día que se está mirando. Arranca SIEMPRE en hoy: abrir en otro día sería el peor
  // resultado posible, porque la pantalla se parece demasiado a la de hoy. Se mueve solo con
  // una acción explícita: el aviso de días sin registrar y, desde el 15/12/2026, el selector de
  // día de la barra (`elegirDia.ts`). La banda ámbar dice siempre cuando no es hoy.
  const [fecha, setFecha] = useState(hoy);
  const esHoy = fecha === hoy;
  /** Los días con trabajo que la hoja de olas no tiene, o tiene a medio llenar. */
  const [pendientes, setPendientes] = useState<DiaPendiente[]>([]);
  /** Las tiendas del día que se mira. Para hoy llegan de la pantalla; para un día pasado se
   *  arman del calendario de ese día de la semana, y llevan su fecha. Ver `codsDelDia` y `TiendasDeUnDia`. */
  const [codsOtroDia, setCodsOtroDia] = useState<TiendasDeUnDia | null>(null);
  // Memoizado, y no es decoración: el `?? []` crea un arreglo NUEVO en cada render, y con eso
  // `consultas` y `fechas` también cambian aunque digan lo mismo. El efecto que carga el día
  // depende de esa clave y se dispararía en bucle contra Odoo — el mismo problema que ya está
  // documentado unas líneas más abajo, en `claveFechas`.
  const VACIO = useMemo<string[]>(() => [], []);
  const cods = esHoy ? codsHoy : (loDeEseDia(codsOtroDia, fecha)?.cods ?? VACIO);
  const [vista, setVista]     = useState<Vista>('planilla');
  // «Horas» (27/12/2026): la línea de horas bajo cada nombre sale solo si se pide; sin ella, lo que está en
  // curso dice su tiempo en la misma línea. Se guarda en cada equipo. Ver `planilla/celdaCompacta.ts`.
  const [verHoras, setVerHoras] = useState(false);
  useEffect(() => {
    try { setVerHoras(leerVerHoras(localStorage.getItem(CLAVE_VER_HORAS))); } catch { /* sin almacenamiento: apagado */ }
  }, []);
  const cambiarVerHoras = useCallback(() => setVerHoras(v => {
    try { localStorage.setItem(CLAVE_VER_HORAS, v ? '0' : '1'); } catch { /* sin almacenamiento: vale para esta vez */ }
    return !v;
  }), []);
  // En el teléfono (27/12/2026): una tarjeta por tienda en vez de la tabla, una cabecera corta con lo demás en «⋯»,
  // y las alertas plegadas en una franja. Por ancho, con el corte del calendario (640 px): el notebook y una ventana
  // angosta del computador siguen con la tabla. Ver `planilla/tarjetaPlanilla.ts`.
  const telefono = useIsMobile(640);
  const [masAbierto, setMasAbierto] = useState(false);
  const [alertasAbiertas, setAlertasAbiertas] = useState(false);
  // Todo lo que es de UN día va junto y con su fecha (31/12/2026), y se lee solo si es del día que se mira:
  // al cambiar de día no queda nada del anterior a la vista, y el refresco de cada 3 minutos no la deja en
  // blanco. Ver `planilla/cargaDelDia.ts`.
  const [carga, setCarga] = useState<CargaDelDia | null>(null);
  const [turnosDelDia] = useState(crearTurnos);
  const [turnosAud] = useState(crearTurnos);
  const delDiaVisto = loDeEseDia(carga, fecha);
  const crudos = delDiaVisto?.movimientos ?? null;
  const error = delDiaVisto?.errorOdoo ?? null;
  const actualizado = delDiaVisto?.actualizado ?? null;
  const guardados = delDiaVisto?.guardados ?? SIN_GUARDADOS;
  // El nombre que se eligió en cada tarjeta de Picking ese día (tienda + cuenta). Manda sobre el
  // dueño de la cuenta, y una corrección hecha acá manda sobre él. Ver `nombreDePicking.ts`.
  const nombresPicking = delDiaVisto?.nombresPicking ?? SIN_NOMBRES;
  // Las auditorías van aparte de los movimientos: la consulta de la planilla las excluye en
  // Odoo —no son trabajo de picking— y acá solo sirven para poner el nombre de quien revisó.
  const auditorias = delDiaVisto?.auditorias ?? SIN_AUDITORIAS;
  const [nombres, setNombres] = useState<Record<string, string>>({});
  const [fichas, setFichas]   = useState<Record<string, FichaTienda>>({});
  const [verReporte, setVerReporte] = useState(false);
  const [cargando, setCargando]       = useState(false);
  const personasCtx = usePersonasDisponibles();
  const listaPersonas = personasCtx?.lista ?? SIN_PERSONAS;
  const historialDuenos = personasCtx?.duenos ?? SIN_DUENOS;
  // La lista de «Pickers y apoyos» la pide la pantalla de Picking; si falló, cada carga la vuelve a pedir.
  const fallaronPersonas = fallaronLasPersonas(personasCtx);
  const reintentarPersonasRef = useRef<() => void>(() => {});
  reintentarPersonasRef.current = () => { if (fallaronPersonas) void personasCtx?.recargar(); };
  const faltanPersonas = personasPorLlegar(personasCtx);
  // Lo mismo con el calendario de hoy, que también lo pide la pantalla de Picking.
  const pedirTiendasRef = useRef<() => void>(() => {});
  pedirTiendasRef.current = () => { if (estadoTiendasHoy === 'error') onPedirTiendas(); };
  // Los nombres que no llegaron: se avisa arriba de la hoja y no se puede registrar en olas hasta que lleguen.
  const fallasDelDia = delDiaVisto?.fallidas ?? SIN_FALLAS;
  const nombresFallidos = useMemo<LecturaDeNombres[]>(
    () => (fallaronPersonas ? [...fallasDelDia, 'personas'] : fallasDelDia), [fallasDelDia, fallaronPersonas]);
  // La celda a la que se le está eligiendo quién lo hizo. `null` = no hay cuadro abierto.
  const [eligiendo, setEligiendo] = useState<PedidoQuien | null>(null);
  // Pasó la medianoche con la pestaña abierta (31/12/2026). Se ajusta ANTES de dibujar y no en un efecto:
  // con un efecto habría una pasada con el día nuevo y la fecha de ayer, y esa pasada le pedía ayer a Odoo.
  // El cuadro «¿Quién lo hizo?» se cierra solo si el día que se mira cambia: sus tandas salen de esa hoja.
  const [hoyVisto, setHoyVisto] = useState(hoy);
  if (hoyVisto !== hoy) {
    setHoyVisto(hoy);
    const nueva = diaTrasCambiarHoy(fecha, hoyVisto, hoy);
    setFecha(nueva);
    setEligiendo(e => loDeEseDia(e, nueva));
  }
  // «¿Quién auditó?»: las correcciones del auditor hechas en la Planilla y el cuadro abierto.
  const [correccionesAud, setCorreccionesAud] = useState<CorreccionAuditor[]>([]);
  const [pidiendoAuditor, setPidiendoAuditor] = useState<PedidoAuditor | null>(null);
  // El registro en «Abastecimiento por Olas». `null` = el cuadro está cerrado.
  const [registro, setRegistro] = useState<RespuestaOlas | null>(null);
  // La copia del día a «Productividad pickers · Respaldo», que va justo después de registrar en olas.
  const [respaldo, setRespaldo] = useState<EstadoRespaldo | null>(null);
  const [consultandoOlas, setConsultandoOlas] = useState(false);
  // El registro en «Auditorias_KIOSCLUB». `abiertoAud` separado de la respuesta: el cuadro se abre
  // al toque, con el rango, y la respuesta llega después. `audRevisado` es el rango de la última
  // vista previa: si el rango cambió, confirmar queda bloqueado hasta revisar otra vez.
  const [abiertoAud, setAbiertoAud] = useState(false);
  const [respAud, setRespAud] = useState<RespuestaAuditoria | null>(null);
  const [consultandoAud, setConsultandoAud] = useState(false);
  const [audDesde, setAudDesde] = useState(hoy);
  const [audHasta, setAudHasta] = useState(hoy);
  const [audRevisado, setAudRevisado] = useState('');
  // Cambiar también los auditores corregidos sobre celdas que ya tenían otro nombre. Arranca
  // apagado cada vez: es un permiso explícito, no una preferencia.
  const [audReemplazar, setAudReemplazar] = useState(false);
  // El buscador y las zonas elegidas. `zonas` vacío = todas (ver `filtrarPlanilla`).
  const [texto, setTexto] = useState('');
  const [zonas, setZonas] = useState<ReadonlySet<ZonaPlanilla>>(() => new Set());
  // En qué va cada tienda: lista, en curso, sin empezar. Vacío = todas (ver `estadoTienda.ts`).
  const [estados, setEstados] = useState<ReadonlySet<EstadoTienda>>(() => new Set());
  // El cuadro va por PORTAL a document.body. Sin eso queda DENTRO de la pestaña, y el AppShell
  // tiene `overflow: hidden` y un `transform`: un transform en un ancestro rompe el
  // `position: fixed` —el elemento se posiciona contra ese ancestro, no contra la ventana— así
  // que el cuadro se abría recortado y no se veía. Es el mismo motivo por el que PickingScreen
  // portea sus etiquetas de impresión; su comentario lo dice.
  const [montado, setMontado] = useState(false);
  useEffect(() => { setMontado(true); }, []);

  // ── EL RELOJ DEL CONTADOR ──────────────────────────────────────────────────────────────────
  //
  // Uno solo para toda la hoja, no uno por celda: con 29 tiendas × 4 secciones serían más de cien
  // intervalos corriendo a la vez y cada uno redibujando su rama.
  //
  // Arranca en `null` y se llena en el primer efecto, igual que `montado`: `new Date()` en el
  // render inicial daría un valor distinto en el servidor y en el navegador, que es exactamente
  // el aviso de hidratación que ya arrastra esta pantalla por otro lado.
  //
  // Cada 30 s y no cada segundo: el contador se muestra en minutos, así que un tick por segundo
  // redibujaría 59 veces de más para mostrar lo mismo.
  const [ahora, setAhora] = useState<Date | null>(null);
  useEffect(() => {
    setAhora(new Date());
    const id = setInterval(() => setAhora(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  // Qué día pide cada tienda: hoy, salvo las aperturas.
  const consultas = useMemo(
    () => agruparConsultasPorDia(cods, aperturas, fecha),
    [cods, aperturas, fecha]);

  const diaPorTienda = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of consultas) for (const cod of c.cods) m.set(cod, c.dia);
    return m;
  }, [consultas]);

  // El día que se mira va SIEMPRE, aunque ninguna tienda lo pida: con la lista vacía —un viernes pasado con el
  // calendario de la semana del feriado— no se pedía nada y el día salía en blanco. Ver `planilla/loDelDia.ts`.
  const fechas = useMemo(() => diasAPedir(consultas, fecha), [consultas, fecha]);
  // El efecto depende de un TEXTO, no del arreglo. `cods` llega como un arreglo nuevo en cada
  // render de la pantalla, así que `consultas` y `fechas` también son nuevos aunque digan lo
  // mismo: con `fechas` en las dependencias el efecto se dispara en bucle y le pega a Odoo sin
  // parar. La clave cambia solo cuando cambian los días de verdad.
  const claveFechas = fechas.join(',');

  // La carga es una función aparte para poder repetirla: la hoja se mira todo el día y los
  // movimientos se van asignando y validando mientras tanto. Sin esto, una celda que ya tiene
  // picker seguía diciendo «sin asignar» hasta recargar la página entera.
  // Las correcciones del auditor de los días que muestra la Planilla. Aparte de `cargar` para poder
  // releerlas solas después de guardar una, sin volver a pedirle el día entero a Odoo. Si fallan,
  // la Planilla sigue con lo que dice Odoo.
  const cargarCorreccionesAud = useCallback(async () => {
    if (!claveFechas) return;
    const dias = claveFechas.split(',').sort();
    const esLaUltima = turnosAud();
    try {
      const r = await fetch(`/api/planilla-auditor?desde=${dias[0]}&hasta=${dias[dias.length - 1]}`);
      const j = await r.json().catch(() => null) as { ok?: boolean; correcciones?: CorreccionAuditor[] } | null;
      if (j?.ok && esLaUltima()) setCorreccionesAud(j.correcciones ?? []);
    } catch { /* sin correcciones: queda lo de Odoo */ }
  }, [claveFechas, turnosAud]);

  const cargar = useCallback(async () => {
    if (!claveFechas) return;
    void cargarCorreccionesAud();
    reintentarPersonasRef.current();
    pedirTiendasRef.current();
    const fechas = claveFechas.split(',');
    // Solo la última carga pedida toca la pantalla (31/12/2026): acá había un `const vivo = true`, que no
    // descartaba nada, y una respuesta lenta de ayer pisaba lo de hoy. Ver `planilla/cargaDelDia.ts`.
    const esLaUltima = turnosDelDia();
    setCargando(true);
    // Cada lectura falla por su lado: una sola sin red no puede botar las demás ni hacerse pasar por Odoo.
    const pedir = async (url: string, init?: RequestInit): Promise<Respuesta> => {
      try {
        const r = await fetch(url, init);
        return { ok: r.ok, status: r.status, json: await r.json().catch(() => null) };
      } catch { return null; }
    };
    const aOdoo = (action: string) => pedir('/api/odoo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, fechas }),
    });
    const [rOdoo, rNombres, rTiendas, rCorr, rAud, rPicking] = await Promise.all([
      aOdoo('planilla_dia'),
      pedir('/api/picker-canonical-names'),
      pedir('/api/tiendas'),
      pedir(`/api/planilla-picker?fecha=${fecha}`),
      aOdoo('auditorias_dia'),
      // Los nombres de las tarjetas y los de cada tanda (`planilla/nombrePorTanda.ts`).
      pedir(`/api/picking-session-state?date=${fecha}&nombres=1`),
    ]);
    if (!esLaUltima()) return;

    // Los dueños de las cuentas y el catálogo (`sector_comuna`, `tipo` y `lat` para la zona) no son de un
    // día: si no llegan, queda lo último que llegó.
    const duenos = filasDe<{ key?: string; display_name?: string | null }>(rNombres, 'data');
    if (duenos) {
      const mapa: Record<string, string> = {};
      for (const r of duenos) if (r?.key) mapa[String(r.key)] = String(r.display_name ?? '');
      setNombres(mapa);
    }
    const tiendas = filasDe<FichaTienda>(rTiendas, 'tiendas');
    if (tiendas) {
      const porCod: Record<string, FichaTienda> = {};
      for (const t of tiendas) if (t?.codigo) porCod[String(t.codigo)] = t;
      setFichas(porCod);
    }

    // Lo del día. Lo que falla no se vacía: queda lo último bueno de ESE día, y los nombres que faltaron
    // se avisan y no dejan registrar.
    const movimientos = rOdoo?.json?.ok === true ? (filasDe<MovimientoOdoo>(rOdoo, 'movimientos') ?? []) : null;
    const ahoraMismo = new Date();
    setCarga(previa => conLoQueLlego(previa, fecha, {
      movimientos,
      errorOdoo: movimientos ? null : motivoDeOdoo(rOdoo),
      auditorias: filasDe<MovimientoOdoo>(rAud, 'auditorias'),
      guardados: correccionesDe(rCorr),
      nombresPicking: filasDe<FilaNombreDePicking>(rPicking, 'data'),
      llegaronDuenos: !!duenos,
    }, ahoraMismo));
    setCargando(false);
  }, [claveFechas, fecha, cargarCorreccionesAud, turnosDelDia]);

  // Primera carga, y después cada 3 minutos — la MISMA cadencia que ya usa el resto de Picking
  // (`AUTO_REFRESH_MS`). No le agrega carga a Odoo: `getDayPickings` tiene caché de 30 s y dedup
  // en vuelo, así que varias pestañas abiertas comparten la misma consulta.
  //
  // Solo con la pestaña a la vista: refrescar contra Odoo una pantalla que nadie mira es gasto.
  useEffect(() => {
    void cargar();
    const id = setInterval(() => {
      if (document.visibilityState !== 'hidden') void cargar();
    }, AUTO_REFRESH_MS);
    const alVolver = () => { if (document.visibilityState === 'visible') void cargar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', alVolver); };
  }, [cargar]);

  // ── Días que quedaron sin registrar ───────────────────────────────────────────────────────
  //
  // Se barren los últimos 12 días: cubre dos semanas de trabajo y alcanza para que un olvido de
  // un lunes se vea el lunes siguiente. Mirar más atrás no sirve — un día de hace un mes ya no
  // se registra, se arregla a mano.
  //
  // Son dos preguntas en paralelo: qué días TUVO trabajo (Odoo) y qué tiene la hoja de cada uno.
  // El cruce lo hace `diasPendientes`, que es puro y está testeado contra los días reales.
  const buscarPendientes = useCallback(async () => {
    const { desde, hasta } = ventanaAviso(hoy);
    try {
      // En dos pasos y no en paralelo a propósito: a la hoja se le pregunta por las fechas que
      // Odoo acaba de decir que tuvieron trabajo, no por un rango. Así se lee una sola vez y no
      // se pregunta por días que nunca existieron.
      const rOdoo = await fetch('/api/odoo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dias_con_trabajo', dateFrom: desde, dateTo: hasta }),
      }).then(r => r.json()).catch(() => null);

      const conTrabajo = (rOdoo?.dias ?? []) as { fecha: string; movimientos: number; tiendas: number }[];
      if (conTrabajo.length === 0) { setPendientes([]); return; }

      const fechas = conTrabajo.map(d => d.fecha).join(',');
      const jHoja = await fetch(`/api/planilla-olas?resumen=${encodeURIComponent(fechas)}`)
        .then(r => r.json()).catch(() => null);
      setPendientes(diasPendientes(conTrabajo, jHoja?.dias ?? [], hoy));
    } catch {
      // Un fallo acá no puede romper la pantalla: el aviso es un extra, no el contenido.
      setPendientes([]);
    }
  }, [hoy]);
  useEffect(() => { void buscarPendientes(); }, [buscarPendientes]);

  // Las tiendas que trabajaron el día que se mira, de los movimientos CRUDOS de Odoo: antes del filtro por la
  // lista, que es justo el que las dejaba afuera. Una tienda es una del catálogo, con la misma regla que los
  // extras de más abajo. Ver `planilla/loDelDia.ts`.
  const cargaDelDia = useMemo(() => {
    const catalogo = new Set(Object.keys(fichas));
    const esTienda = (cod: string) => (catalogo.size > 0 ? catalogo.has(cod) : !DESTINOS_NO_TIENDA.has(cod));
    return tiendasConCarga(crudos, fecha, esTienda);
  }, [crudos, fecha, fichas]);
  // Un TEXTO para el efecto de abajo: el arreglo es nuevo en cada carga aunque diga lo mismo.
  const claveCarga = cargaDelDia.join(',');

  // Las tiendas de un día pasado: del calendario de ESE día de la semana, más las que tuvieron
  // carga y no estaban (las de adelanto). Ver `codsDelDia`.
  //
  // Hasta el 30/12/2026 esto recibía `movimientos`, que ya venían filtrados por esta misma lista —y eran los del
  // día que se miraba antes—, así que las de adelanto nunca llegaban, y con el calendario vacío no había nada
  // que pedirle a Odoo. Ahora corre otra vez cuando cambian las tiendas con carga, que es un texto ordenado: en
  // un día pasado eso pasa una vez, al llegar la respuesta, y no reordena la lista mientras se mira, porque las
  // del calendario van en su orden y las demás al final en orden alfabético.
  //
  // Desde el 30/12/2026 primero va la FOTO de ese día (`calendario_dia`): la lista que armó Picking ese día, tal
  // cual. Solo sin foto —los días de antes— vale la regla de arriba. Ver `planilla/fotoDelCalendario.ts`.
  const [fotoDia, setFotoDia] = useState<{ fecha: string; seco: string[] | null; congelados: string[] | null } | null>(null);
  useEffect(() => {
    if (esHoy) return;
    let vivo = true;
    fetch(`/api/calendario-dia?fecha=${fecha}`)
      .then(r => r.json())
      .then((j: { ok?: boolean; seco?: unknown; congelados?: unknown } | null) => {
        if (!vivo) return;
        const lista = (x: unknown) => (j?.ok && Array.isArray(x) ? x.map(String) : null);
        setFotoDia({ fecha, seco: lista(j?.seco), congelados: lista(j?.congelados) });
      })
      // Sin foto legible, la regla de antes: no se deja la Planilla esperando.
      .catch(() => { if (vivo) setFotoDia({ fecha, seco: null, congelados: null }); });
    return () => { vivo = false; };
  }, [esHoy, fecha]);
  const fotoListaDelDia = !esHoy && fotoDia?.fecha === fecha;
  const fotoSeco = fotoListaDelDia ? fotoDia.seco : null;
  useEffect(() => {
    if (esHoy) { setCodsOtroDia(null); return; }
    // Hasta saber si hay foto: así la lista no cambia de forma después de dibujarse.
    if (!fotoListaDelDia) return;
    let vivo = true;
    const carga = claveCarga ? claveCarga.split(',') : [];
    const poner = (cal: unknown) => {
      if (!vivo) return;
      setCodsOtroDia({ fecha, carga: fotoSeco ? null : claveCarga, cods: listaDeDiaPasado(fotoSeco, cal as never, fecha, carga) });
    };
    refreshCalendario().then(poner).catch(() => poner(null));
    return () => { vivo = false; };
  }, [esHoy, fecha, claveCarga, fotoListaDelDia, fotoSeco]);
  const estadoTiendas = esHoy ? estadoTiendasHoy : estadoDeDiaPasado(codsOtroDia, fecha, claveCarga);

  const tiendas = useMemo(
    () => cods.map(cod => {
      const f = fichas[cod];
      return { cod, zona: zonaPlanilla({ sector: f?.sector_comuna, lat: f?.lat, tipo: f?.tipo }) as ZonaPlanilla };
    }),
    [cods, fichas]);

  const zonaPorCod = useMemo(
    () => new Map(tiendas.map(t => [t.cod, t.zona])),
    [tiendas]);

  const nombrePorCod = useMemo(() => {
    const m = new Map<string, string>();
    for (const [cod, ficha] of Object.entries(fichas)) {
      if (ficha.nombre) m.set(cod, String(ficha.nombre));
    }
    return m;
  }, [fichas]);

  const etiquetas = useMemo(() => etiquetasPorTarjeta(nombresPicking), [nombresPicking]);

  // Quién armaba SECO con cada cuenta cada día, con su «vale desde»: la Planilla es solo de Seco.
  // Sin cuentas configuradas por sección es el dueño de siempre (`nombres`). Ver
  // `ajustes/duenosPorSeccion.ts`.
  const duenoDeSecoEnDia = useMemo(() => {
    const r = resolvedorDeDuenos(historialDuenos, nombres);
    return (cuenta: string, dia: string) => r(cuenta, 'seco', dia).persona;
  }, [historialDuenos, nombres]);

  // Las dos alertas de hoy (decididas el 24/12/2026, aprobadas el 26/12): una tanda abierta más de
  // 2 h 30 y una cuenta sin tanda más de 15 minutos. Salen de los CRUDOS y no de `movimientos`: la
  // Planilla dibuja solo Seco y la alerta es de las tres áreas. Ver `planilla/alertasDePicking.ts`.
  const alertas = useMemo(
    () => (esHoy && ahora && crudos ? alertasDePicking(crudos, ahora) : null),
    [esHoy, ahora, crudos]);
  // Las mismas tandas de la franja, para pintar en rojo su celda (27/12/2026).
  const largas = useMemo(() => mapaDeTandasLargas(alertas?.tandasLargas), [alertas]);
  // Quién tiene esa cuenta en el área de la alerta, con su «vale desde»: «Josué Suazo (Pickers 8)».
  const personaEnAlerta = useMemo(() => {
    const r = resolvedorDeDuenos(historialDuenos, nombres);
    return (cuenta: string, esp: Especialidad) => r(cuenta, seccionDeLado(esp === 'congelados'), fecha).persona || cuenta;
  }, [historialDuenos, nombres, fecha]);

  // ── CONGELADOS (30/12/2026) ──────────────────────────────────────────────────────────────────
  // La tercera vista: lo que se movió de Congelados ese día, de los mismos crudos de Odoo que ya llegan —sin
  // consultas de más—, y las unidades como la hoja, que se piden aparte y solo con esta vista abierta. La vista de
  // siempre no cambia. Ver `planilla/congeladosDelDia.ts` y `VistaCongelados.tsx`.
  const [modoCong, setModoCong] = useState<ModoCongelados>('tienda');
  const [unidadesCong, setUnidadesCong] = useState<{ fecha: string; porRef: Map<string, number> | null } | null>(null);
  const [calCong, setCalCong] = useState<{ fecha: string; cods: string[] } | null>(null);
  const verCongelados = vista === 'congelados';
  // Quién: el nombre elegido para SU tanda en Picking y, si no hay, la dueña de la cuenta en Congelados ese día. No
  // el nombre de la tarjeta: la misma cuenta puede tener tarjeta de Seco en esa tienda, y ese nombre es el de Seco
  // (ver `palletsDelCambio` en `nombrePorTanda.ts`).
  const personaCongelados = useMemo(() => {
    const r = resolvedorDeDuenos(historialDuenos, nombres);
    return (cuenta: string, tanda: string | null, cod: string) => {
      const elegida = tanda ? etiquetas.get(claveDeTanda(cod, cuenta, tanda)) : undefined;
      const quien = elegida ? quienDiceLaEtiqueta(elegida.etiqueta, listaPersonas) : null;
      return quien?.persona || r(cuenta, seccionDeLado(true), fecha).persona || cuenta;
    };
  }, [historialDuenos, nombres, etiquetas, listaPersonas, fecha]);
  // Hoy, el calendario de Congelados marca «fuera del calendario» y «sin movimiento». Un día pasado, solo si tiene
  // foto (`calendario_dia`, desde el 30/12/2026): el calendario guarda solo el vigente.
  useEffect(() => {
    if (!verCongelados || !esHoy) return;
    let vivo = true;
    fetchCalendarioCongelados().then(cal => {
      if (!vivo) return;
      const clave = diaDeCongelados(fecha);
      const d = clave ? cal[clave] : undefined;
      setCalCong({ fecha, cods: d ? [...(d.fal ?? []), ...(d.costa ?? []), ...(d.rm ?? [])] : [] });
    }).catch(() => { if (vivo) setCalCong(null); });
    return () => { vivo = false; };
  }, [verCongelados, esHoy, fecha]);
  // Las unidades como la hoja, con cada recarga del día (`actualizado`) mientras se mira. Si falla, se queda lo que
  // había de ese mismo día; de otro día no.
  useEffect(() => {
    if (!verCongelados) return;
    let vivo = true;
    fetch('/api/odoo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'congelados_unidades', fechas: [fecha] }),
    })
      .then(r => r.json())
      .then((j: { ok?: boolean; unidades?: Record<string, number> } | null) => {
        if (!vivo) return;
        if (!j?.ok) throw new Error('sin unidades');
        setUnidadesCong({ fecha, porRef: new Map(Object.entries(j.unidades ?? {}).map(([k, v]) => [k, Number(v)])) });
      })
      .catch(() => {
        if (vivo) setUnidadesCong(prev => (prev?.fecha === fecha && prev.porRef ? prev : { fecha, porRef: null }));
      });
    return () => { vivo = false; };
  }, [verCongelados, fecha, actualizado]);
  const estadoUnidadesCong: 'cargando' | 'listas' | 'error' =
    unidadesCong?.fecha !== fecha ? 'cargando' : unidadesCong.porRef ? 'listas' : 'error';
  const calCongDelDia = esHoy
    ? (calCong?.fecha === fecha ? calCong.cods : null)
    : (fotoListaDelDia ? fotoDia.congelados : null);
  // Si la tanda tiene un nombre elegido (en Picking o tocando el nombre en esta vista): si no, es la dueña.
  const elegidoCongelados = useCallback((cuenta: string, tanda: string | null, cod: string) =>
    !!tanda && !!etiquetas.get(claveDeTanda(cod, cuenta, tanda))?.etiqueta, [etiquetas]);
  const filasCong = useMemo(() => filasDeCongelados(crudos, fecha, {
    persona: personaCongelados, elegido: elegidoCongelados,
    unidades: unidadesCong?.fecha === fecha ? unidadesCong.porRef : null,
    calendario: calCongDelDia,
  }), [crudos, fecha, personaCongelados, elegidoCongelados, unidadesCong, calCongDelDia]);
  const filasCongVistas = useMemo(() => filtrarCongelados(filasCong, texto), [filasCong, texto]);
  const sinMovCong = useMemo(() => sinMovimiento(calCongDelDia, filasCong), [calCongDelDia, filasCong]);
  const quienEnAlerta = useMemo(() => (cuenta: string, esp: Especialidad) => {
    const persona = personaEnAlerta(cuenta, esp);
    return persona.toLowerCase() !== cuenta.toLowerCase() ? `${persona} (${cuenta})` : cuenta;
  }, [personaEnAlerta]);

  // ── «Colación» o × en el aviso «sin tanda» (28/12/2026) ────────────────────────────────────
  //
  // La × lo saca del aviso en ESTE equipo sin dejarlo en ninguna lista (con «Deshacer» unos segundos); «Colación» lo
  // pasa a «En colación», que vuelve a avisar si en una hora no tomó una tanda. Las dos se olvidan si valida algo
  // nuevo, y al día siguiente se parte de cero. Sin Supabase: el coordinador eligió lo más simple, que el aviso no
  // incomode. Se guarda en el navegador; si no se puede, dura mientras la pantalla siga abierta. Ver
  // `planilla/quitarDelAviso.ts`.
  //
  // Va con `hoy` y no con `fecha`: el aviso es solo de hoy, y limpiar «los otros días» mirando un día pasado
  // borraría lo de hoy.
  const [quitados, setQuitados] = useState<Quitado[]>([]);
  useEffect(() => {
    try {
      setQuitados(leerQuitados(localStorage.getItem(claveQuitados(hoy))));
      for (const k of clavesViejas(Object.keys(localStorage), hoy)) localStorage.removeItem(k);
    } catch { setQuitados([]); }
  }, [hoy]);
  const guardarQuitados = useCallback((lista: Quitado[]) => {
    setQuitados(lista);
    try { localStorage.setItem(claveQuitados(hoy), JSON.stringify(lista)); } catch { /* sin almacenamiento: dura la sesión */ }
  }, [hoy]);
  const conQuitados = useMemo(
    () => (alertas && ahora ? aplicarQuitados(alertas, quitados, ahora.getTime()) : null),
    [alertas, quitados, ahora]);
  /** Lo último que se quitó con la ×, para el «Deshacer» de unos segundos: es lo único que queda de la ×. */
  const [deshacer, setDeshacer] = useState<{ cuenta: string; persona: string } | null>(null);
  useEffect(() => {
    if (!deshacer) return;
    const t = window.setTimeout(() => setDeshacer(null), 8000);
    return () => window.clearTimeout(t);
  }, [deshacer]);
  const quitarDelAviso = useCallback((s: SinTanda) => {
    guardarQuitados(quitar(quitados, s, Date.now()));
    setDeshacer({ cuenta: s.cuenta, persona: quienEnAlerta(s.cuenta, s.especialidad) });
  }, [quitados, guardarQuitados, quienEnAlerta]);
  const marcarColacion = useCallback((s: SinTanda) => guardarQuitados(aColacion(quitados, s, Date.now())),
    [quitados, guardarQuitados]);
  const volverAAvisar = useCallback((cuenta: string) => guardarQuitados(devolver(quitados, cuenta)), [quitados, guardarQuitados]);
  const deshacerQuitar = useCallback(() => {
    if (deshacer) guardarQuitados(devolver(quitados, deshacer.cuenta));
    setDeshacer(null);
  }, [deshacer, quitados, guardarQuitados]);

  // Lo de Odoo con las correcciones de la Planilla, todavía sin el nombre de Picking.
  const movimientosBase: MovimientoPlanilla[] = useMemo(() => {
    if (!crudos) return [];
    const vivos = movimientosDesdeOdoo(crudos, nombres, diaPorTienda, duenoDeSecoEnDia);
    // `conCorrecciones` necesita la referencia de Odoo para cruzar: las que no la tienen no se
    // pueden corregir y pasan tal cual.
    const conRef = vivos.filter((m): m is MovimientoPlanilla & { ref: string } => !!m.ref);
    const sinRef = vivos.filter(m => !m.ref);
    return [...conCorrecciones(conRef, guardados), ...sinRef];
  }, [crudos, nombres, diaPorTienda, guardados, duenoDeSecoEnDia]);

  // Agregados, Extra y Solicitudes: se ven acá y NO van a la hoja de olas, que se arma solo con
  // `movimientos`. Una tienda es una del catálogo; si el catálogo no cargó, todo menos los destinos
  // que se sabe que no son tiendas. Ver `extrasPlanilla.ts`.
  const extrasBase: ExtrasDelDia = useMemo(() => {
    if (!crudos) return { porTienda: new Map(), fueraDelDia: [] };
    const catalogo = new Set(Object.keys(fichas));
    const esTienda = (cod: string) => (catalogo.size > 0 ? catalogo.has(cod) : !DESTINOS_NO_TIENDA.has(cod));
    return extrasConCorrecciones(extrasDesdeOdoo(crudos, nombres, diaPorTienda, fecha, esTienda, duenoDeSecoEnDia), guardados);
  }, [crudos, nombres, diaPorTienda, fecha, fichas, guardados, duenoDeSecoEnDia]);

  // Las tandas de cada tienda + cuenta del día, de los movimientos Y de los extras. Una cuenta con
  // más de una en la tienda lleva el nombre por tanda: ver `planilla/nombrePorTanda.ts`.
  const tandasDelDia = useMemo(
    () => tandasPorTarjeta(paraContarTandas(movimientosBase,
      [...[...extrasBase.porTienda.values()].flat(), ...extrasBase.fueraDelDia])),
    [movimientosBase, extrasBase]);

  // El nombre de Picking va DESPUÉS de las correcciones y las respeta: ver `nombreDePicking.ts`.
  const movimientos: MovimientoPlanilla[] = useMemo(
    () => conNombresDePicking(movimientosBase, etiquetas, listaPersonas, tandasDelDia),
    [movimientosBase, etiquetas, listaPersonas, tandasDelDia]);

  const extras: ExtrasDelDia = useMemo(() => ({
    porTienda: new Map([...extrasBase.porTienda].map(([cod, xs]) =>
      [cod, conNombresDePicking(xs, etiquetas, listaPersonas, tandasDelDia)])),
    fueraDelDia: conNombresDePicking(extrasBase.fueraDelDia, etiquetas, listaPersonas, tandasDelDia),
  }), [extrasBase, etiquetas, listaPersonas, tandasDelDia]);

  // Quién auditó cada celda. Se empareja por tienda, sección y FECHA DEL ORIGEN: una auditoría
  // se cierra cuando se cierra, y la del 17 puede quedar registrada el 18. Ver `auditores.ts`.
  const auditoresOdoo = useMemo(
    () => auditoresPorCelda(auditorias, nombres, diaPorTienda),
    [auditorias, nombres, diaPorTienda]);
  // Con lo corregido en «¿Quién auditó?» encima. Es ESTE mapa el que va a la tabla y a la hoja
  // impresa: la corrección tiene que verse en los dos lados igual.
  const auditores = useMemo(
    () => conAuditoresCorregidos(auditoresOdoo, correccionesAud, cod => diaPorTienda.get(cod) ?? fecha),
    [auditoresOdoo, correccionesAud, diaPorTienda, fecha]);
  // Cada auditoría por separado, con lo corregido encima: en la tabla va en la fila de SU movimiento
  // (`filasDeCelda`, sección 8 del mockup). `auditores`, juntado por cuenta, sigue siendo el de la
  // hoja impresa, los contadores y «¿Quién auditó?».
  const auditoriasCelda = useMemo(
    () => conAuditoresCorregidos(auditoriasPorCelda(auditorias, nombres, diaPorTienda), correccionesAud,
                                 cod => diaPorTienda.get(cod) ?? fecha),
    [auditorias, nombres, diaPorTienda, correccionesAud, fecha]);
  // Lo auditado el día de la hoja sobre movimientos de otro día: la franja del final.
  const auditadoOtroDia = useMemo(
    () => conAuditadoCorregido(auditadoDeOtrosDias(auditorias, nombres, fecha, diaPorTienda), correccionesAud),
    [auditorias, nombres, fecha, diaPorTienda, correccionesAud]);
  const diaDe = useCallback((cod: string) => diaPorTienda.get(cod) ?? fecha, [diaPorTienda, fecha]);

  const abrirAuditor = useCallback((cod: string, seccion: SeccionPlanilla, a: AuditorCelda) => {
    const dia = diaPorTienda.get(cod) ?? fecha;
    // «También en las otras»: las celdas de esa cuenta en el MISMO día. Una apertura puede tener
    // otro día, y la corrección se guarda con uno solo.
    const otras = celdasDeLaCuenta(auditores, a.cuenta)
      .filter(c => !(c.cod === cod && c.seccion === seccion) && (diaPorTienda.get(c.cod) ?? fecha) === dia);
    setPidiendoAuditor({
      fecha: dia, cod, seccion, cuenta: a.cuenta, hora: a.hora,
      dueno: a.nombreOdoo ?? a.nombre, actual: a.nombre, corregido: !!a.corregido, otras,
    });
  }, [auditores, diaPorTienda, fecha]);
  const auditaronHoy = useMemo(() => auditaronEnElDia(auditores), [auditores]);
  const todasLasPersonas = useMemo(
    () => [...listaPersonas.map(p => p.nombre), ...Object.values(nombres)].filter(n => n.trim()),
    [listaPersonas, nombres]);

  const planillaCompleta = useMemo(() => armarPlanilla(movimientos, tiendas), [movimientos, tiendas]);

  const filtro: FiltroPlanilla = useMemo(() => ({ texto, zonas, estados }), [texto, zonas, estados]);
  const filtrando = !sinFiltro(filtro);

  const planilla = useMemo(
    () => filtrarPlanilla(planillaCompleta, filtro, nombrePorCod, extras.porTienda),
    [planillaCompleta, filtro, nombrePorCod, extras]);
  // Con un tipo escrito en el buscador (19/12/2026), la tabla muestra solo los agregados de ese tipo.
  // `extras` sin filtrar sigue siendo el de los conteos y el respaldo.
  const extrasVisibles = useMemo(() => filtrarExtras(extras, filtro), [extras, filtro]);

  // Las pastillas cuentan sobre la hoja COMPLETA. Si contaran sobre la filtrada, al elegir Ruta
  // Norte las otras cuatro dirían 0 y no habría forma de volver a ellas.
  const porZona = useMemo(() => contarPorZona(planillaCompleta), [planillaCompleta]);
  // Lo mismo para el estado de cada tienda y las auditorías: el día entero, no lo filtrado.
  const porEstado = useMemo(() => contarEstados(planillaCompleta), [planillaCompleta]);
  const estadoDeCod = useMemo(() => estadoPorCod(planillaCompleta), [planillaCompleta]);
  const deAuditorias = useMemo(() => contarAuditorias(auditores), [auditores]);
  const limpiar = useCallback(() => { setTexto(''); setZonas(new Set()); setEstados(new Set()); }, []);

  // ── Del nombre al movimiento (28/12/2026) ─────────────────────────────────────────────────
  //
  // Tocar un nombre de los avisos corre la tabla hasta su celda y la hace latir: la de la tanda de 2 h 30, o el
  // último movimiento validado de quien está sin tanda. Si un filtro esconde la fila, se suelta (pasa a «Todas»); en
  // «Detalle», se vuelve a «Planilla». Las celdas llevan su tienda y su tanda en `data-pl-cod` y `data-pl-tanda`.
  // Ver `planilla/irAlMovimiento.ts`.
  const cajaRef = useRef<HTMLDivElement>(null);
  const [irA, setIrA] = useState<(Destino & { vez: number }) | null>(null);
  const irAlMovimiento = useCallback((d: Destino) => {
    // Congelados tiene su vista desde el 30/12/2026: su nombre lleva a la fila de su tanda, en «Por tienda».
    setVista(d.congelados ? 'congelados' : 'planilla');
    if (d.congelados) setModoCong('tienda');
    setIrA({ ...d, vez: Date.now() });
  }, []);
  useEffect(() => {
    if (!irA) return;
    if (irA.congelados) {
      // En Congelados solo filtra el buscador: si esconde la tanda, se limpia.
      if (texto.trim() && !filtrarCongelados(filasCong, texto).some(f => f.tanda === irA.tanda)) { setTexto(''); return; }
    } else if (filtrando && hayQueSoltarElFiltro(planilla.filas.map(f => f.cod), irA)) { limpiar(); return; }
    // Un cuadro después de dibujar: la fila recién mostrada ya está en la página.
    const cuadro = requestAnimationFrame(() => {
      setIrA(null);
      const caja = cajaRef.current;
      if (!caja) return;
      const cg = !!irA.congelados;
      const marcadas = Array.from(caja.querySelectorAll<HTMLElement>(cg ? '[data-cg-tanda]' : '[data-pl-tanda]'))
        .map(el => ({ el, cod: (cg ? el.dataset.cgCod : el.dataset.plCod) ?? '',
                      tanda: (cg ? el.dataset.cgTanda : el.dataset.plTanda) ?? '' }));
      let blancos = celdasDelDestino(marcadas, irA).map(x => x.el);
      // Si la tanda ya no está en la tabla, al menos su tienda.
      if (!blancos.length) {
        const fila = irA.cods.map(c => caja.querySelector<HTMLElement>(`[data-pl-fila="${CSS.escape(c)}"]`))
          .find((el): el is HTMLElement => !!el);
        if (fila) blancos = [fila];
      }
      if (!blancos.length) return;
      const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      blancos[0].scrollIntoView({ block: 'center', inline: 'center', behavior: quieto ? 'auto' : 'smooth' });
      for (const el of blancos) resaltar(el, quieto);
    });
    return () => cancelAnimationFrame(cuadro);
  }, [irA, filtrando, planilla, limpiar, texto, filasCong]);

  // Tocar una zona la suma o la saca. Varias a la vez son la unión: así se puede mirar Norte y
  // Costa juntas, que es como salen los camiones.
  const alternarZona = useCallback((z: ZonaPlanilla) => {
    setZonas(prev => {
      const n = new Set(prev);
      if (n.has(z)) n.delete(z); else n.add(z);
      return n;
    });
  }, []);

  // Igual que las zonas: tocar un estado lo suma o lo saca, y varios son la unión.
  const alternarEstado = useCallback((e: EstadoTienda) => {
    setEstados(prev => {
      const n = new Set(prev);
      if (n.has(e)) n.delete(e); else n.add(e);
      return n;
    });
  }, []);

  // Cuántos nombres se cambiaron a mano hoy. Va al pie: si no, habría que buscarlos a ojo.
  const corregidos = useMemo(
    () => movimientos.filter(m => m.origen === 'corregido').length,
    [movimientos]);

  // Cuántas líneas de la hoja son el resto de un movimiento ya validado. Se cuenta sobre los que
  // ENTRAN a la hoja, no sobre todos: el 05/11 había 92 backorders en Odoo y solo 15 llegaban a
  // la pantalla —el resto eran `cancel` o `confirmed`—, así que el 92 no diría nada de lo que
  // se está mirando.
  const restos = useMemo(
    () => movimientos.filter(m =>
      m.backorderDe && (m.estado === 'done' || m.estado === 'assigned')).length,
    [movimientos]);

  // Solo lo que está en la hoja: los descartados no van al detalle. Y el mismo filtro que la
  // matriz: las dos vistas tienen que mostrar el mismo recorte del día.
  const delDia = useMemo(
    () => filtrarMovimientos(
      movimientos.filter(m => m.estado === 'done' || m.estado === 'assigned'),
      filtro, zonaPorCod, nombrePorCod, estadoDeCod),
    [movimientos, filtro, zonaPorCod, nombrePorCod, estadoDeCod]);

  // Cuánto del día ya tiene dueño.
  //
  // Cuenta el DÍA COMPLETO aunque haya un filtro puesto, y es la MISMA razón que las pastillas
  // de zona: con «Ruta Norte» elegido, un «3 por asignar» se leería como que falta poco cuando
  // puede faltar mucho fuera de la vista. Lo que hay que repartir es el día, no la pantalla.
  const avance = useMemo(
    () => avanceAsignacion(movimientos.filter(m => m.estado === 'done' || m.estado === 'assigned')),
    [movimientos]);

  // Tocar el nombre de una celda abre «¿Quién lo hizo?». Elige para la tienda + cuenta del día, el
  // mismo dato que la tarjeta de Picking (ver `CuadroQuienLoHizo`): sin cuenta no hay tarjeta, y esa
  // celda no se puede tocar. La lista para elegir es la de «Pickers y apoyos», no texto libre: dos
  // grafías del mismo nombre no se pueden sumar después en ninguna métrica.
  const abrirCorreccion = useCallback(
    (celda: CeldaPlanilla, cod: string, seccion: SeccionPlanilla) => {
      if (!celda.cuenta) return;
      setEligiendo({ fecha, esHoy, cod, cuenta: celda.cuenta, titulo: seccion,
                     registros: celda.registros, actual: celda.picker ?? '',
                     tanda: celda.tanda, variasTandas: celda.variasTandas });
    }, [fecha, esHoy]);

  const abrirCorreccionExtra = useCallback((x: ExtraPlanilla) => {
    if (!x.cuenta) return;
    setEligiendo({ fecha, esHoy, cod: x.cod, cuenta: x.cuenta, titulo: x.etiqueta,
                   registros: x.registros, actual: x.picker, tanda: x.tanda, variasTandas: x.variasTandas });
  }, [fecha, esHoy]);

  // En Congelados (30/12/2026), «¿Quién lo hizo?» guarda SOLO para la tanda de la fila (`variasTandas`): una cuenta de
  // Congelados puede tener tarjeta de Seco en la misma tienda, y el nombre de la tarjeta es el de Seco. Ver
  // `palletsDelCambio` en `nombrePorTanda.ts`. El nombre de la tanda es justo lo que lee `personaCongelados`.
  const abrirCorreccionCongelados = useCallback((f: FilaCongelados) => {
    if (!f.cuenta || !f.tanda) return;
    setEligiendo({ fecha, esHoy, cod: f.cod, cuenta: f.cuenta, titulo: 'Congelados', registros: f.registros,
                   actual: f.persona, tanda: f.tanda, variasTandas: true });
  }, [fecha, esHoy]);

  const cerrarQuien = useCallback(() => setEligiendo(null), []);

  // En qué otras tiendas usó esa cuenta cada persona ese día: la pista «hoy con esta cuenta también
  // en 59EGN y 76PAN» del cuadro.
  const otrasTiendas = useMemo(
    () => (eligiendo ? otrasTiendasPorPersona(movimientos, eligiendo.cuenta, eligiendo.cod)
                     : new Map<string, string[]>()),
    [eligiendo, movimientos]);

  // Las tandas de esa cuenta en esa tienda, con quién figura en cada una YA con el nombre de Picking:
  // el cuadro dice a qué tanda vale y con quién sigue la otra («Hogar 1 va en otra tanda y sigue con
  // Javiera Gonzalez»).
  const tandasDelCuadro = useMemo(
    () => (eligiendo?.variasTandas
      ? tandasPorTarjeta(paraContarTandas(movimientos, [...[...extras.porTienda.values()].flat(), ...extras.fueraDelDia]))
          .get(claveDeTarjeta(eligiendo.cod, eligiendo.cuenta)) ?? []
      : []),
    [eligiendo, movimientos, extras]);

  // Copia el día a «Productividad pickers · Respaldo» (paso 6 del plan del 01/12/2026) con lo MISMO
  // que muestra Estadísticas. Desde el 28/12/2026 se manda solo la fecha: el día lo calcula el
  // servidor, con el registro de olas fresco y las unidades como la hoja, igual que el cierre
  // nocturno. Ver `api/respaldo-productividad/route.ts`.
  const respaldar = useCallback(async function respaldar(dia: string, pisarCorregidas = false): Promise<void> {
    setRespaldo({ estado: 'copiando' });
    try {
      const rr = await fetch('/api/respaldo-productividad', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fecha: dia, pisarCorregidas }),
      });
      const j = await rr.json().catch(() => null) as { ok?: boolean; error?: string; motivo?: string; url?: string;
        planilla?: { error?: string };
        escritas?: Partial<Record<PestanaRespaldo, EscritasPorPestana>> } | null;
      // Hay filas corregidas a mano en la hoja: no se copió nada y decide quien está mirando.
      if (j?.motivo === 'corregido-a-mano') {
        setRespaldo({ estado: 'corregido', error: j.error ?? '', copiarIgual: () => void respaldar(dia, true) });
        return;
      }
      if (!rr.ok || !j?.ok || !j.escritas) throw new Error(j?.error ?? 'No se pudo escribir el respaldo.');
      setRespaldo({ estado: 'listo', escritas: j.escritas, url: j.url ?? null, sinCompletar: j.planilla?.error ?? null });
    } catch (e) {
      setRespaldo({ estado: 'error', error: e instanceof Error ? e.message : 'No se pudo escribir el respaldo.' });
    }
  }, []);

  // La vista previa y la escritura son la misma llamada con `confirmar` distinto, para que lo
  // que se muestra sea literalmente lo que se va a escribir.
  const llamarOlas = useCallback(async (confirmar: boolean, crear = false) => {
    setConsultandoOlas(true);
    if (!confirmar) setRespaldo(null);
    try {
      const r = await fetch('/api/planilla-olas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fecha, confirmar, crear,
          // Las tiendas del día EN EL ORDEN DEL CALENDARIO: si el día todavía no está en la
          // hoja, es con esto que se arma el bloque, y el orden de la hoja tiene que ser el
          // mismo que el de la planilla para que se puedan comparar a ojo.
          cods,
          // Se mandan los movimientos que la PANTALLA muestra, con sus correcciones a mano
          // aplicadas: registrar algo distinto de lo que el coordinador está mirando sería el
          // peor resultado posible. El nombre con que se escribe lo resuelve el servidor.
          movimientos: movimientos
            .filter(m => m.estado === 'done' || m.estado === 'assigned')
            .map(m => ({ cod: m.cod, seccion: m.seccion, picker: m.picker,
                         cuenta: m.cuenta, registros: m.registros, estado: m.estado })),
          // Y Congelados, como lo muestra su vista (30/12/2026): sus dos filas se llenan por persona. Todas las filas,
          // no las del buscador. Ver `personasDeCongelados` en `registroOlas.ts`.
          congelados: filasCong.map(f => ({ persona: f.persona, cuenta: f.cuenta, registros: f.registros, estado: f.estado })),
        }),
      });
      const j = await r.json().catch(() => null);
      // Con su día: a medianoche la hoja pasa al día nuevo, y confirmar mandaría lo que hay en pantalla.
      setRegistro({ ...(j ?? { ok: false, error: 'No se pudo hablar con el servidor' }), fecha });
      // Si se escribió, el aviso de días pendientes puede haber quedado viejo: el día que
      // acabamos de registrar ya no lo está. Sin esto seguiría avisando de algo ya resuelto,
      // que es la forma más rápida de que un aviso deje de leerse.
      if (j?.modo === 'escrito') {
        void buscarPendientes();
        // Y la copia del mismo día al respaldo de productividad. Va después y aparte: si falla, lo
        // registrado en olas queda igual y el cuadro ofrece reintentar.
        void respaldar(fecha);
      }
    } catch {
      setRegistro({ ok: false, error: 'No se pudo hablar con el servidor', fecha });
    } finally {
      setConsultandoOlas(false);
    }
  }, [fecha, movimientos, cods, buscarPendientes, respaldar, filasCong]);

  // «Registrar auditoría». Igual que olas: la vista previa y la escritura son la misma llamada con
  // `confirmar` distinto. A diferencia de olas, no se manda nada de la pantalla: el servidor saca
  // todo de Odoo, de la planilla y del registro de olas (ver `api/planilla-auditoria`).
  const llamarAuditoria = useCallback(async (confirmar: boolean, desde: string, hasta: string, reemplazar = false) => {
    setConsultandoAud(true);
    if (!confirmar) setRespAud(null);
    try {
      const r = await fetch('/api/planilla-auditoria', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ desde, hasta, confirmar, reemplazar: confirmar && reemplazar }),
      });
      const j = await r.json().catch(() => null) as RespuestaAuditoria | null;
      setRespAud(j ?? { ok: false, error: 'No se pudo hablar con el servidor' });
      setAudRevisado(`${desde}|${hasta}`);
    } catch {
      setRespAud({ ok: false, error: 'No se pudo hablar con el servidor' });
    } finally {
      setConsultandoAud(false);
    }
  }, []);

  // Abre el cuadro en el día de la planilla. Antes del primer día del botón no hay nada que hacer
  // con él —eso se completa a mano—, así que arranca en ese primer día.
  const abrirAuditoria = useCallback(() => {
    const d = fecha < PRIMER_DIA_DEL_BOTON ? PRIMER_DIA_DEL_BOTON : fecha;
    setAudDesde(d); setAudHasta(d); setAbiertoAud(true); setAudReemplazar(false);
    void llamarAuditoria(false, d, d);
  }, [fecha, llamarAuditoria]);

  const bajar = useCallback(() => {
    const csv = vista === 'congelados'
      ? csvCongelados(filasCongVistas, fecha)
      : vista === 'planilla'
        ? csvVistaPlanilla(planilla, fecha)
        : csvVistaDetalle(delDia, fecha);
    // En Congelados solo filtra el buscador.
    const parcial = vista === 'congelados' ? !!texto.trim() : filtrando;
    // El BOM hace que Excel abra los acentos bien.
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    // «parcial» en el nombre: un archivo al que le faltan tiendas y no lo dice se abre en una
    // semana como si fuera el día completo. El texto buscado no va en el nombre —puede traer
    // cualquier caracter—, pero el aviso sí.
    a.download = `planilla-${vista}-${fecha}${parcial ? '-parcial' : ''}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }, [vista, planilla, delDia, fecha, filtrando, filasCongVistas, texto]);

  // ── IMPRIMIR: DOS HOJAS ──────────────────────────────────────────────────────────────────────
  // En la vista Planilla el botón abre un menú con las dos hojas (sección 10 del mockup, 15/12/2026):
  // Seco —Comida, Aseo y Hogar, horizontal— y Chocolates, vertical y con el peso a mano, porque es
  // otra área y sus chicos necesitan su propia hoja. En Detalle imprime directo, como siempre.
  const [menuImprimir, setMenuImprimir] = useState(false);
  const [ladoMenu, setLadoMenu] = useState<LadoDelMenu>('right');
  const cajaImprimir = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuImprimir) return;
    const fuera = (e: PointerEvent) => {
      if (!cajaImprimir.current?.contains(e.target as Node)) setMenuImprimir(false);
    };
    const conEscape = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuImprimir(false); };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', conEscape);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', conEscape);
    };
  }, [menuImprimir]);
  const abrirMenuImprimir = useCallback(() => {
    const r = cajaImprimir.current?.getBoundingClientRect();
    if (r) setLadoMenu(alineacionDelMenu(r.left, r.right, ANCHO_MENU_IMPRIMIR, window.innerWidth));
    setMenuImprimir(a => !a);
  }, []);
  // Sin tiendas con chocolates —un día sin, o un filtro que los deja afuera— la opción queda
  // apagada y dice por qué: imprimiría una hoja vacía.
  const tiendasConChocolates = useMemo(() => filasConChocolates(planilla.filas).length, [planilla]);

  const imprimir = useCallback((hoja: 'seco' | 'chocolates' = 'seco') => {
    setMenuImprimir(false);
    const recorte = describirFiltro(filtro);
    const html = vista === 'detalle'
      ? htmlDetalle(delDia, fecha, recorte)
      : hoja === 'chocolates'
        ? htmlChocolates(planilla, fecha, auditores, recorte)
        : htmlPlanilla(planilla, fecha, auditores, recorte);
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
    // `auditores` va en las dependencias y no es un detalle: la hoja imprime lo que haya al
    // momento del clic, así que con el mapa viejo saldrían los auditores de hace tres minutos.
  }, [vista, planilla, delDia, fecha, filtro, auditores]);

  // Un refresco fallido NO borra la hoja. Antes cualquier error reemplazaba todo por un mensaje
  // rojo: una sesión que caducó un momento, y el coordinador perdía la planilla que estaba
  // mirando. Si hay datos, se siguen mostrando y el aviso va arriba diciendo de cuándo son.
  //
  // Desde el 31/12/2026, sin datos de ese día la barra TAMBIÉN queda: como al cambiar de día ya no se
  // muestra lo del anterior, sin ella las flechas desaparecían a cada paso, y un día que no llegaba
  // dejaba la pantalla sin forma de volver a otro. «Trayendo el día…» o el error van donde va la hoja.
  const trayendo = (que: string) => (
    <div role="status" style={{ padding: 20, display: 'flex', gap: 8, alignItems: 'center', color: '#475569' }}>
      <Loader2 size={16} /> Trayendo {que}…
    </div>
  );
  // El primer dibujo no sabe todavía si es un teléfono: sin esto la barra del computador parpadeaba.
  if (!montado) return trayendo('el día');
  const sinDia = !crudos;
  const avisoNombres = sinDia ? null : avisoDeNombres(nombresFallidos);
  const paraRegistrar = { hayDia: !sinDia, tiendas: estadoTiendas, faltanPersonas, fallidas: nombresFallidos, fecha };
  const noRegistrar = porQueNoRegistrar(paraRegistrar);
  // La lista de tiendas es de la Planilla y el Detalle; Congelados sale directo de Odoo.
  const faltanTiendas = sinDia || verCongelados ? null : porQueFaltanTiendas(estadoTiendas);
  /** Por qué no hay hoja que bajar ni imprimir, o `null`. */
  const sinHoja = sinDia ? 'Todavía no llega el día de Odoo.' : faltanTiendas;
  /** Sin la lista no se dibuja la hoja: saldría vacía, con todo en «Tiendas que hoy no despachan». */
  const esperandoTiendas = !!faltanTiendas && estadoTiendas === 'cargando';
  const sinTabla = sinDia || esperandoTiendas;
  const reintentar = (texto: string) => (
    <button type="button" onClick={() => void cargar()} disabled={cargando}
            style={{ ...BTN_SEC, minHeight: telefono ? 44 : 36, flexShrink: 0, borderColor: '#FCA5A5',
                     color: '#991B1B', opacity: cargando ? 0.6 : 1 }}>
      <RotateCcw size={15} style={cargando ? { animation: 'spin 1s linear infinite' } : undefined} /> {texto}
    </button>
  );

  return (
    // ── EL SCROLL ES UNO SOLO: EL DE ESTA CAJA ────────────────────────────────────────────────
    //
    // Hubo dos intentos antes. El primero dejaba que la hoja creciera al alto de sus 29 filas y el
    // `overflow-hidden` del panel cortaba las últimas: no se podía pasar de 75PUC, aunque la
    // impresión salía completa. El segundo le dio `flex: 1` a la tabla para que scrolleara adentro,
    // y arregló ese caso pero creó otro: en una ventana corta —o cuando los botones se parten en
    // dos líneas y la cabecera crece— la tabla se comprimía hasta cero, porque en una columna flex
    // los hijos encogen por defecto y `minHeight: 0` la dejaba desaparecer.
    //
    // Ahora scrollea la hoja entera y nada puede colapsar. La barra de botones va `sticky` para
    // seguir a mano con la tabla corrida, y cada bloque lleva `flexShrink: 0`.
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'auto' }}>
      {/* La leyenda va en ESTA fila y no en una propia: una fila sola para cinco pastillas chicas
          costaba unos 30 px de alto que las tiendas necesitan. Con `flexWrap` baja sola si la
          ventana es angosta. */}
      {/* ── EN EL TELÉFONO, UNA CABECERA CORTA (27/12/2026) ────────────────────────────────────
          La barra de abajo, en un teléfono, se partía en cinco o seis líneas fijas arriba. Acá queda lo
          que se usa caminando por la bodega —Planilla o Detalle, el día, «Horas» y el buscador— y lo
          demás va en «⋯», con los mismos botones y las mismas acciones (`HojaMasPlanilla`). */}
      {telefono ? (
        <div style={{ position: 'sticky', top: 0, zIndex: 2, flexShrink: 0, background: '#fff',
                      borderBottom: '1px solid #E2E8F0', padding: '8px 12px', display: 'grid', gap: 8 }}>
          {/* `wrap`: con el tercer botón (Congelados) y «Horas», en 360 px no entra todo en una línea. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', border: '1.5px solid #CBD5E1', borderRadius: 9, overflow: 'hidden', flex: 'none' }}>
              {VISTAS.map(v => (
                <button key={v} type="button" onClick={() => setVista(v)} aria-pressed={vista === v} style={{
                  minHeight: 38, padding: '0 10px', fontSize: 13, fontWeight: 700, border: 'none',
                  cursor: 'pointer', fontFamily: 'inherit',
                  background: vista === v ? (v === 'congelados' ? '#0B6170' : '#1E40AF') : '#fff',
                  color: vista === v ? '#fff' : (v === 'congelados' ? '#0B6170' : '#475569'),
                }}>{ETIQUETA_VISTA[v]}</button>
              ))}
            </div>
            {/* Qué día y de qué hora: con la barra corta es lo único que dice si lo que se ve es de hoy. */}
            <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap',
                           overflow: 'hidden', textOverflow: 'ellipsis', color: esHoy ? '#64748B' : '#1E3A8A' }}>
              {esHoy ? 'Hoy' : `${diaDeLaSemana(fecha)} ${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`}
              {actualizado && (
                <span style={{ fontWeight: 500, color: error ? '#B91C1C' : '#94A3B8' }}>
                  {' · '}{horaChile(actualizado.toISOString())}{error ? ' sin actualizar' : ''}
                </span>
              )}
            </span>
            {vista === 'planilla' && (
              <button type="button" onClick={cambiarVerHoras} aria-pressed={verHoras}
                      style={{ ...BTN_SEC, minHeight: 38, padding: '0 10px',
                               ...(verHoras ? { background: '#1E40AF', borderColor: '#1E40AF', color: '#fff' } : null) }}>
                <Clock size={15} /> Horas
              </button>
            )}
            <button type="button" onClick={() => setMasAbierto(true)} aria-haspopup="dialog"
                    aria-label="Más: día, actualizar, imprimir, bajar archivo y registrar"
                    style={{ ...BTN_SEC, minHeight: 38, width: 40, padding: 0, justifyContent: 'center' }}>
              <MoreHorizontal size={18} aria-hidden="true" />
            </button>
          </div>
          {/* Letra de 16 px: con menos, el iPhone agranda la página al tocar el campo. */}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search size={15} style={{ position: 'absolute', left: 10, color: '#94A3B8', pointerEvents: 'none' }} />
            <input
              type="text" value={texto} onChange={e => setTexto(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') setTexto(''); }}
              placeholder="Buscar tienda, picker o tipo…"
              aria-label="Buscar por código de tienda, nombre de tienda o nombre del picker"
              style={{ width: '100%', minHeight: 40, boxSizing: 'border-box', padding: '0 36px 0 32px',
                       fontSize: 16, fontFamily: 'inherit', borderRadius: 9,
                       border: `1.5px solid ${texto ? '#1E40AF' : '#CBD5E1'}` }} />
            {texto && (
              <button type="button" onClick={() => setTexto('')} aria-label="Limpiar la búsqueda"
                      style={{ position: 'absolute', right: 4, display: 'flex', padding: 8, border: 'none',
                               background: 'transparent', cursor: 'pointer', color: '#64748B', borderRadius: 6 }}>
                <X size={15} />
              </button>
            )}
          </div>
        </div>
      ) : (
      // zIndex 4 mientras el menú de Imprimir está abierto: el menú baja por encima de la tabla,
      // y su encabezado fijo va en 3. Con el 2 de siempre, el encabezado tapaba el menú.
      <div style={{ position: 'sticky', top: 0, zIndex: menuImprimir ? 4 : 2, flexShrink: 0, background: '#fff',
                    borderBottom: '1px solid #E2E8F0', padding: '9px 16px 8px',
                    display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', border: '1.5px solid #CBD5E1', borderRadius: 9, overflow: 'hidden' }}>
          {VISTAS.map(v => (
            <button key={v} type="button" onClick={() => setVista(v)} aria-pressed={vista === v} style={{
              minHeight: 36, padding: '0 14px', fontSize: 13, fontWeight: 700, border: 'none',
              cursor: 'pointer', fontFamily: 'inherit',
              background: vista === v ? (v === 'congelados' ? '#0B6170' : '#1E40AF') : '#fff',
              color: vista === v ? '#fff' : (v === 'congelados' ? '#0B6170' : '#475569'),
            }}>{ETIQUETA_VISTA[v]}</button>
          ))}
        </div>
        {/* Busca en tres campos: código de tienda, nombre de tienda y picker. Son las tres
            preguntas que se hacen mirando la hoja —«dónde está la 38SP2», «cuál es Peñalolén»,
            «qué hizo hoy Marcelo»— y un solo campo las responde. Sin acentos: «pen» encuentra
            23PEÑ y «simon» a «Simón Sabathier». Escape lo limpia sin ir al botón. */}
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search size={14} style={{ position: 'absolute', left: 9, color: '#94A3B8', pointerEvents: 'none' }} />
          <input
            type="text" value={texto} onChange={e => setTexto(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') setTexto(''); }}
            placeholder="Buscar tienda, picker o tipo…"
            aria-label="Buscar por código de tienda, nombre de tienda o nombre del picker"
            style={{ minHeight: 36, width: 168, padding: texto ? '0 28px 0 28px' : '0 10px 0 28px',
                     fontSize: 13, fontFamily: 'inherit', borderRadius: 9,
                     border: `1.5px solid ${texto ? '#1E40AF' : '#CBD5E1'}` }} />
          {texto && (
            <button type="button" onClick={() => setTexto('')} aria-label="Limpiar la búsqueda"
                    style={{ position: 'absolute', right: 5, display: 'flex', padding: 3,
                             border: 'none', background: 'transparent', cursor: 'pointer',
                             color: '#64748B', borderRadius: 5 }}>
              <X size={13} />
            </button>
          )}
        </div>
        {/* El día que se mira (sección 9 del mockup, aprobada el 15/12/2026): cualquier día hasta
            hoy, para responder «¿quién hizo PHU el sábado?» sin esperar el aviso de días sin
            registrar. Las flechas van de a un día y la fecha abre el calendario del navegador.
            Con el buscador vacío se ve el día entero; con «PHU», solo esa tienda. */}
        <div role="group" aria-label="Día de la Planilla" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>Día</span>
          <button type="button" onClick={() => setFecha(f => moverDia(f, -1, hoy))}
                  aria-label="Día anterior" title="Día anterior" style={BTN_DIA}>‹</button>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: esHoy ? '#64748B' : '#1E3A8A', minWidth: 24 }}>
            {diaDeLaSemana(fecha)}
          </span>
          <input type="date" value={fecha} max={hoy} aria-label="Elegir el día de la Planilla"
                 onChange={e => { const f = diaElegible(e.target.value, hoy); if (f) setFecha(f); }}
                 style={{ ...CAMPO_DIA, ...(esHoy ? null : CAMPO_DIA_OTRO) }} />
          <button type="button" onClick={() => setFecha(f => moverDia(f, 1, hoy))} disabled={esHoy}
                  aria-label="Día siguiente" title="Día siguiente"
                  style={{ ...BTN_DIA, opacity: esHoy ? 0.4 : 1, cursor: esHoy ? 'default' : 'pointer' }}>›</button>
          <button type="button" onClick={() => setFecha(hoy)} disabled={esHoy}
                  style={{ ...BTN_SEC, opacity: esHoy ? 0.5 : 1, cursor: esHoy ? 'default' : 'pointer' }}>Hoy</button>
        </div>
        <button type="button" onClick={() => void cargar()} disabled={cargando}
                style={{ ...BTN_SEC, opacity: cargando ? 0.6 : 1 }}
                title="Volver a pedirle el día a Odoo">
          <RotateCcw size={15} style={cargando ? { animation: 'spin 1s linear infinite' } : undefined} />
          Actualizar
        </button>
        {actualizado && (
          // `nowrap` sin `flexShrink` hacía que este texto —lo más largo de la barra— empujara a
          // los filtros a la línea de abajo antes de tiempo. Ahora cede el ancho él primero.
          <span style={{ fontSize: 11.5, color: error ? '#B91C1C' : '#64748B',
                         minWidth: 0, flexShrink: 1, overflow: 'hidden', textOverflow: 'ellipsis',
                         whiteSpace: 'nowrap' }}
                title="Se actualiza sola cada 3 minutos con la pestaña a la vista. Odoo cachea 30 segundos, así que un cambio puede tardar hasta unos 3 minutos y medio en verse.">
            {/* Sin «Datos de las»: son 60 px al lado de un botón «Actualizar», que ya dice qué
                es esta hora. El `title` de arriba lo explica entero. */}
            {horaChile(actualizado.toISOString())}
            {error ? ' · sin actualizar' : ' · cada 3 min'}
          </span>
        )}
        {vista === 'planilla' && (
          <button type="button" onClick={cambiarVerHoras} aria-pressed={verHoras}
                  title={verHoras ? 'Ocultar la línea de horas bajo cada nombre' : 'Mostrar la línea de horas bajo cada nombre'}
                  style={verHoras ? { ...BTN_SEC, background: '#1E40AF', borderColor: '#1E40AF', color: '#fff' } : BTN_SEC}>
            <Clock size={15} /> Horas
          </button>
        )}
        <button type="button" onClick={bajar} disabled={!!sinHoja} title={sinHoja ?? undefined}
                style={{ ...BTN_SEC, opacity: sinHoja ? 0.6 : 1 }}><Download size={15} /> Bajar archivo</button>
        {/* Registrar es la acción que CAMBIA algo afuera, así que va separada de las que solo
            miran o imprimen, y nunca escribe de una: abre el cuadro con lo que haría. En la vista
            Congelados no aparece: registra el día de Seco. */}
        {!verCongelados && (<>
        <button type="button" onClick={() => void llamarOlas(false)} disabled={consultandoOlas || !!noRegistrar}
                title={noRegistrar ?? 'Dejar el día escrito en la hoja PICKING de «Abastecimiento por Olas»'}
                style={{ ...BTN_SEC, borderColor: '#A7F3D0', background: '#ECFDF5',
                         color: '#065F46', opacity: consultandoOlas || noRegistrar ? 0.6 : 1 }}>
          <ClipboardCheck size={15} /> {consultandoOlas ? 'Revisando…' : 'Registrar en olas'}
        </button>
        {/* Al lado de olas porque es lo mismo: deja el día escrito en una planilla de otro equipo.
            Conviene después de registrar olas, porque el picker (J) sale de ahí. */}
        <button type="button" onClick={abrirAuditoria} disabled={consultandoAud}
                title="Dejar las auditorías del día escritas en la planilla «Auditorias_KIOSCLUB»"
                style={{ ...BTN_SEC, borderColor: '#C7D2FE', background: '#EEF2FF',
                         color: '#3730A3', opacity: consultandoAud ? 0.6 : 1 }}>
          <ClipboardCheck size={15} /> Registrar auditoría
        </button>
        </>)}

        {/* «Imprimir» a secas y la vista en el `title`: el par Planilla/Detalle está tres
            botones más a la izquierda y ya dice cuál se va a imprimir. Son 45 px que necesitan
            los filtros para entrar en la misma línea. En la vista Planilla abre el menú de las
            dos hojas: lo único que se agrega al botón es la flecha chica. */}
        {/* Congelados no se imprime (decisión del 30/12/2026): se baja el archivo. */}
        <div ref={cajaImprimir} style={{ position: 'relative', ...(verCongelados ? { display: 'none' } : null) }}>
          <button type="button" disabled={!!sinHoja} style={{ ...BTN_PRI, opacity: sinHoja ? 0.6 : 1 }}
                  onClick={() => (vista === 'planilla' ? abrirMenuImprimir() : imprimir())}
                  aria-haspopup={vista === 'planilla' ? 'menu' : undefined}
                  aria-expanded={vista === 'planilla' ? menuImprimir : undefined}
                  title={sinHoja ?? (vista === 'planilla' ? 'Elegir qué hoja imprimir: Seco o Chocolates' : 'Imprimir el detalle del día')}>
            <Printer size={15} /> Imprimir
            {vista === 'planilla' && <ChevronDown size={14} aria-hidden="true" style={{ marginLeft: -3 }} />}
          </button>
          {menuImprimir && vista === 'planilla' && !sinHoja && (
            <div role="menu" aria-label="Qué hoja imprimir"
                 style={{ ...MENU_IMPRIMIR, ...(ladoMenu === 'right' ? { right: 0 } : { left: 0 }) }}>
              <button type="button" role="menuitem" onClick={() => imprimir('seco')} style={OPCION_IMPRIMIR}>
                <b style={TITULO_OPCION}>Comida, Aseo y Hogar</b>
                <span style={TEXTO_OPCION}>Hoja horizontal, la de siempre, sin la columna de Chocolates.</span>
              </button>
              <button type="button" role="menuitem" onClick={() => imprimir('chocolates')}
                      disabled={tiendasConChocolates === 0}
                      style={{ ...OPCION_CHOCOLATES, ...(tiendasConChocolates === 0 ? OPCION_APAGADA : null) }}>
                <b style={TITULO_OPCION}>Chocolates</b>
                <span style={TEXTO_OPCION}>
                  {tiendasConChocolates === 0
                    ? 'No hay tiendas con chocolates en esta planilla.'
                    : <>Hoja vertical, solo las tiendas con chocolates, con una columna de <b>Peso (kg)</b> para anotar a mano.</>}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* ── LOS FILTROS SON UN SOLO BLOQUE ────────────────────────────────────────────────
            Estaban sueltos en la misma fila flex que los botones, así que al angostarse la
            ventana envolvían DE A UNA: en un MacBook quedaban «Todas» y «Ruta Norte» arriba con
            los botones y las otras cuatro abajo, separadas de su grupo y leyéndose como una fila
            cortada. Metidas en su propio contenedor son un único item del flex de afuera: o
            entran todas en la primera línea, o bajan todas juntas a la segunda. */}
        {!verCongelados && (
        <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ width: 1, alignSelf: 'stretch', background: '#E2E8F0', margin: '0 3px' }} />
          <PastillasZona zonas={zonas} porZona={porZona} total={planillaCompleta.filas.length}
                         onTodas={() => setZonas(new Set())} onAlternar={alternarZona} />
        </div>
        )}
      </div>
      )}

      {/* El aviso de días sin registrar y la banda de «no estás en hoy». Van ARRIBA de la barra
          de avance: son lo primero que hay que leer, porque los dos cambian el significado de
          todo lo que viene abajo. Ver `diasPendientes`. */}
      {esHoy && pendientes.length > 0 && (
        <div style={{ margin: '0 0 10px', border: '1.5px solid #8A4A06', background: '#FFFAF0',
                      color: '#5C3A06', borderRadius: 10, padding: '10px 13px',
                      display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontWeight: 700, color: '#8A4A06', fontSize: 14 }}>
            ⚠ {pendientes.length === 1 ? 'Hay un día sin registrar' : `Hay ${pendientes.length} días sin registrar`} en la hoja de olas
          </span>
          {/* Tope de 5. Aunque el cruce falle y devuelva una lista larga, el aviso sigue
              siendo un aviso y no una pantalla: el 16/11 un error de agrupado llenó esto con
              decenas de filas de «1 movimiento · 0 tiendas» y tapó todo lo demás. */}
          {pendientes.slice(0, 5).map(d => (
            <div key={d.fecha} style={{ display: 'flex', alignItems: 'center', gap: 10,
                                        background: '#fff', border: '1px solid #E2E8F0',
                                        borderRadius: 8, padding: '7px 10px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 700, fontSize: 13.5, minWidth: 150 }}>{textoFechaLarga(d.fecha)}</span>
              <span style={{ fontSize: 12.5, color: '#64748B', fontFamily: 'ui-monospace, monospace' }}>
                {detallePendiente(d)}
              </span>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: 11.5, fontWeight: 700, padding: '2px 9px', borderRadius: 999,
                             fontFamily: 'ui-monospace, monospace', whiteSpace: 'nowrap',
                             background: d.motivo === 'sin-bloque' ? 'rgba(185,28,28,.09)' : '#FFFAF0',
                             color: d.motivo === 'sin-bloque' ? '#B91C1C' : '#8A4A06' }}>
                {d.motivo === 'sin-bloque' ? 'sin bloque' : 'a medio llenar'}
              </span>
              <button type="button" onClick={() => setFecha(d.fecha)}
                style={{ ...BTN_SEC, background: '#8A4A06', color: '#fff', borderColor: '#8A4A06' }}>
                {d.motivo === 'sin-bloque' ? 'Revisar y registrar' : 'Revisar y completar'}
              </button>
            </div>
          ))}
          {/* El bloque se agrega al FINAL de la hoja: si se registra hoy primero, el día viejo
              queda escrito DESPUÉS y la hoja pierde el orden cronológico. */}
          {pendientes.length > 5 && (
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>
              y {pendientes.length - 5} día{pendientes.length - 5 === 1 ? '' : 's'} más.
            </span>
          )}
          <span style={{ fontSize: 12.5 }}>
            Conviene cargarlos <b>antes</b> de cerrar hoy: el bloque se agrega al final de la hoja.
          </span>
        </div>
      )}
      {!esHoy && (
        <div style={{ margin: '0 0 10px', border: '1.5px solid #8A4A06', background: '#FFFAF0',
                      color: '#5C3A06', borderRadius: 10, padding: '9px 13px',
                      display: 'flex', alignItems: 'center', gap: 11, flexWrap: 'wrap' }}>
          <b style={{ color: '#8A4A06' }}>Estás viendo el {textoFechaLarga(fecha)}, no hoy.</b>
          <span style={{ flex: 1 }} />
          <button type="button" onClick={() => setFecha(hoy)}
            style={{ ...BTN_SEC, borderColor: '#8A4A06', color: '#8A4A06' }}>Volver a hoy</button>
        </div>
      )}
      {conQuitados && (telefono
        ? <AlertasPlegadas alertas={conQuitados.alertas} quien={quienEnAlerta} abiertas={alertasAbiertas}
                           onAlternar={() => setAlertasAbiertas(v => !v)} onQuitar={quitarDelAviso}
                           onColacion={marcarColacion} onIr={irAlMovimiento} />
        : <AlertasDeTandas alertas={conQuitados.alertas} quien={quienEnAlerta} onQuitar={quitarDelAviso}
                           onColacion={marcarColacion} onIr={irAlMovimiento} />)}
      {deshacer && <AvisoDeshacer persona={deshacer.persona} onDeshacer={deshacerQuitar} telefono={telefono} />}
      {conQuitados && (
        // Fuera de la franja: si todos salieron a almorzar, la franja se va y esta línea queda, con «Volver a avisar».
        <LineaEnColacion lista={conQuitados.enColacion} quien={s => quienEnAlerta(s.cuenta, s.especialidad)}
                         onVolver={volverAAvisar} telefono={telefono} />
      )}
      {/* El avance, los estados y las zonas son de la Planilla de Seco: en Congelados no dicen nada. */}
      {!sinTabla && !verCongelados && <BarraAvance a={avance} onReporte={() => setVerReporte(true)} />}
      {!sinTabla && !verCongelados && <BarraEstados porEstado={porEstado} estados={estados} onAlternar={alternarEstado} auditorias={deAuditorias} />}
      {telefono && !sinTabla && !verCongelados && (
        // Las zonas, en el teléfono, en una sola fila que se desliza de lado: a lo ancho no entran las seis.
        <div style={{ flexShrink: 0, display: 'flex', gap: 7, overflowX: 'auto', padding: '9px 16px 2px',
                      scrollbarWidth: 'none' }}>
          <PastillasZona zonas={zonas} porZona={porZona} total={planillaCompleta.filas.length}
                         onTodas={() => setZonas(new Set())} onAlternar={alternarZona} />
        </div>
      )}

      {/* Mientras hay filtro, lo que se ve NO es el día: eso tiene que estar dicho en pantalla
          y no deducirse de que faltan filas. Dice cuántas de cuántas, y suelta el filtro de un
          clic. */}
      {filtrando && !sinTabla && !verCongelados && (
        <div role="status" style={{ flexShrink: 0, margin: '9px 16px 0', padding: '7px 12px',
                                    display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
                                    background: '#EFF6FF', border: '1px solid #BFDBFE',
                                    borderRadius: 9, fontSize: 12.5, color: '#1E3A8A' }}>
          <span>
            Filtrado por <strong>{describirFiltro(filtro)}</strong>:{' '}
            <strong>{planilla.filas.length}</strong> de {planillaCompleta.filas.length} tiendas
            {vista === 'detalle' && <> · <strong>{delDia.length}</strong> movimientos</>}
          </span>
          <button type="button" onClick={limpiar}
                  style={{ ...PASTILLA, marginLeft: 'auto', cursor: 'pointer', background: '#fff',
                           color: '#1E40AF', border: '1px solid #93C5FD' }}>
            Ver el día completo
          </button>
        </div>
      )}

      {error && !sinDia && (
        <div role="status" style={AVISO_ROJO}>
          <span style={{ flex: '1 1 260px', minWidth: 0 }}>
            <strong>No se pudo actualizar con Odoo.</strong> {error} Lo que ves es de las{' '}
            {actualizado ? horaChile(actualizado.toISOString()) : '—'} y puede estar desactualizado:
            un movimiento anulado o recién asignado todavía no se refleja.
          </span>
          {reintentar('Reintentar')}
        </div>
      )}
      {/* Faltan nombres (31/12/2026): antes la hoja mostraba al dueño de la cuenta sin decirlo, y se podía
          registrar así. El botón va acá porque en el teléfono «Actualizar» está dentro de «⋯». */}
      {avisoNombres && (
        <div role="alert" style={AVISO_ROJO}>
          <strong style={{ flex: '1 1 260px', minWidth: 0 }}>{avisoNombres}</strong>
          {reintentar('Actualizar')}
        </div>
      )}

      {/* El calendario de hoy no llegó (31/12/2026): se dice acá, y «Actualizar» lo vuelve a pedir. */}
      {faltanTiendas && estadoTiendas === 'error' && (
        <div role="alert" style={AVISO_ROJO}>
          <strong style={{ flex: '1 1 260px', minWidth: 0 }}>{faltanTiendas}</strong>
          {reintentar('Actualizar')}
        </div>
      )}
      {faltanPersonas && !sinTabla && !verCongelados && <div role="status" style={AVISO_ESPERA}>{ESPERANDO_PERSONAS}</div>}

      {/* La tabla scrollea adentro para que su cabecera pueda quedar fija. `minHeight` es el piso
          que impide que se comprima a cero cuando la ventana es corta: ese fue el bug del 04/11.
          En el teléfono no hay tabla que scrollee adentro: la caja crece con las tarjetas (`1 0 auto`)
          y scrollea la hoja entera. Con `flex: 1` se encogía al alto que sobraba, las tarjetas se le
          salían por abajo y la leyenda y el pie quedaban encima de ellas. */}
      <div ref={cajaRef} style={{ flex: telefono ? '1 0 auto' : 1, minHeight: 220, display: 'flex', padding: '9px 16px 0' }}>
        {sinDia
          ? error
            ? (
              <div role="alert" style={{ ...AVISO_ROJO, margin: 0, flex: 1, alignSelf: 'flex-start' }}>
                <span style={{ flex: '1 1 260px', minWidth: 0 }}>
                  <strong>No se pudo traer el día de Odoo.</strong> {error}
                </span>
                {reintentar('Reintentar')}
              </div>
            )
            : trayendo('el día')
          : esperandoTiendas
          ? trayendo('las tiendas del día')
          : verCongelados
          ? (
            <div style={{ flex: 1, minWidth: 0, overflowY: telefono ? 'visible' : 'auto', paddingBottom: 12 }}>
              <VistaCongelados filas={filasCongVistas} sinMovimiento={sinMovCong} conCalendario={calCongDelDia !== null}
                               telefono={telefono} modo={modoCong} onModo={setModoCong} filtrando={!!texto.trim()}
                               unidades={estadoUnidadesCong} onCambiarPersona={abrirCorreccionCongelados} />
            </div>
          )
          : filtrando && (vista === 'planilla' ? planilla.filas.length : delDia.length) === 0
          ? (
            // Una tabla con la cabecera y ninguna fila no dice por qué está vacía, y con un
            // filtro puesto la explicación es justamente el filtro.
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10,
                          alignItems: 'center', justifyContent: 'center', textAlign: 'center',
                          background: '#fff', border: '1px solid #E2E8F0', borderRadius: 11,
                          padding: 24, color: '#475569' }}>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: '#0F172A' }}>
                Ninguna tienda del día calza con {describirFiltro(filtro)}
              </div>
              <div style={{ fontSize: 12.5, maxWidth: 420, lineHeight: 1.55 }}>
                El día tiene {planillaCompleta.filas.length}{' '}
                {planillaCompleta.filas.length === 1 ? 'tienda' : 'tiendas'}. El buscador mira el
                código de la tienda, su nombre y el picker, sin importar acentos ni mayúsculas.
              </div>
              <button type="button" onClick={limpiar} style={BTN_PRI}>Ver el día completo</button>
            </div>
          )
          : vista === 'planilla' && telefono
            ? <TarjetasPlanilla planilla={planilla} auditorias={auditoriasCelda} diaDe={diaDe} verHoras={verHoras}
                                largas={largas} onCorregir={abrirCorreccion} ahora={ahora}
                                onCorregirAuditor={abrirAuditor}
                                extras={extrasVisibles.porTienda} fueraDelDia={extrasVisibles.fueraDelDia}
                                onCorregirExtra={abrirCorreccionExtra}
                                auditadoOtroDia={auditadoOtroDia} onIrADia={setFecha} />
          : vista === 'planilla'
            ? <TablaPlanilla planilla={planilla} auditorias={auditoriasCelda} diaDe={diaDe} verHoras={verHoras} largas={largas}
                            onCorregir={abrirCorreccion} ahora={ahora}
                            onCorregirAuditor={abrirAuditor}
                            extras={extrasVisibles.porTienda} fueraDelDia={extrasVisibles.fueraDelDia}
                            onCorregirExtra={abrirCorreccionExtra}
                            auditadoOtroDia={auditadoOtroDia} onIrADia={setFecha} />
            : <TablaDetalle movimientos={delDia} onCorregir={abrirCorreccion} />}
      </div>

      {!sinTabla && vista === 'planilla' && (
        // Cómo se lee el reloj de cada celda. Fila 5 del mockup, aprobada el 02/12/2026. El 11/12 el
        // coordinador no entendió que las horas eran un EJEMPLO: ahora lo dice.
        <div style={{ flexShrink: 0, margin: '9px 16px 0', display: 'flex', gap: 18, flexWrap: 'wrap',
                      fontSize: 12, color: '#475569' }}>
          {verHoras ? (<>
          <span style={{ fontWeight: 700, color: '#334155' }}>Cómo leer la línea de horas bajo cada nombre (ejemplos):</span>
          <span><b style={{ color: '#15803D' }}>✓ 08:24–10:24 · 2 h 00</b> se asignó a las 08:24, se validó a las 10:24 y tardó 2 h</span>
          <span><b style={{ color: '#B45309' }}>● desde 10:33 · 1 h 18</b> se asignó a las 10:33 y sigue en curso: lleva 1 h 18</span>
          <span>La auditoría cuenta igual: desde que se le asigna al auditor hasta que la valida.</span>
          <span><MuestraFondo marca="curso" />en curso · <MuestraFondo marca="alerta" />tanda +2 h 30 · <MuestraFondo marca="validado" />validado</span>
          </>) : (<>
          {/* Sin «Horas» (27/12/2026): ver `planilla/celdaCompacta.ts`. */}
          <span style={{ fontWeight: 700, color: '#334155' }}>Cómo leer la planilla:</span>
          <span><b style={{ color: '#B45309' }}>● 1 h 18</b> en ámbar: está en curso y lleva ese tiempo</span>
          <span><b style={{ color: '#B91C1C' }}>● 2 h 51</b> en rojo: su tanda pasó las 2 h 30</span>
          <span><MuestraFondo marca="validado" />en verde: validado</span>
          <span>Toca un nombre para ver sus horas o cambiarlo; «Horas» las muestra todas.</span>
          </>)}
        </div>
      )}
      {!sinTabla && (
      <div style={{ flexShrink: 0, margin: '9px 16px 12px',
                    fontSize: 12.5, color: '#78350F', background: '#FFFBEB',
                    border: '1px solid #FDE68A', borderRadius: 10, padding: '10px 14px' }}>
        Fuera de la hoja: <strong>{planilla.descartados.anulados}</strong> anulados y{' '}
        <strong>{planilla.descartados.sinLiberar}</strong> sin stock liberado.
        {corregidos > 0 && (
          <> · <strong>{corregidos}</strong> {corregidos === 1 ? 'picker corregido' : 'pickers corregidos'} a mano.</>
        )}
        {restos > 0 && (
          // Dicho al pie porque la marca ↳ de la celda no alcanza para contarlas de un vistazo.
          <> · <strong>{restos}</strong> {restos === 1 ? 'línea es' : 'líneas son'} el resto de un
          movimiento ya validado (↳), no trabajo sin empezar.</>
        )}
      </div>
      )}

      {/* El reporte del día para la jefatura (mockup aprobado el 19/12/2026): cuenta el día
          completo, sin el filtro de la pantalla, como la barra de la que sale. */}
      {montado && verReporte && createPortal(
        <ReporteDelDia fecha={fecha} actualizado={actualizado}
          movimientos={movimientos.filter(m => m.estado === 'done' || m.estado === 'assigned')}
          extras={extras} estados={porEstado} auditorias={deAuditorias} nombres={nombrePorCod}
          onCerrar={() => setVerReporte(false)} />,
        document.body,
      )}

      {montado && registro && createPortal(
        <CuadroOlas
          r={registro} fecha={registro.fecha ?? fecha} trabajando={consultandoOlas}
          bloqueo={porQueNoRegistrar({ ...paraRegistrar, diaDelCuadro: registro.fecha })}
          onCerrar={() => { setRegistro(null); setRespaldo(null); }}
          onConfirmar={() => void llamarOlas(true)}
          onCrear={() => void llamarOlas(true, true)}
          respaldo={respaldo} onRespaldar={() => void respaldar(registro.fecha ?? fecha)}
        />,
        document.body,
      )}

      {montado && abiertoAud && createPortal(
        <CuadroAuditoria
          r={respAud} desde={audDesde} hasta={audHasta}
          minimo={PRIMER_DIA_DEL_BOTON} maximo={hoy}
          trabajando={consultandoAud}
          cambiado={audRevisado !== `${audDesde}|${audHasta}`}
          onDesde={v => { setAudDesde(v); if (audHasta < v) setAudHasta(v); }}
          onHasta={setAudHasta}
          onRevisar={() => void llamarAuditoria(false, audDesde, audHasta)}
          onCerrar={() => { setAbiertoAud(false); setRespAud(null); }}
          onConfirmar={() => void llamarAuditoria(true, audDesde, audHasta, audReemplazar)}
          reemplazar={audReemplazar}
          onReemplazar={setAudReemplazar}
        />,
        document.body,
      )}

      {montado && pidiendoAuditor && createPortal(
        <CuadroQuienAudito
          pedido={pidiendoAuditor}
          auditaronHoy={auditaronHoy}
          todas={todasLasPersonas}
          onCerrar={() => setPidiendoAuditor(null)}
          onGuardado={() => void cargarCorreccionesAud()}
        />,
        document.body,
      )}

      {montado && eligiendo && createPortal(
        <CuadroQuienLoHizo
          pedido={eligiendo}
          otrasTiendas={otrasTiendas}
          tandas={tandasDelCuadro}
          onCerrar={cerrarQuien}
          onGuardado={() => void cargar()}
        />,
        document.body,
      )}

      {montado && telefono && masAbierto && createPortal(
        <HojaMasPlanilla
          fecha={fecha} hoy={hoy} esHoy={esHoy} onFecha={setFecha}
          cargando={cargando} onActualizar={() => void cargar()} actualizado={actualizado} error={!!error}
          vista={vista} onImprimir={imprimir} tiendasConChocolates={tiendasConChocolates}
          onBajar={bajar}
          onOlas={() => void llamarOlas(false)} consultandoOlas={consultandoOlas} noRegistrar={noRegistrar} sinHoja={!!sinHoja}
          onAuditoria={abrirAuditoria} consultandoAud={consultandoAud}
          onCerrar={() => setMasAbierto(false)}
        />,
        document.body,
      )}
    </div>
  );
}

// 36 px y no 44: los 44 son la guía para dedos, y esta pantalla se opera con mouse. Debajo de 32
// ya cuesta apuntar. Los 8 px que se ahorran por botón son alto para las tiendas.
const BTN_BASE = {
  minHeight: 36, padding: '0 13px', borderRadius: 9, fontSize: 13, fontWeight: 700,
  fontFamily: 'inherit', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6,
} as const;
// Lo que no llegó, con su botón para volver a pedirlo.
const AVISO_ROJO = {
  flexShrink: 0, margin: '11px 16px 0', padding: '9px 13px', background: '#FEF2F2', border: '1px solid #FECACA',
  borderRadius: 10, fontSize: 12.5, color: '#991B1B', lineHeight: 1.5,
  display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
} as const;
const AVISO_ESPERA = { ...AVISO_ROJO, background: '#F8FAFC', border: '1px solid #E2E8F0', color: '#475569' } as const;
const BTN_SEC = { ...BTN_BASE, background: '#fff', color: '#334155', border: '1.5px solid #CBD5E1' };
// El selector de día (sección 9 del mockup): flechas angostas y la fecha resaltada en azul cuando no
// es hoy, igual que el buscador cuando tiene texto.
const BTN_DIA = { ...BTN_SEC, width: 34, padding: 0, justifyContent: 'center', fontSize: 17 } as const;
const CAMPO_DIA = { minHeight: 36, boxSizing: 'border-box', padding: '0 8px', fontSize: 13, fontWeight: 600,
                    fontFamily: 'inherit', borderRadius: 9, border: '1.5px solid #CBD5E1', color: '#334155',
                    background: '#fff' } as const;
const CAMPO_DIA_OTRO = { border: '1.5px solid #1E40AF', background: '#EEF2FF', color: '#1E3A8A' } as const;
// Las pastillas de zona. Son botones, así que les toca el reset que los `<span>` no necesitaban:
// sin `font` heredado un botón sale con la tipografía del sistema y la fila de zonas se desalinea.
const PASTILLA = {
  display: 'inline-flex', gap: 5, alignItems: 'center', padding: '2px 8px', borderRadius: 6,
  fontSize: 11, fontWeight: 700, fontFamily: 'inherit', lineHeight: 1.6,
} as const;
const BTN_PRI = { ...BTN_BASE, background: '#0F172A', color: '#fff', border: 'none' };
// El menú de Imprimir (sección 10 del mockup): las dos hojas, con lo que trae cada una. El ancho
// va aparte porque `alineacionDelMenu` lo necesita para decidir hacia qué lado abrir.
const ANCHO_MENU_IMPRIMIR = 350;
const MENU_IMPRIMIR = {
  position: 'absolute', top: 'calc(100% + 6px)', zIndex: 30, width: ANCHO_MENU_IMPRIMIR,
  background: '#fff', border: '1px solid #CBD5E1', borderRadius: 12,
  boxShadow: '0 14px 34px rgba(15,23,42,.16)', padding: 8,
  display: 'flex', flexDirection: 'column', gap: 6,
} as const;
const OPCION_IMPRIMIR = {
  display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, padding: '10px 12px',
  borderRadius: 8, border: '1px solid #E2E8F0', background: '#fff', color: '#0F172A',
  fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer',
} as const;
// Chocolates en ámbar, el color de su columna de peso en la hoja impresa.
const OPCION_CHOCOLATES = { ...OPCION_IMPRIMIR, border: '1px solid #FCD34D', background: '#FFFBEB' } as const;
const OPCION_APAGADA = { opacity: 0.55, cursor: 'default' } as const;
const TITULO_OPCION = { fontSize: 13.5, fontWeight: 700 } as const;
const TEXTO_OPCION = { fontSize: 12, color: '#475569', lineHeight: 1.4, fontWeight: 400 } as const;

/** Cuántas alertas se nombran por franja antes de resumir: diez ya es más de lo que se lee de un vistazo. */
const ALERTAS_A_LA_VISTA = 10;

const FRANJA_ROJA = {
  margin: '0 0 10px', border: '1.5px solid #A3271A', background: '#FCE9E7', color: '#7F1D1D',
  borderRadius: 10, padding: '9px 13px', display: 'flex', flexWrap: 'wrap' as const,
  alignItems: 'baseline', gap: '6px 16px', fontSize: 13.5,
};

/** El nombre de un aviso que lleva a su movimiento: el mismo nombre en negrita, con un subrayado suave. */
const NOMBRE_QUE_LLEVA = {
  font: 'inherit', fontWeight: 700, color: 'inherit', background: 'none', border: 0, padding: 0, cursor: 'pointer',
  textDecoration: 'underline', textDecorationColor: 'rgba(163,39,26,.35)', textUnderlineOffset: 3,
} as const;

/**
 * Las dos alertas de hoy, en rojo y arriba de la barra de avance: una tanda abierta más de 2 h 30
 * y una cuenta sin tanda más de 15 minutos. Es el mockup aprobado el 26/12/2026: cada tanda dice
 * sus SKU y cuánto lleva, y cada cuenta sin tanda dice su última tienda y a qué hora validó.
 *
 * Desde el 28/12/2026 (maqueta https://claude.ai/artifact/V1FJ24i8YarPy6EfnuG7vq) cada cuenta sin tanda lleva
 * «Colación» y ×, y el «¿colación?» gris pasó a ser el botón: va en gris cuando el hueco parece la colación. Y el
 * nombre, en las dos, lleva a su movimiento en la tabla, salvo Congelados, que la Planilla no dibuja. Ver
 * `planilla/alertasDePicking.ts`, `planilla/quitarDelAviso.ts` y `planilla/irAlMovimiento.ts`.
 */
function AlertasDeTandas({ alertas, quien, onQuitar, onColacion, onIr }: {
  alertas: AlertasDePicking;
  quien: (cuenta: string, esp: Especialidad) => string;
  /** La × de cada nombre «sin tanda»: lo saca del aviso en este equipo. Ver `QuitarDelAviso.tsx`. */
  onQuitar?: (s: SinTanda) => void;
  /** «Colación»: lo pasa a «En colación» por una hora. */
  onColacion?: (s: SinTanda) => void;
  /** Tocar el nombre: corre la tabla hasta su movimiento. */
  onIr?: (d: Destino) => void;
}) {
  const { tandasLargas, sinTanda } = alertas;
  const resto = (n: number) => n > ALERTAS_A_LA_VISTA ? <span>y {n - ALERTAS_A_LA_VISTA} más</span> : null;
  const nombre = (texto: string, destino: Destino | null, esp: Especialidad, ayuda: string) => (destino && onIr
    ? <button type="button" onClick={() => onIr(destino)} title={ayuda} style={NOMBRE_QUE_LLEVA}>{texto}</button>
    : <b title={esp === 'congelados' ? 'Congelados no está en la Planilla' : undefined}>{texto}</b>);
  return (
    <>
      {tandasLargas.length > 0 && (
        <div role="region" aria-label="Tandas abiertas hace más de 2 h 30" style={FRANJA_ROJA}>
          <b style={{ color: '#A3271A' }}>
            {tandasLargas.length === 1 ? 'Una tanda abierta' : `${tandasLargas.length} tandas abiertas`} hace más de 2 h 30
          </b>
          {tandasLargas.slice(0, ALERTAS_A_LA_VISTA).map(t => (
            <span key={t.tanda} title={t.tanda}>
              {nombre(quien(t.cuentas[0] ?? '', t.especialidad), destinoDeTandaLarga(t), t.especialidad,
                      'Ir a esta tanda en la Planilla')}
              {t.tiendas.length > 0 && <> en {t.tiendas.join(', ')}</>} ({NOMBRE_ESPECIALIDAD[t.especialidad]})
              {' · '}{t.sku.toLocaleString('es-CL')} SKU · hace {formatearDuracion(t.minutos)}
            </span>
          ))}
          {resto(tandasLargas.length)}
        </div>
      )}
      {sinTanda.length > 0 && (
        <div role="region" aria-label="Sin tanda hace más de 15 minutos" style={FRANJA_ROJA}>
          <b style={{ color: '#A3271A' }}>Sin tanda hace más de 15 min</b>
          {sinTanda.slice(0, ALERTAS_A_LA_VISTA).map(s => {
            const persona = quien(s.cuenta, s.especialidad);
            return (
              <span key={s.cuenta}>
                {nombre(persona, destinoDeSinTanda(s), s.especialidad, 'Ir a su último movimiento en la Planilla')}
                {' '}hace {formatearDuracion(s.minutos)}
                {s.colacion
                  ? <> · desde las {fmtHoraChile(s.validadaEn)}</>
                  : <> (última: {s.ultimaTienda || '—'}, validada a las {fmtHoraChile(s.validadaEn)})</>}
                {onColacion && <BotonColacion persona={persona} sugerida={s.colacion} onClick={() => onColacion(s)} />}
                {onQuitar && <BotonQuitar persona={persona} onClick={() => onQuitar(s)} />}
              </span>
            );
          })}
          {resto(sinTanda.length)}
        </div>
      )}
    </>
  );
}

/**
 * Cuánto del día ya tiene dueño, y qué falta repartir.
 *
 * Es lo primero que se mira al abrir la planilla. Antes esa pregunta —«¿me queda algo por
 * asignar?»— se contestaba recorriendo la matriz a ojo, celda por celda, buscando las que no
 * tienen nombre. En un día de 30 tiendas son 90 celdas.
 *
 * La barra no es decoración: en un vistazo distingue «falta un movimiento» de «falta medio
 * día», que es la diferencia entre seguir y parar a repartir. Y el desglose por sección dice
 * DÓNDE falta, que es lo único accionable del contador.
 */
function BarraAvance({ a, onReporte }: { a: AvanceAsignacion; onReporte?: () => void }) {
  // Sin movimientos no hay nada que contar, y la tabla ya explica por qué está vacía.
  if (a.total === 0) return null;

  const listo = a.sinAsignar === 0;
  const tono = listo
    ? { fg: '#065F46', borde: '#A7F3D0', fondo: '#ECFDF5', barra: '#10B981' }
    : { fg: '#92400E', borde: '#FDE68A', fondo: '#FFFBEB', barra: '#F59E0B' };

  return (
    <div role="status" aria-live="polite"
         style={{ flexShrink: 0, margin: '9px 16px 0', padding: '8px 12px',
                  display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap',
                  background: tono.fondo, border: `1px solid ${tono.borde}`,
                  borderRadius: 9, fontSize: 12.5, color: tono.fg }}>

      {/* El número grande es lo que FALTA, no lo que se hizo: es la pregunta que trae a
          alguien a mirar esta barra. Cuando no falta nada, el grande pasa a ser el total. */}
      <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 6, flexShrink: 0 }}>
        <strong style={{ fontSize: 21, fontWeight: 800, lineHeight: 1,
                         fontVariantNumeric: 'tabular-nums' }}>
          {listo ? a.total : a.sinAsignar}
        </strong>
        <span style={{ fontWeight: 700 }}>
          {listo
            ? `movimiento${a.total === 1 ? '' : 's'}, todo asignado`
            : `por asignar${a.tiendas ? ` en ${a.tiendas} ${a.tiendas === 1 ? 'tienda' : 'tiendas'}` : ''}`}
        </span>
      </span>

      {/* La barra y el «X de Y» dicen lo mismo de dos formas: una se lee de un vistazo y la
          otra se puede repetir en voz alta. */}
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8,
                     minWidth: 150, flex: 1 }}>
        <span aria-hidden="true"
              style={{ flex: 1, minWidth: 70, height: 7, borderRadius: 4,
                       background: 'rgba(15,23,42,0.10)', overflow: 'hidden' }}>
          <span style={{ display: 'block', width: `${a.pct}%`, height: '100%',
                         background: tono.barra, borderRadius: 4 }} />
        </span>
        <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', opacity: 0.9 }}>
          {a.asignados} de {a.total} · {a.pct}%
        </span>
      </span>

      {/* Dónde falta. Sin esto el contador dice que hay trabajo pero no por dónde empezar. */}
      {!listo && a.porSeccion.length > 0 && (
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          {a.porSeccion.map(({ seccion, faltan }) => (
            <span key={seccion}
                  title={`${faltan} de ${seccion} sin asignar`}
                  style={{ ...PASTILLA, background: '#fff', color: tono.fg,
                           border: `1px solid ${tono.borde}` }}>
              {seccion}
              <span style={{ fontSize: 9.5, fontWeight: 800, opacity: 0.65 }}>{faltan}</span>
            </span>
          ))}
        </span>
      )}

      {/* El reporte completo del día, para mandarlo a la jefatura (19/12/2026). Al final de la barra:
          sale de lo mismo que ella cuenta. */}
      {onReporte && (
        <button type="button" onClick={onReporte}
          style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, border: 0,
                   background: '#1F2937', color: '#fff', borderRadius: 8, padding: '6px 11px',
                   fontSize: 12.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
          <FileText size={14} aria-hidden="true" /> Reporte del día
        </button>
      )}
    </div>
  );
}

/** La matriz: una fila por tienda; una celda con varios movimientos los apila. */
function TablaPlanilla({ planilla, auditorias, diaDe, onCorregir, onCorregirAuditor, ahora, extras, fueraDelDia,
                         onCorregirExtra, auditadoOtroDia, onIrADia, verHoras, largas }: {
  planilla: Planilla;
  /** «Horas»: la línea de horas bajo cada nombre. Ver `planilla/celdaCompacta.ts`. */
  verHoras: boolean;
  /** Las tandas abiertas más de 2 h 30 (la alerta de la franja): tanda → minutos. Su celda va en rojo. */
  largas: ReadonlyMap<string, number>;
  /** Abre «¿Quién auditó?» para una auditoría de la celda. */
  onCorregirAuditor: (cod: string, seccion: SeccionPlanilla, a: AuditorCelda) => void;
  /** `cod|seccion` → cada auditoría de esa celda, una por una: va en la fila de su movimiento.
   *  Ver `planilla/filasDeCelda.ts`. */
  auditorias: ReadonlyMap<string, AuditoriaFila[]>;
  /** El día de los movimientos de una tienda: el de la hoja, o el de su apertura. */
  diaDe: (cod: string) => string;
  onCorregir: (celda: CeldaPlanilla, cod: string, seccion: SeccionPlanilla) => void;
  /** El reloj compartido. `null` hasta el primer efecto: ver el comentario en `PlanillaTab`. */
  ahora: Date | null;
  /** Agregados, Extra y Solicitudes por tienda: van en la fila de su tienda, en la columna de su
   *  sección (`planilla/columnaExtra.ts`). */
  extras: ReadonlyMap<string, ExtraPlanilla[]>;
  /** Trabajo del día para tiendas que hoy no despachan. */
  fueraDelDia: ExtraPlanilla[];
  onCorregirExtra: (x: ExtraPlanilla) => void;
  /** Lo auditado el día de la hoja sobre movimientos de otro día: la franja del final. */
  auditadoOtroDia: readonly AuditadoDeOtroDia[];
  /** Ir a la hoja de otro día («Ver la hoja del jue 10/12»). */
  onIrADia: (dia: string) => void;
}) {
  // Los Agregados, Extra y Solicitudes de cada tienda, repartidos por columna (sección 11 del
  // mockup, 16/12/2026): cada uno va en la fila de SU tienda y en la columna de SU sección. Hasta
  // acá iban juntos en una franja bajo la tienda, a la izquierda, y la de una tienda quedaba pegada
  // arriba de la siguiente. Ver `planilla/columnaExtra.ts`.
  // Una fila por tienda Y tipo (19/12/2026, mockup aprobado): la tienda con urgencia y abastecimiento
  // el mismo día sale en dos bloques, cada uno con su estado, sus movimientos y sus auditorías. Los
  // agregados son de la TIENDA y no de un tipo: van en su primer bloque. Ver `tipoMovimiento.ts`.
  // Los nombres `...PorTienda` de abajo quedaron de antes: ahora son por bloque.
  const bloques = useMemo(() => bloquesPorTipo(planilla.filas), [planilla]);
  const extrasPorTienda = useMemo(
    () => bloques.map(b => extrasPorColumna(b.primero ? (extras.get(b.fila.cod) ?? []) : [])),
    [bloques, extras]);
  const totalesExtras = useMemo(() => totalesDeExtras(extrasPorTienda), [extrasPorTienda]);
  // Cada sección de cada tienda, en filas: un movimiento con SU auditoría al lado. Mockup aprobado
  // el 11/12/2026 (sección 8). Hasta acá eran dos listas sueltas por celda, y en una apertura de
  // ocho movimientos no se sabía qué auditoría era de cuál. Ver `filasDeCelda.ts`.
  const filasPorTienda = useMemo(
    () => bloques.map(b => SECCIONES.map(s => filasDeCelda(b.fila.celdas[s],
      auditoresDelBloque(auditorias.get(claveCelda(b.fila.cod, s)) ?? [], b)))),
    [bloques, auditorias]);
  const auditadasPorSeccion = useMemo(
    () => SECCIONES.map((_, j) => filasPorTienda.reduce((t, xs) => {
      const a = auditadas(xs[j]);
      return { auditadas: t.auditadas + a.auditadas, movimientos: t.movimientos + a.movimientos };
    }, { auditadas: 0, movimientos: 0 })),
    [filasPorTienda]);
  // El detalle de un movimiento, al tocar su nombre: horas y «Cambiar nombre». Ver `DetalleCeldaPlanilla.tsx`.
  const [detalle, setDetalle] = useState<DetalleAbierto | null>(null);
  return (
    // `pk-hoja` trae el resalte de la fila al pasar el mouse y el rayado de las filas (marco.css).
    // Los fondos de celda van por clase y no en línea: un estilo en línea le gana a cualquier
    // selector, así que en línea tapaban el resalte justo en las celdas grises.
    <div className="pk-hoja" style={{ background: '#fff', border: '1px solid #94A3B8', borderRadius: 11,
                  flex: 1, minHeight: 0, overflow: 'auto' }}>
      {/* ── UNA COLUMNA POR SECCIÓN, NO DOS ───────────────────────────────────────────────
          Antes había «Comida» y «Usuario Comida» como columnas separadas, y el número quedaba
          lejos del nombre: para saber quién hizo los 136 había que cruzar la vista. Ahora el
          par va junto en una celda, con el número en tipografía tabular para que las unidades
          se comparen entre filas aunque el nombre de al lado sea más largo o más corto.

          ── COMO UNA HOJA DE CÁLCULO (sección 8 del mockup, 11/12/2026) ───────────────────
          Todas las celdas con borde, las cuatro secciones separadas por una línea más marcada,
          el encabezado fijo al bajar y el estado y la tienda fijos al correrse a la derecha.
          Antes la separación era blanca y las celdas se confundían. */}
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 1040 }}>
        <thead>
          {/* Dos filas de encabezado, igual que la hoja impresa: cada sección abre su par
              «Pickeó / Auditó». El auditor AL LADO y no debajo — apilado, el nombre que cobra
              y el que revisa se leen como dos pickers de la misma celda. */}
          <tr>
            <th style={{ ...H_TH, ...FIJA_EST, zIndex: 3, textAlign: 'center', padding: '7px 4px' }} rowSpan={2}
                title="✓ lista · ● en curso · ○ sin empezar">Est.</th>
            <th style={{ ...H_TH, ...FIJA_TIENDA, zIndex: 3 }} rowSpan={2}>Tienda</th>
            {SECCIONES.map(s => (
              <th key={s} colSpan={2} style={{ ...H_TH, textAlign: 'center', borderLeft: SEPARADOR }}>
                {s === 'Chocolates' ? 'Choc.' : s}
              </th>
            ))}
          </tr>
          <tr>
            {SECCIONES.map(s => (
              <Fragment key={s}>
                <th style={{ ...H_TH_SUB, borderLeft: SEPARADOR }}>Pickeó</th>
                <th style={H_TH_SUB}>Auditó</th>
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {bloques.map((b, i) => {
            const f = b.fila;
            const c = COLOR_ZONA[f.zona];
            const porSeccion = filasPorTienda[i];
            const deExtras = extrasPorTienda[i];
            // Cada columna lleva sus movimientos y, debajo, sus agregados. La tienda es tan alta
            // como su columna más larga, más una línea si tiene agregados sin sección.
            const altoColumnas = Math.max(1, ...SECCIONES.map((s, j) =>
              porSeccion[j].length + deExtras.porSeccion[s].length));
            const sinSeccion = deExtras.sinSeccion;
            const alto = altoColumnas + (sinSeccion.length ? 1 : 0);
            const nExtras = SECCIONES.reduce((t, s) => t + deExtras.porSeccion[s].length, sinSeccion.length);
            // Filas intercaladas por TIENDA, como la hoja impresa: todas las sub-filas de una
            // tienda llevan el mismo fondo, también las de sus dos bloques cuando se repite.
            const clase = b.indiceTienda % 2 ? 'fila par' : 'fila';
            return (
              <Fragment key={`${f.cod}|${b.tipo ?? ''}`}>
              {Array.from({ length: altoColumnas }, (_, k) => (
                <tr key={k} className={clase}>
                  {k === 0 && (
                    <>
                      <td rowSpan={alto} className="fija" style={{ ...H_TD_NUM, ...FIJA_EST }}>
                        <CeldaEstado e={estadoDeTienda(f)} n={i + 1} />
                      </td>
                      <td rowSpan={alto} className="fija" style={{ ...H_TD, ...FIJA_TIENDA }}>
                        <span data-pl-fila={f.cod} style={{
                          display: 'inline-block', padding: '2px 8px', borderRadius: 5,
                          background: c.bg, color: c.text, border: `1px solid ${c.border}`,
                          fontFamily: 'ui-monospace, monospace', fontSize: 13, fontWeight: 700,
                          opacity: f.sinCarga ? 0.45 : 1,
                        }}>{f.cod}</span>
                        {/* El tipo, solo cuando no es abastecimiento (27/12/2026): desde el 20/12 no hubo urgencias
                            y la columna Tipo decía «Abastecimiento» en todas las filas. La fila de la urgencia
                            sigue aparte, como se aprobó el 19/12 (`tipoMovimiento.ts`). */}
                        {b.tipo && b.tipo !== 'Abastecimiento' && (
                          <div style={{ marginTop: 4 }}>
                            <span style={b.tipo === 'Urgencia' ? CHIP_URGENCIA_CHICO : CHIP_APERTURA}>
                              {b.tipo === 'Urgencia' ? 'URGENCIA' : 'APERTURA'}
                            </span>
                          </div>
                        )}
                        {nExtras > 0 && (
                          <div style={{ fontSize: 10.5, color: '#0F766E', fontWeight: 700, marginTop: 4, lineHeight: 1.35 }}>
                            + {nExtras} {nExtras === 1 ? 'agregado' : 'agregados'}
                          </div>
                        )}
                      </td>
                    </>
                  )}
                  {SECCIONES.map((s, j) => {
                    const filas = porSeccion[j];
                    const suyos = deExtras.porSeccion[s];
                    // Sin carga ni agregados: una sola celda alta por columna, no una por sub-fila.
                    if (filas.length === 0 && suyos.length === 0) {
                      return k === 0 ? (
                        <Fragment key={s}>
                          <td rowSpan={altoColumnas} className="vacia" style={{ ...H_TD, borderLeft: SEPARADOR }}>
                            <span style={{ fontSize: 11, color: '#64748B' }}>sin carga</span>
                          </td>
                          <td rowSpan={altoColumnas} className="vacia" style={H_TD}><span style={{ color: '#CBD5E1' }}>·</span></td>
                        </Fragment>
                      ) : null;
                    }
                    const fila = filas[k];
                    if (!fila) {
                      // Debajo de los movimientos de la columna van sus agregados; después, vacía.
                      const x = suyos[k - filas.length];
                      if (x) return <CeldaExtra key={s} x={x} onCorregir={onCorregirExtra} ahora={ahora} />;
                      return (
                        <Fragment key={s}>
                          <td className="vacia" style={{ ...H_TD, borderLeft: SEPARADOR }} />
                          <td className="vacia" style={H_TD} />
                        </Fragment>
                      );
                    }
                    return (
                      <Fragment key={s}>
                        <td style={{ ...H_TD, borderLeft: SEPARADOR }}>
                          {fila.movimiento && (
                            <CeldaPicker celda={fila.movimiento} cod={f.cod} seccion={s} ahora={ahora}
                                         verHoras={verHoras} largas={largas} onDetalle={setDetalle} />
                          )}
                        </td>
                        <td style={H_TD}>
                          <CeldaAuditor quienes={fila.auditorias} ahora={ahora} fechaHoja={diaDe(f.cod)}
                            cuentasDelPicker={fila.movimiento?.cuenta ? [fila.movimiento.cuenta] : []}
                            onCorregir={a => onCorregirAuditor(f.cod, s, a)} />
                        </td>
                      </Fragment>
                    );
                  })}
                </tr>
              ))}
              {sinSeccion.length > 0 && (
                // Lo que no es de ninguna sección —cintas de empaque, displays— en una línea propia,
                // al final de su tienda: medido del 17/11 al 16/12/2026, 6 de 254.
                <tr className={clase}>
                  <td className="extra" colSpan={SECCIONES.length * 2} style={{ ...H_TD, borderLeft: SEPARADOR }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 22px', alignItems: 'baseline' }}>
                      <span style={ETIQUETA_FRANJA} title="Sus productos no son de ninguna sección">
                        Sin sección<span style={PILL_OLAS}>no va a olas</span>
                      </span>
                      {sinSeccion.map(x => <ItemExtra key={x.ref} x={x} onCorregir={onCorregirExtra} ahora={ahora} />)}
                    </div>
                  </td>
                </tr>
              )}
              </Fragment>
            );
          })}
          <tr>
            <td className="fija" style={{ ...H_TD_NUM, ...FIJA_EST, ...FONDO_TOTAL }} />
            <td className="fija" style={{ ...H_TD, ...FIJA_TIENDA, ...FONDO_TOTAL, fontWeight: 800,
                                          paddingTop: 7, paddingBottom: 7 }}>Total</td>
            {/* Dos celdas por sección, como el encabezado: los registros bajo «Pickeó», y bajo
                «Auditó» cuántos movimientos tienen su auditoría validada. */}
            {SECCIONES.map((s, j) => (
              <Fragment key={s}>
                <td style={{ ...H_TD, ...FONDO_TOTAL, borderLeft: SEPARADOR, fontWeight: 800,
                             fontFamily: 'ui-monospace, monospace', fontVariantNumeric: 'tabular-nums',
                             paddingTop: 7, paddingBottom: 7 }}>
                  {planilla.totales[s]}
                </td>
                <td style={{ ...H_TD, ...FONDO_TOTAL, fontSize: 11.5, fontWeight: 600, color: '#475569',
                             paddingTop: 8 }}>
                  {auditadasPorSeccion[j].movimientos > 0
                    ? `auditadas ${auditadasPorSeccion[j].auditadas} de ${auditadasPorSeccion[j].movimientos}` : ''}
                </td>
              </Fragment>
            ))}
          </tr>
          {totalesExtras.total > 0 && (
            // El total de los agregados, separado igual que ellos: por columna, y los sin sección.
            <tr>
              <td className="fija" style={{ ...H_TD_NUM, ...FIJA_EST }} />
              <td className="fija extra" style={{ ...H_TD, ...FIJA_TIENDA }}>
                <span style={ETIQUETA_FRANJA}>Agregados</span>
                {totalesExtras.sinSeccion > 0 && (
                  <div style={{ fontSize: 10.5, color: '#0F766E', marginTop: 2 }}>
                    sin sección: <b>{totalesExtras.sinSeccion}</b>
                  </div>
                )}
              </td>
              {SECCIONES.map(s => (
                <td key={s} colSpan={2} className="extra" style={{ ...H_TD, ...NUM_EXTRA, borderLeft: SEPARADOR }}>
                  {totalesExtras.porSeccion[s] || <span style={{ color: '#94A3B8' }}>—</span>}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
      {fueraDelDia.length > 0 && (
        <BloqueFueraDelDia extras={fueraDelDia} onCorregir={onCorregirExtra} />
      )}
      {auditadoOtroDia.length > 0 && (
        <BloqueAuditadoOtroDia grupos={auditadoOtroDia} ahora={ahora} onIrADia={onIrADia} />
      )}
      {detalle && (
        <DetalleCeldaPlanilla abierto={detalle} ahora={ahora ?? null} largas={largas}
          onCambiarNombre={() => { onCorregir(detalle.celda, detalle.cod, detalle.seccion); setDetalle(null); }}
          onCerrar={() => setDetalle(null)} />
      )}
    </div>
  );
}

/**
 * La Planilla en el teléfono: una tarjeta por tienda (y por tipo, como las filas de la tabla) con sus cuatro
 * secciones. Es lo mismo que `TablaPlanilla` —los mismos movimientos, auditorías y agregados, con las mismas celdas
 * y el mismo detalle— apilado a lo alto en vez de a lo ancho. Ver `planilla/tarjetaPlanilla.ts`.
 */
function TarjetasPlanilla({ planilla, auditorias, diaDe, onCorregir, onCorregirAuditor, ahora, extras, fueraDelDia,
                            onCorregirExtra, auditadoOtroDia, onIrADia, verHoras, largas }: Parameters<typeof TablaPlanilla>[0]) {
  const bloques = useMemo(() => bloquesPorTipo(planilla.filas), [planilla]);
  const extrasPorTienda = useMemo(
    () => bloques.map(b => extrasPorColumna(b.primero ? (extras.get(b.fila.cod) ?? []) : [])),
    [bloques, extras]);
  const filasPorTienda = useMemo(
    () => bloques.map(b => SECCIONES.map(s => filasDeCelda(b.fila.celdas[s],
      auditoresDelBloque(auditorias.get(claveCelda(b.fila.cod, s)) ?? [], b)))),
    [bloques, auditorias]);
  const [detalle, setDetalle] = useState<DetalleAbierto | null>(null);
  return (
    <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 8, alignContent: 'start', paddingBottom: 2 }}>
      {bloques.map((b, i) => {
        const f = b.fila;
        const c = COLOR_ZONA[f.zona];
        const porSeccion = filasPorTienda[i];
        const deExtras = extrasPorTienda[i];
        const e = estadoDeTienda(f);
        const marca = marcaDeTarjeta(SECCIONES.flatMap(s => f.celdas[s]), ahora, largas);
        // La tarjeta de la tienda con una tanda de más de 2 h 30 también va en rojo, además de su celda.
        const borde = marca?.marca === 'alerta' ? '#E8A49C' : '#CBD5E1';
        return (
          <article key={`${f.cod}|${b.tipo ?? ''}`} aria-label={`Tienda ${f.cod}`}
                   style={{ background: '#fff', borderRadius: 10, padding: '7px 10px 5px', opacity: f.sinCarga ? 0.65 : 1,
                            // Por lado y no con `border`: si `border` cambia, React lo reescribe y se lleva la franja
                            // de color de la izquierda, que no cambió y no se vuelve a poner.
                            borderTop: `1px solid ${borde}`, borderRight: `1px solid ${borde}`,
                            borderBottom: `1px solid ${borde}`, borderLeft: `5px solid ${c.text}`,
                            boxShadow: marca?.marca === 'alerta' ? 'inset 0 0 0 1px #E8A49C' : undefined }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3, minHeight: 26 }}>
              {e && (
                <span role="img" aria-label={TITULO_ESTADO[e]} title={TITULO_ESTADO[e]}
                      style={{ width: 14, textAlign: 'center', fontSize: 14, fontWeight: 800, lineHeight: 1,
                               color: COLOR_ESTADO[e], flex: 'none' }}>
                  {SIMBOLO_ESTADO[e]}
                </span>
              )}
              <span data-pl-fila={f.cod}
                    style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 5, flex: 'none',
                             background: c.bg, color: c.text, border: `1px solid ${c.border}`,
                             fontFamily: 'ui-monospace, monospace', fontSize: 14, fontWeight: 700 }}>{f.cod}</span>
              {b.tipo && b.tipo !== 'Abastecimiento' && (
                <span style={b.tipo === 'Urgencia' ? CHIP_URGENCIA_CHICO : CHIP_APERTURA}>
                  {b.tipo === 'Urgencia' ? 'URGENCIA' : 'APERTURA'}
                </span>
              )}
              <span style={{ fontSize: 12, color: '#64748B', whiteSpace: 'nowrap', overflow: 'hidden',
                             textOverflow: 'ellipsis', minWidth: 0 }}>{c.label}</span>
              <span style={{ marginLeft: 'auto', flex: 'none' }}>
                {marca?.marca === 'alerta' ? (
                  <span title={`Una tanda de esta tienda lleva ${marca.tiempo} abierta: pasó las 2 h 30`}
                        style={{ ...PILDORA_TARJETA, background: '#FDE2E0', color: '#B91C1C' }}>
                    <span className="pk-latido" aria-hidden="true"
                          style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', flex: 'none' }} />
                    {marca.tiempo}
                  </span>
                ) : marca?.marca === 'curso' ? (
                  <span style={{ ...PILDORA_TARJETA, background: '#FEF3C7', color: '#B45309' }}>en curso</span>
                ) : (
                  <span style={{ fontSize: 11, color: '#94A3B8', fontVariantNumeric: 'tabular-nums' }}>{i + 1}</span>
                )}
              </span>
            </div>
            {SECCIONES.map((s, j) => {
              const filas = porSeccion[j];
              const suyos = deExtras.porSeccion[s];
              return (
                <div key={s} style={SECCION_TARJETA}>
                  <span style={ETIQUETA_SECCION_TARJETA}>{s === 'Chocolates' ? 'Choc.' : s}</span>
                  <div style={{ display: 'grid', gap: 3, minWidth: 0 }}>
                    {filas.length === 0 && suyos.length === 0 && (
                      <span style={{ fontSize: 11.5, color: '#94A3B8', paddingTop: 2 }}>sin carga</span>
                    )}
                    {filas.map((fila, k) => (
                      <div key={k} style={{ minWidth: 0 }}>
                        {fila.movimiento && (
                          <CeldaPicker celda={fila.movimiento} cod={f.cod} seccion={s} ahora={ahora}
                                       verHoras={verHoras} largas={largas} onDetalle={setDetalle} />
                        )}
                        {/* La auditoría debajo de su movimiento, como en la tabla va al lado. */}
                        {fila.auditorias.length > 0 && (
                          <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: '0 6px',
                                        paddingLeft: 38, marginTop: 1 }}>
                            <span style={{ ...ETIQUETA_SECCION_TARJETA, fontSize: 10 }}>Aud.</span>
                            <CeldaAuditor quienes={fila.auditorias} ahora={ahora} fechaHoja={diaDe(f.cod)}
                              cuentasDelPicker={fila.movimiento?.cuenta ? [fila.movimiento.cuenta] : []}
                              onCorregir={a => onCorregirAuditor(f.cod, s, a)} />
                          </div>
                        )}
                      </div>
                    ))}
                    {suyos.map(x => <ItemExtra key={x.ref} x={x} onCorregir={onCorregirExtra} ahora={ahora} />)}
                  </div>
                </div>
              );
            })}
            {deExtras.sinSeccion.length > 0 && (
              <div style={SECCION_TARJETA}>
                <span style={{ ...ETIQUETA_SECCION_TARJETA, color: '#0F766E' }}
                      title="Sus productos no son de ninguna sección: no va a olas">Sin sec.</span>
                <div style={{ display: 'grid', gap: 3, minWidth: 0 }}>
                  {deExtras.sinSeccion.map(x => <ItemExtra key={x.ref} x={x} onCorregir={onCorregirExtra} ahora={ahora} />)}
                </div>
              </div>
            )}
          </article>
        );
      })}
      {bloques.length > 0 && (
        <div style={{ border: '1px solid #CBD5E1', borderRadius: 10, background: '#F8FAFC', padding: '7px 10px' }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 2 }}>Total</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
            {SECCIONES.map(s => (
              <div key={s} style={{ minWidth: 0 }}>
                <div style={ETIQUETA_SECCION_TARJETA}>{s === 'Chocolates' ? 'Choc.' : s}</div>
                <div style={{ fontFamily: 'ui-monospace, monospace', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                  {planilla.totales[s]}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Las dos franjas del final son tablas anchas: se corren de lado dentro de su caja. */}
      {(fueraDelDia.length > 0 || auditadoOtroDia.length > 0) && (
        <div style={{ overflowX: 'auto', background: '#fff', border: '1px solid #CBD5E1', borderRadius: 10 }}>
          {fueraDelDia.length > 0 && <BloqueFueraDelDia extras={fueraDelDia} onCorregir={onCorregirExtra} />}
          {auditadoOtroDia.length > 0 && <BloqueAuditadoOtroDia grupos={auditadoOtroDia} ahora={ahora} onIrADia={onIrADia} />}
        </div>
      )}
      {detalle && (
        <DetalleCeldaPlanilla hoja abierto={detalle} ahora={ahora ?? null} largas={largas}
          onCambiarNombre={() => { onCorregir(detalle.celda, detalle.cod, detalle.seccion); setDetalle(null); }}
          onCerrar={() => setDetalle(null)} />
      )}
    </div>
  );
}

const SECCION_TARJETA = {
  display: 'grid', gridTemplateColumns: '50px minmax(0, 1fr)', gap: '0 6px', padding: '3px 0',
  borderTop: '1px solid #F1F5F9',
} as const;
const ETIQUETA_SECCION_TARJETA = {
  fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748B',
  paddingTop: 3,
} as const;
const PILDORA_TARJETA = {
  display: 'inline-flex', alignItems: 'center', gap: 4, borderRadius: 999, padding: '1px 8px',
  fontSize: 11.5, fontWeight: 800, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums',
} as const;

/** En el teléfono, las dos alertas en una franja roja que se abre al tocarla (maqueta del 27/12/2026). */
function AlertasPlegadas({ alertas, quien, abiertas, onAlternar, onQuitar, onColacion, onIr }: {
  alertas: AlertasDePicking;
  quien: (cuenta: string, esp: Especialidad) => string;
  abiertas: boolean;
  onAlternar: () => void;
  onQuitar?: (s: SinTanda) => void;
  onColacion?: (s: SinTanda) => void;
  onIr?: (d: Destino) => void;
}) {
  const resumen = resumenDeAlertas(alertas);
  if (!resumen) return null;
  return (
    <div style={{ flexShrink: 0, margin: '9px 16px 0' }}>
      <button type="button" onClick={onAlternar} aria-expanded={abiertas}
              style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8,
                       border: '1.5px solid #A3271A', background: '#FCE9E7', color: '#7F1D1D', borderRadius: 10,
                       padding: '10px 12px', font: 'inherit', fontSize: 13.5, fontWeight: 700, textAlign: 'left',
                       cursor: 'pointer' }}>
        <span>{resumen}</span>
        <span style={{ fontWeight: 600, color: '#A3271A', textDecoration: 'underline', flex: 'none' }}>
          {abiertas ? 'Ocultar' : 'Ver'}
        </span>
      </button>
      {abiertas && (
        <div style={{ marginTop: 8 }}>
          <AlertasDeTandas alertas={alertas} quien={quien} onQuitar={onQuitar} onColacion={onColacion} onIr={onIr} />
        </div>
      )}
    </div>
  );
}

/**
 * Las cinco zonas son la leyenda Y el filtro: el color ya enseña qué es cada una, así que agregarles el clic no
 * cuesta ninguna fila más de pantalla. Se pueden tocar varias —Norte y Costa juntas, como salen los camiones— y
 * «Todas» las suelta.
 *
 * Las cinco están siempre, incluso en cero: una zona que desaparece se leería como un dato que falta. En cero va
 * apagada y sin clic, porque filtrar por ella dejaría la hoja vacía sin que se entienda por qué.
 *
 * Son las mismas en la barra del computador y en la fila que se desliza en el teléfono (por eso `flexShrink: 0`:
 * ahí no se encogen, se corren).
 */
function PastillasZona({ zonas, porZona, total, onTodas, onAlternar }: {
  zonas: ReadonlySet<ZonaPlanilla>;
  porZona: Record<ZonaPlanilla, number>;
  total: number;
  onTodas: () => void;
  onAlternar: (z: ZonaPlanilla) => void;
}) {
  return (
    <>
      <button type="button" onClick={onTodas}
              aria-pressed={zonas.size === 0}
              title="Ver las cinco zonas del día"
              style={{
                ...PASTILLA, flexShrink: 0, cursor: 'pointer',
                background: zonas.size === 0 ? '#0F172A' : '#fff',
                color: zonas.size === 0 ? '#fff' : '#475569',
                border: `1px solid ${zonas.size === 0 ? '#0F172A' : '#CBD5E1'}`,
              }}>
        Todas <span style={{ fontSize: 9.5, fontWeight: 800, opacity: 0.6 }}>{total}</span>
      </button>
      {ZONAS.map(z => {
        const n = porZona[z];
        const c = COLOR_ZONA[z];
        const on = zonas.has(z);
        return (
          <button key={z} type="button" onClick={() => onAlternar(z)}
                  disabled={n === 0} aria-pressed={on}
                  title={n === 0 ? `Hoy no hay tiendas de ${c.label}`
                                 : on ? `Dejar de filtrar por ${c.label}`
                                      : `Ver solo ${c.label}`}
                  style={{
                    ...PASTILLA, flexShrink: 0, background: c.bg, color: c.text,
                    cursor: n === 0 ? 'default' : 'pointer',
                    border: `1px solid ${on ? c.text : c.border}`,
                    boxShadow: on ? `inset 0 0 0 1px ${c.text}` : undefined,
                    opacity: n === 0 ? 0.4 : 1,
                  }}>
            {c.label} <span style={{ fontSize: 9.5, fontWeight: 800, opacity: 0.6 }}>{n}</span>
          </button>
        );
      })}
    </>
  );
}

/**
 * «⋯» en el teléfono: lo de la barra del computador que no se usa caminando por la bodega —el día, actualizar,
 * imprimir, bajar el archivo y registrar—, con los mismos botones y las mismas acciones. Sube desde abajo, como el
 * detalle de un movimiento.
 */
function HojaMasPlanilla({ fecha, hoy, esHoy, onFecha, cargando, onActualizar, actualizado, error, vista, onImprimir,
                           tiendasConChocolates, onBajar, onOlas, consultandoOlas, noRegistrar, sinHoja,
                           onAuditoria, consultandoAud, onCerrar }: {
  fecha: string;
  hoy: string;
  esHoy: boolean;
  onFecha: (f: string) => void;
  cargando: boolean;
  onActualizar: () => void;
  actualizado: Date | null;
  error: boolean;
  vista: Vista;
  onImprimir: (hoja?: 'seco' | 'chocolates') => void;
  tiendasConChocolates: number;
  onBajar: () => void;
  onOlas: () => void;
  consultandoOlas: boolean;
  /** Por qué no se puede registrar en olas ahora, o `null`. */
  noRegistrar: string | null;
  /** El día o su lista de tiendas todavía no llegan: no hay hoja que imprimir ni bajar. */
  sinHoja: boolean;
  onAuditoria: () => void;
  consultandoAud: boolean;
  onCerrar: () => void;
}) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onCerrar]);
  // Lo que hace algo o abre otro cuadro cierra la hoja primero. Cambiar de día no: así se puede ir de a uno.
  const yCerrar = (accion: () => void) => () => { onCerrar(); accion(); };
  const boton = { ...BTN_SEC, minHeight: 44, width: '100%', justifyContent: 'flex-start' } as const;
  const aparte = { marginLeft: 'auto', fontSize: 12, fontWeight: 500 } as const;
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60 }}>
      <button type="button" aria-label="Cerrar" onClick={onCerrar}
              style={{ position: 'absolute', inset: 0, border: 'none', padding: 0, cursor: 'default',
                       background: 'rgba(15,23,42,0.35)' }} />
      <div role="dialog" aria-modal="true" aria-label="Más opciones de la Planilla"
           style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '85vh', overflowY: 'auto',
                    background: '#fff', borderRadius: '16px 16px 0 0', boxShadow: '0 -10px 26px -12px rgba(15,23,42,.45)',
                    // El borde de abajo del iPhone, aparte: si `env()` no se entiende, queda el padding de siempre.
                    padding: '8px 16px 16px', paddingBottom: 'calc(16px + env(safe-area-inset-bottom))',
                    display: 'grid', gap: 10 }}>
        <div aria-hidden="true" style={{ width: 40, height: 5, borderRadius: 3, background: '#CBD5E1', margin: '0 auto 2px' }} />
        <div role="group" aria-label="Día de la Planilla" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" onClick={() => onFecha(moverDia(fecha, -1, hoy))} aria-label="Día anterior"
                  style={{ ...BTN_DIA, minHeight: 44, width: 44 }}>‹</button>
          <input type="date" value={fecha} max={hoy} aria-label="Elegir el día de la Planilla"
                 onChange={ev => { const f = diaElegible(ev.target.value, hoy); if (f) onFecha(f); }}
                 style={{ ...CAMPO_DIA, ...(esHoy ? null : CAMPO_DIA_OTRO), minHeight: 44, flex: 1, minWidth: 0, fontSize: 16 }} />
          <button type="button" onClick={() => onFecha(moverDia(fecha, 1, hoy))} disabled={esHoy} aria-label="Día siguiente"
                  style={{ ...BTN_DIA, minHeight: 44, width: 44, opacity: esHoy ? 0.4 : 1, cursor: esHoy ? 'default' : 'pointer' }}>›</button>
          <button type="button" onClick={() => onFecha(hoy)} disabled={esHoy}
                  style={{ ...BTN_SEC, minHeight: 44, opacity: esHoy ? 0.5 : 1, cursor: esHoy ? 'default' : 'pointer' }}>Hoy</button>
        </div>
        <button type="button" onClick={yCerrar(onActualizar)} disabled={cargando} style={{ ...boton, opacity: cargando ? 0.6 : 1 }}>
          <RotateCcw size={16} /> Actualizar
          {actualizado && (
            <span style={{ ...aparte, color: error ? '#B91C1C' : '#64748B' }}>
              {horaChile(actualizado.toISOString())}{error ? ' · sin actualizar' : ' · cada 3 min'}
            </span>
          )}
        </button>
        {vista === 'congelados' ? null : vista === 'planilla' ? (
          <>
            <button type="button" onClick={yCerrar(() => onImprimir('seco'))} disabled={sinHoja}
                    style={{ ...boton, opacity: sinHoja ? 0.6 : 1 }}>
              <Printer size={16} /> Imprimir Comida, Aseo y Hogar
            </button>
            <button type="button" onClick={yCerrar(() => onImprimir('chocolates'))} disabled={sinHoja || tiendasConChocolates === 0}
                    style={{ ...boton, ...(sinHoja || tiendasConChocolates === 0 ? OPCION_APAGADA : null) }}>
              <Printer size={16} /> Imprimir Chocolates
              {!sinHoja && tiendasConChocolates === 0 && <span style={{ ...aparte, color: '#64748B' }}>sin chocolates hoy</span>}
            </button>
          </>
        ) : (
          <button type="button" onClick={yCerrar(() => onImprimir())} disabled={sinHoja}
                  style={{ ...boton, opacity: sinHoja ? 0.6 : 1 }}>
            <Printer size={16} /> Imprimir el detalle
          </button>
        )}
        <button type="button" onClick={yCerrar(onBajar)} disabled={sinHoja}
                style={{ ...boton, opacity: sinHoja ? 0.6 : 1 }}><Download size={16} /> Bajar archivo</button>
        {vista !== 'congelados' && (<>
        <button type="button" onClick={yCerrar(onOlas)} disabled={consultandoOlas || !!noRegistrar}
                style={{ ...boton, borderColor: '#A7F3D0', background: '#ECFDF5', color: '#065F46', opacity: consultandoOlas || noRegistrar ? 0.6 : 1 }}>
          <ClipboardCheck size={16} /> {consultandoOlas ? 'Revisando…' : 'Registrar en olas'}
        </button>
        {noRegistrar && <span style={{ fontSize: 12.5, color: '#991B1B', lineHeight: 1.5 }}>{noRegistrar}</span>}
        <button type="button" onClick={yCerrar(onAuditoria)} disabled={consultandoAud}
                style={{ ...boton, borderColor: '#C7D2FE', background: '#EEF2FF', color: '#3730A3', opacity: consultandoAud ? 0.6 : 1 }}>
          <ClipboardCheck size={16} /> Registrar auditoría
        </button>
        </>)}
        <button type="button" onClick={onCerrar}
                style={{ ...boton, justifyContent: 'center', border: 'none', background: 'transparent', color: '#64748B' }}>
          Cerrar
        </button>
      </div>
    </div>
  );
}

/**
 * Lo auditado el día de la hoja sobre movimientos de OTRO día (mockup del 11/12/2026, sección 8).
 * Una auditoría va en la hoja del día de su origen (#889); la de una apertura auditada al día
 * siguiente queda en la hoja de ayer, y hoy, cuando se hizo, no se veía en ningún lado: 65POF, el
 * viernes 11/12. Va al final, como el trabajo de las tiendas que hoy no despachan, con un botón a la
 * hoja de su día. Ver `auditadoDeOtrosDias`.
 */
function BloqueAuditadoOtroDia({ grupos, ahora, onIrADia }: {
  grupos: readonly AuditadoDeOtroDia[];
  ahora: Date | null;
  onIrADia: (dia: string) => void;
}) {
  return (
    <div style={{ borderTop: '2px solid #DDD6FE', padding: '12px 10px 6px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {grupos.map(g => {
        const validadas = g.auditorias.filter(a => a.estado === 'done').length;
        const sinValidar = g.auditorias.length - validadas;
        return (
          <section key={`${g.cod}|${g.dia}`} aria-label={`Auditado hoy en ${g.cod}, movimientos del ${diaCorto(g.dia)}`}
                   style={{ border: '1px solid #DDD6FE', borderRadius: 10, overflow: 'hidden' }}>
            <div style={{ padding: '8px 12px', background: '#F5F3FF', borderBottom: '1px solid #DDD6FE',
                          display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: '#0F172A' }}>Auditado hoy, de otros días</span>
              <span style={{ fontSize: 12, color: '#5B21B6' }}>
                {g.cod} · movimientos del {diaCorto(g.dia)} · {g.auditorias.length} {g.auditorias.length === 1 ? 'auditoría' : 'auditorías'}
                {' · '}{validadas} {validadas === 1 ? 'validada' : 'validadas'}{sinValidar > 0 ? `, ${sinValidar} sin validar` : ''}
              </span>
              <button type="button" onClick={() => onIrADia(g.dia)}
                      style={{ marginLeft: 'auto', minHeight: 32, padding: '0 10px', font: 'inherit', fontSize: 12.5,
                               fontWeight: 700, border: '1.5px solid #7C3AED', borderRadius: 8, background: '#FFFFFF',
                               color: '#5B21B6', cursor: 'pointer' }}>
                Ver la hoja del {diaCorto(g.dia)} →
              </button>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12.5 }}>
                <thead>
                  <tr>
                    {['Movimiento', 'Auditó', 'Asignada–terminada', 'Tiempo', 'Líneas'].map(h => (
                      <th key={h} scope="col" style={{ ...H_TH_FRANJA, textAlign: h === 'Líneas' ? 'right' : 'left' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {g.auditorias.map(a => {
                    const linea = ahora ? lineaDeReloj(a.asignadoEn, a.validadoEn, ahora) : null;
                    const sinValidarEsta = a.estado !== 'done' && !linea;
                    return (
                      <tr key={a.ref}>
                        <td style={{ ...H_TD, fontFamily: 'ui-monospace, monospace' }}>{a.movimiento}</td>
                        <td style={{ ...H_TD, color: '#6D28D9' }}>
                          {a.nombre}
                          {a.corregido && <span style={{ marginLeft: 6, fontSize: 9.5, fontWeight: 700, color: '#3730A3' }}>CORREGIDO</span>}
                        </td>
                        <td style={H_TD}>
                          {sinValidarEsta
                            ? <span style={{ fontSize: 11.5, fontWeight: 600, color: '#B45309' }}>● {textoSinValidar(a.estado)}</span>
                            : linea
                              ? <span><b style={{ color: linea.estado === 'listo' ? '#15803D' : '#B45309' }}>
                                  {linea.estado === 'listo' ? '✓' : '●'}</b> {linea.rango}</span>
                              : (a.hora ?? '—')}
                        </td>
                        <td style={{ ...H_TD, fontFamily: 'ui-monospace, monospace' }}>{linea?.duracion ?? '—'}</td>
                        <td style={{ ...H_TD, fontFamily: 'ui-monospace, monospace', textAlign: 'right' }}>{a.registros}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/**
 * Un Agregado, Extra o Solicitud en la columna de su sección (sección 11 del mockup, 16/12/2026):
 * debajo de los movimientos de esa sección, ocupando «Pickeó» y «Auditó» —no se auditan—, con su
 * etiqueta verde y «no va a olas». La hora va igual que la de un movimiento: `LineaDelReloj`.
 *
 * Hasta el 16/12/2026 iban en una franja bajo la tienda, todos juntos a la izquierda. Esa franja
 * era una FILA y no una columna más porque la tabla ya necesita 1.180 px; esto tampoco agrega
 * columnas: usa las de cada sección.
 */
function CeldaExtra({ x, onCorregir, ahora }: {
  x: ExtraPlanilla;
  onCorregir: (x: ExtraPlanilla) => void;
  ahora: Date | null;
}) {
  const linea = ahora ? lineaDeReloj(x.asignadoEn, x.validadoEn, ahora) : null;
  return (
    <td colSpan={2} className="extra" style={{ ...H_TD, borderLeft: SEPARADOR }} title={x.origin}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <span style={{ ...NUM_EXTRA, minWidth: 30, textAlign: 'right', flex: 'none' }}>{x.registros}</span>
        <span style={CHIP_EXTRA}>{textoEtiquetaExtra(x)}</span>
        <BotonPickerExtra x={x} onCorregir={onCorregir} />
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', paddingLeft: 38 }}>
        {linea && <LineaDelReloj linea={linea} />}
        <span style={{ ...PILL_OLAS, marginLeft: 0 }}>no va a olas</span>
      </div>
    </td>
  );
}

/** Un movimiento de la línea «Sin sección»: productos, qué es, quién lo hizo y cuánto tardó. */
function ItemExtra({ x, onCorregir, ahora }: {
  x: ExtraPlanilla;
  onCorregir: (x: ExtraPlanilla) => void;
  ahora: Date | null;
}) {
  const r = ahora ? relojDe(x.asignadoEn, x.validadoEn, ahora) : null;
  return (
    <div style={{ display: 'inline-flex', gap: 7, alignItems: 'baseline' }} title={x.origin}>
      <span style={NUM_EXTRA}>{x.registros}</span>
      <span style={CHIP_EXTRA}>{textoEtiquetaExtra(x)}</span>
      <BotonPickerExtra x={x} onCorregir={onCorregir} />
      <Contador r={r} />
    </div>
  );
}

/** El nombre, como botón para corregirlo. Igual que `CeldaPicker`, pero para un extra. */
function BotonPickerExtra({ x, onCorregir }: { x: ExtraPlanilla; onCorregir: (x: ExtraPlanilla) => void }) {
  const corregido = x.origen === 'corregido';
  const lineaNombre = lineaDelNombre(x);
  // Sin cuenta no hay tarjeta: igual que en `CeldaPicker`, va como texto.
  if (!x.cuenta) return <span style={x.picker ? undefined : ESTILO_SIN_ASIGNAR}>{x.picker || '— sin asignar'}</span>;
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column' }}>
      <button type="button" className="pk-pick" onClick={() => onCorregir(x)}
              title="Tocar para elegir quién lo hizo"
              style={{
                font: 'inherit', cursor: 'pointer', textAlign: 'left',
                padding: '1px 5px', marginLeft: -5, borderRadius: 5,
                border: corregido ? '1px dashed #FCD34D' : '1px dashed transparent',
                background: corregido ? '#FFFBEB' : 'transparent',
                ...(x.picker ? { color: corregido ? '#92400E' : '#334155' } : ESTILO_SIN_ASIGNAR),
                ...(corregido ? { fontWeight: 700 } : null),
              }}>
        {x.picker || '— sin asignar'}
        {x.apoyo && x.picker && <span className="pk-apoyo-tag" style={{ marginLeft: 6 }}>AP</span>}
      </button>
      {corregido && x.pickerOdoo && (
        <span style={{ fontSize: 10.5, color: '#B45309' }}>Odoo decía: {x.pickerOdoo}</span>
      )}
      {lineaNombre && (
        <span style={{ fontSize: 10.5, color: '#64748B' }}
              title={x.elegido?.por ? `Lo eligió ${x.elegido.por}` : undefined}>
          {lineaNombre}
        </span>
      )}
    </span>
  );
}

/**
 * Lo que se pickeó hoy para tiendas que hoy no despachan: Extra, aperturas, adelantos. Antes se
 * descartaba sin aviso (`movimientosDesdeOdoo` solo toma cada tienda en su día). Tampoco va a olas.
 */
function BloqueFueraDelDia({ extras, onCorregir }: {
  extras: ExtraPlanilla[];
  onCorregir: (x: ExtraPlanilla) => void;
}) {
  const total = extras.reduce((s, x) => s + x.registros, 0);
  return (
    <div style={{ borderTop: '2px solid #CBD5E1', padding: '12px 0 4px' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', padding: '0 10px 8px' }}>
        <span style={{ fontSize: 12.5, fontWeight: 800, color: '#0F172A' }}>Tiendas que hoy no despachan</span>
        <span style={PILL_OLAS}>no va a olas</span>
        <span style={{ fontSize: 11.5, color: '#64748B' }}>
          Trabajo de hoy para tiendas que no están en el calendario: Extra, aperturas, adelantos.
        </span>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ background: '#F8FAFC' }}>
            <th style={TH}>Tienda</th><th style={TH}>Qué es</th><th style={TH}>Usuario</th>
            <th style={TH_DER}>Registros</th><th style={TH}>Inicio</th><th style={TH}>Validado</th>
            <th style={TH_DER}>Duración</th>
          </tr>
        </thead>
        <tbody>
          {extras.map((x, i) => {
            const nueva = i === 0 || extras[i - 1].cod !== x.cod;
            return (
              <tr key={x.ref} className="fila"
                  style={{ borderBottom: '1px solid #F1F5F9', borderTop: nueva && i > 0 ? '1px solid #E2E8F0' : undefined }}>
                <td style={{ ...TD, fontFamily: 'ui-monospace, monospace', fontWeight: 700, color: '#1E40AF' }}>
                  {nueva ? x.cod : ''}
                </td>
                <td style={TD}><span style={CHIP_EXTRA} title={x.origin}>{x.etiqueta}</span></td>
                <td style={TD}><BotonPickerExtra x={x} onCorregir={onCorregir} /></td>
                <td style={TD_DER}>{x.registros}</td>
                <td style={{ ...TD, fontFamily: 'ui-monospace, monospace' }}>{horaChile(x.asignadoEn) || '—'}</td>
                <td style={{ ...TD, fontFamily: 'ui-monospace, monospace' }}>{horaChile(x.validadoEn) || '—'}</td>
                <td style={{ ...TD_DER, color: '#475569' }}>{formatearDuracion(duracionMinutos(x.asignadoEn, x.validadoEn))}</td>
              </tr>
            );
          })}
          <tr style={{ background: '#F8FAFC', borderTop: '2px solid #CBD5E1' }}>
            <td style={{ ...TH, padding: '7px 10px' }}>Total</td><td /><td />
            <td style={TD_DER}>{total}</td><td /><td /><td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/**
 * La celda de la columna «Auditor».
 *
 * Vacía cuando nadie auditó, que son siete de cada diez: un «sin auditar» repetido sería más
 * tinta que dato, y la planilla ya usa el punto gris para «acá no hay nada».
 *
 * El cartel ámbar cuando el auditor es la misma cuenta que pickeó NO es un error del sistema:
 * pasa poco y puede pasar. Solo conviene que se vea.
 */
function CeldaAuditor({ quienes, cuentasDelPicker, onCorregir, ahora, fechaHoja }: {
  quienes: readonly AuditorCelda[];
  cuentasDelPicker: readonly string[];
  /** El reloj compartido, para la línea de la auditoría. `null` = todavía no montó. */
  ahora: Date | null;
  /** «¿Quién auditó?»: el nombre se toca igual que el del picker. */
  onCorregir: (a: AuditorCelda) => void;
  /** El día de los movimientos de la fila: si la auditoría se hizo otro día, se dice cuál. */
  fechaHoja?: string;
}) {
  if (quienes.length === 0) return <span style={{ color: '#CBD5E1' }}>·</span>;
  return (
    <div style={{ display: 'grid', gap: 3 }}>
      {quienes.map(a => {
        const solo = seAuditoSolo(cuentasDelPicker, a);
        // Desde cuándo y hasta cuándo, igual que el picker: la hora de inicio es la creación de
        // su tanda (`auditores.ts`). Sin ella queda como antes, la cuenta y la hora de validación.
        const linea = ahora ? lineaDeReloj(a.asignadoEn, a.validadoEn, ahora) : null;
        // Una auditoría sola (`filasDeCelda`) trae además su estado y sus líneas. La que sigue
        // asignada sin tanda no tiene desde cuándo medir: se dice que falta validarla.
        const sola = 'registros' in a ? (a as AuditoriaFila) : null;
        const sinValidar = !!sola && sola.estado !== 'done' && !linea;
        const detalle = [fechaHoja ? diaSiDistinto(a.validadoEn ?? a.asignadoEn ?? null, fechaHoja) : null,
                         sola?.registros ? `${sola.registros} lín` : null, a.cuenta].filter(Boolean).join(' · ');
        return (
          <div key={`${a.cuenta}|${sola?.ref ?? ''}`} style={{ display: 'grid', gap: 1 }}>
            {/* La cuenta va debajo del reloj: es lo que dice Odoo, y cuando el nombre está
                corregido es lo único que muestra de quién era la cuenta. */}
            <button type="button" className="pk-pick" onClick={() => onCorregir(a)}
                    title={a.corregido ? `Corregido en la Planilla. Odoo dice ${a.nombreOdoo}. Tocar para cambiar.`
                                       : 'Tocar para elegir quién auditó'}
                    style={{ font: 'inherit', cursor: 'pointer', textAlign: 'left', justifySelf: 'start',
                             padding: '1px 5px', marginLeft: -5, borderRadius: 5, fontSize: 12.5,
                             border: a.corregido ? '1px dashed #C7D2FE' : '1px dashed transparent',
                             background: a.corregido ? '#EEF2FF' : 'transparent',
                             color: a.corregido ? '#3730A3' : solo ? '#B45309' : '#6D28D9',
                             fontWeight: a.corregido ? 700 : 400 }}>
              {a.nombre || a.cuenta}
              {a.corregido && (
                <span style={{ marginLeft: 6, fontSize: 9.5, fontWeight: 700, letterSpacing: '0.04em',
                               textTransform: 'uppercase', color: '#3730A3', background: '#fff',
                               border: '1px solid #C7D2FE', borderRadius: 4, padding: '0 4px' }}>corregido</span>
              )}
            </button>
            {linea && <LineaDelReloj linea={linea} />}
            {sinValidar && <span style={{ fontSize: 11, fontWeight: 600, color: '#B45309' }}>● {textoSinValidar(sola?.estado ?? '')}</span>}
            <span style={{ color: '#94A3B8', fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
              {detalle}{!linea && a.hora ? ` · ${a.hora}` : ''}
            </span>
            {solo && (
              <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.04em',
                             textTransform: 'uppercase', color: '#B45309', background: '#FEF3C7',
                             borderRadius: 4, padding: '1px 5px', justifySelf: 'start' }}>
                mismo que pickeó
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** El detalle: una fila por movimiento, con horas y duración. */
function TablaDetalle({ movimientos, onCorregir }: {
  movimientos: MovimientoPlanilla[];
  onCorregir: (celda: CeldaPlanilla, cod: string, seccion: SeccionPlanilla) => void;
}) {
  const filas = [...movimientos].sort(porAsignacion);
  return (
    <div className="pk-hoja" style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 11,
                  flex: 1, minHeight: 0, overflow: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0' }}>
            <th style={TH}>Tienda</th><th style={TH}>Sección</th><th style={TH}>Usuario</th>
            <th style={TH_DER}>Registros</th>
            <th style={TH}>Inicio</th><th style={TH}>Validado</th>
            <th style={TH_DER}>Duración</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((m, i) => {
            const dur = duracionMinutos(m.asignadoEn, m.validadoEn);
            const largo = dur !== null && dur >= 180;
            return (
              <tr key={`${m.cod}-${m.seccion}-${i}`} className="fila"
                  style={{ borderBottom: '1px solid #F1F5F9' }}>
                <td style={{ ...TD, fontFamily: 'ui-monospace, monospace', fontWeight: 700, color: '#1E40AF' }}>{m.cod}</td>
                <td style={TD}>{m.seccion}</td>
                <td style={TD}>
                  {/* El mismo botón que en la matriz: el picker se corrige desde las dos vistas. */}
                  <CeldaPicker
                    celda={{ registros: m.registros, picker: m.picker, ref: m.ref,
                             id: m.id, origen: m.origen, pickerOdoo: m.pickerOdoo,
                             cuenta: m.cuenta, apoyo: m.apoyo, elegido: m.elegido }}
                    cod={m.cod} seccion={m.seccion} onCorregir={onCorregir} />
                </td>
                <td style={{ ...TD_DER, fontWeight: 700 }}>{m.registros}</td>
                <td style={{ ...TD, fontFamily: 'ui-monospace, monospace' }}>{horaChile(m.asignadoEn) || '—'}</td>
                <td style={{ ...TD, fontFamily: 'ui-monospace, monospace' }}>{horaChile(m.validadoEn) || '—'}</td>
                <td className={largo ? 'largo' : undefined}
                    style={{ ...TD_DER, color: largo ? '#92400E' : '#475569' }}>
                  {formatearDuracion(dur)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// `sticky` va en cada celda y no en el `<thead>`: con `border-collapse: collapse` un thead
// pegado no funciona en todos los navegadores, y las celdas sí. El fondo es obligatorio, o las
// filas se ven por debajo al scrollear.
/**
 * El nombre de la celda, como botón.
 *
 * Es un botón y no un texto con onClick: así se llega con el teclado y los lectores de pantalla
 * dicen que se puede activar. Abre «¿Quién lo hizo?» (`CuadroQuienLoHizo`), que elige para la
 * tienda + cuenta del día. Una celda sin referencia de Odoo o sin cuenta no tiene tarjeta a la que
 * ponerle nombre, y se muestra como texto.
 */
function CeldaPicker({ celda, cod, seccion, ahora, verHoras = false, largas = SIN_LARGAS, onDetalle, onCorregir }: {
  celda: CeldaPlanilla;
  cod: string;
  seccion: SeccionPlanilla;
  /** El reloj compartido. `null` = todavía no montó, y entonces no se dibuja contador. */
  ahora?: Date | null;
  /** «Horas»: la línea del reloj y de dónde salió el nombre van bajo el nombre, como antes del 27/12/2026. */
  verHoras?: boolean;
  /** Las tandas de la alerta de 2 h 30: su celda va en rojo. */
  largas?: ReadonlyMap<string, number>;
  /** Tocar el nombre abre el detalle, con las horas y «Cambiar nombre». */
  onDetalle?: (d: DetalleAbierto) => void;
  /** En el Detalle las horas ya van en sus columnas: tocar el nombre va directo a «¿Quién lo hizo?». */
  onCorregir?: (celda: CeldaPlanilla, cod: string, seccion: SeccionPlanilla) => void;
}) {
  const corregido = celda.origen === 'corregido';
  const bo = celda.backorderDe;
  // Un backorder sin picker NO es trabajo sin empezar: es lo que quedó de un movimiento que ya se
  // validó, y Odoo lo creó solo. Mostrarlo como «— sin asignar» en naranja era leerlo al revés.
  const texto = celda.picker || (bo ? `↳ ${textoBackorder(bo)}` : '— sin asignar');
  const estiloTexto = celda.picker ? undefined : bo ? ESTILO_RESTO : ESTILO_SIN_ASIGNAR;
  const est = estadoCompacto(celda, ahora ?? null, largas);
  const linea = est.linea;
  const lineaNombre = lineaDelNombre(celda);
  // Lo que corre dice su tiempo en la misma línea: ámbar en curso (sin «Horas»: con «Horas» lo trae la línea), y
  // rojo siempre que su tanda pasó las 2 h 30, porque es el tiempo de la TANDA y no el del movimiento. Ver
  // `planilla/celdaCompacta.ts`.
  const marca = est.marca === 'alerta' || (est.marca === 'curso' && !verHoras) ? (
    <span title={est.marca === 'alerta' ? `Su tanda lleva ${est.tiempo} abierta: pasó las 2 h 30` : `En curso: lleva ${est.tiempo}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 6, whiteSpace: 'nowrap', fontSize: 11.5,
                   fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: est.marca === 'alerta' ? '#B91C1C' : '#B45309' }}>
      <span className="pk-latido" aria-hidden="true"
            style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', flex: 'none' }} />
      {est.tiempo}
    </span>
  ) : null;
  // El fondo dice el estado en los DOS modos (28/12): con «Horas» antes se apagaba el ámbar.
  const fondo = FONDO_MARCA[est.marca];
  const accion = onCorregir ? 'Tocar para elegir quién lo hizo' : 'Tocar para ver sus horas o cambiar el nombre';
  const abrir = (el: HTMLElement) => {
    if (onCorregir) { onCorregir(celda, cod, seccion); return; }
    const r = el.getBoundingClientRect();
    onDetalle?.({ celda, cod, seccion, lineaNombre, porQuien: celda.elegido?.por ?? null,
                nota: bo ? tituloBackorder(bo) : null, ancla: { left: r.left, top: r.top, bottom: r.bottom } });
  };

  // El número y el nombre en la MISMA línea, alineados por su base. El número va en tipografía
  // tabular y con ancho mínimo para que las unidades de todas las filas queden en columna
  // aunque el nombre de al lado sea más largo.
  const numero = (
    <span style={{ fontFamily: 'ui-monospace, monospace', fontVariantNumeric: 'tabular-nums',
                   fontWeight: 700, color: '#0F172A', minWidth: 30, textAlign: 'right',
                   flex: 'none' }}>{celda.registros}</span>
  );

  // Sin cuenta no hay tarjeta a la que ponerle nombre: una línea agregada a mano, un movimiento que
  // nadie tomó todavía, o un resto que Odoo creó sin responsable. Va como texto, no como botón.
  if (!celda.ref || !celda.cuenta) return (
    <div className="mov" data-pl-cod={cod} data-pl-tanda={celda.tanda} style={{ background: fondo, borderRadius: 5 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
        {numero}<span style={estiloTexto} title={bo ? tituloBackorder(bo) : undefined}>{texto}</span>
        {celda.apoyo && celda.picker && <span className="pk-apoyo-tag">AP</span>}
        {marca}
      </div>
      {verHoras && linea && <LineaDelReloj linea={linea} />}
    </div>
  );
  return (
    <div className="mov" data-pl-cod={cod} data-pl-tanda={celda.tanda}
         style={{ display: 'flex', gap: 8, alignItems: 'baseline', background: fondo, borderRadius: 5 }}>
      {numero}
      <div style={{ minWidth: 0 }}>
      {/* El borde aparece al pasar el mouse, no antes. Con 29 tiendas × 4 secciones, cien
          recuadros punteados fijos eran más tinta que datos — por eso el estilo B los saca.
          La afordancia no se pierde: `pk-pick:hover` pone el borde y el fondo, y
          `:focus-visible` hace lo mismo para quien llega con el teclado. */}
      {/* El nombre en una línea y el tiempo al lado (o debajo, si no cabe): el número queda a la altura del nombre. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline' }}>
      <button type="button" className="pk-pick" onClick={e => abrir(e.currentTarget)}
              title={bo
                // Las dos cosas: qué es esta línea Y que se puede tocar. Dejando solo la
                // explicación del resto, la celda perdía la única señal de que es un botón.
                ? `${tituloBackorder(bo)} · ${accion}.`
                : accion}
              style={{
                font: 'inherit', cursor: 'pointer', textAlign: 'left', whiteSpace: 'nowrap',
                padding: '1px 5px', marginLeft: -5, borderRadius: 5,
                // Corregido SÍ lleva borde siempre: es una marca de que ese nombre no es el que
                // dijo Odoo, y eso tiene que verse sin pasar el mouse por encima.
                border: corregido ? '1px dashed #FCD34D' : '1px dashed transparent',
                background: corregido ? '#FFFBEB' : 'transparent',
                ...(celda.picker ? { color: corregido ? '#92400E' : '#334155' } : estiloTexto),
                ...(corregido ? { fontWeight: 700 } : null),
              }}>
        {texto}
        {/* La marca va DENTRO del botón: es parte del nombre, y así el borde al pasar el mouse
            encierra las dos cosas en vez de cortar entre el nombre y la marca. */}
        {celda.apoyo && celda.picker && <span className="pk-apoyo-tag" style={{ marginLeft: 6 }}>AP</span>}
      </button>
      {marca}
      </div>
      {bo && celda.picker && (
        // Con picker, el nombre manda y la marca va debajo: igual hay que saber que esta línea
        // es el resto de otra y no un segundo movimiento entero.
        <div title={tituloBackorder(bo)} style={{ fontSize: 10.5, color: '#1E40AF' }}>
          ↳ {textoBackorder(bo)}
        </div>
      )}
      {corregido && celda.pickerOdoo && (
        // El nombre original queda A LA VISTA: la hoja no reemplaza en silencio lo que dijo Odoo.
        <div style={{ fontSize: 10.5, color: '#B45309' }}>Odoo decía: {celda.pickerOdoo}</div>
      )}
      {verHoras && lineaNombre && (
        // Igual que «Odoo decía»: el nombre no es el del dueño de la cuenta, y se dice de dónde y
        // cuándo salió —y de qué tanda, si la cuenta tuvo otra en la tienda—. Quién lo eligió va al
        // pasar el mouse: es dato de consulta, no de lectura.
        <div style={{ fontSize: 10.5, color: '#64748B' }}
             title={celda.elegido?.por ? `Lo eligió ${celda.elegido.por}` : undefined}>
          {lineaNombre}
        </div>
      )}
      {verHoras && linea && <LineaDelReloj linea={linea} />}
      </div>
    </div>
  );
}

/**
 * La línea del reloj de una celda: «✓ 08:24–10:24 · 2 h 00» o «● desde 10:33 · 1 h 18». Pedida el
 * 02/12/2026 (fila 5 del mockup): además del tiempo, la hora de asignación y la de validación. El
 * punto que late y la tilde son dos formas distintas, no solo dos colores, por lo mismo que
 * `Contador`. La duración baja a la línea siguiente si la celda es angosta.
 */
/**
 * La celda a la que llevó un nombre de los avisos late en azul dos segundos (28/12/2026). Con «reducir movimiento»
 * el anillo queda quieto el mismo tiempo. Sin la animación del navegador no se marca, y la tabla igual se corre.
 */
function resaltar(el: HTMLElement, quieto: boolean) {
  if (typeof el.animate !== 'function') return;
  const anillo = '0 0 0 3px #2563EB, 0 0 0 7px rgba(37,99,235,.25)';
  el.animate(quieto
    ? [{ boxShadow: anillo }, { boxShadow: anillo }]
    : [{ boxShadow: anillo }, { boxShadow: '0 0 0 3px #2563EB, 0 0 0 12px rgba(37,99,235,0)' }, { boxShadow: anillo }],
  { duration: quieto ? 2200 : 1100, iterations: quieto ? 1 : 2 });
}

function LineaDelReloj({ linea }: { linea: LineaReloj }) {
  const corre = linea.estado === 'corre';
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 5, fontSize: 11,
                  fontVariantNumeric: 'tabular-nums', color: '#334155' }}
         title={corre ? `En curso ${linea.rango}, lleva ${linea.duracion}`
                      : `Asignado y validado ${linea.rango}, tardó ${linea.duracion}`}>
      <span style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        {corre
          ? <span className="pk-latido" aria-hidden="true"
                  style={{ width: 6, height: 6, borderRadius: '50%', background: '#B45309', flex: 'none' }} />
          : <span aria-hidden="true" style={{ fontWeight: 700, color: '#15803D' }}>✓</span>}
        <span className="sr-only">{corre ? 'En curso,' : 'Validado,'}</span>
        {linea.rango}
      </span>
      <span style={{ whiteSpace: 'nowrap', color: '#64748B' }}>· {linea.duracion}</span>
    </div>
  );
}

const COLOR_ESTADO: Record<EstadoTienda, string> = { lista: '#15803D', 'en-curso': '#B45309', 'sin-empezar': '#64748B' };
const TITULO_ESTADO: Record<EstadoTienda, string> = {
  lista: 'Lista: todo validado', 'en-curso': 'En curso', 'sin-empezar': 'Sin empezar',
};

/** La primera columna: el estado de la tienda y, debajo, el número de fila. */
function CeldaEstado({ e, n }: { e: EstadoTienda | null; n: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
      {e && (
        <span role="img" aria-label={TITULO_ESTADO[e]} title={TITULO_ESTADO[e]}
              style={{ fontSize: 14, fontWeight: 800, lineHeight: 1, color: COLOR_ESTADO[e] }}>
          {SIMBOLO_ESTADO[e]}
        </span>
      )}
      <span>{n}</span>
    </div>
  );
}

/**
 * Las tiendas por estado, como filtro, y las auditorías del día (fila 5 del mockup). Cuentan sobre
 * el día entero, igual que las pastillas de zona: sobre lo filtrado, al elegir «listas» las otras
 * dirían 0 y no habría cómo volver.
 */
function BarraEstados({ porEstado, estados, onAlternar, auditorias }: {
  porEstado: Record<EstadoTienda, number>;
  estados: ReadonlySet<EstadoTienda>;
  onAlternar: (e: EstadoTienda) => void;
  auditorias: { validadas: number; enCurso: number };
}) {
  const BORDE: Record<EstadoTienda, string> = { lista: '#A7F3D0', 'en-curso': '#FDE68A', 'sin-empezar': '#CBD5E1' };
  const PILDORA = { padding: '4px 12px', borderRadius: 999, border: '1px solid #DDD6FE', background: '#fff',
                    fontWeight: 700 } as const;
  return (
    <div style={{ flexShrink: 0, margin: '8px 16px 0', display: 'flex', gap: 8, alignItems: 'center',
                  flexWrap: 'wrap', fontSize: 12.5 }}>
      <div role="group" aria-label="Filtrar tiendas por estado"
           style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 700, color: '#475569' }}>Tiendas</span>
        {ESTADOS_TIENDA.map(e => {
          const activo = estados.has(e);
          const vacio = porEstado[e] === 0 && !activo;
          return (
            <button key={e} type="button" aria-pressed={activo} disabled={vacio} onClick={() => onAlternar(e)}
                    style={{ minHeight: 30, padding: '0 12px', font: 'inherit', fontSize: 12.5, fontWeight: 700,
                             cursor: vacio ? 'default' : 'pointer', borderRadius: 999,
                             border: `1px solid ${activo ? COLOR_ESTADO[e] : BORDE[e]}`,
                             background: activo ? COLOR_ESTADO[e] : '#fff', color: activo ? '#fff' : COLOR_ESTADO[e],
                             opacity: vacio ? 0.45 : 1 }}>
              {SIMBOLO_ESTADO[e]} {textoEstado(e, porEstado[e])}
            </button>
          );
        })}
      </div>
      <span aria-hidden="true" style={{ width: 1, alignSelf: 'stretch', background: '#E2E8F0', margin: '0 4px' }} />
      <div role="group" aria-label="Auditorías del día"
           style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 700, color: '#6D28D9' }}>Auditorías</span>
        <span style={{ ...PILDORA, color: '#15803D' }}>
          ✓ {auditorias.validadas} {auditorias.validadas === 1 ? 'validada' : 'validadas'}
        </span>
        <span style={{ ...PILDORA, color: '#B45309' }}>● {auditorias.enCurso} en curso</span>
      </div>
    </div>
  );
}

/**
 * El contador de la celda: corre desde que se asignó y se detiene al validar.
 *
 * El punto que late dice «esto sigue en curso» sin leer el número, y la tilde dice «terminó».
 * Son dos símbolos distintos además de dos colores: el naranja y el verde no se distinguen para
 * una de cada doce personas, y en la hoja impresa no hay color en absoluto.
 *
 * No se dibuja nada cuando no hay hora de asignación. Un «0 min» ahí sería mentira: el
 * movimiento no tardó nada, todavía no se le dio a nadie.
 */
function Contador({ r }: { r: ReturnType<typeof relojDe> | null }) {
  if (!r || r.estado === 'sin-datos') return null;
  const corre = r.estado === 'corre';
  return (
    <div style={{ fontSize: 10.5, fontFamily: 'ui-monospace, monospace', fontWeight: 600,
                  display: 'flex', gap: 4, alignItems: 'center',
                  color: corre ? '#B45309' : '#15803D' }}
         title={corre ? `En curso desde hace ${r.texto}`
                      : `Validado — tardó ${r.texto}`}>
      {corre
        ? <span className="pk-latido" style={{ width: 6, height: 6, borderRadius: '50%',
                                               background: 'currentColor', flex: 'none' }} />
        : <span aria-hidden="true">✓</span>}
      {r.texto}
    </div>
  );
}

const TH       = { position: 'sticky', top: 0, zIndex: 1, background: '#F8FAFC',
                   padding: '7px 10px', fontSize: 10, fontWeight: 800, textTransform: 'uppercase',
                   letterSpacing: '.06em', color: '#475569', textAlign: 'left',
                   boxShadow: 'inset 0 -2px 0 #E2E8F0' } as const;
const TH_DER   = { ...TH, textAlign: 'right', padding: '7px 6px' } as const;
// 4 px de relleno y no 6: son 4 px menos por tienda y con 29 filas se nota al scrollear. El alto
// de la celda lo sigue fijando el botón del picker, que tiene su propio borde.
const TD       = { padding: '4px 10px', color: '#334155', verticalAlign: 'top' } as const;
const TD_DER   = { padding: '4px 6px', textAlign: 'right', color: '#0F172A', verticalAlign: 'top',
                   fontWeight: 700, fontVariantNumeric: 'tabular-nums' } as const;
// La Planilla como hoja de cálculo (sección 8 del mockup, 11/12/2026): todas las celdas con borde y
// las secciones separadas por una línea más marcada —hasta ahí era una línea casi blanca, #F1F5F9—.
// Cada celda de una sección lleva el número Y el nombre, con los mismos 4 px de relleno de `TD`.
// Son propios de esa tabla: la vista Detalle sigue con los de arriba.
/** Lo que dice una auditoría sin validar, con la palabra de Odoo: «Listo» es asignada, el resto espera. */
function textoSinValidar(estado: string): string {
  return estado === 'assigned' ? 'asignada · sin validar' : 'en espera en Odoo · sin validar';
}

const LINEA       = '1px solid #CBD5E1';
const SEPARADOR   = '2px solid #64748B';
const ANCHO_EST   = 44;
const H_TH        = { position: 'sticky', top: 0, zIndex: 2, background: '#E2E8F0', height: 30, boxSizing: 'border-box',
                      padding: '7px 10px', fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase',
                      letterSpacing: '.06em', color: '#334155', textAlign: 'left', border: LINEA } as const;
// La segunda fila del encabezado se pega DEBAJO de la primera, no encima: por eso su `top`.
const H_TH_SUB    = { ...H_TH, top: 30, height: 26, padding: '5px 10px', background: '#F1F5F9', fontSize: 10,
                      color: '#64748B' } as const;
const H_TD        = { padding: '4px 10px', color: '#334155', verticalAlign: 'top', border: LINEA } as const;
const H_TD_NUM    = { ...H_TD, padding: '4px 4px', textAlign: 'center', color: '#94A3B8', fontSize: 10.5 } as const;
// El estado y la tienda quedan a la vista al correr la hoja a la derecha, como una columna
// inmovilizada. Su fondo va por la clase `fija` (marco.css), para que el rayado y el resalte sigan.
const FIJA_EST    = { position: 'sticky', left: 0, zIndex: 1, width: ANCHO_EST, minWidth: ANCHO_EST } as const;
// La tienda lleva ancho fijo para que la columna fija no cambie de ancho de una fila a otra. Desde el 27/12/2026
// no lleva la columna Tipo al lado ni las líneas «N movimientos / N auditados»: 104 alcanza para el código,
// la marca URGENCIA y «+ 12 agregados» a 10,5 px.
const ANCHO_TIENDA = 104;
const FIJA_TIENDA = { position: 'sticky', left: ANCHO_EST, zIndex: 1, width: ANCHO_TIENDA, minWidth: ANCHO_TIENDA } as const;
/** URGENCIA en la columna Tipo: negra, como en la hoja impresa y la banda de la etiqueta. */
const CHIP_URGENCIA = { display: 'inline-block', background: '#111827', color: '#FFFFFF', fontSize: 11,
                        fontWeight: 800, letterSpacing: '.08em', padding: '3px 8px', borderRadius: 4 } as const;
/** La marca bajo el código de la tienda: más chica, para caber en los 104 px de la columna. */
const CHIP_URGENCIA_CHICO = { ...CHIP_URGENCIA, fontSize: 9.5, padding: '2px 6px' } as const;
const CHIP_APERTURA = { ...CHIP_URGENCIA_CHICO, background: '#475569' } as const;
/** Sin alerta (otro día, o el Detalle): ninguna tanda en rojo. */
const SIN_LARGAS: ReadonlyMap<string, number> = new Map();
const FONDO_TOTAL = { background: '#F1F5F9', borderTop: SEPARADOR } as const;
const H_TH_FRANJA = { padding: '5px 10px', fontSize: 10, fontWeight: 800, textTransform: 'uppercase',
                      letterSpacing: '.07em', color: '#475569', background: '#F1F5F9', border: LINEA } as const;
// El fondo de cada celda según su estado (`estadoCompacto`). El verde de lo validado (28/12/2026) es más verde y más
// oscuro que el verde azulado de Agregados/Extra (#F0FDFA), para que no se confundan. La ✓ de la línea de horas se
// queda, y lo en curso lleva además el punto y su tiempo: no se lee solo por el color.
const FONDO_MARCA: Record<MarcaCelda, string | undefined> = {
  nada: undefined, curso: '#FEF3C7', alerta: '#FDE2E0', validado: '#E3F5E8',
};
const BORDE_MUESTRA: Record<Exclude<MarcaCelda, 'nada'>, string> = { curso: '#FCD34D', alerta: '#F5A3A3', validado: '#A7D8B5' };

/** El cuadradito de la leyenda, con el mismo fondo que la celda. */
function MuestraFondo({ marca }: { marca: Exclude<MarcaCelda, 'nada'> }) {
  return (
    <span aria-hidden="true" style={{ display: 'inline-block', width: 18, height: 12, borderRadius: 3, background: FONDO_MARCA[marca],
                                      border: `1px solid ${BORDE_MUESTRA[marca]}`, verticalAlign: '-1px', marginRight: 5 }} />
  );
}

const ESTILO_SIN_ASIGNAR = { color: '#B45309', fontStyle: 'italic', fontWeight: 600 } as const;
// Azul y no el naranja de «sin asignar»: el naranja es la alarma de trabajo que nadie tomó, y un
// resto de un movimiento ya validado no es eso.
const ESTILO_RESTO = { color: '#1E40AF', fontWeight: 600 } as const;
// Agregados, Extra y Solicitudes: un verde azulado tenue, para que se lean como algo aparte de las
// cuatro secciones sin competir con ellas. El fondo va por la clase `extra` (marco.css).
const ETIQUETA_FRANJA = { fontSize: 10, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase',
                          color: '#0F766E', whiteSpace: 'nowrap' } as const;
const PILL_OLAS = { display: 'inline-block', marginLeft: 6, padding: '1px 6px', borderRadius: 999, fontSize: 9,
                    fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase', color: '#0F766E',
                    border: '1px solid #5EEAD4', background: '#fff' } as const;
const CHIP_EXTRA = { fontSize: 11, fontWeight: 700, color: '#0F766E', background: '#F0FDFA',
                     border: '1px solid #99F6E4', borderRadius: 4, padding: '0 5px', whiteSpace: 'nowrap' } as const;
const NUM_EXTRA = { fontFamily: 'ui-monospace, monospace', fontVariantNumeric: 'tabular-nums', fontWeight: 700,
                    color: '#0F172A' } as const;

/** Cómo va la copia del día a «Productividad pickers · Respaldo». */
type EstadoRespaldo =
  | { estado: 'copiando' }
  | { estado: 'listo'; escritas: Partial<Record<PestanaRespaldo, EscritasPorPestana>>; url: string | null;
      /** El día se copió, pero «Bono» y «Días hábiles» no se pudieron poner al día: por qué. */
      sinCompletar: string | null }
  | { estado: 'corregido'; error: string; copiarIgual: () => void }
  | { estado: 'error'; error: string };

/** La línea del respaldo en el cuadro de olas: copiando, listo (con cuánto se escribió) o el error. */
function AvisoRespaldo({ respaldo, onRespaldar }: { respaldo: EstadoRespaldo | null; onRespaldar: () => void }) {
  if (!respaldo) return null;
  if (respaldo.estado === 'copiando') {
    return (
      <div style={CAJA_RESPALDO}>
        <Loader2 size={14} style={{ animation: 'spin 1s linear infinite', flex: 'none' }} />
        Copiando el día al respaldo de productividad…
      </div>
    );
  }
  if (respaldo.estado === 'error') {
    // Lo registrado en olas no depende de esto: queda escrito igual, y el respaldo se reintenta.
    return (
      <div style={{ ...CAJA_RESPALDO, background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B' }}>
        <span style={{ flex: 1, minWidth: 0 }}><strong>No se pudo copiar al respaldo.</strong> {respaldo.error}</span>
        <button type="button" onClick={onRespaldar} style={BTN_SEC}>Reintentar</button>
      </div>
    );
  }
  if (respaldo.estado === 'corregido') {
    return (
      <div style={{ ...CAJA_RESPALDO, background: '#FFFBEB', border: '1px solid #FDE68A', color: '#78350F' }}>
        <span style={{ flex: 1, minWidth: 0 }}><strong>No se copió al respaldo.</strong> {respaldo.error}</span>
        <button type="button" onClick={respaldo.copiarIgual} style={BTN_SEC}>Copiar igual y borrar lo corregido</button>
      </div>
    );
  }
  const reemplazadas = filasReemplazadas(respaldo.escritas);
  const faltan = columnasFaltantes(respaldo.escritas);
  return (
    <div style={{ ...CAJA_RESPALDO, display: 'block' }}>
      <div><strong>✓ Copiado al respaldo:</strong> {textoRespaldoListo(respaldo.escritas)}.</div>
      {reemplazadas > 0 && (
        <div style={{ marginTop: 3, color: '#475569' }}>El día ya estaba copiado: se reemplazó, no se duplicó.</div>
      )}
      {faltan.length > 0 && (
        <div style={{ marginTop: 3, color: '#92400E' }}>
          La planilla no tiene {faltan.length === 1 ? 'la columna' : 'las columnas'}{' '}
          {faltan.map(c => `«${c}»`).join(', ')}: eso no se copió.
        </div>
      )}
      {respaldo.sinCompletar && (
        <div style={{ marginTop: 3, color: '#92400E' }}>
          Los movimientos quedaron, pero las pestañas del bono no se pudieron poner al día: {respaldo.sinCompletar}.
          Vuelve a copiar el día más tarde.
        </div>
      )}
      {respaldo.url && (
        <a href={respaldo.url} target="_blank" rel="noreferrer"
           style={{ display: 'inline-block', marginTop: 5, fontWeight: 700, color: '#1E40AF' }}>
          Abrir «Productividad pickers · Respaldo»
        </a>
      )}
    </div>
  );
}

const CAJA_RESPALDO = {
  margin: '-4px 0 14px', padding: '10px 13px', background: '#F8FAFC', border: '1px solid #CBD5E1',
  borderRadius: 10, fontSize: 12.5, color: '#1E293B', lineHeight: 1.55,
  display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
} as const;

/** Lo que devuelve `/api/planilla-olas`, en sus dos modos y en sus fallas. */
interface RespuestaOlas {
  ok: boolean;
  modo?: 'previo' | 'escrito';
  motivo?: 'sin-bloque' | 'sin-permiso';
  error?: string;
  fecha?: string;
  celdas?: number;
  bloque?: { desde: number; hasta: number; filas: number };
  escrituras?: Escritura[];
  avisos?: Aviso[];
  filasAEscribir?: number;
  /** El día no está en la hoja pero se puede armar con las tiendas del calendario. */
  puedeCrear?: boolean;
  /** En palabras, qué se crearía: «91 filas: 29 tiendas × 3 secciones…». */
  aCrear?: string | null;
}

/**
 * El cuadro del registro en «Abastecimiento por Olas».
 *
 * Muestra PRIMERO lo que no se va a poder hacer y después lo que sí. Al revés, un «87 celdas
 * listas» en grande haría que nadie leyera los tres avisos de abajo, que son justamente las
 * filas que van a quedar sin registrar y que alguien tiene que escribir a mano.
 */
function CuadroOlas({ r, fecha, trabajando, bloqueo, onCerrar, onConfirmar, onCrear, respaldo, onRespaldar }: {
  r: RespuestaOlas;
  fecha: string;
  trabajando: boolean;
  /** Por qué no se puede confirmar ahora, o `null`. Ver `porQueNoRegistrar`. */
  bloqueo: string | null;
  onCerrar: () => void;
  onConfirmar: () => void;
  /** Armar el bloque del día y registrarlo en la misma pasada. */
  onCrear: () => void;
  /** Cómo va la copia del día al respaldo de productividad. */
  respaldo: EstadoRespaldo | null;
  /** Copiar el día al respaldo: después de registrar lo hace solo; esto es para reintentar, o para
   *  un día que ya estaba registrado y no tiene nada nuevo que escribir. */
  onRespaldar: () => void;
}) {
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [onCerrar]);

  const escrito = r.modo === 'escrito';
  const n = r.filasAEscribir ?? 0;
  const celdas = r.escrituras?.length ?? 0;
  // Una cuenta con dos personas no deja filas sin escribir: va en su propio recuadro, y el de «filas
  // sin registrar» cuenta solo lo que de verdad hay que escribir a mano. Ver `cuentaCompartida.ts`.
  const compartidas = (r.avisos ?? []).filter(a => a.tipo === 'cuenta-compartida');
  const avisos = (r.avisos ?? []).filter(a => a.tipo !== 'cuenta-compartida');

  return (
    <div role="dialog" aria-modal="true" aria-label="Registrar en Abastecimiento por Olas"
         style={{ position: 'fixed', inset: 0, zIndex: 50,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <button type="button" onClick={onCerrar} aria-label="Cerrar sin registrar"
              style={{ position: 'absolute', inset: 0, border: 'none', cursor: 'default',
                       background: 'rgba(15,23,42,0.45)' }} />
      <div style={{ position: 'relative', background: '#fff', borderRadius: 14, padding: '20px 22px',
                    width: 560, maxWidth: '100%', maxHeight: '86vh', overflow: 'auto',
                    boxShadow: '0 20px 50px rgba(15,23,42,0.3)' }}>
        <div style={{ fontSize: 16.5, fontWeight: 800, color: '#0F172A', lineHeight: 1.25 }}>
          {escrito ? 'Registrado en «Abastecimiento por Olas»' : 'Registrar el día en «Abastecimiento por Olas»'}
        </div>
        <div style={{ fontSize: 12.5, color: '#64748B', marginTop: 3 }}>
          Hoja PICKING · {fecha}
          {r.bloque && <> · filas {r.bloque.desde} a {r.bloque.hasta}</>}
        </div>

        {/* Las fallas duras: no hay nada que confirmar. */}
        {!r.ok && (
          <div style={{ margin: '14px 0', padding: '12px 14px', background: '#FEF2F2',
                        border: '1px solid #FECACA', borderRadius: 10, fontSize: 13,
                        color: '#991B1B', lineHeight: 1.6 }}>
            {r.error}
          </div>
        )}

        {/* El día no está en la hoja y se puede armar. Es un paso aparte y explícito: crear
            filas en una planilla de otro equipo no puede pasar de callado dentro de «registrar». */}
        {!r.ok && r.motivo === 'sin-bloque' && r.puedeCrear && (
          <div style={{ margin: '14px 0', padding: '12px 14px', background: '#EFF6FF',
                        border: '1px solid #BFDBFE', borderRadius: 10, fontSize: 13,
                        color: '#1E3A8A', lineHeight: 1.6 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>Puedo armar el día</div>
            Al final de la hoja, con <strong>{r.aCrear}</strong>. Lleva el color que le toca
            —alterna con el día de arriba— y copia el formato y las listas desplegables de la
            última fila, así queda igual que los días que se arman a mano.
            <div style={{ marginTop: 10 }}>
              <button type="button" onClick={onCrear} disabled={trabajando || !!bloqueo}
                      style={{ ...BTN_PRI, opacity: trabajando || bloqueo ? 0.5 : 1 }}>
                {trabajando ? 'Armando…' : 'Armar el día y registrar'}
              </button>
            </div>
          </div>
        )}

        {r.ok && (
          <>
            {/* La hoja del bono busca por fecha + cuenta y le da todo a la primera fila: con dos
                personas en una cuenta, una se lleva lo de la otra. Se dice ANTES de registrar. */}
            {compartidas.length > 0 && (
              <div style={{ margin: '14px 0', padding: '11px 13px', background: '#FFF7ED',
                            border: '1px solid #FDBA74', borderRadius: 10, fontSize: 12.5,
                            color: '#7C2D12', lineHeight: 1.6 }}>
                <div style={{ fontWeight: 700, marginBottom: 5 }}>
                  ⚠ {compartidas.length === 1
                    ? 'Una cuenta la usaron dos personas o más'
                    : `${compartidas.length} cuentas las usaron dos personas o más`}
                </div>
                <ul style={{ margin: 0, paddingLeft: 17, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {compartidas.map((a, i) => <li key={i}>{a.detalle}</li>)}
                </ul>
                <div style={{ marginTop: 6 }}>
                  Para que cada uno cobre lo suyo, la hoja tendría que buscar por pedido: es un cambio en
                  la hoja de la jefatura.
                </div>
              </div>
            )}

            {/* Lo que NO se va a hacer, primero y sin esconder. */}
            {avisos.length > 0 && (
              <div style={{ margin: '14px 0', padding: '11px 13px', background: '#FFFBEB',
                            border: '1px solid #FDE68A', borderRadius: 10, fontSize: 12.5,
                            color: '#78350F', lineHeight: 1.6 }}>
                <div style={{ fontWeight: 700, marginBottom: 5 }}>
                  {avisos.length} {avisos.length === 1 ? 'fila queda' : 'filas quedan'} sin registrar
                  {escrito ? '' : ' — hay que escribirlas a mano'}
                </div>
                <ul style={{ margin: 0, paddingLeft: 17, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {avisos.map((a, i) => <li key={i}>{a.detalle}</li>)}
                </ul>
              </div>
            )}

            <div style={{ margin: '14px 0', padding: '12px 14px', background: '#F0FDF4',
                          border: '1px solid #BBF7D0', borderRadius: 10, fontSize: 13,
                          color: '#14532D', lineHeight: 1.6 }}>
              {escrito
                ? <><strong>{r.celdas}</strong> celdas escritas en <strong>{n}</strong>{' '}
                    {n === 1 ? 'fila' : 'filas'}.</>
                : n === 0
                  ? 'No hay nada nuevo que escribir: las filas del día ya están completas o vacías por buena razón.'
                  : <><strong>{n}</strong> {n === 1 ? 'fila' : 'filas'} a completar
                      ({celdas} celdas: el nombre en <strong>F</strong> y la cuenta de Odoo en{' '}
                      <strong>S</strong>). No se toca ninguna otra columna.</>}
            </div>

            {/* El respaldo de productividad (paso 6 del plan del 01/12/2026). Al escribir se copia
                solo. Sin nada nuevo que escribir —un día que ya estaba registrado— se puede copiar
                igual con el botón. */}
            {escrito || respaldo
              ? <AvisoRespaldo respaldo={respaldo} onRespaldar={onRespaldar} />
              : (
                <div style={{ margin: '-4px 0 14px', fontSize: 12, color: '#475569', lineHeight: 1.5,
                              display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span>Al registrar, el día también se copia en «Productividad pickers · Respaldo».</span>
                  {n === 0 && (
                    <button type="button" onClick={onRespaldar} style={BTN_SEC}>Copiar el día al respaldo</button>
                  )}
                </div>
              )}

            {/* Las primeras filas, con nombre y todo: confirmar a ciegas no es confirmar. */}
            {!escrito && celdas > 0 && (
              <details style={{ marginBottom: 14, fontSize: 12.5, color: '#334155' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 700, color: '#1E40AF' }}>
                  Ver las {celdas} celdas, una por una
                </summary>
                <div style={{ marginTop: 8, maxHeight: 220, overflow: 'auto', fontFamily:
                              'ui-monospace, monospace', fontSize: 11.5, lineHeight: 1.7 }}>
                  {(r.escrituras ?? []).map((e, i) => (
                    <div key={i}>
                      {e.columna}{e.fila} <span style={{ color: '#94A3B8' }}>←</span>{' '}
                      <span style={{ color: '#0F172A' }}>{JSON.stringify(e.valor)}</span>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </>
        )}

        {/* Con el cuadro abierto siguen corriendo el refresco y el reloj: lo que era registrable al abrirlo
            puede dejar de serlo. */}
        {bloqueo && !escrito && (
          <div role="alert" style={{ ...AVISO_ROJO, margin: '0 0 14px' }}>{bloqueo}</div>
        )}

        {/* «Cerrar el mes» en el respaldo (29/12/2026): guarda «Bono» en los históricos y limpia la P. */}
        <CerrarMes />

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onCerrar} style={BTN_SEC}>
            {escrito ? 'Cerrar' : 'Cancelar'}
          </button>
          {r.ok && !escrito && n > 0 && (
            <button type="button" onClick={onConfirmar} disabled={trabajando || !!bloqueo}
                    style={{ ...BTN_PRI, opacity: trabajando || bloqueo ? 0.5 : 1 }}>
              {trabajando ? 'Escribiendo…' : `Sí, escribir ${celdas} celdas`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
