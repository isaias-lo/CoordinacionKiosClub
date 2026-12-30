'use client';

// Lo que las pestañas «Como la hoja del bono» y «Revisión» piden aparte (30/12/2026): lo que la jefatura escribe en el
// respaldo (`/api/estadisticas-bono`) y la lista de packs que la hoja no reconoce (`packs_sin_reconocer`). Se pide
// SOLO con una de esas pestañas abierta: «Rendimiento», que es lo que más se mira, no espera nada nuevo.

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

  const pedirHoja = useCallback(async () => {
    pedida.current = clave;
    setHoja(h => ({ clave, estado: 'cargando', datos: h?.clave === clave ? h.datos : undefined }));
    try {
      const r = await fetch(`/api/estadisticas-bono?desde=${desde}&hasta=${hasta}`);
      const j = await r.json().catch(() => null) as (HojaDelBono & { ok?: boolean }) | null;
      if (!r.ok || !j?.ok) throw new Error('sin hoja');
      if (pedida.current !== clave) return;
      setHoja({ clave, estado: 'listo', datos: {
        url: j.url ?? null, periodoHoja: j.periodoHoja ?? null, marcas: j.marcas ?? [], dias: j.dias ?? [],
        control: j.control ?? [], diasSinUnidadesHoja: j.diasSinUnidadesHoja ?? [] } });
    } catch {
      if (pedida.current === clave) setHoja({ clave, estado: 'error' });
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

  const delPeriodo = hoja?.clave === clave ? hoja : null;
  return {
    hoja: delPeriodo?.datos ?? null,
    estadoHoja: (delPeriodo?.estado ?? 'cargando') as EstadoCarga,
    packs: packs?.lista ?? null,
    estadoPacks: (packs?.estado ?? 'cargando') as EstadoCarga,
    recargar: () => { void pedirHoja(); void pedirPacks(); },
  };
}
