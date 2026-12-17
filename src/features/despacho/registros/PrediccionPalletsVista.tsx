'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { fechaChile } from '@/lib/fechaChile';
import {
  armarFilas, capacidadObservada, coberturaVolumen, GRUPOS, medirError, palletsEstimados,
  type Grupo, type MovimientoVolumen, type UnidadBodega,
} from './utils/prediccionPallets';

// Informe de PRUEBA: ¿el volumen de Odoo predice los pallets que arma Bodega? Elige un día ya
// trabajado y compara, tienda por tienda, lo estimado contra lo guardado. Lo que se aprenda acá
// decide si la predicción pasa a una pantalla de trabajo (Enrutador, Bodega) y cómo.

const num = (n: number, d = 0) => n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const NOMBRE: Record<Grupo, string> = { comida: 'Comida', hogarAseo: 'Hogar + Aseo' };

interface Datos { movimientos: MovimientoVolumen[]; unidades: UnidadBodega[]; codigos: string[] }

export function PrediccionPalletsVista() {
  const [fecha, setFecha] = useState(fechaChile(-1));
  const [datos, setDatos] = useState<Datos | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  // Capacidad de un pallet en volumen. Vacío = usar lo observado ese día.
  const [manual, setManual] = useState<Record<Grupo, string>>({ comida: '', hogarAseo: '' });

  const cargar = useCallback(async () => {
    if (!fecha) { setError('Elige un día.'); return; }
    setCargando(true); setError('');
    try {
      const [rOdoo, rBodega] = await Promise.all([
        fetch('/api/odoo', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'volumen_dia', fecha }),
        }),
        fetch(`/api/registros/prediccion-pallets?fecha=${fecha}`),
      ]);
      const odoo = await rOdoo.json() as { movimientos?: MovimientoVolumen[]; error?: string };
      const bodega = await rBodega.json() as { unidades?: UnidadBodega[]; codigos?: string[]; error?: string };
      if (!rOdoo.ok || odoo.error) throw new Error(`Odoo: ${odoo.error ?? `error ${rOdoo.status}`}`);
      if (!rBodega.ok || bodega.error) throw new Error(`Bodega: ${bodega.error ?? `error ${rBodega.status}`}`);
      setDatos({ movimientos: odoo.movimientos ?? [], unidades: bodega.unidades ?? [], codigos: bodega.codigos ?? [] });
    } catch (e) {
      setDatos(null);
      setError(e instanceof Error ? e.message : 'No se pudo cargar');
    } finally {
      setCargando(false);
    }
  }, [fecha]);

  useEffect(() => { void cargar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filas = useMemo(
    () => (datos ? armarFilas(datos.movimientos, datos.unidades, new Set(datos.codigos)) : []),
    [datos]);
  const observada = useMemo(() => capacidadObservada(filas), [filas]);
  const cobertura = useMemo(() => coberturaVolumen(filas), [filas]);

  const capVol = useMemo(() => {
    const r = {} as Record<Grupo, number>;
    for (const g of GRUPOS) {
      const m = Number(manual[g].replace(',', '.'));
      r[g] = manual[g].trim() && m > 0 ? m : (observada.volumen[g] ?? 0);
    }
    return r;
  }, [manual, observada]);
  const capKg = useMemo(() => ({
    comida: observada.kg.comida ?? 0, hogarAseo: observada.kg.hogarAseo ?? 0,
  }), [observada]);

  const porVolumen = useCallback((f: (typeof filas)[number]) => palletsEstimados(f.volumen, capVol), [capVol]);
  const porPeso = useCallback((f: (typeof filas)[number]) => palletsEstimados(f.kg, capKg), [capKg]);
  const errVol = useMemo(() => medirError(filas, porVolumen), [filas, porVolumen]);
  const errKg = useMemo(() => medirError(filas, porPeso), [filas, porPeso]);

  return (
    <div className="px-4 pb-8">
      <form className="flex flex-wrap items-end gap-2 mb-3" onSubmit={e => { e.preventDefault(); void cargar(); }}>
        <label className="text-[13px] text-text-sub flex flex-col">Día
          <input type="date" value={fecha} max={fechaChile(0)} onChange={e => setFecha(e.target.value)}
            className="bg-white border border-border rounded px-2 py-2 text-[16px] text-text" />
        </label>
        <button type="submit" disabled={cargando}
          className="min-h-[44px] px-4 rounded bg-navy text-white font-semibold border-none cursor-pointer disabled:opacity-60">
          {cargando ? 'Cargando…' : 'Ver'}
        </button>
        {GRUPOS.map(g => (
          <label key={g} className="text-[13px] text-text-sub flex flex-col">Volumen por pallet, {NOMBRE[g]}
            <input inputMode="decimal" value={manual[g]} onChange={e => setManual(m => ({ ...m, [g]: e.target.value }))}
              placeholder={observada.volumen[g] != null ? `${num(observada.volumen[g] as number, 3)} (observado)` : 'sin dato'}
              className="bg-white border border-border rounded px-2 py-2 text-[16px] text-text w-[190px]" />
          </label>
        ))}
      </form>

      {error && <p role="alert" className="text-[14px] text-[#B91C1C]">{error}</p>}

      {datos && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
            <Cifra etiqueta="Líneas con volumen en Odoo" valor={cobertura == null ? '—' : `${num(cobertura, 1)}%`}
              detalle="Las que no tienen volumen cuentan como 0" />
            <Cifra etiqueta="Volumen por pallet observado"
              valor={`${observada.volumen.comida == null ? '—' : num(observada.volumen.comida, 2)} / ${observada.volumen.hogarAseo == null ? '—' : num(observada.volumen.hogarAseo, 2)}`}
              detalle={`Comida / Hogar+Aseo · ${observada.tiendas} tiendas sin mixtos`} />
            <Cifra etiqueta="Error por volumen" valor={`${num(errVol.errorMedio, 2)} pallets`}
              detalle={`${errVol.exactas} de ${errVol.tiendas} exactas · ${errVol.dentroDeUno} a ±1`} />
            <Cifra etiqueta="Error por peso (para comparar)" valor={`${num(errKg.errorMedio, 2)} pallets`}
              detalle={`${errKg.exactas} de ${errKg.tiendas} exactas · ${errKg.dentroDeUno} a ±1`} />
          </div>
          <p className="text-[13px] text-text-sub mb-2">
            El volumen va en la unidad de Odoo (m³ si no se cambió). La capacidad observada sale de este mismo día, así que
            el error es optimista: para probar de verdad, fija la capacidad de un día y mira el error en otros días.
            Chocolate va aparte: sale casi siempre en bultos CH.
          </p>

          <div className="overflow-x-auto bg-white rounded-lg border border-border">
            <table className="w-full text-[13px] border-collapse">
              <thead className="bg-bg">
                <tr>{['Tienda', 'Kg Comida', 'Vol. Comida', 'Kg H+A', 'Vol. H+A', 'Líneas (sin vol.)', 'Por volumen', 'Por peso', 'Bodega', 'Diferencia', 'Chocolate'].map(h => (
                  <th key={h} className="text-left font-semibold px-2 py-2 whitespace-nowrap border-b border-border">{h}</th>
                ))}</tr>
              </thead>
              <tbody>
                {filas.map(f => {
                  const est = porVolumen(f);
                  const comparable = f.conOdoo && f.conBodega && f.realTotal > 0;
                  const dif = comparable ? est - f.realTotal : null;
                  return (
                    <tr key={f.codigo} className={dif != null && Math.abs(dif) >= 2 ? 'bg-[#FFF7E0]' : ''}>
                      <td className="px-2 py-1.5 font-semibold border-b border-bg-2">{f.codigo}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{num(f.kg.comida)}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{num(f.volumen.comida, 2)}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{num(f.kg.hogarAseo)}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{num(f.volumen.hogarAseo, 2)}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{num(f.lineas)}{f.lineasSinVolumen ? ` (${num(f.lineasSinVolumen)})` : ''}</td>
                      <td className="px-2 py-1.5 text-right font-semibold border-b border-bg-2">{f.conOdoo ? est : '—'}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{f.conOdoo ? porPeso(f) : '—'}</td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">
                        {f.conBodega ? f.realTotal : '—'}{f.real.mixto ? ` (${f.real.mixto} mixto${f.real.mixto > 1 ? 's' : ''})` : ''}
                      </td>
                      <td className="px-2 py-1.5 text-right border-b border-bg-2">{dif == null ? '' : dif > 0 ? `+${dif}` : dif}</td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap border-b border-bg-2">
                        {f.palletsChocolate ? `${f.palletsChocolate} P · ` : ''}{f.bultosChocolate ? `${f.bultosChocolate} CH` : ''}
                      </td>
                    </tr>
                  );
                })}
                {filas.length === 0 && (
                  <tr><td colSpan={11} className="px-2 py-4 text-center text-text-sub">No hay movimientos ni pallets para ese día.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[12px] text-text-sub mt-2">
            En amarillo, tiendas donde la estimación por volumen se aleja 2 pallets o más. «—» en Bodega: la tienda no se
            pesó ese día; «—» en las estimaciones: Odoo no trae movimientos de esa tienda ese día.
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
