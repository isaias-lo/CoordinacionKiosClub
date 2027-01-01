'use client';

// Lo que va en el lugar de la lista cuando no hay datos que mostrar y no es porque el día esté vacío.
// Lo usan Actividad e Historial, en escritorio y en el teléfono.

import type { EstadoDia } from './diaMirado';

export function AvisoDelDia({ estado, onReintentar, cargando = 'Cargando…' }: {
  estado: Exclude<EstadoDia, 'listo'>;
  onReintentar: () => void;
  cargando?: string;
}) {
  if (estado === 'cargando') return <div className="pk-vacio" role="status"><span>{cargando}</span></div>;
  if (estado === 'sin-historia') return <div className="pk-vacio" role="status"><b>Hay registros desde el 28/09/2026</b></div>;
  return (
    <div className="pk-vacio" role="alert">
      <b>No se pudo leer el día.</b>
      <button type="button" className="pk-btn" onClick={onReintentar}>Reintentar</button>
    </div>
  );
}
