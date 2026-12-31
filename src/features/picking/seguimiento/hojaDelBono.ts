// Lo que la pestaña «Como la hoja del bono» y «Revisión» leen del respaldo, ya entendido. Módulo puro: recibe las
// celdas como las devuelve Sheets (`UNFORMATTED_VALUE`: las fechas como número de serie) y devuelve datos.
//
// Se lee SOLO lo que la app no puede calcular: lo que escribe la jefatura (las marcas de «Bono», P a S, y la hora de
// salida de los días especiales en «Días hábiles») y lo que la app ya dejó escrito al copiar cada día («Control» y
// «Resumen diario»), para decir en «Revisión» qué quedó dudoso. Lo demás —unidades, horas, factores— sale de Odoo
// al día (`bonoComoLaHoja.ts`). Las columnas de «Control» y «Resumen diario» se buscan por su NOMBRE, porque esas
// pestañas se pueden reordenar (`encabezadosAlDia`).

import type { DiaDeLaHoja, MarcaDeJefatura } from './bonoComoLaHoja';
import { isoDeCelda } from './planillaFormulas';

const texto = (v: unknown) => (v === null || v === undefined ? '' : String(v)).trim();
const numero = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = texto(v).replace(',', '.');
  return s && Number.isFinite(Number(s)) ? Number(s) : null;
};

/** El período que la hoja tiene puesto: «Bono»!A1:D1 (B1 desde, D1 hasta). */
export function periodoDeLaHoja(fila: readonly unknown[] | undefined): { desde: string; hasta: string } | null {
  const desde = isoDeCelda(fila?.[1]), hasta = isoDeCelda(fila?.[3]);
  return desde && hasta ? { desde, hasta } : null;
}

/** Las marcas de la jefatura: «Bono»!P:T desde la primera fila de personas (T: Auditoría). Sin persona, se salta. */
export function marcasDeLaHoja(valores: readonly (readonly unknown[])[]): MarcaDeJefatura[] {
  return valores
    .map(f => ({ persona: texto(f[0]), indefinido: texto(f[1]), terminaMes: texto(f[2]), bloque: texto(f[3]), auditoria: texto(f[4]) }))
    .filter(m => m.persona !== '');
}

/** «Días hábiles» desde A2: A fecha, C feriado, D especial, G hora de salida, J vale. */
export function diasDeLaHoja(valores: readonly (readonly unknown[])[]): DiaDeLaHoja[] {
  const out: DiaDeLaHoja[] = [];
  for (const f of valores) {
    const fecha = isoDeCelda(f[0]);
    if (!fecha) continue;
    out.push({
      fecha,
      feriado: texto(f[2]) === 'Sí',
      especial: texto(f[3]) === 'Sí',
      salida: texto(f[6]),
      vale: numero(f[9]),
    });
  }
  return out;
}

/** El índice de cada encabezado, por nombre. */
function columnas(encabezados: readonly unknown[]): Map<string, number> {
  return new Map(encabezados.map((e, i) => [texto(e), i] as const));
}

export interface FilaDeControl {
  fecha: string;
  movOdoo: number | null;
  enRespaldo: number | null;
  porDueno: number;
  cuentaCon2: number;
  estado: string;
  detalle: string;
}

/** Las filas de «Control» del período, una por día (la última, si un día quedó dos veces). */
export function controlDelPeriodo(valores: readonly (readonly unknown[])[], desde: string, hasta: string): FilaDeControl[] {
  const [enc, ...filas] = valores;
  if (!enc) return [];
  const c = columnas(enc);
  const de = (f: readonly unknown[], nombre: string) => (c.has(nombre) ? f[c.get(nombre)!] : undefined);
  const porDia = new Map<string, FilaDeControl>();
  for (const f of filas) {
    const fecha = isoDeCelda(de(f, 'Fecha'));
    if (!fecha || fecha < desde || fecha > hasta) continue;
    porDia.set(fecha, {
      fecha,
      movOdoo: numero(de(f, 'Mov. en Odoo')),
      enRespaldo: numero(de(f, 'En el respaldo')),
      porDueno: numero(de(f, 'Por dueño')) ?? 0,
      cuentaCon2: numero(de(f, 'Cuenta con 2 personas')) ?? 0,
      estado: texto(de(f, 'Estado')),
      detalle: texto(de(f, 'Detalle')),
    });
  }
  return [...porDia.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/**
 * Los días del período con horas en «Resumen diario» y ninguna «Unidades hoja»: se copiaron antes de que existiera
 * la columna (#938), o la columna no está. Sin eso no hay CPH.
 */
export function diasSinUnidadesHoja(valores: readonly (readonly unknown[])[], desde: string, hasta: string): string[] {
  const [enc, ...filas] = valores;
  if (!enc) return [];
  const c = columnas(enc);
  const iF = c.get('Fecha'), iH = c.get('Horas reales'), iU = c.get('Unidades hoja');
  if (iF === undefined || iH === undefined) return [];
  const porDia = new Map<string, { horas: number; unidades: number }>();
  for (const f of filas) {
    const fecha = isoDeCelda(f[iF]);
    if (!fecha || fecha < desde || fecha > hasta) continue;
    const d = porDia.get(fecha) ?? { horas: 0, unidades: 0 };
    d.horas += numero(f[iH]) ?? 0;
    d.unidades += iU === undefined ? 0 : numero(f[iU]) ?? 0;
    porDia.set(fecha, d);
  }
  return [...porDia].filter(([, d]) => d.horas > 0 && d.unidades === 0).map(([f]) => f).sort();
}
