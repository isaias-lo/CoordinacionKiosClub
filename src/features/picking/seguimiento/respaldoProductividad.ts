// Qué se escribe en «Productividad pickers · Respaldo» al registrar un día. Módulo puro: entran los
// pedidos y las filas por persona de Estadísticas, salen las filas de cada pestaña, ya con el NOMBRE
// de su encabezado.
//
// ── QUÉ ES ────────────────────────────────────────────────────────────────────────────────────
//
// El paso 6 del plan del 01/12/2026, que el coordinador volvió a pedir el 02 y el 07/12: que lo que
// la app le atribuye a cada persona quede escrito fuera de la app, día por día. La hoja y sus cuatro
// pestañas existen desde el 21/11 y se aprobaron el 22/11: «Seco», «Chocolates», «Congelados» (con
// la parte de cada persona) y «Resumen diario».
//
// ── DE DÓNDE SALE ─────────────────────────────────────────────────────────────────────────────
//
// De lo mismo que Estadísticas: `picking_stats_range` con `detalle`. Cada pedido validado ese día,
// con su persona y cómo se supo quién fue (`atribucion.ts`), y las filas por persona de
// `rendimientoPorPicker`, una vez por especialidad. Así el respaldo y la pantalla no pueden decir
// cosas distintas. «Cómo se atribuyó» usa las mismas palabras que el desglose de Estadísticas.
//
// ── POR NOMBRE DE ENCABEZADO, Y UN DÍA SE REEMPLAZA ENTERO ───────────────────────────────────
//
// La app escribe por el nombre de la columna, no por su posición (acordado el 21/11): la hoja se
// puede reordenar. Registrar dos veces el mismo día no duplica: se borran las filas de esa fecha y
// se escriben de nuevo (`filasDeLaFecha`). Los colores alternan por bloque: cada día registrado toma
// el color siguiente al del día de arriba (`coloresPorBloque`, desde el 26/12/2026).
//
// ── LA PLANILLA NUEVA (aprobada el 26/12/2026) ───────────────────────────────────────────────
//
// «SKU» en los encabezados (una sola palabra en pantalla, papel y planilla, decisión del 24/12), las
// unidades de Odoo dichas como tales y al lado las unidades como la hoja del bono, «Parte» en las
// tres áreas, y dos pestañas nuevas: «No validadas a tiempo» (las tandas abiertas más de 7 h, #935)
// y «Control» (un día por fila: cuánto se copió y cuánto de lo atribuido es dudoso). Como se escribe
// por nombre, el cambio de nombre de una columna se hace EN LA HOJA en la misma pasada en que se
// escribe (`encabezadosAlDia`): si el código cambiara antes que la hoja, esas columnas quedarían
// vacías. El cierre nocturno vuelve a copiar los últimos 3 días (`diasDelCierre`).

import type { PedidoDeEstadisticas } from '../picking-types';
import { odooDateToISO } from '@/lib/fechaChile';
import { etiquetaAbastecimientoEspecial } from '@/features/despacho/shared/aperturaOdoo';
import { serialDeFecha } from '../planilla/registroOlas';
import { comoEnElBono } from '../planilla/nombresDelBono';
import { textoComoSeSupo } from './desgloseDePedidos';
import { ESPECIALIDADES, NOMBRE_ESPECIALIDAD, especialidadDeOrigin, type Especialidad } from './especialidad';
import { chipsDeAtribucion } from './puestosTabla';
import type { RendimientoPicker } from './rendimiento';
import type { TandaNoValidada } from './noValidadasATiempo';
import type { Via } from './atribucion';

export type ValorCelda = string | number;
export type FilaRespaldo = Readonly<Record<string, ValorCelda>>;
export type PestanaRespaldo = 'Seco' | 'Chocolates' | 'Congelados' | 'Resumen diario' | 'No validadas a tiempo' | 'Control';
export const PESTANAS: readonly PestanaRespaldo[] = [
  'Seco', 'Chocolates', 'Congelados', 'Resumen diario', 'No validadas a tiempo', 'Control',
];

const COLUMNAS_DE_AREA = ['Fecha', 'Movimiento', 'Tienda', 'Sección', 'Cuenta', 'Persona', 'Cómo se atribuyó', 'Parte',
  'SKU', 'Unidades Odoo', 'Unidades hoja', 'Asignado', 'Validado', 'Tipo', 'Origen en Odoo', 'Registrado el'] as const;

/**
 * Las columnas de cada pestaña, en el orden con que se CREA. Una pestaña que ya existe conserva su
 * orden —la hoja se puede reordenar—; lo que le falta se agrega al final (`encabezadosAlDia`).
 */
export const COLUMNAS: Readonly<Record<PestanaRespaldo, readonly string[]>> = {
  'Seco': COLUMNAS_DE_AREA,
  'Chocolates': COLUMNAS_DE_AREA,
  'Congelados': ['Fecha', 'Movimiento', 'Tienda', 'Sección', 'Cuenta', 'Persona', 'Cómo se atribuyó', 'Parte',
    'SKU', 'Unidades Odoo', 'Unidades hoja', 'SKU de la parte', 'Unidades Odoo de la parte', 'Unidades hoja de la parte',
    'Asignado', 'Validado', 'Tipo', 'Origen en Odoo', 'Registrado el'],
  'Resumen diario': ['Fecha', 'Persona', 'Área', 'Cuenta', 'Movimientos', 'SKU', 'Unidades Odoo', 'Unidades hoja',
    'Horas reales', 'SKU / h', 'Seg / SKU', 'Unidades Odoo / h', 'Unidades hoja / h', 'No validadas a tiempo',
    'Cómo se atribuyó', 'Clave', 'Registrado el'],
  'No validadas a tiempo': ['Fecha', 'Tanda', 'Persona', 'Cuenta', 'Área', 'Tienda', 'Asignada', 'Validada',
    'Horas abierta', 'De un día a otro', 'SKU', 'Unidades Odoo', 'Registrado el'],
  'Control': ['Fecha', 'Copiado', 'Mov. en Odoo', 'En el respaldo', 'Persona segura', 'Repartidos', 'Por dueño',
    'Cuenta con 2 personas', 'Fuera de la hoja del bono', 'No validadas a tiempo', 'Estado', 'Detalle'],
};

/**
 * Los encabezados que cambiaron de nombre el 26/12/2026. Se renombran en la hoja, en su lugar, y no
 * se agregan columnas nuevas al lado: la historia de cada columna sigue en la misma columna.
 */
export const RENOMBRES: Readonly<Record<string, string>> = {
  'Productos': 'SKU',
  'Productos de la parte': 'SKU de la parte',
  'Unidades': 'Unidades Odoo',
  'Unidades de la parte': 'Unidades Odoo de la parte',
  'Productos / h': 'SKU / h',
  'Seg / producto': 'Seg / SKU',
  'Unidades / h': 'Unidades Odoo / h',
  'Especialidad': 'Área',
};

/**
 * Los encabezados que la pestaña tiene que tener: los de siempre con su nombre nuevo, en su lugar,
 * y al final los que le faltan. `cambio` dice si hay que escribir la fila 1.
 */
export function encabezadosAlDia(actuales: readonly string[], pestana: PestanaRespaldo): { encabezados: string[]; cambio: boolean } {
  const renombres = new Map(Object.entries(RENOMBRES).map(([v, n]) => [claveDeEncabezado(v), n]));
  const hay = new Set(actuales.map(claveDeEncabezado));
  let cambio = false;
  const encabezados = actuales.map(h => {
    const nuevo = renombres.get(claveDeEncabezado(h));
    // Solo si el nombre nuevo no está ya: dos columnas con el mismo nombre no se sabrían escribir.
    if (nuevo && !hay.has(claveDeEncabezado(nuevo))) { cambio = true; return nuevo; }
    return h;
  });
  const ahora = new Set(encabezados.map(claveDeEncabezado));
  for (const c of COLUMNAS[pestana]) {
    if (!ahora.has(claveDeEncabezado(c))) { encabezados.push(c); ahora.add(claveDeEncabezado(c)); cambio = true; }
  }
  return { encabezados, cambio };
}

/**
 * La persona sin tildes, mayúsculas ni «(Apoyo)»: «Josué Suazo», «Josue Suazo» y «Josué Suazo
 * (Apoyo)» son la misma fila de «Todo». Va en la columna «Clave» del resumen.
 */
export function claveDePersona(nombre: string): string {
  return String(nombre ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\(\s*apoyo\s*\)/gi, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

const PESTANA_DE: Record<Especialidad, PestanaRespaldo> = {
  seco: 'Seco', chocolates: 'Chocolates', congelados: 'Congelados',
};

const redondear = (n: number, decimales: number) => {
  const f = 10 ** decimales;
  return Math.round(n * f) / f;
};

/** Qué fue el movimiento, por su origen. */
export function tipoDeOrigen(origen: string): string {
  const o = String(origen ?? '');
  if (/Abastecimiento\s+Extra/i.test(o)) return 'Extra';
  if (/^\s*agregado/i.test(o)) return 'Agregado';
  if (/solicitud/i.test(o)) return 'Solicitud';
  if (/Abastecimiento\s+Apertura/i.test(o)) return 'Apertura';
  // «Abastecimiento Calcetines», «Abastecimiento Cheaf Comida»: agregados con otra redacción, como en
  // la Planilla. Ver `etiquetaAbastecimientoEspecial`.
  if (etiquetaAbastecimientoEspecial(o) !== null) return 'Agregado';
  if (/^\s*Abastecimiento/i.test(o)) return 'Abastecimiento';
  if (/^\s*Urgencia/i.test(o)) return 'Urgencia';
  return 'Otro';
}

/**
 * «2026-12-16 18:05»: un instante en fecha y hora de Chile. Con `USER_ENTERED` Sheets lo lee como
 * fecha y hora, igual que la fecha ISO de «Fecha».
 */
export function registradoEl(ahora: Date): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(ahora);
  const p = (t: string) => partes.find(x => x.type === t)?.value ?? '';
  return `${p('year')}-${p('month')}-${p('day')} ${p('hour')}:${p('minute')}`;
}

/**
 * La hora de Odoo (UTC sin zona) como «2026-12-15 08:15» de Chile, o vacío.
 *
 * Con FECHA y no solo la hora: una tanda abierta un día y validada al siguiente decía «Asignado
 * 13:42 · Validado 09:21» y se leía al revés (15/12/2026, «Agregados Meli», asignado el 14).
 */
export function fechaHoraDeOdoo(crudo: string | null | undefined): string {
  const iso = odooDateToISO(crudo ?? null);
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : registradoEl(d);
}

/**
 * Una fila por pedido —por persona, si el pedido se repartió—, en la pestaña de su especialidad.
 *
 * Congelados lleva la PARTE aparte: el pedido entero y lo que le toca a cada una. En Seco y
 * Chocolates un reparto es raro y la hoja no tiene esas columnas, así que los números ya van
 * multiplicados por la parte y «Cómo se atribuyó» lo dice («repartido ½»): sumar la columna no
 * cuenta dos veces el mismo pedido. Desde el 26/12/2026 la «Parte» se escribe también ahí (casi
 * siempre 1), para que las tres pestañas se lean igual.
 *
 * Las «Unidades hoja» van solo si Estadísticas las mandó (`conPacks`): sin el dato la celda queda
 * vacía, nunca un cero que parezca medido.
 */
export function filasDeMovimientos(
  pedidos: readonly PedidoDeEstadisticas[], fecha: string, cuando: string,
): Record<'Seco' | 'Chocolates' | 'Congelados', FilaRespaldo[]> {
  const res: Record<'Seco' | 'Chocolates' | 'Congelados', FilaRespaldo[]> = { Seco: [], Chocolates: [], Congelados: [] };
  const ordenados = [...pedidos].sort((a, b) =>
    (a.validadoEn ?? '').localeCompare(b.validadoEn ?? '') || a.pedido.localeCompare(b.pedido)
    || a.persona.localeCompare(b.persona));
  for (const p of ordenados) {
    const pestana = PESTANA_DE[especialidadDeOrigin(p.origen)] as 'Seco' | 'Chocolates' | 'Congelados';
    const parte = p.peso > 0 ? p.peso : 1;
    const base = {
      'Fecha': fecha,
      'Movimiento': p.pedido,
      'Tienda': p.cod,
      'Sección': p.seccion ?? '',
      'Cuenta': p.cuenta,
      'Persona': p.apoyo ? `${p.persona} (Apoyo)` : p.persona,
      'Cómo se atribuyó': textoComoSeSupo(p),
      'Asignado': fechaHoraDeOdoo(p.asignadoEn),
      'Validado': fechaHoraDeOdoo(p.validadoEn),
      'Registrado el': cuando,
      'Tipo': tipoDeOrigen(p.origen),
      'Origen en Odoo': p.origen,
    };
    const hoja = typeof p.unidadesHoja === 'number' ? p.unidadesHoja : null;
    res[pestana].push(pestana === 'Congelados'
      ? {
          ...base,
          'Parte': redondear(parte, 2),
          'SKU': p.lineas,
          'Unidades Odoo': p.unidades,
          'Unidades hoja': hoja ?? '',
          'SKU de la parte': redondear(p.lineas * parte, 1),
          'Unidades Odoo de la parte': redondear(p.unidades * parte, 1),
          'Unidades hoja de la parte': hoja === null ? '' : redondear(hoja * parte, 1),
        }
      : {
          ...base,
          'Parte': redondear(parte, 2),
          'SKU': redondear(p.lineas * parte, 1),
          'Unidades Odoo': redondear(p.unidades * parte, 1),
          'Unidades hoja': hoja === null ? '' : redondear(hoja * parte, 1),
        });
  }
  return res;
}

/** «registro 12 · anotado 3»: cuántos movimientos entraron por cada vía, de la que más a la que menos. */
export function textoAtribucion(a: RendimientoPicker['atribucion']): string {
  return chipsDeAtribucion(a).map(c => `${c.texto} ${redondear(c.n, 1)}`).join(' · ');
}

/**
 * Una fila por persona y especialidad: las mismas de Estadísticas para ese día.
 *
 * «Seg / SKU» va en SEGUNDOS y como número: con `USER_ENTERED`, Sheets lee «0:56» como 56
 * MINUTOS. Las horas van en horas con dos decimales por lo mismo. Las horas ya vienen sin las
 * tandas abiertas más de 7 h (#935); cuántas fueron va en «No validadas a tiempo».
 *
 * «Clave» es la persona sin tildes, mayúsculas ni «(Apoyo)»: es con lo que «Todo» junta a cada
 * persona una sola vez (`claveDePersona`).
 */
export function filasDeResumen(
  porEspecialidad: Partial<Record<Especialidad, readonly RendimientoPicker[]>>, fecha: string, cuando: string,
): FilaRespaldo[] {
  const filas: FilaRespaldo[] = [];
  for (const esp of ESPECIALIDADES) {
    const delGrupo = [...(porEspecialidad[esp] ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    for (const f of delGrupo) {
      const horas = f.totalMinutes / 60;
      const hoja = typeof f.unidadesHoja === 'number' ? f.unidadesHoja : null;
      filas.push({
        'Fecha': fecha,
        'Persona': f.apoyo ? `${f.name} (Apoyo)` : f.name,
        'Área': NOMBRE_ESPECIALIDAD[esp],
        'Cuenta': (f.cuentas ?? []).join(', '),
        'Movimientos': redondear(f.ops, 1),
        'SKU': redondear(f.lineCount, 1),
        'Unidades Odoo': redondear(f.units, 1),
        'Unidades hoja': hoja ?? '',
        'Horas reales': redondear(horas, 2),
        'SKU / h': f.lph !== undefined ? redondear(f.lph, 1) : horas > 0 ? redondear(f.lineCount / horas, 1) : '',
        'Seg / SKU': redondear(f.avgSecondsPerLine, 0),
        'Unidades Odoo / h': redondear(f.cph, 0),
        // Como el CPH de la hoja del bono: sus unidades sobre las horas.
        'Unidades hoja / h': hoja !== null && horas > 0 ? redondear(hoja / horas, 0) : '',
        'No validadas a tiempo': f.noValidadasATiempo ?? 0,
        'Cómo se atribuyó': textoAtribucion(f.atribucion),
        'Clave': claveDePersona(f.name),
        'Registrado el': cuando,
      });
    }
  }
  return filas;
}

/** Un instante ISO como «2026-12-14 13:42» de Chile, o vacío. */
function fechaHoraDeISO(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : registradoEl(d);
}

/**
 * Una fila por tanda que quedó abierta más de 7 h (#935), en «No validadas a tiempo». Va con la
 * fecha del día en que se validó —ahí suman sus SKU, como en Estadísticas— y con las dos horas a la
 * vista, para que se lea que el trabajo empezó antes.
 */
export function filasDeNoValidadas(lista: readonly TandaNoValidada[], fecha: string, cuando: string): FilaRespaldo[] {
  return [...lista].sort((a, b) => a.asignada.localeCompare(b.asignada)).map(t => ({
    'Fecha': fecha,
    'Tanda': t.tanda,
    'Persona': t.personas.join(', '),
    'Cuenta': t.cuentas.join(', '),
    'Área': t.especialidad ? NOMBRE_ESPECIALIDAD[t.especialidad] : '',
    'Tienda': t.tiendas.join(', '),
    'Asignada': fechaHoraDeISO(t.asignada),
    'Validada': fechaHoraDeISO(t.validada),
    'Horas abierta': redondear(t.minutos / 60, 2),
    'De un día a otro': t.cruzaDia ? 'Sí' : 'No',
    'SKU': t.sku,
    'Unidades Odoo': t.unidades,
    'Registrado el': cuando,
  }));
}

/**
 * Las vías que dicen quién fue de verdad: lo anotado en Picking o la Planilla, la fila del registro
 * de olas y la única persona que usó esa cuenta ese día. Repartido, día vecino y dueño de la cuenta
 * son suposiciones. Ver `atribucion.ts`.
 */
const VIAS_SEGURAS: ReadonlySet<Via> = new Set<Via>(['anotado', 'registro', 'misma-cuenta']);

export interface DatosDeControl {
  /** Los movimientos que Estadísticas midió ese día (`total` de `picking_stats_range`). */
  total: number | null;
  pedidos: readonly PedidoDeEstadisticas[];
  /** Cuántas tandas quedaron abiertas más de 7 h. */
  noValidadas: number;
  /** Los nombres de las filas de «Bono Picking»; `null` si no se pudo leer la hoja. */
  nombresBono: readonly string[] | null;
  /**
   * El nombre con que la hoja de olas escribe a una persona de la app. Hace falta para comparar con
   * «Bono Picking»: 15 de 30 nombres de la app difieren del de olas (medido en noviembre), y sin
   * traducir la mitad saldría «fuera» en falso.
   */
  nombreOlas?: (persona: string) => string;
  /** Es la última copia de ese día: sin nada que revisar queda «Cerrado». */
  cierre: boolean;
}

/**
 * La fila del día en «Control»: cuánto se copió y cuánto de lo atribuido es dudoso. Es lo que se
 * revisa antes de cerrar el mes (mockup aprobado el 26/12/2026). «Revisar» si hubo movimientos
 * puestos al dueño de la cuenta sin nada que lo diga, una cuenta con dos personas o alguien sin fila
 * en la hoja del bono; el detalle dice quiénes.
 */
export function filaDeControl(fecha: string, cuando: string, d: DatosDeControl): FilaRespaldo {
  const movs = new Map<string, PedidoDeEstadisticas[]>();
  for (const p of d.pedidos) movs.set(p.pedido, [...(movs.get(p.pedido) ?? []), p]);
  const peso = (p: PedidoDeEstadisticas) => (p.peso > 0 ? p.peso : 1);
  const pesoTotal = d.pedidos.reduce((s, p) => s + peso(p), 0);
  const pesoSeguro = d.pedidos.filter(p => VIAS_SEGURAS.has(p.via)).reduce((s, p) => s + peso(p), 0);
  const repartidos = [...movs.values()].filter(ps => ps.some(p => p.peso > 0 && p.peso < 1)).length;
  const porDueno = [...movs.values()].filter(ps => ps.some(p => p.via === 'cuenta')).length;

  const personasPorCuenta = new Map<string, Set<string>>();
  for (const p of d.pedidos) {
    const s = personasPorCuenta.get(p.cuenta) ?? new Set<string>();
    s.add(p.persona);
    personasPorCuenta.set(p.cuenta, s);
  }
  const compartidas = [...personasPorCuenta].filter(([, s]) => s.size > 1).sort(([a], [b]) => a.localeCompare(b));

  // Los apoyos no van en el bono (decidido el 01/12/2026): no tener fila es lo esperado.
  const bono = d.nombresBono;
  const fuera = bono === null ? null
    : [...new Set(d.pedidos.filter(p => !p.apoyo).map(p => p.persona))]
        .filter(persona => !comoEnElBono(d.nombreOlas?.(persona) ?? persona, bono).enBono)
        .sort((a, b) => a.localeCompare(b));

  const dudoso = porDueno > 0 || compartidas.length > 0 || (fuera?.length ?? 0) > 0;
  const detalle = [
    porDueno > 0 ? `Por dueño: ${porDueno} ${porDueno === 1 ? 'movimiento' : 'movimientos'}` : '',
    compartidas.length > 0
      ? `Cuenta con 2 personas: ${compartidas.map(([c, s]) => `${c} (${[...s].sort().join(', ')})`).join('; ')}` : '',
    fuera && fuera.length > 0 ? `Fuera de la hoja del bono: ${fuera.join(', ')}` : '',
  ].filter(Boolean).join(' · ');

  return {
    'Fecha': fecha,
    'Copiado': cuando,
    'Mov. en Odoo': d.total ?? '',
    'En el respaldo': movs.size,
    'Persona segura': pesoTotal > 0 ? `${Math.round((pesoSeguro / pesoTotal) * 100)}%` : '',
    'Repartidos': repartidos,
    'Por dueño': porDueno,
    'Cuenta con 2 personas': compartidas.length,
    // «·» = no se pudo leer la hoja del bono: no es un cero.
    'Fuera de la hoja del bono': fuera === null ? '·' : fuera.length,
    'No validadas a tiempo': d.noValidadas,
    'Estado': dudoso ? 'Revisar' : d.cierre ? 'Cerrado' : 'Abierto',
    'Detalle': detalle,
  };
}

/** Lo que devuelve `picking_stats_range` con `detalle` y lo que el respaldo necesita de eso. */
export interface DatosDelDia {
  pedidos: readonly PedidoDeEstadisticas[];
  porEspecialidad: Partial<Record<Especialidad, readonly RendimientoPicker[]>>;
  noValidadasATiempo?: readonly TandaNoValidada[];
  total?: number | null;
}

/**
 * Lo que Estadísticas no pudo leer al calcular el día, en palabras. Vacío = el día está completo.
 *
 * La pantalla, si falla una de estas lecturas, igual muestra el día y avisa: es preferible a nada. Una copia no
 * puede: reemplaza la anterior, queda fija y el bono sale de ahí. Hasta el 31/12/2026 el aviso se perdía en el camino
 * y un día con la hoja de olas sin responder se copiaba entero al dueño de cada cuenta y decía «✓ Copiado».
 */
export function lecturasQueFallaron(j: Readonly<Record<string, unknown>>): string[] {
  return [
    ...(j.registroOlas === false ? ['el registro de olas'] : []),
    ...(j.anotado === false ? ['lo anotado en Picking y en la Planilla'] : []),
    ...(j.nombres === false ? ['la lista de nombres'] : []),
    ...(j.duenos === false ? ['de quién es cada cuenta'] : []),
    ...(j.conPacks === false ? ['las unidades como la hoja'] : []),
    ...(j.unidadesDudosas === true ? ['las unidades de Odoo'] : []),
    ...(j.horasDeTanda === false ? ['la hora en que se creó cada tanda'] : []),
    ...(j.truncado === true ? ['todos los movimientos'] : []),
  ];
}

/**
 * Las filas de esos días que alguien corrigió a mano en la hoja: las que dicen «corrección» o «corregido» en «Cómo se
 * atribuyó». La app nunca escribe esas palabras, y volver a copiar el día las borraría. `columnaFecha` y `columnaAtribucion` son las
 * columnas enteras, con su encabezado.
 */
export function corregidasAMano(
  columnaFecha: readonly unknown[], columnaAtribucion: readonly unknown[], dias: readonly string[],
): Map<string, number> {
  const out = new Map<string, number>();
  for (const dia of dias) {
    let n = 0;
    for (const t of filasDeLaFecha(columnaFecha, dia)) {
      for (let i = t.desde; i < t.hasta; i++) {
        if (claveDeEncabezado(String(columnaAtribucion[i] ?? '')).match(/correcci|corregi/)) n++;
      }
    }
    if (n > 0) out.set(dia, n);
  }
  return out;
}

/**
 * Lo que respondió Estadísticas (`picking_stats_range` con `detalle`), como los datos de un día para el
 * respaldo. Sin pedidos no es un error: es un día sin movimientos, y decide quien llama (el cierre lo salta;
 * el botón no copia nada, para no borrar lo que ya estaba).
 */
export function leerDatosDelDia(ok: boolean, status: number, respuesta: unknown): DatosDelDia | { error: string } {
  const j = (respuesta && typeof respuesta === 'object' ? respuesta : null) as {
    error?: unknown; pedidos?: unknown; porEspecialidad?: unknown; noValidadasATiempo?: unknown; total?: unknown;
  } | null;
  if (!ok || !j || j.error) {
    return { error: typeof j?.error === 'string' && j.error ? j.error : `Estadísticas respondió ${status}` };
  }
  const faltas = lecturasQueFallaron(j as Record<string, unknown>);
  if (faltas.length > 0) return { error: `no se pudo leer ${faltas.join(' ni ')}` };
  return {
    pedidos: Array.isArray(j.pedidos) ? j.pedidos as DatosDelDia['pedidos'] : [],
    porEspecialidad: (j.porEspecialidad && typeof j.porEspecialidad === 'object'
      ? j.porEspecialidad : {}) as DatosDelDia['porEspecialidad'],
    noValidadasATiempo: Array.isArray(j.noValidadasATiempo) ? j.noValidadasATiempo as DatosDelDia['noValidadasATiempo'] : [],
    total: typeof j.total === 'number' ? j.total : null,
  };
}

/** Todas las pestañas de un día. La usan el botón de la Planilla y el cierre nocturno: una sola cuenta. */
export function armarRespaldo(
  fecha: string, d: DatosDelDia, cuando: string,
  control: Pick<DatosDeControl, 'nombresBono' | 'nombreOlas' | 'cierre'>,
): Record<PestanaRespaldo, FilaRespaldo[]> {
  const mov = filasDeMovimientos(d.pedidos, fecha, cuando);
  const nv = d.noValidadasATiempo ?? [];
  return {
    'Seco': mov.Seco, 'Chocolates': mov.Chocolates, 'Congelados': mov.Congelados,
    'Resumen diario': filasDeResumen(d.porEspecialidad, fecha, cuando),
    'No validadas a tiempo': filasDeNoValidadas(nv, fecha, cuando),
    'Control': [filaDeControl(fecha, cuando, { ...control, total: d.total ?? null, pedidos: d.pedidos, noValidadas: nv.length })],
  };
}

/** Varios días en una sola escritura: las filas de cada pestaña, una tras otra. */
export function juntarPestanas(dias: ReadonlyArray<Record<PestanaRespaldo, FilaRespaldo[]>>): Record<PestanaRespaldo, FilaRespaldo[]> {
  const out = Object.fromEntries(PESTANAS.map(p => [p, [] as FilaRespaldo[]])) as Record<PestanaRespaldo, FilaRespaldo[]>;
  for (const dia of dias) for (const p of PESTANAS) out[p].push(...(dia[p] ?? []));
  return out;
}

/**
 * Los días que vuelve a copiar el cierre nocturno: hoy y los dos anteriores, del más viejo al más
 * nuevo. Del 17 al 20/12/2026 quedaron fuera del respaldo 49 de 588 movimientos que se validaron
 * después de copiar; tres días alcanzan para lo que se valida al día siguiente o después de un finde.
 */
export function diasDelCierre(hoy: string, cuantos = 3): string[] {
  const [y, m, d] = hoy.split('-').map(Number);
  return Array.from({ length: cuantos }, (_, i) =>
    new Date(Date.UTC(y, m - 1, d - (cuantos - 1 - i))).toISOString().slice(0, 10));
}

/** Un encabezado para comparar: sin mayúsculas, acentos ni espacios de más. */
export function claveDeEncabezado(s: string): string {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** La fila en el orden de los encabezados de la hoja. Lo que la hoja no tiene se salta; lo que falta, vacío. */
export function alinear(encabezados: readonly string[], fila: FilaRespaldo): ValorCelda[] {
  const porClave = new Map(Object.entries(fila).map(([k, v]) => [claveDeEncabezado(k), v]));
  return encabezados.map(h => porClave.get(claveDeEncabezado(h)) ?? '');
}

/** Las columnas de la app que la hoja no tiene: se avisan, no se inventan. */
export function columnasQueFaltan(encabezados: readonly string[], filas: readonly FilaRespaldo[]): string[] {
  const hay = new Set(encabezados.map(claveDeEncabezado));
  const faltan = new Set<string>();
  for (const f of filas) for (const k of Object.keys(f)) if (!hay.has(claveDeEncabezado(k))) faltan.add(k);
  return [...faltan];
}

/** «16/12/2026» → «2026-12-16»; cualquier otra cosa, tal cual. */
function isoDeTexto(s: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s.trim();
}

/**
 * Las filas de la hoja que ya son de `fecha`, como tramos `[desde, hasta)` de índices de fila (0 es
 * el encabezado, que nunca entra), del último al primero: es el orden en que se pueden borrar sin
 * que un borrado corra al siguiente.
 *
 * `columna` es la columna «Fecha» leída SIN formato: una fecha llega como su serial de Sheets, y una
 * escrita a mano como texto («2026-12-16» o «16/12/2026»).
 */
export function filasDeLaFecha(columna: readonly unknown[], fecha: string): Array<{ desde: number; hasta: number }> {
  const serial = serialDeFecha(fecha);
  const es = (v: unknown) => typeof v === 'number' ? Math.floor(v) === serial
    : typeof v === 'string' ? isoDeTexto(v) === fecha : false;
  const tramos: Array<{ desde: number; hasta: number }> = [];
  for (let i = 1; i < columna.length; i++) {
    if (!es(columna[i])) continue;
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && ultimo.hasta === i) ultimo.hasta = i + 1;
    else tramos.push({ desde: i, hasta: i + 1 });
  }
  return tramos.reverse();
}

/**
 * Los tramos de VARIOS días, del último al primero: así un solo `batchUpdate` los borra todos sin que
 * un borrado corra al siguiente. Es lo que deja al cierre nocturno escribir tres días de una vez.
 */
export function tramosDeLasFechas(columna: readonly unknown[], fechas: readonly string[]): Array<{ desde: number; hasta: number }> {
  return [...new Set(fechas)].flatMap(f => filasDeLaFecha(columna, f)).sort((a, b) => b.desde - a.desde);
}

// ── LA COPIA SEGURA (28/12/2026) ──────────────────────────────────────────────────────────────────
//
// Hasta acá se borraba la copia anterior de un día y DESPUÉS se escribía la nueva: si la escritura fallaba
// a mitad de camino, el día quedaba sin filas. Ahora se escribe primero y se borra después lo viejo, sin
// tocar lo recién escrito. Si falla la escritura no se borró nada; si falla el borrado quedan filas
// repetidas, a la vista, y la copia siguiente las limpia (borra todas las de ese día menos las suyas).

/**
 * Lo que `values.append` dice que escribió («'Seco'!A412:Q430»), como tramo `[desde, hasta)` de índices de
 * fila (0 es el encabezado). `null` si no se entiende: sin saber cuáles son las filas nuevas no se borra nada.
 */
export function bloqueEscrito(rango: string | null | undefined): { desde: number; hasta: number } | null {
  const m = /!\$?[A-Z]+\$?(\d+)(?::\$?[A-Z]+\$?(\d+))?$/.exec(String(rango ?? '').trim());
  if (!m) return null;
  const inicio = Number(m[1]);
  const fin = Number(m[2] ?? m[1]);
  // La fila 1 es el encabezado: lo escrito al final empieza, como mínimo, en la 2.
  if (!Number.isInteger(inicio) || !Number.isInteger(fin) || inicio < 2 || fin < inicio) return null;
  return { desde: inicio - 1, hasta: fin };
}

/**
 * ¿Lo recién escrito sigue donde Sheets dijo? Se mira en la columna «Fecha» releída justo antes de borrar:
 * todas las filas del bloque tienen que ser de `fechas`. Si otra copia borró filas de arriba entre medio, el
 * bloque se corrió y sus índices ya apuntan a otras filas: entonces no se borra nada (mejor filas repetidas
 * que borrar lo nuevo).
 */
export function bloqueIntacto(
  columna: readonly unknown[], fechas: readonly string[], escrito: { desde: number; hasta: number },
): boolean {
  if (escrito.desde < 1 || escrito.hasta <= escrito.desde || escrito.hasta > columna.length) return false;
  const delDia = new Set<number>();
  for (const t of tramosDeLasFechas(columna, fechas)) for (let i = t.desde; i < t.hasta; i++) delDia.add(i);
  for (let i = escrito.desde; i < escrito.hasta; i++) if (!delDia.has(i)) return false;
  return true;
}

/**
 * La copia anterior de esos días, para borrarla DESPUÉS de escribir la nueva: las filas de `fechas` menos las
 * del bloque recién escrito (`escrito`, o `null` si no se escribió nada). Del último tramo al primero, como
 * `tramosDeLasFechas`, para que un solo `batchUpdate` las borre todas.
 */
export function tramosAReemplazar(
  columna: readonly unknown[],
  fechas: readonly string[],
  escrito: { desde: number; hasta: number } | null,
): Array<{ desde: number; hasta: number }> {
  const tramos = tramosDeLasFechas(columna, fechas);
  if (!escrito) return tramos;
  return tramos.flatMap(t => [
    ...(t.desde < escrito.desde ? [{ desde: t.desde, hasta: Math.min(t.hasta, escrito.desde) }] : []),
    ...(t.hasta > escrito.hasta ? [{ desde: Math.max(t.desde, escrito.hasta), hasta: t.hasta }] : []),
  ]).sort((a, b) => b.desde - a.desde);
}

/** Los dos colores aprobados el 22/11. */
export const NIEBLA = '#EAF1F8';
export const ARENA = '#F7F1E6';

/** El día de una celda de «Fecha» leída sin formato, como serial de Sheets; `null` si no es una fecha. */
function serialDeCelda(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? Math.floor(v) : null;
  if (typeof v !== 'string') return null;
  const iso = isoDeTexto(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? serialDeFecha(iso) : null;
}

/**
 * Los colores de una pestaña, POR BLOQUE: cada día registrado toma el color siguiente al del día de
 * arriba, Niebla el primero (decisión del coordinador, 26/12/2026). Hasta entonces iban por fecha
 * —Niebla los días pares, Arena los impares— y una pestaña a la que le faltaban días dejaba dos días
 * seguidos del mismo color: Congelados no tiene el 18, 19 ni 20/12, y el 17 y el 21 salían los dos en
 * Arena.
 *
 * `columna` es la columna «Fecha» entera, leída SIN formato y ya ordenada (0 es el encabezado, que no
 * se pinta). Una fila sin fecha no se pinta ni cambia el color que sigue. Devuelve tramos
 * `[desde, hasta)` de índices de fila.
 */
export function coloresPorBloque(columna: readonly unknown[]): Array<{ desde: number; hasta: number; color: string }> {
  const bloques: Array<{ desde: number; hasta: number; dia: number }> = [];
  for (let i = 1; i < columna.length; i++) {
    const dia = serialDeCelda(columna[i]);
    if (dia === null) continue;
    const ultimo = bloques[bloques.length - 1];
    if (ultimo && ultimo.dia === dia && ultimo.hasta === i) ultimo.hasta = i + 1;
    else bloques.push({ desde: i, hasta: i + 1, dia });
  }
  return bloques.map((b, k) => ({ desde: b.desde, hasta: b.hasta, color: k % 2 === 0 ? NIEBLA : ARENA }));
}

/** Lo que devuelve `/api/respaldo-productividad` por pestaña. */
export interface EscritasPorPestana { escritas: number; reemplazadas: number; faltan: string[] }

/** «142 movimientos (Seco 88 · Chocolates 31 · Congelados 23) y 25 filas en el resumen por persona». */
export function textoRespaldoListo(e: Partial<Record<PestanaRespaldo, EscritasPorPestana>>): string {
  const n = (p: PestanaRespaldo) => e[p]?.escritas ?? 0;
  const pestanas = ['Seco', 'Chocolates', 'Congelados'] as const;
  const movs = pestanas.reduce((t, p) => t + n(p), 0);
  const partes = pestanas.filter(p => n(p) > 0).map(p => `${p} ${n(p)}`);
  const resumen = n('Resumen diario');
  return `${movs} ${movs === 1 ? 'movimiento' : 'movimientos'}${partes.length ? ` (${partes.join(' · ')})` : ''}`
    + ` y ${resumen} ${resumen === 1 ? 'fila' : 'filas'} en el resumen por persona`;
}

/** Cuántas filas que ya estaban de ese día se reemplazaron: registrar dos veces no duplica. */
export function filasReemplazadas(e: Partial<Record<PestanaRespaldo, EscritasPorPestana>>): number {
  return PESTANAS.reduce((t, p) => t + (e[p]?.reemplazadas ?? 0), 0);
}

/** Las columnas que la app escribe y alguna pestaña no tiene, sin repetir. */
export function columnasFaltantes(e: Partial<Record<PestanaRespaldo, EscritasPorPestana>>): string[] {
  return [...new Set(PESTANAS.flatMap(p => e[p]?.faltan ?? []))];
}
