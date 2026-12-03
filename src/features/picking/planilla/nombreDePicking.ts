// El nombre que se eligió en Picking, puesto en la Planilla. Módulo puro: sin red ni UI.
//
// ── DE DÓNDE SALE ─────────────────────────────────────────────────────────────────────────────
//
// Picking guarda el nombre de cada tarjeta en `picking_session_state`: una fila por día y tarjeta,
// con `tipo='P'` y la clave pelada (ver `lib/sessionStateKeys.ts`). La clave de una tarjeta de Odoo
// la arma `allGroups` en `PickingScreen.tsx`:
//
//     stateKey: `${cod}__${(op.responsible || 'Sin asignar').toLowerCase().trim()}`
//
// O sea, tienda + cuenta. Es la misma llave que la Planilla tiene en cada movimiento (`cod` y
// `cuenta`), así que el cruce es directo y no hay que adivinar nada.
//
// ── QUÉ MANDA SOBRE QUÉ ───────────────────────────────────────────────────────────────────────
//
//     corrección en la Planilla  >  nombre elegido en Picking  >  dueño de la cuenta
//
// La corrección va por movimiento y la escribe el coordinador mirando la hoja: es lo último que se
// decidió. El nombre de Picking va por tienda y cuenta, y lo pone quien armó la tarjeta. El dueño
// es solo la suposición de que la pistola la usó quien la tiene asignada — lo que hasta ahora se
// mostraba siempre, aunque la etiqueta del pallet dijera otra persona.
//
// ── UN NOMBRE QUE NO ESTÁ EN LA LISTA SE MUESTRA IGUAL ────────────────────────────────────────
//
// Antes del selector (#846) el nombre se escribía libre. Medido sobre noviembre de 2026: de 48
// nombres escritos en tarjetas de cuentas de Odoo, 32 son de personas que no están en ninguna lista
// —Valeria Vergara nueve veces, Johan Cáceres, Claudia González, Benjamín Leiva— y no son errores:
// son quienes de verdad usaron esa pistola. Esconderlos y mostrar al dueño sería volver a lo de
// antes. Se muestran limpios («VALERIA VERGARA» → «Valeria Vergara») y la hoja de olas no los
// registra mientras no estén en «Pickers y apoyos»: ahí el servidor no sabe con qué nombre
// escribirlos, y lo avisa (ver `registroOlas.ts`).
//
// No se intenta corregir la ortografía. «FRANCISCA MARAVIL» no se lee como la dueña, Francisca
// Marivil: una regla que acercara nombres parecidos le pondría el trabajo a alguien en silencio
// el día que dos personas se llamen parecido, y eso es peor que un aviso.
//
// ── Y AL REVÉS: LA PLANILLA TAMBIÉN LO ESCRIBE (paso 3c, mockup aprobado el 02/12, fila 4) ─────
//
// Desde la Planilla se elige a la persona y se guarda el MISMO dato: la fila de la tarjeta, con la
// misma llave. Por eso es un solo nombre en los dos lados. Para que cada lado pueda decir de dónde
// salió («Cambiado en la Planilla a las 12:41»), la fila guarda quién lo cambió y desde dónde
// (`cambiado_por`, `origen`: sql/2026-12-02_nombre_quien_y_donde.sql). Mientras esas columnas no
// existan, todo sigue funcionando sin la traza: ver `faltaTrazaDelNombre`.

import { claveDeCuenta } from '../seguimiento/nombreDeCuenta';
import { claveDeNombre, claveSinMarcas, nombreLimpio, personaDeEtiqueta, type Elegible } from '../ajustes/personasPicking';
import { parseClaveSesion, TIPO_NOMBRE } from '@/lib/sessionStateKeys';
import { fmtHoraChile } from '@/lib/fechaChile';

/** Una fila de `picking_session_state`, como la devuelve `/api/picking-session-state`. */
export interface FilaNombreDePicking {
  state_key: string;
  picker_label: string | null;
  tipo?: string | null;
  updated_at?: string | null;
  /** Desde dónde se cambió: 'picking' o 'planilla'. Nulo en lo anterior al paso 3c. */
  origen?: string | null;
  cambiado_por?: string | null;
}

/** Desde dónde se eligió el nombre de una tarjeta. */
export type OrigenDelNombre = 'picking' | 'planilla';

/** Cómo llegó el nombre de una celda: dónde se eligió, a qué hora y quién. */
export interface EleccionDelNombre {
  en: OrigenDelNombre;
  /** `HH:MM` de Chile, o `null` si la fila no la trae. */
  hora: string | null;
  por: string | null;
}

/** El nombre de una tarjeta ese día, con su traza. */
export interface TarjetaDelDia {
  etiqueta: string;
  eleccion: EleccionDelNombre;
}

/**
 * La llave de una tarjeta de Picking: tienda y cuenta.
 *
 * Las dos partes se normalizan aunque Picking ya las guarde así: la cuenta con la misma regla que
 * usa todo el resto (`claveDeCuenta`), y la tienda en mayúsculas, que es como está el catálogo.
 */
export function claveDeTarjeta(cod: string, cuenta: string): string {
  return `${cod.trim().toUpperCase()}__${claveDeCuenta(cuenta)}`;
}

/**
 * El nombre escrito en cada tarjeta del día, con dónde, cuándo y quién lo eligió.
 *
 * Solo el `tipo` del nombre: la misma tabla guarda el batch, el peso total y el progreso de Odoo,
 * y ninguno de esos es un nombre.
 *
 * Una fila sin `origen` se cuenta como de Picking: hasta el paso 3c era el único que escribía el
 * nombre, así que todas las anteriores lo son.
 */
export function etiquetasPorTarjeta(filas: readonly FilaNombreDePicking[]): Map<string, TarjetaDelDia> {
  const out = new Map<string, TarjetaDelDia>();
  for (const f of filas) {
    const { stateKey, tipo } = parseClaveSesion(f);
    if (tipo !== TIPO_NOMBRE) continue;
    const etiqueta = (f.picker_label ?? '').trim();
    const corte = stateKey.indexOf('__');
    if (!etiqueta || corte <= 0) continue;
    out.set(claveDeTarjeta(stateKey.slice(0, corte), stateKey.slice(corte + 2)), {
      etiqueta,
      eleccion: {
        en: origenDelNombre(f.origen) ?? 'picking',
        hora: horaDelCambio(f.updated_at),
        por: (f.cambiado_por ?? '').trim() || null,
      },
    });
  }
  return out;
}

/** Quién dice una etiqueta de Picking. */
export interface QuienDiceLaEtiqueta {
  /** El nombre para mostrar y registrar: el de la lista, o lo escrito, limpio. Sin «(Apoyo)». */
  persona: string;
  apoyo: boolean;
  /** Si está en «Pickers y apoyos». Uno que no está se muestra, pero olas no lo registra. */
  enLista: boolean;
}

/**
 * La persona de una etiqueta.
 *
 * Primero la lista: lo que eligió el selector y lo escrito a mano antes de que existiera dan la
 * misma clave (ver `personaDeEtiqueta`). Si no está, lo escrito, limpio; y si lo escrito decía
 * «apoyo», es un apoyo aunque todavía no esté cargado. `null` si no queda ningún nombre: una
 * etiqueta que solo dice «(APOYO)» no dice quién.
 */
export function quienDiceLaEtiqueta(etiqueta: string, lista: readonly Elegible[]): QuienDiceLaEtiqueta | null {
  const deLista = personaDeEtiqueta(etiqueta, lista);
  if (deLista) return { persona: deLista.nombre, apoyo: deLista.apoyo, enLista: true };
  const persona = comoNombre(etiqueta);
  if (!persona) return null;
  return { persona, apoyo: diceApoyo(etiqueta), enLista: false };
}

/** Lo mínimo de un movimiento o de un extra para ponerle el nombre de Picking. */
export interface ConNombre {
  cod: string;
  /** La cuenta de Odoo, cruda. Una línea agregada a mano no tiene, y entonces no hay tarjeta. */
  cuenta?: string;
  picker: string;
  /** Lo pone `conCorrecciones` (y `extrasConCorrecciones`) SOLO cuando se corrigió el nombre. */
  pickerOdoo?: string;
  apoyo?: boolean;
  /** El nombre salió de la tarjeta (elegido en Picking o en la Planilla), no del dueño. */
  elegido?: EleccionDelNombre;
}

/**
 * Los movimientos con el nombre de Picking donde corresponde.
 *
 * Se aplica DESPUÉS de las correcciones de la Planilla y respeta lo que ellas decidieron: un
 * movimiento con `pickerOdoo` es uno cuyo nombre corrigió el coordinador, y ese no se toca. El
 * resto toma el nombre de su tarjeta, si la tarjeta tiene uno distinto del que ya muestra.
 *
 * `apoyo` sale de la lista para cualquier nombre —también para uno corregido—, así la marca no
 * depende de por dónde llegó el nombre.
 */
export function conNombresDePicking<T extends ConNombre>(
  movs: readonly T[],
  tarjetas: ReadonlyMap<string, TarjetaDelDia>,
  lista: readonly Elegible[],
): T[] {
  return movs.map(m => {
    const corregido = m.pickerOdoo !== undefined;
    const tarjeta = !corregido && m.cuenta ? tarjetas.get(claveDeTarjeta(m.cod, m.cuenta)) : undefined;
    const quien = tarjeta ? quienDiceLaEtiqueta(tarjeta.etiqueta, lista) : null;
    // Si la etiqueta dice lo mismo que ya se muestra —el dueño escribió su propio nombre—, no hay
    // nada que marcar: «elegido en Picking» al lado del dueño solo agregaría ruido.
    if (quien && claveDeNombre(quien.persona) !== claveDeNombre(m.picker)) {
      return { ...m, picker: quien.persona, apoyo: quien.apoyo, elegido: tarjeta?.eleccion };
    }
    const apoyo = !!m.picker.trim() && personaDeEtiqueta(m.picker, lista)?.apoyo === true;
    return apoyo ? { ...m, apoyo: true } : m;
  });
}

/** Lo escrito, limpio y con mayúscula inicial aunque se haya escrito todo en minúscula. */
function comoNombre(texto: string): string {
  const limpio = nombreLimpio(texto).trim();
  return limpio === limpio.toLowerCase()
    ? limpio.replace(/(^|\s)\p{L}/gu, letra => letra.toUpperCase())
    : limpio;
}

/** Si lo escrito a mano dice «apoyo» como palabra suelta: «BENJAMIN LEIVA (APOYO)». */
function diceApoyo(texto: string): boolean {
  return claveDeNombre((texto ?? '').replace(/[()[\]{}.,;:/\\_-]+/g, ' ')).split(' ').includes('apoyo');
}

// ── LA TRAZA: DESDE DÓNDE, A QUÉ HORA Y QUIÉN ────────────────────────────────────────────────

/** Desde dónde se cambió el nombre, si la fila lo dice. */
export function origenDelNombre(x: unknown): OrigenDelNombre | null {
  return x === 'picking' || x === 'planilla' ? x : null;
}

/**
 * ¿El error es porque `cambiado_por` u `origen` todavía no existen en la base? Así se puede guardar
 * y leer sin la traza si el código llega antes que el SQL. Es el mismo criterio que
 * `faltaFechaOrigen` (cargaEnCamion.ts): PostgREST dice «schema cache» al escribir y Postgres
 * «does not exist» al leer, y los dos nombran la columna.
 */
export function faltaTrazaDelNombre(mensaje: string | null | undefined): boolean {
  const m = String(mensaje ?? '');
  return /(cambiado_por|origen)/.test(m) && /(column|columna|schema cache|does not exist|no existe)/i.test(m);
}

/** `HH:MM` de Chile de un `updated_at`, o `null` si no hay. */
export function horaDelCambio(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const hora = fmtHoraChile(iso);
  return hora === '—' ? null : hora;
}

/** Lo que dice la Planilla debajo del nombre: «elegido en Picking a las 12:41». */
export function textoElegido(e: EleccionDelNombre): string {
  return `elegido en ${e.en === 'planilla' ? 'la Planilla' : 'Picking'}${e.hora ? ` a las ${e.hora}` : ''}`;
}

/**
 * Lo que dice la tarjeta de Picking cuando su nombre se cambió en la Planilla. `null` si lo cambió
 * Picking mismo o no se sabe: ahí no hay nada que avisar, es el nombre que alguien eligió ahí.
 */
export function notaDeTarjeta(fila: Pick<FilaNombreDePicking, 'origen' | 'updated_at'> | undefined): string | null {
  if (!fila || origenDelNombre(fila.origen) !== 'planilla') return null;
  const hora = horaDelCambio(fila.updated_at);
  return hora ? `Cambiado en la Planilla a las ${hora}` : 'Cambiado en la Planilla';
}

// ── EL CAMBIO DESDE LA PLANILLA ──────────────────────────────────────────────────────────────

/** Lo que manda la Planilla para cambiar quién usó una cuenta en una tienda un día. */
export interface CambioDeNombre {
  fecha: string;
  cod: string;
  cuenta: string;
  /** Lo que va a decir la etiqueta: «Manuel Castillo (Apoyo)». */
  etiqueta: string;
}

const LARGO_MAXIMO = 80;

/** ¿Se puede guardar? El motivo va en palabras, para mostrarlo tal cual. */
export function validarCambioDeNombre(x: unknown): { ok: true; cambio: CambioDeNombre } | { ok: false; motivo: string } {
  const o = (x ?? {}) as Record<string, unknown>;
  const fecha = String(o.fecha ?? '').trim();
  const cod = String(o.cod ?? '').trim().toUpperCase();
  const cuenta = String(o.cuenta ?? '').trim();
  const etiqueta = String(o.etiqueta ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, motivo: 'La fecha no es válida.' };
  if (!cod || cod.length > 12) return { ok: false, motivo: 'Falta la tienda.' };
  if (!cuenta || cuenta.length > LARGO_MAXIMO) return { ok: false, motivo: 'Falta la cuenta de Odoo.' };
  if (etiqueta.length > LARGO_MAXIMO) return { ok: false, motivo: 'El nombre es demasiado largo.' };
  // «(Apoyo)» solo no dice quién: lo mismo que `quienDiceLaEtiqueta` rechaza al leer.
  if (!claveSinMarcas(etiqueta)) return { ok: false, motivo: 'Hay que elegir quién lo hizo.' };
  return { ok: true, cambio: { fecha, cod, cuenta, etiqueta } };
}

/**
 * En qué otras tiendas usó esta cuenta cada persona ese día, para la pista del cuadro («hoy con
 * esta cuenta también en 59EGN y 76PAN»). Sale de los movimientos YA resueltos —el nombre de la
 * tarjeta o el dueño—, así el dueño también aparece aunque nadie haya elegido nada en su tarjeta.
 * La llave es `claveDeNombre` de la persona.
 */
export function otrasTiendasPorPersona(
  movs: ReadonlyArray<{ cod: string; cuenta?: string; picker: string }>,
  cuenta: string,
  cod: string,
): Map<string, string[]> {
  const c = claveDeCuenta(cuenta);
  const aca = cod.trim().toUpperCase();
  const porPersona = new Map<string, Set<string>>();
  for (const m of movs) {
    if (!m.cuenta || claveDeCuenta(m.cuenta) !== c) continue;
    const suCod = m.cod.trim().toUpperCase();
    const clave = claveDeNombre(m.picker);
    if (suCod === aca || !clave) continue;
    const s = porPersona.get(clave) ?? new Set<string>();
    s.add(suCod);
    porPersona.set(clave, s);
  }
  return new Map([...porPersona].map(([k, s]) => [k, [...s].sort((a, b) => a.localeCompare(b))]));
}

/** «hoy con esta cuenta también en 59EGN y 76PAN». `null` si no estuvo en ninguna otra. */
export function textoOtrasTiendas(cods: readonly string[], tambien: boolean, esHoy: boolean): string | null {
  if (cods.length === 0) return null;
  const lista = cods.length === 1 ? cods[0] : `${cods.slice(0, -1).join(', ')} y ${cods[cods.length - 1]}`;
  return `${esHoy ? 'hoy' : 'ese día'} con esta cuenta${tambien ? ' también' : ''} en ${lista}`;
}
