// La ESPECIALIDAD de un movimiento: seco, chocolates o congelados.
//
// ── POR QUÉ SE MIDE Y NO SE DECLARA ───────────────────────────────────────────────────────────
//
// Mezclar las tres en un solo número hace injusticia en las dos direcciones. Medido del 1 al 16
// de noviembre de 2026:
//
//     Christian Flores · en SECO ........ 47 ops ·  40.721 u ·  56,1 h ·  726 u/h
//     Christian Flores · en CONGELADOS .. 29 ops ·   4.063 u ·  78,4 h ·   52 u/h
//     Christian Flores · todo junto .............................. 332 u/h
//
// Congelados es ~14 veces más lento por unidad: cámara, peso, guantes. Ese 332 no es ni una cosa
// ni la otra y lo hace parecer lento. Y Mario Patiño —los especialistas, que hacen congelados
// todos los días— da 56 u/h: o sea que Flores rinde prácticamente igual que ellos cuando cubre.
// Eso solo se ve comparando congelados contra congelados.
//
// **Y se mide en vez de declararse porque si fuera una etiqueta, alguien tendría que acordarse
// de mover a Flores cada vez que cubre.** No iba a pasar. Saliendo del trabajo, el día que cubre
// aparece y el día que no, no.
//
// ── EL TIEMPO SE PUEDE PARTIR, Y ESTÁ COMPROBADO ─────────────────────────────────────────────
//
// Una tanda podría mezclar categorías y entonces repartir sus horas sería inventar. No pasa:
// medido sobre las **2.294 tandas** del mes, **ninguna** mezcló especialidades. Las 2.294 son de
// una sola. Por eso filtrar por especialidad puede mostrar también las horas y el ritmo, no solo
// el volumen.
//
// ── DE DÓNDE SALE ─────────────────────────────────────────────────────────────────────────────
//
// Del `origin` de Odoo, que es el mismo texto del que ya salen la tienda y la sección en la
// planilla: «Abastecimiento Congelados 58TAM 01/10/2026». Se acepta «Apertura» en el medio y el
// singular «Chocolate», que la hoja también usa.
//
// Lo que no calza con ninguna categoría cae en `seco` A PROPÓSITO: los «Agregado», «Pack» y
// «Solicitud de tienda» son abastecimiento normal de seco con el origen escrito a mano, y son
// 179 movimientos del mes. Mandarlos a un cuarto grupo «otro» los sacaría de la vista de todos.
//
// ── LOS AGREGADOS DE CHOCOLATES VAN A CHOCOLATES (24/12/2026) ──────────────────────────────────
//
// Decisión del coordinador sobre la revisión de Estadísticas. Del 01/11 al 24/12 hubo unos 130
// movimientos de chocolates con el origen escrito a mano, que caían en Seco: «Agregado Chocolates»
// (62), «Agregado Merry Candy Box (Chocolates)» (20), «Agregado FC CHOCOLATES» (14), «Agregado
// Calendario Adviento (Chocolates)» (10), «Abastecimiento CANDYBOX Chocolates» (7) y los
// «Abastecimiento Extra Chocolates». La palabra cuenta solo si el origen empieza como agregado o
// abastecimiento: es el mismo criterio del prefijo de arriba, que deja en Seco una «Devolución de
// Congelados».
//
// ── Y LOS AGREGADOS DE CONGELADOS VAN A CONGELADOS (30/12/2026) ────────────────────────────────
//
// Pedido del coordinador al ver el respaldo del 30/12: dos «Agregado helado Congelados» (56PZA y 65POF), hechos por
// Joe y Haisemberg con sus cuentas de Congelados, salían en la pestaña Seco. La misma regla de los de chocolates:
// un origen escrito como agregado o abastecimiento que dice congelados o helado. En diciembre fueron 5: esos dos,
// dos «Agregado Congelados» del 23/12 (34SMB y 65POF) y un «Abastecimiento Emergencia 58TAM con Congelados» del
// 16/12. Una «Devolución de Congelados» sigue en Seco por el mismo prefijo.

// ── MELI Y WALMART FULL QUEDAN FUERA (24/12/2026) ─────────────────────────────────────────────
//
// Son de otra área (decidido el 22/11 y confirmado el 24/12/2026): unos 40 movimientos del 01/11 al
// 24/12 («Abastecimiento Meli Full …», «Abastecimiento Walmart Full …»), más dos agregados de Meli.
// No van ni a Seco ni a ninguna otra: ver `fueraDeEstadisticas`.
//
// ── Y LO DEMÁS DE OTRAS ÁREAS, CON LA REGLA DE LA PLANILLA (29/12/2026) ───────────────────────
//
// Solo con el origen se colaba lo de Meli cuyo texto no lo dice: «Abastecimiento Prioritarios
// 88ML», «Faltantes ML Full», y en diciembre «Abastecimiento Faltantes 28/12/2026», que va a
// 88ML/Stock sin nombrar a Meli. La Planilla ya tenía la regla completa por decisión del coordinador
// (`planilla/extrasPlanilla.ts`): Meli, Walmart y la Web se reconocen por el DESTINO (88ML, 88WLT,
// 99WEB), y Seremi, que sí va a tiendas («Agregado Seremi a Tiendas 29CFL»), por el origen. Ahora
// Estadísticas usa la misma. Medido del 21/09 al 29/12/2026: sale lo que sigue, y todo es de esas
// áreas.
//
//     noviembre ... 88ML 2 mov · 963 u  ·  99WEB («Traspaso Seremi a Web») 3 · 330 u  ·  Seremi 5 · 83 u
//     octubre ..... 88ML 2 · 367 u  ·  99WEB («No Etiquetados a Web») 1 · 88 u
//     diciembre ... 88ML 4 · 354 u
//
// Se quedan, aunque el favorito de Odoo de la hoja del bono los deje fuera por la ubicación: las
// aperturas, 78FER (una tienda cuyo destino en Odoo se llama «Stock») y los exhibidores. Son
// trabajo de tienda.
//
// Falabella Full (88FAL) sale también, por decisión del coordinador del 29/12/2026: la fila
// «Falabella full» de la hoja de olas casi nunca se llenó (1 nombre en 59 filas desde el 23/07, y
// ninguna desde el 10/11), la hoja del bono nunca lo contó, y de sus 45 movimientos desde julio, 30
// los hicieron Abastecimiento, Inventario y Control Interno. Estadísticas contaba los otros 15, unos
// 3 al mes; en noviembre, 3 movimientos y ~392 unidades. Todos van a 88FAL/Stock.

import { categoriaDeOrigin } from '@/features/despacho/shared/aperturaOdoo';

export type Especialidad = 'seco' | 'chocolates' | 'congelados';


export const ESPECIALIDADES: readonly Especialidad[] = ['seco', 'chocolates', 'congelados'];

/** Cómo se llama cada una en pantalla. */
export const NOMBRE_ESPECIALIDAD: Record<Especialidad, string> = {
  seco: 'Seco', chocolates: 'Chocolates', congelados: 'Congelados',
};

/** Un origen escrito como agregado o abastecimiento (o «FC …») que dice chocolates o candy box. */
const AGREGADO_DE_CHOCOLATES = /^\s*(agregados?|abastecimiento|fc)\b.*\b(chocolates?|candy\s*box)\b/i;

/** Lo mismo con congelados o helado (30/12/2026). */
const AGREGADO_DE_CONGELADOS = /^\s*(agregados?|abastecimiento|fc)\b.*\b(congelados?|helados?)\b/i;

/** La especialidad de un movimiento. Lo que no calza es seco — ver la cabecera. */
export function especialidadDeOrigin(origin: string | null | undefined): Especialidad {
  // La regla de `categoriaDeOrigin`, no una copia: acá había otra igual, y cuando apareció
  // «Urgencia Chocolates» (19/12/2026) habría quedado en seco mientras la Planilla la ponía en
  // Chocolates.
  const c = categoriaDeOrigin(origin) ?? '';
  if (/^Chocolate/i.test(c)) return 'chocolates';
  if (/^Congelados/i.test(c)) return 'congelados';
  if (AGREGADO_DE_CHOCOLATES.test(String(origin ?? ''))) return 'chocolates';
  if (AGREGADO_DE_CONGELADOS.test(String(origin ?? ''))) return 'congelados';
  return 'seco';
}

/** Los destinos de Odoo de otras áreas: Meli Full, Walmart Full, la Web y Falabella Full. Ver la cabecera. */
export const DESTINOS_DE_OTRAS_AREAS: ReadonlySet<string> = new Set(['88ML', '88WLT', '99WEB', '88FAL']);

/** Lo de otras áreas por el texto del origen: Meli, Walmart Full, Seremi y los traspasos a la Web. */
const ORIGEN_DE_OTRAS_AREAS = /\bmeli\b|mercado\s*libre|walmart\s*full|seremi|traspaso\b.*\bweb/i;

/**
 * ¿Este movimiento queda fuera de Estadísticas? Lo de otras áreas, por el origen o por el destino
 * (`location_dest_id` como lo muestra Odoo: «88ML/Stock»). Ver la cabecera.
 */
export function fueraDeEstadisticas(origin: string | null | undefined, destino?: string | null): boolean {
  if (ORIGEN_DE_OTRAS_AREAS.test(String(origin ?? ''))) return true;
  const codigo = String(destino ?? '').split('/')[0].trim().toUpperCase();
  return DESTINOS_DE_OTRAS_AREAS.has(codigo);
}
