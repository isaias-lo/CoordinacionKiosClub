// El rendimiento de cada picker en un período. Módulo puro: entran operaciones, salen filas.
//
// ── POR QUÉ EXISTE ────────────────────────────────────────────────────────────────────────────
//
// Esta cuenta vivía suelta dentro de `picking_stats_range` (`api/odoo/route.ts`) y estaba mal de
// tres formas que se tapaban entre sí. Medido del 27/10 al 03/11/2026 sobre 885 operaciones:
//
//  1. Medía la duración desde `scheduled_date` —el día PLANIFICADO del movimiento— y no desde que
//     el picker lo tomó. Son cosas distintas: lo planificado es una fecha de calendario.
//  2. Descartaba en silencio todo lo que no cayera entre 0 y 8 horas: 126 operaciones, el 14%.
//  3. Sumaba los minutos de las 759 que sobrevivían y dividía por las 885. El «Prom/Op» mostraba
//     180 min; el promedio de lo que de verdad contó era 210, y el real desde la asignación, 143.
//
// El mismo sesgo arrastraba a `avgSecondsPerLine` y a `cph`, que dividen minutos de un subconjunto
// por líneas y unidades de todas. Un ritmo con numerador y denominador de conjuntos distintos no
// significa nada.
//
// ── LAS DOS REGLAS QUE LO ARREGLAN ────────────────────────────────────────────────────────────
//
// **Los totales cuentan todo; los ritmos, solo lo medido.** `ops`, `units` y `lineCount` son
// totales y suman cada operación. `avgMinutesPerOp`, `avgSecondsPerLine` y `cph` son ritmos y se
// calculan únicamente sobre las operaciones que tienen las dos horas.
//
// **Nada se descarta en silencio.** Lo que no se pudo medir se devuelve contado en `sinMedir`, y
// cada fila dice en `opsMedidas` sobre cuántas se calculó su promedio. Una jornada de 14 horas es
// un dato, no un error: ya no hay techo de 8 horas.
//
// ── EL TIEMPO NO SE SUMA ACÁ ───────────────────────────────────────────────────────────────────
//
// Las horas salen de `tandasDeTrabajo.ts` y no de sumar duraciones, por dos razones medidas que
// están explicadas allá: los pedidos de una misma tanda son un solo lapso, y las tandas de una
// persona se pisan entre sí. Sin lo segundo, tres cuentas daban más de 24 horas por día.

import { duracionMinutos } from '../planilla/horasPlanilla';
import { buscadorDeNombres, personaDeCuenta } from './nombreDeCuenta';
import { lapsosDeTandas, minutosTrabajados, pasaElTope, type OperacionConTanda } from './tandasDeTrabajo';
import type { Especialidad } from './especialidad';
import type { Via } from './atribucion';
import { claveDePersona } from './respaldoProductividad';
import { unSoloNombre } from './unSoloNombre';
import type { PickerStatRow } from '../picking-types';

/** Una operación de Odoo con lo mínimo para medir. Las fechas llegan como el naive UTC, o `false`. */
export interface OperacionCruda {
  userId: number;
  userName: string;
  /** `user_assigned_date`: cuándo se le dio el movimiento a esta persona. */
  asignadoEn: string | false | null;
  /** `date_done`: cuándo lo validó. */
  validadoEn: string | false | null;
  /** Unidades movidas y SKU, de `stock.move.line`. `lines` es el SKU: los productos distintos del movimiento desde
   *  el 30/12/2026 (`skuDelMovimiento`); antes, sus líneas.
   *
   *  Las unidades salen de sumar `quantity`, NO `qty_done`: ese es calculado y no almacenado, y
   *  `read_group` lo devuelve ausente en vez de dar error. Ver `unidadesDeOdoo.ts`. */
  units: number;
  lines: number;
  /** Las unidades contadas COMO LA HOJA DEL BONO: cada pack cerrado vale 1. Solo vienen cuando la
   *  pantalla las pide (`conPacks`), porque hace falta leer cada línea de Odoo. Ver
   *  `unidadesComoLaHoja.ts`, donde está medido contra la hoja. */
  unitsHoja?: number;
  /** Las mismas, reconociendo TODOS los packs de la lista de materiales: también los que la hoja
   *  cuenta de a uno por el código que tienen. La diferencia con `unitsHoja` es ese defecto. */
  unitsTodosLosPacks?: number;
  /** Seco, chocolates o congelados, deducido del `origin`. Ver `especialidad.ts`.
   *
   *  No se usa acá: la pantalla pide el cálculo una vez por especialidad, filtrando antes. Está
   *  en el tipo para que ese filtro sea seguro y no un `any` con otro nombre. */
  especialidad?: Especialidad;
  /** La TANDA (`batch_id`) en la que se trabajó, o `null` si fue suelto.
   *
   *  Decide el tiempo: a un picker se le asigna una tanda entera, así que los pedidos de una
   *  tanda comparten el mismo lapso y contarlos por separado lo multiplica. Ver
   *  `tandasDeTrabajo.ts`, que es donde está medido. */
  tanda?: string | null;
  /** La persona que dice el REGISTRO DE OLAS para esta cuenta ese día. Sin esto se usa el dueño
   *  actual de la cuenta, que es el único que guarda `picker_canonical_names`: cuando una pistola
   *  cambia de manos, el período entero pasaba al dueño nuevo. Ver `atribucion.ts`. */
  persona?: string;
  /** La parte del movimiento que le toca a esa persona: menos de 1 cuando se reparte entre varias
   *  —congelados—. Los totales se multiplican por esto; el reloj NO: cada una trabajó el lapso
   *  completo. Por defecto, 1. */
  peso?: number;
  /** Cómo se supo quién fue. Se cuenta por fila, para poder mostrarlo. */
  via?: Via;
  /** Lo anotado era un apoyo de otra área: la fila lo dice. Ver `anotado.ts`. */
  apoyo?: boolean;
  /** El código de la tienda, de `resolveStoreCode`. Solo para la lista de las tandas no validadas a
   *  tiempo (`noValidadasATiempo.ts`); el cálculo no lo usa. */
  cod?: string;
}

/** Lo que ya mostraba la pantalla, más sobre cuántas operaciones se calcularon los promedios. */
export interface RendimientoPicker extends PickerStatRow {
  /** Las que tenían hora de asignación y de validación. Es el divisor de los promedios. */
  opsMedidas: number;
  /** Tandas distintas en las que se trabajó. Un pedido suelto no es una tanda.
   *
   *  Está publicado para que el tiempo se pueda explicar: «137 pedidos en 73 tandas» dice de una
   *  por qué las horas no son la suma de los 137. Ver `tandasDeTrabajo.ts`. */
  tandas: number;
  /** Cuántos de esos lapsos se pisaron con otro. Cero = el reloj y la suma dan lo mismo. */
  tandasSolapadas: number;
  /** Los minutos SUMADOS en vez de unidos: el número que da la planilla del bono.
   *
   *  Se publica por la misma razón que `tandas`: cuando se separa de `totalMinutes`, la pantalla
   *  dejó de coincidir con la hoja de la jefatura y eso hay que poder decirlo, no esconderlo.
   *  En seis cuentas de treinta la diferencia va de 1,15× a 9,49×. Ver `tandasDeTrabajo.ts`. */
  totalMinutesSumados: number;
  /**
   * Las cuentas de Odoo que aportaron a esta fila, ordenadas.
   *
   * Casi siempre es una. Cuando son dos, la fila es la suma de las dos pistolas que usó la
   * persona, y conviene que eso se vea: si no, el total sorprende al compararlo con Odoo.
   */
  cuentas: string[];
}

export interface Rendimiento {
  filas: RendimientoPicker[];
  /** Operaciones con responsable que no se pudieron medir. Se muestran, no se esconden. */
  sinMedir: number;
  /** Operaciones sin responsable en Odoo: no se le pueden cargar a nadie. */
  sinResponsable: number;
  /** Operaciones de tandas «no validadas a tiempo» (abiertas más que el tope): suman en los totales,
   *  pero no en el reloj ni en los ritmos. Ver `tandasDeTrabajo.ts`. */
  fueraDeTope: number;
}

interface Acum {
  name: string;
  /** Las cuentas de Odoo que aportaron a esta persona. Van a la fila para poder mostrarlas. */
  cuentas: Set<string>;
  ops: number; units: number; lines: number;
  opsMedidas: number; unitsMedidas: number; lineasMedidas: number;
  /** Las unidades como la hoja, en total y sobre lo medido. `conPacks` dice si llegaron: sin
   *  ellas la fila tiene que quedar exactamente como antes, sin un cero que parezca un dato. */
  conPacks: boolean; unitsHoja: number; unitsHojaMedidas: number; unitsTodos: number;
  /** Las operaciones medidas, para sacar el tiempo POR TANDA al cerrar. No se suman minutos acá:
   *  tres pedidos de la misma tanda son un solo lapso de trabajo. Ver `tandasDeTrabajo.ts`. */
  medidas: OperacionConTanda[];
  via: Partial<Record<Via, number>>;
  /** Alguna de sus operaciones se anotó como apoyo. */
  apoyo: boolean;
  /** Las tandas suyas que pasaron el tope: «no validadas a tiempo». */
  noValidadas: Set<string>;
}

/** Un decimal: con repartos, una persona puede llevarse media operación. */
const unDecimal = (n: number) => Math.round(n * 10) / 10;

/**
 * Las filas por PERSONA, con los totales sobre todo y los ritmos sobre lo medido.
 *
 * `canonicos` traduce la cuenta de Odoo a la persona («Pickers 15» → «Cristobal Labra»). Sin
 * él se agrupa por cuenta, que es lo que había: una persona que usó dos pistolas en el período
 * salía en DOS filas con el mismo nombre en pantalla, porque el nombre se traducía recién al
 * dibujar. Dos filas de la misma persona no se pueden comparar con nada, y su ritmo real no
 * está en ninguna de las dos.
 *
 * La fusión tiene que pasar ACÁ y no después: `avgSecondsPerLine` y `cph` se calculan sobre las
 * líneas y unidades de lo MEDIDO, que no se publican en la fila. Juntando dos filas ya hechas
 * habría que promediar dos promedios, que da un número que no es el de nadie.
 */
export function rendimientoPorPicker(
  operaciones: OperacionCruda[],
  canonicos?: Readonly<Record<string, string>>,
): Rendimiento {
  // La clave es la persona cuando se la conoce, y la cuenta cuando no. Es texto y no el id de
  // Odoo justamente para que dos ids que son la misma persona caigan en la misma fila.
  const porUsuario = new Map<string, Acum>();
  let sinMedir = 0;
  let sinResponsable = 0;
  let fueraDeTope = 0;
  // El lapso de cada tanda se mide sobre TODAS sus operaciones antes de recorrerlas: si pasa el tope
  // se sabe recién mirando la tanda entera, no un pedido. Ver `tandasDeTrabajo.ts`.
  const lapsos = lapsosDeTandas(operaciones);
  const nombreDe = unSoloNombre(operaciones.flatMap(o => (o.persona?.trim() ? [o.persona.trim()] : [])), Object.values(canonicos ?? {}));

  // El índice se arma UNA vez: resolver el nombre recorriendo la tabla por cada operación sería
  // hacerlo unas 2.000 veces en un mes. Ver `nombreDeCuenta.ts`.
  const buscar = buscadorDeNombres(canonicos);

  for (const o of operaciones) {
    if (!o.userId || !o.userName) { sinResponsable++; continue; }

    // La traducción NO es un acceso exacto al objeto: Odoo devuelve «Control Interno» donde la
    // tabla dice «control interno», y con la comparación exacta esa cuenta quedaba como una
    // persona aparte, con su propia fila. Ver `nombreDeCuenta.ts`.
    // La persona del registro de olas, si vino atribuida; si no, el dueño actual de la cuenta.
    const persona = o.persona?.trim() || personaDeCuenta(buscar, o.userName);
    const w = o.peso ?? 1;
    // La misma persona escrita distinto —sin tilde, en minúsculas— es una sola fila. Ver `unSoloNombre.ts`.
    const k = claveDePersona(persona) || persona;
    let u = porUsuario.get(k);
    if (!u) {
      u = { name: nombreDe(persona), cuentas: new Set(), ops: 0, units: 0, lines: 0,
            opsMedidas: 0, unitsMedidas: 0, lineasMedidas: 0, medidas: [], via: {},
            conPacks: false, unitsHoja: 0, unitsHojaMedidas: 0, unitsTodos: 0, apoyo: false,
            noValidadas: new Set() };
      porUsuario.set(k, u);
    }
    u.cuentas.add(o.userName);
    if (o.apoyo) u.apoyo = true;
    if (o.via) u.via[o.via] = (u.via[o.via] ?? 0) + w;

    // Totales: cuentan SIEMPRE, se haya podido medir el tiempo o no.
    u.ops += w;
    u.units += o.units * w;
    u.lines += o.lines * w;
    if (typeof o.unitsHoja === 'number') {
      u.conPacks = true;
      u.unitsHoja += o.unitsHoja * w;
      u.unitsTodos += (o.unitsTodosLosPacks ?? o.unitsHoja) * w;
    }

    // `duracionMinutos` ya trunca los segundos, descarta los negativos y entiende el `false`
    // de Odoo. No hay techo POR OPERACIÓN: una operación larga es un dato y nunca sale de los
    // totales. El tope de 7 h es de la TANDA y solo saca su tiempo (ver abajo).
    const min = duracionMinutos(o.asignadoEn, o.validadoEn);
    // Con peso: un movimiento repartido entre dos llega dos veces y es UNA operación sin medir.
    if (min === null) { sinMedir += w; continue; }
    // Una tanda abierta más que el tope —«no validada a tiempo», decisión del 24/12/2026— suma sus
    // SKU y unidades arriba, pero su tiempo no entra al reloj ni al SKU por hora: de otro modo un
    // olvido de validar se lee como una persona lenta. Ver `tandasDeTrabajo.ts`.
    if (pasaElTope(o, lapsos)) {
      fueraDeTope += w;
      u.noValidadas.add((o.tanda ?? '').trim() || `${o.asignadoEn}`);
      continue;
    }
    u.opsMedidas += w;
    u.unitsMedidas += o.units * w;
    u.lineasMedidas += o.lines * w;
    if (typeof o.unitsHoja === 'number') u.unitsHojaMedidas += o.unitsHoja * w;
    // El tiempo NO se acumula acá. Se guarda la operación y al cerrar se mide por tanda: si se
    // sumara la duración de cada pedido, una tanda de tres se contaría tres veces.
    u.medidas.push({ tanda: o.tanda ?? null, asignadoEn: o.asignadoEn, validadoEn: o.validadoEn });
  }

  const filas = [...porUsuario.values()]
    .map((u): RendimientoPicker => {
      // El tiempo real de la persona: cada tanda una sola vez Y los lapsos que se pisan
      // unidos. Ver `tandasDeTrabajo.ts`, que es donde está medido el porqué de las dos cosas.
      const { minutos, minutosSumados, tandasSolapadas, tandas } = minutosTrabajados(u.medidas);
      return {
        name: u.name,
        cuentas: [...u.cuentas].sort(),
        ops: unDecimal(u.ops),
        opsMedidas: unDecimal(u.opsMedidas),
        tandas,
        tandasSolapadas,
        totalMinutesSumados: minutosSumados,
        units: Math.round(u.units),
        lineCount: Math.round(u.lines),
        totalMinutes: minutos,
        avgMinutesPerOp: u.opsMedidas > 0 ? Math.round(minutos / u.opsMedidas) : 0,
        avgSecondsPerLine: u.lineasMedidas > 0
          ? Math.round((minutos * 60) / u.lineasMedidas) : 0,
        cph: minutos > 0 ? Math.round((u.unitsMedidas / minutos) * 60) : 0,
        // SKU por hora: la métrica con la que se ordena la tabla. Las mismas líneas MEDIDAS que
        // el tiempo por SKU, sobre el mismo reloj; es su inverso exacto, sin el redondeo a
        // segundos enteros que tendría sacarlo de `avgSecondsPerLine`.
        lph: minutos > 0 ? Math.round((u.lineasMedidas / minutos) * 60) : 0,
        // Las unidades como la hoja, solo si se pidieron. `cphHoja` es el `cph` que se puede
        // comparar entre personas: con las unidades de Odoo, quien pickea bebidas en pack se lleva
        // 24 por caja y quien pickea sueltos 1. Ver `unidadesComoLaHoja.ts`.
        ...(u.conPacks ? {
          unidadesHoja: Math.round(u.unitsHoja),
          unidadesTodosLosPacks: Math.round(u.unitsTodos),
          cphHoja: minutos > 0 ? Math.round((u.unitsHojaMedidas / minutos) * 60) : 0,
        } : {}),
        ...(u.apoyo ? { apoyo: true } : {}),
        ...(u.noValidadas.size ? { noValidadasATiempo: u.noValidadas.size } : {}),
        ...(Object.keys(u.via).length
          ? { atribucion: Object.fromEntries(Object.entries(u.via).map(([k, v]) => [k, unDecimal(v)])) }
          : {}),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return { filas, sinMedir: Math.round(sinMedir), sinResponsable, fueraDeTope: Math.round(fueraDeTope) };
}
