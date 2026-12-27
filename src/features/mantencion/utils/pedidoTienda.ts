// La pantalla de la tienda: sus tiendas, cada pedido con lo que sigue, y lo que la tienda puede
// hacer con un pedido suyo. Módulo puro. Mockup aprobado «17 · Tienda: varias tiendas»
// (26/12/2026), que responde a las observaciones de Jesús del 24/12.
//
// ── CORREGIR Y RETIRAR, SOLO MIENTRAS ESTÁ «RECIBIDO» ─────────────────────────────────────────
//
// Hasta el tablero 17 la regla era «lo que escribió la tienda no se edita ni se borra: las
// aclaraciones se SUMAN» (sql/2026-11-19_mantencion_fase1.sql, sección 4). Al aprobarlo, el
// coordinador la acotó: mientras el pedido está `pendiente` —todavía nadie lo puso en una ruta— la
// tienda lo corrige o lo retira. Desde que entra en una ruta, el técnico ya lo tiene en su lista y
// lo puede estar haciendo; cambiarle el texto ahí sería moverle el trabajo, así que en ruta solo
// se SUMA una aclaración, como antes.
//
// Nada de lo anterior se pierde:
//   · Corregir deja el texto de antes en la bitácora (`mant_eventos`, campo `descripcion`,
//     `valor_anterior`). De ese mismo evento sale «Editado …», para que Mantención vea que se
//     corrigió y cuándo (`editadasDe` en lib/mantencionCarga.ts).
//   · Retirar no borra (la base no deja: trigger `mant_prohibir_borrado`). La solicitud queda
//     `descartada` con `retirada_en`, y todos la leen «Retirado por la tienda», no «Descartada»:
//     no fue Mantención la que dijo que no.

import { z } from 'zod';
import { fechaChileDe, fmtHoraChile } from '@/lib/fechaChile';
import type { ComentarioMant, MotivoEspera, SolicitudMant, TiendaMant } from '../tipos';
import { buscarTiendas, normalizar } from './buscarTienda';
import { esAbierta, type Tono } from './conversacion';
import { delDia, diaDeInstante, diaParaTienda, listaDeNombres } from './visitaTienda';
import { contar } from './plural';

// ── Lo que la tienda puede hacer con un pedido suyo ──────────────────────────────────────────

export const AccionTiendaSchema = z.discriminatedUnion('accion', [
  z.object({
    accion: z.literal('corregir'),
    descripcion: z.string().trim().min(1, 'Escribe qué pasa').max(2000, 'El texto es demasiado largo'),
  }),
  z.object({ accion: z.literal('retirar') }),
]);

export type AccionTienda = z.infer<typeof AccionTiendaSchema>;

type Pedido = Pick<SolicitudMant, 'estado' | 'duplicadaDe' | 'descripcion' | 'retiradaEn'>;

/** Recibido = `pendiente`, sin unir a otro y sin retirar. Ver la cabecera. */
export function seCorrigeORetira(s: Pedido): boolean {
  return s.estado === 'pendiente' && !s.duplicadaDe && !s.retiradaEn;
}

/** Por qué la tienda no puede hacer esto con este pedido, o `null` si puede. */
export function motivoParaNoTienda(accion: AccionTienda, s: Pedido): string | null {
  if (s.retiradaEn) return 'Ese pedido ya lo retiraste';
  if (s.duplicadaDe || !esAbierta(s.estado)) return 'Ese pedido ya está cerrado';
  if (s.estado === 'no_resuelta') return 'Ese pedido ya pasó por una ruta: agrega una aclaración';
  if (s.estado !== 'pendiente') return 'Ese pedido ya está en una ruta: agrega una aclaración';
  if (accion.accion === 'corregir' && accion.descripcion.trim() === s.descripcion.trim()) {
    return 'No cambiaste nada';
  }
  return null;
}

/** Lo que cambia en la fila y lo que queda en la bitácora. */
export function efectoDeAccionTienda(accion: AccionTienda, s: Pedido, ahora: Date = new Date()): {
  cambios: Record<string, unknown>;
  eventos: Array<{ campo: string; anterior: string | null; nuevo: string | null }>;
} {
  if (accion.accion === 'corregir') {
    const nuevo = accion.descripcion.trim();
    return {
      cambios: { descripcion: nuevo },
      eventos: [{ campo: 'descripcion', anterior: s.descripcion, nuevo }],
    };
  }
  return {
    cambios: { estado: 'descartada', retirada_en: ahora.toISOString() },
    eventos: [{ campo: 'estado', anterior: s.estado, nuevo: 'descartada' }],
  };
}

// ── Cómo se lee cada pedido ──────────────────────────────────────────────────────────────────

/** «hoy a las 11:20» o «el 22/12 a las 18:05», en hora de Chile. */
export function cuandoCorto(iso: string, ahora: Date = new Date()): string {
  const dia = fechaChileDe(iso);
  if (!dia) return '';
  const hora = fmtHoraChile(iso);
  if (dia === fechaChileDe(ahora)) return `hoy a las ${hora}`;
  const [, m, d] = dia.split('-');
  return `el ${d}/${m} a las ${hora}`;
}

/**
 * La etiqueta del pedido para la tienda. No es la de Mantención (`estadoDeTarjeta`): a la tienda
 * le importa dónde está su arreglo, no la urgencia que le pusieron.
 *
 * Un pedido en espera sigue «Recibido»: se puede corregir o retirar igual, y la espera la cuenta
 * `queSigue`.
 */
export function estadoDelPedido(s: Pick<SolicitudMant, 'estado' | 'duplicadaDe' | 'retiradaEn'>): { texto: string; tono: Tono } {
  if (s.retiradaEn) return { texto: 'Retirado por la tienda', tono: 'gris' };
  if (s.duplicadaDe) return { texto: 'Unido a otro', tono: 'gris' };
  switch (s.estado) {
    case 'pendiente':    return { texto: 'Recibido', tono: 'neutro' };
    case 'programada':   return { texto: 'En ruta', tono: 'azul' };
    case 'en_ejecucion': return { texto: 'En tu tienda', tono: 'azul' };
    case 'por_cerrar':   return { texto: 'Terminado', tono: 'azul' };
    case 'no_resuelta':  return { texto: 'Se reprograma', tono: 'ambar' };
    case 'cerrada':      return { texto: 'Arreglado', tono: 'verde' };
    case 'descartada':   return { texto: 'Descartado', tono: 'gris' };
  }
}

const ESPERA: Record<MotivoEspera, string> = {
  material: 'material',
  compra: 'una compra de Adquisiciones',
  aprobacion: 'una aprobación',
  proveedor: 'un proveedor externo',
  permiso: 'un permiso o patente',
};

/** «Arreglado el sábado 19 · lo hizo Pedro Rojas», o `null` si no hay visita con la que decirlo. */
function arreglado(v: NonNullable<SolicitudMant['visita']>, hoy: string): string | null {
  const cuando = v.cierreEn || v.resultadoEn;
  const dia = cuando ? diaDeInstante(cuando, hoy) : diaParaTienda(v.fecha, hoy);
  const quien = v.resultadoPorNombre || listaDeNombres(v.tecnicos);
  if (!dia && !quien) return null;
  return [dia ? `Arreglado ${dia}` : 'Arreglado', quien ? `lo hizo ${quien}` : ''].filter(Boolean).join(' · ');
}

/**
 * Una línea con lo que viene: es lo que la tienda entra a averiguar. Si Mantención le preguntó
 * algo, eso va primero, porque lo que sigue depende de ella.
 *
 * Con la visita (`s.visita`, ver `visitaTienda.ts`) dice el día y quién: «Vienen el lunes 28 ·
 * Pedro Rojas». Sin ella —un pedido viejo, o cerrado sin pasar por una ruta— dice lo general.
 */
export function queSigue(
  s: Pick<SolicitudMant, 'estado' | 'duplicadaDe' | 'retiradaEn' | 'urgencia' | 'esperaMotivo' | 'visita'>,
  { tienePregunta = false, hoy = '' }: { tienePregunta?: boolean; hoy?: string } = {},
): string {
  if (s.retiradaEn) return 'Lo retiraste: Mantención ya no lo va a hacer.';
  if (s.duplicadaDe) return 'Mantención lo unió a otro pedido igual: se arregla junto con ese.';
  if (tienePregunta && esAbierta(s.estado)) return 'Mantención te hizo una pregunta: respóndela arriba.';
  const v = hoy ? s.visita ?? null : null;
  const quienes = v ? listaDeNombres(v.tecnicos) : '';
  switch (s.estado) {
    case 'pendiente':
      if (s.esperaMotivo) return `En espera de ${ESPERA[s.esperaMotivo]}.`;
      return s.urgencia ? 'Mantención lo va a poner en una ruta.' : 'Mantención lo está revisando.';
    case 'programada':
      if (!v) return 'Está en una ruta de Mantención.';
      // El día ya pasó y nadie lo marcó: Mantención lo devuelve o lo vuelve a poner en una ruta.
      if (v.fecha < hoy) return `Estaba en la ruta ${delDia(v.fecha, hoy)}; Mantención lo revisa.`;
      return `Vienen ${diaParaTienda(v.fecha, hoy)}${quienes ? ` · ${quienes}` : ''}.`;
    case 'en_ejecucion':
      if (!quienes) return 'El técnico está trabajando en él.';
      return `${quienes} ${v!.tecnicos.length === 1 ? 'está' : 'están'} en tu tienda.`;
    case 'por_cerrar':
      return `${v?.resultadoPorNombre ?? 'El técnico'} terminó; Mantención revisa el trabajo.`;
    case 'no_resuelta':
      return v
        ? `No se pudo en la visita ${delDia(v.fecha, hoy)}; Mantención lo vuelve a programar.`
        : 'No se pudo en la visita; Mantención lo vuelve a programar.';
    case 'cerrada':
      return (v && arreglado(v, hoy)) ? `${arreglado(v, hoy)}.` : 'Mantención lo dio por arreglado.';
    case 'descartada':   return 'Mantención lo descartó.';
  }
}

/** La línea de un pedido en «Cerrados»: retirado, arreglado (cuándo y quién), unido o descartado. */
export function lineaDeCerrado(
  s: Pick<SolicitudMant, 'estado' | 'duplicadaDe' | 'retiradaEn' | 'visita'>,
  hoy: string,
  ahora: Date = new Date(),
): string {
  if (s.retiradaEn) return `Retirado por la tienda ${cuandoCorto(s.retiradaEn, ahora)}`;
  if (s.duplicadaDe) return 'Unido a otro pedido igual';
  if (s.estado === 'cerrada') return (s.visita && arreglado(s.visita, hoy)) || 'Arreglado';
  return 'Descartado por Mantención';
}

/**
 * Quién lo pidió. «lo ingresaste tú» si el nombre guardado es el de quien mira: la tienda puede
 * tener más de un supervisor, y saber si lo pidió otro evita pedirlo dos veces.
 */
export function quienLoIngreso(
  s: Pick<SolicitudMant, 'origen' | 'creadaPorNombre'>,
  yo?: string | null,
): string {
  if (s.origen === 'whatsapp') return 'Mantención lo cargó por WhatsApp';
  if (s.origen === 'visita') return 'se anotó en una visita';
  if (s.origen === 'planilla') return 'viene de la planilla de Mantención';
  const quien = s.creadaPorNombre?.trim();
  if (!quien) return '';
  if (yo?.trim() && normalizar(yo) === normalizar(quien)) return 'lo ingresaste tú';
  return `lo ingresó ${quien}`;
}

/**
 * Lo último que escribió la tienda en este pedido. Se llama «aclaración» si lo escribió por su
 * cuenta y «respuesta» si contestaba una pregunta de Mantención.
 */
export function ultimoDeLaTienda(comentarios: readonly ComentarioMant[]): { etiqueta: string; texto: string } | null {
  const orden = [...comentarios].sort((a, b) => a.creadoEn.localeCompare(b.creadoEn) || a.id - b.id);
  for (let i = orden.length - 1; i >= 0; i--) {
    if (orden[i].tipo !== 'respuesta') continue;
    const responde = orden.slice(0, i).some(c => c.tipo === 'pregunta');
    return { etiqueta: responde ? 'Tu respuesta' : 'Tu aclaración', texto: orden[i].texto };
  }
  return null;
}

/** Abiertos arriba, del más nuevo al más viejo; abajo los cerrados y retirados, también por fecha. */
export function pedidosDeLaTienda<T extends Pick<SolicitudMant, 'codigoTienda' | 'estado' | 'retiradaEn' | 'creadaEn'>>(
  todos: readonly T[],
  codigo: string,
): { abiertos: T[]; cerrados: T[] } {
  const cod = codigo.toUpperCase();
  const propios = todos.filter(s => s.codigoTienda.toUpperCase() === cod)
    .sort((a, b) => b.creadaEn.localeCompare(a.creadaEn));
  const abierto = (s: T) => esAbierta(s.estado) && !s.retiradaEn;
  return { abiertos: propios.filter(abierto), cerrados: propios.filter(s => !abierto(s)) };
}

// ── La lista de tiendas ──────────────────────────────────────────────────────────────────────

export interface FilaTienda extends TiendaMant {
  abiertas: number;
  preguntas: number;
  /** «3 abiertas · Mantención te pregunta algo», «Sin pedidos abiertos», «Sin pedidos». */
  nota: string;
  tono: 'pregunta' | 'abiertas' | 'nada';
}

/**
 * Una fila por tienda. Primero las que tienen una pregunta de Mantención esperando (hay que hacer
 * algo), después las que tienen más pedidos abiertos, y a igual cantidad por nombre.
 *
 * `porEnviar`: los pedidos que están en el celular sin señal cuentan como abiertos: la tienda ya
 * los pidió.
 */
export function filasDeTiendas(
  tiendas: readonly TiendaMant[],
  pedidos: ReadonlyArray<Pick<SolicitudMant, 'id' | 'codigoTienda' | 'estado' | 'retiradaEn'>>,
  preguntas: ReadonlyArray<Pick<ComentarioMant, 'solicitudId'>>,
  porEnviar: readonly string[] = [],
): FilaTienda[] {
  const tiendaDe = new Map(pedidos.map(p => [p.id, p.codigoTienda.toUpperCase()]));
  const filas = tiendas.map(t => {
    const cod = t.codigo.toUpperCase();
    const propios = pedidos.filter(p => p.codigoTienda.toUpperCase() === cod);
    const abiertas = propios.filter(p => esAbierta(p.estado) && !p.retiradaEn).length
      + porEnviar.filter(c => c.toUpperCase() === cod).length;
    const conPregunta = new Set(preguntas.filter(q => tiendaDe.get(q.solicitudId) === cod).map(q => q.solicitudId)).size;
    const nota = conPregunta
      ? `${contar(abiertas, 'abierta')} · Mantención te pregunta algo`
      : abiertas ? contar(abiertas, 'abierta')
        : propios.length ? 'Sin pedidos abiertos' : 'Sin pedidos';
    const tono: FilaTienda['tono'] = conPregunta ? 'pregunta' : abiertas ? 'abiertas' : 'nada';
    return { ...t, abiertas, preguntas: conPregunta, nota, tono };
  });
  return filas.sort((a, b) =>
    Number(b.preguntas > 0) - Number(a.preguntas > 0)
    || b.abiertas - a.abiertas
    || a.nombre.localeCompare(b.nombre, 'es'));
}

/** Sin texto, todas en su orden; con texto, las que calzan, la mejor primero (`buscarTiendas`). */
export function filtrarFilas(filas: readonly FilaTienda[], texto: string): FilaTienda[] {
  if (!normalizar(texto)) return [...filas];
  const porCodigo = new Map(filas.map(f => [f.codigo, f]));
  return buscarTiendas(filas, texto).map(t => porCodigo.get(t.codigo)!).filter(Boolean);
}
