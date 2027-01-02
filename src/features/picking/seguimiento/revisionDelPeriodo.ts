// «Revisión»: la lista de lo que hay que mirar en el período, con quién lo arregla y dónde. Módulo puro.
//
// Maqueta aprobada (https://claude.ai/artifact/66yD3BDDoJ1URo2kZut79u): deja de ser la auditoría de noviembre y pasa
// a ser la lista de CADA período, automática, en tres grupos: para la jefatura, para el coordinador y lo que está
// bien. Todo sale de lo que la app ya tiene —la tabla del bono, las tandas no validadas a tiempo, los packs— y de lo
// que la app dejó escrito en el respaldo al copiar cada día («Control», «Resumen diario», «Días hábiles»).
// Un item que no aplica no aparece: la lista dice lo que hay, no lo que podría haber.
//
// ── «YA REVISADO» (30/12/2026) ────────────────────────────────────────────────────────────────
//
// Pedido del coordinador: los datos de un día pasado no cambian, así que un día ya resuelto —el 21/12, corregido a
// mano— seguía saliendo todo el mes. Cada aviso, y en los avisos por día cada día, lleva una FIRMA con su número
// («por-dueno|2026-12-22|23»); darlo por revisado guarda esa firma, y mientras sea la misma no aparece. Si el número
// cambia —más movimientos al dueño ese día—, la firma es otra y el aviso vuelve solo. Lo que está bien no se marca.
//
// ── UN DÍA SIN COPIAR NO ES UN DÍA QUE CALZA (31/12/2026) ─────────────────────────────────────
//
// «Lo copiado es lo de Odoo · N de N días calzan» salía en verde mirando solo los días que están en «Control». Un día
// que nadie copió no está ahí, así que no lo bajaba: con 3 días sin copiar la lista decía que todo estaba bien y el bono
// del respaldo salía corto. Ahora se cuentan los días hábiles del período, desde el primero hasta ayer —hoy se copia al
// final del turno—, y los que no tienen fila se dicen uno por uno. Con alguno sin revisar, no hay verde.
//
// Un día hábil sin movimientos no se puede copiar nunca (el respaldo lo rechaza) y los datos que hay aquí no dicen cuáles
// son, así que se resuelve con «Ya revisado»: con todos revisados vuelve el verde, y dice que faltan esos días.
//
// Y si el respaldo no se pudo leer, no se dice nada de él: sin las marcas salían TODOS «sin marcar».

import type { DiaDeLaHoja, TablaBono } from './bonoComoLaHoja';
import { claveDePersona } from './respaldoProductividad';
import type { FilaDeControl } from './hojaDelBono';

export type GrupoRevision = 'jefatura' | 'tu' | 'bien';

/** Un día de un aviso por día, con la firma que lo da por revisado. */
export interface DiaDeAviso {
  fecha: string;
  /** «22/12: 23». */
  texto: string;
  firma: string;
}

export interface ItemRevision {
  id: string;
  titulo: string;
  texto: string;
  donde?: string;
  /** La firma de un aviso que se da por revisado entero. En los avisos por día, cada día trae la suya (`dias`). */
  firma: string;
  /** Los días que todavía no se dieron por revisados, en los avisos por día. */
  dias?: DiaDeAviso[];
}

/** La lista del período, y cuántos avisos o días no aparecen porque se dieron por revisados. */
export interface Revision extends Record<GrupoRevision, ItemRevision[]> {
  revisados: number;
}

/** La firma de un día de un aviso: si cambia el número, cambia la firma y el aviso vuelve. */
export const firmaDeDia = (id: string, fecha: string, valor: string | number) => `${id}|${fecha}|${valor}`;

export interface EntradaRevision {
  desde: string;
  hasta: string;
  hoy: string;
  tabla: TablaBono | null;
  /** El respaldo se pudo leer. `false` = nada de lo que se diría de él es cierto, y no se dice. */
  hojaLeida: boolean;
  /** El período que tiene la hoja; `null` si no se pudo leer. */
  periodoHoja: { desde: string; hasta: string } | null;
  diasSinUnidadesHoja: readonly string[];
  control: readonly FilaDeControl[];
  dias: readonly DiaDeLaHoja[];
  /** Tandas abiertas más de 7 h en el período. `null` si no se sabe (un cache viejo). */
  noValidadas: number | null;
  /** Los packs: cuántos contaron de más y cuánto. `null` si no se pudo armar la lista. */
  packs: { conEfecto: number; deMas: number } | null;
  /** Las firmas que se dieron por revisadas. */
  revisados?: ReadonlySet<string>;
}

const fecha = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const mil = (n: number) => Math.round(n).toLocaleString('es-CL');
const lista = (xs: readonly string[], max = 6) =>
  xs.length <= max ? xs.join(', ') : `${xs.slice(0, max).join(', ')} y ${xs.length - max} más`;

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «3, 4 y 7 de diciembre», de fechas ISO del mismo mes; de varios meses, cada una con el suyo. */
export function diasEnPalabras(fechas: readonly string[]): string {
  const unir = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);
  const dia = (f: string) => String(Number(f.slice(8, 10)));
  const mes = (f: string) => MESES[Number(f.slice(5, 7)) - 1];
  if (fechas.length === 0) return '';
  const unMes = fechas.every(f => f.slice(0, 7) === fechas[0].slice(0, 7));
  return unMes ? `${unir(fechas.map(dia))} de ${mes(fechas[0])}` : unir(fechas.map(f => `${dia(f)} de ${mes(f)}`));
}

/**
 * Antes de este día no se pide copiar nada: el respaldo existe desde el 16/12/2026 y su primer mes es diciembre. De
 * diciembre sí se dicen los días de antes del 16, porque ese bono se calcula entero.
 */
export const RESPALDO_DESDE = '2026-12-01';

/**
 * Los días hábiles del período que no tienen fila en «Control»: nadie los copió al respaldo. De lunes a viernes, sin los
 * feriados de «Días hábiles», desde el primer día del período (o `RESPALDO_DESDE`) hasta ayer. Un día especial cuenta: se trabaja.
 */
export function diasPorCopiar(e: Pick<EntradaRevision, 'desde' | 'hasta' | 'hoy' | 'control' | 'dias'>): string[] {
  const copiados = new Set(e.control.map(c => c.fecha));
  const feriados = new Set(e.dias.filter(d => d.feriado).map(d => d.fecha));
  const out: string[] = [];
  // Al mediodía UTC: sumar 24 h nunca se salta ni repite un día de calendario.
  const inicio = e.desde < RESPALDO_DESDE ? RESPALDO_DESDE : e.desde;
  for (let t = Date.parse(`${inicio}T12:00:00Z`); ; t += 86_400_000) {
    const d = new Date(t);
    if (Number.isNaN(t)) break;
    const iso = d.toISOString().slice(0, 10);
    if (iso > e.hasta || iso >= e.hoy) break;
    const s = d.getUTCDay();
    if (s !== 0 && s !== 6 && !feriados.has(iso) && !copiados.has(iso)) out.push(iso);
  }
  return out;
}

export function revisionDelPeriodo(e: EntradaRevision): Revision {
  const jefatura: ItemRevision[] = [];
  const tu: ItemRevision[] = [];
  const bien: ItemRevision[] = [];
  const revisados = e.revisados ?? new Set<string>();
  let ocultos = 0;
  /** Un aviso que se revisa entero: no entra mientras su firma esté dada por revisada. */
  const agregar = (grupo: ItemRevision[], item: ItemRevision) => {
    if (revisados.has(item.firma)) { ocultos++; return; }
    grupo.push(item);
  };
  /** Los días de un aviso que no se dieron por revisados, ya con su texto y su firma. */
  const diasPendientes = <T,>(id: string, xs: readonly T[], dia: (x: T) => string, valor: (x: T) => string | number,
    texto: (x: T) => string): DiaDeAviso[] => {
    const out: DiaDeAviso[] = [];
    for (const x of xs) {
      const firma = firmaDeDia(id, dia(x), valor(x));
      if (revisados.has(firma)) { ocultos++; continue; }
      out.push({ fecha: dia(x), texto: texto(x), firma });
    }
    return out;
  };

  // ── Para la jefatura ──
  if (e.hojaLeida && e.tabla && e.tabla.sinMarcar.length > 0) {
    const n = e.tabla.sinMarcar.length;
    agregar(jefatura, {
      // La firma es QUIÉNES, no cuántos (31/12/2026): al marcar a uno y aparecer otro el número era el mismo y el aviso
      // seguía escondido con una persona nueva sin marcar. Ordenadas y por clave, para que no dependa de cómo vienen.
      id: 'marcas', firma: `marcas|${[...new Set(e.tabla.sinMarcar.map(claveDePersona))].sort().join(',')}`,
      titulo: `${n} ${n === 1 ? 'persona' : 'personas'} sin «Indefinido» o «Termina mes»`,
      texto: 'Sin esas dos marcas no cumplen las condiciones del bono'
        + (e.tabla.sinTerminaMes ? ', y el mínimo de unidades da 0 porque sale de los de Seco que terminan el mes' : '')
        + `: ${lista(e.tabla.sinMarcar)}.`,
      donde: 'En la hoja «Bono» del respaldo, a la derecha (columnas P a S): «Sí» o «No», una fila por persona.',
    });
  }
  if (e.periodoHoja && (e.periodoHoja.desde !== e.desde || e.periodoHoja.hasta !== e.hasta)) {
    agregar(jefatura, {
      id: 'periodo', firma: `periodo|${e.periodoHoja.desde}|${e.periodoHoja.hasta}|${e.desde}`,
      titulo: `La hoja tiene otro período: ${fecha(e.periodoHoja.desde)} → ${fecha(e.periodoHoja.hasta)}`,
      texto: `Esta pestaña usa el mes calendario (${fecha(e.desde)} → ${fecha(e.hasta)}). «Todo» y «Bono» calculan `
        + 'con el período de la hoja, así que sus números no van a calzar con estos.',
      donde: '«Todo» del respaldo, celdas B1 y D1.',
    });
  }
  if (e.packs && e.packs.conEfecto > 0) {
    // Sin las unidades de más en la firma: crecen cada día del mes y el aviso volvería todos los días.
    agregar(jefatura, {
      id: 'packs', firma: `packs|${e.packs.conEfecto}`,
      titulo: `${e.packs.conEfecto} ${e.packs.conEfecto === 1 ? 'pack' : 'packs'} con el código mal`,
      texto: 'La hoja reconoce un pack por la P o la M del final de su código; estos no la tienen y cada unidad cuenta '
        + `como un pick. En el período contaron ${mil(e.packs.deMas)} unidades de más.`,
      donde: 'Odoo, con Isaac. La lista va abajo, con «Copiar lista».',
    });
  }

  // ── Para ti ──
  // Los días sin copiar van primero: con uno que falta, lo demás de la lista mira un período incompleto.
  const faltan = e.hojaLeida ? diasPorCopiar(e) : [];
  const porCopiar = diasPendientes('sin-copiar', faltan, d => d, () => 0, d => fecha(d));
  if (porCopiar.length > 0) {
    tu.push({
      id: 'sin-copiar', firma: '', dias: porCopiar,
      titulo: `Faltan por copiar: ${diasEnPalabras(porCopiar.map(d => d.fecha))}`,
      texto: `${porCopiar.length === 1 ? 'Es un día hábil que no está' : `Son ${porCopiar.length} días hábiles que no están`} en «Control» del respaldo: `
        + 'el bono de la hoja sale sin ese trabajo. Si un día no hubo movimientos no hay qué copiar: dalo por revisado.',
      donde: 'Planilla › ese día › Registrar en olas › «Copiar el día al respaldo».',
    });
  }
  // Los avisos por día: cada día se da por revisado por separado, con su número en la firma.
  const sinHoja = diasPendientes('sin-unidades-hoja', e.diasSinUnidadesHoja, d => d, () => 0, d => fecha(d));
  if (sinHoja.length > 0) {
    tu.push({
      id: 'sin-unidades-hoja', firma: '', dias: sinHoja,
      titulo: `${sinHoja.length} ${sinHoja.length === 1 ? 'día' : 'días'} sin «Unidades hoja» en el respaldo`,
      texto: `Tienen horas pero 0 unidades hoja, y la hoja no puede sacar su CPH: ${lista(sinHoja.map(d => d.texto))}.`,
      donde: 'Planilla › ese día › Registrar en olas › «Copiar el día al respaldo».',
    });
  }
  const porDueno = diasPendientes('por-dueno', e.control.filter(c => c.porDueno > 0), c => c.fecha, c => c.porDueno,
    c => `${fecha(c.fecha)}: ${c.porDueno}`);
  if (porDueno.length > 0) {
    tu.push({
      id: 'por-dueno', firma: '', dias: porDueno,
      titulo: `${porDueno.length} ${porDueno.length === 1 ? 'día' : 'días'} con movimientos puestos al dueño de la cuenta`,
      texto: `${lista(porDueno.map(d => d.texto))}. Pasa cuando el día se copia antes de `
        + 'registrarlo en olas: el nombre sale del dueño y no de quien lo hizo.',
      donde: 'Planilla › Registrar en olas, y después «Copiar el día al respaldo».',
    });
  }
  const compartidas = diasPendientes('compartidas', e.control.filter(c => c.cuentaCon2 > 0), c => c.fecha, c => c.cuentaCon2,
    c => `${fecha(c.fecha)}: ${c.cuentaCon2}`);
  if (compartidas.length > 0) {
    tu.push({
      id: 'compartidas', firma: '', dias: compartidas,
      titulo: `Cuentas con dos personas en ${compartidas.length} ${compartidas.length === 1 ? 'día' : 'días'}`,
      texto: lista(compartidas.map(d => d.texto)) + '. La hoja del bono le abona todo a la primera fila de la cuenta.',
      donde: 'Lo anotado en Picking o en la Planilla dice quién hizo cada pedido.',
    });
  }
  const especiales = !e.hojaLeida ? [] : e.dias.filter(d => d.especial && d.fecha >= e.desde && d.fecha <= e.hasta && d.fecha <= e.hoy && !d.salida);
  for (const d of especiales) {
    const [dia] = diasPendientes('especial', [d], x => x.fecha, () => 'sin-salida', x => fecha(x.fecha));
    if (!dia) continue;
    tu.push({
      id: `especial-${d.fecha}`, firma: '', dias: [dia],
      titulo: `${fecha(d.fecha)} es día especial y no tiene hora de salida`,
      texto: 'Mientras no se escriba, vale el día completo. La app la pone sola al copiar el día (el último validado más '
        + '45 minutos); si fue otra, se escribe a mano.',
      donde: '«Días hábiles» del respaldo, columna «Hora de salida».',
    });
  }
  // Lo que está bien se decide con TODOS los días, revisados o no: un descuadre revisado sigue siendo un descuadre.
  const descuadre = e.control.filter(c => c.movOdoo !== null && c.enRespaldo !== null && c.movOdoo !== c.enRespaldo);
  const descuadrePendiente = diasPendientes('descuadre', descuadre, c => c.fecha, c => `${c.enRespaldo}/${c.movOdoo}`,
    c => `${fecha(c.fecha)}: ${c.enRespaldo} de ${c.movOdoo}`);
  if (descuadrePendiente.length > 0) {
    tu.push({
      id: 'descuadre', firma: '', dias: descuadrePendiente,
      titulo: `${descuadrePendiente.length} ${descuadrePendiente.length === 1 ? 'día' : 'días'} donde lo copiado no calza con Odoo`,
      texto: lista(descuadrePendiente.map(d => d.texto)) + '.',
      // Decía que «el cierre de la noche» lo volvía a copiar. El cierre es a mano: nada lo corrige solo (31/12/2026).
      donde: 'Se corrige volviendo a copiar el día desde Planilla: ese día › Registrar en olas › «Copiar el día al respaldo».',
    });
  }

  // ── Bien ──
  const conDatos = e.control.filter(c => c.movOdoo !== null && c.enRespaldo !== null);
  // Con un día sin copiar y sin revisar no hay verde. Si se revisaron todos vuelve, y se dice cuáles no están.
  if (conDatos.length > 0 && descuadre.length === 0 && porCopiar.length === 0) {
    const resto = faltan.length === 0 ? 'no falta ningún día hábil hasta ayer'
      : `sin copiar ${faltan.length === 1 ? 'queda' : 'quedan'} solo ${diasEnPalabras(faltan)}, ya revisado${faltan.length === 1 ? '' : 's'}`;
    bien.push({ id: 'copiado', firma: '', titulo: 'Lo copiado es lo de Odoo',
      texto: conDatos.length === 1 ? `El día copiado calza movimiento por movimiento, y ${resto}.`
        : `Los ${conDatos.length} días copiados calzan movimiento por movimiento, y ${resto}.`,
      donde: '«Control» del respaldo.' });
  }
  if (e.noValidadas === 0) {
    bien.push({ id: 'no-validadas', firma: '', titulo: 'Ninguna tanda abierta más de 7 h',
      texto: '«No validadas a tiempo» está vacía en el período.' });
  }
  const anio = e.desde.slice(0, 4);
  if (e.hojaLeida && e.dias.some(d => d.feriado && d.fecha.startsWith(anio))) {
    bien.push({ id: 'feriados', firma: '', titulo: `Feriados de ${anio} cargados`,
      texto: `${e.dias.filter(d => d.feriado && d.fecha.startsWith(anio)).length} en «Días hábiles», con los días especiales.`,
      donde: '«Días hábiles» del respaldo.' });
  }

  return { jefatura, tu, bien, revisados: ocultos };
}

/** Todas las firmas de un aviso: la suya, o la de cada uno de sus días. Es lo que guarda «Ya revisado». */
export function firmasDe(item: ItemRevision): string[] {
  return item.dias ? item.dias.map(d => d.firma) : item.firma ? [item.firma] : [];
}

/** Cuántos hay por revisar: lo de la jefatura y lo del coordinador. Es el número de la pestaña. */
export function porRevisar(r: Record<GrupoRevision, ItemRevision[]>): number {
  return r.jefatura.length + r.tu.length;
}
