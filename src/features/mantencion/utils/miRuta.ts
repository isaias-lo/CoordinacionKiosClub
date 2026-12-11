// La pantalla del técnico (Fase 2, tablero 11). Módulo puro.
//
// ── LO QUE MARCÓ SIN SEÑAL SE VE IGUAL ─────────────────────────────────────────────────────────
//
// Si el técnico toca «Listo» en una bodega sin señal, el envío queda en la cola del celular. Si la
// pantalla siguiera mostrando el trabajo «abierto» hasta que vuelva la señal, lo marcaría otra vez
// —o creería que se perdió—. Por eso lo que está en la cola se SUPERPONE a lo que vino del
// servidor (`conPendientes`): el trabajo se ve marcado, con un aviso de que falta enviarlo.
//
// Lo mismo con lo que SÍ se envió (`enviados`), pero sin aviso: si después de un envío exitoso la
// recarga falla (señal que va y viene), el trabajo no puede volver a verse abierto. El técnico lo
// marcaría otra vez y el servidor le contestaría «ya está marcado». Encontrado al probar el 11/12/2026.

import type { ParadaMant, RutaMant } from '../tipos';
import { estadoParada, type AccionTecnico } from './rutas';

export interface MiRuta {
  rutas: RutaMant[];
  /** Trabajos marcados en el celular que todavía no llegan al servidor. */
  trabajosPorEnviar: Set<number>;
  /** Paradas con «Llegué» que todavía no llega al servidor. */
  llegadasPorEnviar: Set<number>;
}

/** Superpone lo que está en la cola del celular a lo que dijo el servidor. No cambia las rutas recibidas. */
export function conPendientes(
  rutas: readonly RutaMant[],
  pendientes: readonly AccionTecnico[],
  ahora: Date = new Date(),
  enviados: readonly AccionTecnico[] = [],
): MiRuta {
  const trabajosPorEnviar = new Set<number>();
  const llegadasPorEnviar = new Set<number>();
  const marcar = new Map<number, Extract<AccionTecnico, { accion: 'listo' | 'no_se_pudo' }>>();
  const llegar = new Set<number>();
  const yaEnviado = new Set<AccionTecnico>(enviados);
  for (const a of [...enviados, ...pendientes]) {
    if (a.accion === 'llegue') llegar.add(a.paradaId);
    else marcar.set(a.trabajoId, a);
  }
  const llegadaEnviada = new Set(enviados.flatMap(a => (a.accion === 'llegue' ? [a.paradaId] : [])));
  const iso = ahora.toISOString();
  const out = rutas.map(r => ({
    ...r,
    paradas: r.paradas.map(p => {
      const llegada = p.llegadaEn ?? (llegar.has(p.id) ? iso : null);
      if (!p.llegadaEn && llegar.has(p.id) && !llegadaEnviada.has(p.id)) llegadasPorEnviar.add(p.id);
      return {
        ...p,
        llegadaEn: llegada,
        trabajos: p.trabajos.map(t => {
          const a = marcar.get(t.id);
          if (!a || t.resultado) return t;
          if (!yaEnviado.has(a)) trabajosPorEnviar.add(t.id);
          return { ...t, resultado: a.accion, motivo: a.accion === 'no_se_pudo' ? a.motivo : null, texto: a.texto, resultadoEn: iso };
        }),
      };
    }),
  }));
  return { rutas: out, trabajosPorEnviar, llegadasPorEnviar };
}

/** Las rutas del día y las que vienen (las próximas, para avisar «tu próxima ruta es el lunes»). */
export function rutasPorDia(rutas: readonly RutaMant[], hoy: string): { hoy: RutaMant[]; proximas: RutaMant[] } {
  return {
    hoy: rutas.filter(r => r.fecha === hoy),
    proximas: rutas.filter(r => r.fecha > hoy).sort((a, b) => a.fecha.localeCompare(b.fecha)),
  };
}

/** La primera parada que falta terminar, en el orden que dejó Jesús. -1 si ya está todo. */
export function siguienteParada(paradas: readonly ParadaMant[]): number {
  return paradas.findIndex(p => {
    const e = estadoParada(p);
    return e !== 'lista' && e !== 'no_se_pudo';
  });
}
