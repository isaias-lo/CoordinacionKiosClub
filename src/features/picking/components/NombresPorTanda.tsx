'use client';

// El nombre de cada tanda de un encargado, cuando la cuenta tuvo dos o más en la tienda. Mockup
// aprobado el 11/12/2026 (sección 7, «La tarjeta de Picking»): una fila por tanda —la tanda, lo que
// lleva y quién la hizo—, con el mismo selector de siempre. Lo que se elige en una fila vale SOLO
// para esa tanda: su etiqueta, Bodega, la Planilla y Estadísticas. Ver `planilla/nombrePorTanda.ts`.
//
// Solo presentación: qué se escribe y qué pallets se renombran lo decide PickingScreen.

import React from 'react';
import { SelectorPersona } from './SelectorPersona';
import type { SeccionDueno } from '../ajustes/duenosPorSeccion';

/** Una tanda de la tarjeta, lista para mostrar. */
export interface TandaDelEncargado {
  /** «BATCH/DT/73961». */
  tanda: string;
  /** Lo que lleva: «Aseo 2», «Comida + Hogar». */
  titulo: string;
  /** El nombre que lleva su etiqueta: el suyo, o el de la tarjeta si nadie eligió uno. */
  nombre: string;
  /** «Aseo 2 cambiado en la Planilla a las 12:41», o `null` si se eligió acá. */
  nota: string | null;
}

export function NombresPorTanda({ cuenta, tandas, onCambio, grande = false, seccion }: {
  /** La cuenta de Odoo de la tarjeta (`group.key`). */
  cuenta: string;
  tandas: readonly TandaDelEncargado[];
  onCambio: (tanda: string, nombre: string) => void;
  grande?: boolean;
  /** La sección de la pestaña, para ofrecer arriba a quien la arma. Ver `SelectorPersona`. */
  seccion?: SeccionDueno;
}) {
  const notas = tandas.map(t => t.nota).filter((n): n is string => !!n);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {tandas.map(t => (
        <div key={t.tanda} role="group" aria-label={`Tanda ${t.tanda}, ${t.titulo}`}
             style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 10px' }}>
          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 120, flex: '0 1 150px' }}>
            <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12, fontWeight: 700, color: '#6D28D9' }}>
              {t.tanda}
            </span>
            <span style={{ fontSize: 12.5, color: '#475569' }}>{t.titulo}</span>
          </span>
          <span style={{ flex: '1 1 200px', minWidth: 0 }}>
            <SelectorPersona cuenta={cuenta} valor={t.nombre} onCambio={nombre => onCambio(t.tanda, nombre)} grande={grande} seccion={seccion}
              respaldo={
                <input type="text" value={t.nombre} onChange={e => onCambio(t.tanda, e.target.value)}
                  aria-label={`Nombre de la tanda ${t.tanda}`} placeholder={`${cuenta} — ingresa nombre real…`}
                  style={{ width: '100%', boxSizing: 'border-box', minHeight: 40, padding: '0 12px', font: 'inherit',
                           fontSize: 15, border: '1px solid rgba(22,163,74,0.5)', borderRadius: 8, background: '#FFFFFF' }} />
              } />
          </span>
        </div>
      ))}
      {notas.map(n => <div key={n} style={{ fontSize: 12, color: '#64748B' }}>{n}</div>)}
    </div>
  );
}
