'use client';

// Interruptor de la vista del Enrutador: la clásica de siempre o la nueva («Un paso a la vez»).
//
// Es una preferencia de ESTE equipo (localStorage), no un ajuste compartido: probar la vista nueva
// en un notebook no le cambia la pantalla a nadie más. Cambiar de vista no recarga nada: es solo
// qué se dibuja arriba del mismo tablero, con el mismo estado.

import { useCallback, useEffect, useState } from 'react';

export type VistaEnrutador = 'clasica' | 'nueva';

// La vista nueva es la de TODOS desde el 1 dic 2026 (Despacho unificado: Seco, Congelados y 2ª
// vuelta en una sola pestaña). La llave cambió a propósito: con la vieja (`enrutador_vista`), quien
// alguna vez tocó «Volver a la vista clásica» se habría quedado en la clásica sin enterarse del
// cambio. Con la nueva llave todos parten en la nueva, y la clásica sigue a un toque en el menú ···.
export const LS_VISTA_ENRUTADOR = 'enrutador_vista_2';

/** Solo «clasica» elegida a mano después del cambio vuelve a la clásica; lo demás es la nueva. */
export function leerVista(raw: string | null | undefined): VistaEnrutador {
  return raw === 'clasica' ? 'clasica' : 'nueva';
}

export function useVistaEnrutador(): [VistaEnrutador, (v: VistaEnrutador) => void] {
  // Arranca en la nueva y lee la preferencia después de montar: igual en servidor y cliente.
  const [vista, setVista] = useState<VistaEnrutador>('nueva');
  useEffect(() => {
    try { setVista(leerVista(localStorage.getItem(LS_VISTA_ENRUTADOR))); } catch { /* sin storage: nueva */ }
  }, []);
  const cambiar = useCallback((v: VistaEnrutador) => {
    setVista(v);
    try { localStorage.setItem(LS_VISTA_ENRUTADOR, v); } catch { /* queda solo para esta sesión */ }
  }, []);
  return [vista, cambiar];
}
