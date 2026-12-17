'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { fechaChile } from '@/lib/fechaChile';
import { totalesKm, type ParametrosKm, type Viaje } from './utils/informeKm';
import { confirmar } from '../shared/confirmar';
import { PrediccionPalletsVista } from './PrediccionPalletsVista';

// Pestaña «Registros» de Despacho: los informes que la operación lleva en planillas de Google,
// vistos desde la app. Por ahora uno: el de KM de los camiones propios.

interface Informe { id: string; titulo: string; descripcion: string }

const INFORMES: Informe[] = [
  {
    id: 'km-camiones',
    titulo: 'KM camiones propios',
    descripcion: 'RGZJ70 y RWVD46: viajes, paradas, pallets, bultos, km estimados y costo, desde CONTROL DESPACHO.',
  },
  {
    id: 'prediccion-pallets',
    titulo: 'Predicción de pallets (prueba)',
    descripcion: 'Pallets por tienda según el volumen de Odoo, comparados con lo que Bodega guardó ese día.',
  },
];

interface RespuestaKm {
  viajes: Viaje[];
  parametros: ParametrosKm;
  hoja: { acceso: boolean; ultimaFecha: Record<string, string | null>; error?: string };
  urlHoja: string;
}

const num = (n: number, d = 0) => n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const peso = (n: number) => `$${num(Math.round(n))}`;
const fechaCorta = (iso: string) => iso.split('-').reverse().join('-');

function primeroDelMes(iso: string): string { return `${iso.slice(0, 8)}01`; }

export function RegistrosScreen() {
  const [informe, setInforme] = useState<Informe>(INFORMES[0]);
  return (
    <div className="min-h-full bg-bg">
      <div className="px-4 pt-4 pb-2">
        <h1 className="font-barlow-condensed text-[26px] font-bold text-navy m-0">Registros</h1>
        <p className="text-[14px] text-text-sub m-0">Informes ligados a las planillas de Google.</p>
      </div>
      <div className="flex flex-wrap gap-2 px-4 pb-3">
        {INFORMES.map(i => (
          <button key={i.id} type="button" aria-pressed={i.id === informe.id} onClick={() => setInforme(i)}
            className={`text-left rounded-lg border px-3 py-2 min-h-[44px] max-w-[360px] cursor-pointer ${
              i.id === informe.id ? 'border-navy bg-white shadow-sm' : 'border-border bg-white/60'}`}>
            <div className="font-semibold text-[14px] text-text">{i.titulo}</div>
            <div className="text-[12px] text-text-sub">{i.descripcion}</div>
          </button>
        ))}
      </div>
      {informe.id === 'km-camiones' && <InformeKmVista />}
      {informe.id === 'prediccion-pallets' && <PrediccionPalletsVista />}
    </div>
  );
}

function InformeKmVista() {
  const ayer = fechaChile(-1);
  const [desde, setDesde] = useState(primeroDelMes(ayer));
  const [hasta, setHasta] = useState(ayer);
  const [datos, setDatos] = useState<RespuestaKm | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    if (!desde || !hasta || desde > hasta) { setError('Elige un rango válido.'); return; }
    setCargando(true); setError('');
    try {
      const res = await fetch(`/api/registros/informe-km?desde=${desde}&hasta=${hasta}`);
      const json = await res.json() as RespuestaKm & { error?: string };
      if (!res.ok) throw new Error(json.error ?? `Error ${res.status}`);
      setDatos(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar el informe');
    } finally {
      setCargando(false);
    }
  }, [desde, hasta]);

  useEffect(() => { void cargar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tot = useMemo(() => totalesKm(datos?.viajes ?? []), [datos]);
  const ultima = useMemo(() => {
    const fechas = Object.values(datos?.hoja.ultimaFecha ?? {}).filter((f): f is string => !!f).sort();
    return fechas.at(-1) ?? null;
  }, [datos]);
  const sinGps = useMemo(() => [...new Set((datos?.viajes ?? []).flatMap(v => v.sinGps))], [datos]);

  // Escribir en la planilla. Por defecto hasta hace 3 días: la 2ª vuelta de un día se registra al
  // día hábil siguiente, y lo que se escribe ya no se vuelve a escribir (ver la ruta POST).
  const [hastaEscribir, setHastaEscribir] = useState(fechaChile(-3));
  const [escribiendo, setEscribiendo] = useState(false);
  const [resultado, setResultado] = useState('');
  const escribir = useCallback(async () => {
    const ok = await confirmar({
      titulo: `¿Agregar a la planilla los viajes hasta el ${fechaCorta(hastaEscribir)}?`,
      detalle: 'Se agregan solo los viajes posteriores a la última fecha que ya tiene la planilla, en DETALLE y KM POR DÍA, y se actualizan los totales de RESUMEN. Lo que ya está no se toca.',
      aceptar: 'Escribir en la planilla',
    });
    if (!ok) return;
    setEscribiendo(true); setResultado('');
    try {
      const res = await fetch('/api/registros/informe-km', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hasta: hastaEscribir }),
      });
      const json = await res.json() as { viajesNuevos?: number; diasNuevos?: number; hasta?: string; error?: string };
      if (!res.ok) throw new Error(json.error ?? `Error ${res.status}`);
      setResultado(json.viajesNuevos
        ? `Listo: ${json.viajesNuevos} viajes y ${json.diasNuevos} días agregados hasta el ${fechaCorta(json.hasta ?? hastaEscribir)}.`
        : `La planilla ya estaba al día hasta el ${fechaCorta(json.hasta ?? hastaEscribir)}.`);
      void cargar();
    } catch (e) {
      setResultado(e instanceof Error ? e.message : 'No se pudo escribir la planilla');
    } finally {
      setEscribiendo(false);
    }
  }, [hastaEscribir, cargar]);

  return (
    <div className="px-4 pb-8">
      <form className="flex flex-wrap items-end gap-2 mb-3" onSubmit={e => { e.preventDefault(); void cargar(); }}>
        <label className="text-[13px] text-text-sub flex flex-col">Desde
          <input type="date" value={desde} max={hasta} onChange={e => setDesde(e.target.value)}
            className="bg-white border border-border rounded px-2 py-2 text-[16px] text-text" />
        </label>
        <label className="text-[13px] text-text-sub flex flex-col">Hasta
          <input type="date" value={hasta} min={desde} onChange={e => setHasta(e.target.value)}
            className="bg-white border border-border rounded px-2 py-2 text-[16px] text-text" />
        </label>
        <button type="submit" disabled={cargando}
          className="min-h-[44px] px-4 rounded bg-navy text-white font-semibold border-none cursor-pointer disabled:opacity-60">
          {cargando ? 'Cargando…' : 'Ver'}
        </button>
        {datos && (
          <a href={datos.urlHoja} target="_blank" rel="noreferrer" className="min-h-[44px] inline-flex items-center px-3 text-navy font-semibold">
            Abrir planilla
          </a>
        )}
      </form>

      {error && <p role="alert" className="text-[14px] text-[#B91C1C]">{error}</p>}

      {datos && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
            <Cifra etiqueta="Viajes" valor={num(tot.viajes)} detalle={`${num(tot.dias)} días · ${num(tot.paradas)} paradas`} />
            <Cifra etiqueta="Pallets / bultos" valor={`${num(tot.pallets)} / ${num(tot.bultos)}`} />
            <Cifra etiqueta="KM estimados" valor={num(tot.kmEstimados, 0)} detalle={`línea recta × ${num(datos.parametros.factor, 2)}`} />
            <Cifra etiqueta="Costo neto" valor={peso(tot.costo)} detalle={`${peso(datos.parametros.tarifa)} por km · bruto ${peso(tot.costo * 1.19)}`} />
          </div>

          <p className="text-[13px] text-text-sub mb-2">
            {datos.hoja.acceso
              ? (ultima ? `La planilla tiene viajes hasta el ${fechaCorta(ultima)}. Los posteriores aparecen marcados «Falta en la planilla».` : 'La planilla no tiene viajes todavía.')
              : 'La app no tiene acceso a la planilla del informe: se usan factor 1,30 y $500 por km.'}
          </p>
          {datos.hoja.acceso && (
            <div className="flex flex-wrap items-end gap-2 mb-3 bg-white border border-border rounded-lg px-3 py-2">
              <label className="text-[13px] text-text-sub flex flex-col">Escribir en la planilla hasta
                <input type="date" value={hastaEscribir} max={fechaChile(-1)} onChange={e => setHastaEscribir(e.target.value)}
                  className="bg-white border border-border rounded px-2 py-2 text-[16px] text-text" />
              </label>
              <button type="button" disabled={escribiendo || !hastaEscribir} onClick={() => void escribir()}
                className="min-h-[44px] px-4 rounded bg-navy text-white font-semibold border-none cursor-pointer disabled:opacity-60">
                {escribiendo ? 'Escribiendo…' : 'Escribir en la planilla'}
              </button>
              <p className="text-[12px] text-text-sub m-0 basis-full">
                La 2ª vuelta de un día se registra al día hábil siguiente: por eso se propone hasta hace 3 días.
              </p>
              {resultado && <p role="status" className="text-[13px] text-text m-0 basis-full">{resultado}</p>}
            </div>
          )}
          {sinGps.length > 0 && (
            <p className="text-[13px] text-[#B45309] mb-2">Sin GPS en Config. Tiendas, sus viajes quedan sin km: {sinGps.join(', ')}.</p>
          )}

          <div className="overflow-x-auto bg-white rounded-lg border border-border">
            <table className="w-full text-[13px] border-collapse">
              <thead className="bg-bg">
                <tr>{['Fecha', 'Día', 'Patente', 'Vuelta', 'Tiendas (en orden)', 'Paradas', 'Pallets', 'Bultos', 'KM línea recta', 'KM estimados', 'Costo', 'Transportista', ''].map(h => (
                  <th key={h} className="text-left font-semibold px-2 py-2 whitespace-nowrap border-b border-border">{h}</th>
                ))}</tr>
              </thead>
              <tbody>
                {datos.viajes.map(v => {
                  const falta = datos.hoja.acceso && (!ultima || v.fecha > ultima);
                  return (
                    <tr key={`${v.fecha}|${v.patente}|${v.vuelta}`} className={v.kmLineaRecta != null && v.kmLineaRecta > 100 ? 'bg-[#FFF7E0]' : ''}>
                      <td className="px-2 py-1.5 whitespace-nowrap border-b border-bg-2">{fechaCorta(v.fecha)}</td>
                      <td className="px-2 py-1.5 border-b border-bg-2">{v.dia}</td>
                      <td className="px-2 py-1.5 border-b border-bg-2">{v.patente}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{v.vuelta}</td>
                      <td className="px-2 py-1.5 min-w-[260px] border-b border-bg-2">{v.detalleTiendas}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{v.paradas}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{num(v.pallets)}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{num(v.bultos)}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{v.kmLineaRecta == null ? '—' : num(v.kmLineaRecta, 2)}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{v.kmEstimados == null ? '—' : num(v.kmEstimados, 2)}</td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap border-b border-bg-2">{v.costo == null ? '—' : peso(v.costo)}</td>
                      <td className="px-2 py-1.5 border-b border-bg-2">{v.transportista}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap text-[12px] text-[#B45309] border-b border-bg-2">{falta ? 'Falta en la planilla' : ''}</td>
                    </tr>
                  );
                })}
                {datos.viajes.length === 0 && (
                  <tr><td colSpan={13} className="px-2 py-4 text-center text-text-sub">No hay viajes de estas patentes en el rango.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[12px] text-text-sub mt-2">
            En amarillo, viajes de más de 100 km en línea recta. KM línea recta: CD → tiendas en el orden de CONTROL DESPACHO → CD.
          </p>
        </>
      )}
    </div>
  );
}

function Cifra({ etiqueta, valor, detalle }: { etiqueta: string; valor: string; detalle?: string }) {
  return (
    <div className="bg-white rounded-lg border border-border px-3 py-2">
      <div className="text-[12px] text-text-sub">{etiqueta}</div>
      <div className="font-barlow-condensed text-[24px] font-bold text-navy leading-tight">{valor}</div>
      {detalle && <div className="text-[12px] text-text-sub">{detalle}</div>}
    </div>
  );
}
