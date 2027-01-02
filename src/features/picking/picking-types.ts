// Solo tipo: se borra al compilar, así que no arma un ciclo con `atribucion.ts` → `picking-utils.ts`.
import type { Via } from './seguimiento/atribucion';
import type { TandaNoValidada } from './seguimiento/noValidadasATiempo';
import type { ClasePeriodo } from './seguimiento/periodoGuardado';

export interface PickingOperation {
  id: number; name: string; origin: string; partner: string;
  fromLocation: string; toLocation: string; state: string;
  scheduledDate: string; dateDone: string | null; pickingType: string;
  responsible: string; responsibleId: number | null;
  categories: string[]; storeCodeFromOrigin: string; originDate: string;
  lineCount: number;
  batch?: string;   // "Transferir Agrupación" de Odoo (batch_id), ej. BATCH/39934
}

export interface PickerGroup {
  key: string;
  storeCod: string;
  stateKey: string;
  operations: PickingOperation[];
}

export interface TodayStore {
  cod: string; name: string; sources: ('rm' | 'regiones')[];
  // Presente solo si la tienda fue agregada como "adelanto" (extra del día,
  // fuera del calendario de abastecimiento). Permite marcarla y eliminarla en la UI.
  adelanto?: { id: number; zona: 'rm' | 'costa' | 'fal'; fecha_despacho: string | null };
}
export type StoreGroupKey = 'region' | 'costa' | 'santiago';
export interface OdooConfig { url: string; db: string; username: string; apiKey: string; }

export interface PickingSession {
  date: string;
  selectedCods: string[];
  opsMap: Record<string, PickingOperation[]>;
  pickerDisplayNames: Record<string, string>;
  /** ISO del último fetch REAL a Odoo del opsMap. Si no es de hoy, el semáforo no se restaura
   *  (evita arrastrar el estado "verde/listo" del día anterior con la pestaña abierta). */
  opsMapFetchedAt?: string;
}

export interface PalletSlot {
  /** El batch de Odoo del grupo que armó esta unidad. Vacío en todo lo anterior al 15/10/2026. */
  batch?: string;
  id: number;
  store_cod: string;
  state_key: string;
  picker_label: string;
  tipo: string;
  /** Solo para 'CH': de qué caja es — 'negra' (medidas fijas) o 'carton'. Ver `subtipoCaja.ts`.
   *  Ausente en todo lo anterior al 22/09/2026, que se lee como negra. */
  subtipo?: string | null;
  contenido: string;
  section?: string | null;      // sección de Picking del pallet (aseo-comida/hogar/…); null = mixto/legacy
  refs: string;
  created_at: string;
  seq?: number | null;          // ordinal asignado al imprimir (P{seq}/B{seq})
  canonical_id?: string | null; // código generado al imprimir
  // Peso y medidas tomados en Picking. Ya existían en la tabla pero solo los escribía Bodega;
  // ahora viajan desde acá, que es donde está la balanza. `null` = no se pesó.
  peso_kg?: number | null;
  alto?: number | null;
  largo?: number | null;
  ancho?: number | null;
  peso_v?: number | null;       // derivado de las medidas — ver shared/medidasPallet.ts
}

export interface PrintRecord {
  state_key: string;
  printed_at: string;
  picker_label: string;
  pallets: number;
  tipo: string;
  printed_by_name?: string;
  batch?: string;        // BATCH/Transferir Agrupación (persistido al imprimir)
  print_count?: number;  // veces (re)impreso
}

export interface SessionStateRow {
  state_key: string;
  picker_label: string;
  tipo: string;
  /** La traza del nombre (paso 3c): cuándo, desde dónde y quién. Ver `planilla/nombreDePicking.ts`. */
  updated_at?: string | null;
  origen?: string | null;
  cambiado_por?: string | null;
}

export interface SupervisorPrint {
  storeCod: string;
  pickerLabel: string;
  pallets: number;
  tipo: string;
  printedAt: string;
}

export interface PickerNameChange {
  id: number;
  picker_key: string;
  old_name: string;
  new_name: string;
  changed_by_name: string;
  changed_at: string;
}

export interface SupervisorPresence {
  name: string;
  userId: string;
  recentPrints: SupervisorPrint[];
  lastActive: string;
}

export interface PickerStatRow {
  name: string; ops: number; totalMinutes: number; avgMinutesPerOp: number;
  units: number; lineCount: number; avgSecondsPerLine: number; cph: number;
  /** Operaciones con las dos horas: es el divisor de los promedios y el mínimo para comparar. */
  opsMedidas?: number;
  /** Las cuentas de Odoo que aportaron a esta fila. Más de una = la persona usó dos pistolas. */
  cuentas?: string[];
  /** Los minutos SUMADOS en vez de unidos: el número que da la hoja del bono. Opcional porque las
   *  filas guardadas antes del #816 no lo traen. Ver `seguimiento/desacuerdoPlanilla.ts`. */
  totalMinutesSumados?: number;
  /** Lapsos de trabajo que se pisaron con otro. Es el porqué de la diferencia con la hoja. */
  tandasSolapadas?: number;
  /** SKU (líneas) por hora de reloj, sobre las operaciones MEDIDAS: la métrica con la que se ordena.
   *  Opcional porque las filas guardadas antes de que existiera no la traen; para esas,
   *  `skuPorHora` la saca del tiempo por SKU. Ver `seguimiento/estadisticas.ts`. */
  lph?: number;
  /** Es un apoyo de otra área, anotado en Picking o en la Planilla. Ver `seguimiento/anotado.ts`. */
  apoyo?: boolean;
  /** Unidades contadas como la hoja del bono: cada pack cerrado vale 1. Solo vienen cuando se
   *  pidieron con `conPacks`. Ver `seguimiento/unidadesComoLaHoja.ts`. */
  unidadesHoja?: number;
  /** Las mismas reconociendo TODOS los packs, también los que la hoja cuenta de a uno por su código. */
  unidadesTodosLosPacks?: number;
  /** Unidades como la hoja por hora de reloj, sobre las operaciones MEDIDAS. */
  cphHoja?: number;
  /** Tandas suyas «no validadas a tiempo»: abiertas más que el tope (7 h, decisión del 24/12/2026).
   *  Sus SKU y unidades están en los totales; su tiempo no está en las horas ni en los ritmos. */
  noValidadasATiempo?: number;
  /** Cuántas operaciones entraron por cada vía —registro de olas, la cuenta ese día, reparto,
   *  día vecino o dueño actual—, con su peso. Ver `seguimiento/atribucion.ts`. */
  atribucion?: Partial<Record<Via, number>>;
}

// `desde`/`hasta`: el período de esas filas. Sin él, al volver a la pestaña se mostraban los números
// de «Hoy» bajo el título del mes (el período se reiniciaba y las filas no).
export interface StatsCache {
  cachedAt: string; rows: PickerStatRow[]; desde?: string; hasta?: string;
  /** Qué período se pidió (31/12/2026): «Actualizar datos» vuelve a calcular sus fechas. Ausente en los cache anteriores,
   *  que se deducen. Ver `seguimiento/periodoGuardado.ts`. */
  periodo?: ClasePeriodo;
  /** Las filas del período anterior (ver `periodoAnterior`). Son con las que se dice si
   *  cada persona subió o bajó. Van en el cache para que la tendencia sobreviva al recargar,
   *  igual que las filas del período que se está mirando. */
  rowsPrevio?: PickerStatRow[];
  /** De qué fechas son `rowsPrevio`. Si la regla del período anterior cambia —pasó el 07/12/2026,
   *  cuando un mes empezó a compararse con el mes anterior—, un cache viejo traería filas de otro
   *  período bajo la explicación nueva: `previoVigente` las descarta y no se muestra tendencia. */
  previoDesde?: string;
  previoHasta?: string;
  /** Operaciones con responsable que no tienen hora de asignación: no entran en los promedios.
   *  Se guarda para poder DECIRLO en pantalla; antes se descartaban sin que nadie se enterara. */
  sinMedir?: number;
  /** Operaciones sin nadie asignado en Odoo: no están en ninguna fila. Ausente en los cache anteriores al 31/12/2026. */
  sinResponsable?: number;
  /** El período trajo el máximo de operaciones que Odoo devuelve y puede estar cortado: los
   *  números serían BAJOS sin ningún error. Se muestra para que nadie los lea como completos. */
  truncado?: boolean;
  /** Odoo no devolvió la cantidad agregada en ningún grupo: las unidades son ceros falsos.
   *  Ver `seguimiento/unidadesDeOdoo.ts` — un campo no almacenado no da error, da un cero. */
  unidadesDudosas?: boolean;
  /** Las mismas filas, pero calculadas DENTRO de cada especialidad: seco, chocolates y
   *  congelados. No es un reparto de los totales: es el mismo cálculo corrido sobre los
   *  movimientos de esa especialidad, para que las horas y el ritmo también sean los de ahí.
   *  Ver `seguimiento/especialidad.ts`. */
  porEspecialidad?: Record<string, PickerStatRow[]>;
  /** Lo mismo del período ANTERIOR. Con un chip puesto, la flecha compara contra esto y no contra
   *  el total: ver `previoDelChip`. Ausente en los cache anteriores al 09/12/2026. */
  porEspecialidadPrevio?: Record<string, PickerStatRow[]>;
  /** Si la hoja de olas respondió. `false` = los nombres son los dueños ACTUALES de cada cuenta y
   *  no los del registro; la pantalla lo avisa. Ausente en los cache anteriores: no se avisa. */
  registroOlas?: boolean;
  /** Las tandas abiertas más de 7 h del período (#935), para la lista «No validadas a tiempo».
   *  Ausente en los cache anteriores al 26/12/2026: no se muestra la lista hasta «Actualizar». */
  noValidadasATiempo?: TandaNoValidada[];
  /** Qué llegó en la carga (27/12/2026): `false` = falló y la pantalla lo avisa. Ausentes en los cache
   *  anteriores: no se avisa. Ver `seguimiento/cargaDeEstadisticas.ts`. */
  llegoPrevio?: boolean;
  llegaronNombres?: boolean;
  llegoAnotado?: boolean;
  llegoConPacks?: boolean;
  /** Lo de cada pack que la hoja del bono no reconoce en el período, por id del suelto (30/12/2026). Lo usa
   *  «Revisión». Ver `seguimiento/packsSinReconocer.ts`. */
  usoDePacks?: Record<string, { movs: number; unidades: number; deMas: number }>;
}

export type PickerType = 'P' | 'C' | 'B' | 'CH' | 'CC' | 'CN';
// COMIDA y ASEO son DOS secciones, no una.
//
// Hasta el 06/10/2026 iban juntas en 'aseo-comida'. El coordinador pidió separarlas, y los datos
// lo respaldan: de los 286 pallets guardados con esa sección, 158 tenían contenido «comida» y 53
// «aseo» — ya venían distinguidos, solo que la pestaña los juntaba.
//
// 'aseo-comida' YA NO se escribe, pero sigue existiendo en la base. Se resuelve por el contenido;
// ver `seccionDeSlot` en `picking-secciones.ts`.
export type SectionFilter = 'all' | 'comida' | 'aseo' | 'hogar' | 'chocolates' | 'congelados';

/** El valor viejo, que ya no se escribe pero hay que saber leer. */
export const SECCION_LEGADO = 'aseo-comida';

// ─── localStorage keys ────────────────────────────────────────────────────────
export const SAVED_NAMES_KEY     = 'picking_saved_picker_names';
export const SESSION_KEY         = 'picking_session_v2';
export const SECTION_FILTER_KEY  = 'picking_section_filter';
export const COLS_PER_ROW_KEY    = 'picking_cols_per_row';
export const STATS_CACHE_KEY     = 'picking_stats_cache_v1';
export const LABEL_CONFIG_KEY    = 'picking_label_config_v1';
export const CANONICAL_NAMES_KEY = 'picking_canonical_names_v1';

export const AUTO_REFRESH_MS = 3 * 60 * 1000;

export const CANONICAL_PICKER_KEYS = [
  'Pickers 1','Pickers 2','Pickers 3','Pickers 4','Pickers 5',
  'Pickers 6','Pickers 7','Pickers 8','Pickers 9','Pickers 10',
  'Pickers 11','Pickers 12','Pickers 13','Pickers 14','Pickers 15',
  'Pickers 16','Pickers 17','Pickers 18','Adquisiciones','Calidad',
  'Jefferson Negrete',
];


/**
 * Un pedido de Odoo con a quién se le contó y cómo se supo: el desglose por persona de
 * Estadísticas. Un pedido repartido aparece una vez por persona, con su `peso`. Ver
 * `seguimiento/anotado.ts` y `seguimiento/atribucion.ts`.
 */
export interface PedidoDeEstadisticas {
  /** El nombre en Odoo: «99REC/DT/158070». */
  pedido: string;
  /** El código de la tienda, o vacío si no se pudo resolver. */
  cod: string;
  /** Comida, Aseo, Hogar, Chocolates o Congelados; `null` en lo que no tiene sección (un agregado). */
  seccion: string | null;
  /** El `origin` de Odoo, tal cual: dice si fue un agregado, una apertura… */
  origen: string;
  cuenta: string;
  lineas: number;
  unidades: number;
  /** Las unidades como la hoja del bono (cada pack cerrado vale 1). Solo si se pidió `conPacks`. */
  unidadesHoja?: number;
  /** Naive UTC, como los manda Odoo. */
  asignadoEn: string | null;
  validadoEn: string | null;
  persona: string;
  peso: number;
  via: Via;
  apoyo?: boolean;
  /** Dónde, a qué hora y quién lo anotó. Solo con `via: 'anotado'`. */
  anotado?: { en: 'picking' | 'planilla'; hora: string | null; por: string | null };
  /** La fila de olas dice otra persona que lo anotado: para revisarlo. */
  olasDice?: string;
}
