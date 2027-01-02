'use client';

// Carga un día anterior para Actividad e Historial. Lo que se muestra lo decide `diaMirado.ts`.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchActivity } from './cargarDia';
import { esAnteriorALaHistoria, vistaDelDia, type RespuestaDelDia } from './diaMirado';

/** `activo` en false (se mira hoy) no consulta: hoy usa los datos en vivo de PickingScreen. */
export function useDiaMirado(dia: string, activo: boolean) {
  const [respuesta, setRespuesta] = useState<RespuestaDelDia | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    setRespuesta(null);
    if (!activo || esAnteriorALaHistoria(dia)) return;
    // Cada pedido tiene el suyo: una respuesta que llega tarde, de otro día o de un intento
    // anterior, no pisa a la del pedido vigente.
    let vigente = true;
    fetchActivity(dia)
      .then(datos => { if (vigente) setRespuesta({ dia, datos }); })
      .catch(e => {
        console.error('[seguimiento] no se pudo leer el día', dia, e);
        if (vigente) setRespuesta({ dia, datos: null });
      });
    return () => { vigente = false; };
  }, [dia, activo, intento]);

  const reintentar = useCallback(() => setIntento(n => n + 1), []);
  const vista = useMemo(() => vistaDelDia(respuesta, dia), [respuesta, dia]);
  return { ...vista, reintentar };
}
