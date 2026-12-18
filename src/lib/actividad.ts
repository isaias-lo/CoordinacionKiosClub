import { fechaChile } from './fechaChile';
// Trazabilidad de bodega ("quién hizo qué"). El cliente llama a logActividad (fire-and-forget);
// la API /api/actividad estampa el actor desde el token (verifyActor), no desde el cliente.
// NUNCA debe lanzar ni bloquear el flujo de bodega (patrón de picking_eventos.logEvento).

/**
 * Las acciones que se registran. Es la ÚNICA lista: la API la usa como lista blanca, así que
 * agregar una acción acá la habilita en los dos lados. Antes estaba repetida en el route, y una
 * acción que faltara allá se rechazaba con 400 — sin que nadie se enterara, porque logActividad
 * es fire-and-forget.
 *
 * 'revertir' es el deshacer del snackbar. Sin ella la bitácora mentía: quedaba "Eliminó CH3" o
 * "Sumó CH3 a P1" aunque alguien lo hubiera revertido a los dos segundos.
 *
 * 'reingreso' — Bodega, uso simultáneo: la unidad YA tenía un ítem pesado de verdad y alguien
 * volvió a pesarlo. El merge (`fusionarConPrevio`) ya lo resuelve bien (no se duplica el ítem),
 * pero el trabajo SÍ se hizo dos veces — es justo lo que hubo que medir a mano el 17/09: 10 de
 * 48 unidades. Esto lo registra solo, para no depender de otra medición manual.
 */
export const ACCIONES_ACTIVIDAD = [
  'registrar_item', 'editar_item', 'eliminar_item', 'unificar', 'sumar', 'registrar_dia', 'revertir', 'reingreso',
  // Una tienda registrada SOLA, sin cerrar el dia. Es otra accion que `registrar_dia`: contesta
  // "quien mando esta tienda y cuando", que en un dia largo es la pregunta que se hace.
  'registrar_tienda',
  // [Instrumentación, 25/09] El merge entre equipos descartó un ítem PESADO de este equipo porque
  // el remoto no lo traía. Es una sospecha con evidencia a medias, y esto la confirma o la mata:
  // ver `mergeItems.ts`. No es una acción de la persona — es el sistema contándose a sí mismo.
  'merge_descarte',
  // [Instrumentación, 15/10] Este equipo borró la fila de conteo de una tienda en
  // `despacho_sesion` porque la tenía en pantalla SIN unidades. Si otro equipo la había escrito
  // con carga, desaparece del Enrutador hasta que ese otro vuelva a empujar — y es la mejor
  // explicación que tengo de «aparecen y desaparecen palets y bultos». Ver `pushCounts`.
  //
  // Se registra ANTES de borrar y sin cambiar la conducta: primero hay que saber si pasa, y con
  // qué frecuencia. Tocar un borrado por una teoría es exactamente lo que este repositorio ya
  // pagó caro.
  'conteo_borrado',
  // [Instrumentación, 4/11] La pistola de Bodega «a veces no lee». Cuenta lo que casi se pierde
  // (`rescatada`: llegó con frenadas y se leyó igual), lo que se perdió (`descartada`: forma de
  // etiqueta, demasiado lento para tomarlo) y lo que se leyó pero no existe (`no_encontrada`).
  // [18/12] También la lectura buena (`leida`): sin ella no se sabía cuánto se usa la pistola, solo
  // cuánto falla. Va una fila por lectura, del mismo orden que los ingresos que ya se anotan.
  // Ver `DiagnosticoLectura` en useLectorBodega.ts.
  'lectura_pistola',
] as const;

export type AccionActividad = typeof ACCIONES_ACTIVIDAD[number];

export type FuenteActividad = 'nacional' | 'rmcosta';

/** Por dónde se registró un día: el Resumen, el aviso del borrador del día anterior, o lo pesado
 *  que faltaba. Ver `ActividadCtx.via`. */
export type ViaRegistro = 'resumen' | 'borrador' | 'pesado_sin_registrar';

export interface ActividadCtx {
  fuente: FuenteActividad;
  tiendaCod?: string;
  tiendaNombre?: string;
  label?: string;        // ítem/target: P1 / B2 / C1 / CH1
  sourceLabel?: string;  // source en unificar/sumar: P3 / bulto / CH
  peso?: number;
  alto?: number;
  contenido?: string;
  slotId?: number;
  // revertir: qué operación se deshizo.
  revierte?: 'suma' | 'borrado' | 'unificacion';
  // reingreso: el peso/alto que YA estaba guardado antes de este guardado (para comparar contra
  // `peso`/`alto`, que acá son los valores NUEVOS que se acaban de escribir).
  pesoPrevio?: number;
  altoPrevio?: number;
  // registrar_dia:
  tiendas?: number;
  /**
   * Por dónde se registró el día. Hasta el 18/12/2026 solo anotaba el botón del Resumen, y la
   * bitácora llevaba desde el 4/12 sin un solo «Registrar día» aunque los días llegaban a la
   * planilla: se estaban registrando a la mañana siguiente desde el aviso del borrador
   * (`PendingDraftBanner`) o el de lo pesado sin registrar (`AvisoPesadoSinRegistrar`), y ninguno
   * de los dos dejaba rastro. Sin esto no se puede contestar quién registró un día ni cuándo.
   */
  via?: ViaRegistro;
  /** registrar_dia por `pesado_sin_registrar`: cuántas unidades sueltas se escribieron. */
  unidades?: number;
  pallets?: number;
  bultos?: number;
  // lectura_pistola: qué pasó (`sourceLabel` lleva el resultado, `label` el código) y el ritmo.
  pausaMaxMs?: number;
  promedioMs?: number;
}

/** Convierte el `orden` interno (pallet1/bulto1/contenedor1/chocolate1) a etiqueta P1/B1/C1/CH1. */
export function ordenToLabel(orden: string): string {
  const m = orden.match(/^([a-zA-Z]+)(\d+)$/);
  if (!m) return orden;
  const map: Record<string, string> = {
    pallet: 'P', bulto: 'B', contenedor: 'C', chocolate: 'CH',
    // Las dos clases que nacieron en el #611. Sin ellas la bitácora escribía el nombre interno
    // crudo —"Ingresó adquisicion3"— en vez de la etiqueta que se ve en la tarjeta.
    adquisicion: 'A', webretiro: 'W',
  };
  return (map[m[1].toLowerCase()] ?? m[1]) + m[2];
}

/** Frase legible y precisa por acción. Pura y testeable. */
export function buildActividadMensaje(accion: AccionActividad, ctx: ActividadCtx): string {
  const tienda = ctx.tiendaCod
    ? `${ctx.tiendaCod}${ctx.tiendaNombre ? ` ${ctx.tiendaNombre}` : ''}`
    : '';
  const en = tienda ? ` en ${tienda}` : '';
  switch (accion) {
    case 'registrar_item': {
      const kg = ctx.peso != null ? ` · ${ctx.peso}kg` : '';
      return `Ingresó ${ctx.label ?? 'ítem'}${kg}${en}`;
    }
    case 'editar_item': {
      // Con peso antes y después se dice cuánto cambió: una corrección de peso es justo lo que
      // alguien va a buscar cuando el cruce con Odoo no cuadre.
      const cambio = ctx.pesoPrevio != null && ctx.peso != null && ctx.pesoPrevio !== ctx.peso
        ? ` (${ctx.pesoPrevio}kg → ${ctx.peso}kg)` : '';
      return `Editó ${ctx.label ?? 'ítem'}${cambio}${en}`;
    }
    case 'eliminar_item':
      return `Eliminó ${ctx.label ?? 'ítem'}${en}`;
    case 'unificar':
      return `Unificó ${ctx.sourceLabel ?? '?'} con ${ctx.label ?? '?'}${en}`;
    case 'sumar': {
      const kg = ctx.peso != null ? ` (+${ctx.peso}kg)` : '';
      return `Sumó ${ctx.sourceLabel ?? 'ítem'} a ${ctx.label ?? 'pallet'}${en}${kg}`;
    }
    case 'revertir': {
      const que = ctx.revierte === 'suma'
        ? `la suma de ${ctx.sourceLabel ?? 'ítem'} a ${ctx.label ?? 'pallet'}`
        : ctx.revierte === 'unificacion'
          ? `la unificación de ${ctx.sourceLabel ?? '?'} con ${ctx.label ?? '?'}`
          : `el borrado de ${ctx.label ?? 'ítem'}`;
      return `Revirtió ${que}${en}`;
    }
    case 'registrar_dia': {
      const parts: string[] = [];
      if (ctx.tiendas != null) parts.push(`${ctx.tiendas} tiendas`);
      if (ctx.pallets != null) parts.push(`${ctx.pallets} pallets`);
      if (ctx.bultos != null) parts.push(`${ctx.bultos} bultos`);
      const resumen = parts.length ? ` — ${parts.join(' · ')}` : '';
      const zona = ctx.fuente === 'nacional' ? 'NACIONAL' : 'RM/Costa';
      if (ctx.via === 'pesado_sin_registrar') {
        const u = ctx.unidades == null ? 'lo pesado que faltaba'
          : ctx.unidades === 1 ? '1 unidad pesada que faltaba' : `${ctx.unidades} unidades pesadas que faltaban`;
        const t = ctx.tiendas != null ? ` — ${ctx.tiendas} ${ctx.tiendas === 1 ? 'tienda' : 'tiendas'}` : '';
        return `Registró ${u} en el despacho ${zona}${t}`;
      }
      const desde = ctx.via === 'borrador' ? ' (desde el aviso del día sin registrar)' : '';
      return `Registró el despacho ${zona}${resumen}${desde}`;
    }
    case 'reingreso': {
      const antes   = ctx.pesoPrevio != null ? `${ctx.pesoPrevio}kg` : '?';
      const ahora   = ctx.peso != null ? `${ctx.peso}kg` : '?';
      return `Reingresó ${ctx.label ?? 'ítem'} — ya estaba pesado (${antes} → ${ahora})${en}`;
    }
    case 'registrar_tienda':
      return `Registro la tienda${en || ' (sin tienda)'}`;
    case 'merge_descarte': {
      const kgs = ctx.peso != null ? ` · ${ctx.peso}kg` : '';
      return `El sync quitó ${ctx.label ?? 'un ítem'}${kgs}${en} — lo tenía este equipo y no vino en el remoto`;
    }
    case 'conteo_borrado':
      return `Se borró el conteo de ${ctx.tiendas ?? 0} tienda${ctx.tiendas === 1 ? '' : 's'}`
           + `${ctx.label ? ` (${ctx.label})` : ''} — este equipo las tenía en pantalla sin unidades`;
    case 'lectura_pistola': {
      const que = ctx.sourceLabel === 'leida' ? 'leída'
        : ctx.sourceLabel === 'rescatada' ? 'leída con frenadas'
        : ctx.sourceLabel === 'descartada' ? 'perdida, llegó muy lenta'
        : ctx.sourceLabel === 'no_encontrada' ? 'leída, pero no existe' : (ctx.sourceLabel ?? 'lectura');
      const ritmo = ctx.pausaMaxMs != null ? ` (pausa máx. ${ctx.pausaMaxMs} ms)` : '';
      return `Pistola: ${ctx.label ?? '?'} ${que}${ritmo}${en}`;
    }
  }
}

export interface ActividadRow {
  id: number;
  created_at: string;
  fecha: string;
  actor_id: string | null;
  actor_name: string | null;
  fuente: FuenteActividad;
  accion: AccionActividad;
  tienda_cod: string | null;
  tienda_nombre: string | null;
  mensaje: string;
  detalle: Record<string, unknown> | null;
}

export interface LogActividadInput extends ActividadCtx {
  accion: AccionActividad;
  fecha?: string;  // YYYY-MM-DD local; default hoy
}

function localDate(): string {
  return fechaChile();  // día del CD — ver lib/fechaChile.ts
}

/** Registra la actividad vía API. Fire-and-forget: nunca lanza ni bloquea el flujo. */
export function logActividad(input: LogActividadInput): void {
  try {
    const { accion, fecha, ...ctx } = input;
    if (typeof window === 'undefined') return;
    const body = {
      fecha: fecha ?? localDate(),
      fuente: ctx.fuente,
      accion,
      tienda_cod: ctx.tiendaCod ?? null,
      tienda_nombre: ctx.tiendaNombre ?? null,
      mensaje: buildActividadMensaje(accion, ctx),
      detalle: {
        label: ctx.label ?? null, sourceLabel: ctx.sourceLabel ?? null,
        peso: ctx.peso ?? null, alto: ctx.alto ?? null, contenido: ctx.contenido ?? null,
        slotId: ctx.slotId ?? null,
        tiendas: ctx.tiendas ?? null, pallets: ctx.pallets ?? null, bultos: ctx.bultos ?? null,
        ...(ctx.via ? { via: ctx.via } : {}),
        ...(ctx.unidades != null ? { unidades: ctx.unidades } : {}),
        pesoPrevio: ctx.pesoPrevio ?? null, altoPrevio: ctx.altoPrevio ?? null,
        ...(ctx.pausaMaxMs != null ? { pausaMaxMs: ctx.pausaMaxMs, promedioMs: ctx.promedioMs ?? null } : {}),
        // Qué se deshizo. Antes solo quedaba en el `mensaje` («Revirtió el borrado de…»), y el
        // ranking de bono necesita saber si un borrado se revirtió para devolverle la unidad a
        // quien la pesó. Ver `rankingBono.ts`.
        ...(ctx.revierte ? { revierte: ctx.revierte } : {}),
      },
    };
    // Auth por cookie de sesión (verifyActor tiene fallback de cookie); keepalive para que
    // sobreviva a una navegación (p. ej. tras "Registrar").
    void fetch('/api/actividad', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(e => console.error('[logActividad]', e));
  } catch (e) {
    console.error('[logActividad]', e);
  }
}
