// Ajustes › Equipo (tablero 16, aprobado el 21/12/2026). Módulo puro.
//
// ── POR QUÉ EXISTE ────────────────────────────────────────────────────────────────────────────
//
// Un supervisor solo ve y pide para las tiendas que tiene en `mant_supervisor_tiendas`. Hasta el
// 20/12/2026 ninguna pantalla escribía esa tabla: estaba vacía, y un supervisor que entrara veía
// «Todavía no tienes tiendas asignadas» sin poder pedir nada. La auditoría de ese día lo encontró
// como lo primero que impedía usar Mantención.
//
// ── QUIÉN ASIGNA ──────────────────────────────────────────────────────────────────────────────
//
// Jesús (encargado de Mantención) y los administradores: los mismos que `veTodo`. Crear la CUENTA
// sigue siendo solo de administradores, en Usuarios; acá se organiza a quien ya tiene cuenta.

import { z } from 'zod';

export interface PersonaEquipo { id: string; nombre: string; correo: string | null }
export interface TiendaEquipo { codigo: string; nombre: string }
export interface Asignacion { supervisorId: string; codigoTienda: string }

export interface SupervisorConTiendas extends PersonaEquipo { tiendas: TiendaEquipo[] }

export interface Equipo {
  supervisores: SupervisorConTiendas[];
  /** Tiendas activas sin ningún supervisor: sus arreglos solo entran por WhatsApp o en visita. */
  sinSupervisor: TiendaEquipo[];
  /** Cuántos supervisores no tienen ninguna tienda (no pueden pedir nada). */
  sinTiendas: number;
}

const porCodigo = (a: TiendaEquipo, b: TiendaEquipo) => a.codigo.localeCompare(b.codigo, 'es');

/**
 * Junta personas, asignaciones y tiendas. Una asignación a una tienda que ya no está activa se
 * muestra igual (con su código como nombre si no se conoce): el supervisor la sigue viendo, y
 * esconderla haría imposible quitársela.
 */
export function armarEquipo(
  supervisores: readonly PersonaEquipo[],
  asignaciones: readonly Asignacion[],
  tiendas: readonly TiendaEquipo[],
): Equipo {
  const nombre = new Map(tiendas.map(t => [t.codigo.toUpperCase(), t.nombre]));
  const deCada = new Map<string, TiendaEquipo[]>();
  const conSupervisor = new Set<string>();
  const ids = new Set(supervisores.map(s => s.id));
  for (const a of asignaciones) {
    if (!ids.has(a.supervisorId)) continue; // de una cuenta que ya no es supervisor
    const k = a.codigoTienda.toUpperCase();
    conSupervisor.add(k);
    deCada.set(a.supervisorId, [...(deCada.get(a.supervisorId) ?? []), { codigo: a.codigoTienda, nombre: nombre.get(k) ?? a.codigoTienda }]);
  }
  const lista = supervisores
    .map(s => ({ ...s, tiendas: (deCada.get(s.id) ?? []).sort(porCodigo) }))
    // Los que no tienen tiendas primero: son los que hay que resolver.
    .sort((a, b) => Number(a.tiendas.length > 0) - Number(b.tiendas.length > 0) || a.nombre.localeCompare(b.nombre, 'es'));
  return {
    supervisores: lista,
    sinSupervisor: tiendas.filter(t => !conSupervisor.has(t.codigo.toUpperCase())).sort(porCodigo),
    sinTiendas: lista.filter(s => s.tiendas.length === 0).length,
  };
}

/** El aviso de arriba de Equipo. */
export function estadoEquipo(e: Equipo, tecnicos: number): { tono: 'ok' | 'aviso'; titulo: string; texto: string } {
  if (e.supervisores.length === 0) {
    return {
      tono: 'aviso', titulo: 'Todavía no hay supervisores con cuenta',
      texto: 'Un administrador los crea en Usuarios con el rol «Supervisor de tienda». Apenas existan, aparecen aquí para asignarles tiendas.',
    };
  }
  if (e.sinTiendas > 0) {
    return {
      tono: 'aviso',
      titulo: `${e.sinTiendas} ${e.sinTiendas === 1 ? 'supervisor no puede' : 'supervisores no pueden'} pedir arreglos todavía`,
      texto: 'Asígnale al menos una tienda: sin eso, al entrar ve «Todavía no tienes tiendas asignadas».',
    };
  }
  const tec = tecnicos === 0 ? ' Falta crear a los técnicos: sin ellos no se pueden armar rutas.' : '';
  return {
    tono: tecnicos === 0 ? 'aviso' : 'ok',
    titulo: 'Todos los supervisores tienen tiendas',
    texto: `${e.sinSupervisor.length ? `${e.sinSupervisor.length === 1 ? 'Queda 1 tienda' : `Quedan ${e.sinSupervisor.length} tiendas`} sin supervisor: sus arreglos entran por WhatsApp o en visita.` : 'Todas las tiendas tienen supervisor.'}${tec}`,
  };
}

/** Lo que manda la pantalla para asignar o quitar una tienda. */
export const AsignacionSchema = z.object({
  supervisorId: z.string().uuid(),
  codigoTienda: z.string().trim().min(1).max(20),
});
