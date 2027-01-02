'use client';

// Lo que las pestañas «Como la hoja del bono» y «Revisión» piden aparte (30/12/2026): lo que la jefatura escribe en el
// respaldo (`/api/estadisticas-bono`) y la lista de packs que la hoja no reconoce (`packs_sin_reconocer`). Se pide
// SOLO desde que se abre una de esas pestañas: «Rendimiento», que es lo que más se mira, no espera nada nuevo.
//
// Hasta el 31/12/2026 el respaldo se leía una vez y nada lo volvía a leer: la jefatura marcaba «Indefinido» en la hoja, se
// tocaba «Actualizar datos» y la pestaña —y lo impreso— seguían con las marcas de antes. Ahora ese botón llama a
// `recargar`, y si la lectura falla la pestaña ofrece «Reintentar».

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DiaDeLaHoja, MarcaDeJefatura } from './bonoComoLaHoja';
import type { FilaDeControl } from './hojaDelBono';
import type { PackSinReconocer } from './packsSinReconocer';

export interface HojaDelBono {
  url: string | null;
  periodoHoja: { desde: string; hasta: string } | null;
  marcas: MarcaDeJefatura[];
  dias: DiaDeLaHoja[];
  control: FilaDeControl[];
  diasSinUnidadesHoja: string[];
}

export type EstadoCarga = 'cargando' | 'listo' | 'error';

export function useHojaDelBono(activo: boolean, desde: string, hasta: string) {
  const clave = `${desde}|${hasta}`;
  const [hoja, setHoja] = useState<{ clave: string; estado: EstadoCarga; datos?: HojaDelBono } | null>(null);
  const [packs, setPacks] = useState<{ estado: EstadoCarga; lista?: PackSinReconocer[] } | null>(null);
  // Qué período se pidió último: una respuesta de otro período que llega tarde no pisa la del que se mira.
  const pedida = useRef<string | null>(null);
  const packsPedidos = useRef(false);
  // Y el número del pedido: con «Actualizar datos» hay dos del MISMO período, y el viejo tampoco puede pisar al nuevo.
  const turno = useRef(0);

  const pedirHoja = useCallback(async () => {
    const mio = ++turno.current;
    pedida.current = clave;
    setHoja(h => ({ clave, estado: 'cargando', datos: h?.clave === clave ? h.datos : undefined }));
    try {
      const r = await fetch(`/api/estadisticas-bono?desde=${desde}&hasta=${hasta}`);
      const j = await r.json().catch(() => null) as (HojaDelBono & { ok?: boolean }) | null;
      if (!r.ok || !j?.ok) throw new Error('sin hoja');
      if (turno.current !== mio) return;
      setHoja({ clave, estado: 'listo', datos: {
        url: j.url ?? null, periodoHoja: j.periodoHoja ?? null, marcas: j.marcas ?? [], dias: j.dias ?? [],
        control: j.control ?? [], diasSinUnidadesHoja: j.diasSinUnidadesHoja ?? [] } });
    } catch {
      if (turno.current === mio) setHoja({ clave, estado: 'error' });
    }
  }, [clave, desde, hasta]);

  const pedirPacks = useCallback(async () => {
    packsPedidos.current = true;
    setPacks(p => ({ estado: 'cargando', lista: p?.lista }));
    try {
      const r = await fetch('/api/odoo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'packs_sin_reconocer' }),
      });
      const j = await r.json().catch(() => null) as { ok?: boolean; packs?: PackSinReconocer[] } | null;
      if (!r.ok || !j?.ok) throw new Error('sin packs');
      setPacks({ estado: 'listo', lista: j.packs ?? [] });
    } catch {
      setPacks({ estado: 'error' });
    }
  }, []);

  // La hoja, por período: al cambiarlo se vuelve a pedir. Los packs no dependen del período: una vez por pantalla.
  useEffect(() => {
    if (activo && pedida.current !== clave) void pedirHoja();
  }, [activo, clave, pedirHoja]);
  useEffect(() => {
    if (activo && !packsPedidos.current) void pedirPacks();
  }, [activo, pedirPacks]);

  /** Vuelve a leer las dos cosas. Si todavía no hacen falta, las leerá la pestaña al abrirse. */
  const recargar = useCallback(() => {
    if (!activo) { pedida.current = null; packsPedidos.current = false; return; }
    void pedirHoja();
    void pedirPacks();
  }, [activo, pedirHoja, pedirPacks]);

  const delPeriodo = hoja?.clave === clave ? hoja : null;
  return {
    hoja: delPeriodo?.datos ?? null,
    estadoHoja: (delPeriodo?.estado ?? 'cargando') as EstadoCarga,
    packs: packs?.lista ?? null,
    estadoPacks: (packs?.estado ?? 'cargando') as EstadoCarga,
    recargar,
  };
}
