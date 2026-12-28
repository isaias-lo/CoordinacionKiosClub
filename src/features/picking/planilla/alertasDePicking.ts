// Las dos alertas de la Planilla: una tanda abierta más de 2 h 30 y una cuenta sin tanda más de 15
// minutos después de validar. Módulo puro: entran los movimientos crudos del día y el reloj, salen
// las dos listas.
//
// ── QUÉ SE DECIDIÓ (24/12/2026, aprobado el 26/12) ────────────────────────────────────────────
//
// Pedido del coordinador sobre la revisión de Estadísticas: «me exigen estar detrás de la gente, y
// prefiero ver la alerta y decidir yo si preocupa». Las dos van en rojo en la Planilla de hoy.
//
// ── LAS TRES ÁREAS, NO SOLO SECO ──────────────────────────────────────────────────────────────
//
// La Planilla dibuja solo Seco (`movimientosDesdeOdoo` descarta Congelados), pero `planilla_dia`
// trae TODOS los movimientos de Despacho Tiendas del día. Por eso esto lee los crudos, antes de ese
// descarte: la alerta de 2 h 30 se decidió para Seco, Chocolates y Congelados.
//
// ── LA TANDA ABIERTA (2 h 30) ─────────────────────────────────────────────────────────────────
//
// Se mide como en Estadísticas (`seguimiento/tandasDeTrabajo.ts`): desde la asignación más temprana
// de sus movimientos —o la creación de la tanda cuando Odoo no llenó la hora, ver
// `horaDeAsignacion`—, y está abierta mientras le quede un movimiento sin validar. Es una ALERTA, no
// el tope: el tope de 7 h (#935) decide qué tiempo no cuenta; esto avisa para ir a ver. En Seco son
// unas 15 al día (medido del 01 al 24/12/2026), así que cada una dice sus SKU: «150 SKU · hace
// 2 h 45» se lee distinto que «20 SKU · hace 2 h 45».
//
// ── SIN TANDA (15 minutos) ────────────────────────────────────────────────────────────────────
//
// Una cuenta que validó y no tiene nada asignado. Medido del 01 al 23/12/2026: el hueco entre tandas
// promedia 37 minutos por día y persona, y a los 15 minutos serían unas 36 alertas al día en el CD.
//
// «¿colación?» si el hueco empieza entre las 12:00 y las 16:00 y la cuenta todavía no tuvo ese día
// un hueco de 40 minutos o más en ese horario: la colación medida dura 59 minutos, sobre todo de 13
// a 14 h, y sin la marca la alerta culparía a alguien que está almorzando.
//
// ── SOLO MIENTRAS QUEDE ALGO POR ASIGNAR (decidido el 27/12/2026) ─────────────────────────────
//
// «Sin tanda» avisa solo si en el área de esa cuenta —Seco, Chocolates o Congelados— todavía queda
// algo por asignar. Con todo asignado, quien termina no tiene qué tomar y la alerta solo suma ruido:
// el 24/12, de 12:30 a 13:30, habría marcado a 17 a 28 personas que ya habían terminado, mientras
// otras seguían cerrando sus tandas. Pedido del coordinador: si ya todo está asignado no aparecen más
// alertas entre tandas, solo se ven los tiempos de quienes están terminando. La de 2 h 30 sigue igual.
//
// «Por asignar» es lo mismo que cuenta la barra de avance de la Planilla (`avanceAsignacion`): un
// movimiento sin nadie, sin responsable o a nombre de la cuenta que lo creó y sin darse
// (`aunSinDar`). Solo con stock (`assigned`): lo que espera stock no se puede asignar y la Planilla
// tampoco lo cuenta como trabajo. Va por área y no para todo el CD: lo que falta en Congelados no
// tiene por qué dejar en rojo a quien terminó en Seco.
//
// No avisa al terminar el día: ni después del fin del turno, ni por una validación de la última
// media hora del turno, ni cuando en todo el CD no se valida nada hace 45 minutos. Lo último es la
// regla de los días especiales del 26/12 (salida = último movimiento validado + 45 min): el 24/12 se
// salió a las 14:00 y sin esto la Planilla habría avisado de todos hasta la noche.

import { odooDateToISO } from '@/lib/fechaChile';
import { resolveStoreCode } from '@/features/picking/picking-utils';
import { especialidadDeOrigin, type Especialidad } from '@/features/picking/seguimiento/especialidad';
import { aunSinDar, type MovimientoOdoo } from './desdeOdoo';

/** Más de esto abierta, en minutos, es alerta (2 h 30). */
export const ALERTA_TANDA_MINUTOS = 150;
/** Sin tanda desde la última validación, en minutos. */
export const ALERTA_SIN_TANDA_MINUTOS = 15;
/** Una colación empieza en este horario de Chile (minutos desde las 00:00: 12:00 a 16:00). */
export const COLACION_DESDE = 12 * 60;
export const COLACION_HASTA = 16 * 60;
/** Un hueco de al menos esto dentro del horario de colación ES la colación. */
export const COLACION_MINIMA = 40;
/** Sin ninguna validación en el CD en este tiempo, el día terminó. */
export const FIN_SIN_VALIDAR = 45;
/** Una validación en esta última parte del turno es el cierre del día, no un hueco. */
export const CIERRE_DEL_TURNO = 30;
/**
 * Fin del turno por día de la semana (0 = domingo), en minutos desde las 00:00 de Chile: lunes
 * 18:30, martes a jueves 17:30, viernes 16:00. Sábado y domingo no tienen turno fijo: ahí manda la
 * regla de los 45 minutos sin validar.
 */
export const FIN_DE_TURNO: Readonly<Record<number, number | null>> = {
  0: null, 1: 18 * 60 + 30, 2: 17 * 60 + 30, 3: 17 * 60 + 30, 4: 17 * 60 + 30, 5: 16 * 60, 6: null,
};

export interface TandaLarga {
  tanda: string;
  /** Las cuentas de sus movimientos sin validar. Casi siempre una. */
  cuentas: string[];
  especialidad: Especialidad;
  tiendas: string[];
  /** Los SKU de la tanda entera: lo validado y lo que falta. */
  sku: number;
  /** Desde cuándo, en milisegundos. */
  desde: number;
  minutos: number;
}

export interface SinTanda {
  cuenta: string;
  /** El área de su última tanda. */
  especialidad: Especialidad;
  ultimaTienda: string;
  /** La tanda de lo último que validó: tocar su nombre lleva a esa celda de la Planilla (28/12/2026). Ver
   *  `irAlMovimiento.ts`. */
  ultimaTanda: string;
  /** Cuándo validó lo último, en milisegundos. */
  validadaEn: number;
  minutos: number;
  /** El hueco puede ser la colación: empezó entre las 12:00 y las 16:00 y todavía no almorzó. */
  colacion: boolean;
}

export interface AlertasDePicking {
  tandasLargas: TandaLarga[];
  sinTanda: SinTanda[];
}

/** Odoo → milisegundos, o `null`. */
function aMs(crudo: string | null | undefined): number | null {
  const iso = odooDateToISO(crudo ?? null);
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

const minutoDe = (ms: number) => Math.floor(ms / 60000);

const RELOJ_CHILE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
});
const DIA_SEMANA: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** La fecha, la hora (en minutos desde las 00:00) y el día de la semana de Chile de un instante. */
export function relojChile(ms: number): { fecha: string; minutos: number; diaSemana: number } {
  const p = Object.fromEntries(RELOJ_CHILE.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return {
    fecha: `${p.year}-${p.month}-${p.day}`,
    minutos: Number(p.hour) * 60 + Number(p.minute),
    diaSemana: DIA_SEMANA[p.weekday] ?? 0,
  };
}

/** Lo que cuenta como trabajo de tanda: con cuenta, en una tanda y dado a alguien. */
function deTanda(m: MovimientoOdoo): boolean {
  return !!m.responsable && !!(m.tanda ?? '').trim() && m.estado !== 'cancel' && !aunSinDar(m);
}

const sinValidar = (m: MovimientoOdoo) => m.estado !== 'done';

const tiendaDe = (m: MovimientoOdoo) =>
  resolveStoreCode({ toLocation: m.toLocation, origin: m.origin, partner: m.partner }) ?? '';

/** Los lapsos ocupados, unidos donde se pisan, ordenados. */
function unir(lapsos: Array<[number, number]>): Array<[number, number]> {
  const orden = [...lapsos].sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  for (const [a, b] of orden) {
    const ultimo = out[out.length - 1];
    if (ultimo && a <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * Las dos alertas de hoy. `crudos` son los movimientos de `planilla_dia`, de las tres áreas; `ahora`
 * es el reloj de la Planilla.
 */
export function alertasDePicking(crudos: readonly MovimientoOdoo[], ahora: Date): AlertasDePicking {
  const msAhora = ahora.getTime();
  const hoy = relojChile(msAhora);
  // Una vez por movimiento: la Planilla pide hoy Y el día de cada apertura, y lo que se programó para
  // la apertura y se valida hoy llega en las dos consultas. Sin esto sus SKU contarían doble.
  const vistos = new Set<string>();
  const ops = crudos.filter(m => {
    if (!deTanda(m)) return false;
    if (!m.ref) return true;
    if (vistos.has(m.ref)) return false;
    vistos.add(m.ref);
    return true;
  });

  // Las tandas, con todos sus movimientos: los validados también dicen desde cuándo corre.
  const porTanda = new Map<string, MovimientoOdoo[]>();
  for (const m of ops) {
    const t = (m.tanda ?? '').trim();
    const lista = porTanda.get(t);
    if (lista) lista.push(m); else porTanda.set(t, [m]);
  }

  const lapsoDe = (lista: readonly MovimientoOdoo[]): { desde: number; hasta: number | null } | null => {
    const inicios = lista.map(m => aMs(m.asignadoEn)).filter((x): x is number => x !== null);
    if (inicios.length === 0) return null;
    const abierta = lista.some(sinValidar);
    const fines = lista.map(m => aMs(m.validadoEn)).filter((x): x is number => x !== null);
    return { desde: Math.min(...inicios), hasta: abierta || fines.length === 0 ? null : Math.max(...fines) };
  };

  // ── 1. Tandas abiertas más de 2 h 30 ──
  const tandasLargas: TandaLarga[] = [];
  for (const [tanda, lista] of porTanda) {
    const lapso = lapsoDe(lista);
    if (!lapso || lapso.hasta !== null) continue;
    const minutos = minutoDe(msAhora) - minutoDe(lapso.desde);
    if (minutos <= ALERTA_TANDA_MINUTOS) continue;
    tandasLargas.push({
      tanda,
      cuentas: [...new Set(lista.filter(sinValidar).map(m => m.responsable))].sort(),
      especialidad: especialidadDeOrigin(lista[0].origin),
      tiendas: [...new Set(lista.map(tiendaDe).filter(Boolean))].sort(),
      sku: lista.reduce((s, m) => s + (m.registros || 0), 0),
      desde: lapso.desde,
      minutos,
    });
  }
  tandasLargas.sort((a, b) => b.minutos - a.minutos || a.tanda.localeCompare(b.tanda));

  // ── 2. Sin tanda hace más de 15 minutos ──
  const validadas = ops.filter(m => m.estado === 'done')
    .map(m => ({ m, en: aMs(m.validadoEn) }))
    .filter((x): x is { m: MovimientoOdoo; en: number } => x.en !== null && relojChile(x.en).fecha === hoy.fecha);
  const ultimaDelCD = validadas.reduce((max, x) => Math.max(max, x.en), -Infinity);
  const finDeTurno = FIN_DE_TURNO[hoy.diaSemana] ?? null;
  const diaTerminado = !Number.isFinite(ultimaDelCD)
    || minutoDe(msAhora) - minutoDe(ultimaDelCD) >= FIN_SIN_VALIDAR
    || (finDeTurno !== null && hoy.minutos >= finDeTurno);

  // Las áreas donde todavía queda algo por asignar (ver la cabecera). En las demás nadie sale.
  const areasConPendientes = new Set<Especialidad>(crudos
    .filter(m => m.estado === 'assigned' && (!(m.responsable ?? '').trim() || aunSinDar(m)))
    .map(m => especialidadDeOrigin(m.origin)));

  const sinTanda: SinTanda[] = [];
  if (!diaTerminado) {
    const porCuenta = new Map<string, MovimientoOdoo[]>();
    for (const m of ops) {
      const lista = porCuenta.get(m.responsable);
      if (lista) lista.push(m); else porCuenta.set(m.responsable, [m]);
    }

    for (const [cuenta, suyos] of porCuenta) {
      // Con algo asignado no está sin tanda.
      if (suyos.some(sinValidar)) continue;
      const ultima = validadas.filter(x => x.m.responsable === cuenta)
        .reduce<{ m: MovimientoOdoo; en: number } | null>((u, x) => (!u || x.en > u.en ? x : u), null);
      if (!ultima) continue;
      const especialidad = especialidadDeOrigin(ultima.m.origin);
      if (!areasConPendientes.has(especialidad)) continue;
      const minutos = minutoDe(msAhora) - minutoDe(ultima.en);
      if (minutos < ALERTA_SIN_TANDA_MINUTOS) continue;
      const empezo = relojChile(ultima.en).minutos;
      if (finDeTurno !== null && empezo >= finDeTurno - CIERRE_DEL_TURNO) continue;

      // ¿Ya almorzó? Un hueco de 40 minutos o más que empezó entre las 12:00 y las 16:00, ANTES de este.
      const lapsos = [...new Set(suyos.map(m => (m.tanda ?? '').trim()))]
        .map(t => lapsoDe(porTanda.get(t) ?? []))
        .filter((l): l is { desde: number; hasta: number } => !!l && l.hasta !== null
          && relojChile(l.hasta).fecha === hoy.fecha)
        .map(l => [l.desde, l.hasta] as [number, number]);
      const ocupado = unir(lapsos);
      let yaAlmorzo = false;
      for (let i = 1; i < ocupado.length; i++) {
        const inicioHueco = ocupado[i - 1][1];
        const largo = minutoDe(ocupado[i][0]) - minutoDe(inicioHueco);
        const h = relojChile(inicioHueco).minutos;
        if (largo >= COLACION_MINIMA && h >= COLACION_DESDE && h < COLACION_HASTA) { yaAlmorzo = true; break; }
      }

      sinTanda.push({
        cuenta,
        especialidad,
        ultimaTienda: tiendaDe(ultima.m),
        ultimaTanda: (ultima.m.tanda ?? '').trim(),
        validadaEn: ultima.en,
        minutos,
        colacion: !yaAlmorzo && empezo >= COLACION_DESDE && empezo < COLACION_HASTA,
      });
    }
  }
  sinTanda.sort((a, b) => b.minutos - a.minutos || a.cuenta.localeCompare(b.cuenta));

  return { tandasLargas, sinTanda };
}
