// De lo que devuelve `planilla_dia` a lo que consume `armarPlanilla`. Módulo puro.
//
// ── LO QUE NO SE PUEDE LEER SE DESCARTA ───────────────────────────────────────────────────────
//
// El `origin` es texto escrito a mano en Odoo. La sección sale de `categoriaDeOrigin`, que ya cubre
// las aperturas («Abastecimiento Apertura Hogar»). Un «Merma Abastecimiento 14PF/INT/02745» no es un
// movimiento de la planilla: ponerle una sección por defecto metería una fila falsa en una hoja que
// se firma.
//
// ── EL CÓDIGO SALE DE `resolveStoreCode`, NO DE `extractStoreCode` ──────────────────────────────
//
// `extractStoreCode` solo pone en mayúsculas y aplica la regex: NO canoniza la Ñ. `resolveStoreCode`
// sí, y su comentario dice por qué: «para que el semáforo/bodega (que usan el código del catálogo,
// p. ej. "37VIÑ") hagan match aunque Odoo use otra grafía de la Ñ (p. ej. "37VIN")». Además mira
// primero `location_dest_id`, que es dato estructurado, y recién después el `origin` manual.
//
// Sin eso el fallo es SILENCIOSO: un movimiento de 23PEÑ que llegue como `23PEN` no calza con
// ninguna tienda del día, cae en `fueraDelCalendario` y la tienda aparece «sin carga» teniéndola.
//
// ── CADA TIENDA TOMA LOS MOVIMIENTOS DE SU DÍA ────────────────────────────────────────────────
//
// `planilla_dia` puede traer más de un día, porque una tienda de apertura tiene sus movimientos
// fechados en otro (62PLD los tuvo el 30/10 con la planilla del 03/11). Al traer ese día vienen
// TAMBIÉN los movimientos de las demás tiendas de esa fecha, que no son de esta hoja. `diaPorTienda`
// dice qué día le toca a cada una y acá se descarta todo lo demás. Sin este filtro, una tienda
// normal sumaría dos veces: sus movimientos de hoy y los del día de la apertura.

import { resolveStoreCode } from '@/features/picking/picking-utils';
import { buscadorDeNombres, personaDeCuenta } from '@/features/picking/seguimiento/nombreDeCuenta';
import type { MovimientoPlanilla, SeccionPlanilla } from './armarPlanilla';
import { indiceRegistros, resolverOrigen } from './backorders';
import { seccionDePlanilla } from './seccionDePlanilla';
import { tipoDeMovimiento } from './tipoMovimiento';
import { movimientoDeApertura } from '@/features/despacho/shared/aperturaEnEtiqueta';

/** Un movimiento tal como lo devuelve la acción `planilla_dia`. */
export interface MovimientoOdoo {
  ref: string;
  origin: string;
  estado: string;
  registros: number;
  responsable: string;
  asignadoEn: string | null;
  validadoEn: string | null;
  /** El día que se le pidió a Odoo. Es la clave para saber a qué tienda le corresponde. */
  dia: string;
  /** `location_dest_id`: dato estructurado, la primera fuente del código de tienda. */
  toLocation: string;
  /** El partner del picking: la última fuente del código, si las dos anteriores fallan. */
  partner: string;
  /** La referencia del movimiento del que este quedó, si es un backorder. Ver `backorders.ts`. */
  backorderDe?: string | null;
  /** Si pasó por una tanda (`batch_id`). Lo que no, no es trabajo de picking medible: ver
   *  `extrasPlanilla.ts`. Opcional solo para no tocar los tests que no lo usan. */
  enTanda?: boolean;
  /** Cuál tanda (`batch_id`): el nombre va por tanda cuando la cuenta tuvo varias en la tienda.
   *  Ver `nombrePorTanda.ts`. */
  tanda?: string | null;
  /** `scheduled_date`: lo manda solo `auditorias_dia`, para saber qué día se hizo una auditoría
   *  que todavía no se valida. Ver `auditadoDeOtrosDias`. */
  programadoEn?: string | null;
  /** La sección de la mayoría de sus productos, cuando el origen no la dice. La manda
   *  `planilla_dia` solo para lo que pasó por una tanda. Ver `columnaExtra.ts`. */
  seccionProductos?: SeccionPlanilla | null;
}

/**
 * ¿El movimiento sigue a nombre de la cuenta que lo creó, sin habérsele dado a nadie?
 *
 * Una apertura nace a nombre de «Abastecimiento» —la cuenta que crea los movimientos— y sin tanda.
 * Hasta que se le pasa a una pistola, la Planilla mostraba «Abastecimiento» como si fuera una
 * persona (64PTE, 02/12/2026). No lo es: desde octubre esa cuenta no tiene NINGÚN movimiento en
 * tanda ni validó ninguno de las cuatro secciones; lo que valida a su nombre son Agregados FC.
 *
 * La regla no nombra la cuenta. Un movimiento con responsable, sin hora de asignación (`asignadoEn`
 * ya trae la de su tanda: ver `horaDeAsignacion`) y fuera de toda tanda todavía no se le dio a
 * nadie. Medido del 01/11 al 02/12/2026: ningún movimiento de las cuatro secciones, asignado o
 * validado, estaba así al revisarlo; los de 64PTE lo estuvieron solo hasta que se los dieron.
 *
 * Uno validado se deja como está: si alguien lo cerró sin tanda, su nombre es el de quien lo
 * cerró. Y `enTanda` tiene que venir en `false`: sin el dato no se adivina.
 */
export function aunSinDar(m: Pick<MovimientoOdoo, 'responsable' | 'asignadoEn' | 'enTanda' | 'estado'>): boolean {
  return !!m.responsable && !m.asignadoEn && m.enTanda === false && m.estado !== 'done';
}

/**
 * Normaliza y descarta.
 *
 * `nombres` es el mapa de `picker_canonical_names` («Pickers 15» → «Cristobal Labra»); una cuenta
 * que no esté sale con su nombre crudo, para que se vea cuál falta configurar en vez de desaparecer.
 * Lo mismo una cuenta que está pero SIN dueño: hasta el 02/12/2026 se traducía con
 * `nombres[c] ?? c`, y un nombre vacío no es `null`, así que «Isaac Henriquez» —sin dueño desde esa
 * mañana— salía en blanco y la celda se leía «sin asignar» teniendo cuenta. Ahora se traduce con
 * `personaDeCuenta`, la misma regla de Estadísticas, que además no depende de las mayúsculas
 * («Control Interno» en Odoo, «control interno» en la tabla).
 *
 * `diaPorTienda` es `cod → día de sus movimientos`, como lo arma `agruparConsultasPorDia`. Una
 * tienda que no esté ahí no es de esta hoja.
 *
 * `duenoDelDia` (24/12/2026) dice quién armaba SECO con cada cuenta ese día —la Planilla es solo de
 * Seco: Congelados no tiene celda—, con su «vale desde». Así, volver a registrar un día pasado no le
 * pone el dueño de hoy. Ya trae el dueño de siempre cuando la cuenta no se configuró por sección
 * (ver `ajustes/duenosPorSeccion.ts`). Sin él, se traduce con `nombres`, como antes.
 */
export function movimientosDesdeOdoo(
  crudos: MovimientoOdoo[],
  nombres: Record<string, string>,
  diaPorTienda: ReadonlyMap<string, string>,
  duenoDelDia?: (cuenta: string, dia: string) => string,
): MovimientoPlanilla[] {
  // El índice se arma sobre TODOS los crudos, antes de descartar: el original de un backorder
  // suele estar `done`, pero puede estar `cancel` y entonces no llega a la hoja. Armándolo
  // después del descarte, la etiqueta quedaría sin su número justo en esos casos.
  const indice = indiceRegistros(crudos);
  const buscar = buscadorDeNombres(nombres);

  const out: MovimientoPlanilla[] = [];
  for (const m of crudos) {
    // Auditorías, congelados y lo que no dice de qué sección es no tienen celda. Es la MISMA
    // regla con la que el aviso de días sin registrar cuenta: ver `seccionDePlanilla`.
    const seccion = seccionDePlanilla(m.origin);
    if (!seccion) continue;
    const cod = resolveStoreCode({ toLocation: m.toLocation, origin: m.origin, partner: m.partner });
    if (!cod) continue;
    const suDia = diaPorTienda.get(cod);
    if (!suDia || suDia !== m.dia) continue;
    // A nombre de quien lo creó y sin dárselo a nadie: es trabajo sin asignar, no de esa cuenta.
    const sinDar = aunSinDar(m);
    out.push({
      ref: m.ref,
      cod,
      seccion,
      registros: m.registros,
      picker: m.responsable && !sinDar
        ? personaDeCuenta(duenoDelDia ? (c => duenoDelDia(c, m.dia)) : buscar, m.responsable)
        : '',
      // La cuenta cruda, además del nombre: la hoja de olas la necesita como llave del cruce
      // del bono, y una vez traducida no se puede volver atrás (dos cuentas pueden compartir
      // persona, así que el nombre no identifica la cuenta).
      cuenta: (!sinDar && m.responsable) || undefined,
      asignadoEn: m.asignadoEn,
      validadoEn: m.validadoEn,
      estado: m.estado,
      // `?? undefined` y no el `null` que devuelve `resolverOrigen`: el campo es opcional, y un
      // `null` explícito pasaría los chequeos de `!= null` de la pantalla como si fuera un dato.
      backorderDe: resolverOrigen(m.backorderDe, indice) ?? undefined,
      tanda: m.tanda?.trim() || undefined,
      aperturaTexto: movimientoDeApertura(m.origin)?.texto,
      // En qué fila de la tienda va: la de urgencia o la de abastecimiento (19/12/2026).
      tipo: tipoDeMovimiento(m.origin),
    });
  }
  return out;
}
