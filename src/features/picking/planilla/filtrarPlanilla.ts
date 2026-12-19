// El buscador y el filtro de zonas de la planilla. Módulo puro: sin red ni UI.
//
// ── POR QUÉ FILTRA DESPUÉS DE ARMAR, Y NO ANTES ───────────────────────────────────────────────
//
// Lo directo sería sacarle tiendas a la lista que recibe `armarPlanilla`. Pero esa función cuenta
// como `fueraDelCalendario` todo movimiento cuya tienda no está en la lista: filtrando antes, las
// 23 tiendas escondidas aparecerían como «fuera del calendario» en el pie, que es el contador que
// avisa de un problema real. Filtrar la planilla ya armada deja ese diagnóstico intacto.
//
// Por lo mismo, `descartados` y `fueraDelCalendario` NO se recalculan: son del día entero, no de
// lo que se está mirando. Los totales sí, porque están al pie de las columnas que se ven y un
// total que no suma lo que está arriba es un número que nadie puede verificar.
//
// ── EL TEXTO BUSCA EN TRES CAMPOS ─────────────────────────────────────────────────────────────
//
// Código de tienda, nombre de tienda y **pickers de la fila**. Son las tres preguntas que se
// hacen mirando la hoja —«dónde está la 38SP2», «cuál es Peñalolén», «qué hizo hoy Marcelo»— y un
// solo campo las responde todas, en vez de tres campos que hay que elegir antes de escribir.
//
// Buscar por picker da la fila ENTERA de la tienda, no solo su celda: la pregunta real es «qué
// tiendas tocó Marcelo», y una fila recortada a una columna no se podría comparar con el resto.
//
// ── Y SE COMPARA SIN ACENTOS ──────────────────────────────────────────────────────────────────
//
// Con `flatCode`, la misma regla que ya usa el catálogo para colapsar 23PEN y 23PEÑ. Escribir
// «pen» tiene que encontrar 23PEÑ y «simon» a «Simón Sabathier»: nadie va a buscar la tilde en el
// teclado para filtrar una fila. La lista de tiendas de Picking (`StoreListPanel`) compara en
// mayúsculas pero CON acentos, así que ahí «pen» no encuentra 23PEÑ; acá sí.
//
// ── Y TAMBIÉN EL TIPO (19/12/2026) ─────────────────────────────────────────────────────────────
//
// Pedido del coordinador: escribir «urgencia», «abastecimiento» o «apertura» deja solo los movimientos
// de ese tipo, y los totales pasan a ser los de ese tipo. Escribir «agregado», «extra», «solicitud» o
// «cheaf» deja las tiendas que los tienen, con solo esos. Desde 4 letras: con 3, «sol» se comería a
// una Soledad. Acá SÍ se recorta la fila: lo que se pregunta es el tipo, no qué tiendas tocó alguien.
// Ver `tipoBuscado`.
//
// ── VACÍO = TODAS ─────────────────────────────────────────────────────────────────────────────
//
// `zonas` vacío significa todas, no ninguna. Es el estado del botón «Todas» y el inicial. La
// alternativa —arrancar con las cinco dentro— obliga a mantener sincronizado «están las cinco»
// con «no hay filtro», y son dos verdades que se desfasan.

import { SECCIONES, totalesDeFilas, type FilaPlanilla, type MovimientoPlanilla, type Planilla }
  from './armarPlanilla';
import { COLOR_ZONA, ZONAS, type ZonaPlanilla } from './zonaPlanilla';
import { flatCode } from '../picking-utils';
import { describirEstados, estadoDeTienda, type EstadoTienda } from './estadoTienda';
import { tipoDe, tipoDeMovimiento, type TipoMovimiento } from './tipoMovimiento';
import type { ExtraPlanilla, ExtrasDelDia } from './extrasPlanilla';

/** Lo que el buscador entiende como un TIPO, y no como una tienda o un picker. */
export type TipoBuscado =
  | { clase: 'movimiento'; tipo: TipoMovimiento }
  | { clase: 'extra'; tipo: 'Agregado' | 'Extra' | 'Solicitud' }
  | { clase: 'etiqueta'; etiqueta: string };

/** Las palabras de cada tipo, en la forma de `flatCode` (sin tildes y en mayúsculas). */
const PALABRAS_DE_TIPO: ReadonlyArray<[string, TipoBuscado]> = [
  ['URGENCIA', { clase: 'movimiento', tipo: 'Urgencia' }],
  ['ABASTECIMIENTO', { clase: 'movimiento', tipo: 'Abastecimiento' }],
  ['APERTURA', { clase: 'movimiento', tipo: 'Apertura' }],
  ['AGREGADO', { clase: 'extra', tipo: 'Agregado' }],
  ['EXTRA', { clase: 'extra', tipo: 'Extra' }],
  ['SOLICITUD', { clase: 'extra', tipo: 'Solicitud' }],
  ['CHEAF', { clase: 'etiqueta', etiqueta: 'Cheaf' }],
];

/**
 * El tipo que se buscó, o `null` si lo escrito no es un tipo. Calza desde 4 letras —«urge», «agre»—
 * y también en plural: «urgencias», «solicitudes».
 */
export function tipoBuscado(texto: string): TipoBuscado | null {
  const q = flatCode(texto).trim();
  if (q.length < 4) return null;
  for (const [palabra, tipo] of PALABRAS_DE_TIPO) {
    if (palabra.startsWith(q) || q === `${palabra}S` || q === `${palabra}ES`) return tipo;
  }
  return null;
}

/** Cómo se llama el tipo buscado, para decirlo en la hoja impresa. */
function nombreDeTipo(t: TipoBuscado): string {
  if (t.clase === 'movimiento') return t.tipo;
  if (t.clase === 'extra') return t.tipo === 'Solicitud' ? 'Solicitudes' : `${t.tipo}s`;
  return t.etiqueta;
}

/** Si un agregado, extra o solicitud es del tipo buscado. */
function calzaExtra(t: TipoBuscado, x: Pick<ExtraPlanilla, 'tipo' | 'etiqueta' | 'origin'>): boolean {
  if (t.clase === 'extra') return x.tipo === t.tipo;
  if (t.clase === 'etiqueta') {
    const e = flatCode(t.etiqueta);
    return flatCode(x.etiqueta).includes(e) || flatCode(x.origin).includes(e);
  }
  // Un movimiento de sección de una tienda que hoy no despacha llega como extra «Abastecimiento».
  return x.tipo === 'Abastecimiento' && tipoDeMovimiento(x.origin) === t.tipo;
}

/** La fila con solo los movimientos de un tipo. */
function conSoloTipo(fila: FilaPlanilla, tipo: TipoMovimiento): FilaPlanilla {
  const celdas = { ...fila.celdas };
  for (const s of SECCIONES) celdas[s] = fila.celdas[s].filter(c => tipoDe(c) === tipo);
  return { ...fila, celdas };
}

const SIN_CELDAS = (): FilaPlanilla['celdas'] => ({ Comida: [], Aseo: [], Hogar: [], Chocolates: [] });

export interface FiltroPlanilla {
  /** Lo escrito en el buscador. Calza contra el código y el nombre de la tienda. */
  texto: string;
  /** Las zonas elegidas. **Vacío = todas.** */
  zonas: ReadonlySet<ZonaPlanilla>;
  /** En qué va la tienda: lista, en curso, sin empezar. **Vacío o ausente = todas.** Ver
   *  `estadoTienda.ts`. Opcional para que un filtro armado sin él siga siendo válido. */
  estados?: ReadonlySet<EstadoTienda>;
}

/** El estado inicial: la hoja completa del día. */
export const FILTRO_VACIO: FiltroPlanilla = { texto: '', zonas: new Set(), estados: new Set() };

/** `true` si no hay nada filtrando y la hoja es la del día entero. */
export function sinFiltro(f: FiltroPlanilla): boolean {
  return f.texto.trim() === '' && f.zonas.size === 0 && (f.estados?.size ?? 0) === 0;
}

/** Contra qué se compara el texto buscado, para una fila o un movimiento. */
export interface Candidato {
  cod: string;
  /** Falta cuando la tienda no está en el calendario del día. */
  zona?: ZonaPlanilla;
  /** El nombre de la tienda, del catálogo. */
  nombre?: string | null;
  /** Los pickers de esa fila o movimiento: buscar «marcelo» tiene que encontrarlos. */
  pickers?: readonly string[];
}

/**
 * Si un candidato pasa el filtro.
 *
 * El texto se compara contra TRES cosas: el código de la tienda, su nombre y los pickers de la
 * fila. Un solo campo de búsqueda para las tres preguntas que se hacen mirando la hoja —«dónde
 * está tal tienda», «cómo se llama la 23PEÑ», «qué hizo hoy Marcelo»— en vez de tres campos que
 * hay que elegir antes de escribir.
 *
 * `zona` puede faltar: un movimiento de una tienda que no está en el calendario del día no tiene
 * zona resuelta. Con un filtro de zona activo queda fuera —no se puede afirmar que sea de las
 * zonas pedidas—, y con solo texto se juzga por lo que sí tiene.
 */
export function calza(f: FiltroPlanilla, c: Candidato): boolean {
  if (f.zonas.size > 0 && (!c.zona || !f.zonas.has(c.zona))) return false;
  const q = flatCode(f.texto).trim();
  if (!q) return true;
  if (flatCode(c.cod).includes(q)) return true;
  if (flatCode(c.nombre ?? '').includes(q)) return true;
  return (c.pickers ?? []).some(p => flatCode(p).includes(q));
}

/** Los pickers de una fila de la matriz, sin repetir: una persona puede tener varias secciones. */
function pickersDeFila(fila: FilaPlanilla): string[] {
  const out = new Set<string>();
  for (const s of SECCIONES) for (const c of fila.celdas[s]) if (c.picker) out.add(c.picker);
  return [...out];
}

/**
 * La planilla con solo las filas que pasan el filtro, y los totales recalculados.
 *
 * Sin filtro devuelve **el mismo objeto**, no una copia: la pantalla lo pasa por `useMemo` y una
 * copia nueva en cada render volvería a dibujar la tabla entera sin que nada haya cambiado.
 *
 * `nombrePorCod` es opcional: sin él se busca solo por código. La hoja lo tiene porque ya trae el
 * catálogo para resolver la zona.
 */
export function filtrarPlanilla(
  p: Planilla,
  f: FiltroPlanilla,
  nombrePorCod?: ReadonlyMap<string, string>,
  /** Los agregados, extras y solicitudes de cada tienda: sin ellos, buscar «agregado» no encuentra nada. */
  extrasPorCod?: ReadonlyMap<string, readonly Pick<ExtraPlanilla, 'tipo' | 'etiqueta' | 'origin'>[]>,
): Planilla {
  if (sinFiltro(f)) return p;
  const estados = f.estados ?? new Set<EstadoTienda>();
  const tipo = tipoBuscado(f.texto);
  if (tipo) {
    // El estado es el de la TIENDA entera, como en las pastillas, aunque se mire un solo tipo.
    const pasa = (fila: FilaPlanilla) => (f.zonas.size === 0 || f.zonas.has(fila.zona))
      && (estados.size === 0 || estados.has(estadoDeTienda(fila) as EstadoTienda));
    const filas = tipo.clase === 'movimiento'
      ? p.filas.filter(pasa).map(fila => conSoloTipo(fila, tipo.tipo))
          .filter(fila => SECCIONES.some(s => fila.celdas[s].length > 0))
      : p.filas.filter(fila => pasa(fila) && (extrasPorCod?.get(fila.cod) ?? []).some(x => calzaExtra(tipo, x)))
          .map(fila => ({ ...fila, celdas: SIN_CELDAS() }));
    return { ...p, filas, totales: totalesDeFilas(filas) };
  }
  const filas = p.filas.filter(fila => calza(f, {
    cod: fila.cod, zona: fila.zona, nombre: nombrePorCod?.get(fila.cod),
    pickers: pickersDeFila(fila),
  }) && (estados.size === 0 || estados.has(estadoDeTienda(fila) as EstadoTienda)));
  return { ...p, filas, totales: totalesDeFilas(filas) };
}

/** Los movimientos de la vista Detalle que pasan el filtro. Misma regla, otra forma de dato. */
export function filtrarMovimientos(
  movimientos: MovimientoPlanilla[],
  f: FiltroPlanilla,
  zonaPorCod: ReadonlyMap<string, ZonaPlanilla>,
  nombrePorCod?: ReadonlyMap<string, string>,
  /** El estado de cada tienda (`estadoPorCod`): el filtro de estado es por TIENDA, también acá. */
  estadoDeCod?: ReadonlyMap<string, EstadoTienda>,
): MovimientoPlanilla[] {
  if (sinFiltro(f)) return movimientos;
  const estados = f.estados ?? new Set<EstadoTienda>();
  const tipo = tipoBuscado(f.texto);
  if (tipo) {
    // El Detalle lista movimientos de sección: un agregado no está acá.
    if (tipo.clase !== 'movimiento') return [];
    return movimientos.filter(m => tipoDe(m) === tipo.tipo
      && (f.zonas.size === 0 || f.zonas.has(zonaPorCod.get(m.cod) as ZonaPlanilla))
      && (estados.size === 0 || estados.has(estadoDeCod?.get(m.cod) as EstadoTienda)));
  }
  return movimientos.filter(m => calza(f, {
    cod: m.cod, zona: zonaPorCod.get(m.cod), nombre: nombrePorCod?.get(m.cod),
    pickers: m.picker ? [m.picker] : [],
  }) && (estados.size === 0 || estados.has(estadoDeCod?.get(m.cod) as EstadoTienda)));
}

/**
 * El filtro en palabras, para la hoja impresa y el nombre del archivo.
 *
 * Una hoja impresa a la que le faltan tiendas y no lo dice es una hoja que se firma como si fuera
 * el día completo. Por eso esto no es decorativo: va en la cabecera del papel.
 *
 * Las zonas salen en el orden de `ZONAS` y no en el que se tocaron los botones: un `Set` conserva
 * el orden de inserción, así que sin esto el mismo filtro se describiría distinto según en qué
 * orden se hizo clic.
 */
export function describirFiltro(f: FiltroPlanilla): string {
  const partes: string[] = [];
  if (f.zonas.size > 0) {
    partes.push(ZONAS.filter(z => f.zonas.has(z)).map(z => COLOR_ZONA[z].label).join(' + '));
  }
  const q = f.texto.trim();
  const tipo = tipoBuscado(q);
  if (tipo) partes.push(`tipo ${nombreDeTipo(tipo)}`);
  else if (q) partes.push(`«${q}»`);
  if (f.estados?.size) partes.push(describirEstados(f.estados));
  return partes.join(' · ');
}

/**
 * Los agregados, extras y solicitudes que se ven con un tipo buscado: los de ese tipo y nada más; con
 * un tipo de movimiento, ninguno (no son urgencias ni abastecimientos), salvo los de tiendas que hoy
 * no despachan, que son movimientos de sección. Sin tipo buscado, todos, como siempre.
 */
export function filtrarExtras(e: ExtrasDelDia, f: FiltroPlanilla): ExtrasDelDia {
  const tipo = tipoBuscado(f.texto);
  if (!tipo) return e;
  const porTienda = new Map<string, ExtraPlanilla[]>();
  if (tipo.clase !== 'movimiento') {
    for (const [cod, xs] of e.porTienda) {
      const suyos = xs.filter(x => calzaExtra(tipo, x));
      if (suyos.length) porTienda.set(cod, suyos);
    }
  }
  return { porTienda, fueraDelDia: e.fueraDelDia.filter(x => calzaExtra(tipo, x)) };
}

/** Cuántas tiendas hay por zona en la hoja COMPLETA: es el número de las pastillas. */
export function contarPorZona(p: Planilla): Record<ZonaPlanilla, number> {
  const n: Record<ZonaPlanilla, number> = { norte: 0, sur: 0, costa: 0, mall: 0, rm: 0 };
  for (const f of p.filas) n[f.zona]++;
  return n;
}

/** Cuántos registros suma la hoja filtrada, para decir en pantalla qué parte del día se ve. */
export function sumaRegistros(p: Planilla): number {
  return SECCIONES.reduce((a, s) => a + p.totales[s], 0);
}
