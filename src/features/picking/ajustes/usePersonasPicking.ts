'use client';

// Carga y guarda la lista de «Pickers y apoyos» contra `/api/pickers-personas`. Las reglas están en
// `personasPicking.ts`; esto solo conecta la pantalla con la API.
//
// Un `fetch` sin encabezado de autorización alcanza: `verifyActor` lee la sesión de la cookie que
// el navegador manda solo (ver `lib/apiAuth.ts`).
//
// ── LA LISTA SE VUELVE A PEDIR ────────────────────────────────────────────────────────────────
//
// Antes se pedía UNA vez, al abrir la pantalla de Picking. El 04/12/2026 Geraldine Guerra quedó como
// apoyo de «control interno» y el cuadro «¿Quién lo hizo?» de la Planilla no la ofrecía: la base y
// las reglas estaban bien —con esos datos el cuadro sí la muestra—, pero esa pestaña tenía la lista
// de antes. Ahora se vuelve a pedir al abrir el cuadro o el selector, al volver a la pestaña, y
// también cuando una acción falla: un «ya existe» es justamente la señal de una lista vieja.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AREAS_SIN_TABLA, debeRecargar, type AreaApoyo, type PersonaPicking, type VinculoCuenta } from './personasPicking';
import type { CambioDueno, SeccionDueno } from './duenosPorSeccion';

export type EstadoPersonas = 'cargando' | 'listo' | 'faltaSql' | 'error';

export type PedidoPersonas =
  | { accion: 'agregar'; nombre: string; area: AreaApoyo | null; cuenta?: string; apoyo?: boolean }
  | { accion: 'area'; id: number; area: AreaApoyo | null }
  | { accion: 'quitar'; id: number }
  | { accion: 'vincular'; cuenta: string; persona: string }
  | { accion: 'desvincular'; cuenta: string; persona: string }
  | { accion: 'usar'; cuenta: string; persona: string; dia: string }
  | { accion: 'crear_area'; nombre: string }
  | { accion: 'quitar_area'; nombre: string }
  | { accion: 'dueno'; cuenta: string; seccion: SeccionDueno; persona: string; desde: string };

/** Lo que devuelve corregir un nombre: el error, o cuántas tarjetas y pallets lo llevan (o se corrigieron). */
export interface ResultadoRenombre {
  error: string | null; tarjetas: number; pallets: number;
  /** Al simular: el primer y el último día con algo anotado con ese nombre (`YYYY-MM-DD`). */
  desde?: string | null; hasta?: string | null;
}

export interface ListaPersonas {
  estado: EstadoPersonas;
  personas: PersonaPicking[];
  vinculos: VinculoCuenta[];
  /** Las áreas de apoyo, en orden (`areas_apoyo`). Sin esa tabla, las de siempre. */
  areas: string[];
  /** `false` mientras no se corra el SQL de las áreas: no se pueden crear ni quitar. */
  areasEditables: boolean;
  /** Quién arma cada sección de cada cuenta, y desde cuándo (`cuenta_duenos`). Ver `duenosPorSeccion.ts`. */
  duenos: CambioDueno[];
  /** `false` mientras no se corra el SQL del dueño por sección: no se puede elegir por sección. */
  duenosEditables: boolean;
  error: string | null;
  /** Manda una acción y recarga. Devuelve el motivo en palabras si falló, o `null`. */
  hacer: (pedido: PedidoPersonas) => Promise<string | null>;
  /** Corrige el nombre de una persona sin cuenta y lo ya anotado con él (tarjetas de Picking y
   *  pallets). Con `simular`, solo cuenta cuántos lo llevan, sin cambiar nada. */
  renombrar: (id: number, nombre: string, simular?: boolean) => Promise<ResultadoRenombre>;
  /** Vuelve a pedir la lista. La usan el cuadro de la Planilla y el selector de Picking al abrirse. */
  recargar: () => Promise<void>;
  /** Cuándo llegó la última lista buena (ms desde la época), o `null` si todavía ninguna. */
  cargadaEn: number | null;
}

export function usePersonasPicking(): ListaPersonas {
  const [estado, setEstado] = useState<EstadoPersonas>('cargando');
  const [personas, setPersonas] = useState<PersonaPicking[]>([]);
  const [vinculos, setVinculos] = useState<VinculoCuenta[]>([]);
  const [areas, setAreas] = useState<string[]>([...AREAS_SIN_TABLA]);
  const [areasEditables, setAreasEditables] = useState(false);
  const [duenos, setDuenos] = useState<CambioDueno[]>([]);
  const [duenosEditables, setDuenosEditables] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargadaEn, setCargadaEn] = useState<number | null>(null);
  const ultimoPedido = useRef(0);
  const enCurso = useRef<Promise<void> | null>(null);

  const cargar = useCallback((): Promise<void> => {
    // Dos pedidos a la vez —el cuadro se abre justo al volver a la pestaña— comparten la respuesta.
    if (enCurso.current) return enCurso.current;
    ultimoPedido.current = Date.now();
    const pedido = (async () => { try {
      const r = await fetch('/api/pickers-personas', { cache: 'no-store' });
      const d = await r.json() as { personas?: PersonaPicking[]; vinculos?: VinculoCuenta[];
                                    areas?: string[]; areasEditables?: boolean;
                                    duenos?: CambioDueno[]; duenosEditables?: boolean;
                                    faltaSql?: boolean; error?: string };
      if (d.faltaSql) { setEstado('faltaSql'); return; }
      if (!r.ok || d.error) throw new Error(d.error ?? `Error ${r.status}`);
      setPersonas(d.personas ?? []);
      setVinculos(d.vinculos ?? []);
      // Un servidor anterior al 19/12/2026 no manda áreas: quedan las de siempre.
      setAreas(d.areas?.length ? d.areas : [...AREAS_SIN_TABLA]);
      setAreasEditables(!!d.areasEditables);
      // Un servidor anterior al 24/12/2026 no manda dueños: sin ellos, cada cuenta sigue con su dueño de siempre.
      setDuenos(Array.isArray(d.duenos) ? d.duenos : []);
      setDuenosEditables(!!d.duenosEditables);
      setError(null);
      setCargadaEn(Date.now());
      setEstado('listo');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar la lista');
      setEstado('error');
    } finally {
      enCurso.current = null;
    } })();
    enCurso.current = pedido;
    return pedido;
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  // Desde un error se muestra «cargando»; desde una lista buena no: la que hay sigue a la vista
  // mientras llega la nueva, sin parpadear.
  const recargar = useCallback(async () => {
    setEstado(e => (e === 'listo' ? e : 'cargando'));
    await cargar();
  }, [cargar]);

  // Volver a la pestaña: la lista pudo cambiar en otra pestaña o en otro equipo. Con un mínimo entre
  // pedidos, porque `focus` y `visibilitychange` llegan juntos y al cambiar de ventana seguido.
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState !== 'visible') return;
      if (debeRecargar(ultimoPedido.current, Date.now())) void cargar();
    };
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', alVolver);
    return () => {
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('focus', alVolver);
    };
  }, [cargar]);

  const hacer = useCallback(async (pedido: PedidoPersonas) => {
    try {
      const r = await fetch('/api/pickers-personas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pedido),
      });
      const d = await r.json().catch(() => ({})) as { error?: string; faltaSql?: boolean };
      if (d.faltaSql) { setEstado('faltaSql'); return 'Falta correr el SQL de Pickers y apoyos.'; }
      if (!r.ok || d.error) {
        // Un «ya existe» o un «no encontrado» casi siempre es esta pestaña con la lista vieja: se
        // recarga igual, para que lo que ya está aparezca y se pueda elegir.
        void cargar();
        return d.error ?? `No se pudo guardar (error ${r.status})`;
      }
      await cargar();
      return null;
    } catch {
      return 'Sin conexión: no se guardó.';
    }
  }, [cargar]);

  const renombrar = useCallback(async (id: number, nombre: string, simular = false): Promise<ResultadoRenombre> => {
    const fallo = (error: string): ResultadoRenombre => ({ error, tarjetas: 0, pallets: 0 });
    try {
      const r = await fetch('/api/pickers-personas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'renombrar', id, nombre, simular }),
      });
      const d = await r.json().catch(() => ({})) as
        { error?: string; faltaSql?: boolean; tarjetas?: number; pallets?: number; desde?: string | null; hasta?: string | null };
      if (d.faltaSql) { setEstado('faltaSql'); return fallo('Falta correr el SQL de Pickers y apoyos.'); }
      if (!r.ok || d.error) {
        // Igual que `hacer`: un «ya está en la lista» suele ser esta pestaña con la lista vieja.
        void cargar();
        return fallo(d.error ?? `No se pudo guardar (error ${r.status})`);
      }
      if (!simular) await cargar();
      return { error: null, tarjetas: d.tarjetas ?? 0, pallets: d.pallets ?? 0, desde: d.desde ?? null, hasta: d.hasta ?? null };
    } catch {
      return fallo('Sin conexión: no se guardó.');
    }
  }, [cargar]);

  return { estado, personas, vinculos, areas, areasEditables, duenos, duenosEditables, error, hacer, renombrar, recargar, cargadaEn };
}
