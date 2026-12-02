'use client';

// Carga y guarda la lista de «Pickers y apoyos» contra `/api/pickers-personas`. Las reglas están en
// `personasPicking.ts`; esto solo conecta la pantalla con la API.
//
// Un `fetch` sin encabezado de autorización alcanza: `verifyActor` lee la sesión de la cookie que
// el navegador manda solo (ver `lib/apiAuth.ts`).

import { useCallback, useEffect, useState } from 'react';
import type { AreaApoyo, PersonaPicking, VinculoCuenta } from './personasPicking';

export type EstadoPersonas = 'cargando' | 'listo' | 'faltaSql' | 'error';

export type PedidoPersonas =
  | { accion: 'agregar'; nombre: string; area: AreaApoyo | null; cuenta?: string; apoyo?: boolean }
  | { accion: 'area'; id: number; area: AreaApoyo | null }
  | { accion: 'quitar'; id: number }
  | { accion: 'vincular'; cuenta: string; persona: string }
  | { accion: 'desvincular'; cuenta: string; persona: string }
  | { accion: 'usar'; cuenta: string; persona: string; dia: string };

export interface ListaPersonas {
  estado: EstadoPersonas;
  personas: PersonaPicking[];
  vinculos: VinculoCuenta[];
  error: string | null;
  /** Manda una acción y recarga. Devuelve el motivo en palabras si falló, o `null`. */
  hacer: (pedido: PedidoPersonas) => Promise<string | null>;
}

export function usePersonasPicking(): ListaPersonas {
  const [estado, setEstado] = useState<EstadoPersonas>('cargando');
  const [personas, setPersonas] = useState<PersonaPicking[]>([]);
  const [vinculos, setVinculos] = useState<VinculoCuenta[]>([]);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch('/api/pickers-personas', { cache: 'no-store' });
      const d = await r.json() as { personas?: PersonaPicking[]; vinculos?: VinculoCuenta[];
                                    faltaSql?: boolean; error?: string };
      if (d.faltaSql) { setEstado('faltaSql'); return; }
      if (!r.ok || d.error) throw new Error(d.error ?? `Error ${r.status}`);
      setPersonas(d.personas ?? []);
      setVinculos(d.vinculos ?? []);
      setError(null);
      setEstado('listo');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar la lista');
      setEstado('error');
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  const hacer = useCallback(async (pedido: PedidoPersonas) => {
    try {
      const r = await fetch('/api/pickers-personas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pedido),
      });
      const d = await r.json().catch(() => ({})) as { error?: string; faltaSql?: boolean };
      if (d.faltaSql) { setEstado('faltaSql'); return 'Falta correr el SQL de Pickers y apoyos.'; }
      if (!r.ok || d.error) return d.error ?? `No se pudo guardar (error ${r.status})`;
      await cargar();
      return null;
    } catch {
      return 'Sin conexión: no se guardó.';
    }
  }, [cargar]);

  return { estado, personas, vinculos, error, hacer };
}
