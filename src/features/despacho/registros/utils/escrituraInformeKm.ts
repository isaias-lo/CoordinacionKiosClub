// Qué escribir en la planilla «Informe KM Camiones» para ponerla al día. Puro: recibe los viajes y
// cómo está hoy cada pestaña, y devuelve las filas y fórmulas. La red va en lib/informeKmServer.ts.
//
// Cómo es la planilla (leída el 14/12/2026):
//   · DETALLE <patente>: encabezado en la fila 2, viajes desde la 3, y una fila «TOTAL» con SUM.
//     Columnas A fecha · B día · C vuelta · D tiendas · E paradas · F pallets · G bultos ·
//     H km línea recta · I =RESUMEN!$B$13 · J =H*I · K =J*RESUMEN!$B$14 · L transportista.
//   · KM POR DÍA: lo mismo por día (las dos patentes juntas), con su «TOTAL».
//     A fecha · B día · C viajes · D paradas · E pallets · F bultos · G km estimados · H =G*tarifa.
//   · RESUMEN: B17..B23 y B27..G28 leen esos totales con rangos FIJOS (p. ej. COUNTA(A3:A84)).
//
// Las filas nuevas se INSERTAN justo encima del TOTAL. Sheets corre solo las referencias a celdas
// que bajan (E85 → E137), pero NO estira un rango que termina justo encima de donde se insertó:
// COUNTA(A3:A84) seguiría contando hasta la 84. Por eso, después de insertar, se reescriben las
// fórmulas del TOTAL y las de RESUMEN con los rangos nuevos, en vez de confiar en que se ajusten.
//
// Solo se agregan viajes POSTERIORES a la última fecha que ya tiene cada pestaña: así apretar el
// botón dos veces no duplica nada, y lo que alguien corrigió a mano en filas viejas no se toca.

import type { Viaje } from './informeKm';

export const HOJA_RESUMEN = 'RESUMEN';
export const HOJA_POR_DIA = 'KM POR DÍA';
export const hojaDetalle = (patente: string) => `DETALLE ${patente}`;

/** Primera fila de datos en DETALLE y KM POR DÍA. */
export const PRIMERA_FILA = 3;

export type Celda = string | number;

/** Fecha ISO → número de serie de Sheets (días desde el 30/12/1899). */
export function serialDeFecha(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

export interface EstadoPestana {
  /** Fila (1-based) donde está «TOTAL» hoy. */
  filaTotal: number;
  /** Última fecha con datos, o null si la pestaña está vacía. */
  ultimaFecha: string | null;
}

export interface Insercion {
  hoja: string;
  /** Fila (1-based) donde se insertan: la del TOTAL de hoy. */
  desdeFila: number;
  filas: Celda[][];
  /** Fila del TOTAL después de insertar. */
  filaTotalNueva: number;
}

const k3 = (n: number) => Math.round(n * 1000) / 1000;

export function filasDetalle(viajes: readonly Viaje[], desdeFila: number): Celda[][] {
  return viajes.map((v, i) => {
    const r = desdeFila + i;
    return [
      serialDeFecha(v.fecha), v.dia, v.vuelta, v.detalleTiendas, v.paradas, v.pallets, v.bultos,
      v.kmLineaRecta ?? '', `=${HOJA_RESUMEN}!$B$13`, `=H${r}*I${r}`, `=J${r}*${HOJA_RESUMEN}!$B$14`, v.transportista,
    ];
  });
}

export function filasPorDia(viajes: readonly Viaje[], desdeFila: number, factor: number): Celda[][] {
  const dias = new Map<string, Viaje[]>();
  for (const v of viajes) dias.set(v.fecha, [...(dias.get(v.fecha) ?? []), v]);
  return [...dias.keys()].sort().map((fecha, i) => {
    const vs = dias.get(fecha)!;
    const r = desdeFila + i;
    return [
      serialDeFecha(fecha), vs[0].dia, vs.length,
      vs.reduce((a, v) => a + v.paradas, 0),
      vs.reduce((a, v) => a + v.pallets, 0),
      vs.reduce((a, v) => a + v.bultos, 0),
      k3(vs.reduce((a, v) => a + (v.kmLineaRecta ?? 0), 0) * factor),
      `=G${r}*${HOJA_RESUMEN}!$B$14`,
    ];
  });
}

export interface PlanEscritura {
  inserciones: Insercion[];
  /** Rango A1 → fórmula, para reescribir después de insertar. */
  formulas: { rango: string; valor: string }[];
  /** Viajes que se agregan (para decirlo en pantalla). */
  viajesNuevos: number;
}

/** Hay viajes por escribir con una tienda sin GPS: no se escribe nada (ver `planEscrituraInformeKm`). */
export class FaltaGps extends Error {
  constructor(public tiendas: string[]) {
    super(`Faltan coordenadas GPS de: ${tiendas.join(', ')}. Cárgalas en Config. Tiendas y vuelve a intentar.`);
    this.name = 'FaltaGps';
  }
}

export function planEscrituraInformeKm(args: {
  viajes: readonly Viaje[];
  patentes: readonly string[];
  detalle: Record<string, EstadoPestana>;
  porDia: EstadoPestana;
  factor: number;
}): PlanEscritura {
  const { viajes, patentes, detalle, porDia, factor } = args;
  // Si un viaje nuevo no tiene km, NO se escribe nada. Saltarlo no sirve: la próxima vez quedaría
  // antes de la última fecha de la pestaña y no se agregaría nunca; escribirlo en blanco sumaría
  // cero y bajaría el costo sin aviso.
  const esNuevo = (v: Viaje) => {
    const u = detalle[v.patente]?.ultimaFecha;
    return !u || v.fecha > u;
  };
  const sinGps = [...new Set(viajes.filter(v => esNuevo(v) && v.kmLineaRecta == null).flatMap(v => v.sinGps))];
  if (sinGps.length) throw new FaltaGps(sinGps);
  const conGps = viajes;

  const inserciones: Insercion[] = [];
  const formulas: PlanEscritura['formulas'] = [];
  const totalDe: Record<string, number> = {};
  let viajesNuevos = 0;

  for (const p of patentes) {
    const e = detalle[p];
    if (!e) throw new Error(`Falta la pestaña ${hojaDetalle(p)}`);
    const nuevos = conGps.filter(v => v.patente === p && (!e.ultimaFecha || v.fecha > e.ultimaFecha));
    viajesNuevos += nuevos.length;
    const filas = filasDetalle(nuevos, e.filaTotal);
    const t = e.filaTotal + filas.length;
    totalDe[p] = t;
    if (filas.length) inserciones.push({ hoja: hojaDetalle(p), desdeFila: e.filaTotal, filas, filaTotalNueva: t });
    const h = `'${hojaDetalle(p)}'`;
    for (const c of ['E', 'F', 'G', 'H', 'J', 'K']) {
      formulas.push({ rango: `${h}!${c}${t}`, valor: `=SUM(${c}${PRIMERA_FILA}:${c}${t - 1})` });
    }
  }

  const nuevosDia = conGps.filter(v => !porDia.ultimaFecha || v.fecha > porDia.ultimaFecha);
  const filasDia = filasPorDia(nuevosDia, porDia.filaTotal, factor);
  const tDia = porDia.filaTotal + filasDia.length;
  if (filasDia.length) inserciones.push({ hoja: HOJA_POR_DIA, desdeFila: porDia.filaTotal, filas: filasDia, filaTotalNueva: tDia });
  for (const c of ['C', 'D', 'E', 'F', 'G', 'H']) {
    formulas.push({ rango: `'${HOJA_POR_DIA}'!${c}${tDia}`, valor: `=SUM(${c}${PRIMERA_FILA}:${c}${tDia - 1})` });
  }

  // RESUMEN, con los rangos nuevos.
  const det = (p: string) => `'${hojaDetalle(p)}'`;
  const contar = (p: string) => `COUNTA(${det(p)}!A${PRIMERA_FILA}:A${totalDe[p] - 1})`;
  const sumaTot = (col: string) => '=' + patentes.map(p => `${det(p)}!${col}${totalDe[p]}`).join('+');
  formulas.push(
    { rango: `${HOJA_RESUMEN}!B17`, valor: '=' + patentes.map(contar).join('+') },
    { rango: `${HOJA_RESUMEN}!B18`, valor: `=COUNTA('${HOJA_POR_DIA}'!A${PRIMERA_FILA}:A${tDia - 1})` },
    { rango: `${HOJA_RESUMEN}!B19`, valor: sumaTot('E') },
    { rango: `${HOJA_RESUMEN}!B20`, valor: sumaTot('F') },
    { rango: `${HOJA_RESUMEN}!B21`, valor: sumaTot('G') },
    { rango: `${HOJA_RESUMEN}!B22`, valor: sumaTot('J') },
    { rango: `${HOJA_RESUMEN}!B23`, valor: sumaTot('K') },
  );
  patentes.forEach((p, i) => {
    const r = 27 + i;
    const t = totalDe[p];
    formulas.push(
      { rango: `${HOJA_RESUMEN}!B${r}`, valor: `=${contar(p)}` },
      { rango: `${HOJA_RESUMEN}!C${r}`, valor: `=${det(p)}!E${t}` },
      { rango: `${HOJA_RESUMEN}!D${r}`, valor: `=${det(p)}!F${t}` },
      { rango: `${HOJA_RESUMEN}!E${r}`, valor: `=${det(p)}!G${t}` },
      { rango: `${HOJA_RESUMEN}!F${r}`, valor: `=${det(p)}!J${t}` },
      { rango: `${HOJA_RESUMEN}!G${r}`, valor: `=${det(p)}!K${t}` },
    );
  });

  return { inserciones, formulas, viajesNuevos };
}

/** Lee la columna A de una pestaña (valores sin formato) → dónde está el TOTAL y la última fecha. */
export function estadoDePestana(columnaA: unknown[][], fechaDeCelda: (v: unknown) => string): EstadoPestana {
  let filaTotal = -1;
  let ultimaFecha: string | null = null;
  columnaA.forEach((r, i) => {
    const v = r?.[0];
    if (String(v ?? '').trim().toUpperCase() === 'TOTAL') filaTotal = i + 1;
    else if (i + 1 >= PRIMERA_FILA && filaTotal < 0) {
      const f = fechaDeCelda(v);
      if (f && (!ultimaFecha || f > ultimaFecha)) ultimaFecha = f;
    }
  });
  if (filaTotal < 0) throw new Error('No encontré la fila TOTAL');
  return { filaTotal, ultimaFecha };
}
