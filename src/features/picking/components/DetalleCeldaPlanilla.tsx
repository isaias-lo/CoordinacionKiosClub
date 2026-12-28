'use client';
// El detalle de un movimiento de la Planilla: sale al tocar el nombre (decidido el 27/12/2026 sobre la maqueta
// https://claude.ai/artifact/49kRJmbKDKsdPxQaPnkrmq). Junta lo que antes iba apilado bajo cada nombre —la línea
// de horas y de dónde salió el nombre— y abre «¿Quién lo hizo?» con «Cambiar nombre», que antes se abría al
// tocar el nombre. Blanco, como el menú de Imprimir: el coordinador no quiso el globo oscuro de la maqueta.

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { CeldaPlanilla, SeccionPlanilla } from '../planilla/armarPlanilla';
import { horaChile } from '../planilla/horasPlanilla';
import { estadoCompacto } from '../planilla/celdaCompacta';

export interface DetalleAbierto {
  celda: CeldaPlanilla;
  cod: string;
  seccion: SeccionPlanilla;
  /** De dónde salió el nombre («elegido en Picking a las 12:41»), si no es el del dueño de la cuenta. */
  lineaNombre: string | null;
  porQuien: string | null;
  /** La explicación de la marca ↳, si la línea es el resto de otro movimiento. */
  nota: string | null;
  /** Dónde se tocó, para abrir el globo al lado. */
  ancla: { left: number; top: number; bottom: number };
}

const ANCHO = 290;

export default function DetalleCeldaPlanilla({ abierto, ahora, largas, onCambiarNombre, onCerrar }: {
  abierto: DetalleAbierto;
  ahora: Date | null;
  largas: ReadonlyMap<string, number>;
  onCambiarNombre: () => void;
  onCerrar: () => void;
}) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fuera = (e: MouseEvent | TouchEvent) => { if (!caja.current?.contains(e.target as Node)) onCerrar(); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    // Al desplazar la tabla el globo quedaría flotando lejos de su celda: se cierra.
    const mover = () => onCerrar();
    document.addEventListener('mousedown', fuera);
    document.addEventListener('touchstart', fuera);
    document.addEventListener('keydown', tecla);
    window.addEventListener('scroll', mover, true);
    window.addEventListener('resize', mover);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('touchstart', fuera);
      document.removeEventListener('keydown', tecla);
      window.removeEventListener('scroll', mover, true);
      window.removeEventListener('resize', mover);
    };
  }, [onCerrar]);

  const { celda, cod, seccion, lineaNombre, porQuien, nota, ancla } = abierto;
  const est = estadoCompacto(celda, ahora, largas);
  const corregido = celda.origen === 'corregido';
  const puedeCambiar = !!celda.ref && !!celda.cuenta;
  const left = Math.max(8, Math.min(ancla.left, (typeof window !== 'undefined' ? window.innerWidth : 1200) - ANCHO - 8));
  // Cerca del borde de abajo abre hacia arriba.
  const alto = typeof window !== 'undefined' ? window.innerHeight : 900;
  const posicion = ancla.bottom > alto - 260 ? { bottom: alto - ancla.top + 6 } : { top: ancla.bottom + 6 };

  return createPortal(
    <div ref={caja} role="dialog" aria-label={`Detalle de ${cod} ${seccion}`}
         style={{ position: 'fixed', left, ...posicion, zIndex: 80, width: ANCHO, background: '#fff', color: '#0F172A',
                  border: '1px solid #CBD5E1', borderRadius: 12, boxShadow: '0 14px 34px rgba(15,23,42,.16)',
                  padding: '12px 14px', fontSize: 13, lineHeight: 1.45 }}>
      <div style={{ fontWeight: 800, fontSize: 14.5 }}>
        {celda.picker || '— sin asignar'}
        {celda.apoyo && celda.picker && <span className="pk-apoyo-tag" style={{ marginLeft: 6 }}>AP</span>}
      </div>
      <div style={{ color: '#64748B', fontSize: 12.5 }}>{cod} · {seccion} · {celda.registros} registros</div>
      {corregido && celda.pickerOdoo && (
        <div style={{ marginTop: 6, color: '#B45309', fontSize: 12.5 }}>Odoo decía: {celda.pickerOdoo}</div>
      )}
      {lineaNombre && (
        <div style={{ marginTop: 6, color: '#475569', fontSize: 12.5 }}>
          {lineaNombre}{porQuien ? ` · lo eligió ${porQuien}` : ''}
        </div>
      )}
      <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 12px', fontSize: 13 }}>
        {est.linea?.estado === 'listo' && (
          <>
            <span style={{ color: '#64748B' }}>Asignado</span><b>{horaChile(celda.asignadoEn ?? null) || '—'}</b>
            <span style={{ color: '#64748B' }}>Validado</span><b>{horaChile(celda.validadoEn ?? null) || '—'}</b>
            <span style={{ color: '#64748B' }}>Tardó</span><b>{est.linea.duracion}</b>
          </>
        )}
        {est.linea?.estado === 'corre' && (
          <>
            <span style={{ color: '#64748B' }}>En curso</span><b>{est.linea.rango}</b>
            <span style={{ color: '#64748B' }}>Lleva</span><b>{est.linea.duracion}</b>
          </>
        )}
        {!est.linea && <span style={{ gridColumn: '1 / -1', color: '#64748B' }}>Sin hora de asignación en Odoo.</span>}
      </div>
      {est.marca === 'alerta' && (
        <div style={{ marginTop: 8, padding: '7px 9px', borderRadius: 8, background: '#FDE2E0', color: '#7F1D1D', fontWeight: 600, fontSize: 12.5 }}>
          Su tanda lleva {est.tiempo} abierta: pasó las 2 h 30.
        </div>
      )}
      {nota && <div style={{ marginTop: 8, color: '#1E40AF', fontSize: 12 }}>{nota}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        {puedeCambiar && (
          <button type="button" onClick={onCambiarNombre}
                  style={{ flex: 1, border: '1px solid #CBD5E1', background: '#fff', color: '#1E40AF', borderRadius: 8,
                           padding: '7px 10px', font: 'inherit', fontWeight: 700, cursor: 'pointer' }}>
            Cambiar nombre
          </button>
        )}
        <button type="button" onClick={onCerrar}
                style={{ border: 'none', background: 'transparent', color: '#64748B', borderRadius: 8, padding: '7px 10px',
                         font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>
          Cerrar
        </button>
      </div>
    </div>,
    document.body,
  );
}
