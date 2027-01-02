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

//
// ── LAS FECHAS, SIEMPRE A LA VISTA (31/12/2026) ───────────────────────────────────────────────
//
// «Actualizado hoy a las 18:00» no decía de qué fechas eran los números, y «Este mes» guardado ayer llegaba hasta ayer.
// Ahora dice las dos cosas: «Del 1 al 31 de diciembre · datos de Odoo hasta hoy 18:00».

import { fechaChileDe, fmtHoraChile } from '@/lib/fechaChile';
import { rangoEnPalabras } from './estadisticas';

export interface EstadoActualizado {
  texto: string;
  /** Los números pueden estar atrasados: son de otro día y el período seguía abierto al cargarlos. */
  viejo: boolean;
  ayuda: string;
}

/**
 * «Del 1 al 31 de diciembre · datos de Odoo hasta hoy 22:41», en ámbar si está atrasado. De un período que ya estaba
 * cerrado al cargarlo no va «hasta»: «Del 1 al 30 de noviembre · datos de Odoo del 02/12 10:15». `null` si todavía no se
 * cargó nada.
 */
export function estadoDeActualizado(
  cargadoEn: string | null | undefined, ahora: Date, desde: string, hasta: string,
): EstadoActualizado | null {
  if (!cargadoEn) return null;
  const dia = fechaChileDe(cargadoEn);
  if (!dia) return null;
  const hora = fmtHoraChile(cargadoEn);
  const hoy = fechaChileDe(ahora);
  const abierto = hasta >= dia;
  const corta = `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
  const cuando = dia === hoy ? (abierto ? `hasta hoy ${hora}` : `de hoy ${hora}`) : `${abierto ? 'hasta el' : 'del'} ${corta} ${hora}`;
  const texto = `${rangoEnPalabras(desde, hasta, ahora)} · datos de Odoo ${cuando}`;
  // Abierto al cargarlo: el último día del período no había terminado, así que después pudo entrar trabajo.
  const viejo = dia !== hoy && abierto;
  return {
    texto,
    viejo,
    ayuda: viejo
      ? 'Son los números de esa carga, y el período seguía abierto: después pudo entrar trabajo. «Actualizar datos» trae lo de ahora.'
      : 'Lo que trajo la última carga desde Odoo. «Actualizar datos» la repite.',
  };
}

/** Un error de la carga, para la persona y no para el programador. */
export interface ErrorEnPalabras {
  titulo: string;
  detalle: string;
  /** El texto original, en chico: es lo que necesita quien lo arregla. */
  tecnico: string;
}

/**
 * Lo que pasó, en palabras, y qué hacer (31/12/2026).
 *
 * El 31/12 en producción se vio tal cual «Credenciales incorrectas para la base de datos "…". Verifica usuario y
 * contraseña/API key.»: quien lo lee cree que escribió mal SU clave. Es la cuenta con la que el aplicativo entra a Odoo.
 */
export function errorEnPalabras(mensaje: string): ErrorEnPalabras {
  const tecnico = mensaje.trim();
  if (/credenciales incorrectas|access ?denied/i.test(tecnico)) return {
    titulo: 'El aplicativo no puede entrar a Odoo: Odoo rechaza su usuario o su clave.',
    detalle: 'No es tu conexión. Avísale a quien administra Odoo.', tecnico,
  };
  if (/timed? ?out|timeout|aborted|espera agotado/i.test(tecnico)) return {
    titulo: 'Odoo tardó demasiado en responder.',
    detalle: 'Espera un minuto y vuelve a intentarlo, o mira un período más corto.', tecnico,
  };
  if (/failed to fetch|load failed|networkerror/i.test(tecnico)) return {
    titulo: 'No hay conexión con el aplicativo.',
    detalle: 'Revisa el internet de este equipo y vuelve a intentarlo.', tecnico,
  };
  return { titulo: 'No se pudieron cargar los datos de Odoo.', detalle: 'Vuelve a intentarlo.', tecnico };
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
