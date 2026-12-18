'use client';
/* eslint-disable @typescript-eslint/no-explicit-any -- la API de Google Maps se carga por <script> y no trae tipos en este proyecto (igual que despacho/rutas/utils/maps.ts) */

import { useEffect, useMemo, useRef, useState } from 'react';
import { isGmapsAuthFailed, onGmapsReady } from '@/features/despacho/rutas/utils/maps';
import { CD, type Punto } from '../utils/rutas';
import { manejoDeTramos, proyeccion, type Manejo } from '../utils/armarRuta';

/**
 * El mapa de las rutas de Mantención (tablero 10). Usa Google Maps con la misma clave y el mismo
 * cargador del Enrutador. Mientras Google carga —o si la clave falla, o sin señal— se ve un mapa
 * esquemático con las MISMAS posiciones reales: nunca queda un recuadro vacío.
 *
 * El recorrido va POR CALLES, como en el Enrutador (Directions de Google, `despacho/rutas/utils/maps.ts`),
 * y trae los km y el tiempo de manejo. Hasta el 18/12/2026 era una línea recta para no pedirle a
 * Google una ruta por cada cambio de orden; Jesús lo pidió como el Enrutador. Para no pedir de
 * más, se espera medio segundo después del último cambio, y una respuesta que llega tarde (ya se
 * pidió otra) se descarta. Mientras tanto, o si Google no responde, queda la línea recta punteada.
 */
export interface PinMapa extends Punto {
  id: string;
  /** Lo que va dentro del círculo: el número de parada, un ✓… Vacío = punto chico. */
  marca: string;
  nombre: string;
  color: string;
  /** Si tocarlo hace algo (sumar a la ruta). */
  alTocar?: () => void;
}

export function MapaRuta(
  { pines, recorrido, alt, colorLinea = '#0F5E9C', alManejo }:
  {
    pines: PinMapa[];
    /** Ids de los pines en el orden de la ruta: se une CD → … → CD. */
    recorrido: string[];
    alt: string;
    colorLinea?: string;
    /** Km y minutos de manejo según Google; null mientras se calcula o si Google no responde. */
    alManejo?: (m: Manejo | null) => void;
  },
) {
  const ref = useRef<HTMLDivElement>(null);
  const mapa = useRef<any>(null);
  const capas = useRef<any[]>([]);
  const trazo = useRef<any[]>([]);
  const pedido = useRef(0);
  const avisar = useRef(alManejo);
  avisar.current = alManejo;
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    let vivo = true;
    onGmapsReady(() => {
      const g = (window as any).google?.maps;
      if (!vivo || isGmapsAuthFailed() || !g || !ref.current) return;
      mapa.current = new g.Map(ref.current, {
        center: { lat: CD.lat, lng: CD.lon }, zoom: 11, mapTypeControl: false, streetViewControl: false,
        fullscreenControl: false, clickableIcons: false, gestureHandling: 'cooperative',
      });
      setGoogle(true);
    });
    return () => { vivo = false; };
  }, []);

  const clave = JSON.stringify([pines.map(p => [p.id, p.marca, p.color, p.lat, p.lon]), recorrido]);
  useEffect(() => {
    const g = (window as any).google?.maps;
    if (!google || !g || !mapa.current) return;
    for (const c of capas.current) c.setMap(null);
    capas.current = [];
    const limites = new g.LatLngBounds();
    const cd = new g.Marker({
      map: mapa.current, position: { lat: CD.lat, lng: CD.lon }, title: 'CD',
      label: { text: 'CD', color: '#fff', fontWeight: '700', fontSize: '11px' },
      icon: { path: g.SymbolPath.CIRCLE, scale: 13, fillColor: '#17212B', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 },
      zIndex: 5,
    });
    capas.current.push(cd);
    limites.extend(cd.getPosition());
    for (const p of pines) {
      const grande = !!p.marca;
      const m = new g.Marker({
        map: mapa.current, position: { lat: p.lat, lng: p.lon }, title: p.nombre,
        label: grande ? { text: p.marca, color: '#fff', fontWeight: '700', fontSize: '12px' } : undefined,
        icon: { path: g.SymbolPath.CIRCLE, scale: grande ? 13 : 7, fillColor: p.color, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 },
        zIndex: grande ? 10 : 1,
      });
      if (p.alTocar) m.addListener('click', p.alTocar);
      capas.current.push(m);
      limites.extend(m.getPosition());
    }
    mapa.current.fitBounds(limites, 48);
  }, [google, clave]); // eslint-disable-line react-hooks/exhaustive-deps -- `clave` resume `pines` y `recorrido`

  // El recorrido, aparte de los puntos: cambiar el color de un pin no vuelve a pedir la ruta.
  const porId = new Map(pines.map(p => [p.id, p]));
  const camino = recorrido.map(id => porId.get(id)).filter((p): p is PinMapa => !!p);
  const claveCamino = JSON.stringify([camino.map(p => [p.lat, p.lon]), colorLinea]);
  useEffect(() => {
    const g = (window as any).google?.maps;
    if (!google || !g || !mapa.current) return;
    for (const c of trazo.current) c.setMap(null);
    trazo.current = [];
    const n = ++pedido.current;
    avisar.current?.(null);
    if (!camino.length) return;

    const puntos = [CD, ...camino, CD].map(p => ({ lat: p.lat, lng: p.lon }));
    const recta = new g.Polyline({
      map: mapa.current, path: puntos, strokeOpacity: 0,
      icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.9, strokeColor: colorLinea, scale: 3 }, offset: '0', repeat: '14px' }],
    });
    trazo.current.push(recta);

    const pedir = (intento: number) => new g.DirectionsService().route({
      origin: puntos[0], destination: puntos[puntos.length - 1],
      waypoints: puntos.slice(1, -1).map(location => ({ location, stopover: true })),
      travelMode: g.TravelMode.DRIVING, optimizeWaypoints: false, region: 'cl',
    }, (res: any, estado: string) => {
      if (n !== pedido.current || !mapa.current) return; // llegó tarde: ya se pidió otra ruta
      if (estado === g.DirectionsStatus.OK) {
        recta.setMap(null);
        trazo.current.push(new g.DirectionsRenderer({
          map: mapa.current, directions: res, suppressMarkers: true, suppressInfoWindows: true, preserveViewport: true,
          polylineOptions: { strokeColor: colorLinea, strokeWeight: 5, strokeOpacity: 0.85 },
        }));
        avisar.current?.(manejoDeTramos(res.routes?.[0]?.legs ?? []));
      } else if (estado === g.DirectionsStatus.OVER_QUERY_LIMIT && intento < 3) {
        setTimeout(() => { if (n === pedido.current) pedir(intento + 1); }, 700 * intento);
      }
      // Cualquier otra respuesta: queda la línea recta y sin km.
    });
    const espera = setTimeout(() => pedir(1), 500);
    return () => clearTimeout(espera);
  }, [google, claveCamino]); // eslint-disable-line react-hooks/exhaustive-deps -- `claveCamino` resume el recorrido

  return (
    <div role="img" aria-label={alt} className="relative w-full overflow-hidden rounded-xl"
      style={{ aspectRatio: '1 / 1', background: '#EEF2EE', border: '1px solid var(--color-border)' }}>
      {!google && <Esquema pines={pines} recorrido={recorrido} />}
      <div ref={ref} className="absolute inset-0" style={{ visibility: google ? 'visible' : 'hidden' }} />
    </div>
  );
}

/** El mapa esquemático: posiciones reales proyectadas, sin calles. */
function Esquema({ pines, recorrido }: { pines: PinMapa[]; recorrido: string[] }) {
  const pos = useMemo(() => proyeccion([CD, ...pines]), [pines]);
  const porId = new Map(pines.map(p => [p.id, p]));
  const camino = [CD, ...recorrido.map(id => porId.get(id)).filter((p): p is PinMapa => !!p)];
  if (camino.length > 1) camino.push(CD);
  const cd = pos(CD);
  return (
    <>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
        {camino.length > 1 && (
          <polyline points={camino.map(p => { const q = pos(p); return `${q.x},${q.y}`; }).join(' ')}
            fill="none" stroke="#0F5E9C" strokeWidth="3" strokeDasharray="7 5" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      <span className="absolute -translate-x-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-xs font-bold text-white"
        style={{ left: `${cd.x}%`, top: `${cd.y}%`, background: '#17212B' }}>CD</span>
      {pines.map(p => {
        const q = pos(p);
        const grande = !!p.marca;
        const contenido = (
          <>
            <span className="inline-flex items-center justify-center rounded-full font-bold text-white"
              style={{ width: grande ? 26 : 14, height: grande ? 26 : 14, background: p.color, border: '2px solid #fff', fontSize: 12 }}>
              {p.marca}
            </span>
            {grande && <span className="whitespace-nowrap rounded bg-white px-1 text-xs font-semibold" style={{ color: '#17212B' }}>{p.nombre}</span>}
          </>
        );
        const estilo = { left: `${q.x}%`, top: `${q.y}%` };
        return p.alTocar ? (
          <button key={p.id} type="button" onClick={p.alTocar} aria-label={`Agregar ${p.nombre} a la ruta`}
            className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1" style={estilo}>{contenido}</button>
        ) : (
          <span key={p.id} className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1" style={estilo}>{contenido}</span>
        );
      })}
      <span className="absolute bottom-1 right-2 text-[11px]" style={{ color: '#5B6B5B' }}>Mapa esquemático · cargando Google Maps</span>
    </>
  );
}
