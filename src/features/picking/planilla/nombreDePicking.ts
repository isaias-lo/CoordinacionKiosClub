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

import { claveDeCuenta } from '../seguimiento/nombreDeCuenta';
import { claveDeNombre, nombreLimpio, personaDeEtiqueta, type Elegible } from '../ajustes/personasPicking';
import { parseClaveSesion, TIPO_NOMBRE } from '@/lib/sessionStateKeys';

/** Una fila de `picking_session_state`, como la devuelve `/api/picking-session-state`. */
export interface FilaNombreDePicking {
  state_key: string;
  picker_label: string | null;
  tipo?: string | null;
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
 * El nombre escrito en cada tarjeta del día.
 *
 * Solo el `tipo` del nombre: la misma tabla guarda el batch, el peso total y el progreso de Odoo,
 * y ninguno de esos es un nombre.
 */
export function etiquetasPorTarjeta(filas: readonly FilaNombreDePicking[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of filas) {
    const { stateKey, tipo } = parseClaveSesion(f);
    if (tipo !== TIPO_NOMBRE) continue;
    const etiqueta = (f.picker_label ?? '').trim();
    const corte = stateKey.indexOf('__');
    if (!etiqueta || corte <= 0) continue;
    out.set(claveDeTarjeta(stateKey.slice(0, corte), stateKey.slice(corte + 2)), etiqueta);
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
  desdePicking?: boolean;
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
  etiquetas: ReadonlyMap<string, string>,
  lista: readonly Elegible[],
): T[] {
  return movs.map(m => {
    const corregido = m.pickerOdoo !== undefined;
    const etiqueta = !corregido && m.cuenta ? etiquetas.get(claveDeTarjeta(m.cod, m.cuenta)) : undefined;
    const quien = etiqueta ? quienDiceLaEtiqueta(etiqueta, lista) : null;
    // Si la etiqueta dice lo mismo que ya se muestra —el dueño escribió su propio nombre—, no hay
    // nada que marcar: «elegido en Picking» al lado del dueño solo agregaría ruido.
    if (quien && claveDeNombre(quien.persona) !== claveDeNombre(m.picker)) {
      return { ...m, picker: quien.persona, apoyo: quien.apoyo, desdePicking: true };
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
