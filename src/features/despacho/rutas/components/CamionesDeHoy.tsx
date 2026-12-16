'use client';

// Flota → «Camiones de hoy» (16 dic 2026): acá se habilita cada camión para un tablero (Seco,
// Congelados, 2ª vuelta) y se le pone su gente. Isaias pidió que los camiones se sumen desde Flota
// y no desde Despacho, y que sin conductor y pioneta no se pueda cerrar.
//
// Habilitar es lo mismo que el «+ Sumar camión» de antes, con el mismo estado y los mismos
// manejadores: en Seco y Congelados la selección por tablero (`flotaPorTablero.ts`); en 2ª vuelta,
// que no tiene selección propia, el «encendido» de siempre.

import { useMemo, useState } from 'react';
import type { Vehiculo } from '../data/flota';
import { agruparCamionesPorEmpresa } from '../utils/empresaFlota';
import { etiquetaTipoVehiculo } from '../utils/tipoVehiculo';
import { deCamion, faltantes, textoFaltan, textoTripulacion, type CampoTripulacion, type TableroTripulacion, type TripulacionDia } from '../utils/tripulacion';
import { CabeceraA, InterruptorA, SegmentadoA, TarjetaA } from './ControlesA';
import { TripulacionCampos, type CatalogoPersonal } from './TripulacionCampos';

const TABLEROS: readonly (readonly [TableroTripulacion, string])[] = [['seco', 'Seco'], ['cong', 'Congelados'], ['v2', '2ª vuelta']];

export default function CamionesDeHoy({
  flota, tablero, onTablero, habilitado, onAlternar, tripulacion, onCambio, tiendasDe, cerradoDe, catalogo, onIrAQuienManeja,
}: {
  flota: Vehiculo[];
  tablero: TableroTripulacion;
  onTablero: (t: TableroTripulacion) => void;
  habilitado: (t: TableroTripulacion, v: Vehiculo) => boolean;
  onAlternar: (t: TableroTripulacion, v: Vehiculo) => void;
  tripulacion: TripulacionDia;
  onCambio: (t: TableroTripulacion, patente: string, campo: CampoTripulacion, valor: string) => void;
  /** Tiendas que ya lleva en ese tablero. */
  tiendasDe: (t: TableroTripulacion, patente: string) => number;
  cerradoDe: (t: TableroTripulacion, patente: string) => boolean;
  catalogo: CatalogoPersonal;
  /** Un camión cerrado cambia su gente en «Quién maneja», sobre la ruta ya guardada. */
  onIrAQuienManeja?: () => void;
}) {
  const [buscar, setBuscar] = useState('');
  const on = flota.filter(v => habilitado(tablero, v));
  const off = flota.filter(v => !habilitado(tablero, v));
  const sinGente = on.filter(v => !cerradoDe(tablero, v.p) && faltantes(deCamion(tripulacion, tablero, v.p)).length > 0).length;
  const offFiltrados = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return q ? off.filter(v => `${v.p} ${v.empresa} ${v.t}`.toLowerCase().includes(q)) : off;
  }, [off, buscar]);
  const vehiculo = tablero === 'cong' ? 'furgón' : 'camión';

  const detalleDe = (v: Vehiculo) => {
    const tipo = etiquetaTipoVehiculo(v.t);
    return [v.empresa || 'Sin empresa', tipo.texto, tablero === 'cong' ? `${v.b} B` : `${v.c} P`].filter(Boolean).join(' · ');
  };

  return (
    <div className="flex flex-col gap-4 max-w-[1100px]">
      <SegmentadoA etiqueta="Tablero" opciones={TABLEROS} valor={tablero} onCambio={onTablero} />

      <TarjetaA className="overflow-hidden">
        <CabeceraA
          titulo={`Habilitados para ${TABLEROS.find(t => t[0] === tablero)![1]}`}
          detalle={`${on.length} ${on.length === 1 ? vehiculo : tablero === 'cong' ? 'furgones' : 'camiones'}${sinGente ? ` · ${sinGente} sin su gente` : ''}`}
        />
        {on.length === 0 ? (
          <div className="px-4 py-6 text-apoyo text-kmuted">Todavía ninguno. Habilítalos abajo: recién ahí aparecen en Despacho para cargarles tiendas.</div>
        ) : (
          <div className="divide-y divide-black/[0.07]">
            {on.map(v => {
              const gente = deCamion(tripulacion, tablero, v.p);
              const cerrado = cerradoDe(tablero, v.p);
              const lleva = tiendasDe(tablero, v.p);
              const falta = textoFaltan(faltantes(gente));
              return (
                <div key={v.p} className="px-4 py-3.5 flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex-1 min-w-0 flex flex-col">
                      <span className="flex items-baseline gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[18px] text-ktext">{v.p}</span>
                        {cerrado
                          ? <span className="text-rotulo tracking-normal font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-800">Cerrado</span>
                          : falta
                            ? <span className="text-rotulo tracking-normal font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{falta}</span>
                            : <span className="text-rotulo tracking-normal font-bold px-2 py-0.5 rounded-full bg-knavy/[0.08] text-knavy">Listo para cerrar</span>}
                      </span>
                      <span className="text-rotulo tracking-normal text-kmuted truncate">
                        {detalleDe(v)}{lleva > 0 ? ` · lleva ${lleva} ${lleva === 1 ? 'tienda' : 'tiendas'}` : ''}
                      </span>
                    </span>
                    {!cerrado && (
                      <InterruptorA on etiqueta={`Quitar ${v.p} de este tablero`}
                        onCambio={() => {
                          if (lleva > 0 && !confirm(`${v.p} lleva ${lleva} ${lleva === 1 ? 'tienda' : 'tiendas'}. Si lo quitas, siguen asignadas y se verá marcado en Despacho. ¿Quitarlo igual?`)) return;
                          onAlternar(tablero, v);
                        }} />
                    )}
                  </div>
                  {cerrado
                    ? (
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="text-apoyo text-ktext2 flex-1 min-w-0">👤 {textoTripulacion(gente) || 'Sin datos'}</span>
                        {onIrAQuienManeja && (
                          <button type="button" onClick={onIrAQuienManeja}
                            className="min-h-[40px] px-3 rounded-[10px] border border-black/[0.14] bg-white text-apoyo font-semibold text-knavy hover:border-knavy/40">
                            Cambiar en Quién maneja
                          </button>
                        )}
                      </div>
                    )
                    : <TripulacionCampos valor={gente} catalogo={catalogo} onCambio={(c, val) => onCambio(tablero, v.p, c, val)} />}
                </div>
              );
            })}
          </div>
        )}
      </TarjetaA>

      <TarjetaA className="overflow-hidden">
        <CabeceraA titulo="Sin habilitar" detalle={`${off.length}`}>
          <input value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar patente o empresa"
            className="h-10 px-3 rounded-[10px] border border-black/[0.15] text-apoyo bg-white min-w-0 w-[220px] max-w-full" />
        </CabeceraA>
        <div className="p-2.5 flex flex-col gap-3">
          {agruparCamionesPorEmpresa(offFiltrados, v => v.empresa).map(g => (
            <div key={g.empresa} className="flex flex-col gap-0.5">
              <span className="px-1.5 text-rotulo font-bold uppercase" style={{ color: g.color }}>{g.empresa}</span>
              {g.items.map(v => (
                <div key={v.p} className="flex items-center gap-3 rounded-[10px] px-2 py-1.5 min-h-[48px] hover:bg-kbg">
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="font-mono font-bold text-apoyo text-ktext">{v.p}</span>
                    <span className="text-rotulo tracking-normal text-kmuted truncate">{detalleDe(v)}</span>
                  </span>
                  <InterruptorA on={false} etiqueta={`Habilitar ${v.p}`} onCambio={() => onAlternar(tablero, v)} />
                </div>
              ))}
            </div>
          ))}
          {offFiltrados.length === 0 && <div className="px-2 py-3 text-apoyo text-kmuted">{off.length ? 'Nada con ese nombre.' : 'Todos están habilitados.'}</div>}
        </div>
      </TarjetaA>
    </div>
  );
}
