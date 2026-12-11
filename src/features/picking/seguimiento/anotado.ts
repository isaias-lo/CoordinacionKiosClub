// Lo anotado en Picking o en la Planilla: quién hizo cada tienda con cada cuenta, cada día. Módulo
// puro: entran las tarjetas de `picking_session_state` y la lista de personas, sale un índice.
//
// ── POR QUÉ ESTADÍSTICAS LO LEE PRIMERO ───────────────────────────────────────────────────────
//
// Pedido del coordinador, 04/12/2026: que cada pedido cuente para quien lo hizo según lo anotado,
// no según la cuenta. El caso: Geraldine Guerra, apoyo de Web, usando la cuenta «Control Interno»,
// cuyo dueño es Martin Villarroel. Hasta acá Estadísticas sabía quién usó cada cuenta solo por el
// registro de olas (`atribucion.ts`), y eso deja tres huecos:
//
//   - HOY, antes de registrar, todo lo de la cuenta se le cargaba al dueño;
//   - un agregado, que no tiene fila en olas, se repartía entre quienes usaron la cuenta ese día;
//   - lo corregido en la Planilla después de registrar no llegaba hasta registrar de nuevo.
//
// La tarjeta tienda + cuenta + día es la misma que leen y escriben Picking (la etiqueta y Bodega)
// y la Planilla desde el #847 y el #849: es lo que alguien dijo que pasó. Por eso va primero, y la
// fila de olas queda de control —si dice otra persona, se marca para revisarlo—.
//
// ── EL LÍMITE ─────────────────────────────────────────────────────────────────────────────────
//
// Una tarjeta por tienda + cuenta + día: todas las secciones de una tienda hechas con la misma
// cuenta van a la misma persona. En noviembre de 2026 nunca hubo dos personas en la misma tienda
// con la misma cuenta (1.123 casos, 404 con dos secciones o más). En diciembre sí: el 08/12 en
// 66OSO, Javiera Gonzalez (Comida 2) y Demian Sierra (Aseo 2) con la cuenta de Jefferson Negrete.
// Para ese caso manda la hoja de olas, que tiene una fila por sección: ver `olasParteLaTienda` en
// `atribucion.ts`.
//
// Desde el 11/12/2026 el límite se corre a la TANDA: cuando la cuenta tuvo dos o más tandas en la
// tienda, cada una guarda su propio nombre (`planilla/nombrePorTanda.ts`), y el índice lo trae con
// su propia llave. En 65POF el 10/12, Demian Sierra en la tanda 73961 (Aseo 2) y Javiera Gonzalez en
// la 73940 (Hogar 1).

import { claveDeTanda, claveDeTarjeta, etiquetasPorTarjeta, quienDiceLaEtiqueta, type FilaNombreDePicking }
  from '../planilla/nombreDePicking';
import { normalizar } from '../planilla/parejasCelda';
import type { Elegible } from '../ajustes/personasPicking';

/** Quién se anotó para una tienda y una cuenta un día, y dónde, a qué hora y quién lo anotó. */
export interface Anotado {
  persona: string;
  apoyo: boolean;
  en: 'picking' | 'planilla';
  /** `HH:MM` de Chile, o `null` si la fila no la trae. */
  hora: string | null;
  por: string | null;
}

/** `fecha|TIENDA__cuenta` (y `fecha|TIENDA__cuenta|tanda`) → lo anotado. Ver `claveAnotado`. */
export type IndiceAnotado = ReadonlyMap<string, Anotado>;

/**
 * La llave del índice: el día y la misma llave de tarjeta que usan Picking y la Planilla; con
 * `tanda`, la de esa tanda de la tarjeta.
 */
export function claveAnotado(fecha: string, cod: string, cuenta: string, tanda?: string | null): string {
  return `${fecha}|${tanda ? claveDeTanda(cod, cuenta, tanda) : claveDeTarjeta(cod, cuenta)}`;
}

/**
 * El índice de lo anotado, de las filas de `picking_session_state` de un período.
 *
 * Se agrupa por día y cada día pasa por `etiquetasPorTarjeta`, la misma función con que la Planilla
 * lee el suyo: solo las tarjetas de nombre, con su traza. La etiqueta se vuelve persona con
 * `quienDiceLaEtiqueta`, igual que en la Planilla: el nombre de la lista si está, y si no lo escrito,
 * limpio. Una etiqueta que no dice ningún nombre («(APOYO)» solo) no se anota.
 */
export function indiceAnotado(
  filas: ReadonlyArray<FilaNombreDePicking & { date: string }>,
  lista: readonly Elegible[],
): Map<string, Anotado> {
  const porDia = new Map<string, FilaNombreDePicking[]>();
  for (const f of filas) {
    if (!f.date) continue;
    const xs = porDia.get(f.date);
    if (xs) xs.push(f); else porDia.set(f.date, [f]);
  }
  const out = new Map<string, Anotado>();
  for (const [fecha, delDia] of porDia) {
    for (const [clave, t] of etiquetasPorTarjeta(delDia)) {
      const quien = quienDiceLaEtiqueta(t.etiqueta, lista);
      if (!quien) continue;
      out.set(`${fecha}|${clave}`, {
        persona: quien.persona, apoyo: quien.apoyo, en: t.eleccion.en, hora: t.eleccion.hora, por: t.eleccion.por,
      });
    }
  }
  return out;
}

/**
 * ¿La fila de olas dice otra persona que lo anotado? Devuelve esa otra persona, ya con el nombre de
 * la app, o `undefined` si dicen lo mismo.
 *
 * La comparación va DESPUÉS de traducir: la hoja escribe el `nombre_olas` («Bryan montesino») y la
 * app el de Ajustes («Bryan Montecinos»), y sin traducir la misma persona saldría marcada.
 */
export function olasDiceOtra(
  persona: string,
  filaDeOlas: string | undefined,
  traducir: (p: string) => string,
): string | undefined {
  if (!filaDeOlas?.trim()) return undefined;
  const otra = traducir(filaDeOlas);
  return normalizar(otra) === normalizar(persona) ? undefined : otra;
}
