// «Revisión»: la lista de lo que hay que mirar en el período, con quién lo arregla y dónde. Módulo puro.
//
// Maqueta aprobada (https://claude.ai/artifact/66yD3BDDoJ1URo2kZut79u): deja de ser la auditoría de noviembre y pasa
// a ser la lista de CADA período, automática, en tres grupos: para la jefatura, para el coordinador y lo que está
// bien. Todo sale de lo que la app ya tiene —la tabla del bono, las tandas no validadas a tiempo, los packs— y de lo
// que la app dejó escrito en el respaldo al copiar cada día («Control», «Resumen diario», «Días hábiles»).
// Un item que no aplica no aparece: la lista dice lo que hay, no lo que podría haber.

import type { DiaDeLaHoja, TablaBono } from './bonoComoLaHoja';
import type { FilaDeControl } from './hojaDelBono';

export type GrupoRevision = 'jefatura' | 'tu' | 'bien';

export interface ItemRevision {
  id: string;
  titulo: string;
  texto: string;
  donde?: string;
}

export interface EntradaRevision {
  desde: string;
  hasta: string;
  hoy: string;
  tabla: TablaBono | null;
  /** El período que tiene la hoja; `null` si no se pudo leer. */
  periodoHoja: { desde: string; hasta: string } | null;
  diasSinUnidadesHoja: readonly string[];
  control: readonly FilaDeControl[];
  dias: readonly DiaDeLaHoja[];
  /** Tandas abiertas más de 7 h en el período. `null` si no se sabe (un cache viejo). */
  noValidadas: number | null;
  /** Los packs: cuántos contaron de más y cuánto. `null` si no se pudo armar la lista. */
  packs: { conEfecto: number; deMas: number } | null;
}

const fecha = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const mil = (n: number) => Math.round(n).toLocaleString('es-CL');
const lista = (xs: readonly string[], max = 6) =>
  xs.length <= max ? xs.join(', ') : `${xs.slice(0, max).join(', ')} y ${xs.length - max} más`;

export function revisionDelPeriodo(e: EntradaRevision): Record<GrupoRevision, ItemRevision[]> {
  const jefatura: ItemRevision[] = [];
  const tu: ItemRevision[] = [];
  const bien: ItemRevision[] = [];

  // ── Para la jefatura ──
  if (e.tabla && e.tabla.sinMarcar.length > 0) {
    const n = e.tabla.sinMarcar.length;
    jefatura.push({
      id: 'marcas',
      titulo: `${n} ${n === 1 ? 'persona' : 'personas'} sin «Indefinido» o «Termina mes»`,
      texto: 'Sin esas dos marcas no cumplen las condiciones del bono'
        + (e.tabla.sinTerminaMes ? ', y el mínimo de unidades da 0 porque sale de los de Seco que terminan el mes' : '')
        + `: ${lista(e.tabla.sinMarcar)}.`,
      donde: 'En la hoja «Bono» del respaldo, a la derecha (columnas P a S): «Sí» o «No», una fila por persona.',
    });
  }
  if (e.periodoHoja && (e.periodoHoja.desde !== e.desde || e.periodoHoja.hasta !== e.hasta)) {
    jefatura.push({
      id: 'periodo',
      titulo: `La hoja tiene otro período: ${fecha(e.periodoHoja.desde)} → ${fecha(e.periodoHoja.hasta)}`,
      texto: `Esta pestaña usa el mes calendario (${fecha(e.desde)} → ${fecha(e.hasta)}). «Todo» y «Bono» calculan `
        + 'con el período de la hoja, así que sus números no van a calzar con estos.',
      donde: '«Todo» del respaldo, celdas B1 y D1.',
    });
  }
  if (e.packs && e.packs.conEfecto > 0) {
    jefatura.push({
      id: 'packs',
      titulo: `${e.packs.conEfecto} ${e.packs.conEfecto === 1 ? 'pack' : 'packs'} con el código mal`,
      texto: 'La hoja reconoce un pack por la P o la M del final de su código; estos no la tienen y cada unidad cuenta '
        + `como un pick. En el período contaron ${mil(e.packs.deMas)} unidades de más.`,
      donde: 'Odoo, con Isaac. La lista va abajo, con «Copiar lista».',
    });
  }

  // ── Para ti ──
  if (e.diasSinUnidadesHoja.length > 0) {
    const n = e.diasSinUnidadesHoja.length;
    tu.push({
      id: 'sin-unidades-hoja',
      titulo: `${n} ${n === 1 ? 'día' : 'días'} sin «Unidades hoja» en el respaldo`,
      texto: `Tienen horas pero 0 unidades hoja, y la hoja no puede sacar su CPH: ${lista(e.diasSinUnidadesHoja.map(fecha))}.`,
      donde: 'Planilla › ese día › Registrar en olas › «Copiar el día al respaldo».',
    });
  }
  const porDueno = e.control.filter(c => c.porDueno > 0);
  if (porDueno.length > 0) {
    tu.push({
      id: 'por-dueno',
      titulo: `${porDueno.length} ${porDueno.length === 1 ? 'día' : 'días'} con movimientos puestos al dueño de la cuenta`,
      texto: `${lista(porDueno.map(c => `${fecha(c.fecha)}: ${c.porDueno}`))}. Pasa cuando el día se copia antes de `
        + 'registrarlo en olas: el nombre sale del dueño y no de quien lo hizo.',
      donde: 'Planilla › Registrar en olas, y después «Copiar el día al respaldo».',
    });
  }
  const compartidas = e.control.filter(c => c.cuentaCon2 > 0);
  if (compartidas.length > 0) {
    tu.push({
      id: 'compartidas',
      titulo: `Cuentas con dos personas en ${compartidas.length} ${compartidas.length === 1 ? 'día' : 'días'}`,
      texto: lista(compartidas.map(c => `${fecha(c.fecha)}: ${c.cuentaCon2}`)) + '. La hoja del bono le abona todo a la '
        + 'primera fila de la cuenta.',
      donde: 'Lo anotado en Picking o en la Planilla dice quién hizo cada pedido.',
    });
  }
  const especiales = e.dias.filter(d => d.especial && d.fecha >= e.desde && d.fecha <= e.hasta && d.fecha <= e.hoy && !d.salida);
  for (const d of especiales) {
    tu.push({
      id: `especial-${d.fecha}`,
      titulo: `${fecha(d.fecha)} es día especial y no tiene hora de salida`,
      texto: 'Mientras no se escriba, vale el día completo. La app la pone sola al copiar el día (el último validado más '
        + '45 minutos); si fue otra, se escribe a mano.',
      donde: '«Días hábiles» del respaldo, columna «Hora de salida».',
    });
  }
  const descuadre = e.control.filter(c => c.movOdoo !== null && c.enRespaldo !== null && c.movOdoo !== c.enRespaldo);
  if (descuadre.length > 0) {
    tu.push({
      id: 'descuadre',
      titulo: `${descuadre.length} ${descuadre.length === 1 ? 'día' : 'días'} donde lo copiado no calza con Odoo`,
      texto: lista(descuadre.map(c => `${fecha(c.fecha)}: ${c.enRespaldo} de ${c.movOdoo}`)) + '.',
      donde: 'Volver a copiar el día desde la Planilla; el cierre de la noche copia hoy y los dos días anteriores.',
    });
  }

  // ── Bien ──
  const conDatos = e.control.filter(c => c.movOdoo !== null && c.enRespaldo !== null);
  if (conDatos.length > 0 && descuadre.length === 0) {
    bien.push({ id: 'copiado', titulo: 'Lo copiado es lo de Odoo',
      texto: `${conDatos.length} de ${conDatos.length} días calzan movimiento por movimiento.`, donde: '«Control» del respaldo.' });
  }
  if (e.noValidadas === 0) {
    bien.push({ id: 'no-validadas', titulo: 'Ninguna tanda abierta más de 7 h',
      texto: '«No validadas a tiempo» está vacía en el período.' });
  }
  const anio = e.desde.slice(0, 4);
  if (e.dias.some(d => d.feriado && d.fecha.startsWith(anio))) {
    bien.push({ id: 'feriados', titulo: `Feriados de ${anio} cargados`,
      texto: `${e.dias.filter(d => d.feriado && d.fecha.startsWith(anio)).length} en «Días hábiles», con los días especiales.`,
      donde: '«Días hábiles» del respaldo.' });
  }

  return { jefatura, tu, bien };
}

/** Cuántos hay por revisar: lo de la jefatura y lo del coordinador. Es el número de la pestaña. */
export function porRevisar(r: Record<GrupoRevision, ItemRevision[]>): number {
  return r.jefatura.length + r.tu.length;
}
