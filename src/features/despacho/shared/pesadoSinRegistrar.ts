// Lo que se pesó en Bodega y no llegó al registro. Módulo puro: sin red ni UI.
//
// ── POR QUÉ HACE FALTA ─────────────────────────────────────────────────────────────────────────
//
// Medido el 07/12/2026: desde octubre había 111 pallets pesados (13,5 t) sin fila con peso en
// `despacho_rm` / `despacho_regiones`, y por lo tanto fuera del CRUCE PESOS. 31 eran ids que
// chocaban (#862). Los otros 80 se pesaron DESPUÉS de registrar el día —el 04/12 se registró a
// las 13:57 y se siguió pesando hasta las 16:07— o el día no se registró completo, y nada lo
// avisaba: el ✓ de «Registrado» seguía verde.
//
// ── CÓMO SE DECIDE QUE UN PALLET YA ESTÁ REGISTRADO ───────────────────────────────────────────
//
// Por su `picking_slot_id`, en cualquiera de las dos tablas, con peso. Y la fila tiene que ser
// POSTERIOR al pallet: hay filas migradas de agosto (creadas el 28/09) cuyo `picking_slot_id` es
// un id del proyecto viejo que hoy coincide con pallets nuevos. Sin esa condición, el 20/11
// parecía tener 49 pallets registrados que no lo estaban.
//
// ── LA FILA SE ARMA COMO LA ARMA BODEGA ───────────────────────────────────────────────────────
//
// El mismo id (`canonicalDeSlot` con el sello del día de despacho, que es el que usa Registrar),
// las mismas 32 columnas en el orden de `COLUMNAS_DESPACHO`, y se manda por el mismo camino:
// `api/sheets-write` con la hoja y la `fuente` de Bodega. Así hereda todo lo que ese camino ya
// resuelve: escribir por nombre de columna, no duplicar al repetir, no pisar la fila de otro
// pallet (#862) y reconciliar el respaldo del Enrutador.

import { canonicalDeSlot } from '@/lib/canonicalSlot';
import { referenciaParaPlanilla } from './hojaDespacho';
import { rotuloDeUnidad, type ClaseEnvase } from './numeroCard';

/** Un pallet pesado, tal como sale de `picking_pallets`. */
export interface SlotPesado {
  id: number;
  /** Día de armado, `YYYY-MM-DD`. */
  date: string;
  store_cod: string;
  tipo: string;
  seq: number | null;
  contenido: string | null;
  peso_kg: number | null;
  alto: number | null;
  largo: number | null;
  ancho: number | null;
  peso_v: number | null;
  estado: string | null;
  refs: string | null;
  batch: string | null;
  /** Cuándo se creó el pallet (ISO). Es la vara para descartar filas viejas. */
  created_at: string;
}

/** Una fila ya registrada, de cualquiera de las dos tablas. */
export interface FilaRegistrada {
  picking_slot_id: number | null;
  peso_kg: number | null;
  created_at: string;
}

/** Los envases que se pesan y se registran. Los mismos que cuenta el cruce. */
export const TIPOS_QUE_SE_REGISTRAN: readonly string[] = ['P', 'B', 'CH', 'C'];

/** Holgura para comparar la fila con el pallet: relojes distintos, no días distintos. */
const HOLGURA_MS = 24 * 60 * 60 * 1000;

/**
 * Los pallets pesados que no tienen ninguna fila con peso posterior a ellos.
 *
 * «Posterior» con un día de holgura: alcanza para que un reloj atrasado no deje fuera una fila
 * real, y deja afuera las filas migradas, que son de meses antes.
 */
export function faltantes(slots: readonly SlotPesado[], registradas: readonly FilaRegistrada[]): SlotPesado[] {
  const conFila = new Map<number, number[]>();
  for (const r of registradas) {
    if (r.picking_slot_id == null || !(Number(r.peso_kg) > 0)) continue;
    const t = Date.parse(r.created_at);
    if (Number.isNaN(t)) continue;
    const lista = conFila.get(r.picking_slot_id) ?? [];
    lista.push(t);
    conFila.set(r.picking_slot_id, lista);
  }
  return slots.filter(s => {
    if (!(Number(s.peso_kg) > 0) || !TIPOS_QUE_SE_REGISTRAN.includes(s.tipo)) return false;
    const desde = Date.parse(s.created_at) - HOLGURA_MS;
    return !(conFila.get(s.id) ?? []).some(t => t >= desde);
  });
}

/** Lo que falta de un día y una bodega, para el aviso y para la pregunta antes de registrar. */
export interface FaltanteDelDia {
  dia: string;
  unidades: number;
  kg: number;
  tiendas: { cod: string; unidades: number; kg: number; rotulos: string[] }[];
}

/** La clase de envase de un tipo de `picking_pallets`. */
function claseDeTipo(tipo: string): ClaseEnvase {
  if (tipo === 'P') return 'pallet';
  if (tipo === 'C') return 'contenedor';
  if (tipo === 'CH') return 'chocolate';
  return 'bulto';
}

/** «P1», «1B»…: el rótulo con que Bodega escribe la unidad. */
export function rotuloDeSlot(s: Pick<SlotPesado, 'tipo' | 'seq'>): string {
  return rotuloDeUnidad(claseDeTipo(s.tipo), String(s.seq ?? ''));
}

const redondeo = (n: number) => Math.round(n * 10) / 10;

/** Los faltantes agrupados por día, con sus tiendas ordenadas por código. Del más reciente al más viejo. */
export function porDia(faltan: readonly SlotPesado[]): FaltanteDelDia[] {
  const dias = new Map<string, Map<string, SlotPesado[]>>();
  for (const s of faltan) {
    const t = dias.get(s.date) ?? new Map<string, SlotPesado[]>();
    t.set(s.store_cod, [...(t.get(s.store_cod) ?? []), s]);
    dias.set(s.date, t);
  }
  return [...dias.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([dia, tiendas]) => {
      const lista = [...tiendas.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([cod, ss]) => ({
        cod,
        unidades: ss.length,
        kg: redondeo(ss.reduce((n, s) => n + Number(s.peso_kg), 0)),
        rotulos: [...ss].sort((a, b) => (a.tipo + String(a.seq ?? 0).padStart(4, '0'))
          .localeCompare(b.tipo + String(b.seq ?? 0).padStart(4, '0'))).map(rotuloDeSlot),
      }));
      return {
        dia,
        unidades: lista.reduce((n, t) => n + t.unidades, 0),
        kg: redondeo(lista.reduce((n, t) => n + t.kg, 0)),
        tiendas: lista,
      };
    });
}

/** Lo que dice la tabla `tiendas` y el catálogo de una tienda, ya resuelto (`destinoDeLaFila`). */
export interface DatosDeTienda {
  tienda: string;
  region: string;
  comuna: string;
  tipo_comuna: string;
}

/** El ruteo que ya tiene la tienda ese día, si el Enrutador pasó: va igual en la fila nueva. */
export interface Ruteo {
  transporte: string;
  patente: string;
  conductor: string;
  ruta: string;
  supervisor: string;
}

const TIPO_PLANILLA: Record<string, string> = { P: 'Pallet', B: 'Bulto', CH: 'Bulto CH', C: 'Contenedor' };

const CARGA_PLANILLA: Record<string, string> = {
  comida: 'Comida', hogar: 'Hogar', mixto: 'Mixto', chocolate: 'Chocolate', aseo: 'Aseo',
  'comida-aseo': 'Comida-Aseo', 'aseo-hogar': 'Hogar-Aseo', completo: 'Comida-Hogar-Aseo',
  congelados: 'Congelados',
};

/** `YYYY-MM-DD` → `DD/MM/YYYY`. */
const aPlanilla = (iso: string) => iso.split('-').reverse().join('/');

/**
 * La fila de un pallet, en el orden de `COLUMNAS_DESPACHO`.
 *
 * `despacho` es el día de despacho que sella el id: el mismo que usaría Registrar ese día
 * (`fechasDelRegistro`). Sin ruteo, el transporte es el de Bodega por defecto y la patente queda
 * vacía, igual que una fila recién registrada.
 */
export function filaDesdeSlot(
  s: SlotPesado, t: DatosDeTienda, ruteo: Ruteo | null, despacho: string,
): (string | number)[] {
  const stamp = despacho.split('-').reverse().join('');
  const n = (v: number | null) => (v == null ? '' : Number(v));
  return [
    canonicalDeSlot(s.tipo, s.seq ?? '', s.store_cod, stamp),   // ID
    aPlanilla(s.date),                                           // FECHA (armado)
    s.store_cod,                                                 // COD
    t.tienda,                                                    // TIENDA
    TIPO_PLANILLA[s.tipo] ?? s.tipo,                             // TIPO
    'Seco',                                                      // REGIMEN
    ruteo?.transporte || 'Luis Fica',                            // TRANSPORTE
    ruteo?.patente ?? '',                                        // PATENTE
    CARGA_PLANILLA[String(s.contenido ?? '')] ?? (s.contenido ?? ''), // CARGA
    t.region,                                                    // REGION
    t.comuna,                                                    // COMUNA
    t.tipo_comuna,                                               // TIPO_COMUNA
    n(s.peso_kg), n(s.alto), n(s.largo), n(s.ancho), n(s.peso_v), // PESO_KG … PESO_V
    '',                                                          // VENTANA
    s.estado || 'Listo para despachar',                          // ESTADO
    rotuloDeSlot(s),                                             // N_PALLET_BULTO
    '',                                                          // FECHA_LLEGADA
    ruteo?.conductor ?? '',                                      // CONDUCTOR
    ruteo?.ruta ?? '',                                           // RUTA
    ruteo?.supervisor ?? '',                                     // SUPERVISOR
    '', '',                                                      // GUIA, VALOR
    '', '',                                                      // PIONETA 1, PIONETA 2
    aPlanilla(s.date),                                           // FECHA ARMADO
    s.id,                                                        // CÓDIGO (el pallet)
    referenciaParaPlanilla(s.refs),                              // REFERENCIA
    s.batch ?? '',                                               // BATCH
  ];
}

/**
 * Qué avisa Bodega: el día que se está trabajando —solo si ya se registró: antes de registrar,
 * todo lo pesado está «sin registrar» y el botón de siempre es el que corresponde— y, aparte, el
 * día anterior más reciente con algo pendiente, más cuántos otros hay detrás.
 */
export function avisosDeBodega(
  dias: readonly FaltanteDelDia[], armado: string, registrado: boolean,
): { delDia: FaltanteDelDia | null; anterior: FaltanteDelDia | null; otrosAnteriores: number } {
  const delDia = registrado ? dias.find(d => d.dia === armado) ?? null : null;
  const anteriores = dias.filter(d => d.dia !== armado);
  return { delDia, anterior: anteriores[0] ?? null, otrosAnteriores: Math.max(0, anteriores.length - 1) };
}

/** «2.825 kg», «31 kg», «9,8 kg». */
export function textoKg(kg: number): string {
  return `${kg.toLocaleString('es-CL', { maximumFractionDigits: 1 })} kg`;
}

/** Una línea por tienda con sus unidades, para la pregunta antes de registrar. */
export function textoDeTiendas(d: FaltanteDelDia): string {
  return d.tiendas.map(t => `${t.cod}: ${t.rotulos.join(', ')} · ${textoKg(t.kg)}`).join('\n');
}

/**
 * `?reponerDesde=AAAA-MM-DD` en la URL de Bodega: amplía la ventana del aviso para reponer días
 * viejos de una vez, con la misma pregunta y la misma lista. Nació el 08/12/2026 para el 10/11, el
 * 17/11 y el 20/11, que ya no tienen tablero. `null` si no viene, si no es una fecha o si no es
 * anterior a hoy: entonces manda la ventana de siempre.
 */
export function desdeParaReponer(search: string | null | undefined, hoy: string): string | null {
  const m = /[?&]reponerDesde=(\d{4}-\d{2}-\d{2})(?:&|$)/.exec(String(search ?? ''));
  if (!m || Number.isNaN(Date.parse(`${m[1]}T00:00:00Z`))) return null;
  return m[1] < hoy ? m[1] : null;
}
