// A quién se le carga cada movimiento: a la persona que el REGISTRO DE OLAS dice que usó esa
// cuenta ese día. Puro y testeable.
//
// ── POR QUÉ NO ALCANZA CON LA TABLA DE CUENTAS ────────────────────────────────────────────────
//
// `picker_canonical_names` guarda UN dueño por cuenta: el de hoy. Cuando una pistola cambia de
// manos, el período entero pasa al dueño nuevo. Medido el 30/11/2026 contra la hoja PICKING de
// noviembre:
//
//     Pickers 1         → Marjorie Arriagada desde el 30/11 08:16 · la hoja dice Maria Camila
//                         Gonzalez en 41 filas de 12 días
//     Supervisor Web    → Francisca Marivil desde el 30/11 08:39 · la hoja: Fernanda Mardones
//     Pickers 12        → Marcela Ulloa desde el 19/11 · la hoja, del 02 al 05/11: Israel Bustos
//     Isaac Henriquez   → Matías Pereira desde el 19/11 · la hoja, el 02 y 04/11: Benjamín Lara
//
// Con la tabla sola, esa mañana Maria Camila Gonzalez desapareció de noviembre y su trabajo pasó
// a Marjorie, que recién empezaba. El registro de olas es el único lugar que guarda quién usó cada
// cuenta CADA DÍA: lo arma la Planilla al registrar y lo corrige a mano quien conoce el turno.
//
// ── EL ORDEN EN QUE SE BUSCA ──────────────────────────────────────────────────────────────────
//
//   0. anotado        lo anotado en Picking o en la Planilla para esa tienda y esa cuenta ese día.
//                     Va primero desde el 04/12/2026: es lo que alguien dijo que pasó, y lo único
//                     que hay HOY, antes de registrar. Ver `anotado.ts`. Salvo cuando el registro
//                     REPARTE la tienda entre personas distintas: ahí manda su fila de la sección
//                     (ver `olasParteLaTienda`). Desde el 11/12/2026 se busca primero lo anotado
//                     para la TANDA del movimiento (`planilla/nombrePorTanda.ts`), y ese sí manda
//                     aunque la hoja reparta: dice justo de qué movimiento se habla.
//   1. registro       la fila del día con la misma cuenta, tienda y sección
//   2. misma cuenta   no calzó la tienda o la sección —un Agregado no tiene fila—, pero ese día
//                     una sola persona usó esa cuenta
//   3. repartido      varias personas con esa cuenta ese día, sin forma de saber cuál: partes
//                     iguales. Es el caso de congelados, con la cuenta Mario Patiño
//   4. día vecino     la cuenta no figura ese día, sí el día registrado anterior o el siguiente,
//                     y con la misma persona
//   5. cuenta         sin registro —hoy, que todavía no se registra—: el dueño actual
//
// ── UNA CUENTA CON UNA PERSONA EN CADA LADO ───────────────────────────────────────────────────
//
// «Misma cuenta», «repartido» y «día vecino» suponen que las filas de la cuenta hablan de quien
// hizo el movimiento. No es así cuando Ajustes dice que ese día la cuenta la usa una persona en
// Seco y OTRA en Congelados (`ajustes/duenosPorSeccion.ts`): ahí solo cuentan las filas del mismo
// lado del movimiento. Pasó del 21 al 24/12/2026 con «Movimiento interno»: Josué armó Seco y Joe
// Congelados, olas registró solo las filas de Seco, y por «misma cuenta» lo de Congelados quedó a
// nombre de Josué en el respaldo (corregido a mano el 26/12). Sin filas de su lado, el movimiento
// va al dueño de su sección (paso 5), que es lo que el coordinador eligió para ese día.
//
// ── CONGELADOS: LA MITAD DEL TRABAJO Y EL RELOJ COMPLETO ──────────────────────────────────────
//
// Las dos personas trabajan en paralelo todo el día (confirmado por el coordinador el 21/11). Cada
// una se lleva una parte del trabajo —`peso`— y el reloj completo de la cuenta: eso sale solo en
// `rendimientoPorPicker`, que mide el tiempo por persona sobre los lapsos de cada movimiento.
// Los días que las filas de CONGELADOS quedaron sin cuenta escrita (11 y 13/11) valen igual.

import { fechaChileDe, odooDateToISO } from '@/lib/fechaChile';
import { resolveStoreCode } from '../picking-utils';
import { normalizar } from '../planilla/parejasCelda';
import { tiendaDeCadaFila, type FilaHoja } from '../planilla/registroOlas';
import { seccionDePlanilla } from '../planilla/seccionDePlanilla';
import type { Especialidad } from './especialidad';
import { claveAnotado, type Anotado, type IndiceAnotado } from './anotado';

export type Via = 'anotado' | 'registro' | 'misma-cuenta' | 'repartido' | 'dia-vecino' | 'cuenta';

/** Las secciones que tiene la hoja PICKING y sirven para atribuir. */
export type SeccionRegistro = 'Comida' | 'Aseo' | 'Hogar' | 'Chocolates' | 'Congelados';

/** Una fila del registro, ya con su fecha, su tienda arrastrada y su sección leída. */
export interface FilaRegistro {
  /** ISO `YYYY-MM-DD`: el día del bloque. */
  fecha: string;
  /** El código de la tienda; vacío en Chocolates y Congelados, que son del día entero. */
  tienda: string;
  seccion: SeccionRegistro | null;
  /** Columna F, tal como la escribe la hoja (`nombre_olas`). */
  persona: string;
  /** Columna S: la cuenta de Odoo. Puede venir vacía en las filas llenadas a mano. */
  cuenta: string;
}

/** La sección de una fila de la hoja. La hoja la escribe con mayúsculas variables («ASEO », «hogar»). */
export function seccionDeHoja(texto: string): SeccionRegistro | null {
  const s = normalizar(texto);
  if (s.startsWith('COMIDA')) return 'Comida';
  if (s.startsWith('ASEO')) return 'Aseo';
  if (s.startsWith('HOGAR')) return 'Hogar';
  if (s.startsWith('CHOCOLATE')) return 'Chocolates';
  if (s.startsWith('CONGELAD')) return 'Congelados';
  return null;   // Falabella Full y cualquier fila que no es de picking
}

/**
 * De las filas crudas de la hoja (con su fecha) a filas de registro.
 *
 * La tienda se arrastra POR DÍA con `tiendaDeCadaFila`, la misma regla con que se escribe: la hoja
 * pone el código solo en la primera fila de cada tienda. Se descartan las filas sin persona.
 */
export function filasDeRegistro(filas: ReadonlyArray<FilaHoja & { fecha: string }>): FilaRegistro[] {
  const porDia = new Map<string, Array<FilaHoja & { fecha: string }>>();
  for (const f of filas) {
    if (!f.fecha) continue;
    const d = porDia.get(f.fecha) ?? [];
    d.push(f);
    porDia.set(f.fecha, d);
  }
  const out: FilaRegistro[] = [];
  for (const [fecha, delDia] of porDia) {
    const tiendas = tiendaDeCadaFila(delDia);
    for (const f of delDia) {
      const persona = f.pistolero.trim();
      if (!persona) continue;
      out.push({
        fecha,
        tienda: tiendas.get(f.fila) ?? '',
        seccion: seccionDeHoja(f.seccion),
        persona,
        cuenta: f.usuario.trim(),
      });
    }
  }
  return out;
}

export interface IndiceRegistro {
  /** `fecha|CUENTA` → las filas de ese día con esa cuenta. */
  porDiaCuenta: Map<string, FilaRegistro[]>;
  /** Las personas de CONGELADOS de cada día cuya fila quedó sin cuenta escrita. */
  congeladosSinCuenta: Map<string, string[]>;
  /** Las cuentas COMPARTIDAS de congelados: las que algún día tienen dos o más personas en sus
   *  filas (Mario Patiño). Solo a ellas se les aplican las filas sin cuenta: Christian Flores
   *  apoya con su propia cuenta, y un día en que no quedó escrito no es de Joe y Haisemberg. */
  cuentasCompartidas: Set<string>;
  /** Los días que tienen bloque en la hoja, ordenados. */
  dias: string[];
}

const clave = (fecha: string, cuenta: string) => `${fecha}|${normalizar(cuenta)}`;
const distintas = (xs: string[]) => {
  const vistas = new Map<string, string>();
  for (const x of xs) if (!vistas.has(normalizar(x))) vistas.set(normalizar(x), x);
  return [...vistas.values()];
};

export function indiceRegistro(filas: readonly FilaRegistro[]): IndiceRegistro {
  const porDiaCuenta = new Map<string, FilaRegistro[]>();
  const congeladosSinCuenta = new Map<string, string[]>();
  const dias = new Set<string>();
  const congPorDiaCuenta = new Map<string, Set<string>>();
  for (const f of filas) {
    dias.add(f.fecha);
    if (f.cuenta) {
      const k = clave(f.fecha, f.cuenta);
      const l = porDiaCuenta.get(k) ?? [];
      l.push(f);
      porDiaCuenta.set(k, l);
      if (f.seccion === 'Congelados') {
        const p = congPorDiaCuenta.get(k) ?? new Set<string>();
        p.add(normalizar(f.persona));
        congPorDiaCuenta.set(k, p);
      }
    } else if (f.seccion === 'Congelados') {
      congeladosSinCuenta.set(f.fecha, [...(congeladosSinCuenta.get(f.fecha) ?? []), f.persona]);
    }
  }
  const cuentasCompartidas = new Set<string>();
  for (const [k, personas] of congPorDiaCuenta) if (personas.size > 1) cuentasCompartidas.add(k.split('|')[1]);
  return { porDiaCuenta, congeladosSinCuenta, cuentasCompartidas, dias: [...dias].sort() };
}

/** Lo que hace falta saber de un movimiento para atribuirlo. */
export interface OpParaAtribuir {
  cuenta: string;
  /** El día del bloque donde se registró: el día PROGRAMADO de Chile. */
  dia: string;
  /** El día de validación, por si el bloque quedó ahí. Opcional. */
  diaValidado?: string;
  /** El código de la tienda, de `resolveStoreCode`. Vacío si no se pudo resolver. */
  cod?: string;
  seccion?: SeccionRegistro | null;
  /** La tanda de Odoo (`batch_id`), si pasó por una: lo anotado para ella manda. */
  tanda?: string | null;
}

/**
 * Lo anotado para el movimiento: el día programado y, si no, el de validación —el mismo respaldo
 * que usa el registro—. En cada día, primero lo anotado para SU tanda y después para la tarjeta.
 * Sin tienda resuelta no hay tarjeta que buscar.
 */
function buscarAnotado(op: OpParaAtribuir, anotados?: IndiceAnotado): { nota: Anotado; deTanda: boolean } | undefined {
  if (!anotados || !op.cod) return undefined;
  const dias = op.diaValidado && op.diaValidado !== op.dia ? [op.dia, op.diaValidado] : [op.dia];
  for (const dia of dias) {
    const deTanda = op.tanda ? anotados.get(claveAnotado(dia, op.cod, op.cuenta, op.tanda)) : undefined;
    if (deTanda) return { nota: deTanda, deTanda: true };
    const deTarjeta = anotados.get(claveAnotado(dia, op.cod, op.cuenta));
    if (deTarjeta) return { nota: deTarjeta, deTanda: false };
  }
  return undefined;
}

/**
 * ¿El registro de ese día reparte la tienda entre personas DISTINTAS con esa cuenta?
 *
 * Es la única forma que hay de decir «dos personas en la misma tienda con la misma cuenta»: la
 * tarjeta de Picking guarda UN nombre por tienda, cuenta y día (ver «EL LÍMITE» en `anotado.ts`),
 * y la hoja de olas tiene una fila por SECCIÓN. Pasó el 08/12/2026 en 66OSO: con la cuenta de
 * Jefferson Negrete, Javiera Gonzalez hizo Comida 2 y Demian Sierra Aseo 2.
 */
function olasParteLaTienda(op: OpParaAtribuir, dia: string, idx: IndiceRegistro): boolean {
  if (!op.cod) return false;
  const cod = normalizar(op.cod);
  const deLaTienda = (idx.porDiaCuenta.get(clave(dia, op.cuenta)) ?? [])
    .filter(f => f.tienda && normalizar(f.tienda) === cod);
  return distintas(deLaTienda.map(f => f.persona)).length > 1;
}

/** A quién va, con qué parte del movimiento y cómo se supo. Los pesos suman 1. */
export interface Atribucion {
  persona: string;
  peso: number;
  via: Via;
  /** Lo anotado era un apoyo de otra área. */
  apoyo?: boolean;
  /** Dónde, a qué hora y quién lo anotó. Solo con `via: 'anotado'`. */
  anotado?: { en: 'picking' | 'planilla'; hora: string | null; por: string | null };
  /** Con `via: 'anotado'`: la persona de la fila exacta de olas, SIN traducir, si la hay. La
   *  compara quien llama, ya con los nombres de la app: ver `olasDiceOtra`. */
  filaDeOlas?: string;
}

const repartir = (personas: string[], via: Via): Atribucion[] =>
  personas.map(persona => ({ persona, peso: 1 / personas.length, via }));

/**
 * ¿Ese día la cuenta tiene una persona en Seco y otra en Congelados? Lo sabe Ajustes, no la hoja:
 * ver «UNA CUENTA CON UNA PERSONA EN CADA LADO» en la cabecera.
 */
export type CuentaDividida = (cuenta: string, dia: string) => boolean;

/** ¿La fila es del mismo lado —Congelados o todo lo demás— que el movimiento? */
const delMismoLado = (f: FilaRegistro, op: OpParaAtribuir) =>
  (f.seccion === 'Congelados') === (op.seccion === 'Congelados');

/** Las personas que el registro da para esa cuenta ese día, y cómo. `null` si no figura. */
function delDia(op: OpParaAtribuir, dia: string, idx: IndiceRegistro, dividida?: CuentaDividida): Atribucion[] | null {
  const todas = idx.porDiaCuenta.get(clave(dia, op.cuenta)) ?? [];
  const filas = dividida?.(op.cuenta, dia) ? todas.filter(f => delMismoLado(f, op)) : todas;
  if (op.seccion === 'Congelados') {
    // Las filas de CONGELADOS con la cuenta. Las que quedaron sin cuenta escrita valen SOLO para la
    // cuenta compartida: si no, el apoyo de Christian Flores con su propia cuenta (Pickers 16) se
    // repartía entre Joe y Haisemberg los días que él no quedó escrito. Pasó: 186 productos.
    const deCong = distintas(filas.filter(f => f.seccion === 'Congelados').map(f => f.persona));
    const personas = deCong.length ? deCong
      : idx.cuentasCompartidas.has(normalizar(op.cuenta))
        ? distintas(idx.congeladosSinCuenta.get(dia) ?? []) : [];
    if (personas.length === 1) return [{ persona: personas[0], peso: 1, via: 'registro' }];
    if (personas.length > 1) return repartir(personas, 'repartido');
  }
  if (!filas.length) return null;

  if (op.seccion) {
    const cod = normalizar(op.cod ?? '');
    const exactas = distintas(filas
      .filter(f => f.seccion === op.seccion && (!f.tienda || normalizar(f.tienda) === cod))
      .map(f => f.persona));
    if (exactas.length === 1) return [{ persona: exactas[0], peso: 1, via: 'registro' }];
    if (exactas.length > 1) return repartir(exactas, 'repartido');
  }

  const personas = distintas(filas.map(f => f.persona));
  return personas.length === 1
    ? [{ persona: personas[0], peso: 1, via: 'misma-cuenta' }]
    : repartir(personas, 'repartido');
}

/**
 * A quién se le carga un movimiento. Ver el orden en la cabecera.
 *
 * `duenoActual` es la traducción de `picker_canonical_names`: se usa SOLO cuando el registro no
 * dice nada. Para un día posterior al último registrado —hoy— el dueño actual es justamente el
 * correcto, y por eso ahí no se mira el día vecino: la cuenta pudo cambiar de manos esta mañana.
 * Recibe también el movimiento (24/12/2026): desde el dueño por sección, quién arma una cuenta
 * depende de la sección y del día (ver `ajustes/duenosPorSeccion.ts`). `dividida` dice los días
 * en que una cuenta tiene una persona en cada lado; sin ella, todo sigue como antes.
 */
export function atribuir(
  op: OpParaAtribuir,
  idx: IndiceRegistro,
  duenoActual: (cuenta: string, op: OpParaAtribuir) => string,
  anotados?: IndiceAnotado,
  dividida?: CuentaDividida,
): Atribucion[] {
  // El día del registro que se usó: el programado y, si ahí no figura, el de validación.
  const enDia = delDia(op, op.dia, idx, dividida);
  const diaOlas = enDia ? op.dia : (op.diaValidado && op.diaValidado !== op.dia ? op.diaValidado : undefined);
  const directo = enDia ?? (diaOlas ? delDia(op, diaOlas, idx, dividida) : null);

  // Lo anotado manda. La fila de olas se devuelve igual, para que quien llama pueda decir si dice
  // otra persona: alguien pudo corregirla a mano en la hoja, y eso hay que poder verlo.
  const encontrada = buscarAnotado(op, anotados);
  if (encontrada) {
    const { nota, deTanda } = encontrada;
    const olas = directo?.length === 1 && directo[0].via === 'registro' ? directo[0].persona : undefined;
    // SALVO que la hoja reparta la tienda entre dos personas: la tarjeta no puede decir eso, y con
    // ella sola Estadísticas le cargaba a Javiera el Aseo 2 que hizo Demian (66OSO, 08/12/2026).
    // Si la hoja dice UNA persona para toda la tienda no reparte nada, y sigue mandando la tarjeta:
    // es la que pudo corregirse después de registrar. Lo anotado para la TANDA no tiene ese límite:
    // dice quién hizo justo este movimiento.
    if (!deTanda && olas && diaOlas && normalizar(olas) !== normalizar(nota.persona) && olasParteLaTienda(op, diaOlas, idx)) {
      return [{ persona: olas, peso: 1, via: 'registro' }];
    }
    return [{
      persona: nota.persona, peso: 1, via: 'anotado',
      ...(nota.apoyo ? { apoyo: true } : {}),
      anotado: { en: nota.en, hora: nota.hora, por: nota.por },
      ...(olas ? { filaDeOlas: olas } : {}),
    }];
  }
  if (directo) return directo;

  // Día vecino: el día registrado anterior y el siguiente. Si los dos tienen la cuenta, tienen que
  // decir las MISMAS personas; si dicen otras, la cuenta pudo cambiar de manos en el medio y no se
  // adivina. Una pareja —la de congelados— se reparte igual que en un día registrado.
  const ultimo = idx.dias[idx.dias.length - 1];
  if (ultimo && op.dia < ultimo) {
    const antes = [...idx.dias].reverse().find(d => d < op.dia);
    const despues = idx.dias.find(d => d > op.dia);
    // Con una persona en cada lado ese día, las filas del otro lado de los días vecinos tampoco valen.
    const partida = dividida?.(op.cuenta, op.dia) ?? false;
    const de = (d?: string) =>
      d ? distintas((idx.porDiaCuenta.get(clave(d, op.cuenta)) ?? [])
        .filter(f => !partida || delMismoLado(f, op)).map(f => f.persona)) : [];
    const a = de(antes), b = de(despues);
    const iguales = a.length === b.length && a.every(p => b.some(q => normalizar(q) === normalizar(p)));
    const personas = a.length && b.length ? (iguales ? a : []) : (a.length ? a : b);
    if (personas.length) return repartir(personas, 'dia-vecino');
  }
  return [{ persona: duenoActual(op.cuenta, op), peso: 1, via: 'cuenta' }];
}

/**
 * El nombre con que la app muestra a una persona del registro.
 *
 * La hoja escribe el `nombre_olas` («Bryan montesino») y la app muestra el `display_name`
 * («Bryan Montecinos»). Sin traducir, la misma persona saldría en dos filas: la de los días
 * registrados y la de hoy. Un nombre que la tabla ya no tiene —el dueño anterior de una cuenta—
 * se deja tal como lo escribe la hoja.
 */
export function traductorDeRegistro(
  tabla: ReadonlyArray<{ display_name?: string | null; nombre_olas?: string | null }>,
): (persona: string) => string {
  const m = new Map<string, string>();
  for (const t of tabla) {
    const d = (t.display_name ?? '').trim();
    if (!d) continue;
    m.set(normalizar(d), d);
    const o = (t.nombre_olas ?? '').trim();
    if (o) m.set(normalizar(o), d);
  }
  return (persona: string) => m.get(normalizar(persona)) ?? persona.trim();
}

/** Un movimiento de Odoo con lo que hace falta para atribuirlo, como lo trae `picking_stats_range`. */
export interface MovimientoAtribuible {
  cuenta: string;
  origin: string;
  /** `scheduled_date` naive UTC: el día del bloque donde la Planilla lo registra. */
  programado?: string | false | null;
  /** `date_done` naive UTC. */
  validado?: string | false | null;
  toLocation?: string;
  partner?: string;
  especialidad?: Especialidad;
  /** La tanda (`batch_id[1]`), si pasó por una. */
  tanda?: string | null;
}

const diaDe = (v?: string | false | null) =>
  typeof v === 'string' ? fechaChileDe(odooDateToISO(v) ?? '') : '';

/**
 * De la fila de Odoo a lo que busca `atribuir`.
 *
 * El día es el PROGRAMADO, que es el del bloque donde la Planilla lo muestra y lo registra (ver la
 * cabecera de `diasPendientes.ts`), y el de validación queda de respaldo. La sección de congelados
 * sale de la especialidad: `seccionDePlanilla` la deja afuera a propósito, porque en la Planilla
 * congelados no tiene celda, pero en la hoja sí tiene sus filas.
 */
export function opParaAtribuir(m: MovimientoAtribuible): OpParaAtribuir {
  return {
    cuenta: m.cuenta,
    dia: diaDe(m.programado) || diaDe(m.validado),
    diaValidado: diaDe(m.validado),
    cod: resolveStoreCode({ toLocation: m.toLocation, origin: m.origin, partner: m.partner }),
    seccion: m.especialidad === 'congelados' ? 'Congelados' : seccionDePlanilla(m.origin),
    ...(m.tanda ? { tanda: m.tanda } : {}),
  };
}

/** Cuánto entró por cada vía, en movimientos y unidades: el «de dónde sale» de la pantalla. */
export function resumenAtribucion(
  ops: ReadonlyArray<{ via?: Via; peso?: number; units: number }>,
): Partial<Record<Via, { movimientos: number; unidades: number }>> {
  const out: Partial<Record<Via, { movimientos: number; unidades: number }>> = {};
  for (const o of ops) {
    if (!o.via) continue;
    const w = o.peso ?? 1;
    const a = out[o.via] ?? { movimientos: 0, unidades: 0 };
    a.movimientos += w;
    a.unidades += o.units * w;
    out[o.via] = a;
  }
  for (const a of Object.values(out)) {
    a.movimientos = Math.round(a.movimientos * 10) / 10;
    a.unidades = Math.round(a.unidades);
  }
  return out;
}
