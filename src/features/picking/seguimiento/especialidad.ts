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
// ── MELI Y WALMART FULL QUEDAN FUERA (24/12/2026) ─────────────────────────────────────────────
//
// Son de otra área (decidido el 22/11 y confirmado el 24/12/2026): unos 40 movimientos del 01/11 al
// 24/12 («Abastecimiento Meli Full …», «Abastecimiento Walmart Full …»), más dos agregados de Meli.
// No van ni a Seco ni a ninguna otra: ver `fueraDeEstadisticas`.

import { categoriaDeOrigin } from '@/features/despacho/shared/aperturaOdoo';

export type Especialidad = 'seco' | 'chocolates' | 'congelados';


export const ESPECIALIDADES: readonly Especialidad[] = ['seco', 'chocolates', 'congelados'];

/** Cómo se llama cada una en pantalla. */
export const NOMBRE_ESPECIALIDAD: Record<Especialidad, string> = {
  seco: 'Seco', chocolates: 'Chocolates', congelados: 'Congelados',
};

/** Un origen escrito como agregado o abastecimiento (o «FC …») que dice chocolates o candy box. */
const AGREGADO_DE_CHOCOLATES = /^\s*(agregados?|abastecimiento|fc)\b.*\b(chocolates?|candy\s*box)\b/i;

/** La especialidad de un movimiento. Lo que no calza es seco — ver la cabecera. */
export function especialidadDeOrigin(origin: string | null | undefined): Especialidad {
  // La regla de `categoriaDeOrigin`, no una copia: acá había otra igual, y cuando apareció
  // «Urgencia Chocolates» (19/12/2026) habría quedado en seco mientras la Planilla la ponía en
  // Chocolates.
  const c = categoriaDeOrigin(origin) ?? '';
  if (/^Chocolate/i.test(c)) return 'chocolates';
  if (/^Congelados/i.test(c)) return 'congelados';
  if (AGREGADO_DE_CHOCOLATES.test(String(origin ?? ''))) return 'chocolates';
  return 'seco';
}

/** ¿Este movimiento queda fuera de Estadísticas? Meli y Walmart Full: otra área. Ver la cabecera. */
export function fueraDeEstadisticas(origin: string | null | undefined): boolean {
  return /\bmeli\b|mercado\s*libre|walmart\s*full/i.test(String(origin ?? ''));
}
