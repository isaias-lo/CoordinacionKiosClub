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
// se escriben de nuevo (`filasDeLaFecha`). Los colores alternan por fecha (`colorDeFecha`).

import type { PedidoDeEstadisticas } from '../picking-types';
import { odooDateToISO } from '@/lib/fechaChile';
import { etiquetaAbastecimientoEspecial } from '@/features/despacho/shared/aperturaOdoo';
import { serialDeFecha } from '../planilla/registroOlas';
import { textoComoSeSupo } from './desgloseDePedidos';
import { ESPECIALIDADES, NOMBRE_ESPECIALIDAD, especialidadDeOrigin, type Especialidad } from './especialidad';
import { chipsDeAtribucion } from './puestosTabla';
import type { RendimientoPicker } from './rendimiento';

export type ValorCelda = string | number;
export type FilaRespaldo = Readonly<Record<string, ValorCelda>>;
export type PestanaRespaldo = 'Seco' | 'Chocolates' | 'Congelados' | 'Resumen diario';
export const PESTANAS: readonly PestanaRespaldo[] = ['Seco', 'Chocolates', 'Congelados', 'Resumen diario'];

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
 * cuenta dos veces el mismo pedido.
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
    res[pestana].push(pestana === 'Congelados'
      ? {
          ...base,
          'Parte': redondear(parte, 2),
          'Productos': p.lineas,
          'Unidades': p.unidades,
          'Productos de la parte': redondear(p.lineas * parte, 1),
          'Unidades de la parte': redondear(p.unidades * parte, 1),
        }
      : { ...base, 'Productos': redondear(p.lineas * parte, 1), 'Unidades': redondear(p.unidades * parte, 1) });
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
 * «Seg / producto» va en SEGUNDOS y como número: con `USER_ENTERED`, Sheets lee «0:56» como 56
 * MINUTOS. Las horas van en horas con dos decimales por lo mismo.
 */
export function filasDeResumen(
  porEspecialidad: Partial<Record<Especialidad, readonly RendimientoPicker[]>>, fecha: string, cuando: string,
): FilaRespaldo[] {
  const filas: FilaRespaldo[] = [];
  for (const esp of ESPECIALIDADES) {
    const delGrupo = [...(porEspecialidad[esp] ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    for (const f of delGrupo) {
      const horas = f.totalMinutes / 60;
      filas.push({
        'Fecha': fecha,
        'Persona': f.apoyo ? `${f.name} (Apoyo)` : f.name,
        'Especialidad': NOMBRE_ESPECIALIDAD[esp],
        'Cuenta': (f.cuentas ?? []).join(', '),
        'Movimientos': redondear(f.ops, 1),
        'Productos': redondear(f.lineCount, 1),
        'Unidades': redondear(f.units, 1),
        'Horas reales': redondear(horas, 2),
        'Productos / h': f.lph !== undefined ? redondear(f.lph, 1) : horas > 0 ? redondear(f.lineCount / horas, 1) : '',
        'Seg / producto': redondear(f.avgSecondsPerLine, 0),
        'Unidades / h': redondear(f.cph, 0),
        'Cómo se atribuyó': textoAtribucion(f.atribucion),
        'Registrado el': cuando,
      });
    }
  }
  return filas;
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

/** Los dos colores aprobados el 22/11, alternados por fecha: Niebla los días pares, Arena los impares. */
export const NIEBLA = '#EAF1F8';
export const ARENA = '#F7F1E6';
export function colorDeFecha(fecha: string): string {
  return serialDeFecha(fecha) % 2 === 0 ? NIEBLA : ARENA;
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
