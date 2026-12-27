// La visita de Mantención que le importa a la tienda: cuándo vienen, quién viene y quién lo hizo.
// Módulo puro. Mockup aprobado «14 · Tienda: cuándo vienen» («Vienen el lunes 21 · Pedro Rojas»,
// «Cerrada el sábado 19»), parte de las observaciones de Jesús del 24/12 («los tickets no
// muestran quién lo hizo»).
//
// La visita no está en la solicitud: está en el trabajo (`mant_trabajos`), que cuelga de una parada
// (`mant_paradas`), que cuelga de una ruta (`mant_rutas`, con el día y los técnicos). Un pedido
// puede pasar por más de una ruta —«no se pudo» y se reprograma—; a la tienda le sirve la última.

import { fechaChileDe } from '@/lib/fechaChile';
import type { FilaParada, FilaRuta, FilaTrabajo } from './filasRuta';

export interface VisitaMant {
  /** El día de la ruta, AAAA-MM-DD. */
  fecha: string;
  tecnicos: string[];
  /** Cuándo el técnico tocó «Llegué» en esa tienda. */
  llegadaEn: string | null;
  resultado: 'listo' | 'no_se_pudo' | null;
  resultadoEn: string | null;
  /** Quién marcó el trabajo: es el «lo hizo» que pedía Jesús. */
  resultadoPorNombre: string | null;
  cierreEn: string | null;
}

/**
 * La última visita de cada solicitud: la de la ruta más nueva y, el mismo día, el trabajo más nuevo.
 * Un trabajo cuya parada o ruta no llegó (se borró entre medio) no cuenta: sin día no hay visita.
 */
export function ultimasVisitas(
  trabajos: ReadonlyArray<Pick<FilaTrabajo, 'id' | 'parada_id' | 'solicitud_id' | 'resultado' | 'resultado_en' | 'resultado_por_nombre' | 'cierre_en'>>,
  paradas: ReadonlyArray<Pick<FilaParada, 'id' | 'ruta_id' | 'llegada_en'>>,
  rutas: ReadonlyArray<Pick<FilaRuta, 'id' | 'fecha' | 'tecnico_nombres'>>,
): Map<string, VisitaMant> {
  const parada = new Map(paradas.map(p => [p.id, p]));
  const ruta = new Map(rutas.map(r => [r.id, r]));
  const mejor = new Map<string, { visita: VisitaMant; trabajoId: number }>();
  for (const t of trabajos) {
    const p = parada.get(t.parada_id);
    const r = p ? ruta.get(p.ruta_id) : undefined;
    if (!p || !r) continue;
    const ya = mejor.get(t.solicitud_id);
    if (ya && (ya.visita.fecha > r.fecha || (ya.visita.fecha === r.fecha && ya.trabajoId > t.id))) continue;
    mejor.set(t.solicitud_id, {
      trabajoId: t.id,
      visita: {
        fecha: r.fecha,
        tecnicos: (r.tecnico_nombres ?? []).filter(n => !!n?.trim()),
        llegadaEn: p.llegada_en ?? null,
        resultado: t.resultado === 'listo' || t.resultado === 'no_se_pudo' ? t.resultado : null,
        resultadoEn: t.resultado_en ?? null,
        resultadoPorNombre: t.resultado_por_nombre?.trim() || null,
        cierreEn: t.cierre_en ?? null,
      },
    });
  }
  return new Map([...mejor].map(([id, x]) => [id, x.visita]));
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const diaDe = (fecha: string) => Date.parse(`${fecha}T12:00:00Z`);
const diferencia = (fecha: string, hoy: string) => Math.round((diaDe(fecha) - diaDe(hoy)) / 86_400_000);

/**
 * «hoy», «mañana», «ayer», «el lunes 28» (dentro de una semana) o «el 4/1» (más lejos, donde el
 * día de la semana ya confunde). `hoy` es la fecha de Chile.
 */
export function diaParaTienda(fecha: string, hoy: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(diaDe(fecha))) return '';
  const d = diferencia(fecha, hoy);
  if (d === 0) return 'hoy';
  if (d === 1) return 'mañana';
  if (d === -1) return 'ayer';
  const [, m, dia] = fecha.split('-').map(Number);
  if (Math.abs(d) <= 6) return `el ${DIAS[new Date(diaDe(fecha)).getUTCDay()]} ${dia}`;
  return `el ${dia}/${m}`;
}

/** «de hoy», «de ayer», «del lunes 21»: para «la visita del lunes 21». */
export function delDia(fecha: string, hoy: string): string {
  const d = diaParaTienda(fecha, hoy);
  if (!d) return '';
  return d.startsWith('el ') ? `del ${d.slice(3)}` : `de ${d}`;
}

/** El día de un instante (`timestamptz`), contado en Chile. */
export function diaDeInstante(iso: string, hoy: string): string {
  const fecha = fechaChileDe(iso);
  return fecha ? diaParaTienda(fecha, hoy) : '';
}

/** «Pedro Rojas», «Pedro Rojas y Luis Soto», «Ana, Pedro y Luis». */
export function listaDeNombres(nombres: readonly string[]): string {
  const n = nombres.map(x => x.trim()).filter(Boolean);
  if (n.length <= 1) return n[0] ?? '';
  return `${n.slice(0, -1).join(', ')} y ${n.at(-1)}`;
}
