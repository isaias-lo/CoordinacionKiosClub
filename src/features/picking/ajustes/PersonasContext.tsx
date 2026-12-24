'use client';

// La lista de «Pickers y apoyos», UNA para toda la pantalla de Picking: el selector del nombre en
// las tarjetas y la pestaña de Ajustes leen la misma. Con una por componente, cada tarjeta pedía la
// lista a la API, y lo que se agregaba en Ajustes no aparecía en el selector hasta recargar.

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { elegibles, type Elegible } from './personasPicking';
import { resolvedorDeDuenos, type DuenoResuelto, type SeccionDueno } from './duenosPorSeccion';
import type { ListaPersonas } from './usePersonasPicking';

export interface PersonasDisponibles extends ListaPersonas {
  /** Dueños de cuenta y personas sin cuenta, juntos. Ver `elegibles`. */
  lista: Elegible[];
  /** Quién arma una sección de una cuenta en un día: su historial y, si no, el dueño de siempre. */
  duenoDe: (cuenta: string, seccion: SeccionDueno, dia: string) => DuenoResuelto;
  /** `picker_canonical_names`: cuenta → dueño de siempre. */
  canonicos: Readonly<Record<string, string>>;
}

const Contexto = createContext<PersonasDisponibles | null>(null);

/**
 * `datos` lo carga la pantalla de Picking con `usePersonasPicking` y lo pasa: la propia pantalla
 * también necesita el dueño de cada sección para nombrar las tarjetas, y está POR ENCIMA de este
 * proveedor. Con un `usePersonasPicking` acá adentro habría dos pedidos y dos listas.
 */
export function ProveedorPersonas({ duenos, datos, children }: {
  /** `picker_canonical_names`: cuenta → dueño. */
  duenos: Readonly<Record<string, string>>;
  datos: ListaPersonas;
  children: ReactNode;
}) {
  const lista = useMemo(() => elegibles(duenos, datos.personas), [duenos, datos.personas]);
  const duenoDe = useMemo(() => resolvedorDeDuenos(datos.duenos, duenos), [datos.duenos, duenos]);
  const valor = useMemo<PersonasDisponibles>(
    () => ({ ...datos, lista, duenoDe, canonicos: duenos }),
    [datos, lista, duenoDe, duenos]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** La lista compartida, o `null` fuera de la pantalla de Picking. */
export function usePersonasDisponibles(): PersonasDisponibles | null {
  return useContext(Contexto);
}
