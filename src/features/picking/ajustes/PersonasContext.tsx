'use client';

// La lista de «Pickers y apoyos», UNA para toda la pantalla de Picking: el selector del nombre en
// las tarjetas y la pestaña de Ajustes leen la misma. Con una por componente, cada tarjeta pedía la
// lista a la API, y lo que se agregaba en Ajustes no aparecía en el selector hasta recargar.

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { elegibles, type Elegible } from './personasPicking';
import { usePersonasPicking, type ListaPersonas } from './usePersonasPicking';

export interface PersonasDisponibles extends ListaPersonas {
  /** Dueños de cuenta y personas sin cuenta, juntos. Ver `elegibles`. */
  lista: Elegible[];
}

const Contexto = createContext<PersonasDisponibles | null>(null);

export function ProveedorPersonas({ duenos, children }: {
  /** `picker_canonical_names`: cuenta → dueño. */
  duenos: Readonly<Record<string, string>>;
  children: ReactNode;
}) {
  const { estado, personas, vinculos, areas, areasEditables, error, hacer, renombrar, recargar, cargadaEn } = usePersonasPicking();
  const lista = useMemo(() => elegibles(duenos, personas), [duenos, personas]);
  const valor = useMemo<PersonasDisponibles>(
    () => ({ estado, personas, vinculos, areas, areasEditables, error, hacer, renombrar, recargar, cargadaEn, lista }),
    [estado, personas, vinculos, areas, areasEditables, error, hacer, renombrar, recargar, cargadaEn, lista]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** La lista compartida, o `null` fuera de la pantalla de Picking. */
export function usePersonasDisponibles(): PersonasDisponibles | null {
  return useContext(Contexto);
}
