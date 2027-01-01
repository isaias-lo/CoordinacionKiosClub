// La línea «Calidad de los datos» de Estadísticas. Módulo puro.
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// Cuánto de lo que se ve está bien medido vivía solo en «Control» del respaldo: cuántas operaciones tienen hora,
// cuántas tienen a la persona segura, qué cuentas usaron dos personas. En la pantalla no se veía, y un ranking con
// un tercio de las operaciones sin hora se lee igual de firme que uno completo. El coordinador aprobó el 28/12/2026
// la línea arriba de las cifras (maqueta «Bodega y Estadísticas», https://claude.ai/artifact/SFxhUGNP1taLkmSifUVzSg).
//
// «Persona segura» es la MISMA cuenta que «Control» del respaldo: anotado, registro de olas o la única persona que
// usó esa cuenta ese día (`VIAS_SEGURAS` en `respaldoProductividad.ts`). Así la pantalla y el respaldo no dicen dos
// porcentajes distintos para lo mismo.
//
// Es del período entero, no del chip: las operaciones sin hora y la hoja de olas no son de una especialidad. Por eso
// las filas que entran son TODAS las de Odoo, también las de cuentas fuera de la lista de pickers (31/12/2026): las
// operaciones sin hora ya las contaban, y dividirlas por las de la tabla daba un porcentaje más bajo que el real. La
// pantalla dice ese alcance al lado del título.
//
// «Sin responsable» (31/12/2026): el servidor las contaba y nadie las mostraba. No están en ninguna fila, así que sin
// decirlo el total de la pantalla no calza con Odoo y no se sabe por qué.

import type { PickerStatRow } from '../picking-types';
import type { Via } from './atribucion';

export interface ItemCalidad {
  texto: string;
  /** `ok` en verde; `aviso` en ámbar, para ir a mirar. */
  tono: 'ok' | 'aviso';
  ayuda: string;
}

const VIAS_SEGURAS: readonly Via[] = ['anotado', 'registro', 'misma-cuenta'];
/** Desde aquí se avisa: lo medido en noviembre fue 92% con hora y 82% con la persona del registro. */
const MIN_CON_HORA = 90;
const MIN_PERSONA_SEGURA = 80;

const pct = (parte: number, total: number) => Math.round((parte / total) * 100);

export function calidadDeLosDatos(
  rows: readonly PickerStatRow[], sinMedir: number, registroOlas: boolean | undefined, sinResponsable = 0,
): ItemCalidad[] {
  const items: ItemCalidad[] = [];
  const ops = rows.reduce((s, r) => s + (r.ops || 0), 0);
  if (ops > 0) {
    const conHora = pct(Math.max(0, ops - Math.max(0, sinMedir)), ops);
    items.push({
      texto: `${conHora}% de las operaciones con hora`, tono: conHora >= MIN_CON_HORA ? 'ok' : 'aviso',
      ayuda: 'Las que no tienen hora de asignación en Odoo cuentan en «Operaciones», pero no en el ritmo ni en las horas.',
    });
  }

  // De dónde salió el nombre: lo trae cada fila desde el #838. Un cache viejo no lo trae y no se dice nada.
  let seguras = 0, conVia = 0;
  for (const r of rows) for (const [via, n] of Object.entries(r.atribucion ?? {})) {
    const v = Number(n) || 0;
    conVia += v;
    if (VIAS_SEGURAS.includes(via as Via)) seguras += v;
  }
  if (conVia > 0) {
    const p = pct(seguras, conVia);
    items.push({
      texto: `${p}% con la persona segura`, tono: p >= MIN_PERSONA_SEGURA ? 'ok' : 'aviso',
      ayuda: 'Lo anotado en Picking o en la Planilla, la fila del registro de olas, o la única persona que usó esa cuenta ese día. Es la misma «Persona segura» de «Control» en el respaldo.',
    });
  }

  if (sinResponsable > 0) {
    items.push({
      texto: `${sinResponsable.toLocaleString('es-CL')} ${sinResponsable === 1 ? 'operación' : 'operaciones'} sin responsable`,
      tono: 'aviso',
      ayuda: 'En Odoo no tienen a nadie asignado: no suman en ninguna fila ni en los totales.',
    });
  }

  // Una cuenta en dos filas: dos personas trabajaron con la misma pistola en el período.
  const personas = new Map<string, Set<string>>();
  for (const r of rows) for (const c of r.cuentas ?? []) {
    const s = personas.get(c) ?? new Set<string>();
    s.add(r.name);
    personas.set(c, s);
  }
  const compartidas = [...personas].filter(([, s]) => s.size > 1).sort(([a], [b]) => a.localeCompare(b));
  if (rows.some(r => (r.cuentas ?? []).length > 0)) {
    items.push(compartidas.length > 0
      ? { texto: `${compartidas.length} ${compartidas.length === 1 ? 'cuenta' : 'cuentas'} con dos personas`, tono: 'aviso',
          ayuda: compartidas.map(([c, s]) => `${c}: ${[...s].sort().join(', ')}`).join(' · ') }
      : { texto: 'Ninguna cuenta con dos personas', tono: 'ok', ayuda: 'Cada cuenta de Odoo la usó una sola persona en el período.' });
  }

  if (registroOlas === false) {
    items.push({ texto: 'La hoja de olas no respondió', tono: 'aviso',
      ayuda: 'Los nombres son los dueños actuales de cada cuenta, no los del registro. «Actualizar datos» lo vuelve a intentar.' });
  } else if (registroOlas === true) {
    items.push({ texto: 'Registro de olas leído', tono: 'ok', ayuda: 'Los nombres salen de la hoja de olas de la jefatura.' });
  }
  return items;
}
