'use client';

import EscanearProducto from '@/features/despacho/shared/EscanearProducto';
import { unidadesSinRepetir, avisoRepetidas, esMismaUnidad } from '@/features/despacho/shared/unidadesSinRepetir';
import { slotsUnicos, agregarSlots } from '@/features/despacho/shared/slotsUnicos';
import BarraSumarBultos, { CasillaMarcar } from '@/features/despacho/shared/BarraSumarBultos';
import { JuntarCon } from '@/features/despacho/shared/JuntarCon';
import { conProducto } from '@/features/despacho/shared/productosBodega';
import { useRef, useEffect, useLayoutEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Navigation, ChevronLeft, ClipboardList, User, Store, FileUp, AlertTriangle, Pencil } from 'lucide-react';
import { useApp } from '../../../../context/AppContext';
import { IndicadorCanalSano } from '../../shared/IndicadorCanalSano';
import { processPdf } from '../utils/pdfUtils';
import { TIENDAS, getTodayCods, validarDimensiones, registrarTiendasBD, isRegionesCod, type TiendaBDRow, type TiendaIncompleta } from '../data/tiendas';
import { avisoSendu } from '../data/senduCompletitud';
import { EnCampana } from '@/components/campana/EnCampana';
import { ZONAS_DEFAULT, type ConfigZonas } from '../../rutas/utils/zonasTransporte';
import { formatCod, matchCodArchivo } from '../../rutas/utils/helpers';
import { getTiendasDelDia, subscribeToCalendarChanges } from '../../utils/useCalendario';
import { getTiendasAdelantoHoy, agregarTiendaAlDia, zonaForStore } from '../../shared/tiendasAdelanto';
import { AvisoDiaViejo } from '../../shared/AvisoDiaViejo';
import { tipoBadge } from '../../santiago/tipoTienda';
import { useOdooProgress } from '../../shared/useOdooProgress';
import { SectionCount } from '../../shared/SectionCount';
import { sectionProgress } from '../../shared/sectionProgress';
import type { TipoContenido, TipoPaquete, DispatchItem } from '../../../../types';
import { ResumenPage } from './ResumenPage';
import { pushCounts } from '../../../../lib/despachoSesion';
import { CombineItemsModal } from '@/components/CombineItemsModal';
import { sumPeso } from '../../shared/combineUtils';
import { sumarPesoMultiple } from '../../shared/sumarMultiple';
import { unionRefs, unidosTrasUnir } from '../../shared/unifyPallets';
import { juntadoTrasSumar, juntadoTrasUnir, juntadoDeTienda, letraPieza, horaCorta, type Autoria, type DatosPieza, type Juntado, type JuntadoTienda } from '../../shared/juntados';
import { finalizarSlotUnion } from '../../shared/finalizarSlotUnion';
import { logActividad, ordenToLabel } from '@/lib/actividad';
import { useUndoDelete } from '../../shared/useUndoDelete';
import { UndoBar } from '../../shared/UndoBar';
import { pkgCodeNacional } from '../../shared/tipoCode';
import { CruceDePesosCard } from '@/features/despacho/shared/CruceDePesosCard';
import { avanceTienda, claseUnidad } from '@/features/despacho/shared/unidadVisual';
import { useTarjetaActiva } from '@/features/despacho/shared/useTarjetaActiva';
import { AhoraUnidad, ChipUnificado, ChipSumados, CabeceraTienda, ColaPendientes, FilaPesada, RotuloSeccion, BotonAccion, EtiquetaUnidad, AvisoTiendaTerminada, AvisoCamionCargado, TiendaSinUnidades, TarjetaTodoPesado, BotonSiguienteTienda, CLASES_TONO, TONO_POR_CERRAR } from '@/features/despacho/shared/TiendaAbierta';
import { indicesABorrar } from '@/features/despacho/shared/borrarVarios';
import { confirmarCambioGuardado, confirmarEliminarVarios, confirmarQuitarSinGuardar, PEDIDO_SIN_PESAR, PEDIDO_REABRIR_TIENDA, pedidoPesoRaro } from '@/features/despacho/shared/confirmarGuardado';
import { confirmar } from '@/features/despacho/shared/confirmar';
import { FilaTienda, UnidadesDelDia, FechasBodega, RotuloLista, RotuloGrupo, PieLista, BaldosaAgregar, ZonaGuias, GRILLA_MOSAICO } from '@/features/despacho/shared/ListaTiendasUI';
import { avancePesado, contarSinPesar, type SinPesarPorTipo } from '@/features/despacho/shared/baldosaTienda';
import { filaTablaDia } from '@/features/despacho/shared/tablaDelDia';
import { usePlegarCabecera } from '@/features/despacho/shared/usePlegarCabecera';
import { avisoAntesDeRegistrar, chequeoAntesDeRegistrar } from '@/features/despacho/shared/resumenDia';
import { useAvisoNuevasTrasTerminar } from '@/features/despacho/shared/avisoNuevasTrasTerminar';
import { avanceDeConteos, esperadasConEstimacion, estadoLista, gruposHoy, nuevasTrasTerminar, resumenDia, chipResumen, siguienteConFaltantes, textoFaltan, type EstadoLista, type Faltantes } from '@/features/despacho/shared/listaTiendas';
import { RegistrarTiendaButton } from '@/features/despacho/shared/RegistrarTiendaButton';
import { useRegistroDeTiendas } from '@/features/despacho/shared/useRegistroDeTiendas';
import { fechaDespachoBodega, fechasDelRegistro } from '@/features/despacho/shared/fechaLocal';
import { sheetsRegionesWrite } from '../utils/sheetsRegiones';
import { useCruceDelDia } from '@/features/despacho/shared/useCruceDelDia';
import { veElCruce } from '@/features/despacho/shared/cruceTienda';
import { useAuth } from '@/components/AuthProvider';
import { useCargaEnCamion } from '@/features/despacho/shared/useCargaEnCamion';
import { claveTienda, type CargaCamion } from '@/features/despacho/shared/cargaEnCamion';
import { remapPickingSlot } from '../../shared/remapPickingSlot';
import { crearSlotBodega } from '../../shared/crearSlotBodega';
import { useTiendaTerminada } from '../../shared/useTiendaTerminada';
import { usePresenciaTienda, type ViendoInfo } from '../../shared/usePresenciaTienda';
import { PresenciaBadge } from '../../shared/PresenciaBadge';
import { TiendaTerminadaButton } from '../../shared/TiendaTerminadaButton';
import { ordenarCardsPorTipo } from '../../shared/ordenCards';
import { reconciliarFormRows, findItemForRow, sameStableItem } from '../../shared/formRowsReconcile';
import { mismaCargaEscrita } from '../../shared/adoptarItemRemoto';
import { buscarPallet } from '../../shared/buscarPallet';
import { esDeOtroEspejo, espejoDeTienda, avisoDeOtroEspejo } from '../../shared/duenoDeTienda';
import { mediodiaDe } from '../../shared/fechaLocal';
import { diaDeTrabajoActual, diaDeTrabajoEsDeliberado } from '@/features/despacho/shared/diaDeTrabajoActual';
import { claveDelDia } from '@/features/despacho/shared/calendarioDelDia';
import { ChipCaja } from '@/features/despacho/shared/ChipCaja';
import { franjaDeCaja } from '@/features/despacho/shared/cajaEnLaTarjeta';
import { soloSeco } from '@/features/despacho/shared/unidadDeCongelados';
import { supabase } from '../../../../lib/supabase';
import { subscribeToPickingPallets } from '@/lib/pickingPalletsChannel';
import { useResizablePanel } from '@/hooks/useResizablePanel';
import { useDayRollover } from '@/hooks/useDayRollover';
import { AgregarPalletDialog } from '@/features/despacho/shared/AgregarPalletDialog';
import { CHOCOLATE_DIMS as CHOCOLATE_DIMS_SHARED } from '@/features/despacho/shared/chocolate';
import { subtipoDeCaja, medidasDeCaja, pesoNetoDeCaja, pesoParaMostrar, etiquetaSubtipo,
         type SubtipoCaja } from '../../shared/subtipoCaja';
import { pesoEnTarjeta, pesoNetoDeTarjeta, pesoNetoPallet, taraDeTarjeta, taraEnTarjeta, taraParaGuardar, textoPesoConTara } from '../../shared/pesoDelPallet';
import { CampoPesoPallet } from '../../shared/CampoPesoPallet';
import { nombreContenido, contenidoRegiones, CONTENIDO_CHOCOLATE, tipoDesdePicking, tipoQueManda, unirTipos } from '@/features/despacho/shared/contenidoCarga';
import { SelectorTipoCarga } from '@/features/despacho/shared/SelectorTipoCarga';
import { numeroParaUnidadNueva, numerarPorClase, contarPorClase, etiquetaCard, claseNacional, ordenNacional, renumerarOrdenNacional, bultosNacional } from '@/features/despacho/shared/numeroCard';
import { conteosNacional } from '@/features/despacho/shared/conteosDeBodega';
import { leerPeso, limpiarTecleo, avisoDePeso, pesoFueraDeRango } from '@/features/despacho/shared/pesoIngresado';
import { remapSlots, etiquetaSuma } from '@/features/despacho/shared/deshacerSuma';
import { recrearSlotConNumero } from '@/features/despacho/shared/recrearSlot';
import { CalManualSheet, type ManualLine } from '../../shared/CalManualSheet';
import type { PickingSlot } from '@/features/despacho/santiago/components/PickingSlotCards';
import { MAX_ALTO_CM, excedeAltoMax } from '../../shared/palletLimits';
import { pisoOcupado } from '../../shared/topeTienda';
import { esCongeladoContenido } from '../../shared/congeladosBodega';
import { combinarEnLista } from '../../shared/combinarEnLista';
import { esSinPesar, esPalletWeb, DIMS_SIN_PESAR } from '../../shared/sinPesar';
import { agregarSinDuplicar, itemDeLaUnidad, fusionarConPrevio, esReingresoDeVerdad, enlazarItemEditado } from '../../shared/itemPorUnidad';
import { avisoDeUnidad, avisoEnTerminada } from '../../shared/avisoUnidadEscaneada';
import { useEscaneoBodega } from '../../shared/useEscaneoBodega';
import { llevarATarjeta, huboSaltoReciente } from '../../shared/useLectorBodega';
import { useWakeLock } from '@/hooks/useWakeLock';
import { unidadesSinGuardar, avisoSinGuardar } from '../../shared/sinGuardarEnBodega';
import { bannerReapertura, botonReapertura, toastSuma, type MotivoReapertura } from '../../shared/reaperturaAltura';
import { fechaChile } from '@/lib/fechaChile';
import { eliminarSlotPicking, fueRecienBorrado } from '../../shared/eliminarSlotPicking';
import { levantarLapidasDeSlotsVivos, marcarLapidaDeItem } from '../../shared/lapidasBorrado';
import { camposParaEditar } from '../../shared/camposParaEditar';
import { asignarSlotSinGemelas } from '../../shared/asignarSlotSinGemelas';
import { actualizarSlotPicking, AVISO_SLOT_BORRADO } from '../../shared/actualizarSlotPicking';
import { sincronizarYCruzar } from '../../shared/avisarCruce';
import { faltantesEnLaConsulta, slotsRecienAgregados } from '@/features/despacho/shared/slotRecienAgregado';
import { accionReclamo, avisoYaVisible, avisoRecuperado } from '@/features/despacho/shared/reclamoPreexistente';
import { camposDeSlot } from '@/features/despacho/shared/camposDeSlot';
import { esAgregado, etiquetaAgregado, etiquetaDeUnidad } from '@/features/despacho/shared/adquisicion';
import { avisoNoRegistrado } from '../../shared/escribirPlanilla';
import { agruparSlotsPorTienda, hayQueRecargarSlots } from '../utils/slotsPorTienda';
import { AVISO_ERROR, AVISO_OK, AVISO_ESPERA } from '../../shared/colorAviso';
import { camposParaSlot } from '../../shared/medidasParaSlot';

/* ── Reverse lookup: tienda_cod → tienda name (for picking integration) ──
   [Bug 60PBL, 2026-09-10] Antes esto era un `const` calculado UNA sola vez, al cargar el módulo.
   `TIENDAS` (data/tiendas.ts) no es estático: `registrarTiendasBD` le agrega en runtime (dentro de
   un useEffect, tras el fetch a /api/tiendas) toda tienda de Regiones que solo vive en Config.
   Tiendas y no está en el SENDU_EXTRAS curado a mano — 60PBL (Los Pablos) es exactamente ese caso.
   Un const fijo tomaba la foto ANTES de esa hidratación y nunca la volvía a mirar: las etiquetas
   que Picking generaba para 60PBL (picking_pallets.store_cod='60PBL') nunca encontraban su nombre
   acá, así que el `if (!name) continue` de más abajo las descartaba en silencio para siempre. Le
   iba a pasar a TODA tienda nueva agregada solo desde Config. Tiendas. Ahora se recalcula fresco
   cada vez que se usa (adentro de `load()`, una vez por carga — no por fila). */
function codToTiendaName(): Record<string, string> {
  return Object.fromEntries(Object.entries(TIENDAS).map(([name, t]) => [t.cod, name]));
}

/* ── Per-day calendar overrides ── */
// El día que esta pantalla trabaja: hoy, o el que venga en `?dia=` (ver `diaDeTrabajo.ts`).
const _localDate = diaDeTrabajoActual();
/** El día lo eligió alguien (no es una pestaña que quedó abierta). Ver `diaDeTrabajoActual`. */
const diaElegido = diaDeTrabajoEsDeliberado();
const todayDateKey   = `calendarExtra_${_localDate}`;
const todayRemoveKey = `calendarRemoved_${_localDate}`;
function loadExtraCods(): string[]  { try { return JSON.parse(localStorage.getItem(todayDateKey)   || '[]'); } catch { return []; } }
function saveExtraCods(cods: string[])  { localStorage.setItem(todayDateKey,   JSON.stringify(cods)); }
function loadRemovedCods(): string[] { try { return JSON.parse(localStorage.getItem(todayRemoveKey) || '[]'); } catch { return []; } }
function saveRemovedCods(cods: string[]) { localStorage.setItem(todayRemoveKey, JSON.stringify(cods)); }

/* ── Consumed picking slots (physical pallet merges) ── */
type ConsumedSlots = Record<string, { p: number; b: number; c: number; ch: number }>;
const CONSUMED_SLOTS_KEY = `consumedPickingSlots_${_localDate}`;
// Definición ÚNICA en shared/chocolate.ts — ver nota en StepForm.
const CHOCOLATE_DIMS_R       = CHOCOLATE_DIMS_SHARED;
function loadConsumedSlots(): ConsumedSlots { try { return JSON.parse(localStorage.getItem(CONSUMED_SLOTS_KEY) || '{}'); } catch { return {}; } }
function saveConsumedSlots(v: ConsumedSlots) { try { localStorage.setItem(CONSUMED_SLOTS_KEY, JSON.stringify(v)); } catch {} }

/* ── Styles ── */


/* ── FormRow for multi-form (preset) mode ── */
interface FormRow {
  id: string;
  pkg: TipoPaquete;
  tipo: TipoContenido;
  peso: string;
  alto: string;
  ancho: string;
  largo: string;
  /** Solo pallets: lo que pesa el pallet mismo, en kg. Se le resta al peso. Vacío = nada, que es
   *  el caso normal. Ver `pesoNetoPallet`. */
  pesoPallet?: string;
  /** Producto de «Escanear producto»; pasa al ítem al guardar. Ver `EscanearProducto.tsx`. */
  producto?: string;
  /** Unidades que se le unificaron; pasa al ítem al guardar. Ver `unidosTrasUnir`. */
  unidos?: number;
  /** Lo que se le juntó (tipos unidos, B/CH sumados); pasa al ítem al guardar. Ver shared/juntados.ts. */
  juntado?: Juntado;
  guia: string;
  valor: string;
  saved?: boolean;
  /** La tarjeta se reabrió porque se le SUMÓ algo: el guardado que viene no es trabajo rehecho.
   *  Ver `esReingresoDeVerdad`. Se limpia al guardar. */
  traSuma?: boolean;
  /** La persona escribió algo en esta tarjeta. Distinto de `!saved`, que solo dice que no se
   *  guardó EN ESTE equipo: una tarjeta recién nacida en blanco no está tocada. */
  tocada?: boolean;
  savedItem?: DispatchItem;
  pickingSlotId?: number;  // FK a picking_pallets.id para guardar dimensiones
  // [Unificar inline / sumar] La fila TARGET (P1) recién unificada o a la que se le sumó carga: el
  // origen ya se sumó y se borró; P1 quedó reabierta con el peso sumado para ingresar la altura y
  // "Agregar" (guardado normal).
  mergeReopened?: boolean;
  mergeMotivo?: MotivoReapertura;
  /** Se reabrió con «Editar». El ítem sigue guardado hasta que se vuelva a guardar: si nadie
   *  termina la edición, no se pierde nada. Ver `puedeAdoptar`. */
  editando?: boolean;
  /** Editar un ítem que no tenía unidad de Picking: cuál es, para que el nuevo «Guardar» lo
   *  complete en vez de agregar otro. Antes ese ítem se borraba al tocar Editar. */
  reemplaza?: { id?: string; orden?: string };
}

// La tarjeta que se está pesando lleva el color de su tipo en el borde; los campos de peso y alto
// van en cifras grandes, que es como se leen en la balanza con el pallet delante.
const ESTILO_ACTIVA: Record<string, string> = {
  pallet: 'border-uni-pallet', bulto: 'border-uni-bulto', contenedor: 'border-uni-contenedor',
  chocolate: 'border-uni-chocolate', agregado: 'border-border-2',
};
const CAMPO = 'w-full bg-card border-[1.5px] border-border rounded-btn px-3 py-2.5 text-text font-barlow text-cuerpo outline-none focus:border-navy [-webkit-appearance:none]';
const CAMPO_GRANDE = 'w-full bg-card border-[1.5px] border-border rounded-btn px-3 py-2 text-text font-barlow-condensed text-cifra font-extrabold tabular-nums outline-none focus:border-navy [-webkit-appearance:none]';

/* ── Compact 3-column grid card ── */
// Flag de rollback (paridad con RM/Costa): `false` = vista compacta siempre (estado vacío = botones
// +Pallet/+Bulto/…, al elegir el tipo aparece la card-formulario con su #). `true` = formulario
// grande como estado vacío. Se mantiene mientras se verifica el flujo nuevo en vivo.

interface GridCardProps {
  name: string;
  isActive: boolean;
  isToday: boolean;
  itemCount: number;
  palletCount: number;
  bultoCount: number;
  /** No se pesan, pero existen y hay que verlas. Ver `contarPorClase`. */
  adquisicionCount?: number;
  webRetiroCount?: number;
  contenedorCount: number;
  chocolateCount: number;
  pickingP?: number;
  pickingB?: number;
  pickingC?: number;
  pickingCH?: number;
  preset?: { pallets: number; bultos: number };
  hasPdf?: boolean;
  storeStatus?: 'none' | 'partial' | 'complete';
  storeDoneOps?: number;
  storeTotalOps?: number;
  tipoCat?: string;
  /** Cuántos pallets aguanta recibir la tienda. El piso sale de los conteos que ya llegan acá. */
  tope?: number | null;
  /** [Tienda Terminada] Marcador manual de Bodega — se ve por encima de "tiene guía"/"es hoy"
   *  para que quien mira la grilla nunca confunda una tienda cerrada con una que sigue abierta
   *  y todavía puede sumar más pallets. */
  terminada?: boolean;
  /** [Presencia] Quién más tiene esta tienda abierta ahora. */
  viendo?: ViendoInfo[];
  /** Unidades guardadas sin pesar. Se veía solo DENTRO de la tienda; ahora también desde la
   *  lista, que es donde se decide a cuál entrar. Ver `chipFila`. */
  sinPesarCount?: number;
  /** Lo guardado sin pesar, por tipo: la baldosa lo resta para decir lo pesado. Ver `contarSinPesar`. */
  sinPesarPorTipo: SinPesarPorTipo;
  /** Lo que Picking imprimió después de marcarla terminada. Ver `nuevasTrasTerminar`. */
  nuevas?: number;
  /** Lo de Picking sin guardar en Bodega, por tipo. Con lo sin pesar, es el «faltan» de la baldosa. Ver `unidadesSinGuardar`. */
  faltan?: Faltantes;
  /** El estado ya calculado por la lista (`estadoDe`), para que baldosa y barra digan lo mismo. */
  estado?: EstadoLista;
  onSelect: () => void;
  onDragStart?: (e: React.DragEvent) => void;
  /** [Bug tablet 2026-09-09] El drag HTML5 nativo no dispara de forma confiable con touch — en una
   *  tablet sin mouse, mover una tienda entre TODAS/HOY podía ser directamente imposible. Estos dos
   *  botones (tap, no drag) son el mismo fallback +/× que ya tenía Santiago (StepForm.tsx). */
  onAddToday?: () => void;
  onRemoveFromToday?: () => void;
  /** «Hoy» en baldosas (Mosaico), «Todas» en filas. Ver `ListaTiendasUI`. */
  forma?: 'fila' | 'baldosa';
  /** Unificados y B/CH dentro de un pallet. Ver `juntadoDeTienda`. */
  juntado?: JuntadoTienda;
  /** Ya va en un camión cerrado. Ver `cargaEnCamion.ts`. */
  camion?: CargaCamion;
}
function TiendaGridCard({ name, isActive, isToday, itemCount, palletCount, contenedorCount, chocolateCount, bultoCount, adquisicionCount = 0, webRetiroCount = 0, pickingP = 0, pickingB = 0, pickingC = 0, pickingCH = 0, preset, hasPdf, storeDoneOps = 0, storeTotalOps = 0, tipoCat, tope, terminada, viendo, sinPesarCount, sinPesarPorTipo, nuevas = 0, faltan: faltanPicking, estado, onSelect, onDragStart, onAddToday, onRemoveFromToday, forma, juntado, camion }: GridCardProps) {
  const t = TIENDAS[name];
  // El bulto ya NO sale por resta: así caían adentro las adquisiciones y los web/retiro. Ver
  // `contarPorClase`. Lo que falta es lo que Picking imprimió y Bodega todavía no cargó; sin
  // Picking ni carga, la estimación del calendario (`preset`) hace de total. La misma cuenta que la
  // «Tabla del día» (`avanceDeConteos`, `esperadasConEstimacion`).
  const cargadas = { pallet: palletCount, bulto: bultoCount, contenedor: contenedorCount, chocolate: chocolateCount };
  const esperadas = esperadasConEstimacion({ pallet: pickingP, bulto: pickingB, contenedor: pickingC, chocolate: pickingCH }, itemCount, preset);
  const accion = onRemoveFromToday ? { tipo: 'retirar' as const, onClick: onRemoveFromToday }
    : onAddToday ? { tipo: 'agregar' as const, onClick: onAddToday } : undefined;
  return (
    <FilaTienda cod={formatCod(t.cod)} nombre={t.name} tipo={tipoBadge(tipoCat)}
      piso={pisoOcupado({ pallet: palletCount, contenedor: contenedorCount })} tope={tope}
      estado={estado ?? estadoLista({ cargadas: itemCount, terminada: !!terminada, nuevas, faltan: faltanPicking?.total, sinPesar: sinPesarCount })}
      activa={isActive} conGuia={!!hasPdf} nuevas={nuevas} faltan={faltanPicking}
      avance={avanceDeConteos(cargadas, esperadas)}
      agregados={{ adquisicion: adquisicionCount, webRetiro: webRetiroCount }}
      sinPesar={sinPesarCount ?? 0} sinPesarPorTipo={sinPesarPorTipo}
      odoo={isToday ? { done: storeDoneOps, total: storeTotalOps } : undefined}
      viendo={viendo} onSelect={onSelect} onDragStart={onDragStart} accion={accion} forma={forma} juntado={juntado} camion={camion} />
  );
}

/* ── Calendar confirmation modal ── */
function ConfirmCalendarModal({ name, mode, viendo, onConfirm, onCancel }: {
  name: string; mode: 'add' | 'remove'; viendo?: ViendoInfo[]; onConfirm: () => void; onCancel: () => void;
}) {
  const tiendaName = TIENDAS[name]?.name || name;
  const isAdd = mode === 'add';
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-6 bg-navy/50 backdrop-blur-sm">
      <div className="bg-white rounded-lg w-full max-w-xs overflow-hidden" style={{ boxShadow: '0 4px 12px rgba(0,0,0,0.10)' }}>
        <div className={`px-5 py-4 border-b text-center ${isAdd ? 'bg-[rgba(30,64,175,0.06)] border-[rgba(30,64,175,0.12)]' : 'bg-[rgba(217,119,6,0.07)] border-[rgba(217,119,6,0.12)]'}`}>
          <h3 className="font-barlow-condensed text-[21px] font-bold text-navy">Modificar calendario</h3>
        </div>
        <div className="px-5 py-4 text-center">
          <p className="text-[14px] text-text-2 leading-relaxed">
            {isAdd ? '¿Agregar ' : '¿Retirar '}
            <span className="font-bold text-navy">{tiendaName}</span>
            {isAdd ? ' al despacho de hoy?' : ' del despacho de hoy?'}
          </p>
          <p className="text-[12px] text-text-3 mt-1.5">Este cambio aplica solo para hoy.</p>
          {/* [Presencia] Retirar una tienda del día la saca para TODOS al instante — si alguien
              la tiene abierta ahora mismo, avisar explícitamente en vez de sacarla en silencio. */}
          {!isAdd && !!viendo?.length && (
            <p className="text-[12px] text-warn font-bold mt-2 bg-[rgba(217,119,6,0.08)] border border-[rgba(217,119,6,0.25)] rounded px-2 py-1.5">
              ⚠ {viendo.map(v => v.name).join(', ')} {viendo.length > 1 ? 'están' : 'está'} viendo esta tienda ahora mismo.
            </p>
          )}
        </div>
        <div className="flex border-t border-border">
          <button onClick={onCancel} className="flex-1 py-3.5 font-barlow-condensed text-[17px] font-bold text-text-2 bg-bg-2 hover:bg-bg-3 transition-all cursor-pointer border-r border-border">Cancelar</button>
          <button onClick={onConfirm} className={`flex-1 py-3.5 font-barlow-condensed text-[17px] font-bold text-white transition-all cursor-pointer ${isAdd ? 'bg-[#1E40AF]' : 'bg-[#D97706]'}`}>
            {isAdd ? 'Confirmar' : 'Retirar'}
          </button>
        </div>
      </div>
    </div>
  );
}


/* ── Main page ── */
export function TiendasPage({ onRegistrar }: { onRegistrar?: () => void } = {}) {
  // El cruce contra Odoo, solo para administración. `veElCruce` decide quién lo ve, y ese mismo
  // booleano apaga la consulta: quien no ve el bloque no paga el pedido. Ver `cruceTienda.ts`.
  const { profile } = useAuth();
  // Las tiendas que ya van en un camión cerrado: se pintan moradas con la patente. Ver `cargaEnCamion.ts`.
  const cargaCamion = useCargaEnCamion(_localDate);
  const verCruce = veElCruce(profile?.role);
  const cruceDelDia = useCruceDelDia(fechaChile(), verCruce);
  const registroTiendas = useRegistroDeTiendas(fechaChile());
  const { state, dispatch, showToast, flushPending, canalSano, catchUp, hidratado } = useApp();

  /**
   * Registra UNA tienda, sin cerrar el dia. Espejo exacto del de RM/Costa.
   *
   * Es la MISMA llamada que hace el modal del dia, con una sola tienda adentro. De ahi sale que
   * los ids sean identicos, y de eso sale que registrar el dia despues NO duplique:
   * `api/sheets-write` solo agrega los ids que la hoja no tiene. La fecha de despacho viene de
   * `fechaDespachoBodega`, la misma funcion que usa el modal.
   *
   * Ojo con la llave: aca el estado se indexa por NOMBRE de tienda, no por codigo.
   */
  const registrarSoloTienda = async (nombre: string, cod: string): Promise<boolean> => {
    const lista = state.dispatch[nombre] ?? [];
    if (!lista.length) return false;
    const hoyISO = _localDate;
    try {
      await sheetsRegionesWrite({ [nombre]: lista }, 'Luis Fica', fechaDespachoBodega(state.fechaDespacho, mediodiaDe(_localDate)), hoyISO);
      // Volcar la hoja a la base y rehacer el cruce del día. Ver `sincronizarYCruzar`.
      const avisoCruce = await sincronizarYCruzar(hoyISO);
      registroTiendas.marcar(cod);
      logActividad({ accion: 'registrar_tienda', fuente: 'nacional', tiendaCod: cod, tiendaNombre: nombre });
      // La tienda SÍ quedó registrada — eso no se discute. Lo que puede haber fallado es el informe.
      showToast(avisoCruce ?? `OK ${cod} registrada`, avisoCruce ? '#D97706' : '#16A34A');
      return true;
    } catch (e) {
      // `sheets*Write` rechaza si la planilla no se escribió; antes nunca rechazaba y este
      // catch no corría jamás: la tienda quedaba «registrada» sin estar en la hoja.
      console.error('[registrar-tienda]', e);
      showToast(avisoNoRegistrado(e), AVISO_ERROR);
      return false;
    }
  };
  const { pending: undoPending, armar: armarUndo, revertir: revertirUndo, descartar: descartarUndo } = useUndoDelete();
  const router = useRouter();
  const odooProgress = useOdooProgress();  // progreso de Odoo (punto gris/naranja/verde) — igual que Santiago
  const { terminadas, marcarTerminada } = useTiendaTerminada(_localDate);
  // Una tienda terminada no se edita: para cambiar algo hay que reabrirla desde ⋯ (pedido de Isaias, 5 oct 2026).
  const tiendaTerminada = (cod?: string | null) => !!cod && terminadas.get(cod)?.terminada === true;
  useDayRollover();  // recarga al cruzar medianoche → evita guías/estado fantasma del día anterior
  // [Aviso de conflicto 2026-09-09] AppContext dispara este evento cuando el merge cross-device
  // detecta que DOS equipos cambiaron el MISMO ítem de forma distinta desde el último sync de
  // cada uno — gana la copia local igual (nunca se pierde un cambio legítimo en silencio), pero
  // ahora se avisa en vez de resolverlo callado.
  useEffect(() => {
    const onConflicto = (e: Event) => {
      const { tiendaNombre, orden } = (e as CustomEvent<{ tiendaNombre: string; orden: string }>).detail;
      showToast(`⚠ ${ordenToLabel(orden)} de ${tiendaNombre} cambió mientras alguien más editaba — se guardó tu versión`, '#D97706');
    };
    window.addEventListener('bodega-conflicto-edicion', onConflicto);
    return () => window.removeEventListener('bodega-conflicto-edicion', onConflicto);
  }, [showToast]);
  const [search, setSearch] = useState('');
  const [buscadorConFoco, setBuscadorConFoco] = useState(false);
  const { plegada: cabeceraPlegada, refLista, refCabecera } = usePlegarCabecera(!!search || buscadorConFoco);
  const [extraCods,         setExtraCods]         = useState<string[]>([]);
  const [removedCods,       setRemovedCods]        = useState<string[]>([]);
  const [confirmAddName,    setConfirmAddName]     = useState<string | null>(null);
  const [confirmRemoveName, setConfirmRemoveName]  = useState<string | null>(null);
  const [addDropActive,     setAddDropActive]      = useState(false);
  const [removeDropActive,  setRemoveDropActive]   = useState(false);
  const [presets,           setPresets]            = useState<Record<string, { pallets: number; bultos: number; contenedores: number; chocolates: number }>>({});
  // [P7] Versión del catálogo: se incrementa al hidratar tiendas de la BD (registro de módulo, no
  // reactivo por sí solo). `sinDatosSendu` son las que aparecen pero les falta data de envío.
  const [catalogoVer,       setCatalogoVer]        = useState(0);
  // Códigos que la última carga de slots no pudo ubicar, y la carga misma. Ver `slotsPorTienda.ts`.
  const slotsSinTiendaRef = useRef<string[]>([]);
  const recargarSlotsRef  = useRef<(() => Promise<void>) | null>(null);
  const [sinDatosSendu,     setSinDatosSendu]      = useState<TiendaIncompleta[]>([]);
  // Los slots de Picking del día, indexados por tienda. Es la ÚNICA fuente para contar unidades.
  //
  // Antes había dos mapas gemelos: este y uno liviano (`pickingSlots`, solo `{tipo, contenido}`).
  // Se llenaban juntos con las mismas unidades, pero al borrar un ítem `deletePickingSlot` saca el
  // slot SOLO de este —es el único que tiene `id` con qué filtrar—, así que el liviano se quedaba
  // con la unidad borrada hasta la recarga por Realtime. En esa ventana la resta del ghost —slots
  // de Picking menos ítems cargados— daba positiva: el badge PUNTEADO que aparecía al borrar un
  // chocolate y se iba solo al rato (#568). Los siete lectores pasaron a este mapa, y el liviano
  // quedó escribiéndose sin que nadie lo leyera: una trampa esperando a que alguien lo usara otra
  // vez y reviviera el mismo bug. Se eliminó.
  const [pickingSlotsFull,      setPickingSlotsFull]      = useState<Record<string, import('../../../despacho/santiago/components/PickingSlotCards').PickingSlot[]>>({});
  const [consumedPickingSlots, setConsumedPickingSlots] = useState<ConsumedSlots>(() => typeof window === 'undefined' ? {} : loadConsumedSlots());
  const [formRows,              setFormRows]              = useState<FormRow[]>([]);
  // [Buscar por número de pallet] `focoPallet` = pickingSlotId al que hay que saltar en cuanto su
  // tarjeta exista en el DOM (recién se abrió la tienda, formRows tarda un tick en reconstruirse).
  // `resaltado` es la tarjeta del último salto, marcada hasta el próximo (`.tarjeta-escaneada`).
  const [focoPallet, setFocoPallet] = useState<number | null>(null);
  const [resaltado,  setResaltado]  = useState<number | null>(null);
  useEffect(() => {
    if (focoPallet == null) return;
    // [Handheld] Baja hasta la tarjeta visible, deja el cursor en Peso y la sostiene ahí mientras el
    // formulario termina de armarse y se abre el teclado. Ver `llevarATarjeta`.
    if (!llevarATarjeta(focoPallet)) return;
    // El resaltado queda hasta el próximo salto: con el pallet en la balanza, la persona vuelve a
    // mirar la pantalla y tiene que saber de un vistazo cuál es el que escaneó.
    setResaltado(focoPallet);
    setFocoPallet(null);
  }, [focoPallet, formRows]);
  const [tipoCatByCod,          setTipoCatByCod]          = useState<Record<string, string>>({}); // tipo del catálogo para el badge
  const [topeByCod,             setTopeByCod]             = useState<Record<string, number | null>>({}); // tope de recepción
  const [showMobileResumen, setShowMobileResumen]  = useState(false);
  const [showCalManual,     setShowCalManual]      = useState(false);
  const [showTodas,         setShowTodas]          = useState(false);
  // [Mosaico] «+ Agregar» de Hoy abre «Todas», que es donde se agregan tiendas, y la trae a la vista.
  const todasRef = useRef<HTMLDivElement>(null);
  const abrirTodas = () => {
    setShowTodas(true);
    requestAnimationFrame(() => todasRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  // Filtro de la lista de hoy y modo «Editar tiendas de hoy» (la × para retirar). Ver `ListaTiendas.tsx`.
  const [editarHoy,         setEditarHoy]          = useState(false);

  // Tipo de tienda (Mall/StripCenter/Tienda) del catálogo Supabase para el badge de las cards
  // (paridad con RM/Costa). El catálogo estático de Regiones no trae el tipo, así que se consulta.
  useEffect(() => {
    fetch('/api/tiendas')
      .then(r => r.json())
      .then(({ tiendas: data }: { tiendas?: Array<Record<string, unknown>> }) => {
        if (!Array.isArray(data)) return;
        const tcat: Record<string, string> = {};
        // El tope de recepción viaja en este mismo fetch, igual que en RM/Costa: el catálogo ya
        // venía entero y una columna más no cuesta una consulta más. Ver `shared/topeTienda.ts`.
        const topes: Record<string, number | null> = {};
        for (const t of data) {
          const cod = String(t.codigo ?? ''); const tipoVal = String(t.tipo ?? '');
          if (!cod) continue;
          if (tipoVal) tcat[cod] = tipoVal;
          topes[cod] = t.max_pallets == null ? null : Number(t.max_pallets);
        }
        setTipoCatByCod(tcat);
        setTopeByCod(topes);
      })
      .catch(() => {});
  }, []);

  /* Calendar from the Calendario de Abastecimiento (Sheets + localStorage cross-tab sync) */
  const [sheetsTodayCods, setSheetsTodayCods] = useState<string[]>([]);
  // Tiendas de adelanto de hoy con destino Regiones (zona 'fal'), sin tocar el calendario de abastecimiento.
  const [adelantoCods, setAdelantoCods] = useState<string[]>([]);
  useEffect(() => {
    // El día de la semana del DÍA DE TRABAJO, no el de hoy. Ver `diaDeTrabajo.ts`.
    const todayCode = claveDelDia(_localDate) ?? '';

    // [P7] Hidratar el catálogo con las tiendas de Regiones de la BD (Config. Tiendas). Sin esto,
    // una tienda nueva quedaba en el calendario pero NO se renderizaba acá (la lista sale de
    // `TIENDAS`) ni se podía agrupar en Regiones — le pasaba a 60PBL, 38SP2 y a toda tienda futura.
    // Las zonas dicen quién transporta cada una, y de ahí sale si la tienda va por Sendu: solo
    // el norte (Falabella) lo usa desde que Luis Fica tomó el sur. Sin esto se le pedían datos
    // de Sendu a las 14 tiendas del sur, que ya no pasan por ese sistema.
    Promise.all([
      fetch('/api/tiendas').then(r => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/zonas-transporte').then(r => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([j, z]: [{ tiendas?: TiendaBDRow[] } | null, { data?: ConfigZonas } | null]) => {
        const { agregadas, incompletas } = registrarTiendasBD(j?.tiendas ?? [], z?.data ?? ZONAS_DEFAULT);
        if (agregadas.length) {
          setSinDatosSendu(prev => {
            const porCod = new Map(prev.map(t => [t.cod, t]));
            for (const t of incompletas) porCod.set(t.cod, t);
            return [...porCod.values()];
          });
          setCatalogoVer(v => v + 1);   // el catálogo es un registro de módulo → forzar re-render
          // La primera carga de slots pudo volver ANTES que esto y saltarse estas tiendas: sin
          // recargar, sus unidades faltaban hasta el próximo evento de Realtime. Ver `slotsPorTienda.ts`.
          if (hayQueRecargarSlots(slotsSinTiendaRef.current, agregadas)) void recargarSlotsRef.current?.();
        }
      })
      .catch(() => {});

    // Initial fetch (checks localStorage cache first, then Sheets)
    getTiendasDelDia('fal', _localDate)
      .then(cods => { if (cods.length > 0) setSheetsTodayCods(cods); })
      .catch(() => {});

    // Tiendas de adelanto de hoy (solo zona Regiones / 'fal')
    getTiendasAdelantoHoy(_localDate)
      .then(list => setAdelantoCods(list.filter(a => a.zona === 'fal').map(a => a.store_cod)))
      .catch(() => {});

    // Real-time sync when the Calendario de Abastecimiento saves from another tab
    return subscribeToCalendarChanges(cal => {
      const cods = cal[todayCode]?.fal || [];
      if (cods.length > 0) setSheetsTodayCods(cods);
    });
  }, []);


  const [pdfLoading,      setPdfLoading]      = useState(false);
  const [multiPdfLoading, setMultiPdfLoading] = useState(false);

  const fileRef         = useRef<HTMLInputElement>(null);
  const multiFileRef    = useRef<HTMLInputElement>(null);
  const rightPanelRef   = useRef<HTMLDivElement>(null);
  const formScrollRef        = useRef<HTMLDivElement>(null);
  const formScrollDesktopRef = useRef<HTMLDivElement>(null);
  const pickingSlotsFullRef  = useRef(pickingSlotsFull);

  /* Combine items (drag-to-merge) */
  const [combineModal, setCombineModal] = useState<{ srcIdx: number; tgtIdx: number } | null>(null);
  const [formMergeState, setFormMergeState] = useState<{ sourceId: string; targetId: string | null } | null>(null);

  /* [Sumar en masa] Selección múltiple de cards Bulto/Chocolate guardadas. El pallet destino se
     elige con UN clic en su botón en la barra. Se limpia al cambiar de tienda o al registrar. */
  const [mergeSel, setMergeSel] = useState<Set<string>>(new Set());
  // [Duplicar bulto] Card cuyo control de "duplicar ×N" está abierto + la cantidad elegida.
  const [dupRow, setDupRow] = useState<string | null>(null);
  const [dupN, setDupN]     = useState(2);
  const toggleMergeSel = (rowId: string) => setMergeSel(prev => {
    const next = new Set(prev);
    if (next.has(rowId)) next.delete(rowId); else next.add(rowId);
    return next;
  });
  const sheetRef     = useRef<HTMLDivElement>(null);
  const sheetDrag    = useRef({ start: 0, delta: 0 });

  const { dispatch: dispatchData, selectedTienda, fechaDespacho: _fechaDespacho, registrado } = state;
  // Los ítems de AHORA, para lo que corre después de un `await`: la variable del render en que
  // empezó la acción puede ser vieja, y reemplazar la lista de la tienda con ella pisa lo que otro
  // equipo cambió mientras tanto (unir, guardar).
  const itemsVivosRef = useRef(dispatchData);
  itemsVivosRef.current = dispatchData;
  // [Presencia] Quién más tiene cada tienda abierta AHORA — pedido 2026-09-09: "no saben quién
  // está haciendo qué". Efímero (Realtime Presence, no tabla): se resetea cuando todos se van.
  // [Presencia por pallet] `slotEnFoco` es la tarjeta cuyo peso/alto/etc. se está escribiendo
  // ahora mismo — previene el reingreso EN VEZ de solo registrarlo después (ver logActividad
  // 'reingreso' más abajo). Mismo criterio que StepForm.tsx.
  const [slotEnFoco, setSlotEnFoco] = useState<number | null>(null);
  const { viendoPorTienda, viendoPorSlot } = usePresenciaTienda('regiones', selectedTienda ? (TIENDAS[selectedTienda]?.cod ?? null) : null, slotEnFoco);
  // Salir de la tienda sin que el input llegue a hacer blur no debe dejar un slot "en foco"
  // fantasma para la próxima tienda que se abra.
  useEffect(() => { setSlotEnFoco(null); }, [selectedTienda]);
  useEffect(() => { setMergeSel(new Set()); setDupRow(null); }, [selectedTienda, registrado]);
  // La MISMA fecha de despacho que usa el registro: en un día anterior mostraba «mañana desde
  // hoy» mientras el registro sella con el día siguiente al trabajado. Ver `fechasDelRegistro`.
  const fechaDespacho = fechasDelRegistro(_localDate, _fechaDespacho).despacho;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Hasta que no se baja el estado del día, `dispatchData` es el arranque de localStorage, que
    // puede tener horas: publicarlo hacía caer a 0 o 1 los pallets de las tiendas en el Enrutador
    // cada vez que alguien abría Bodega (19/12/2026). Ver `shared/conteosDeBodega.ts`.
    // [P5] `conocidas` = tiendas que ESTE cliente tiene en pantalla (con o sin carga): acota el
    // borrado de `despacho_sesion` a su propio universo, para no borrar las de otra persona.
    // Los agregados viajan como bulto — ver numeroCard.
    const publicar = conteosNacional({ hidratado, dispatch: dispatchData, codDe: n => TIENDAS[n]?.cod, bultos: bultosNacional });
    if (!publicar) return;
    const { counts, conocidas } = publicar;
    // EL DÍA DE LA SESIÓN, no el de hoy. Esta pantalla cargó el estado de ese día y muestra sus
    // tiendas: lo que haya acá le pertenece. Una pestaña abierta desde el viernes escribía la
    // carga del viernes con la fecha de hoy — 19 pallets y 6 bultos fantasma en el Manual del
    // lunes 12/10/2026. El sello del caché va igual, porque el Enrutador lo descarta si no es de
    // hoy: así los conteos del viernes tampoco entran al tablero del lunes. Ver `diaDeLaSesion`.
    // `_localDate` es la constante de MÓDULO (línea 116): se fija al cargar la página.
    localStorage.setItem('regionesCounts', JSON.stringify({ date: _localDate, counts }));
    pushCounts('regiones', counts, conocidas, _localDate).catch(() => {});
  }, [dispatchData, hidratado]);

  /* Mantiene formRows al día mientras la tienda ya está abierta (todo lo que NO es "reconstruir
     desde cero al entrar", que hace el useLayoutEffect de arriba). Antes eran tres useEffect
     separados — reconciliar, adoptar, backfill — cada uno con su propia guarda. El bug medido el
     17/09 (10 de 48 unidades pesadas dos veces, con brechas de 0 a 44 minutos) vivía en la
     INTERACCIÓN entre ellos: una tarjeta vacía e intacta no calificaba para ninguno de los tres
     por separado. `reconciliarFormRows` corre los tres en el orden que sí evita eso — ver su doc
     en formRowsReconcile.ts. */
  const selectedItems = selectedTienda ? dispatchData[selectedTienda] : undefined;
  const selectedSlotsFull = useMemo(
    // Sin ids repetidos: dos entradas del mismo slot son dos tarjetas (60PBL). Ver `slotsUnicos.ts`.
    () => (selectedTienda ? slotsUnicos(pickingSlotsFull[selectedTienda] ?? []) : []),
    [selectedTienda, pickingSlotsFull],
  );
  useEffect(() => {
    // Sin `selectedItems` igual corre: ver `reconciliarFormRows` (38SP2, 13/10/2026).
    if (!selectedTienda) return;
    const PKG_MAP: Record<string, TipoPaquete> = { P: 'pallet', C: 'contenedor', B: 'box', CH: 'chocolate' };
    const mapCont = contenidoRegiones;
    setFormRows(prev => reconciliarFormRows(
      prev, selectedItems, selectedSlotsFull,
      (row, it) => ({
        ...row, pkg: it.pkg, tipo: it.tipo,
        peso: pesoEnTarjeta(it.peso, it.taraPallet), pesoPallet: taraEnTarjeta(it.taraPallet), alto: String(it.alto ?? ''),
        ancho: String(it.ancho ?? ''), largo: String(it.largo ?? ''),
        guia: it.guia || '', valor: it.valor ? String(it.valor) : '',
        saved: true, savedItem: it,
      }),
      (s, saved) => {
        const pkg = PKG_MAP[s.tipo] ?? 'pallet';
        return saved
          ? {
              id: `bk-saved-${s.id}`, pkg: saved.pkg, tipo: saved.tipo,
              // Vuelve como BRUTO: la caja negra guarda el neto y rearmar la fila con ese número
              // haría que volver a guardar restara la tara otra vez (17 → 13,5 → 10).
              peso: String(saved.pkg === 'chocolate'
                ? pesoParaMostrar(Number(saved.peso ?? 0), subtipoDeCaja(s.subtipo))
                : pesoEnTarjeta(saved.peso, saved.taraPallet)),
              pesoPallet: taraEnTarjeta(saved.taraPallet),
              alto: String(saved.alto ?? ''),
              ancho: String(saved.ancho ?? ''), largo: String(saved.largo ?? ''),
              guia: saved.guia || '', valor: saved.valor ? String(saved.valor) : '',
              saved: true, savedItem: saved, pickingSlotId: s.id,
            }
          : {
              id: `bk-pick-${s.id}`, pkg, tipo: mapCont(s.contenido),
              peso: s.peso_kg != null ? String(s.peso_kg) : '', alto: s.alto != null ? String(s.alto) : '',
              ancho: s.ancho != null ? String(s.ancho) : (pkg === 'pallet' ? '100' : ''),
              largo: s.largo != null ? String(s.largo) : (pkg === 'pallet' ? '120' : ''),
              guia: '', valor: '', pickingSlotId: s.id,
            };
      },
      // El chocolate se escribe en bruto y se guarda neto: no se compara.
      (row, it) => row.pkg !== 'chocolate' && mismaCargaEscrita(row, it),
    ));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedItems, selectedTienda, selectedSlotsFull]);

  /* [Limpiar contador obsoleto] `consumedPickingSlots` era el mecanismo viejo para "consumir" un
     slot unificado. Ahora la unificación BORRA el slot, así que quedó obsoleto y un valor viejo
     en localStorage hace que el badge del tile muestre de menos. Se resetea al montar. */
  useEffect(() => { setConsumedPickingSlots({}); saveConsumedSlots({}); }, []);

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setExtraCods(loadExtraCods());
    setRemovedCods(loadRemovedCods());
    setMounted(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Resizable panels (left + right, center takes flex-1) ── */
  const { width: leftWidth, isDesktop, handleMouseDown: handleLeftMouseDown, handleTouchStart: handleLeftTouchStart } =
    useResizablePanel({ storageKey: 'regiones_left_panel_width',  defaultWidth: 280 });
  // Tablet (1024–1279 px): dos columnas; el Resumen se abre encima, como en el teléfono. Espejo de RM/Costa.
  const { width: rightWidth, isDesktop: tresColumnas, handleMouseDown: handleRightMouseDown, handleTouchStart: handleRightTouchStart } =
    useResizablePanel({ storageKey: 'regiones_right_panel_width', defaultWidth: 300, inverted: true, desktopBreakpoint: 1280 });

  /* ── Load picking slots from picking_pallets (today) ── */
  useEffect(() => {
    const dateStr = _localDate;

    const load = async () => {
      const { data } = await supabase
        .from('picking_pallets')
        .select('id,store_cod,tipo,subtipo,contenido,section,seq,canonical_id,peso_kg,alto,largo,ancho,peso_v,picker_label,is_active,refs,batch')
        .eq('date', dateStr)
        .eq('is_active', true)
        .order('id', { ascending: true });
      if (!data) return;
      // Las cajas de congelados se pesan en SU pestaña. Acá solo hacían que la tienda no cerrara
      // nunca, aunque la marcaran terminada. Ver `unidadDeCongelados.ts`.
      const filas = soloSeco(data);
      const codToName = codToTiendaName();  // fresco: TIENDAS puede haber crecido desde el último load()
      // [RC-3] no revivir un slot recién borrado. Los códigos sin nombre todavía (tienda de Config
      // que el catálogo no hidrató) quedan anotados para recargar al hidratar: ver `slotsPorTienda.ts`.
      const { porClave: full, sinTienda } = agruparSlotsPorTienda(
        filas.filter(row => !fueRecienBorrado(row.id as number)),
        cod => codToName[cod],
        (row): import('../../../despacho/santiago/components/PickingSlotCards').PickingSlot => ({
          id: row.id as number, tipo: (row.tipo as string) || 'P',
          subtipo: row.subtipo as string | null,
          contenido: (row.contenido as string) || 'hogar',
          seq: row.seq as number | null, canonical_id: row.canonical_id as string | null,
          peso_kg: row.peso_kg as number | null, alto: row.alto as number | null,
          largo: row.largo as number | null, ancho: row.ancho as number | null,
          peso_v: row.peso_v as number | null,
          picker_label: row.picker_label as string | null,
          refs:         row.refs  as string | null,
          batch:        row.batch as string | null,
        }),
      );
      slotsSinTiendaRef.current = sinTienda;
      // [RC-5] Lo recién creado que esta consulta todavía no ve. Sin esto, `load` reemplaza el
      // mapa entero y el pallet recién agregado desaparece de la pantalla aunque exista en la base.
      for (const { clave, slot } of faltantesEnLaConsulta(full, slotsRecienAgregados(), cod => codToName[cod])) {
        if (!full[clave]) full[clave] = [];
        full[clave].push(slot);
      }
      // [Lápidas] Todo lo que la base acaba de devolver EXISTE, así que su lápida no vale. Mismo
      // cambio y mismo porqué que en RM/Costa — ver la cabecera de `lapidasBorrado`.
      levantarLapidasDeSlotsVivos(Object.values(full).flat().map(x => x.id));
      setPickingSlotsFull(full);
    };

    recargarSlotsRef.current = load;
    void load();

    let timer: ReturnType<typeof setTimeout> | null = null;
    const debounced = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void load(); }, 600);
    };
    const unsub = subscribeToPickingPallets(debounced, load);
    return () => { unsub(); if (timer) clearTimeout(timer); recargarSlotsRef.current = null; };
  }, []);

  /* Keep ref in sync so form-init effect always reads latest picking without re-running */
  useEffect(() => { pickingSlotsFullRef.current = pickingSlotsFull; }, [pickingSlotsFull]);

  /**
   * El `seq` del slot de picking vinculado — el número que quedó IMPRESO en la etiqueta. Es lo que
   * permite que un CH conserve su número cuando borran o suman a sus vecinos. El `Ref` es para los
   * handlers (que no deben leer una foto vieja); el otro, para el render.
   */
  const seqDeSlotRef = (tienda: string | null, slotId?: number): number | null =>
    slotId ? ((pickingSlotsFullRef.current[tienda ?? ''] ?? []).find(s => s.id === slotId)?.seq ?? null) : null;
  const seqDeFila = (r: { pickingSlotId?: number }): number | null =>
    r.pickingSlotId ? ((pickingSlotsFull[selectedTienda ?? ''] ?? []).find(s => s.id === r.pickingSlotId)?.seq ?? null) : null;

  /**
   * Etiqueta visible de una fila: su `seq` impreso. Mismo cambio y mismo porqué que en RM/Costa
   * — ver la cabecera de `numeroCard`: se numera la lista entera para que la unidad sin `seq` no
   * reciba un número que otra ya tiene.
   */
  const labelDeFila = (r: { id: string; pkg: string; pickingSlotId?: number }, lista: { id: string; pkg: string; pickingSlotId?: number }[]): string => {
    const numerada = numerarPorClase(lista, x => claseNacional(x.pkg), x => seqDeFila(x));
    const mia = numerada.find(n => n.item.id === r.id);
    const clase = claseNacional(r.pkg);
    return etiquetaCard(
      clase === 'pallet' ? 'Pallet' : clase === 'contenedor' ? 'Contenedor' : clase === 'chocolate' ? 'Chocolate' : 'Bulto',
      mia?.numero ?? 1,
    );
  };

  // El desglose de lo juntado: qué unidad, de qué tipo, cuánto pesaba, quién y cuándo. Ver `juntados.ts`.
  const autoria = (): Autoria => ({ por: profile?.full_name ?? undefined, en: new Date().toISOString() });
  const datosDeFila = (r: FormRow, lista: FormRow[], etiqueta?: string): DatosPieza => ({
    etiqueta: etiqueta || labelDeFila(r, lista), clase: letraPieza(r.pkg),
    tipo: r.savedItem?.tipo ?? r.tipo, peso: pesoNetoDeTarjeta(r) });

  const baseRaw       = mounted ? (sheetsTodayCods.length > 0 ? sheetsTodayCods : getTodayCods()) : [];
  const baseTodayCods = mounted ? [...baseRaw, ...adelantoCods.filter(c => !baseRaw.includes(c))] : [];
  const allTodayCods  = [...baseTodayCods, ...extraCods.filter(c => !baseTodayCods.includes(c))]
    .filter(c => !removedCods.includes(c));

  const items   = selectedTienda ? (dispatchData[selectedTienda] || []) : [];

  const cns  = selectedTienda ? (consumedPickingSlots[selectedTienda] || { p: 0, b: 0, c: 0, ch: 0 }) : { p: 0, b: 0, c: 0, ch: 0 };
  const pkS  = selectedTienda ? (pickingSlotsFull[selectedTienda] ?? []) : [];
  const gP   = Math.max(0, pkS.filter(s => s.tipo === 'P').length  - items.filter(i => i.pkg === 'pallet').length     - cns.p);
  const gB   = Math.max(0, pkS.filter(s => s.tipo === 'B').length  - items.filter(i => i.pkg === 'box').length        - cns.b);
  const gC   = Math.max(0, pkS.filter(s => s.tipo === 'C').length  - items.filter(i => i.pkg === 'contenedor').length  - cns.c);
  // NO hay ghost de CH (paridad con RM/Costa, que solo calcula gP/gB/gC).
  //
  // El ghost de chocolate era una RESTA entre dos fuentes que viajan a distinta velocidad:
  // los slots de `picking_pallets` (Realtime, ~600 ms) menos los items del estado
  // sincronizado (debounce 2500 ms + bloqueos del merge). Esa diferencia es positiva por
  // construcción en CADA alta o baja de un CH, así que aparecía una tarjeta fantasma que
  // se iba sola cuando llegaba el estado: el "se van y vuelven" que se reportó.
  // Encima nunca podía absorberse: `unsavedChoc` era estructuralmente 0 porque ningún
  // camino crea una fila CH con `saved:false` (el rebuild y addFormRow la marcan como
  // guardada, y el backfill excluía CH). Los CH ahora se muestran solo cuando existen
  // como item real — una sola fuente de verdad — y el backfill de abajo los materializa.
  // Ghosts absorbed by unsaved form cards; remainder shown as standalone cards
  const unsavedPallet = formRows.filter(r => !r.saved && r.pkg === 'pallet').length;
  const unsavedBox    = formRows.filter(r => !r.saved && r.pkg === 'box').length;
  const unsavedCont   = formRows.filter(r => !r.saved && r.pkg === 'contenedor').length;
  type GC = { type: 'p'|'b'|'c'|'ch'; border: string; text: string; bg: string; label: string; key: string };
  const ghostCards: GC[] = [
    ...Array.from({ length: Math.max(0, gP  - unsavedPallet) }, (_, i) => ({ type: 'p'  as const, border: 'rgba(37,99,235,0.35)',   text: '#2563EB', bg: 'rgba(37,99,235,0.03)',   label: 'Pallet',  key: `gP${i}`  })),
    ...Array.from({ length: Math.max(0, gB  - unsavedBox)    }, (_, i) => ({ type: 'b'  as const, border: 'rgba(217,119,6,0.35)',  text: '#D97706', bg: 'rgba(217,119,6,0.03)',   label: 'Bulto',   key: `gB${i}`  })),
    ...Array.from({ length: Math.max(0, gC  - unsavedCont)   }, (_, i) => ({ type: 'c'  as const, border: 'rgba(107,33,168,0.35)', text: '#6B21A8', bg: 'rgba(107,33,168,0.03)', label: 'Cont.',   key: `gC${i}`  })),
  ];
  // [Req 3] Orden visual: Pallet → Contenedor → Bulto → Chocolate (estable). Solo la
  // VISTA; el estado formRows queda igual y los handlers operan por row.id.
  const orderedRows = ordenarCardsPorTipo(formRows, r => r.pkg);
  // Lo que falta pesar y lo ya pesado, que es como se lee la tienda ahora. Una unidad guardada
  // "sin pesar" NO cuenta como pesada: el aviso de la tienda terminada ya existe por eso.
  const pendientes = orderedRows.filter(r => !(r.saved && r.savedItem));
  const pesadas    = orderedRows.filter(r => r.saved && r.savedItem);
  const avance = avanceTienda(
    orderedRows.map(r => ({ tipo: r.pkg, pesada: !!(r.saved && r.savedItem && !esSinPesar(r.savedItem)) })),
    { pallet: ghostCards.filter(g => g.type === 'p').length,
      bulto:  ghostCards.filter(g => g.type === 'b').length,
      contenedor: ghostCards.filter(g => g.type === 'c').length },
  );
  // Cuál de las pendientes va abierta: la del último escaneo, la que se tocó, o la primera.
  const { activaId, elegir: elegirActiva, esperarNueva } = useTarjetaActiva(pendientes, focoPallet);

  const pdfInfo = selectedTienda ? state.pdfData[selectedTienda] : undefined;
  const hasPdf  = !!pdfInfo;



  const PICKING_PKG: Record<string, TipoPaquete> = { P: 'pallet', C: 'contenedor', B: 'box', CH: 'chocolate' };
  const mapearContenido = contenidoRegiones;

  /* Initialize formRows only when the selected tienda changes.
     Uses pickingSlotsFullRef (always current) so picking real-time updates
     do NOT retrigger this effect and wipe the user's in-progress form.
     useLayoutEffect → corre antes del paint: nunca se pinta el form de la
     tienda anterior bajo el header de la nueva. */
  useLayoutEffect(() => {
    if (selectedTienda) {
      setTimeout(() => {
        // [Handheld] Si se abrió la tienda escaneando un pallet, el salto ya bajó hasta él: volver
        // arriba lo deshacía (en tiendas con muchos pallets había que ir a buscarlo a mano).
        if (huboSaltoReciente()) return;
        formScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        formScrollDesktopRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }, 60);

      const existingItems  = dispatchData[selectedTienda] || [];
      // Una tarjeta por slot: la lista no puede traer el mismo id dos veces (60PBL). Ver `slotsUnicos.ts`.
      const slots          = slotsUnicos(pickingSlotsFullRef.current[selectedTienda] ?? []);
      const pickingP       = slots.filter(s => s.tipo === 'P').length;
      const pickingC       = slots.filter(s => s.tipo === 'C').length;
      const pickingB       = slots.filter(s => s.tipo === 'B').length;
      const pickingCH      = slots.filter(s => s.tipo === 'CH').length;
      const hasPickingData = pickingP > 0 || pickingC > 0 || pickingB > 0 || pickingCH > 0;

      // Auto-fill preset counters from picking (only if no manual preset and no existing items)
      const hasManualPreset = presets[selectedTienda] &&
        (presets[selectedTienda].pallets > 0 || presets[selectedTienda].bultos > 0 || (presets[selectedTienda].contenedores ?? 0) > 0 || (presets[selectedTienda].chocolates ?? 0) > 0);
      if (!hasManualPreset && existingItems.length === 0 && hasPickingData) {
        setPresets(prev => ({ ...prev, [selectedTienda]: { pallets: pickingP, bultos: pickingB, contenedores: pickingC, chocolates: pickingCH } }));
      }

      const fullSlotsR = slots;
      const baseSlotsRRaw = fullSlotsR.length > 0 ? fullSlotsR : slots.map(s => ({
        id: 0, tipo: s.tipo, subtipo: null, contenido: s.contenido, seq: null, canonical_id: null,
        peso_kg: null, alto: null, largo: null, ancho: null, peso_v: null,
      }));
      // SECO excluye congelados: los slots CC/CN (contenido='congelados') no generan
      // card fantasma en el formulario seco — son del módulo CONGELADOS.
      const baseSlotsR = baseSlotsRRaw.filter(s => !esCongeladoContenido(s.contenido));

      if (hasPickingData) {
        // ── Reconstrucción determinista: un row por slot de picking (incluye CH) ──
        // Indexar items guardados: por slot (pickingSlotId) y un pool por pkg de respaldo.
        // OJO: es un ARRAY por slot, no un solo item. Si por lo que sea 2 items guardados terminan
        // con el MISMO pickingSlotId (ej. carrera al materializar el mismo slot dos veces), un Map
        // de 1 solo valor pierde en silencio al primero con el `.set()` del segundo — el pallet
        // seguía existiendo en `dispatchData` (por eso el conteo del Enrutador/tarjeta daba de más)
        // pero nunca volvía a aparecer como tarjeta editable, así que tampoco se podía borrar desde
        // la UI. Bug reportado 2026-09-08 en 28 TEM (3 pallets reales, 2 tarjetas visibles).
        const savedBySlot = new Map<number, DispatchItem[]>();
        const leftoverByPkg = new Map<string, DispatchItem[]>();
        for (const it of existingItems) {
          if (it.pickingSlotId) {
            const arr = savedBySlot.get(it.pickingSlotId) ?? [];
            arr.push(it); savedBySlot.set(it.pickingSlotId, arr);
          } else {
            const arr = leftoverByPkg.get(it.pkg) ?? [];
            arr.push(it); leftoverByPkg.set(it.pkg, arr);
          }
        }
        // Toma un item guardado del pool por pkg (fallback cuando se perdió el vínculo al slot)
        const takeLeftover = (pkg: TipoPaquete): DispatchItem | undefined => {
          const pool = leftoverByPkg.get(pkg);
          return pool && pool.length ? pool.shift() : undefined;
        };

        const rows: FormRow[] = [];
        baseSlotsR.forEach((s, i) => {
          const sid = (s as { id?: number }).id || 0;
          const pkg = PICKING_PKG[s.tipo] ?? 'pallet';
          // 1) match por slot  2) fallback: item guardado del mismo pkg sin vínculo
          const slotPool = sid ? savedBySlot.get(sid) : undefined;
          let saved = slotPool?.shift();
          if (saved && slotPool && slotPool.length === 0) savedBySlot.delete(sid);
          if (!saved) saved = takeLeftover(pkg);

          // El chocolate NO se auto-agrega: cae al formulario vacío como el bulto y el pallet.
          // Mismo cambio que en StepForm — ver el comentario de allá para el por qué.

          if (saved) {
            // Un ítem guardado SIEMPRE se muestra como tarjeta (nunca vuelve a formulario)
            rows.push({
              id: `saved-${sid || i}-${Date.now()}`, pkg: saved.pkg, tipo: saved.tipo,
              // Mismo motivo que arriba: el formulario muestra el bruto, el ítem guarda el neto.
              peso: String(saved.pkg === 'chocolate'
                ? pesoParaMostrar(Number(saved.peso ?? 0), subtipoDeCaja(s.subtipo))
                : pesoEnTarjeta(saved.peso, saved.taraPallet)),
              pesoPallet: taraEnTarjeta(saved.taraPallet),
              alto: String(saved.alto ?? ''),
              ancho: String(saved.ancho ?? ''), largo: String(saved.largo ?? ''),
              guia: saved.guia || '', valor: saved.valor ? String(saved.valor) : '',
              saved: true, savedItem: saved, pickingSlotId: sid || saved.pickingSlotId,
            });
          } else {
            rows.push({
              id: `pick-${sid || i}-${Date.now()}`, pkg, tipo: mapearContenido(s.contenido),
              peso:  s.peso_kg != null ? String(s.peso_kg) : '',
              alto:  s.alto    != null ? String(s.alto)    : '',
              ancho: s.ancho   != null ? String(s.ancho)   : (pkg === 'pallet' ? '100' : ''),
              largo: s.largo   != null ? String(s.largo)   : (pkg === 'pallet' ? '120' : ''),
              guia: '', valor: '', pickingSlotId: sid || undefined,
            });
          }
        });
        // Items guardados sin slot vigente (manuales o slot eliminado, o el "sobrante" de un slot
        // duplicado) → al final, siempre como tarjeta. El índice del loop entra al id porque 2
        // sobrantes pueden compartir `orden` (ej. dos pallets sin renumerar) — sin el índice,
        // volvía a colisionar la key de React y una tarjeta real se quedaba sin dibujar.
        const remaining: DispatchItem[] = [...savedBySlot.values()].flat();
        for (const pool of leftoverByPkg.values()) remaining.push(...pool);
        remaining.forEach((it, ri) => {
          rows.push({
            id: `savedm-${it.orden}-${ri}-${Date.now()}`, pkg: it.pkg, tipo: it.tipo,
            peso: pesoEnTarjeta(it.peso, it.taraPallet), pesoPallet: taraEnTarjeta(it.taraPallet), alto: String(it.alto ?? ''),
            ancho: String(it.ancho ?? ''), largo: String(it.largo ?? ''),
            guia: it.guia || '', valor: it.valor ? String(it.valor) : '',
            saved: true, savedItem: it, pickingSlotId: it.pickingSlotId,
          });
        });
        setFormRows(rows);
      } else if (existingItems.length === 0) {
        // No picking data — fall back to manual preset if set
        const preset = presets[selectedTienda];
        if (preset) {
          const rows: FormRow[] = [];
          for (let i = 0; i < preset.pallets; i++)
            rows.push({ id: `p${i}-${Date.now()}`,  pkg: 'pallet',    tipo: 'hogar', peso: '', alto: '', ancho: '100', largo: '120', guia: '', valor: '' });
          for (let i = 0; i < preset.bultos; i++)
            rows.push({ id: `b${i}-${Date.now()}`,  pkg: 'box',       tipo: 'hogar', peso: '', alto: '', ancho: '',    largo: '',    guia: '', valor: '' });
          for (let i = 0; i < (preset.contenedores ?? 0); i++)
            rows.push({ id: `c${i}-${Date.now()}`,  pkg: 'contenedor',tipo: 'hogar', peso: '', alto: '', ancho: '',    largo: '',    guia: '', valor: '' });
          if ((preset.chocolates ?? 0) > 0) {
            dispatch({ type: 'UPDATE_ITEMS', tienda: selectedTienda, items: Array.from({ length: preset.chocolates ?? 0 }, (_, i) => ({
              // `id` determinista (mismo en todos los equipos para el mismo preset) y `orden` con el
              // formato que usa el resto del código. Antes estos CH salían SIN id y SIN pickingSlotId,
              // así que su llave de merge caía en `orden:CH1` — que además el renumber reescribe como
              // `chocolate1` — y el mismo chocolate terminaba duplicado entre dispositivos.
              id: `ch-preset-${selectedTienda}-${i + 1}`,
              orden: `chocolate${i + 1}`, tipo: 'chocolate' as TipoContenido, pkg: 'chocolate' as TipoPaquete,
              peso: 0, alto: 42, ancho: 56, largo: 80, guia: '', valor: 0,
            })) });
          }
          setFormRows(rows);
        } else {
          setFormRows([]);
        }
      } else {
        // Sin picking pero con items guardados → tarjetas guardadas (recuperan #id)
        const savedRows: FormRow[] = existingItems
          .map((item, i) => ({
            id: `saved-${i}-${item.pkg}-${Date.now()}`,
            pkg: item.pkg,
            tipo: item.tipo,
            peso: pesoEnTarjeta(item.peso, item.taraPallet), pesoPallet: taraEnTarjeta(item.taraPallet),
            alto: String(item.alto ?? ''),
            ancho: String(item.ancho ?? ''),
            largo: String(item.largo ?? ''),
            guia: item.guia || '',
            valor: item.valor ? String(item.valor) : '',
            saved: true,
            savedItem: item,
            pickingSlotId: item.pickingSlotId,
          }));
        setFormRows(savedRows);
      }
    } else {
      setFormRows([]);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTienda]);


  // `catalogoVer` entra a propósito en la dependencia: el catálogo se hidrata desde la BD después
  // del montaje y hay que recalcular la lista cuando eso ocurre.
  const all = useMemo(() => Object.values(TIENDAS), [catalogoVer]);
  const filtered = all.filter(t => {
    const q = search.toLowerCase();
    return !q || t.name.toLowerCase().includes(q) || t.region?.toLowerCase().includes(q) || t.cod?.toLowerCase().includes(q);
  });
  const today  = filtered.filter(t =>  allTodayCods.includes(t.cod))
    .sort((a, b) => allTodayCods.indexOf(a.cod) - allTodayCods.indexOf(b.cod));
  const others = filtered.filter(t => !allTodayCods.includes(t.cod));
  // [Buscar por número de pallet] Si `search` es puramente numérico y calza con un pickingSlotId
  // activo de CUALQUIER tienda, se ofrece saltar directo — la persona tiene el número en la mano
  // (etiqueta física), no el nombre de la tienda. `pickingSlotsFull` está indexado por NOMBRE acá.
  const palletEncontrado = buscarPallet(pickingSlotsFull, search);
  const tiendaDelPallet  = palletEncontrado ? TIENDAS[palletEncontrado.claveTienda] : undefined;
  // ¿Esta unidad ya está pesada? Escanear la etiqueta es el primer gesto de pesar algo, así que el
  // aviso llega ANTES del trabajo y no después. Ver `avisoUnidadEscaneada.ts` — es el 14-23% de
  // unidades que se pesaban dos veces porque nadie tenía cómo saber que ya estaba hecho.
  const avisoEscaneo = avisoDeUnidad(palletEncontrado
    ? itemDeLaUnidad(dispatchData[palletEncontrado.claveTienda] ?? [], palletEncontrado.slot.id)
    : undefined);
  const saltarAPallet = () => {
    if (!palletEncontrado || !tiendaDelPallet) return;
    // Simétrico al de RM/Costa. Acá el salto YA no llegaba a una tienda del otro espejo, pero por
    // accidente: `TIENDAS` solo tiene las de Regiones, así que `tiendaDelPallet` salía `undefined`
    // y la línea de arriba cortaba. Queda dicho en voz alta — si algún día este mapa crece, la
    // protección no se cae sola. Ver `duenoDeTienda`.
    if (esDeOtroEspejo(tiendaDelPallet.cod, 'nacional', isRegionesCod)) {
      showToast(avisoDeOtroEspejo(tiendaDelPallet.cod, espejoDeTienda(tiendaDelPallet.cod, isRegionesCod)), '#D97706');
      return;
    }
    setSearch('');
    setFocoPallet(palletEncontrado.slot.id);
    // No usar `select()`: es un toggle y si la tienda ya estaba abierta la cerraría en vez de
    // saltar dentro de ella. Acá siempre hay que ABRIRLA (o dejarla abierta si ya lo estaba).
    dispatch({ type: 'SET_TIENDA', payload: tiendaDelPallet.name });
    catchUp();
  };

  const activeTiendasCount = Object.entries(dispatchData).filter(([, its]) => its.length > 0).length;
  // Contador "terminadas/total del día" (Nacional): terminada = tienda con carga registrada.
  // "Terminada" = movimientos de Odoo completos (semáforo verde, done === total), la MISMA señal
  // que la barra "X/Y" de la card. Antes contaba carga registrada (items), que no coincide con el verde.
  const nacProg = sectionProgress(today, t => odooProgress.get(t.cod)?.status === 'complete');
  // La barra del día cuenta TODAS las tiendas de hoy, no solo las que pasan la búsqueda.
  // Picking imprimió algo después de marcarla terminada: la tienda deja de contar como lista.
  // Lo de Picking que Bodega no guardó, por tipo. Lo mismo dice «Faltan 2 P» en la baldosa, decide
  // si la tienda está «por cerrar» y cuenta las nuevas de una terminada. Espejo de RM/Costa.
  const faltanDe = (t: { name: string }) => unidadesSinGuardar(pickingSlotsFull[t.name] ?? [], dispatchData[t.name] || []);
  const nuevasDe = (t: { name: string; cod: string }) => nuevasTrasTerminar(terminadas.get(t.cod)?.terminada === true, faltanDe(t).total);
  const estadoDe = (t: { name: string; cod: string }) => estadoLista({
    cargadas: (dispatchData[t.name] || []).length, terminada: terminadas.get(t.cod)?.terminada === true,
    nuevas: nuevasDe(t), faltan: faltanDe(t).total, sinPesar: (dispatchData[t.name] || []).filter(esSinPesar).length,
  });
  const tiendasBarra = all.filter(t => allTodayCods.includes(t.cod));
  const resumenHoy = resumenDia(tiendasBarra.map(estadoDe));
  // Lo que Picking imprimió de cada tipo (menos lo que «consumió» una unificación vieja): lo que espera la
  // baldosa. Lo usan las baldosas de «Hoy» y de «Todas» y la «Tabla del día», así las tres dicen lo mismo.
  const pickingDe = (t: { name: string }) => {
    const pkSlots = pickingSlotsFull[t.name] ?? [];
    const consumed = consumedPickingSlots[t.name] || { p: 0, b: 0, c: 0, ch: 0 };
    const n = (tipo: string) => pkSlots.filter(s => s.tipo === tipo).length;
    return {
      pallet: Math.max(0, n('P') - consumed.p), bulto: Math.max(0, n('B') - consumed.b),
      contenedor: Math.max(0, n('C') - consumed.c), chocolate: Math.max(0, n('CH') - consumed.ch),
    };
  };
  // La «Tabla del día» (pestaña al lado del Manual): las tiendas de hoy, en los grupos de «Hoy» y con los
  // MISMOS números de su baldosa. Espejo de RM/Costa. Ver `tablaDelDia.ts`.
  const filasTabla = gruposHoy(tiendasBarra, estadoDe).flatMap(g => g.tiendas).map(t => {
    const cardItems = dispatchData[t.name] || [];
    return filaTablaDia(t.cod, TIENDAS[t.name]?.name ?? t.name, estadoDe(t), avancePesado(
      avanceDeConteos(contarPorClase(cardItems, i => claseNacional(i.pkg)),
        esperadasConEstimacion(pickingDe(t), cardItems.length, presets[t.name])),
      contarSinPesar(cardItems, i => claseNacional(i.pkg)), faltanDe(t)));
  });
  const avanceResumen = { listas: resumenHoy.lista, total: resumenHoy.total };
  // Picking imprime algo en una tienda de hoy ya terminada: toast, aunque se esté en otra tienda.
  useAvisoNuevasTrasTerminar(
    tiendasBarra.map(t => ({ cod: t.cod, nombre: TIENDAS[t.name]?.name ?? t.name, nuevas: nuevasDe(t) })),
    showToast,
  );
  // Lo que todavía no está cerrado, para avisar antes de registrar el día.
  const avisoRegistrar = avisoAntesDeRegistrar({
    sinTerminar: tiendasBarra.filter(t => !tiendaTerminada(t.cod)).map(t => TIENDAS[t.name]?.name ?? t.name),
    sinPesar: Object.values(dispatchData).flat().filter(esSinPesar).length,
    sinGuardar: tiendasBarra.reduce((a, t) => a + unidadesSinGuardar(pickingSlotsFull[t.name] ?? [], dispatchData[t.name] || []).total, 0),
  });
  // Lo mismo, a la vista sobre Registrar (tanda 4), y el estado de cada tienda en el resumen.
  const chequeoRegistrar = tiendasBarra.length ? chequeoAntesDeRegistrar({
    total: tiendasBarra.length,
    sinTerminar: tiendasBarra.filter(t => !tiendaTerminada(t.cod)).map(t => TIENDAS[t.name]?.name ?? t.name),
    sinPesar: Object.values(dispatchData).flat().filter(esSinPesar).length,
    sinGuardar: tiendasBarra.reduce((a, t) => a + unidadesSinGuardar(pickingSlotsFull[t.name] ?? [], dispatchData[t.name] || []).total, 0),
  }) : undefined;
  const chipResumenDe = (name: string) => {
    const t = TIENDAS[name];
    return t?.cod ? chipResumen(estadoDe({ name, cod: t.cod }), faltanDe({ name })) : undefined;
  };
  // Las unidades de la barra salen de las MISMAS tiendas que su «X/Y listas» (ver StepForm).
  const itemsBarra = tiendasBarra.flatMap(t => dispatchData[t.name] || []);
  const barraP  = itemsBarra.filter(i => i.pkg === 'pallet').length;
  const barraB  = bultosNacional(itemsBarra);
  const barraCH = itemsBarra.filter(i => i.pkg === 'chocolate').length;
  // Sin filtro: la barra «X de N listas» se quitó a pedido de Isaias (18 dic) porque quitaba espacio.
  const todayVisibles = today;

  // #6 — líneas del "Manual" (lo cargado en Regiones). El calendario del sheet es el
  // general de Picking (CalendarioColumnas).
  const calManualLines: ManualLine[] = Object.entries(dispatchData)
    .filter(([, its]) => its.length > 0)
    .map(([name, its]) => ({
      cod:    TIENDAS[name]?.cod ?? name,
      nombre: TIENDAS[name]?.name ?? name,
      g:      'fal' as const,
      p:  its.filter(i => i.pkg === 'pallet').length,
      b:  bultosNacional(its),
      c:  its.filter(i => i.pkg === 'contenedor').length,
      ch: its.filter(i => i.pkg === 'chocolate').length,
    }));

  const select  = (name: string) => {
    const opening = selectedTienda !== name;
    dispatch({ type: 'SET_TIENDA', payload: opening ? name : null });
    // [Tarjeta "llena pero no guardada" al entrar] Igual que en Santiago (StepForm.tsx): al abrir
    // la tienda, no esperar al próximo tick de polling (se pausa en background) — traer ya lo
    // último que haya guardado un compañero.
    if (opening) catchUp();
  };

  const onSheetDragStart = (e: React.TouchEvent) => {
    sheetDrag.current = { start: e.touches[0].clientY, delta: 0 };
    if (sheetRef.current) sheetRef.current.style.transition = 'none';
  };
  const onSheetDragMove = (e: React.TouchEvent) => {
    const dy = Math.max(0, e.touches[0].clientY - sheetDrag.current.start);
    sheetDrag.current.delta = dy;
    if (sheetRef.current) sheetRef.current.style.transform = `translateY(${dy}px)`;
  };
  const onSheetDragEnd = () => {
    if (!sheetRef.current) return;
    const delta = sheetDrag.current.delta;
    sheetDrag.current.delta = 0;
    sheetRef.current.style.transition = 'transform 0.35s cubic-bezier(0.32,0.72,0,1)';
    if (delta > 80) {
      sheetRef.current.style.transform = 'translateY(100%)';
      setTimeout(() => dispatch({ type: 'SET_TIENDA', payload: null }), 340);
    } else {
      sheetRef.current.style.transform = 'translateY(0)';
    }
  };

  /* Calendar add/remove */
  const addToToday = (name: string) => {
    const t = TIENDAS[name]; if (!t) return;
    // El `localStorage` se conserva: la lista responde al instante y sigue andando sin señal.
    const next = [...extraCods, t.cod]; setExtraCods(next); saveExtraCods(next);
    // Y ADEMAS queda escrito donde todos lo ven. Ver `agregarTiendaAlDia`.
    void agregarTiendaAlDia({ cod: t.cod, fecha: fechaChile(), zona: zonaForStore(t.cod), creadoPor: profile?.full_name ?? undefined })
      .then(r => { if (!r.ok) showToast(`${t.name} se agrego solo en este equipo: ${r.error ?? 'sin conexion'}`, '#D97706'); });
    showToast(`✓ ${t.name} agregada a hoy`, '#16A34A');
  };
  const removeFromToday = (name: string) => {
    const t = TIENDAS[name]; if (!t) return;
    const newExtra   = extraCods.filter(c => c !== t.cod);
    const newRemoved = [...removedCods, t.cod];
    setExtraCods(newExtra); saveExtraCods(newExtra);
    setRemovedCods(newRemoved); saveRemovedCods(newRemoved);
    showToast(`${t.name} retirada de hoy`, '#D97706');
  };

  /* Drag: Todas → HOY */
  const handleAddDragStart = (e: React.DragEvent, name: string) => { e.dataTransfer.setData('addName', name); e.dataTransfer.effectAllowed = 'move'; };
  const handleAddDragOver  = (e: React.DragEvent) => { if (e.dataTransfer.types.includes('addname')) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setAddDropActive(true); } };
  const handleAddDragLeave = (e: React.DragEvent<HTMLDivElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setAddDropActive(false); };
  const handleAddDrop      = (e: React.DragEvent) => { e.preventDefault(); setAddDropActive(false); const name = e.dataTransfer.getData('addName'); if (name && !allTodayCods.includes(TIENDAS[name]?.cod)) setConfirmAddName(name); };

  /* Drag: HOY → Todas */
  const handleRemoveDragStart = (e: React.DragEvent, name: string) => { e.dataTransfer.setData('removeName', name); e.dataTransfer.effectAllowed = 'move'; };
  const handleRemoveDragOver  = (e: React.DragEvent) => { if (e.dataTransfer.types.includes('removename')) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setRemoveDropActive(true); } };
  const handleRemoveDragLeave = (e: React.DragEvent<HTMLDivElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setRemoveDropActive(false); };
  const handleRemoveDrop      = (e: React.DragEvent) => { e.preventDefault(); setRemoveDropActive(false); const name = e.dataTransfer.getData('removeName'); if (name) setConfirmRemoveName(name); };

  /* Sube el PDF (con timbres) al storage y registra la guía para el manifiesto.
     En bodega suele subirse antes de existir el manifiesto: la guía queda persistida
     y el Enrutador la jala al crear el manifiesto. Fire-and-forget, no bloquea la UI. */
  const subirYVincularGuia = async (file: File, storeCod: string, folios: string[]) => {
    if (!storeCod) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const driveRes = await fetch('/api/drive-upload', { method: 'POST', body: fd });
      const driveUrl = driveRes.ok ? (await driveRes.json()).fileId as string : undefined;
      void fetch('/api/ruta-guias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store_cod: storeCod, folios, drive_url: driveUrl }),
      });
    } catch { /* no bloquear la asignación local si falla la subida */ }
  };

  /* PDF handlers */
  const handlePdfFile = async (file: File) => {
    if (!selectedTienda) return;
    setPdfLoading(true);
    try {
      const data = await processPdf(file);
      /* Si el PDF no tiene guías internas, usa el nombre del archivo como referencia */
      if (!data.guias.length) {
        data.guias = [{ num: file.name.replace(/\.pdf$/i, ''), total: 0 }];
      }
      dispatch({ type: 'SET_PDF', tienda: selectedTienda, data });
      if (items.length > 0) {
        const perItem = data.totalSum > 0 ? Math.round(data.totalSum / items.length) : 0;
        dispatch({ type: 'UPDATE_ITEMS', tienda: selectedTienda, items: items.map((it, i) => ({ ...it, guia: data.guias[i]?.num || '', valor: perItem || it.valor })) });
      }
      void subirYVincularGuia(file, TIENDAS[selectedTienda]?.cod ?? '', data.guias.map(g => g.num));
      showToast(`✓ ${data.guias.length} guía${data.guias.length > 1 ? 's' : ''}${data.totalSum > 0 ? ' · $' + data.totalSum.toLocaleString('es-CL') : ''}`, '#16A34A');
    } catch (e) { console.error('[PDF] Error al leer el PDF:', e); showToast('Error al leer el PDF', '#D32F2F'); }
    finally { setPdfLoading(false); }
  };

  const clearPdf = () => {
    if (!selectedTienda) return;
    if (fileRef.current) fileRef.current.value = '';
    dispatch({ type: 'CLEAR_PDF', tienda: selectedTienda });
  };

  const handleMultiplePdfs = async (files: FileList) => {
    if (!files.length) return;
    setMultiPdfLoading(true);
    /* Mapa código completo → nombre de tienda (todas las tiendas, no solo las de hoy) */
    const codToName: Record<string, string> = {};
    Object.values(TIENDAS).forEach(t => { codToName[t.cod] = t.name; });
    let assigned = 0, skipped = 0;
    for (const file of Array.from(files)) {
      /* Detecta el código de tienda CONOCIDO más largo con el que empieza el nombre (número inicial +
         letras + dígito final). Así "38SP2" no se confunde con "38SP" ni con "24SPP".
         Ej: "53VAL-14-04-2026...pdf" → 53VAL; "38SP2-...pdf" → 38SP2. */
      const cleanName = file.name.replace(/\.pdf$/i, '');
      const cod = matchCodArchivo(file.name, Object.keys(codToName), { '38PSP': '38SP2' });
      if (!cod) { console.warn('[PDF Multi] Sin código reconocible:', file.name); skipped++; continue; }
      const storeName = codToName[cod];
      try {
        const data = await processPdf(file);
        /* Si el PDF no tiene guías internas, usa el nombre del archivo (código completo) como referencia */
        if (!data.guias.length) {
          data.guias = [{ num: cleanName, total: 0 }];
        }
        dispatch({ type: 'SET_PDF', tienda: storeName, data });
        const ex = dispatchData[storeName] || [];
        if (ex.length > 0) {
          const perItem = data.totalSum > 0 ? Math.round(data.totalSum / ex.length) : 0;
          dispatch({ type: 'UPDATE_ITEMS', tienda: storeName, items: ex.map((it, i) => ({ ...it, guia: data.guias[i]?.num || '', valor: perItem || it.valor })) });
        }
        void subirYVincularGuia(file, cod, data.guias.map(g => g.num));
        assigned++;
      } catch (e) { console.error('[PDF] Error procesando', file.name, e); skipped++; }
    }
    if (multiFileRef.current) multiFileRef.current.value = '';
    setMultiPdfLoading(false);
    if (assigned > 0) showToast(`✓ ${assigned} PDF${assigned > 1 ? 's' : ''} asignado${assigned > 1 ? 's' : ''}${skipped > 0 ? ` · ${skipped} omitido${skipped > 1 ? 's' : ''}` : ''}`, '#16A34A');
    else showToast('No se pudo asignar ningún PDF. Verifica que el nombre inicie con el código (ej: 53VAL-...).', '#D97706');
  };

  // [P5] Claves `tienda:pkg` con una creación de slot en vuelo (anti doble-tap).
  const addingSlotRef = useRef<Set<string>>(new Set());

  /* Multi-form row helpers */
  // `existingSlot` viene del flujo "Preexistente" (pallet adelantado ya reclamado a hoy):
  // en ese caso NO se crea un slot nuevo, se usa el reclamado.
  // countOffset: índice de la vuelta al "agregar de a N". Hace únicos los ids de fila; el número
  // de la unidad ya no depende de él, sale del `seq` de su slot.
  const addFormRowInner = async (pkg: TipoPaquete, existingSlot?: PickingSlot, countOffset = 0) => {
    const cod = selectedTienda ? (TIENDAS[selectedTienda]?.cod ?? '') : '';
    const PKG_CODE: Record<TipoPaquete, string> = { pallet: 'P', box: 'B', contenedor: 'C', chocolate: 'CH', adquisicion: 'A', 'web-retiro': 'W' };
    const date = _localDate;

    // Chocolate: se agrega AGREGADO al instante con peso por defecto (sin formulario)
    if (pkg === 'chocolate') {
      if (!cod || !selectedTienda) return;
      let slot: PickingSlot | undefined = existingSlot;
      if (!slot) {
        const res = await crearSlotBodega({ date, store_cod: cod, tipo: 'CH', contenido: CONTENIDO_CHOCOLATE });
        slot = res.slot;
        // No agregar un chocolate "confirmado" sin fila real en picking_pallets — antes esto
        // fallaba en silencio y quedaba invisible para Seguimiento/Enrutador/Conteo de Flota.
        if (!slot) { showToast(`⚠ No se pudo agregar el chocolate (${res.error}) — reintenta`, '#D32F2F'); return; }
      }
      const s = slot;
      setPickingSlotsFull(prev => ({ ...prev, [selectedTienda]: [...(prev[selectedTienda] ?? []), s] }));
      const existing = dispatchData[selectedTienda] || [];
      // El número sale del `seq` del slot, como en `saveRow`. Contar los que hay repetía número
      // tras un borrado (con CH1 y CH3, el nuevo salía CH3 en el ítem y CH4 en la tarjeta).
      const chc = numeroParaUnidadNueva(
        existing.filter(i => claseNacional(i.pkg) === 'chocolate').map(i => seqDeSlotRef(selectedTienda, i.pickingSlotId)),
        s.seq);
      const stamp = Date.now();
      const item: DispatchItem = {
        id: crypto.randomUUID(), // [E3b/C1] id estable compartido con la fila de formulario
        orden: ordenNacional('chocolate', chc), tipo: 'chocolate', pkg: 'chocolate',
        peso: 0, alto: CHOCOLATE_DIMS_R.alto, ancho: CHOCOLATE_DIMS_R.ancho, largo: CHOCOLATE_DIMS_R.largo,
        guia: '', valor: 0, pickingSlotId: slot?.id,
      };
      dispatch({ type: 'ADD_ITEM', tienda: selectedTienda, item });
      setFormRows(prev => [...prev, {
        id: `saved-chadd-${stamp}-${countOffset}`, pkg: 'chocolate', tipo: 'hogar',
        peso: '', alto: String(CHOCOLATE_DIMS_R.alto),
        ancho: String(CHOCOLATE_DIMS_R.ancho), largo: String(CHOCOLATE_DIMS_R.largo),
        guia: '', valor: '', saved: true, savedItem: item, pickingSlotId: slot?.id,
      }]);
      if (slot?.id) {
        supabase.from('picking_pallets').update({
          alto: CHOCOLATE_DIMS_R.alto, ancho: CHOCOLATE_DIMS_R.ancho, largo: CHOCOLATE_DIMS_R.largo,
        }).eq('id', slot.id).then(({ error }) => { if (error) console.error('[picking_pallets update]', error.message); });
      }
      showToast(`✓ ${item.orden} agregado`, '#16A34A');
      return;
    }

    // [Agregados] Adquisición y Web/retiro: nacen COMPLETOS, sin formulario que llenar.
    // Mismo camino que el chocolate —alta inmediata— pero sin medidas ni peso. Espejo exacto de lo
    // que hace RM/Costa; los dos tableros tienen que comportarse igual. Ver shared/adquisicion.
    if (esAgregado(pkg)) {
      if (!cod || !selectedTienda) return;
      let slot: PickingSlot | undefined = existingSlot;
      if (!slot) {
        const res = await crearSlotBodega({ date, store_cod: cod, tipo: PKG_CODE[pkg], contenido: 'hogar' });
        slot = res.slot;
        if (!slot) { showToast(`⚠ No se pudo agregar (${res.error}) — reintenta`, '#D32F2F'); return; }
      }
      const s2 = slot;
      setPickingSlotsFull(prev => ({ ...prev, [selectedTienda]: [...(prev[selectedTienda] ?? []), s2] }));
      const existing = dispatchData[selectedTienda] || [];
      // Su propia serie (A1, A2… / W1, W2…), del `seq` del slot: es lo que dice la tarjeta y la
      // etiqueta. Antes se numeraba como bulto contando los que había, y chocaba con los bultos.
      const clase = claseNacional(pkg);
      const nb = numeroParaUnidadNueva(
        existing.filter(i => claseNacional(i.pkg) === clase).map(i => seqDeSlotRef(selectedTienda, i.pickingSlotId)),
        s2.seq);
      const stamp = Date.now();
      const item: DispatchItem = {
        id: crypto.randomUUID(),
        orden: ordenNacional(clase, nb), tipo: 'hogar', pkg,
        peso: 0, alto: 0, ancho: 0, largo: 0,
        guia: '', valor: 0, pickingSlotId: slot?.id,
      };
      dispatch({ type: 'ADD_ITEM', tienda: selectedTienda, item });
      setFormRows(prev => [...prev, {
        id: `saved-agr-${stamp}-${countOffset}`, pkg, tipo: 'hogar',
        peso: '', alto: '', ancho: '', largo: '',
        guia: '', valor: '', saved: true, savedItem: item, pickingSlotId: slot?.id,
      }]);
      showToast(`✓ ${etiquetaAgregado(pkg)} agregada`, '#16A34A');
      // Sin esta fila el agregado no tenía dueño: el ranking de bono de Actividad cuenta los
      // Web / retiro por quien los agregó (no se pesan). Espejo de RM/Costa (StepForm).
      logActividad({ accion: 'registrar_item', fuente: 'nacional', tiendaCod: cod, tiendaNombre: selectedTienda,
        label: ordenToLabel(item.orden), peso: 0, alto: 0, slotId: slot?.id });
      return;
    }

    const rowId = `row-${Date.now()}-${countOffset}`;
    setFormRows(prev => [...prev, {
      id: rowId, pkg, tipo: 'hogar', peso: '',
      alto:  '',
      ancho: pkg === 'pallet' ? '100' : '',
      largo: pkg === 'pallet' ? '120' : '',
      guia: '', valor: '',
    }]);
    if (!cod || !selectedTienda) return;

    // Preexistente: usar el slot ya reclamado (no se crea uno nuevo).
    // Mismo criterio que RM/Costa: la fila se llena con lo que el slot YA sabe, en vez de aparecer
    // en blanco y obligar a pesar y medir de nuevo un pallet que ya estaba pesado y medido.
    if (existingSlot) {
      setPickingSlotsFull(prev => ({ ...prev, [selectedTienda]: [...(prev[selectedTienda] ?? []), existingSlot] }));
      const campos = camposDeSlot(existingSlot);
      setFormRows(prev => prev.map(r => r.id === rowId
        ? { ...r, pickingSlotId: existingSlot.id, tipo: contenidoRegiones(existingSlot.contenido), ...campos }
        : r));
      return;
    }

    // Solo pre-asigna el # a la card vacía todavía sin confirmar. Si falla, el row queda sin
    // slot por ahora — a diferencia de Santiago, `saveRow` en Regiones NO reintenta, así que
    // si el operador confirma esta card sin slot, el pallet queda invisible para Seguimiento/
    // Enrutador/Conteo de Flota sin aviso. Avisar aquí igual, apenas se sabe que falló.
    const { slot, error } = await crearSlotBodega({ date, store_cod: cod, tipo: PKG_CODE[pkg], contenido: 'hogar' });
    if (!slot) { showToast(`⚠ No se pudo numerar este ${pkg} (${error}) — bórralo y agrégalo de nuevo`, '#D32F2F'); return; }
    setPickingSlotsFull(prev => {
      const next = { ...prev };
      next[selectedTienda] = [...(next[selectedTienda] ?? []), slot];
      return next;
    });
    // Si la recarga de Picking trajo este slot antes que la respuesta, ya hay otra tarjeta para él.
    setFormRows(prev => asignarSlotSinGemelas(prev, rowId, slot.id));
  };

  // [P5] Guarda anti doble-tap: crear un slot NO es idempotente, así que dos toques seguidos (o un
  // reintento por red lenta) generaban DOS pallets/chocolates físicos. Se bloquea por
  // tienda+tipo mientras la creación está en vuelo. El "agregar de a N" no se ve afectado: hace
  // `await` de cada llamada, así que la guarda ya está liberada en la siguiente vuelta.
  const addFormRow = async (pkg: TipoPaquete, existingSlot?: PickingSlot, countOffset = 0) => {
    // La unidad que alguien agrega a mano se abre sola en «Ahora»: es la que viene a pesar. Las
    // que aparecen solas desde Picking NO, porque le cambiarían la tarjeta a quien está escribiendo.
    esperarNueva();
    const key = `${selectedTienda}:${pkg}`;
    if (addingSlotRef.current.has(key)) {
      // Salir mudo hacía que el segundo toque pareciera no haber pasado nada, y la reacción
      // natural es volver a tocar. Decirlo convierte un silencio en una espera.
      showToast('Agregando… espera un segundo', '#D97706');
      return;
    }
    addingSlotRef.current.add(key);
    try { await addFormRowInner(pkg, existingSlot, countOffset); }
    finally { addingSlotRef.current.delete(key); }
  };

  // [Pallet web] Un pallet que sale sin pasar por la balanza (Isaias, 9 oct 2026). Se crea de un
  // toque, como la adquisición, pero es un PALLET: slot 'P', número en la serie de pallets, y la
  // planilla lo escribe como Pallet. Se guarda sin peso ni medidas y no queda «sin pesar»: no se va
  // a pesar nunca. Espejo de RM/Costa (StepForm). Ver shared/sinPesar.ts → esPalletWeb.
  const agregarPalletWeb = async () => {
    esperarNueva();
    if (!selectedTienda) return;
    const tiendaSel = selectedTienda;
    const cod = TIENDAS[tiendaSel]?.cod ?? '';
    if (!cod) return;
    const key = `${tiendaSel}:pallet-web`;
    if (addingSlotRef.current.has(key)) { showToast('Agregando… espera un segundo', AVISO_ESPERA); return; }
    addingSlotRef.current.add(key);
    try {
      const { slot, error } = await crearSlotBodega({ date: _localDate, store_cod: cod, tipo: 'P', contenido: 'hogar' });
      if (!slot) { showToast(`⚠ No se pudo agregar el pallet web (${error}) — reintenta`, AVISO_ERROR); return; }
      setPickingSlotsFull(prev => ({ ...prev, [tiendaSel]: [...(prev[tiendaSel] ?? []), slot] }));
      // El número sale del `seq` del slot, igual que al guardar un pallet pesado (`saveRow`).
      const seqsHermanas = (dispatchData[tiendaSel] || [])
        .filter(i => claseNacional(i.pkg) === 'pallet')
        .map(i => seqDeSlotRef(tiendaSel, i.pickingSlotId));
      const item: DispatchItem = {
        id: crypto.randomUUID(),
        orden: ordenNacional('pallet', numeroParaUnidadNueva(seqsHermanas, slot.seq)), tipo: 'hogar', pkg: 'pallet',
        peso: 0, alto: 0, ancho: 0, largo: 0, guia: '', valor: 0,
        pickingSlotId: slot.id, canonical_id: slot.canonical_id ?? undefined, palletWeb: true,
      };
      dispatch({ type: 'ADD_ITEM', tienda: tiendaSel, item });
      setFormRows(prev => [...prev, {
        id: `saved-pweb-${Date.now()}`, pkg: 'pallet', tipo: 'hogar',
        peso: '', alto: '', ancho: '', largo: '',
        guia: '', valor: '', saved: true, savedItem: item, pickingSlotId: slot.id,
      }]);
      showToast(`✓ ${ordenToLabel(item.orden)} agregado como pallet web`, AVISO_OK);
      logActividad({ accion: 'registrar_item', fuente: 'nacional', tiendaCod: cod, tiendaNombre: tiendaSel,
        label: ordenToLabel(item.orden), peso: 0, alto: 0, slotId: slot.id });
    } finally { addingSlotRef.current.delete(key); }
  };

  // [Duplicar bulto] Crea `cantidad` copias de un bulto guardado con su MISMO peso y medidas,
  // agregadas al instante, sin pasar por el formulario. Solo para bultos (pkg 'box').
  const duplicarBulto = async (row: FormRow, cantidad: number) => {
    const src = row.savedItem;
    if (!src || !selectedTienda) return;
    const cod  = TIENDAS[selectedTienda]?.cod ?? '';
    const date = _localDate;
    // Números desde el `seq` de cada slot nuevo, sumando los que se van creando en esta vuelta
    // (la lista de la tienda no se actualiza hasta el próximo render).
    const seqsBultos = (dispatchData[selectedTienda] || [])
      .filter(i => claseNacional(i.pkg) === 'bulto')
      .map(i => seqDeSlotRef(selectedTienda, i.pickingSlotId));
    let creados = 0;
    for (let k = 0; k < cantidad; k++) {
      if (!cod) break;
      const { slot, error } = await crearSlotBodega({ date, store_cod: cod, tipo: 'B', contenido: 'hogar' });
      // No agregar un bulto "confirmado" sin fila real en picking_pallets — antes esto fallaba
      // en silencio y quedaba invisible para Seguimiento/Enrutador/Conteo de Flota.
      if (!slot) { showToast(`⚠ Se detuvo en ${creados}/${cantidad} — ${error}`, '#D32F2F'); break; }
      setPickingSlotsFull(prev => ({ ...prev, [selectedTienda]: [...(prev[selectedTienda] ?? []), slot] }));
      creados++;
      const stamp = Date.now();
      const item: DispatchItem = {
        id: crypto.randomUUID(), orden: ordenNacional('bulto', numeroParaUnidadNueva(seqsBultos, slot.seq)), tipo: src.tipo, pkg: 'box',
        peso: src.peso, alto: src.alto, ancho: src.ancho, largo: src.largo,
        guia: '', valor: 0, pickingSlotId: slot.id,
      };
      dispatch({ type: 'ADD_ITEM', tienda: selectedTienda, item });
      setFormRows(prev => [...prev, {
        id: `saved-dup-${stamp}-${k}`, pkg: 'box', tipo: src.tipo,
        peso: String(src.peso), alto: String(src.alto), ancho: String(src.ancho), largo: String(src.largo),
        guia: '', valor: '', saved: true, savedItem: item, pickingSlotId: slot.id,
      }]);
      seqsBultos.push(slot.seq ?? null);
      supabase.from('picking_pallets').update(camposParaSlot({ peso_kg: src.peso, alto: src.alto, ancho: src.ancho, largo: src.largo }))
        .eq('id', slot.id).then(({ error }) => { if (error) console.error('[duplicarBulto]', error.message); });
    }
    if (creados > 0) showToast(`✓ ${creados} bulto${creados === 1 ? '' : 's'} duplicado${creados === 1 ? '' : 's'}`, '#16A34A');
  };

  // Mapea el tipo del slot (P/B/C/CH) al TipoPaquete del formulario
  const SLOT_TIPO_TO_PKG: Record<string, TipoPaquete> = { P: 'pallet', B: 'box', C: 'contenedor', CH: 'chocolate' };
  // Estado del diálogo "Nuevo / Preexistente"
  const [dialogPkg, setDialogPkg] = useState<TipoPaquete | null>(null);
  // [Handheld] Número o código con que abrir el diálogo directo en "preexistente" (etiqueta escaneada
  // de otro día). Se borra al cerrar el diálogo.
  const [dialogRef, setDialogRef] = useState<string | null>(null);
  // [Handheld] La etiqueta es de un pallet borrado: el diálogo la comprueba solo y ofrece restaurar.
  const [dialogBorrado, setDialogBorrado] = useState(false);
  useEffect(() => { if (!dialogPkg) { setDialogRef(null); setDialogBorrado(false); } }, [dialogPkg]);

  // [Handheld] La etiqueta leída con el lector, esté donde esté el cursor. Ver useEscaneoBodega.ts.
  useEscaneoBodega({
    activo: !dialogPkg,
    slotsPorTienda: pickingSlotsFull,
    avisoDe: p => {
      const aviso = avisoDeUnidad(itemDeLaUnidad(dispatchData[p.claveTienda] ?? [], p.slot.id));
      return tiendaTerminada(TIENDAS[p.claveTienda]?.cod) ? avisoEnTerminada(aviso) : aviso;
    },
    pendientesDe: p => ({
      total: unidadesSinGuardar(slotsUnicos(pickingSlotsFull[p.claveTienda] ?? []), dispatchData[p.claveTienda] || []).total,
      estaFalta: !itemDeLaUnidad(dispatchData[p.claveTienda] ?? [], p.slot.id),
    }),
    bloqueada: cod => tiendaTerminada(cod),
    camionDe: cod => cargaCamion.get(claveTienda(cod))?.patente ?? null,
    // Acá los mapas se indexan por NOMBRE de tienda; la pertenencia se decide por código.
    codDeClave: c => TIENDAS[c]?.cod,
    // Hoy `TIENDAS` solo tiene tiendas de Regiones, así que esto no bloquea nada que antes
    // funcionara. Va igual porque el control tiene que ser simétrico: el día que este catálogo
    // crezca, el agujero se abre solo y en silencio. Ver CLAUDE.md, «Bodega tiene DOS espejos».
    deOtraBodega: cod => (esDeOtroEspejo(cod, 'nacional', isRegionesCod)
      ? avisoDeOtroEspejo(cod, espejoDeTienda(cod, isRegionesCod))
      : null),
    // Una etiqueta del otro espejo lleva a la persona a su pestaña, que la abre allá. Se guarda lo
    // pendiente antes de salir, igual que el botón Enrutador. Ver `saltoEntreBodegas.ts`.
    espejo: 'nacional',
    navegar: ruta => { flushPending(); router.push(ruta); },
    irA: p => {
      const tienda = TIENDAS[p.claveTienda];
      if (!tienda) return false;
      setSearch('');
      setFocoPallet(p.slot.id);
      dispatch({ type: 'SET_TIENDA', payload: tienda.name });
      catchUp();
      return true;
    },
    ofrecerPreexistente: (pallet, codigo, borrado) => {
      const tienda = Object.values(TIENDAS).find(t => t.cod === pallet.store_cod);
      if (!tienda) return false;
      setSearch('');
      dispatch({ type: 'SET_TIENDA', payload: tienda.name });
      catchUp();
      setDialogPkg(SLOT_TIPO_TO_PKG[pallet.tipo ?? 'P'] ?? 'pallet');
      setDialogRef(codigo);
      setDialogBorrado(!!borrado);
      return true;
    },
    showToast,
  });
  // [Handheld] Entre un pallet y otro la pantalla no se apaga mientras haya una tienda abierta.
  useWakeLock(!!selectedTienda);
  const PKG_LABEL: Record<TipoPaquete, string> = { pallet: 'Pallet', box: 'Bulto', contenedor: 'Contenedor', chocolate: 'Chocolate', adquisicion: 'Adquisición', 'web-retiro': 'Web / retiro' };
  const updateRow = (id: string, field: keyof FormRow, value: string) => {
    // `tocada` marca que esto es de la persona: desde acá, nada remoto lo pisa.
    setFormRows(prev => prev.map(r => r.id === id ? { ...r, [field]: value, tocada: true } : r));
  };
  const saveRow = async (row: FormRow, sinPesar = false) => {
    if (!selectedTienda) return;
    const isCont = row.pkg === 'contenedor';
    const isChoc = row.pkg === 'chocolate';
    // De qué caja es. La negra tiene medidas fijas y tara; la de cartón ni una ni otra —su tamaño
    // varía, así que no se le inventan medidas ni se le resta un peso constante. Espejo de StepForm.
    const caja: SubtipoCaja | null = isChoc && selectedTienda
      ? subtipoDeCaja((pickingSlotsFull[selectedTienda] ?? [])
          .find(s => s.id === row.pickingSlotId)?.subtipo)
      : null;
    const medidasCaja = caja ? medidasDeCaja(caja) : null;
    let p: number, a: number, aw: number, l: number;
    let tara: number | undefined;
    if (sinPesar) {
      // "Agregar sin pesar": se guarda con dimensiones en 0 (marca "sin pesar"), sin pedir
      // peso/alto/largo/ancho ni pasar por validarDimensiones.
      p = DIMS_SIN_PESAR.peso; a = DIMS_SIN_PESAR.alto; aw = DIMS_SIN_PESAR.ancho; l = DIMS_SIN_PESAR.largo;
    } else {
      if (caja) {
        // La caja se pesa ENTERA —no hay forma de pesar el contenido solo— y no es mercadería: se
        // descuenta lo que pesa vacía. Las DOS cajas tienen tara (negra 3,3 · cartón 0,4). Se
        // rechaza lo que no llega a la tara en vez de recortarlo a cero. Ver `pesoNetoDeCaja`.
        const neto = pesoNetoDeCaja(row.peso, caja);
        if (!neto.ok) { showToast(`⚠ ${neto.error}`, '#D32F2F'); return; }
        p = neto.neto;
      } else if (row.pkg === 'pallet') {
        // «Peso del pallet»: la tarima no es mercadería, se resta de lo que marcó la balanza.
        // Vacío = nada. Espejo de StepForm.
        const neto = pesoNetoPallet(row.peso, row.pesoPallet);
        if (!neto.ok) { showToast(`⚠ ${neto.error}`, '#D32F2F'); return; }
        p = neto.neto;
        tara = taraParaGuardar(neto.tara);
      } else {
        p = (leerPeso(row.peso) ?? 0);
        if (!p || p <= 0) { showToast('Ingresa el peso', '#D97706'); return; }
      }
      a  = isCont ? 150 : isChoc ? (medidasCaja?.alto  ?? 0) : (parseFloat(row.alto)  || 0);
      aw = row.pkg === 'pallet' ? 100 : isCont ? 80  : isChoc ? (medidasCaja?.ancho ?? 0) : (parseFloat(row.ancho) || 0);
      l  = row.pkg === 'pallet' ? 120 : isCont ? 110 : isChoc ? (medidasCaja?.largo ?? 0) : (parseFloat(row.largo) || 0);
      // [Guardia 2026-09-09] `validarDimensiones` solo revisa el MÁXIMO, y solo cuando el valor no
      // es 0 — un campo vacío (`parseFloat('') || 0` → 0) pasaba de largo sin ningún aviso y el
      // pallet/bulto se guardaba con alto/ancho/largo en 0. Santiago (StepForm.tsx) ya tenía este
      // mismo chequeo; acá faltaba.
      if (!isCont && !isChoc && !a) { showToast('Ingresa el alto', '#D97706'); return; }
      if (row.pkg === 'box' && (!aw || !l)) { showToast('Ingresa ancho y largo', '#D97706'); return; }
      const errores = (isCont || isChoc) ? [] : validarDimensiones(row.pkg, p, a, aw, l);
      if (errores.length) { showToast('⚠ ' + errores[0], '#D32F2F'); return; }
      // Un peso imposible se ataja ACÁ, con la balanza todavía al lado y el bulto todavía arriba.
      // El 28/09 un «353,7» al que se le perdió la coma quedó registrado como 9.357 kg y nadie lo
      // vio hasta cruzarlo contra Odoo al día siguiente. Ver `shared/pesoIngresado.ts`.
      const duro = pesoFueraDeRango(p, claseNacional(row.pkg));
      if (duro) { showToast(`⚠ ${duro}`, '#D32F2F'); return; }
      const aviso = avisoDePeso(p, claseNacional(row.pkg));
      if (aviso && !(await confirmar(pedidoPesoRaro(aviso)))) return;

    }
    // A diferencia de Santiago, este flujo no reintentaba crear el slot al confirmar: si
    // `addFormRow` falló al crearlo (carrera con otra alta concurrente — RC-4), el pallet
    // quedaba "confirmado" en el resumen local sin fila real en picking_pallets, invisible
    // para Seguimiento/Enrutador/Conteo de Flota. Último intento acá, igual que Santiago.
    let slotId = row.pickingSlotId;
    let slotRecienCreado = false;
    if (!slotId) {
      const { slot, error } = await crearSlotBodega({ date: _localDate, store_cod: TIENDAS[selectedTienda]?.cod ?? '', tipo: pkgCodeNacional(row.pkg), contenido: 'hogar' });
      if (!slot) { showToast(`⚠ No se pudo guardar (${error}) — reintenta`, '#D32F2F'); return; }
      slotId = slot.id;
      slotRecienCreado = true;
      setPickingSlotsFull(prev => ({ ...prev, [selectedTienda]: [...(prev[selectedTienda] ?? []), slot] }));
    }
    // La lista de ahora, no la del render en que se tocó Guardar: entre medio hubo un `await`.
    let currentItems = itemsVivosRef.current[selectedTienda] || [];
    // Edición de un ítem que no tenía slot: queda enlazado al slot recién creado, y así
    // `itemDeLaUnidad` lo encuentra y el guardado lo completa en vez de agregar otro.
    if (row.reemplaza && slotRecienCreado) {
      const enlazados = enlazarItemEditado(currentItems, i => sameStableItem(i, row.reemplaza), slotId);
      if (enlazados) {
        currentItems = enlazados;
        dispatch({ type: 'UPDATE_ITEMS', tienda: selectedTienda, items: currentItems });
        // Su llave pasa de `id:` a `slot:`: los otros equipos tienen que soltar la de antes, o se
        // quedan con los dos. Ver `marcarLapidaDeItem`.
        marcarLapidaDeItem(row.reemplaza.id);
      }
    }
    // El número sale del `seq` —el que quedó IMPRESO en la etiqueta—, no de la posición. Se pasan
    // los `seq` de las hermanas porque el número se fija UNA vez acá: una unidad sin `seq` que
    // cayera en su posición podría quedarse con el id de fila de otra.
    const pickingSlot = (pickingSlotsFull[selectedTienda] ?? []).find(s => s.id === slotId);
    const clase = claseNacional(row.pkg);
    const seqsHermanas = currentItems
      .filter(i => claseNacional(i.pkg) === clase)
      .map(i => seqDeSlotRef(selectedTienda, i.pickingSlotId));
    const orden = ordenNacional(clase, numeroParaUnidadNueva(seqsHermanas, pickingSlot?.seq));
    // Esta unidad ya puede tener ítem aunque la tarjeta diga "sin guardar": lo guardó otro equipo
    // mientras esta tarjeta estaba abierta. Entonces se completa ese ítem, no se agrega otro.
    const previo = itemDeLaUnidad(currentItems, slotId);
    const posItem = previo ? currentItems.indexOf(previo) : currentItems.length;
    const itemGuia  = hasPdf ? (pdfInfo?.guias[posItem]?.num || '') : row.guia.trim();
    const itemValor = hasPdf ? 0 : (parseFloat(row.valor) || 0);
    // Si la armó Picking, el tipo es el de su etiqueta (la tarjeta lo muestra bloqueado), salvo
    // que se haya unificado: ahí manda la mezcla de los dos. Ver `tipoQueManda`.
    const tipoGuardado: TipoContenido = contenidoRegiones(tipoQueManda(pickingSlot, row.tipo,
      (row.unidos ?? row.savedItem?.unidos ?? previo?.unidos ?? 0) > 0));
    const candidato: DispatchItem = { orden, tipo: tipoGuardado, pkg: row.pkg, peso: p, alto: a, ancho: aw, largo: l, guia: itemGuia, valor: itemValor, pickingSlotId: slotId, taraPallet: tara,
      // El producto escaneado; al reabrir una guardada, el que ya tenía.
      producto: row.producto ?? row.savedItem?.producto,
      // Unificada sigue unificada al guardar la altura (o al editarla después).
      unidos: row.unidos ?? row.savedItem?.unidos,
      juntado: row.juntado ?? row.savedItem?.juntado };
    const item = previo ? fusionarConPrevio(previo, candidato) : candidato;
    dispatch({ type: 'ADD_ITEM', tienda: selectedTienda, item });
    if (hasPdf && pdfInfo) {
      const newItems = agregarSinDuplicar(currentItems, { ...item, valor: 0 });
      const perItem = Math.round(pdfInfo.totalSum / newItems.length);
      dispatch({ type: 'UPDATE_ITEMS', tienda: selectedTienda, items: newItems.map((it, i) => ({ ...it, guia: pdfInfo.guias[i]?.num || '', valor: perItem })) });
    }
    const savedItem: DispatchItem = { ...item, id: previo?.id ?? crypto.randomUUID(),
      canonical_id: pickingSlot?.canonical_id ?? undefined,
      refs:  pickingSlot?.refs  ?? undefined,
      batch: pickingSlot?.batch ?? undefined };
    // `pickingSlotId` va SIEMPRE en la fila, no solo en el ítem: cuando el slot se creó recién acá
    // (el reintento de arriba), la fila se quedaba sin él. El backfill pregunta por los slots que
    // las filas declaran (`slotsRepresentados`), no encontraba este, y agregaba una SEGUNDA tarjeta
    // para la misma unidad. RM/Costa ya lo hacía (StepForm: mismo punto); acá faltaba.
    setFormRows(prev => prev.map(r => r.id === row.id ? { ...r, saved: true, savedItem, pickingSlotId: slotId, traSuma: false, editando: false, reemplaza: undefined } : r));
    // El toast "Agregado sin pesar" lo dispara el caller (botón "Sin pesar") justo después.
    if (!sinPesar) showToast(`✓ ${item.orden} ${previo ? 'actualizado' : 'agregado'}`, '#16A34A');
    logActividad({ accion: 'registrar_item', fuente: 'nacional', tiendaCod: TIENDAS[selectedTienda]?.cod,
      tiendaNombre: selectedTienda, label: ordenToLabel(item.orden), peso: item.peso, alto: item.alto, contenido: item.tipo, slotId });
    // [Bodega · uso simultáneo] Ver el mismo punto en StepForm.tsx — la unidad ya tenía un ítem
    // pesado de verdad y alguien la volvió a pesar. Registrarlo evita depender de otra medición
    // manual como la del 17/09.
    if (esReingresoDeVerdad(previo, !!row.traSuma)) {
      logActividad({ accion: 'reingreso', fuente: 'nacional', tiendaCod: TIENDAS[selectedTienda]?.cod,
        tiendaNombre: selectedTienda, label: ordenToLabel(item.orden), peso: item.peso, alto: item.alto,
        pesoPrevio: previo!.peso, altoPrevio: previo!.alto, contenido: item.tipo, slotId });
    }

    // Sincronizar dimensiones en picking_pallets — a esta altura slotId siempre existe (si
    // faltaba, se creó arriba o la función ya retornó). Con las medidas ya fusionadas: un "sin
    // pesar" encima de un bulto pesado no le borra el peso en Picking.
    const pesoV = esSinPesar(item) ? 0 : (Math.round((item.alto * item.ancho * item.largo) / 6000 * 10) / 10 || null);
    // Si el slot ya no existe, esto AVISA en vez de decir que guardó. Mismo cambio y mismo porqué
    // que en RM/Costa — ver `actualizarSlotPicking`.
    void actualizarSlotPicking(slotId, {
      peso_kg: item.peso, alto: item.alto, ancho: item.ancho, largo: item.largo, peso_v: pesoV,
    }).then(r => {
      if (r.error) console.error('[picking_pallets update]', r.error);
      if (r.yaNoExiste) showToast(AVISO_SLOT_BORRADO, '#D32F2F');
    });
  };


  const editSavedRow = (rowId: string) => {
    if (!selectedTienda) return;
    const row = formRows.find(r => r.id === rowId);
    if (!row?.savedItem) return;
    // El ítem NO se borra al abrir la edición. Antes sí, sin lápida: si la persona salía de la
    // tienda sin volver a guardar, la unidad reaparecía «sin guardar» con sus datos (los tenía el
    // slot de Picking), y otro equipo la devolvía con el peso viejo. Ahora queda guardado tal cual
    // hasta el nuevo «Guardar», que lo reemplaza (`itemDeLaUnidad` + `fusionarConPrevio`).
    // Sin slot de Picking tampoco se borra (15/10/2026): antes sí, y salir sin guardar lo perdía.
    // La fila recuerda cuál es (`reemplaza`) y el guardado lo enlaza al slot nuevo.
    const reemplaza = row.savedItem.pickingSlotId == null ? { id: row.savedItem.id, orden: row.savedItem.orden } : undefined;
    // Los campos salen del ítem que la tarjeta muestra, no de lo que quedó escrito en la fila, y la
    // fila pasa a ser la de «Ahora». Sin las dos cosas, el 14/10 en 06MQH se editó el P2 (sin pesar)
    // viendo los 237 kg del P1, y se guardó eso. Ver `camposParaEditar`.
    const slot = (pickingSlotsFull[selectedTienda] ?? []).find(s => s.id === (row.pickingSlotId ?? row.savedItem!.pickingSlotId));
    const campos = camposParaEditar(row.savedItem, row.savedItem.pkg === 'chocolate' ? subtipoDeCaja(slot?.subtipo) : null, row);
    setFormRows(prev => prev.map(r => r.id === rowId ? { ...r, ...campos, saved: false, savedItem: undefined, editando: true, reemplaza } : r));
    elegirActiva(rowId);
  };

  // Borra el slot de picking_pallets vinculado y lo quita de pickingSlotsFull.
  //
  // `ctx` NO es opcional: es lo que hace que el borrado quede en la bitácora con tienda y número.
  // Ver `eliminarSlotPicking` — de los caminos que borran, la mayoría no escribía nada.
  const deletePickingSlot = (
    slotId: number | undefined,
    ctx: { label?: string; yaRegistrado?: boolean },
  ) => {
    if (!slotId || !selectedTienda) return;
    const name = selectedTienda;
    eliminarSlotPicking(slotId, {   // DB delete + guard anti-revive (RC-3) + bitácora
      fuente: 'nacional', tiendaCod: TIENDAS[name]?.cod, tiendaNombre: name,
      label: ctx.label, yaRegistrado: ctx.yaRegistrado,
    });
    setPickingSlotsFull(prev => {
      const next = { ...prev };
      if (next[name]) next[name] = next[name].filter(s => s.id !== slotId);
      return next;
    });
  };

  const deleteSavedRow = (rowId: string) => {
    if (!selectedTienda) return;
    const tienda = selectedTienda;
    const row = formRows.find(r => r.id === rowId);
    const borrado = row?.savedItem;
    if (borrado) {
      const currentItems = dispatchData[tienda] || [];
      // Match por clave ESTABLE (pickingSlotId), no por pkg+orden (frágil: borraba el ítem equivocado).
      const idx = currentItems.findIndex(i => sameStableItem(i, borrado));
      if (idx !== -1) dispatch({ type: 'DELETE_ITEM', tienda, idx });
// El `eliminar_item` ya NO se escribe acá: lo escribe `eliminarSlotPicking`, que es por donde
      // pasan todos los caminos. Acá solo se registraba si la fila conservaba su `savedItem`.
    }
    // Su número (seq) se lee ANTES de borrar el slot: después ya no hay de dónde sacarlo, y es lo
    // que permite que el Revertir lo devuelva como CH3 y no como el siguiente libre.
    const slotIdBorrado = row?.pickingSlotId ?? borrado?.pickingSlotId;
    const slotAntes = slotIdBorrado != null
      ? (pickingSlotsFullRef.current[tienda] ?? []).find(s => s.id === slotIdBorrado)
      : undefined;
    deletePickingSlot(slotIdBorrado, { label: borrado?.orden ?? (row ? labelDeFila(row, formRows) : undefined) });
    setFormRows(prev => prev.filter(r => r.id !== rowId));
    if (borrado) armarUndo(`${ordenToLabel(borrado.orden)} eliminado`, () => reAgregarItem(borrado, tienda, slotAntes));
  };

  // «Eliminar» de la barra de sumar: los bultos/CH marcados, de una vez. Ver `borrarVarios.ts`.
  const eliminarMarcados = async (rowIds: string[]) => {
    if (!selectedTienda) return;
    const tienda = selectedTienda;
    const { unicas: filas } = unidadesSinRepetir(formRows.filter(r => rowIds.includes(r.id) && r.saved && r.savedItem));
    if (!(await confirmarEliminarVarios(filas.map(r => labelDeFila(r, formRows))))) return;
    for (const idx of indicesABorrar(dispatchData[tienda] || [], filas, (i, r) => sameStableItem(i, r.savedItem))) {
      dispatch({ type: 'DELETE_ITEM', tienda, idx });
    }
    const deshacer: { item: DispatchItem; slotAntes?: PickingSlot }[] = [];
    for (const row of filas) {
      // El número (seq) se lee ANTES de borrar el slot, como en `deleteSavedRow`.
      const slotId = row.pickingSlotId ?? row.savedItem?.pickingSlotId;
      const slotAntes = slotId != null ? (pickingSlotsFullRef.current[tienda] ?? []).find(s => s.id === slotId) : undefined;
      deletePickingSlot(slotId, { label: row.savedItem?.orden ?? labelDeFila(row, formRows) });
      if (row.savedItem) deshacer.push({ item: row.savedItem, slotAntes });
    }
    const ids = new Set(rowIds);
    setFormRows(prev => prev.filter(r => !ids.has(r.id) && !filas.some(f => esMismaUnidad(r, f))));
    setMergeSel(new Set());
    if (deshacer.length > 0) {
      armarUndo(`${deshacer.length} eliminado${deshacer.length > 1 ? 's' : ''}`, async () => {
        for (const d of deshacer) await reAgregarItem(d.item, tienda, d.slotAntes);
      });
    }
  };

  const removeUnsavedRow = async (rowId: string) => {
    const row = formRows.find(r => r.id === rowId);
    if (!(await confirmarQuitarSinGuardar(row ? labelDeFila(row, formRows) : 'esta unidad', row?.pickingSlotId != null))) return;
    // Sin pesar también se registra: esa unidad ya tiene una etiqueta IMPRESA de Picking.
    deletePickingSlot(row?.pickingSlotId, { label: row ? labelDeFila(row, formRows) : undefined });
    setFormRows(prev => prev.filter(r => r.id !== rowId));
  };

  // [Revertir borrado] Re-crea el slot (create-bodega) y re-agrega el item borrado con su carga.
  const reAgregarItem = async (item: DispatchItem, tienda: string, slotAntes?: PickingSlot) => {
    const cod = TIENDAS[tienda]?.cod ?? '';
    // Vuelve con su número de antes si nadie lo tomó (ver recrearSlotConNumero); las medidas y el
    // peso se le escriben en el mismo update.
    const { slot, conservoNumero, error } = await recrearSlotConNumero({
      date: _localDate, store_cod: cod,
      tipo: slotAntes?.tipo ?? pkgCodeNacional(item.pkg), contenido: slotAntes?.contenido ?? 'hogar',
      seqOriginal: slotAntes?.seq, canonicalOriginal: slotAntes?.canonical_id ?? item.canonical_id,
      peso: item.peso, alto: item.alto, largo: item.largo, ancho: item.ancho,
    });
    // Sin repetir: la recarga de Picking puede haberlo traído ya (60PBL). Ver `slotsUnicos.ts`.
    if (slot) setPickingSlotsFull(prev => ({ ...prev, [tienda]: agregarSlots(prev[tienda], [slot]) }));
    // Un CH que no recuperó su número toma el nuevo también en el `orden`: si no, la card y el ID de
    // Sheets dirían CH3 mientras la caja y el slot dicen otra cosa.
    const orden = item.pkg === 'chocolate' && slot?.seq && !conservoNumero
      ? ordenNacional('chocolate', slot.seq) : item.orden;
    dispatch({ type: 'ADD_ITEM', tienda, item: {
      ...item, orden, pickingSlotId: slot?.id, canonical_id: slot?.canonical_id ?? item.canonical_id,
    } });
    logActividad({ accion: 'revertir', fuente: 'nacional', tiendaCod: cod || undefined, tiendaNombre: tienda,
      revierte: 'borrado', label: ordenToLabel(orden), slotId: slot?.id });
    // Se re-agrega igual sin # cuando falla la creación (mejor que perder la restauración), pero
    // AVISA: si no, el pallet quedaría invisible para Seguimiento/Enrutador sin que nadie lo notara.
    const antes = ordenToLabel(item.orden), ahora = ordenToLabel(orden);
    if (!slot) showToast(`⚠ ${antes} restaurado sin # de bodega (${error})`, '#D97706');
    else if (slotAntes?.seq != null && !conservoNumero) {
      showToast(`↩ ${antes} restaurado${ahora !== antes ? ` como ${ahora}` : ''} con código nuevo — el suyo ya estaba tomado`, '#D97706');
    } else showToast(`↩ ${antes} restaurado`, '#16A34A');
  };

  // [Revertir suma] Foto de lo que había ANTES de sumar bultos/CH a un pallet. Sumar borra el slot
  // del bulto (item + slot), así que revertir tiene que re-crearlo —con su número original— y
  // devolverle al pallet el peso que tenía. Se toma antes de tocar nada.
  interface SumaSnap {
    tienda: string;
    cod: string;
    palletLabel: string;
    itemsAntes: DispatchItem[];
    tgtSlot?: number;
    tgtPesoAntes: number | null;
    origenes: {
      label: string; slotId?: number; tipo: string; contenido: string;
      seq: number | null; canonical: string | null;
      peso: number; alto: number; largo: number; ancho: number;
    }[];
  }

  const snapshotSuma = (tienda: string, origenRows: FormRow[], palletRow: FormRow, palletLabel: string, pesoPalletAntes: number): SumaSnap => {
    const slots = pickingSlotsFullRef.current[tienda] ?? [];
    const tgtSlot = palletRow.pickingSlotId ?? palletRow.savedItem?.pickingSlotId;
    const sTgt = tgtSlot != null ? slots.find(s => s.id === tgtSlot) : undefined;
    return {
      tienda,
      cod: TIENDAS[tienda]?.cod ?? '',
      palletLabel,
      itemsAntes: [...(dispatchData[tienda] || [])],
      tgtSlot,
      // El peso del SLOT tal cual estaba (null incluido); si no hay slot, el de la card.
      tgtPesoAntes: sTgt ? sTgt.peso_kg : pesoPalletAntes,
      origenes: origenRows.map(r => {
        const slotId = r.pickingSlotId ?? r.savedItem?.pickingSlotId;
        const sl = slotId != null ? slots.find(x => x.id === slotId) : undefined;
        const it = r.savedItem;
        return {
          label: labelDeFila(r, formRows),
          slotId,
          tipo: sl?.tipo ?? pkgCodeNacional(r.pkg),
          contenido: sl?.contenido ?? 'hogar',
          seq: sl?.seq ?? null,
          canonical: sl?.canonical_id ?? it?.canonical_id ?? null,
          peso:  it?.peso  ?? ((leerPeso(r.peso) ?? 0)),
          alto:  it?.alto  ?? (parseFloat(r.alto)  || 0),
          largo: it?.largo ?? (parseFloat(r.largo) || 0),
          ancho: it?.ancho ?? (parseFloat(r.ancho) || 0),
        };
      }),
    };
  };

  const revertirSuma = async (snap: SumaSnap) => {
    const mapa = new Map<number, number | undefined>();
    const nuevos: PickingSlot[] = [];
    let sinSlot = 0, conCodigoNuevo = 0;
    for (const o of snap.origenes) {
      const r = await recrearSlotConNumero({
        date: _localDate, store_cod: snap.cod, tipo: o.tipo, contenido: o.contenido,
        seqOriginal: o.seq, canonicalOriginal: o.canonical,
        peso: o.peso, alto: o.alto, largo: o.largo, ancho: o.ancho,
      });
      if (o.slotId != null) mapa.set(o.slotId, r.slot?.id);
      if (!r.slot) sinSlot++;
      else { nuevos.push(r.slot); if (o.seq != null && !r.conservoNumero) conCodigoNuevo++; }
    }
    // El pallet vuelve al peso que tenía antes de recibir la suma.
    if (snap.tgtSlot != null) {
      supabase.from('picking_pallets').update({ peso_kg: snap.tgtPesoAntes }).eq('id', snap.tgtSlot)
        .then(({ error }) => { if (error) console.error('[revertirSuma tgt]', error.message); });
    }
    setPickingSlotsFull(prev => {
      const arr = (prev[snap.tienda] ?? []).map(sl => (sl.id === snap.tgtSlot ? { ...sl, peso_kg: snap.tgtPesoAntes } : sl));
      // La recarga de Picking puede haberlos traído ya: agregarlos de nuevo duplicaba tarjetas (60PBL).
      return { ...prev, [snap.tienda]: agregarSlots(arr, nuevos) };
    });
    // Los items de antes, apuntando a los slots re-creados, y renumerados con el seq que quedó: un
    // CH que no recuperó su número toma el nuevo también en su `orden` (el que va a Sheets).
    const seqLocal = new Map<number, number | null>([
      ...(pickingSlotsFullRef.current[snap.tienda] ?? []).map(sl => [sl.id, sl.seq] as const),
      ...nuevos.map(sl => [sl.id, sl.seq] as const),
    ]);
    const restaurados = renumerarOrdenNacional(remapSlots(snap.itemsAntes, mapa),
      i => (i.pickingSlotId != null ? seqLocal.get(i.pickingSlotId) ?? null : null));
    dispatch({ type: 'UPDATE_ITEMS', tienda: snap.tienda, items: restaurados });
    // Reabrir la tienda → la reconstrucción rearma las cards desde items+slots (igual que revertirUnificacion).
    dispatch({ type: 'SET_TIENDA', payload: null });
    setTimeout(() => dispatch({ type: 'SET_TIENDA', payload: snap.tienda }), 40);
    logActividad({ accion: 'revertir', fuente: 'nacional', tiendaCod: snap.cod || undefined, tiendaNombre: snap.tienda,
      revierte: 'suma', sourceLabel: snap.origenes.map(o => o.label).join(', '), label: snap.palletLabel, slotId: snap.tgtSlot });
    if (sinSlot) {
      showToast(`⚠ Suma revertida, pero ${sinSlot === 1 ? 'uno quedó' : `${sinSlot} quedaron`} sin # de bodega — revisa la tienda`, '#D97706');
    } else if (conCodigoNuevo) {
      showToast(`↩ Suma revertida · ${conCodigoNuevo === 1 ? 'uno volvió' : `${conCodigoNuevo} volvieron`} con código nuevo (el suyo ya estaba tomado)`, '#D97706');
    } else showToast('↩ Suma revertida', '#16A34A');
  };

  // [Revertir unificación] Deshace una unión: re-crea el slot del source, restaura el peso del
  // target, restaura los items previos (source → slot nuevo) y REABRE la tienda para que la
  // reconstrucción rearme las cards deterministamente.
  interface UnionSnap { name: string; itemsAntes: DispatchItem[]; sourceItem: DispatchItem; oldSrcSlot?: number; tgtSlot?: number; tgtPeso: number; }
  const revertirUnificacion = async (snap: UnionSnap) => {
    const { name, itemsAntes, sourceItem, oldSrcSlot, tgtSlot, tgtPeso } = snap;
    const cod = TIENDAS[name]?.cod ?? '';
    let newSrcSlotId: number | undefined;
    const { slot: nuevoSlot, error } = await crearSlotBodega({ date: _localDate, store_cod: cod, tipo: pkgCodeNacional(sourceItem.pkg), contenido: 'hogar' });
    if (nuevoSlot) newSrcSlotId = nuevoSlot.id;
    // El source queda sin # si falla — ahora AVISA en vez de fallar en silencio.
    else showToast(`⚠ Revertido sin # de bodega para el source (${error})`, '#D97706');
    if (tgtSlot) supabase.from('picking_pallets').update({ peso_kg: tgtPeso }).eq('id', tgtSlot).then(({ error }) => { if (error) console.error('[revert union tgt]', error.message); });
    if (newSrcSlotId) supabase.from('picking_pallets').update(camposParaSlot({ peso_kg: sourceItem.peso, alto: sourceItem.alto, ancho: sourceItem.ancho, largo: sourceItem.largo })).eq('id', newSrcSlotId).then(({ error }) => { if (error) console.error('[revert union src]', error.message); });
    setPickingSlotsFull(prev => {
      const arr = [...(prev[name] ?? [])].map(s => (s.id === tgtSlot ? { ...s, peso_kg: tgtPeso } : s));
      if (nuevoSlot) arr.push(nuevoSlot);
      return { ...prev, [name]: arr };
    });
    dispatch({ type: 'UPDATE_ITEMS', tienda: name, items: remapPickingSlot(itemsAntes, oldSrcSlot, newSrcSlotId) });
    dispatch({ type: 'SET_TIENDA', payload: null });
    setTimeout(() => dispatch({ type: 'SET_TIENDA', payload: name }), 40);
    logActividad({ accion: 'revertir', fuente: 'nacional', tiendaCod: TIENDAS[name]?.cod, tiendaNombre: name,
      revierte: 'unificacion', sourceLabel: ordenToLabel(sourceItem.orden), slotId: tgtSlot });
    showToast('↩ Unificación revertida', '#16A34A');
  };

  // [Unificar inline] La unificación P3→P1 se hace ahora inline y automática (iniciarUnionInline
  // suma+borra el source en el acto y reabre el target para la altura), conservando el código de
  // P1. Ya no se usa el modal ni /api/picking-pallets/combine para este flujo.

  // Sumar un Bulto/Chocolate a un Pallet/Contenedor: el bulto se elimina (item + slot) y
  // su peso se SUMA al destino (P3 #4). El destino conserva su altura. Sin modal ni altura.
  const sumarBultoAPallet = (bultoRowId: string, palletLabel: string, palletRowId: string) => {
    if (!selectedTienda) return;
    const bultoRow  = formRows.find(r => r.id === bultoRowId);
    const palletRow = formRows.find(r => r.id === palletRowId);
    if (!bultoRow || !palletRow) {
      // No debería pasar; si pasa, avisar en vez de quedarse en silencio (evita "freeze").
      showToast('No se pudo sumar: recarga la tienda e inténtalo otra vez', '#D97706');
      return;
    }
    const bultoPeso  = pesoNetoDeTarjeta(bultoRow);
    const pesoActual = pesoNetoDeTarjeta(palletRow);
    const nuevoPeso  = sumPeso(pesoActual, bultoPeso);

    // El destino se reconfirma ANTES de borrar nada. Antes se borraba el slot del bulto y recién
    // después se chequeaba: si el pallet había cambiado, la función salía con el slot ya borrado y
    // el item todavía en pie — un bulto sin slot, invisible para Seguimiento y el Enrutador.
    if (palletRow.savedItem && !findItemForRow(dispatchData[selectedTienda] || [], { pickingSlotId: palletRow.pickingSlotId, savedItem: palletRow.savedItem })) {
      showToast('El pallet destino cambió — recarga la tienda e inténtalo otra vez', '#D97706');
      return;
    }
    // La unidad tiene que seguir guardada: si ya no está, esta tarjeta era una repetida o vieja y
    // sumarla agregaría su peso otra vez (60PBL, 20/10/2026). Se quita de la pantalla y no se suma.
    if (bultoRow.savedItem && !findItemForRow(dispatchData[selectedTienda] || [], { pickingSlotId: bultoRow.pickingSlotId, savedItem: bultoRow.savedItem })) {
      setFormRows(prev => prev.filter(r => r.id !== bultoRowId));
      showToast('Esa tarjeta ya se había sumado o borrado: se quitó y no se sumó otra vez', AVISO_ESPERA);
      return;
    }
    const snap = snapshotSuma(selectedTienda, [bultoRow], palletRow, palletLabel, pesoActual);
    // Que el pallet diga lo que lleva adentro: sin esto el CH desaparecía sin dejar rastro.
    // El pallet puede estar reabierto sin guardar (tras otra suma o una unión): su tarjeta ya no
    // tiene `savedItem`, pero el ítem sigue guardado. Antes se buscaba solo por `savedItem` y la suma
    // no le llegaba al ítem: el bulto se borraba, el slot quedaba con el peso nuevo y Bodega con el
    // de antes. Si nadie apretaba Agregar, esos kilos no se contaban (LAS BRUJAS, pruebas 22/10; espejo de RM).
    const palletItem = palletRow.savedItem ?? itemDeLaUnidad(dispatchData[selectedTienda] || [], palletRow.pickingSlotId);
    const juntado = juntadoTrasSumar(palletItem?.juntado ?? palletRow.juntado, [bultoRow.pkg === 'chocolate' ? 'CH' : 'B'],
      { destino: datosDeFila(palletRow, formRows, palletLabel), sumadas: [datosDeFila(bultoRow, formRows)], ...autoria() });

    deletePickingSlot(bultoRow.pickingSlotId ?? bultoRow.savedItem?.pickingSlotId, { yaRegistrado: true });

    // Contexto: un solo UPDATE_ITEMS — quita el bulto guardado (si lo estaba) y suma el peso
    // al pallet guardado (si lo está). El match es por id ESTABLE (pickingSlotId/orden) — no
    // por pkg+orden, que cambia bajo renumberItems tras un eco remoto (causa del "freeze").
    if (bultoRow.savedItem || palletItem) {
      const cur = dispatchData[selectedTienda] || [];
      const newItems = cur
        .filter(i => !sameStableItem(i, bultoRow.savedItem))
        .map(i => sameStableItem(i, palletItem) ? { ...i, peso: nuevoPeso, juntado } : i);
      dispatch({ type: 'UPDATE_ITEMS', tienda: selectedTienda, items: renumberItems(newItems) });
    }

    // Form: quitar el bulto y reabrir la tarjeta del pallet con el peso ya sumado, para confirmar
    // la altura — la carga creció y esa medida es la única que el sistema no puede deducir
    // (ver reaperturaAltura.ts). El item sigue guardado: si nadie confirma, no se pierde nada.
    const altoPrevio = palletRow.savedItem?.alto ?? (parseFloat(palletRow.alto) || 0);
    // Con el bulto se va cualquier otra tarjeta de la misma unidad: ya quedó sumada.
    setFormRows(prev => prev
      .filter(r => r.id !== bultoRowId && (r.id === palletRowId || !esMismaUnidad(r, bultoRow)))
      .map(r => r.id === palletRowId
        ? { ...r, saved: false, savedItem: undefined, traSuma: true, peso: pesoEnTarjeta(nuevoPeso, taraDeTarjeta(r)), pesoPallet: taraEnTarjeta(taraDeTarjeta(r)),
            alto: altoPrevio ? String(altoPrevio) : '', juntado, mergeReopened: true, mergeMotivo: 'suma' as const }
        : r));

    // BD: actualizar el peso del slot del destino (si tiene slot de picking)
    const targetSlotId = palletRow.pickingSlotId ?? palletRow.savedItem?.pickingSlotId;
    if (targetSlotId) {
      supabase.from('picking_pallets').update({ peso_kg: nuevoPeso }).eq('id', targetSlotId)
        .then(({ error }) => { if (error) console.error('[sumarBultoAPallet peso]', error.message); });
    }

    setFormMergeState(null);
    showToast(toastSuma(palletLabel, bultoPeso), '#2563EB');
    logActividad({ accion: 'sumar', fuente: 'nacional', tiendaCod: TIENDAS[selectedTienda]?.cod,
      tiendaNombre: selectedTienda, sourceLabel: bultoRow.pkg === 'chocolate' ? 'CH' : 'bulto',
      label: palletLabel, peso: bultoPeso, slotId: targetSlotId });
    armarUndo(etiquetaSuma(snap.origenes.map(o => o.label), palletLabel), () => revertirSuma(snap));
  };

  // [Sumar en masa] Igual que sumarBultoAPallet pero para VARIOS bultos/CH de una sola vez:
  // se acumulan todos los pesos con sumarPesoMultiple (NO loopear la single — en un loop síncrono
  // leería el peso del destino desactualizado entre iteraciones) y se hace UN solo UPDATE_ITEMS,
  // UN solo setFormRows y UN solo update de BD para el slot destino.
  const sumarVariosAPallet = (bultoRowIds: string[], palletRowId: string) => {
    if (!selectedTienda) return;
    const palletRow = formRows.find(r => r.id === palletRowId);
    // Una unidad se suma una vez aunque haya dos tarjetas para ella. Ver `unidadesSinRepetir.ts`.
    const { unicas: bultoRows, repetidas } = unidadesSinRepetir(formRows.filter(r => bultoRowIds.includes(r.id) && (r.pkg === 'box' || r.pkg === 'chocolate')));
    if (!palletRow || bultoRows.length === 0) {
      showToast('No se pudo sumar: recarga la tienda e inténtalo otra vez', '#D97706');
      return;
    }
    const pesosBultos = bultoRows.map(r => pesoNetoDeTarjeta(r));
    const pesoActual  = pesoNetoDeTarjeta(palletRow);
    const nuevoPeso   = sumarPesoMultiple(pesoActual, pesosBultos);
    // El número impreso (`seq`), igual que la tarjeta. Antes contaba la posición: borrado P1, el
    // pallet que la tarjeta llama P3 se anunciaba como «P2» en el aviso, el deshacer y la bitácora.
    const palletLabel = labelDeFila(palletRow, formRows);

    // El destino se reconfirma ANTES de borrar nada. Antes se borraba el slot del bulto y recién
    // después se chequeaba: si el pallet había cambiado, la función salía con el slot ya borrado y
    // el item todavía en pie — un bulto sin slot, invisible para Seguimiento y el Enrutador.
    if (palletRow.savedItem && !findItemForRow(dispatchData[selectedTienda] || [], { pickingSlotId: palletRow.pickingSlotId, savedItem: palletRow.savedItem })) {
      showToast('El pallet destino cambió — recarga la tienda e inténtalo otra vez', '#D97706');
      return;
    }
    const snap = snapshotSuma(selectedTienda, bultoRows, palletRow, palletLabel, pesoActual);
    // Reabierto sin guardar: el ítem se busca por su unidad. Ver `sumarBultoAPallet`.
    const palletItem = palletRow.savedItem ?? itemDeLaUnidad(dispatchData[selectedTienda] || [], palletRow.pickingSlotId);
    const juntado = juntadoTrasSumar(palletItem?.juntado ?? palletRow.juntado, bultoRows.map(r => r.pkg === 'chocolate' ? 'CH' : 'B'),
      { destino: datosDeFila(palletRow, formRows, palletLabel), sumadas: bultoRows.map(r => datosDeFila(r, formRows)), ...autoria() });

    for (const bultoRow of bultoRows) {
      deletePickingSlot(bultoRow.pickingSlotId ?? bultoRow.savedItem?.pickingSlotId, { yaRegistrado: true });
    }

    // Contexto: un solo UPDATE_ITEMS — quita TODOS los bultos guardados seleccionados y suma el
    // peso total al pallet guardado. Mismo match por id ESTABLE (sameStableItem) que la single.
    if (bultoRows.some(r => r.savedItem) || palletItem) {
      const cur = dispatchData[selectedTienda] || [];
      const newItems = cur
        .filter(i => !bultoRows.some(r => r.savedItem && sameStableItem(i, r.savedItem)))
        .map(i => sameStableItem(i, palletItem) ? { ...i, peso: nuevoPeso, juntado } : i);
      dispatch({ type: 'UPDATE_ITEMS', tienda: selectedTienda, items: renumberItems(newItems) });
    }

    // Form: quitar TODOS los bultos seleccionados y reabrir la tarjeta del pallet con el peso ya
    // sumado, para confirmar la altura (ver reaperturaAltura.ts).
    // Las repetidas también se van de la pantalla: eran la misma unidad, que ya quedó sumada.
    const bultoRowIdSet = new Set(bultoRowIds);
    const altoPrevio = palletRow.savedItem?.alto ?? (parseFloat(palletRow.alto) || 0);
    setFormRows(prev => prev
      .filter(r => !bultoRowIdSet.has(r.id) && (r.id === palletRowId || !bultoRows.some(b => esMismaUnidad(r, b))))
      .map(r => r.id === palletRowId
        ? { ...r, saved: false, savedItem: undefined, traSuma: true, peso: pesoEnTarjeta(nuevoPeso, taraDeTarjeta(r)), pesoPallet: taraEnTarjeta(taraDeTarjeta(r)),
            alto: altoPrevio ? String(altoPrevio) : '', juntado, mergeReopened: true, mergeMotivo: 'suma' as const }
        : r));

    // BD: un solo update del peso del slot destino
    const targetSlotId = palletRow.pickingSlotId ?? palletRow.savedItem?.pickingSlotId;
    if (targetSlotId) {
      supabase.from('picking_pallets').update({ peso_kg: nuevoPeso }).eq('id', targetSlotId)
        .then(({ error }) => { if (error) console.error('[sumarVariosAPallet peso]', error.message); });
    }

    setFormMergeState(null);
    setMergeSel(new Set());
    showToast(repetidas > 0
      ? `${toastSuma(palletLabel, sumarPesoMultiple(0, pesosBultos), bultoRows.length)} · ${avisoRepetidas(repetidas)}`
      : toastSuma(palletLabel, sumarPesoMultiple(0, pesosBultos), bultoRows.length), repetidas > 0 ? AVISO_ESPERA : AVISO_OK);
    logActividad({ accion: 'sumar', fuente: 'nacional', tiendaCod: TIENDAS[selectedTienda]?.cod,
      tiendaNombre: selectedTienda, sourceLabel: `${bultoRows.length} ítems`, label: palletLabel,
      peso: sumarPesoMultiple(0, pesosBultos), slotId: targetSlotId });
    armarUndo(etiquetaSuma(snap.origenes.map(o => o.label), palletLabel), () => revertirSuma(snap));
  };

  /* ── Unificar pallets/contenedores INLINE (P3 → P1) ───────────────────────────────────
     Igual de automático que sumar un CH a un pallet: SIN modal ni confirmación. El peso de P3
     se suma a P1; P1 conserva su slot/código; P3 se borra (slot + item) en el acto. Luego P1
     se reabre como card editable con el peso ya sumado para ingresar/ajustar la altura y
     "Agregar" (guardado normal). Se actualizan AMBOS cachés de slots (light + full) para que
     NO aparezca el fantasma "¿Con cuál fue unificado?" (gP usa el light). Navegación-safe. */
  // Una unión a la vez: con la espera de la base, un doble toque mandaría la misma dos veces.
  const uniendoRef = useRef(false);
  const iniciarUnionInline = async (sourceRow: FormRow, targetRow: FormRow, srcLabel?: string, tgtLabel?: string) => {
    if (!selectedTienda) return;
    const name      = selectedTienda;
    const srcPeso   = pesoNetoDeTarjeta(sourceRow);
    const tgtPeso   = pesoNetoDeTarjeta(targetRow);
    const nuevoPeso = sumPeso(tgtPeso, srcPeso);
    const prevAlto  = targetRow.savedItem?.alto ?? (parseFloat(targetRow.alto) || 0);
    const srcSlot   = sourceRow.pickingSlotId ?? sourceRow.savedItem?.pickingSlotId;
    const tgtSlot   = targetRow.pickingSlotId ?? targetRow.savedItem?.pickingSlotId;
    const mguia     = unionRefs(targetRow.savedItem?.guia ?? targetRow.guia, sourceRow.savedItem?.guia ?? sourceRow.guia);
    // El tipo de carga del unido junta los dos, igual que al combinar desde el Resumen. Antes se
    // quedaba con el del destino: Comida + Aseo salía «Comida» y la planilla perdía el Aseo.
    const mtipo: TipoContenido = unirTipos(sourceRow.savedItem?.tipo ?? sourceRow.tipo, targetRow.savedItem?.tipo ?? targetRow.tipo);
    // Para que se vea unificado (chip y franja morada). Ver `unidosTrasUnir`.
    const unidos = unidosTrasUnir(targetRow.savedItem ?? targetRow, sourceRow.savedItem ?? sourceRow);
    // De qué tipo era cada uno, y lo que ya traían sumado. Ver `juntadoTrasUnir`.
    const juntado = juntadoTrasUnir(
      { juntado: targetRow.savedItem?.juntado ?? targetRow.juntado, tipo: targetRow.savedItem?.tipo ?? targetRow.tipo,
        datos: datosDeFila(targetRow, formRows, tgtLabel) },
      { juntado: sourceRow.savedItem?.juntado ?? sourceRow.juntado, tipo: sourceRow.savedItem?.tipo ?? sourceRow.tipo,
        datos: datosDeFila(sourceRow, formRows, srcLabel) }, autoria());
    // ── LA BASE PRIMERO (15/10/2026) ─────────────────────────────────────────────────────────
    // Antes la pantalla quitaba el ítem del origen y DESPUÉS mandaba la unión a la base, sin
    // esperarla. Si la base la rechazaba (el destino ya lo había borrado otro equipo), el peso del
    // origen ya no estaba en pantalla y solo quedaba un aviso. Ahora se espera la respuesta y, si
    // no se pudo unir, no se toca nada: los dos pallets quedan como estaban.
    if (tgtSlot && srcSlot) {
      if (uniendoRef.current) return;
      uniendoRef.current = true;
      let r: Awaited<ReturnType<typeof finalizarSlotUnion>>;
      try { r = await finalizarSlotUnion(tgtSlot, srcSlot); } finally { uniendoRef.current = false; }
      if (!r.ok) { showToast(`⚠ No se pudo unir: ${r.error} — no se cambió nada`, '#D32F2F'); return; }
    }
    // Lo de ahora, no lo de antes del await: en ese rato pudo llegar otro equipo.
    const itemsAhora = itemsVivosRef.current;
    // [Revertir unificación] Snapshot ANTES de mutar (solo si ambos son items guardados).
    const itemsAntesUnion = [...(itemsAhora[name] || [])];
    const sourceItemUnion = sourceRow.savedItem;
    const puedeRevertirUnion = !!(sourceItemUnion && targetRow.savedItem);
    // Reabiertas sin guardar, los ítems se buscan por su unidad. Ver `sumarBultoAPallet`.
    const srcItem = sourceRow.savedItem ?? itemDeLaUnidad(itemsAhora[name] || [], srcSlot);
    const tgtItem = targetRow.savedItem ?? itemDeLaUnidad(itemsAhora[name] || [], tgtSlot);

    // 1) Items: quitar el del source y dejar el del target GUARDADO con el peso sumado y las guías
    //    fusionadas, igual que al sumar un bulto. Antes el target también se quitaba («se re-agrega
    //    al Agregar»): si nadie apretaba Agregar, la unidad volvía «sin guardar», y como el borrado
    //    no dejaba lápida, otro equipo la devolvía con el peso de antes de unir.
    const cur = itemsAhora[name] || [];
    const remaining = cur
      .filter(i => !sameStableItem(i, srcItem))
      .map(i => sameStableItem(i, tgtItem) ? { ...i, peso: nuevoPeso, guia: mguia || i.guia, tipo: mtipo, unidos, juntado } : i);
    if (remaining.length !== cur.length || tgtItem) {
      dispatch({ type: 'UPDATE_ITEMS', tienda: name, items: renumberItems(remaining, name) });
    }

    // 2) BD: sumar el peso al slot del target; fusionar guías y borrar el slot del source.
    if (tgtSlot) {
      supabase.from('picking_pallets').update({ peso_kg: nuevoPeso }).eq('id', tgtSlot)
        .then(({ error }) => { if (error) console.error('[union peso]', error.message); });
    }
    // Con los dos slots, la unión en la base ya se hizo arriba (y se miró su resultado).
    // Sin slot de destino no hay refs que fusionar, pero el borrado es el mismo. Antes era un
    // `delete` a mano y se quedaba sin los DOS guards: sin el anti-revive (la recarga de picking lo
    // resucitaba) y sin la lápida (el merge entre equipos lo devolvía). `eliminarSlotPicking` hace
    // las tres cosas en un solo lugar.
    if (!tgtSlot && srcSlot) eliminarSlotPicking(srcSlot, {
      fuente: 'nacional', tiendaCod: TIENDAS[name]?.cod, tiendaNombre: name, yaRegistrado: true,
    });

    // 3) Cachés de slots: quitar el del source de AMBOS (full para el rebuild; light para gP/badge,
    //    así no aparece el fantasma), y reflejar el peso sumado en el slot del target (full).
    setPickingSlotsFull(prev => {
      const next = { ...prev };
      next[name] = (next[name] ?? [])
        .filter(s => s.id !== srcSlot)
        .map(s => s.id === tgtSlot ? { ...s, peso_kg: nuevoPeso } : s);
      return next;
    });

    // 4) Form: quitar la card source; reabrir el target como card editable con el peso ya sumado,
    //    la altura previa y las guías fusionadas, para ingresar/ajustar la altura y "Agregar".
    setFormRows(prev => prev
      .filter(r => r.id !== sourceRow.id)
      .map(r => r.id === targetRow.id
        ? { ...r, saved: false, savedItem: undefined, traSuma: true, peso: pesoEnTarjeta(nuevoPeso, taraDeTarjeta(r)), pesoPallet: taraEnTarjeta(taraDeTarjeta(r)),
            alto: prevAlto ? String(prevAlto) : '', guia: mguia || r.guia, tipo: mtipo, unidos, juntado, mergeReopened: true }
        : r));
    setFormMergeState(null);
    showToast(`Unificado (+${srcPeso}kg) — ingresa la altura y Agregar`, '#2563EB');
    logActividad({ accion: 'unificar', fuente: 'nacional', tiendaCod: TIENDAS[name]?.cod,
      tiendaNombre: name, sourceLabel: srcLabel, label: tgtLabel, peso: nuevoPeso, contenido: mtipo, slotId: tgtSlot });
    if (puedeRevertirUnion && sourceItemUnion) {
      armarUndo(`Unificado ${srcLabel ?? ''} → ${tgtLabel ?? ''}`.replace(/\s+→\s*$/, ''), () => revertirUnificacion({
        name, itemsAntes: itemsAntesUnion, sourceItem: sourceItemUnion, oldSrcSlot: srcSlot, tgtSlot, tgtPeso,
      }));
    }
  };

  // Fusiona las guías del source en el target (lee refs ANTES de borrar) y borra el slot del
  // source en la BD. Fire-and-forget. El caché local ya quitó el slot del source arriba.
  const absorbPickingSlot = (tiendaName: string, type: 'p' | 'b' | 'c' | 'ch') => {
    setConsumedPickingSlots(prev => {
      const cur = prev[tiendaName] || { p: 0, b: 0, c: 0, ch: 0 };
      const next = { ...prev, [tiendaName]: { ...cur, [type]: cur[type] + 1 } };
      saveConsumedSlots(next);
      return next;
    });
  };

  // El CH conserva su seq (el número impreso en la caja); el resto se renumera por posición.
  // La tienda va explícita porque un caller renumera una tienda distinta de la seleccionada.
  const renumberItems = (list: DispatchItem[], tienda: string | null = selectedTienda) => {
    return renumerarOrdenNacional(list, it => seqDeSlotRef(tienda, it.pickingSlotId));
  };

  /* ── Combine items handler ── */
  const handleCombineConfirm = (peso: number, alto: number) => {
    if (!combineModal || !selectedTienda) return;
    const { srcIdx, tgtIdx } = combineModal;
    const src = items[srcIdx];
    const tgt = items[tgtIdx];
    const mergedGuia  = [src.guia, tgt.guia].filter(Boolean).join(', ');
    const mergedValor = (src.valor ?? 0) + (tgt.valor ?? 0);
    const mergedTipo: TipoContenido  = unirTipos(src.tipo, tgt.tipo);
    // El fusionado CONSERVA la identidad del source: `pickingSlotId` (lo que lo ata a la unidad
    // física de Picking) y su `id`. Antes se armaba un objeto literal nuevo y los perdía: sin
    // `pickingSlotId`, la llave de merge cae al id local del dispositivo y el mismo ítem se trata
    // como dos al sincronizar con otro equipo. RM/Costa ya preservaba `...src`.
    const merged: DispatchItem = { ...src, peso, alto, guia: mergedGuia, valor: mergedValor, tipo: mergedTipo, taraPallet: undefined, palletWeb: peso > 0 ? undefined : src.palletWeb };
    // `renumberItems` respeta el `seq` del slot —el número IMPRESO en la etiqueta— y conoce los
    // cuatro tipos. El contador local que había acá solo sabía de pallets y bultos, así que a un
    // contenedor o a un chocolate de esa tienda le escribía `bultoN`.
    dispatch({ type: 'UPDATE_ITEMS', tienda: selectedTienda,
      items: renumberItems(combinarEnLista(items, srcIdx, tgtIdx, merged)) });
    setCombineModal(null);
  };

  /* ── Right panel ── */
  const renderForm = (isMobile = false) => {
    if (!selectedTienda) return null;
    const tienda = TIENDAS[selectedTienda];
    const bloqueada = tiendaTerminada(tienda?.cod);
    // «Por cerrar»: la tienda entera se tiñe (cabecera y fondo). Espejo de RM/Costa.
    const porCerrar = !bloqueada && !!tienda?.cod && estadoDe({ name: selectedTienda, cod: tienda.cod }) === 'cerrar';

    /* Una unidad: la tarjeta de pesaje si está pendiente, o su línea si ya se pesó. */
    const renderUnidad = (row: FormRow) => {
              /* Locked / saved card */
              const rowLabel = labelDeFila(row, orderedRows);
              if (row.saved && row.savedItem) {
                const slotDeFila = row.pickingSlotId
                  ? (pickingSlotsFull[selectedTienda ?? ''] ?? []).find(s => s.id === row.pickingSlotId)
                  : undefined;
                const medidas = row.savedItem.pkg === 'box' ? `${row.savedItem.ancho}×${row.savedItem.largo} cm`
                  : row.savedItem.pkg === 'contenedor' ? '80×110 cm · alto 150 cm'
                  : row.savedItem.pkg === 'chocolate' ? etiquetaSubtipo(subtipoDeCaja(slotDeFila?.subtipo))
                  // Un pallet web va sin categoría (Isaias, 13/10/2026).
                  : row.savedItem.pkg === 'pallet' ? (esPalletWeb(row.savedItem) ? '' : nombreContenido(tipoQueManda(slotDeFila, row.savedItem.tipo, (row.savedItem.unidos ?? 0) > 0)))
                  : '';
                return (
                  // [Handheld] El ancla también en la línea pesada: escanear una unidad ya pesada
                  // tiene que llegar a ella y mostrarla, no abrir la tienda y quedarse arriba.
                  <FilaPesada key={row.id} clase={claseUnidad(row.pkg)} etiqueta={rowLabel}
                    slotId={row.pickingSlotId} unidos={row.savedItem.unidos} juntado={row.savedItem.juntado}
                    resaltada={row.pickingSlotId != null && row.pickingSlotId === resaltado}
                    // Una adquisición no tiene peso ni medidas: escribir «0kg · 0cm» haría pasar la
                    // AUSENCIA de un dato por un dato. Dice qué es.
                    resumen={etiquetaDeUnidad(row.savedItem)
                      ?? conProducto(`${textoPesoConTara(row.savedItem.peso, row.savedItem.taraPallet)}${row.savedItem.pkg !== 'contenedor' ? ` · ${row.savedItem.alto} cm` : ''}`, row.savedItem.producto)}
                    campos={etiquetaDeUnidad(row.savedItem) ? undefined : [
                      { rotulo: 'Peso', valor: textoPesoConTara(row.savedItem.peso, row.savedItem.taraPallet) },
                      ...(row.savedItem.pkg !== 'contenedor' ? [{ rotulo: 'Alto', valor: `${row.savedItem.alto} cm` }] : []),
                      ...(medidas ? [{ rotulo: row.savedItem.pkg === 'box' ? 'Medidas' : 'Tipo', valor: medidas }] : []),
                    ]}
                    aviso={esSinPesar(row.savedItem) ? (
                      <span className="text-rotulo font-bold uppercase text-est-aviso bg-est-aviso-suave rounded-full px-2 py-0.5">sin pesar</span>
                    ) : undefined}
                    detalle={
                      <>
                        {medidas}
                        {slotDeFila?.picker_label ? `${medidas ? ' · ' : ''}armó ${slotDeFila.picker_label}` : ''}
                      </>
                    }
                    seleccion={(row.pkg === 'box' || row.pkg === 'chocolate') ? (
                      <CasillaMarcar marcada={mergeSel.has(row.id)} onCambiar={() => toggleMergeSel(row.id)} etiqueta={rowLabel} />
                    ) : undefined}>
                    <div className="flex gap-2 flex-wrap">
                      <BotonAccion onClick={async () => { if (await confirmarCambioGuardado('editar', rowLabel)) editSavedRow(row.id); }}>Editar</BotonAccion>
                      {row.pkg === 'box' && (
                        <BotonAccion onClick={() => { setDupN(2); setDupRow(dupRow === row.id ? null : row.id); }}
                          title="Duplicar bulto (mismo peso y medidas)">Duplicar</BotonAccion>
                      )}
                      <BotonAccion tono="peligro" onClick={async () => { if (await confirmarCambioGuardado('eliminar', rowLabel)) deleteSavedRow(row.id); }}>Eliminar</BotonAccion>
                    </div>
                    {dupRow === row.id && row.pkg === 'box' && (
                      <div className="mt-1.5 pt-1.5 border-t border-black/[0.08] flex items-center gap-1.5 flex-wrap">
                        <span className="text-rotulo font-bold uppercase text-text-2">Duplicar</span>
                        <div className="flex items-center border border-black/[0.15] rounded-md overflow-hidden bg-white">
                          <button onClick={() => setDupN(n => Math.max(1, n - 1))} aria-label="Uno menos" className="w-[44px] h-[44px] text-navy font-bold text-titulo leading-none">−</button>
                          <span className="w-7 text-center font-bold text-[14px] tabular-nums">{dupN}</span>
                          <button onClick={() => setDupN(n => Math.min(20, n + 1))} aria-label="Uno más" className="w-[44px] h-[44px] text-navy font-bold text-titulo leading-none">+</button>
                        </div>
                        <button onClick={() => { const n = dupN; setDupRow(null); void duplicarBulto(row, n); }}
                          className="min-h-[44px] px-3 rounded-btn bg-navy text-white text-apoyo font-bold flex items-center gap-1">⧉ Duplicar {dupN}</button>
                      </div>
                    )}
                    {/* «Juntar con…» en la línea guardada. Espejo de RM/Costa; ver `JuntarCon`. */}
                    <JuntarCon origen={rowLabel}
                      abierto={formMergeState?.sourceId === row.id && formMergeState.targetId === null}
                      onAbrir={() => setFormMergeState({ sourceId: row.id, targetId: null })}
                      onCerrar={() => setFormMergeState(null)}
                      destinos={(row.pkg === 'box' || row.pkg === 'chocolate')
                        ? formRows.filter(r => r.id !== row.id && r.pkg === 'pallet').map(pl => {
                            const etiqueta = labelDeFila(pl, formRows);
                            return { id: pl.id, etiqueta, efecto: 'sumar' as const, onElegir: () => sumarBultoAPallet(row.id, etiqueta, pl.id) };
                          })
                        : (row.pkg === 'pallet' || row.pkg === 'contenedor')
                          ? formRows.filter(r => r.id !== row.id && r.pkg === row.pkg).map(other => {
                              const etiqueta = labelDeFila(other, formRows);
                              return { id: other.id, etiqueta, efecto: 'unir' as const, onElegir: () => iniciarUnionInline(row, other, rowLabel, etiqueta) };
                            })
                          : []} />
                  </FilaPesada>
                );
              }
              /* Active / unsaved card */
              const isChocRow = row.pkg === 'chocolate';
              // De qué caja es esta fila, para el aviso de la tara y la etiqueta.
              const cajaDeFila = isChocRow && selectedTienda
                ? subtipoDeCaja((pickingSlotsFull[selectedTienda] ?? []).find(s => s.id === row.pickingSlotId)?.subtipo)
                : null;
              const isContRow = row.pkg === 'contenedor';
              // [Presencia por pallet] Al enfocar cualquier input de esta tarjeta, avisar que
              // ESTA es la que se está escribiendo — no solo "estoy en la tienda".
              const marcarEnFoco = () => row.pickingSlotId && setSlotEnFoco(row.pickingSlotId);
              const quitarFoco = () => setSlotEnFoco(prev => prev === row.pickingSlotId ? null : prev);
              // [Buscar por número de pallet] `id` para que el salto directo la encuentre con
              // scrollIntoView; el resaltado marca la última escaneada hasta el próximo salto.
              const esResaltada = row.pickingSlotId != null && row.pickingSlotId === resaltado;
              return (
                <div key={row.id} id={row.pickingSlotId != null ? `pallet-card-${row.pickingSlotId}` : undefined}
                  data-tarjeta-bodega="" data-slot={row.pickingSlotId ?? undefined}
                  className={`relative bg-card rounded-kios border-2 px-3 py-3 shadow-kios ${ESTILO_ACTIVA[claseUnidad(row.pkg)]} ${franjaDeCaja(cajaDeFila)} ${esResaltada ? 'tarjeta-escaneada' : ''}`}>
                  {row.pickingSlotId != null && <PresenciaBadge viendo={viendoPorSlot.get(row.pickingSlotId)} contexto="tarjeta" />}
                  <div className="flex items-center gap-2 mb-2.5">
                    <EtiquetaUnidad clase={claseUnidad(row.pkg)} grande>{rowLabel}</EtiquetaUnidad>
                    {row.pickingSlotId ? <span className="font-mono text-cuerpo text-text">#{row.pickingSlotId}</span> : null}
                    {cajaDeFila && <ChipCaja caja={cajaDeFila} />}
                    <ChipUnificado unidos={row.unidos ?? row.savedItem?.unidos} grande />
                    <ChipSumados juntado={row.juntado ?? row.savedItem?.juntado} grande />
                    <button onClick={() => removeUnsavedRow(row.id)} aria-label={`Quitar ${rowLabel}`}
                      className="ml-auto w-10 h-10 -mr-1 flex items-center justify-center rounded-btn text-text-sub bg-bg-2 active:bg-bg-3 cursor-pointer border-none text-cuerpo">✕</button>
                  </div>
                  {(() => {
                    const slot = row.pickingSlotId ? (pickingSlotsFull[selectedTienda ?? ''] ?? []).find(s => s.id === row.pickingSlotId) : undefined;
                    if (!slot?.picker_label) return null;
                    return (
                      <div className="text-[11px] text-text-3 mb-1.5 flex items-center gap-1" title={`Armado por ${slot.picker_label}`}>
                        <User size={10} className="shrink-0" aria-hidden="true" /> {slot.picker_label}
                      </div>
                    );
                  })()}
                  {row.mergeReopened && (
                    <div className="mb-1.5 flex items-center gap-1.5 rounded px-2 py-1.5 text-[11px] font-bold"
                      style={{ border: '1.5px solid rgba(37,99,235,0.35)', color: '#2563EB', background: 'rgba(37,99,235,0.06)' }}>
                      {bannerReapertura(row.mergeMotivo ?? 'union')}
                    </div>
                  )}
                  {/* Tipo de carga: bloqueado si lo marcó Picking; un pallet web va sin categoría. */}
                  {row.pkg === 'pallet' && !esPalletWeb(row.savedItem ?? {}) && (() => {
                    const slot = row.pickingSlotId ? (pickingSlotsFull[selectedTienda ?? ''] ?? []).find(s => s.id === row.pickingSlotId) : undefined;
                    const bloqueado = tipoDesdePicking(slot);
                    return (
                      <SelectorTipoCarga valor={contenidoRegiones(tipoQueManda(slot, row.tipo, (row.unidos ?? row.savedItem?.unidos ?? 0) > 0))}
                        bloqueado={bloqueado} onCambiar={t => updateRow(row.id, 'tipo', t)} />
                    );
                  })()}
                  <div className={`grid ${row.pkg === 'pallet' ? 'grid-cols-3' : 'grid-cols-2'} gap-2 mb-2`}>
                    <div>
                      <label className="text-rotulo font-bold text-text-sub uppercase block mb-1">
                        {cajaDeFila ? 'Peso en la balanza' : 'Peso'}
                      </label>
                      <input type="text" value={row.peso} onChange={e => updateRow(row.id, 'peso', limpiarTecleo(e.target.value))}
                        onFocus={marcarEnFoco} onBlur={quitarFoco} placeholder="kg" inputMode="decimal" data-campo="peso"
                        className={CAMPO_GRANDE} />
                      {/* Lo que queda después de descontar la caja. Espejo de StepForm. */}
                      {cajaDeFila && (() => {
                        const neto = pesoNetoDeCaja(row.peso, cajaDeFila);
                        if (!neto.ok) return null;
                        return (
                          <div className="mt-1 text-rotulo text-text-2 tracking-normal normal-case">
                            Queda <span className="font-barlow-condensed text-cuerpo font-extrabold text-text tabular-nums">{String(neto.neto).replace('.', ',')} kg</span> de producto
                          </div>
                        );
                      })()}
                    </div>
                    {!isChocRow && !isContRow && (
                      <div>
                        <label className="text-rotulo font-bold text-text-sub uppercase block mb-1">Alto</label>
                        <input type="number" value={row.alto} onChange={e => updateRow(row.id, 'alto', e.target.value)}
                          onFocus={marcarEnFoco} onBlur={quitarFoco} placeholder="cm" inputMode="decimal" data-campo="alto"
                          max={row.pkg === 'pallet' ? MAX_ALTO_CM : undefined}
                          className={CAMPO_GRANDE} />
                        {row.pkg === 'pallet' && excedeAltoMax(parseFloat(row.alto) || 0) && (
                          <div className="text-rotulo font-semibold text-est-aviso mt-0.5 normal-case tracking-normal">⚠ máx {MAX_ALTO_CM} cm</div>
                        )}
                      </div>
                    )}
                    {row.pkg === 'pallet' && (
                      <CampoPesoPallet peso={row.peso} valor={row.pesoPallet ?? ''} claseCampo={CAMPO_GRANDE}
                        onChange={v => updateRow(row.id, 'pesoPallet', v)} onFocus={marcarEnFoco} onBlur={quitarFoco} />
                    )}
                  </div>
                  {row.pkg === 'box' ? (
                    <>
                    <div className="grid grid-cols-2 gap-2 mb-2">
                      <div>
                        <label className="text-rotulo font-bold text-text-sub uppercase block mb-1">Ancho</label>
                        <input type="number" value={row.ancho} onChange={e => updateRow(row.id, 'ancho', e.target.value)}
                          onFocus={marcarEnFoco} onBlur={quitarFoco} placeholder="cm" inputMode="decimal" data-campo="ancho"
                          className={CAMPO_GRANDE} />
                      </div>
                      <div>
                        <label className="text-rotulo font-bold text-text-sub uppercase block mb-1">Largo</label>
                        <input type="number" value={row.largo} onChange={e => updateRow(row.id, 'largo', e.target.value)}
                          onFocus={marcarEnFoco} onBlur={quitarFoco} placeholder="cm" inputMode="decimal" data-campo="largo"
                          className={CAMPO_GRANDE} />
                      </div>
                    </div>
                    {/* Peso y medidas desde el producto: código de barras + cantidad. Espejo en StepForm. */}
                    <EscanearProducto onUsar={c => { for (const [campo, v] of Object.entries(c)) updateRow(row.id, campo as 'peso' | 'alto' | 'ancho' | 'largo' | 'producto', v); }} />
                    </>
                  ) : isContRow ? (
                    <div className="mb-1.5 text-[11px] rounded px-1.5 py-1" style={{ color: '#6B21A8', background: 'rgba(107,33,168,0.06)', border: '1px solid rgba(107,33,168,0.15)' }}>
                      80 × 110 cm · alto 150 cm — fijo
                    </div>
                  ) : isChocRow ? (
                    <div className="mb-1.5 text-[11px] rounded px-1.5 py-1" style={{ color: '#92400E', background: 'rgba(120,53,15,0.06)', border: '1px solid rgba(120,53,15,0.15)' }}>
                      56 × 80 cm · alto 42 cm — fijo
                    </div>
                  ) : (
                    <div className="mb-1.5 text-[11px] text-info bg-[rgba(37,99,235,0.06)] border border-[rgba(37,99,235,0.15)] rounded px-1.5 py-1">
                      120 × 100 cm fijos
                    </div>
                  )}
                  {!hasPdf && (
                    <div className="grid grid-cols-2 gap-2 mb-2">
                      <div>
                        <label className="text-rotulo font-bold text-text-sub uppercase block mb-1">Guía</label>
                        <input type="text" value={row.guia} onChange={e => updateRow(row.id, 'guia', e.target.value)}
                          className={CAMPO} />
                      </div>
                      <div>
                        <label className="text-rotulo font-bold text-text-sub uppercase block mb-1">$ Total</label>
                        <input type="number" value={row.valor} onChange={e => updateRow(row.id, 'valor', e.target.value)}
                          className={CAMPO_GRANDE} />
                      </div>
                    </div>
                  )}
                  {hasPdf && (
                    <div className="mb-1.5 text-[10px] text-success bg-[rgba(22,163,74,0.06)] border border-[rgba(22,163,74,0.25)] rounded px-1.5 py-1">
                      PDF · ${Math.round((pdfInfo?.totalSum || 0) / (items.length + 1)).toLocaleString('es-CL')}
                    </div>
                  )}
                  {/* UN solo botón: con peso guarda normal; sin peso ofrece "agregar sin pesar"
                      (confirmación) → dimensiones en 0. En filas mergeReopened siempre hay peso
                      real de la unificación, así que van por el camino normal. */}
                  <button
                    onClick={async () => {
                      const tienePeso = (leerPeso(row.peso) ?? 0) > 0;
                      if (!tienePeso && !row.mergeReopened) {
                        if (await confirmar(PEDIDO_SIN_PESAR)) {
                          saveRow(row, true);
                          showToast('Agregado sin pesar', '#D97706');
                        }
                        return;
                      }
                      saveRow(row);
                    }}
                    data-accion="guardar"
                    className="w-full min-h-[50px] bg-navy text-white border-none rounded-btn font-barlow-condensed text-titulo font-bold cursor-pointer transition-transform active:scale-[0.98]">
                    {row.mergeReopened ? botonReapertura(row.mergeMotivo ?? 'union') : (pendientes.length > 1 ? 'Guardar y seguir' : 'Guardar')}
                  </button>
                  {/* «Juntar con…» en la tarjeta abierta. Espejo de RM/Costa; ver `JuntarCon`. */}
                  {!row.mergeReopened && (
                    <JuntarCon origen={rowLabel}
                      abierto={formMergeState?.sourceId === row.id && formMergeState.targetId === null}
                      onAbrir={() => setFormMergeState({ sourceId: row.id, targetId: null })}
                      onCerrar={() => setFormMergeState(null)}
                      destinos={[
                        ...((row.pkg === 'box' || row.pkg === 'chocolate')
                          ? formRows.filter(r => r.id !== row.id && r.pkg === 'pallet').map(pl => {
                              const etiqueta = labelDeFila(pl, formRows);
                              return { id: `sum-${pl.id}`, etiqueta, efecto: 'sumar' as const, onElegir: () => sumarBultoAPallet(row.id, etiqueta, pl.id) };
                            })
                          : []),
                        ...((row.pkg === 'pallet' || row.pkg === 'box' || row.pkg === 'contenedor')
                          ? formRows.filter(r => !r.saved && r.id !== row.id && r.pkg === row.pkg).map(other => {
                              const etiqueta = labelDeFila(other, formRows);
                              return { id: other.id, etiqueta, efecto: 'unir' as const, onElegir: () => iniciarUnionInline(row, other, rowLabel, etiqueta) };
                            })
                          : []),
                      ]} />
                  )}
                </div>
              );
    };

    /* ── Cabecera de la tienda abierta ──────────────────────────────────────────────────────
       Clara, no navy: el navy quedó para la barra de la app. Lo que se lee primero es cuánto
       falta —la barra, «5 de 8 pesados» y «P 4/5 · B 1/3»—, no el nombre en grande sobre azul.
       Registrar y Marcar terminada se fueron al menú ⋯: son de fin de tienda y antes competían
       con el pesaje, que es lo que se hace cien veces al día. Ver `TiendaAbierta.tsx`. */
    const header = (
      <>
      <CabeceraTienda
        tono={porCerrar ? TONO_POR_CERRAR : undefined}
        nombre={selectedTienda}
        subtitulo={`${tienda?.cod ? formatCod(tienda.cod) : ''}${tienda?.calle ? ` · ${tienda.calle} ${tienda.numero ?? ''}` : ''}`}
        avance={avance}
        faltan={textoFaltan(faltanDe({ name: selectedTienda }))}
        // Volver a la lista, como en RM/Costa: antes en Nacional solo se salía arrastrando la hoja.
        onVolver={isMobile ? () => dispatch({ type: 'SET_TIENDA', payload: null }) : undefined}
        // `piso` cuenta lo GUARDADO, igual que la fila de la lista, para que el chip no diga una
        // cosa afuera y otra adentro. Ver `topeTienda.ts`.
        piso={pisoOcupado(contarPorClase(dispatchData[selectedTienda] ?? [], i => claseNacional(i.pkg)))}
        tope={tienda?.cod ? topeByCod[tienda.cod] : null}
        indicador={<IndicadorCanalSano canalSano={canalSano} />}
        estado={tienda?.cod && terminadas.get(tienda.cod)?.terminada
          ? <span className="text-rotulo font-bold uppercase text-est-ok bg-est-ok-suave rounded-full px-2.5 py-1 flex-shrink-0">✓ Terminada</span>
          : undefined}
        arrastre={isMobile ? { onTouchStart: onSheetDragStart, onTouchMove: onSheetDragMove, onTouchEnd: onSheetDragEnd } : undefined}
        agregar={{ bloqueado: bloqueada, opciones: [
          { texto: 'Pallet',      clase: 'pallet',     onClick: () => setDialogPkg('pallet') },
          { texto: 'Bulto',       clase: 'bulto',      onClick: () => setDialogPkg('box') },
          // El contenedor ya no se usa (Isaias, 8 oct 2026): no se ofrece. Los que ya existen se
          // siguen viendo, pesando y sumando como siempre.
          { texto: 'Choc.',       clase: 'chocolate',  onClick: () => setDialogPkg('chocolate') },
          // No piden medidas ni peso: se crean de un toque, sin diálogo.
          { texto: 'Adquisición', clase: 'agregado', detalle: 'no se pesa', onClick: () => void addFormRow('adquisicion') },
          { texto: 'Web / retiro', clase: 'agregado', detalle: 'no se pesa', onClick: () => void addFormRow('web-retiro') },
          { texto: 'Pallet web', clase: 'agregado', detalle: 'pallet sin peso', onClick: () => void agregarPalletWeb() },
        ] }}
        acciones={tienda?.cod ? (
          <>
            <RegistrarTiendaButton rol={profile?.role} terminada={tiendaTerminada(tienda.cod)} variante="claro"
              unidades={items.length} yaRegistrada={registroTiendas.registrada(tienda.cod)}
              onRegistrar={() => registrarSoloTienda(selectedTienda ?? '', tienda!.cod)} />
            <TiendaTerminadaButton cod={tienda.cod} info={terminadas.get(tienda.cod)} onToggle={marcarTerminada}
              itemCount={items.length} variante="claro"
              sinPesarCount={items.filter(esSinPesar).length}
              sinGuardar={avisoSinGuardar(unidadesSinGuardar(pickingSlotsFull[selectedTienda ?? ''] ?? [], items))}
              viendo={viendoPorTienda.get(tienda.cod)} />
          </>
        ) : undefined} />

      {/* FUERA del encabezado azul, igual que en RM/Costa.
          El bloque trae su propia base navy (ver `CruceDePesosCard`). Dentro del encabezado esa
          base se fundía con el azul de alrededor y el panel quedaba sin marco; acá, apoyado sobre
          el fondo claro, el marco se ve — que es como se ve en RM/Costa y lo que se pidió.
          Los dos espejos tienen que mostrar lo mismo en el mismo sitio: es el patrón que ya dejó
          el chocolate arreglado en un camino y roto en el otro. */}
      {verCruce && tienda?.cod && (
        <div className="px-2 pt-2 flex-shrink-0">
          <CruceDePesosCard cruce={cruceDelDia.porTienda.get(tienda.cod)}
            items={items} listo={cruceDelDia.listo} />
        </div>
      )}
      </>
    );

    /* ── Multi-form (compacta): estado vacío = botones +Pallet/+Bulto/+Cont/+Choc ── */
    const pdfStrip = (
      <div className="px-3 py-1.5 bg-bg border-b border-border flex-shrink-0 hidden lg:flex items-center gap-2">
        <input ref={fileRef} type="file" accept=".pdf" className="hidden"
          onChange={e => e.target.files?.[0] && handlePdfFile(e.target.files[0])} />
        {hasPdf ? (
          <>
            <div className="flex-1 min-w-0">
              <span className="text-[11px] text-success font-semibold truncate block">
                ✓ {pdfInfo!.guias.length} guía{pdfInfo!.guias.length > 1 ? 's' : ''} · ${pdfInfo!.totalSum.toLocaleString('es-CL')}
              </span>
              <span className="text-[10px] text-text-3 font-mono truncate block">{pdfInfo!.guias.map(g => g.num).join(', ')}</span>
            </div>
            <button onClick={clearPdf} aria-label="Quitar la guía PDF" className="w-[44px] h-[44px] flex items-center justify-center text-text-sub hover:text-red cursor-pointer border-none bg-transparent flex-shrink-0 text-[13px]">✕</button>
          </>
        ) : (
          <>
            <span className="font-barlow-condensed text-[11px] font-bold uppercase tracking-widest text-text-sub flex-1">Guía PDF</span>
            {pdfLoading
              ? <span className="text-[11px] text-info flex items-center gap-1.5"><span className="inline-block w-2.5 h-2.5 border border-bg-3 border-t-info rounded-full animate-spin flex-shrink-0" />Leyendo…</span>
              : <button onClick={() => fileRef.current?.click()}
                  className="min-h-[44px] flex items-center gap-1 px-3 py-1 border border-dashed border-border-2 rounded-btn font-barlow-condensed text-apoyo font-bold text-text-sub hover:text-[#1E40AF] hover:border-[#1E40AF] cursor-pointer transition-all">
                  Subir PDF
                </button>
            }
          </>
        )}
      </div>
    );

    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        {header}
        <fieldset disabled={bloqueada} className="contents">{pdfStrip}</fieldset>
        <div ref={isMobile ? formScrollRef : formScrollDesktopRef} className={`flex-1 overflow-y-auto px-2 py-2 ${porCerrar ? CLASES_TONO[TONO_POR_CERRAR].fondo : ''}`}>
          {(() => {
            const c = tienda?.cod ? cargaCamion.get(claveTienda(tienda.cod)) : undefined;
            return c ? <AvisoCamionCargado patente={c.patente} hora={horaCorta(c.en)} /> : null;
          })()}
          {bloqueada && tienda?.cod && (
            <AvisoTiendaTerminada nuevas={nuevasDe({ name: selectedTienda ?? '', cod: tienda.cod })}
              onReabrir={async () => { if (await confirmar(PEDIDO_REABRIR_TIENDA)) marcarTerminada(tienda.cod, false); }} />
          )}
          {/* «Por cerrar»: todo pesado y sin marcar. El botón grande arriba, no escondido en ⋯. Espejo de RM/Costa. */}
          {porCerrar && tienda?.cod && (
            <TarjetaTodoPesado pesadas={pesadas.length}
              kg={pesadas.reduce((t, r) => t + (Number(r.savedItem?.peso) || 0), 0)}>
              <TiendaTerminadaButton variante="suave" texto={`Marcar ${tienda.name} lista`}
                cod={tienda.cod} info={terminadas.get(tienda.cod)} onToggle={marcarTerminada}
                itemCount={items.length} sinPesarCount={items.filter(esSinPesar).length}
                sinGuardar={avisoSinGuardar(unidadesSinGuardar(pickingSlotsFull[selectedTienda] ?? [], items))}
                viendo={viendoPorTienda.get(tienda.cod)} />
            </TarjetaTodoPesado>
          )}
          {/* Terminada: todo lo de adentro queda deshabilitado de una vez (inputs y botones). */}
          <fieldset disabled={bloqueada} className="contents">
          {/* ── AHORA · FALTAN · PESADOS ──────────────────────────────────────────────────
              Antes todas las unidades eran tarjetas de formulario del mismo tamaño, en dos
              columnas: la que se estaba pesando y las diez ya hechas competían por la misma
              atención. Ahora la tienda se lee de arriba abajo — lo que toca, lo que falta, lo
              hecho — y el formulario completo existe solo para UNA unidad a la vez. */}
          {(() => {
            const activa = pendientes.find(r => r.id === activaId);
            const enCola = pendientes.filter(r => r.id !== activaId);
            const kgPesados = pesadas.reduce((t, r) => t + (Number(r.savedItem?.peso) || 0), 0);
            return (
              <>
                {!activa && enCola.length === 0 && ghostCards.length === 0 && pesadas.length === 0 && <TiendaSinUnidades />}
                {activa && (
                  <>
                    {/* El rótulo dice qué es y el cambio de unidad se ve. Ver `AhoraUnidad`. */}
                    <AhoraUnidad id={activa.id} clase={claseUnidad(activa.pkg)} etiqueta={labelDeFila(activa, orderedRows)}>
                      {renderUnidad(activa)}
                    </AhoraUnidad>
                  </>
                )}
                {(enCola.length > 0 || ghostCards.length > 0) && (
                  <>
                    <RotuloSeccion derecha={activa ? 'Escanea o toca' : undefined}>
                      {`Faltan ${enCola.length + ghostCards.length}`}
                    </RotuloSeccion>
                    <ColaPendientes onElegir={elegirActiva}
                      fichas={enCola.map(r => ({
                        id: r.id,
                        clase: claseUnidad(r.pkg),
                        etiqueta: labelDeFila(r, orderedRows),
                        slotId: r.pickingSlotId,
                        aMedias: !!r.tocada,
                      }))} />
                    {ghostCards.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        {ghostCards.map(gc => {
                  const pkgMap: Record<string, string> = { p: 'pallet', b: 'box', c: 'contenedor', ch: 'chocolate' };
                  const prefixMap: Record<string, string> = { p: 'P', b: 'B', c: 'C', ch: 'CH' };
                  const regCount = items.filter(i => i.pkg === pkgMap[gc.type]).length;
                  const prefix = prefixMap[gc.type];
                  const opts = Array.from({ length: regCount }, (_, i) => `${prefix}${i + 1}`);
                  return (
                    <div key={gc.key} className="rounded-lg border-2 border-dashed p-2 flex flex-col gap-1.5" style={{ borderColor: gc.border, background: gc.bg }}>
                      <div className="flex items-center justify-between">
                        <span className="font-barlow-condensed text-[13px] font-extrabold" style={{ color: gc.text }}>{gc.label}</span>
                        <span className="text-[9px] text-text-3 font-bold uppercase tracking-widest">picking</span>
                      </div>
                      <div className="text-[10px] text-text-3 leading-snug">¿Con cuál fue unificado?</div>
                      {opts.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {opts.map(opt => (
                            <button
                              key={opt}
                              onClick={() => selectedTienda && absorbPickingSlot(selectedTienda, gc.type)}
                              className="flex-1 py-1 rounded font-barlow-condensed text-[11px] font-bold cursor-pointer transition-all active:scale-[0.97] border-2"
                              style={{ borderColor: gc.border, color: gc.text, background: 'white' }}>
                              ✓ {opt}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <button
                          onClick={() => selectedTienda && absorbPickingSlot(selectedTienda, gc.type)}
                          className="w-full py-1.5 rounded border-2 border-dashed font-barlow-condensed text-[11px] font-bold cursor-pointer transition-all active:scale-[0.97]"
                          style={{ borderColor: gc.border, color: gc.text, background: 'white' }}>
                          ✓ Confirmar
                        </button>
                      )}
                    </div>
                  );
                })}
                      </div>
                    )}
                  </>
                )}
                {pesadas.length > 0 && (
                  <>
                    <RotuloSeccion derecha={`${kgPesados.toLocaleString('es-CL', { maximumFractionDigits: 1 })} kg`}>
                      {`Pesados ${pesadas.length}`}
                    </RotuloSeccion>
                    <div className="rounded-card border border-border overflow-hidden divide-y divide-border">
                      {pesadas.map(row => renderUnidad(row))}
                    </div>
                  </>
                )}
              </>
            );
          })()}
          {(() => {
            // [Sumar en masa] Aparece apenas hay ≥1 Bulto/CH guardado, aunque no haya pallet. El
            // destino se elige con UN toque en el pallet. Ver `BarraSumarBultos.tsx`.
            const sumableRows = formRows.filter(r => r.saved && r.savedItem && (r.pkg === 'box' || r.pkg === 'chocolate'));
            if (sumableRows.length === 0) return null;
            // Incluye pallets AÚN NO agregados (borde punteado). Sumar les fija el peso en su card
            // + slot; hay que acordarse de agregarlos para que queden registrados.
            const palletRows = formRows.filter(r => r.pkg === 'pallet' && (r.savedItem || r.pickingSlotId));
            const selectedCount = sumableRows.filter(r => mergeSel.has(r.id)).length;
            const allSelected = selectedCount > 0 && selectedCount === sumableRows.length;
            return (
              <BarraSumarBultos total={sumableRows.length} seleccionados={selectedCount}
                onTodos={() => setMergeSel(allSelected ? new Set() : new Set(sumableRows.map(r => r.id)))}
                // Mismo número que la tarjeta (su `seq`). Contar la posición hacía que, borrado P1,
                // el botón «P2» sumara al pallet que la tarjeta llama P3.
                pallets={palletRows.map(r => ({ id: r.id, etiqueta: labelDeFila(r, formRows), agregado: !!r.savedItem }))}
                onSumar={id => sumarVariosAPallet([...mergeSel], id)}
                onEliminar={() => { void eliminarMarcados(sumableRows.filter(r => mergeSel.has(r.id)).map(r => r.id)); }} />
            );
          })()}
          </fieldset>
          {dialogPkg && selectedTienda && !bloqueada && (
            <AgregarPalletDialog
              tipoLabel={PKG_LABEL[dialogPkg]}
              storeCod={TIENDAS[selectedTienda]?.cod ?? ''}
              date={_localDate}
              refInicial={dialogRef ?? undefined}
              comprobarAlAbrir={dialogBorrado}
              onClose={() => setDialogPkg(null)}
              onNuevo={(cantidad) => { const p = dialogPkg; setDialogPkg(null); void (async () => { for (let i = 0; i < cantidad; i++) await addFormRow(p, undefined, i); })(); }}
              onExistente={(slot, yaEnCarga) => {
                setDialogPkg(null);
                // Mismo criterio que RM/Costa: si ya está a la vista no se duplica; si la base lo
                // tenía y la pantalla no, se materializa (antes era un callejón sin salida).
                if (accionReclamo(formRows, slot.id) === 'ya_visible') {
                  showToast(avisoYaVisible(slot.id), '#D97706');
                  return;
                }
                const p = SLOT_TIPO_TO_PKG[slot.tipo] ?? 'box';
                void addFormRow(p, slot);
                showToast(yaEnCarga ? avisoRecuperado(slot.id) : `✓ Pallet #${slot.id} agregado`, '#16A34A');
              }}
            />
          )}
          {(() => {
            // Sin nada por pesar acá: la próxima tienda a la que le falta algo, de un toque. Espejo de RM/Costa.
            const sig = pendientes.length === 0 && tienda?.cod
              ? siguienteConFaltantes(tiendasBarra, tienda.cod, t => t.cod, t => faltanDe(t).total)
              : null;
            return sig ? <div className="mt-2"><BotonSiguienteTienda nombre={sig.name} faltan={textoFaltan(faltanDe(sig)) ?? ''} onClick={() => select(sig.name)} /></div> : null;
          })()}
        </div>
      </div>
    );
  };

  /* ── RENDER ── */
  return (
    <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">

      {/* La banda del día elegido va en `AppScreen`, arriba de todo: este contenedor es una FILA
          en escritorio. Acá queda solo el aviso de pestaña vieja, que es `fixed` y no estorba.
          Las dos señales son opuestas y nunca salen juntas. Ver `diaDeTrabajoEsDeliberado`. */}
      {!diaElegido && <AvisoDiaViejo diaDeLaSesion={_localDate} />}

      {/* Wrapper: on mobile = top/bottom stack, on desktop = transparent via contents */}
      <div className="flex flex-col lg:contents flex-1 min-h-0 overflow-hidden">

      {/* LEFT PANEL — lista de tiendas (full height on mobile) */}
      <div className="w-full flex-1 lg:flex-none flex flex-col overflow-hidden flex-shrink-0"
           style={isDesktop ? { width: leftWidth } : undefined}>

        {/* Fechas y buscador: en el teléfono se pliegan al bajar por la lista (ver
            `usePlegarCabecera`). En escritorio quedan siempre. */}
        <div ref={refCabecera} className={`flex-shrink-0 ${cabeceraPlegada ? 'max-lg:hidden' : ''}`}>
        <FechasBodega armado={_localDate} despacho={fechaDespacho} min={_localDate} registrado={!!registrado}
          ruta="/despacho/regiones" esDeEstaBodega={isRegionesCod}
          onDespacho={fecha => dispatch({ type: 'SET_FECHA_DESPACHO', payload: fecha })} />

        {/* Search */}
        <div className="px-2 py-2 bg-bg border-b border-border flex-shrink-0">
          <div className="relative">
            <input type="text" value={search} onChange={e => setSearch(e.target.value)} data-buscador-bodega=""
              // La pistola de radiofrecuencia escribe el código y manda Enter, igual que un teclado.
              // Con esto, escanear termina el salto sin que nadie tenga que tocar el resultado.
              onKeyDown={e => { if (e.key === 'Enter' && palletEncontrado) { e.preventDefault(); saltarAPallet(); } }}
              onFocus={() => setBuscadorConFoco(true)} onBlur={() => setBuscadorConFoco(false)}
              placeholder="Buscar tienda, Nº de pallet o escanear…"
              className="w-full bg-white border border-border rounded-btn px-2.5 py-2 pr-9 text-text font-barlow text-[15px] outline-none transition-all focus:border-[#1E40AF] placeholder:text-text-3" />
            {search && (
              <button onClick={() => setSearch('')} aria-label="Borrar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-full text-text-3 hover:bg-bg-2 cursor-pointer border-none bg-transparent text-[15px]">
                ✕
              </button>
            )}
          </div>
          {palletEncontrado && tiendaDelPallet && (
            <button onClick={saltarAPallet}
              className="w-full mt-2 flex items-center gap-2.5 bg-white border-2 border-[#1E40AF] rounded-btn px-3 py-2.5 text-left cursor-pointer active:scale-[0.98] transition-all">
              <span className="text-[18px] shrink-0">📦</span>
              <span className="flex-1 min-w-0">
                <span className="block font-barlow-condensed text-[15px] font-bold text-navy">
                  Pallet #{palletEncontrado.slot.id}
                </span>
                <span className="block text-[11px] text-text-3 truncate">
                  {tiendaDelPallet.name} ({tiendaDelPallet.cod})
                </span>
                {avisoEscaneo.texto && (
                  <span className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold rounded px-1.5 py-0.5 ${
                    avisoEscaneo.advertir ? 'text-[#B45309] bg-[rgba(217,119,6,0.14)]' : 'text-text-3 bg-black/[0.05]'}`}>
                    {avisoEscaneo.advertir && <AlertTriangle size={11} aria-hidden="true" />}
                    {avisoEscaneo.texto}
                  </span>
                )}
              </span>
              <span className="text-[12px] font-bold text-[#1E40AF] shrink-0">Ir →</span>
            </button>
          )}
        </div>
        </div>

        {/* [P7] Tiendas traídas de la BD que aún no tienen los datos de envío de Sendu (region_sendu,
            comuna, número). Se muestran igual —antes desaparecían en silencio— pero se avisa para
            completarlas antes de exportar a Sendu.
            [Fase 4] Ahora dice QUÉ falta en cada una. Antes marcaba a toda tienda venida de la BD
            sin mirar un solo campo, así que no se apagaba nunca por más que se completaran. */}
        {/* Desde el 10/11/2026 vive en la campana de la cabecera. Ver `avisosCampana.ts`. */}
        {avisoSendu(sinDatosSendu) && (
          <EnCampana id="sendu-faltan-datos" nivel="info" titulo={`${sinDatosSendu.length === 1 ? 'Una tienda' : `${sinDatosSendu.length} tiendas`} sin datos de envío`}>
            <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 flex-shrink-0 text-apoyo text-amber-800 leading-snug">
              ⚠ {avisoSendu(sinDatosSendu)}
            </div>
          </EnCampana>
        )}

        {/* Subir guías: línea discreta en escritorio; bajo 1024 px vive en el ⋯ del pie. */}
        <input ref={multiFileRef} type="file" accept=".pdf" multiple className="hidden" onChange={e => e.target.files && handleMultiplePdfs(e.target.files)} />
        <ZonaGuias cargando={multiPdfLoading} onElegir={() => multiFileRef.current?.click()} onSoltar={handleMultiplePdfs} />

        {/* Lista de tiendas: una fila por tienda. Ver `ListaTiendas.tsx`. */}
        <div ref={refLista} className="flex-1 overflow-y-auto bg-bg">

          {/* HOY section — drop zone for adding */}
          {today.length > 0 && (
            <div
              onDragOver={handleAddDragOver}
              onDragLeave={handleAddDragLeave}
              onDrop={handleAddDrop}
              className={`transition-colors ${addDropActive ? 'bg-navy/[0.07]' : ''}`}>
              <RotuloLista derecha={editarHoy
                ? <button type="button" onClick={() => setEditarHoy(false)} className="text-apoyo font-bold text-navy normal-case cursor-pointer">Listo</button>
                : <span className="flex items-center gap-1.5">
                    <UnidadesDelDia unidades={[{ letra: 'P', n: barraP }, { letra: 'B', n: barraB }, { letra: 'CH', n: barraCH }]} />
                    {/* Tiendas con todos sus movimientos de Odoo hechos, como antes en este rótulo. */}
                    <span className="text-rotulo font-bold text-text-sub">Odoo</span>
                    <SectionCount done={nacProg.done} total={nacProg.total} />
                  </span>}>
                {addDropActive ? '↓ Suelta aquí' : editarHoy ? 'Toca × para retirar de hoy' : 'Hoy'}
              </RotuloLista>
              <div className={GRILLA_MOSAICO}>
                {/* En grupos: primero lo que pide una mano (por cerrar), al final lo cerrado. Ver `gruposHoy`. */}
                {gruposHoy(todayVisibles, estadoDe).map(g => [
                  <RotuloGrupo key={`g-${g.estado}`} estado={g.estado} n={g.tiendas.length} />,
                  ...g.tiendas.map(t => {
                  const cardItems = dispatchData[t.name] || [];
                  const pk        = pickingDe(t);
                  // SECO excluye congelados: "N movimientos" de la card = total/done de Odoo
                  // menos el subconteo de Abastecimiento Congelados (que vive en su propio módulo).
                  const prog = odooProgress.get(TIENDAS[t.name]?.cod ?? '');
                  const storeTotalOpsSeco = Math.max(0, (prog?.total ?? 0) - (prog?.congTotal ?? 0));
                  const storeDoneOpsSeco  = Math.max(0, (prog?.done ?? 0) - (prog?.congDone ?? 0));
                  return (
                    <TiendaGridCard key={t.name} name={t.name} tipoCat={tipoCatByCod[t.cod]} tope={topeByCod[t.cod]} camion={cargaCamion.get(claveTienda(t.cod))}
                      isActive={selectedTienda === t.name} isToday
                      itemCount={cardItems.length} sinPesarCount={cardItems.filter(esSinPesar).length}
                      sinPesarPorTipo={contarSinPesar(cardItems, i => claseNacional(i.pkg))}
                      palletCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).pallet}
                      contenedorCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).contenedor}
                      chocolateCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).chocolate}
                      bultoCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).bulto}
                      adquisicionCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).adquisicion}
                      webRetiroCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).webretiro}
                      juntado={juntadoDeTienda(cardItems)}
                      pickingP={pk.pallet} pickingB={pk.bulto} pickingC={pk.contenedor} pickingCH={pk.chocolate}
                      preset={presets[t.name]}
                      hasPdf={!!state.pdfData[t.name]}
                      storeStatus={prog?.status ?? 'none'}
                      storeDoneOps={storeDoneOpsSeco}
                      storeTotalOps={storeTotalOpsSeco}
                      terminada={terminadas.get(t.cod)?.terminada === true} nuevas={nuevasDe(t)}
                      faltan={faltanDe(t)} estado={estadoDe(t)}
                      viendo={viendoPorTienda.get(t.cod)}
                      onSelect={() => select(t.name)}
                      onDragStart={e => handleRemoveDragStart(e, t.name)}
                      onRemoveFromToday={editarHoy ? () => setConfirmRemoveName(t.name) : undefined}
                      forma="baldosa" />
                  );
                })])}
                {!editarHoy && others.length > 0 && <BaldosaAgregar onClick={abrirTodas} />}
              </div>
              {todayVisibles.length === 0 && (
                <p className="px-3.5 py-6 text-center text-apoyo text-text-sub">Ninguna tienda de hoy calza con la búsqueda.</p>
              )}
            </div>
          )}

          {/* Todas section — drop zone for removing from HOY */}
          {others.length > 0 && (
            <div ref={todasRef}
              onDragOver={handleRemoveDragOver}
              onDragLeave={handleRemoveDragLeave}
              onDrop={handleRemoveDrop}
              className={`transition-colors ${removeDropActive ? 'bg-est-aviso-suave' : ''}`}>
              {today.length > 0 && (
                <RotuloLista onClick={() => !removeDropActive && setShowTodas(prev => !prev)}
                  derecha={!removeDropActive && <span className="text-apoyo text-text-sub select-none">{showTodas ? '▲' : '▼'}</span>}>
                  {removeDropActive ? '↓ Suelta para retirar de hoy' : `Todas (${others.length})`}
                </RotuloLista>
              )}
              {(showTodas || today.length === 0) && (
                <div className="border-t border-border">
                  {others.map(t => {
                    const cardItems = dispatchData[t.name] || [];
                    const pk        = pickingDe(t);
                    return (
                      <TiendaGridCard key={t.name} name={t.name} tipoCat={tipoCatByCod[t.cod]} tope={topeByCod[t.cod]} camion={cargaCamion.get(claveTienda(t.cod))}
                        isActive={selectedTienda === t.name} isToday={false}
                        itemCount={cardItems.length} sinPesarCount={cardItems.filter(esSinPesar).length}
                        sinPesarPorTipo={contarSinPesar(cardItems, i => claseNacional(i.pkg))}
                        palletCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).pallet}
                        contenedorCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).contenedor}
                        chocolateCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).chocolate}
                        bultoCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).bulto}
                        adquisicionCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).adquisicion}
                        webRetiroCount={contarPorClase(cardItems, i => claseNacional(i.pkg)).webretiro}
                        juntado={juntadoDeTienda(cardItems)}
                        pickingP={pk.pallet} pickingB={pk.bulto} pickingC={pk.contenedor} pickingCH={pk.chocolate}
                        hasPdf={!!state.pdfData[t.name]}
                        storeStatus="none"
                        storeDoneOps={0}
                        storeTotalOps={0}
                        terminada={terminadas.get(t.cod)?.terminada === true} nuevas={nuevasDe(t)}
                        faltan={faltanDe(t)} estado={estadoDe(t)}
                        viendo={viendoPorTienda.get(t.cod)}
                        onSelect={() => select(t.name)}
                        onDragStart={e => handleAddDragStart(e, t.name)}
                        onAddToday={() => setConfirmAddName(t.name)} />
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {filtered.length === 0 && (
            <div className="py-10 text-center text-text-sub">
              <p className="text-apoyo">Sin resultados</p>
            </div>
          )}
        </div>

        {/* Pie: Resumen y ⋯. Las cifras de pallets y bultos subieron a la barra del día. */}
        <PieLista
          resumen={{ texto: `Resumen del día (${activeTiendasCount})`, onClick: () => { dispatch({ type: 'SET_TIENDA', payload: null }); setShowMobileResumen(true); } }}
          acciones={[
            // [C-05] La zona grande de "Subir guías" es `hidden lg:flex`: bajo 1024 px vive acá.
            { id: 'guias', icono: <FileUp size={18} />, texto: multiPdfLoading ? 'Procesando guías…' : 'Subir guías', disabled: multiPdfLoading, onClick: () => multiFileRef.current?.click() },
            { id: 'editar', icono: <Pencil size={18} />, texto: editarHoy ? 'Terminar de editar hoy' : 'Editar tiendas de hoy', enEscritorio: true, onClick: () => setEditarHoy(v => !v) },
            { id: 'manual', icono: <ClipboardList size={18} />, texto: 'Manual / Cal', enEscritorio: true, onClick: () => setShowCalManual(true) },
            { id: 'enrutador', icono: <Navigation size={18} />, texto: 'Enrutador', enEscritorio: true, ancho: true,
              onClick: () => { sessionStorage.setItem('despacho_from', '/despacho/regiones'); flushPending(); router.push('/despacho'); } },
          ]} />
      </div>

      {/* Divider: Left ↔ Center — desktop only */}
      {isDesktop && (
        <div
          className="group flex-shrink-0 cursor-col-resize flex items-center justify-center relative select-none z-10"
          style={{ width: 6, background: 'rgba(0,0,0,0.06)' }}
          onMouseDown={handleLeftMouseDown}
          onTouchStart={handleLeftTouchStart}
        >
          <div className="absolute inset-0 group-hover:bg-amber-400/25 transition-colors duration-150" />
          <div className="flex flex-col gap-[5px] relative z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
            {[0,1,2].map(i => <div key={i} className="w-[5px] h-[5px] rounded-full" style={{ background: '#D97706' }} />)}
          </div>
        </div>
      )}

      {/* CENTER PANEL — formulario (desktop only) */}
      <div ref={rightPanelRef} className="hidden lg:flex flex-1 flex-col overflow-hidden relative">
        <div className="flex-1 overflow-hidden flex flex-col">
          {selectedTienda
            ? renderForm(false)
            : (
              // [Rediseño enterprise] El panel vacío ocupaba flex-1 completo en navy saturado
              // (~59% del viewport en 1440px) sin contenido útil. Ahora es un bloque compacto
              // arriba (icono + 2 líneas), sobre superficie neutra — el resto del espacio queda
              // simplemente en blanco, no "ocupado" por un panel decorativo.
              <div className="flex-1 flex flex-col bg-bg" style={{ minHeight: 0 }}>
                <div className="flex-shrink-0 flex flex-col items-center gap-1 py-8 px-6">
                  <Store size={24} className="text-text-3/50 mb-1" strokeWidth={1.5} aria-hidden="true" />
                  <p className="font-barlow-condensed text-[15px] font-bold text-text-2">Selecciona una tienda</p>
                  <p className="text-[12px] text-text-3">o arrastra desde &quot;Todas&quot; a Hoy</p>
                </div>
              </div>
            )
          }
        </div>
      </div>

      </div>{/* end top-row wrapper */}

      {/* ── MOBILE BOTTOM SHEET ── (lg:hidden) */}
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 lg:hidden"
        style={{
          background: 'rgba(15,23,42,0.55)',
          backdropFilter: 'blur(3px)',
          opacity: selectedTienda ? 1 : 0,
          pointerEvents: selectedTienda ? 'auto' : 'none',
          transition: 'opacity 0.3s ease',
        }}
        onClick={() => select(selectedTienda!)}
      />
      {/* Sheet */}
      <div
        ref={sheetRef}
        className="fixed inset-x-0 bottom-0 z-50 lg:hidden flex flex-col rounded-t-[28px] bg-white overflow-hidden"
        style={{
          minHeight: '82vh',
          maxHeight: '92vh',
          transform: selectedTienda ? 'translateY(0)' : 'translateY(100%)',
          transition: 'transform 0.38s cubic-bezier(0.32,0.72,0,1)',
          boxShadow: '0 -8px 24px rgba(0,0,0,0.15)',
        }}
      >
        {/* Form content (reuses renderForm logic) */}
        <div className="flex-1 overflow-hidden flex flex-col min-h-0">
          {selectedTienda && renderForm(true)}
        </div>
      </div>

      {/* Calendar modals — top level so they work from both desktop form and mobile sheet */}
      {confirmAddName && (
        <ConfirmCalendarModal name={confirmAddName} mode="add"
          onConfirm={() => { addToToday(confirmAddName); setConfirmAddName(null); }}
          onCancel={() => setConfirmAddName(null)} />
      )}
      {confirmRemoveName && (
        <ConfirmCalendarModal name={confirmRemoveName} mode="remove"
          viendo={viendoPorTienda.get(TIENDAS[confirmRemoveName]?.cod ?? '')}
          onConfirm={() => { removeFromToday(confirmRemoveName); setConfirmRemoveName(null); }}
          onCancel={() => setConfirmRemoveName(null)} />
      )}

      {/* Divider: Center ↔ Right — solo con tres columnas (≥ 1280 px). */}
      {tresColumnas && (
        <div
          className="group flex-shrink-0 cursor-col-resize flex items-center justify-center relative select-none z-10"
          style={{ width: 6, background: 'rgba(0,0,0,0.06)' }}
          onMouseDown={handleRightMouseDown}
          onTouchStart={handleRightTouchStart}
        >
          <div className="absolute inset-0 group-hover:bg-amber-400/25 transition-colors duration-150" />
          <div className="flex flex-col gap-[5px] relative z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
            {[0,1,2].map(i => <div key={i} className="w-[5px] h-[5px] rounded-full" style={{ background: '#D97706' }} />)}
          </div>
        </div>
      )}

      {/* RIGHT PANEL — resumen (right column on desktop only) */}
      <div className="hidden xl:flex xl:flex-col overflow-hidden flex-shrink-0"
           style={tresColumnas ? { width: rightWidth } : undefined}>
        <ResumenPage panel onRegistrar={onRegistrar} terminada={tiendaTerminada} avance={avanceResumen} avisoRegistrar={avisoRegistrar} chequeo={chequeoRegistrar} chipDe={chipResumenDe} />
      </div>

      {/* Mobile Resumen Overlay */}
      {showMobileResumen && (
        <div className="fixed inset-0 z-50 flex flex-col xl:hidden bg-bg">
          <div className="flex-1 overflow-hidden flex flex-col">
            <ResumenPage panel onRegistrar={onRegistrar} terminada={tiendaTerminada} avance={avanceResumen} avisoRegistrar={avisoRegistrar} chequeo={chequeoRegistrar} chipDe={chipResumenDe}
              volver={
                <button type="button" onClick={() => setShowMobileResumen(false)} aria-label="Volver a las tiendas"
                  className="w-10 h-10 -ml-1 flex items-center justify-center rounded-btn text-text-2 bg-bg-2 active:bg-bg-3 flex-shrink-0">
                  <ChevronLeft size={22} aria-hidden="true" />
                </button>
              }
              extra={
                <button type="button" onClick={() => { sessionStorage.setItem('despacho_from', '/despacho/regiones'); flushPending(); router.push('/despacho'); }}
                  className="min-h-[36px] px-2.5 rounded-btn bg-navy text-white text-apoyo font-bold flex items-center gap-1.5 active:opacity-80">
                  <Navigation size={14} aria-hidden="true" /> Enrutador
                </button>
              } />
          </div>
        </div>
      )}

      {combineModal && (() => {
        const src = items[combineModal.srcIdx];
        const tgt = items[combineModal.tgtIdx];
        const srcLabel = `${src.orden} · ${src.peso}kg${src.guia ? ` · #${src.guia}` : ''}${src.valor ? ` · $${src.valor.toLocaleString('es-CL')}` : ''}`;
        const tgtLabel = `${tgt.orden} · ${tgt.peso}kg${tgt.guia ? ` · #${tgt.guia}` : ''}${tgt.valor ? ` · $${tgt.valor.toLocaleString('es-CL')}` : ''}`;
        const mergedGuia  = [src.guia, tgt.guia].filter(Boolean).join(', ');
        const mergedValor = (src.valor ?? 0) + (tgt.valor ?? 0);
        return (
          <CombineItemsModal
            pkgLabel={src.pkg === 'pallet' ? 'Pallets' : src.pkg === 'contenedor' ? 'Contenedores' : src.pkg === 'chocolate' ? 'Chocolates' : 'Bultos'}
            srcLabel={srcLabel}
            tgtLabel={tgtLabel}
            mergedGuia={mergedGuia || undefined}
            mergedValor={mergedValor || undefined}
            onConfirm={handleCombineConfirm}
            onCancel={() => { setCombineModal(null); }}
          />
        );
      })()}

      {/* [Unificar inline] La unificación P3→P1 ya no usa modal flotante: es automática
          (iniciarUnionInline) y el target se reabre como card editable para la altura. */}

      <CalManualSheet
        open={showCalManual}
        onClose={() => setShowCalManual(false)}
        title="REGIONES"
        lines={calManualLines}
        tabla={filasTabla}
      />

      <UndoBar pending={undoPending} onRevert={revertirUndo} onClose={descartarUndo} />
    </div>
  );
}
