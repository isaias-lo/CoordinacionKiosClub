// Lo que la pantalla de Estadísticas dice de su propia carga: de cuándo son los números y qué no llegó. Módulo
// puro: lo dibuja `VistaEstadisticas.tsx`.
//
// ── POR QUÉ (revisión de Estadísticas del 21/12/2026, aprobado el 27/12) ──────────────────────
//
// La pantalla guarda lo último que cargó y lo vuelve a mostrar al abrirla, sin avisar. «Actualizado» estaba al
// pie del gráfico, y desaparecía al ocultarlo: se podían mirar los números de «Este mes» cargados ayer como si
// fueran de hoy. Ahora va arriba, y en ámbar cuando son de otro día y el período seguía abierto al cargarlos
// (después pudo entrar trabajo). Un período ya cerrado al cargarlo no se pone en ámbar: no tiene nada nuevo.
//
// Y cuatro cosas podían fallar sin que nada lo dijera: el período anterior (sin él no hay flechas), la tabla de
// nombres (las filas salen con la cuenta de Odoo), lo anotado en Picking y en la Planilla (los nombres caen al
// registro y al dueño de la cuenta) y las unidades como la hoja. La pantalla seguía andando —está bien que
// siga—, pero sin decir que le faltaba algo.

import { fechaChileDe, fmtHoraChile } from '@/lib/fechaChile';

export interface EstadoActualizado {
  texto: string;
  /** Los números pueden estar atrasados: son de otro día y el período seguía abierto al cargarlos. */
  viejo: boolean;
  ayuda: string;
}

/**
 * «Actualizado hoy a las 22:41» o «Actualizado el 26/12 a las 18:05», en ámbar si está atrasado. `null` si
 * todavía no se cargó nada.
 */
export function estadoDeActualizado(
  cargadoEn: string | null | undefined, ahora: Date, hasta: string,
): EstadoActualizado | null {
  if (!cargadoEn) return null;
  const dia = fechaChileDe(cargadoEn);
  if (!dia) return null;
  const hora = fmtHoraChile(cargadoEn);
  const hoy = fechaChileDe(ahora);
  const texto = dia === hoy ? `Actualizado hoy a las ${hora}` : `Actualizado el ${dia.slice(8, 10)}/${dia.slice(5, 7)} a las ${hora}`;
  // Abierto al cargarlo: el último día del período no había terminado, así que después pudo entrar trabajo.
  const viejo = dia !== hoy && hasta >= dia;
  return {
    texto,
    viejo,
    ayuda: viejo
      ? 'Son los números de esa carga, y el período seguía abierto: después pudo entrar trabajo. «Actualizar datos» trae lo de ahora.'
      : 'Lo que trajo la última carga desde Odoo. «Actualizar datos» la repite.',
  };
}

/** Qué llegó en la última carga. `undefined` = una carga anterior a estos avisos: no se avisa nada. */
export interface LoQueLlego {
  /** El período anterior, con el que se dice si cada persona subió o bajó. */
  previo?: boolean;
  /** La tabla de nombres (`picker_canonical_names`). */
  nombres?: boolean;
  /** Lo anotado en Picking y en la Planilla. */
  anotado?: boolean;
  /** Las unidades como la hoja, si se pidieron. */
  conPacks?: boolean;
  /** `false` = llegó el período anterior, pero contado de otra forma (`comparables` en `tendencia.ts`). */
  previoComparable?: boolean;
}

export interface AvisoDeCarga { titulo: string; detalle: string }

/** Un aviso por cada cosa que no llegó. Lo que llegó, o lo que no se sabe, no avisa. */
export function avisosDeLaCarga(c: LoQueLlego): AvisoDeCarga[] {
  const avisos: AvisoDeCarga[] = [];
  if (c.nombres === false) avisos.push({
    titulo: 'No se pudo leer la tabla de nombres.',
    detalle: 'Las filas salen con el nombre de la cuenta de Odoo en vez del de la persona. «Actualizar datos» lo vuelve a intentar.',
  });
  if (c.anotado === false) avisos.push({
    titulo: 'No se pudo leer lo anotado en Picking y en la Planilla.',
    detalle: 'Los nombres salen del registro de olas y del dueño de cada cuenta: un nombre cambiado en una tarjeta o en la Planilla no se ve. «Actualizar datos» lo vuelve a intentar.',
  });
  if (c.conPacks === false) avisos.push({
    titulo: 'No llegaron las unidades como la hoja.',
    detalle: 'Odoo no respondió la consulta de las líneas: se ven solo las unidades de Odoo. «Actualizar datos» lo vuelve a intentar.',
  });
  if (c.previo === false) avisos.push({
    titulo: 'No se pudo traer el período anterior.',
    detalle: 'Sin él no hay flechas de subió o bajó. Los números del período sí están completos.',
  });
  // 31/12/2026: sin las líneas de Odoo el SKU son líneas y no productos distintos. Si faltaron en uno solo de los dos
  // períodos, la flecha comparaba dos formas de contar y se leía como que la persona subió o bajó.
  if (c.previo !== false && c.previoComparable === false) avisos.push({
    titulo: 'Sin flechas contra el período anterior.',
    detalle: 'Las líneas de Odoo llegaron en uno solo de los dos períodos, y el SKU no se cuenta igual con ellas que sin ellas. «Actualizar datos» lo vuelve a intentar.',
  });
  return avisos;
}
