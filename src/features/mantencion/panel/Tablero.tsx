'use client';

import { useEffect, useMemo, useState } from 'react';
import { fechaChile } from '@/lib/fechaChile';
import { ZONAS_MANTENCION, etiquetaZona } from '../utils/zonaTienda';
import { esTrabajoAbierto, textoAlerta, type FichaTienda } from '../utils/tablero';
import {
  ORDEN, ORDENES, esOrden, lineaDePedido, ordenarFichas, quePasa, ultimaCerrada, type OrdenTiendas,
} from '../utils/listaTiendas';
import { etiquetaUrgencia } from '../utils/tarjeta';
import { ETIQUETA_MOTIVO, type SolicitudMant } from '../tipos';
import { Insignia, Tarjeta } from '../ui';
import { TarjetaGestion } from './TarjetaGestion';
import { contar, plural } from '../utils/plural';

const TODAS = 'Todas';
type Vista = 'lista' | 'tarjetas';
// Preferencias de quien mira, en este navegador: no son datos de nadie más.
const CLAVE_VISTA = 'mant_tablero_vista';
const CLAVE_ORDEN = 'mant_tablero_orden';

const leer = (clave: string): string | null => {
  try { return window.localStorage.getItem(clave); } catch { return null; }
};
const guardar = (clave: string, valor: string) => {
  try { window.localStorage.setItem(clave, valor); } catch { /* sin almacenamiento */ }
};

const BARRA: Record<string, string> = { roja: 'var(--est-error)', ambar: 'var(--est-aviso)' };

/**
 * Las tiendas con trabajo abierto (tablero 18, aprobado el 26/12/2026). Se pueden ordenar por
 * prioridad —el orden de siempre (`prioridad.ts`)—, urgencias, cantidad o antigüedad, y ver en
 * lista o en tarjetas. «+ A la ruta» junta tiendas para llevarlas de una vez a «Armar ruta».
 * La lógica está en `utils/listaTiendas.ts`, con tests.
 */
export function Tablero(
  { fichas, solicitudes, tiendaAbierta, abrirTienda, alCambiar, diasAntiguedad, armarRuta }:
  {
    fichas: FichaTienda[]; solicitudes: SolicitudMant[]; tiendaAbierta: string | null;
    abrirTienda: (cod: string | null) => void; alCambiar: () => void;
    diasAntiguedad: number;
    /** Lleva las tiendas elegidas a «Armar ruta». */
    armarRuta: (codigos: string[]) => void;
  },
) {
  const [zona, setZona] = useState(TODAS);
  const [orden, setOrden] = useState<OrdenTiendas>('prioridad');
  const [vista, setVista] = useState<Vista>('lista');
  const [canasta, setCanasta] = useState<string[]>([]);

  useEffect(() => {
    const v = leer(CLAVE_VISTA);
    if (v === 'lista' || v === 'tarjetas') setVista(v);
    const o = leer(CLAVE_ORDEN);
    if (esOrden(o)) setOrden(o);
  }, []);
  const elegirVista = (v: Vista) => { setVista(v); guardar(CLAVE_VISTA, v); };
  const elegirOrden = (o: OrdenTiendas) => { setOrden(o); guardar(CLAVE_ORDEN, o); };

  const zonas = useMemo(() => {
    const base = [TODAS, ...ZONAS_MANTENCION.map(etiquetaZona)];
    return fichas.some(f => f.zona === 'Sin zona') ? [...base, 'Sin zona'] : base;
  }, [fichas]);
  const visibles = ordenarFichas(fichas.filter(f => zona === TODAS || f.zona === zona), orden);
  const abierta = tiendaAbierta ? fichas.find(f => f.codigoTienda === tiendaAbierta) ?? null : null;
  const deLaTienda = (cod: string) => solicitudes.filter(s => s.codigoTienda.toUpperCase() === cod.toUpperCase());

  const alternarCanasta = (cod: string) => setCanasta(c => (c.includes(cod) ? c.filter(x => x !== cod) : [...c, cod]));
  const nombresCanasta = canasta.map(c => fichas.find(f => f.codigoTienda === c)?.nombre ?? c);

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-base font-bold">Solicitudes por tienda</h2>
        <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>{ORDEN[orden].explica}</p>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Chips etiqueta="Ordenar por" valor={orden} alElegir={elegirOrden}
          opciones={ORDENES.map(o => ({ valor: o, texto: ORDEN[o].texto }))} />
        <Chips etiqueta="Ver" valor={vista} alElegir={elegirVista}
          opciones={[{ valor: 'lista', texto: 'Lista' }, { valor: 'tarjetas', texto: 'Tarjetas' }]} />
        <Chips etiqueta="Zona" valor={zona} alElegir={setZona} opciones={zonas.map(z => ({ valor: z, texto: z }))} />
      </div>

      {canasta.length > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3"
          style={{ background: 'var(--est-ok-suave)', border: '1px solid var(--est-ok)', color: 'var(--color-text)' }}>
          <p className="text-sm">
            <span className="font-semibold">{contar(canasta.length, 'tienda')} para la ruta:</span> {nombresCanasta.join(', ')}.
            {' '}Llegan juntas a «Armar ruta».
          </p>
          <span className="flex gap-2">
            <button type="button" onClick={() => setCanasta([])} className="min-h-[40px] px-2 text-sm font-semibold underline">Vaciar</button>
            <button type="button" onClick={() => armarRuta(canasta)}
              className="min-h-[40px] rounded-xl px-4 text-sm font-bold" style={{ background: 'var(--color-primary)', color: '#fff' }}>
              Armar la ruta →
            </button>
          </span>
        </div>
      )}

      {visibles.length === 0 && (
        <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
          {fichas.length === 0 ? 'No hay solicitudes abiertas.' : 'No hay tiendas con solicitudes en esta zona.'}
        </p>
      )}

      {vista === 'lista' ? (
        visibles.length > 0 && (
          <ListaTiendas fichas={visibles} deLaTienda={deLaTienda} abierta={abierta?.codigoTienda ?? null}
            abrir={cod => abrirTienda(abierta?.codigoTienda === cod ? null : cod)}
            gestionar={cod => { elegirVista('tarjetas'); abrirTienda(cod); }}
            canasta={canasta} alternarCanasta={alternarCanasta} diasAntiguedad={diasAntiguedad} />
        )
      ) : (
        <div className={abierta ? 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]' : ''}>
          <div className={abierta ? 'grid content-start gap-3 sm:grid-cols-2' : 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'}>
            {visibles.map(f => <TarjetaTienda key={f.codigoTienda} f={f} activa={abierta?.codigoTienda === f.codigoTienda}
              alAbrir={() => abrirTienda(abierta?.codigoTienda === f.codigoTienda ? null : f.codigoTienda)}
              enCanasta={canasta.includes(f.codigoTienda)} alternarCanasta={() => alternarCanasta(f.codigoTienda)} />)}
          </div>
          {abierta && (
            <DetalleTienda f={abierta} solicitudes={deLaTienda(abierta.codigoTienda)}
              cerrar={() => abrirTienda(null)} alCambiar={alCambiar} />
          )}
        </div>
      )}
    </div>
  );
}

function Chips<T extends string>(
  { etiqueta, valor, opciones, alElegir }:
  { etiqueta: string; valor: T; opciones: Array<{ valor: T; texto: string }>; alElegir: (v: T) => void },
) {
  return (
    <div role="group" aria-label={etiqueta} className="flex flex-wrap items-center gap-1">
      <span className="mr-1 text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--color-text-sub)' }}>{etiqueta}</span>
      {opciones.map(o => (
        <button key={o.valor} type="button" aria-pressed={valor === o.valor} onClick={() => alElegir(o.valor)}
          className="min-h-[36px] rounded-full px-3 text-sm font-semibold"
          style={valor === o.valor
            ? { background: 'var(--color-text)', color: 'var(--color-bg)' }
            : { background: 'var(--color-bg-2)', color: 'var(--color-text-sub)' }}>
          {o.texto}
        </button>
      ))}
    </div>
  );
}

function BotonRuta({ en, alternar }: { en: boolean; alternar: () => void }) {
  return (
    <button type="button" onClick={alternar} aria-pressed={en}
      className="min-h-[36px] whitespace-nowrap rounded-full px-3 text-sm font-semibold"
      style={en
        ? { background: 'var(--est-ok-suave)', color: 'var(--est-ok)', border: '1px solid var(--est-ok)' }
        : { background: 'var(--color-card)', color: 'var(--color-text)', border: '1px solid var(--color-text)' }}>
      {en ? '✓ Para la ruta' : '+ A la ruta'}
    </button>
  );
}

const COLUMNAS = 'md:grid-cols-[minmax(0,2fr)_4.5rem_4.5rem_5.5rem_minmax(0,2.4fr)_8.5rem]';

/** La vista en lista: una fila por tienda; al abrirla, cada pedido con quién lo ingresó y en qué está. */
function ListaTiendas(
  { fichas, deLaTienda, abierta, abrir, gestionar, canasta, alternarCanasta, diasAntiguedad }:
  {
    fichas: FichaTienda[]; deLaTienda: (cod: string) => SolicitudMant[]; abierta: string | null;
    abrir: (cod: string) => void; gestionar: (cod: string) => void;
    canasta: string[]; alternarCanasta: (cod: string) => void; diasAntiguedad: number;
  },
) {
  const hoy = fechaChile();
  const colorDias = (d: number) => d >= diasAntiguedad * 2 ? 'var(--est-error)' : d >= diasAntiguedad ? 'var(--est-aviso)' : 'var(--color-text)';
  return (
    <div className="overflow-hidden rounded-xl" style={{ border: '1px solid var(--color-border)', background: 'var(--color-card)', color: 'var(--color-text)' }}>
      <div className={`hidden gap-3 px-4 py-2 text-xs font-bold uppercase tracking-wide md:grid ${COLUMNAS}`}
        style={{ color: 'var(--color-text-sub)', background: 'var(--color-bg-2)' }}>
        <span>Tienda</span><span className="text-right">Abiertas</span><span className="text-right">Urgentes</span>
        <span className="text-right">Más antigua</span><span>Qué pasa</span><span />
      </div>
      <ul>
        {fichas.map(f => {
          const suyas = deLaTienda(f.codigoTienda);
          const esta = abierta === f.codigoTienda;
          return (
            <li key={f.codigoTienda} style={{ borderTop: '1px solid var(--color-border)', borderLeft: `5px solid ${BARRA[f.nivel ?? ''] ?? 'transparent'}` }}>
              <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 ${COLUMNAS}`}>
                <button type="button" onClick={() => abrir(f.codigoTienda)} aria-expanded={esta}
                  className="flex min-w-0 items-start gap-2 text-left">
                  <span aria-hidden="true" className="w-3 shrink-0 pt-0.5 text-sm" style={{ color: 'var(--color-text-sub)' }}>{esta ? '▾' : '▸'}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{f.nombre}</span>
                    <span className="block text-xs" style={{ color: 'var(--color-text-sub)' }}>{f.codigoTienda} · {f.zona}</span>
                  </span>
                </button>
                <span className="text-right text-sm md:text-base">
                  <span className="font-bold tabular-nums">{f.abiertas}</span>
                  <span className="md:hidden" style={{ color: 'var(--color-text-sub)' }}> {plural(f.abiertas, 'abierta')}</span>
                </span>
                <span className="hidden text-right font-bold tabular-nums md:block" style={{ color: f.urgentes ? 'var(--est-error)' : 'var(--color-text-sub)' }}>{f.urgentes}</span>
                <span className="hidden text-right text-sm tabular-nums md:block" style={{ color: colorDias(f.diasMasAntigua) }}>{contar(f.diasMasAntigua, 'día')}</span>
                <span className="col-span-2 pl-5 text-sm md:col-span-1 md:pl-0">{quePasa(f, suyas, hoy, diasAntiguedad)}</span>
                <span className="col-span-2 pl-5 md:col-span-1 md:pl-0 md:text-right">
                  <BotonRuta en={canasta.includes(f.codigoTienda)} alternar={() => alternarCanasta(f.codigoTienda)} />
                </span>
              </div>
              {esta && (
                <div className="space-y-2 px-4 pb-4 pl-9">
                  <ul className="space-y-1.5">
                    {suyas.filter(esTrabajoAbierto).map(s => {
                      const l = lineaDePedido(s, hoy);
                      const u = l.urgencia ? etiquetaUrgencia(l.urgencia) : { texto: 'Sin clasificar', tono: 'ambar' as const };
                      return (
                        <li key={l.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-lg px-3 py-2" style={{ background: 'var(--color-bg-2)' }}>
                          <Insignia tono={u.tono}>{u.texto}</Insignia>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold">{l.texto}</span>
                            <span className="block text-xs" style={{ color: 'var(--color-text-sub)' }}>{l.quien}</span>
                          </span>
                          <span className="text-sm font-medium">{l.estado}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>{ultimaCerrada(suyas, hoy)}</p>
                    <button type="button" onClick={() => gestionar(f.codigoTienda)} className="min-h-[40px] text-sm font-semibold underline">
                      Clasificar o gestionar en tarjetas →
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TarjetaTienda(
  { f, activa, alAbrir, enCanasta, alternarCanasta }:
  { f: FichaTienda; activa: boolean; alAbrir: () => void; enCanasta: boolean; alternarCanasta: () => void },
) {
  const borde = f.nivel === 'roja' ? 'var(--est-error)' : f.nivel === 'ambar' ? 'var(--est-aviso)' : 'var(--color-border)';
  return (
    <div className="rounded-xl p-4" style={{
      background: 'var(--color-card)', border: `1px solid ${borde}`,
      boxShadow: activa ? `0 0 0 2px ${borde}` : undefined,
    }}>
      <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>{f.codigoTienda} · {f.zona}</p>
      <div className="mt-1 flex items-start justify-between gap-2">
        <p className="font-semibold">{f.nombre}</p>
        <p className="text-right leading-none">
          <span className="text-2xl font-bold tabular-nums">{f.abiertas}</span>
          <span className="block text-xs" style={{ color: 'var(--color-text-sub)' }}>{plural(f.abiertas, 'abierta')}</span>
        </p>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {f.alertas.map(a => <Insignia key={a.tipo} tono={a.nivel === 'roja' ? 'rojo' : 'ambar'}>{textoAlerta(a)}</Insignia>)}
        {f.porRevisar > 0 && <Insignia tono="azul">{f.porRevisar} por revisar</Insignia>}
        {/* Sin color de alerta: lo que espera no depende de Mantención (ver tablero.ts). */}
        {f.enEspera > 0 && (
          <Insignia tono="gris">
            {f.enEspera} en espera · {f.motivosEspera.map(m => ETIQUETA_MOTIVO[m].texto.toLowerCase()).join(', ')}
          </Insignia>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={alAbrir} aria-expanded={activa}
          className="min-h-[40px] flex-1 rounded-xl text-sm font-semibold"
          style={{ background: 'var(--color-bg-2)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}>
          {activa ? 'Cerrar' : 'Ver solicitudes'}
        </button>
        <BotonRuta en={enCanasta} alternar={alternarCanasta} />
      </div>
    </div>
  );
}

function DetalleTienda(
  { f, solicitudes, cerrar, alCambiar }:
  { f: FichaTienda; solicitudes: SolicitudMant[]; cerrar: () => void; alCambiar: () => void },
) {
  const [verCerradas, setVerCerradas] = useState(false);
  const abiertas = solicitudes.filter(esTrabajoAbierto);
  const cerradas = solicitudes.filter(s => !esTrabajoAbierto(s));
  return (
    <section aria-label={`Solicitudes de ${f.nombre}`} className="space-y-3">
      <Tarjeta>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-wide" style={{ color: 'var(--color-text-sub)' }}>Solicitudes de la tienda</p>
            <h3 className="text-lg font-bold">{f.nombre}</h3>
            <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
              {contar(f.abiertas, 'abierta')} · {f.sinProgramar} sin programar · la más antigua: {contar(f.diasMasAntigua, 'día')}
            </p>
          </div>
          <button type="button" onClick={cerrar} className="text-sm font-semibold underline">Cerrar</button>
        </div>
      </Tarjeta>
      {abiertas.map(s => <TarjetaGestion key={s.id} s={s} alCambiar={alCambiar} />)}
      {cerradas.length > 0 && (
        <button type="button" onClick={() => setVerCerradas(v => !v)} className="text-sm font-semibold underline">
          {verCerradas ? 'Ocultar' : 'Ver'} {cerradas.length === 1 ? 'la cerrada o descartada' : `las ${cerradas.length} cerradas o descartadas`}
        </button>
      )}
      {verCerradas && cerradas.map(s => <TarjetaGestion key={s.id} s={s} alCambiar={alCambiar} />)}
    </section>
  );
}
