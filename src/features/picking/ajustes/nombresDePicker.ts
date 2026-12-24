// Las dos cosas que se pueden hacer con una pistola en Configuración, que NO son la misma:
// borrarle el nombre y quitarla de la lista. Módulo puro.
//
// ── POR QUÉ EXISTE ────────────────────────────────────────────────────────────────────────────
//
// La pantalla ofrece las dos y pide confirmación para cada una, con dos textos distintos:
//
//     editar el campo  →  «Cambiar nombre: "Control Interno" → "(sin nombre)". Lo verán todos.»
//     el botón ✕       →  «¿Eliminar el picker o pistola "Control Interno"? Desaparece para todos.»
//
// pero las dos terminaban en la MISMA línea —`delete next[key]`— y el servidor borraba la fila
// en cuanto el nombre llegaba vacío. O sea: el cuadro decía «(sin nombre)» y eliminaba la
// pistola. Pasó el 09/11/2026 a las 14:12 y 14:13 con «control interno» y «Sofia Sanchez»: las
// dos desaparecieron de Configuración y de Estadísticas, con sus operaciones.
//
// La pistola y la persona son dos cosas: la cuenta de Odoo existe aunque hoy no la use nadie, y
// el trabajo que hizo sigue estando en Odoo. Dejar la cuenta sin nombre es un estado normal
// —una pistola libre— y tiene que poder representarse.
//
// ── Y POR QUÉ SE LIMPIA TAMBIÉN `nombre_olas` ─────────────────────────────────────────────────
//
// `nombre_olas` es el nombre **tal como lo escribe la planilla del bono**, y es por persona, no
// por pistola. Si la persona se va y la pistola se reasigna, un `nombre_olas` viejo sobreviviendo
// al cambio escribiría el nombre del que se fue sobre el trabajo del que llegó — y el bono no
// avisa: el XLOOKUP encuentra el nombre, el SUMIFS no, y el bono queda en cero en silencio.
//
// Sin `nombre_olas` el registro de olas se SALTA esa fila y lo dice, que es lo correcto: un
// nombre que nadie confirmó no se adivina. Ver `planilla/registroOlas.ts`.
//
// ── Y POR QUÉ SE HEREDA EL DE LA PERSONA NUEVA (24/12/2026) ───────────────────────────────────
//
// Lo que no se puede arrastrar es el nombre del que SE FUE. El de la persona que LLEGA, si ya lo
// tiene en otra de sus cuentas, es el mismo texto que el bono ya cruza: no hay nada que adivinar. El
// 23/12/2026 «Movimiento interno» pasó a Joe Idrovo, quedó sin nombre de planilla y Configuración la
// marcó en ámbar, aunque Joe lo tenía en «Congelado 1» y el registro de olas igual lo encontraba
// (`nombresParaOlas` traduce por persona). Ver `nombreOlasDePersona`.

import { claveDeNombre } from './personasPicking';

/** Qué se le pide al servidor. El servidor NO lo deduce del nombre vacío: se le dice. */
export type AccionNombre = 'nombre' | 'quitar' | 'olas';

export interface CambioDeNombre {
  /** El mapa que queda en el cliente. Una pistola sin nombre sigue presente, con `''`. */
  names: Record<string, string>;
  /** Lo que se manda a `/api/picker-canonical-names`. */
  envio: { key: string; display_name: string; accion: AccionNombre };
}

/**
 * Ponerle —o quitarle— el nombre a una pistola. La pistola SIEMPRE queda.
 *
 * Un nombre en blanco no es una orden de borrar: es «esta pistola no la usa nadie». Es la
 * distinción que no existía y por la que borrar un nombre borraba la cuenta entera.
 */
export function guardarNombre(
  actuales: Readonly<Record<string, string>>,
  key: string,
  valor: string,
): CambioDeNombre {
  const nombre = valor.trim();
  return {
    names: { ...actuales, [key]: nombre },
    envio: { key, display_name: nombre, accion: 'nombre' },
  };
}

/** Quitar la pistola de la lista. Esto sí la borra, y solo se llega acá por el botón ✕. */
export function quitarPicker(
  actuales: Readonly<Record<string, string>>,
  key: string,
): CambioDeNombre {
  const names = { ...actuales };
  delete names[key];
  return { names, envio: { key, display_name: '', accion: 'quitar' } };
}

/**
 * Guardar el nombre con el que la persona aparece en la planilla del bono.
 *
 * ── POR QUÉ ES UN CAMPO APARTE Y NO EL MISMO ──────────────────────────────────────────────────
 *
 * Son dos nombres distintos y los dos tienen que existir:
 *
 *   `display_name`  el de la aplicación y la etiqueta impresa — lo elige el coordinador.
 *   `nombre_olas`   el de la hoja «Abastecimiento por Olas» — lo manda la lista de Mario.
 *
 * El registro de olas escribe la columna F con `nombre_olas`, y del otro lado `Bono Picking` cruza
 * por ese texto con un SUMIFS. Una letra de diferencia no da error: el XLOOKUP encuentra el
 * nombre, el SUMIFS no, y el bono queda en cero en silencio. Por eso no se deduce del
 * `display_name` — se escribe tal cual lo pide esa hoja.
 *
 * ── POR QUÉ HACÍA FALTA ESTA PANTALLA ─────────────────────────────────────────────────────────
 *
 * Hasta el 19/11/2026 `nombre_olas` solo se podía cargar por SQL. Matías Pereira y Marcela Ulloa
 * se agregaron en Configuración el 18/11 y el registro saltó sus filas los dos días siguientes:
 * en la aplicación se veían completos y en la hoja no salían. Cinco celdas a mano.
 */
export function guardarNombreOlas(
  actuales: Readonly<Record<string, string>>,
  key: string,
  valor: string,
): CambioDeNombre {
  // Se guarda sin espacios en los bordes, y eso NO alcanza para que el bono sume: cinco filas de
  // «Bono Picking» terminan en espacio. El texto exacto lo pone el registro al escribir, llevando
  // este nombre al de la fila del bono (ver `planilla/nombresDelBono.ts`). Sin eso, el recorte de
  // acá dejó a Pickers 5 sin sumar desde el 23/11/2026.
  const nombre = valor.trim();
  return {
    names: { ...actuales, [key]: nombre },
    envio: { key, display_name: nombre, accion: 'olas' },
  };
}

/**
 * ¿Esta pistola tiene persona pero no tiene nombre para la planilla del bono?
 *
 * Es el aviso de Configuración. Vacío NO es un error por sí solo: una pistola sin persona
 * —«Sin asignar»— tampoco necesita nombre de planilla, y marcarla sería ruido. Lo que hay que
 * ver es la combinación: alguien asignado cuyo trabajo la hoja no va a registrar.
 */
export function faltaNombreOlas(
  canonicalNames: Readonly<Record<string, string>>,
  nombresOlas: Readonly<Record<string, string>>,
  key: string,
): boolean {
  const persona = canonicalNames[key]?.trim();
  if (!persona || nombresOlas[key]?.trim()) return false;
  // El nombre es de la persona: si lo tiene en otra de sus cuentas, el registro de olas lo encuentra
  // igual (`nombresParaOlas` traduce por persona) y el aviso sería falso.
  const filas = Object.entries(canonicalNames).map(([k, display_name]) => ({ display_name, nombre_olas: nombresOlas[k] ?? null }));
  return nombreOlasDePersona(filas, persona) === null;
}

/**
 * El nombre de planilla que una persona ya tiene en alguna de sus cuentas, o `null`.
 *
 * Es el que hereda una cuenta cuando pasa a esa persona: el de la persona que llega, nunca el del
 * que se fue (ver la cabecera). Se devuelve tal cual, sin recortar: un espacio de más puede ser
 * justamente lo que la hoja del bono tiene escrito (ver `planilla/registroOlas.ts`).
 */
export function nombreOlasDePersona(
  filas: ReadonlyArray<{ display_name?: string | null; nombre_olas?: string | null }>,
  persona: string,
): string | null {
  const k = claveDeNombre(persona ?? '');
  if (!k) return null;
  for (const f of filas) {
    if (claveDeNombre(f.display_name ?? '') === k && (f.nombre_olas ?? '').trim()) return String(f.nombre_olas);
  }
  return null;
}

/**
 * Cómo se muestra una pistola: su nombre, y si no tiene, la cuenta.
 *
 * Que una pistola sin nombre se dibuje con el nombre de su cuenta es lo que hace que «sin
 * asignar» sea un estado visible en vez de una fila en blanco.
 */
export function nombreVisible(
  canonicalNames: Readonly<Record<string, string>>,
  key: string,
): string {
  return canonicalNames[key]?.trim() || key;
}

/** ¿Esta pistola existe pero no la usa nadie? */
export function sinAsignar(
  canonicalNames: Readonly<Record<string, string>>,
  key: string,
): boolean {
  return key in canonicalNames && !canonicalNames[key]?.trim();
}
