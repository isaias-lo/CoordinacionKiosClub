// «Como la hoja del bono»: la pestaña «Bono» del respaldo, calculada con lo que la app ya tiene. Módulo puro.
//
// ── QUÉ ES ────────────────────────────────────────────────────────────────────────────────────
//
// Desde enero de 2027 el bono sale de la pestaña «Bono» de «Productividad pickers · Respaldo» (decisiones del 24 y
// 26/12/2026). Esta pestaña de Estadísticas muestra lo mismo, al día: las mismas fórmulas (`contenidoBono` en
// `planillaFormulas.ts`) sobre las filas que la pantalla ya cargó de Odoo, con las unidades como la hoja. De la hoja
// se lee solo lo que escribe la jefatura: quién es indefinido, quién termina el mes, el bloque si hace falta y los
// días especiales con su hora de salida. Maqueta aprobada: https://claude.ai/artifact/66yD3BDDoJ1URo2kZut79u.
//
// ── LO DECIDIDO EL 30/12/2026 ─────────────────────────────────────────────────────────────────
//
//   1. El período es el MES CALENDARIO; si la hoja tiene puesto otro, se avisa.
//   2. Al lado del cumplimiento del período va «a la fecha»: contra 6 h 30 por cada día hábil que ya pasó, hoy
//      entero. A mitad de mes el del período siempre se ve bajo.
//   3. Se ven los factores; los puntos y el monto NO (siguen en la hoja, para la jefatura).
//   4. Desde enero: diciembre se paga con la hoja de Mario.
//   5. La flecha contra el período anterior va con CPH (unidades hoja ÷ horas), aunque cueste pedir a Odoo las
//      unidades hoja de los dos períodos.
//
// ── LAS FÓRMULAS, UNA POR UNA (iguales a la hoja) ─────────────────────────────────────────────
//
//   Persona       una por clave (`claveDePersona`), sumando sus tres áreas, como «Todo».
//   Bloque        lo que escribió la jefatura; si no, «Congelados- Chocolate» si las horas de Chocolates más las de
//                 Congelados pasan las de Seco, y si no «Seco».
//   Meta          6,5 × días hábiles: lunes a viernes, menos feriados, y un día especial vale su parte.
//   Cumplimiento  MIN(horas ÷ meta; 1).        Factor horas  0,4 + 0,6 × cumplimiento.
//   CPH           unidades hoja ÷ horas.       Objetivo      el promedio de los CPH de Seco mayores que cero.
//   Factor ritmo  CPH ÷ objetivo, entre 0,75 y 10.
//   Mínimo        percentil 20 (como PERCENTILE de Sheets) de las unidades de Seco de quienes terminan el mes.
//   Cumple        «Congelados- Chocolate» siempre; Seco si llega al mínimo.
//
// ── SOLO EL EQUIPO EN LO IMPRESO (30/12/2026) ─────────────────────────────────────────────────
//
// La lista de «Bono» junta a todos los que pickearon: el 30/12 eran 46, y unos 19 son de otras áreas, practicantes o
// apoyos. Pedido del coordinador: al imprimir, solo su equipo —quien tiene «Sí» en «Indefinido» o en «Termina mes»—;
// los demás no se borran, quedan aparte (en «Todo» del respaldo y al final de la pestaña). Es solo qué se MUESTRA:
// las cuentas no cambian. El objetivo de CPH sigue siendo el promedio de todos los de Seco, como `contenidoBono`.
// Mientras nadie tenga una marca, el equipo es todos: si no, la pestaña y la hoja impresa saldrían vacías.

import type { PickerStatRow } from '../picking-types';
import type { Especialidad } from './especialidad';
import { claveDePersona } from './respaldoProductividad';

export type Bloque = 'Seco' | 'Congelados- Chocolate';

/** Una fila de «Días hábiles» de la hoja, ya leída. */
export interface DiaDeLaHoja {
  fecha: string;
  feriado: boolean;
  especial: boolean;
  /** La parte del día que vale (columna «Vale»). `null` si la hoja no la tiene: vale entero. */
  vale: number | null;
  /** «Hora de salida», tal cual. Vacía en un día especial = falta escribirla. */
  salida: string;
}

/** Lo que la jefatura marca a la derecha de «Bono» (P a T). */
export interface MarcaDeJefatura {
  persona: string;
  indefinido: string;
  terminaMes: string;
  bloque: string;
  /** Columna T: «Sí» si es del equipo de Auditoría (31/12/2026). Solo pinta la hoja impresa; no entra en ninguna cuenta. */
  auditoria?: string;
}

export const META_POR_DIA = 6.5;
const PISO_RITMO = 0.75, TOPE_RITMO = 10, PESO_HORAS = 0.6;

const diaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const siguiente = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Los días hábiles entre `desde` y `hasta`, los dos incluidos, como la fórmula de la hoja: NETWORKDAYS menos los
 * feriados, y cada día especial resta lo que NO vale (1 − vale). Un sábado o un feriado trabajado no suma días.
 */
export function diasHabiles(desde: string, hasta: string, dias: readonly DiaDeLaHoja[]): number {
  if (!desde || !hasta || hasta < desde) return 0;
  const feriados = new Set(dias.filter(d => d.feriado).map(d => d.fecha));
  let n = 0;
  for (let d = desde; d <= hasta; d = siguiente(d)) {
    const s = diaSemana(d);
    if (s !== 0 && s !== 6 && !feriados.has(d)) n += 1;
  }
  for (const d of dias) {
    // Un feriado ya no cuenta: si además está marcado como especial, restarlo otra vez dejaría la meta un día corta.
    if (d.especial && !d.feriado && d.fecha >= desde && d.fecha <= hasta) n -= 1 - (d.vale ?? 1);
  }
  return Math.round(n * 100) / 100;
}

/** El primer y el último día del mes de `iso`. */
export function mesDe(iso: string): { desde: string; hasta: string } {
  const [a, m] = iso.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return { desde: `${a}-${mm}-01`, hasta: `${a}-${mm}-${String(ultimo).padStart(2, '0')}` };
}

/**
 * ¿Lo que mira la pantalla es un mes calendario? Del día 1 hasta fin de mes, o hasta hoy si es el mes en curso («Este
 * mes» termina hoy). La pestaña del bono solo calcula sobre un mes (decisión del 30/12/2026).
 */
export function esUnMes(desde: string, hasta: string, hoy: string): boolean {
  const m = mesDe(hasta);
  return desde === m.desde && (hasta === m.hasta || (hasta === hoy && hoy < m.hasta));
}

/** El mes de `hasta` como lo pide la pantalla: del 1 al último día, o hasta hoy si todavía no termina. */
export function mesParaPedir(hasta: string, hoy: string): { desde: string; hasta: string } {
  const m = mesDe(hasta);
  return { desde: m.desde, hasta: hoy < m.hasta && hoy >= m.desde ? hoy : m.hasta };
}

/** PERCENTILE de Sheets (el inclusivo): interpola entre los dos valores vecinos. Vacío → 0, como el IFERROR. */
export function percentil(valores: readonly number[], p: number): number {
  const xs = [...valores].sort((a, b) => a - b);
  if (xs.length === 0) return 0;
  const r = p * (xs.length - 1);
  const i = Math.floor(r);
  return i + 1 < xs.length ? xs[i] + (xs[i + 1] - xs[i]) * (r - i) : xs[i];
}

export interface FilaBono {
  persona: string;
  clave: string;
  bloque: Bloque;
  /** «Sí», «No» o vacío, como lo escribió la jefatura. */
  indefinido: string;
  terminaMes: string;
  unidades: number;
  horas: number;
  /** Del período: MIN(horas ÷ meta; 1). */
  cumplimiento: number;
  /** Contra lo que ya corresponde a hoy, sin tope: 1,2 = 20 % sobre lo de hoy. */
  aLaFecha: number;
  factorHoras: number;
  cph: number;
  factorRitmo: number;
  cumpleMinimo: boolean;
  /** CPH del período anterior; `null` si no hay. */
  cphAnterior: number | null;
  /** Lo que conviene mirar de esta fila. */
  avisos: Array<'ritmo-al-piso' | 'horas-bajas' | 'pocas-horas'>;
  /** «Sí» en «Indefinido» o en «Termina mes»: sale en lo impreso. Ver la cabecera. */
  delEquipo: boolean;
  /** Movimientos y SKU (productos por movimiento) del período, sumando sus áreas. Solo para la hoja impresa. */
  pedidos: number;
  sku: number;
  /** «Sí» en la columna T de «Bono»: en la hoja impresa va en gris. */
  deAuditoria: boolean;
  /**
   * El recuadro de la hoja impresa (31/12/2026): Seco, o, dentro del bloque «Congelados- Chocolate», el área donde tuvo
   * más horas (empate: Chocolate). Solo separa lo impreso: el bloque y las cuentas siguen siendo uno.
   */
  areaImpresa: 'Seco' | 'Chocolate' | 'Congelados';
}

/** Lo que dice cada aviso, en pantalla y en papel. */
export const TEXTO_DEL_AVISO: Record<FilaBono['avisos'][number], string> = {
  'ritmo-al-piso': 'ritmo al piso',
  'horas-bajas': 'horas bajas a la fecha',
  'pocas-horas': 'pocas horas en el período',
};

export interface TablaBono {
  filas: FilaBono[];
  meta: number;
  metaALaFecha: number;
  diasHabiles: number;
  diasHabilesALaFecha: number;
  objetivo: number;
  minimo: number;
  /** Nadie de Seco tiene «Termina mes» = «Sí»: el mínimo da 0 y nadie cumple las condiciones. */
  sinTerminaMes: boolean;
  /** Personas del bono sin marcar «Indefinido» o «Termina mes» (ni «Sí» ni «No»). */
  sinMarcar: string[];
  /** Alguien tiene «Sí» en «Indefinido» o en «Termina mes». Sin eso, el equipo es todos (ver `partirPorEquipo`). */
  conEquipo: boolean;
}

export interface EntradaBono {
  /** Las filas de la pantalla dentro de cada área (`porEspecialidad`), con `unidadesHoja`. */
  porEspecialidad: Partial<Record<Especialidad, readonly PickerStatRow[]>>;
  /** Lo mismo del período anterior, para el CPH anterior. */
  porEspecialidadAnterior?: Partial<Record<Especialidad, readonly PickerStatRow[]>> | null;
  marcas: readonly MarcaDeJefatura[];
  dias: readonly DiaDeLaHoja[];
  desde: string;
  hasta: string;
  /** Hoy, en ISO de Chile: «a la fecha» cuenta hoy entero. */
  hoy: string;
}

/** Horas y unidades hoja de cada persona en cada área, por clave. */
function porPersona(por: EntradaBono['porEspecialidad']) {
  const m = new Map<string, { persona: string; u: number; ops: number; sku: number; h: Record<Especialidad, number> }>();
  for (const esp of ['seco', 'chocolates', 'congelados'] as const) {
    for (const r of por[esp] ?? []) {
      const clave = claveDePersona(r.name);
      if (!clave) continue;
      const p = m.get(clave) ?? { persona: r.name.replace(/\s*\(\s*apoyo\s*\)\s*$/i, '').trim(), u: 0, ops: 0, sku: 0,
        h: { seco: 0, chocolates: 0, congelados: 0 } };
      p.u += r.unidadesHoja ?? 0;
      p.ops += r.ops ?? 0;
      p.sku += r.lineCount ?? 0;
      p.h[esp] += (r.totalMinutes ?? 0) / 60;
      m.set(clave, p);
    }
  }
  return m;
}

const esSi = (s: string) => s.trim() === 'Sí';
const marcado = (s: string) => s.trim() === 'Sí' || s.trim() === 'No';

/** Del equipo: «Sí» con tilde en «Indefinido» o en «Termina mes», como lo comparan las fórmulas de la hoja. */
export function esDelEquipo(m: { indefinido: string; terminaMes: string }): boolean {
  return esSi(m.indefinido) || esSi(m.terminaMes);
}

/**
 * Las filas del equipo (las que se imprimen) y las de fuera, en el orden de la tabla. Mientras nadie tenga una marca,
 * el equipo es todos.
 */
export function partirPorEquipo(t: Pick<TablaBono, 'filas' | 'conEquipo'>): { equipo: FilaBono[]; fuera: FilaBono[] } {
  if (!t.conEquipo) return { equipo: [...t.filas], fuera: [] };
  return { equipo: t.filas.filter(f => f.delEquipo), fuera: t.filas.filter(f => !f.delEquipo) };
}

/** La flecha del CPH contra el período anterior, como texto: «▲ 12 %», «= igual» o «—». */
export function textoVsAnterior(f: Pick<FilaBono, 'cph' | 'cphAnterior'>): string {
  if (f.cphAnterior === null || f.cphAnterior <= 0 || f.cph <= 0) return '—';
  const d = (f.cph - f.cphAnterior) / f.cphAnterior;
  if (Math.abs(d) < 0.005) return '= igual';
  return `${d > 0 ? '▲' : '▼'} ${Math.round(Math.abs(d) * 100)} %`;
}

/** La tabla de la pestaña, con las fórmulas de la hoja. Sin puntos ni monto (decisión del 30/12/2026). */
export function tablaBono(e: EntradaBono): TablaBono {
  const marcaDe = new Map(e.marcas.map(x => [x.persona.trim().toLocaleLowerCase('es'), x]));
  const dh = diasHabiles(e.desde, e.hasta, e.dias);
  const dhHoy = diasHabiles(e.desde, e.hoy < e.hasta ? e.hoy : e.hasta, e.dias);
  const meta = META_POR_DIA * dh, metaHoy = META_POR_DIA * dhHoy;
  const anteriores = e.porEspecialidadAnterior ? porPersona(e.porEspecialidadAnterior) : null;

  const base = [...porPersona(e.porEspecialidad)].map(([clave, p]) => {
    const marca = marcaDe.get(p.persona.toLocaleLowerCase('es'));
    const horas = p.h.seco + p.h.chocolates + p.h.congelados;
    const escrito = (marca?.bloque ?? '').trim();
    const bloque: Bloque = escrito === 'Seco' || escrito === 'Congelados- Chocolate' ? escrito
      : p.h.chocolates + p.h.congelados > p.h.seco ? 'Congelados- Chocolate' : 'Seco';
    const ant = anteriores?.get(clave);
    const horasAnt = ant ? ant.h.seco + ant.h.chocolates + ant.h.congelados : 0;
    return {
      clave, persona: p.persona, bloque, unidades: p.u, horas,
      indefinido: (marca?.indefinido ?? '').trim(), terminaMes: (marca?.terminaMes ?? '').trim(),
      cph: horas > 0 ? p.u / horas : 0,
      cphAnterior: ant && horasAnt > 0 ? ant.u / horasAnt : null,
      pedidos: p.ops, sku: p.sku, deAuditoria: esSi(marca?.auditoria ?? ''),
      areaImpresa: (bloque === 'Seco' ? 'Seco' : p.h.congelados > p.h.chocolates ? 'Congelados' : 'Chocolate') as FilaBono['areaImpresa'],
    };
  });

  const seco = base.filter(f => f.bloque === 'Seco');
  const cphs = seco.map(f => f.cph).filter(c => c > 0);
  const objetivo = cphs.length ? cphs.reduce((t, c) => t + c, 0) / cphs.length : 0;
  const deFinDeMes = seco.filter(f => esSi(f.terminaMes) && f.unidades > 0).map(f => f.unidades);
  const minimo = percentil(deFinDeMes, 0.2);

  const filas: FilaBono[] = base.map(f => {
    const cumplimiento = meta > 0 ? Math.min(f.horas / meta, 1) : 0;
    const aLaFecha = metaHoy > 0 ? f.horas / metaHoy : 0;
    const factorRitmo = objetivo > 0 ? Math.max(PISO_RITMO, Math.min(TOPE_RITMO, f.cph / objetivo)) : PISO_RITMO;
    const avisos: FilaBono['avisos'] = [];
    if (f.bloque === 'Seco' && factorRitmo <= PISO_RITMO) avisos.push('ritmo-al-piso');
    if (f.horas >= 5 && f.bloque === 'Seco' && aLaFecha < 0.8) avisos.push('horas-bajas');
    if (f.horas < 5) avisos.push('pocas-horas');
    return {
      ...f, cumplimiento, aLaFecha, factorHoras: (1 - PESO_HORAS) + PESO_HORAS * cumplimiento, factorRitmo,
      cumpleMinimo: f.bloque === 'Congelados- Chocolate' || f.unidades >= minimo, avisos, delEquipo: esDelEquipo(f),
    };
  }).sort((a, b) => b.unidades - a.unidades || a.persona.localeCompare(b.persona));

  return {
    filas, meta, metaALaFecha: metaHoy, diasHabiles: dh, diasHabilesALaFecha: dhHoy, objetivo, minimo,
    sinTerminaMes: deFinDeMes.length === 0,
    sinMarcar: filas.filter(f => !marcado(f.indefinido) || !marcado(f.terminaMes)).map(f => f.persona),
    conEquipo: filas.some(f => f.delEquipo),
  };
}
