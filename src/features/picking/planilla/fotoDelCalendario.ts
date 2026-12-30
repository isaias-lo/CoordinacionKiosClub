// La foto del calendario de un día, y qué lista usa la Planilla de un día pasado. Puro y testeable.
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// Los calendarios (`calendario_central`, `calendario_congelados`) son plantillas por día de la semana y guardan
// solo la vigente. La Planilla de un día pasado usaba la de HOY: el 18 y el 19/12 salieron vacíos porque desde el
// 27/12 el viernes y el sábado están en cero (lo arregló #973, sumando las tiendas que trabajaron), y para un día
// pasado de Congelados no había cómo decir qué tienda quedó «sin movimiento». Decisión del coordinador del
// 30/12/2026: guardar una foto de cada día (`sql/2026-12-30_calendario_dia.sql`).
//
// ── LA FOTO ES LA LISTA QUE ARMÓ PICKING ESE DÍA ──────────────────────────────────────────────
//
// La misma regla de `todayStores` en `PickingScreen`: el día de la semana SIN plegar el domingo —Picking usa
// `DAY_CODES` para los dos calendarios—, en el orden fal → costa → rm, y después las tiendas de adelanto que no
// estaban, en su orden. Si el calendario no tiene ese día, Picking no cambia nada (`if (!day) return`), y acá no
// hay foto de ese lado: mejor ninguna que una vacía que diga «ese día no había tiendas».
//
// ── CON FOTO, LA LISTA ES LA FOTO ─────────────────────────────────────────────────────────────
//
// Un día pasado con foto usa la lista de ese día tal cual, sin sumarle las que trabajaron: lo de una tienda que ese
// día no despachaba va a «Tiendas que hoy no despachan» y no a olas, igual que hoy (decisión del 22/11, reafirmada
// el 30/12; ver `extrasPlanilla.ts`). Sin foto —los días de antes de esto— sigue la regla de #973: la plantilla
// vigente más las tiendas con carga (`loDelDia.ts`).

import { codsDelDia, type CalendarioSemanal } from './codsDelDia';
import { diaDeCongelados } from './congeladosDelDia';

export interface FotoDelDia {
  seco: string[] | null;
  congelados: string[] | null;
}

const limpio = (c: unknown): string => String(c ?? '').trim().toUpperCase();

/** Un lado del día: el calendario en su orden y después los adelantos que no estaban. `null` sin ese día. */
function lado(cal: CalendarioSemanal | null | undefined, fecha: string, adelantos: readonly string[]): string[] | null {
  const clave = diaDeCongelados(fecha);
  const d = clave ? cal?.[clave] : undefined;
  if (!d) return null;
  const out: string[] = [];
  const vistos = new Set<string>();
  for (const c of [...(d.fal ?? []), ...(d.costa ?? []), ...(d.rm ?? []), ...adelantos]) {
    const cod = limpio(c);
    if (cod && !vistos.has(cod)) { vistos.add(cod); out.push(cod); }
  }
  return out;
}

/** La foto de `fecha`: lo mismo que Picking muestra ese día en Seco y en Congelados. */
export function fotoDelDia(
  central: CalendarioSemanal | null | undefined,
  congelados: CalendarioSemanal | null | undefined,
  adelantos: readonly string[],
  fecha: string,
): FotoDelDia {
  return { seco: lado(central, fecha, adelantos), congelados: lado(congelados, fecha, adelantos) };
}

/** La lista de la Planilla para un día pasado: la foto si la hay; si no, la plantilla vigente más las que trabajaron. */
export function listaDeDiaPasado(
  fotoSeco: readonly string[] | null | undefined,
  cal: CalendarioSemanal | null | undefined,
  fecha: string,
  carga: readonly string[],
): string[] {
  if (fotoSeco) return [...fotoSeco];
  return codsDelDia(cal, fecha, carga.map(cod => ({ cod })));
}
