'use client';

import { useMemo, useState } from 'react';
import { cambiarPieza, comentar } from '../apiCliente';
import {
  CAMPOS_PIEZA_VACIOS, comoLlega, piezaDesdeCampos, piezasDelTaller, textoPieza,
  type CamposPieza, type FilaTaller,
} from '../utils/piezas';
import { preguntasSinResponder } from '../utils/conversacion';
import { tituloDeSolicitud } from '../utils/formulario';
import { ZONAS_MANTENCION, etiquetaZona } from '../utils/zonaTienda';
import type { SolicitudMant, TiendaMant } from '../tipos';
import { Insignia, Tarjeta } from '../ui';
import { CamposPiezaForm } from '../CamposPieza';
import { fmtFechaChile } from '@/lib/fechaChile';

const TODAS = 'Todas';
const PREGUNTA_MEDIDA = '¿Nos puedes mandar la medida del espacio donde va la pieza? Alto × ancho, en centímetros.';

/**
 * Las piezas que fabrica el taller, sacadas de las solicitudes de «Ranurados y pallets». Mockup
 * aprobado «5 · Panel: visita, en espera y taller». Reemplaza la pestaña TALLER de la planilla de
 * Jesús, que las adivinaba con una expresión regular sobre el texto (ver `piezas.ts`).
 *
 * «Por fabricar» va en tarjetas en el celular: la tabla mide 820 px y dejaba «Marcar fabricada»
 * escondido a la derecha (revisión del 10/12/2026, tablero 12). En el computador sigue la tabla.
 */
export function Taller(
  { solicitudes, tiendas, alCambiar }:
  { solicitudes: SolicitudMant[]; tiendas: TiendaMant[]; alCambiar: () => void },
) {
  const [zona, setZona] = useState(TODAS);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useMemo(() => piezasDelTaller(solicitudes, tiendas), [solicitudes, tiendas]);
  const filtrar = (l: FilaTaller[]) => l.filter(f => zona === TODAS || f.zona === zona);
  const zonas = [TODAS, ...ZONAS_MANTENCION.map(etiquetaZona)];

  const hacer = async (fn: () => Promise<unknown>): Promise<boolean> => {
    setOcupado(true);
    setError(null);
    try { await fn(); alCambiar(); return true; }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); return false; }
    finally { setOcupado(false); }
  };

  const porFabricar = filtrar(t.porFabricar);
  const faltan = filtrar(t.faltaMedida);
  const hechas = filtrar(t.fabricadas);

  return (
    <div className="space-y-4">
      <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
        Sale sola de las solicitudes de «Ranurados y pallets», con sus medidas. Lo de Ruta Sur y Ruta Norte se fabrica y se
        manda: no se visita.
      </p>

      <div role="group" aria-label="Filtrar por zona" className="flex flex-wrap gap-1">
        {zonas.map(z => (
          <button key={z} type="button" aria-pressed={zona === z} onClick={() => setZona(z)}
            className="min-h-[36px] rounded-full px-3 text-sm font-semibold"
            style={zona === z
              ? { background: 'var(--color-text)', color: 'var(--color-bg)' }
              : { background: 'var(--color-bg-2)', color: 'var(--color-text-sub)' }}>
            {z}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="text-sm" style={{ color: 'var(--est-error)' }}>{error}</p>}

      {faltan.length > 0 && (
        <section aria-labelledby="falta-medida" className="space-y-2">
          <h2 id="falta-medida" className="text-base font-bold" style={{ color: 'var(--est-aviso)' }}>Falta medida · {faltan.length}</h2>
          {faltan.map(f => <FaltaMedida key={f.pieza.id} f={f} ocupado={ocupado} hacer={hacer} />)}
        </section>
      )}

      <section aria-labelledby="por-fabricar" className="space-y-2">
        <h2 id="por-fabricar" className="text-base font-bold">Por fabricar · {porFabricar.length}</h2>
        {porFabricar.length === 0 ? (
          <Tarjeta><p className="text-sm">No hay piezas por fabricar{zona === TODAS ? '' : ` en ${zona}`}.</p></Tarjeta>
        ) : (
          <>
          <ul className="space-y-2 sm:hidden">
            {porFabricar.map(f => (
              <li key={f.pieza.id}>
                <Tarjeta className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
                      {f.zona} · pedida el {fmtFechaChile(f.solicitud.creadaEn)}
                    </span>
                    <Insignia tono="neutro">{comoLlega(f.zona)}</Insignia>
                  </div>
                  <p className="font-semibold">{f.solicitud.nombreTienda}</p>
                  <p className="text-sm">{tituloDeSolicitud(f.solicitud.descripcion, 120)}</p>
                  <p className="text-sm font-semibold tabular-nums">{textoPieza(f.pieza)}</p>
                  <BotonFabricar ocupado={ocupado} ancho
                    alTocar={() => void hacer(() => cambiarPieza({ accion: 'fabricada', id: f.pieza.id, fabricada: true }))} />
                </Tarjeta>
              </li>
            ))}
          </ul>
          <div className="relative hidden overflow-x-auto rounded-xl sm:block" style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}>
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="text-left text-xs" style={{ color: 'var(--color-text-sub)' }}>
                  <th scope="col" className="px-3 py-2">Zona</th>
                  <th scope="col" className="px-3 py-2">Tienda</th>
                  <th scope="col" className="px-3 py-2">Pieza</th>
                  <th scope="col" className="px-3 py-2">Medida</th>
                  <th scope="col" className="px-3 py-2">Pedida</th>
                  <th scope="col" className="px-3 py-2">Cómo llega</th>
                  <th scope="col" className="px-3 py-2"><span className="sr-only">Acción</span></th>
                </tr>
              </thead>
              <tbody>
                {porFabricar.map(f => (
                  <tr key={f.pieza.id} style={{ borderTop: '1px solid var(--color-border)' }}>
                    <td className="px-3 py-2">{f.zona}</td>
                    <td className="px-3 py-2 font-semibold">{f.solicitud.nombreTienda}</td>
                    <td className="px-3 py-2">{tituloDeSolicitud(f.solicitud.descripcion, 50)}</td>
                    <td className="px-3 py-2 tabular-nums">{textoPieza(f.pieza)}</td>
                    <td className="px-3 py-2 tabular-nums">{fmtFechaChile(f.solicitud.creadaEn)}</td>
                    <td className="px-3 py-2" style={{ color: 'var(--color-text-sub)' }}>{comoLlega(f.zona)}</td>
                    <td className="px-3 py-1 text-right">
                      <BotonFabricar ocupado={ocupado}
                        alTocar={() => void hacer(() => cambiarPieza({ accion: 'fabricada', id: f.pieza.id, fabricada: true }))} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

      {hechas.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold" style={{ color: 'var(--color-text-sub)' }}>
            Fabricadas, de solicitudes todavía abiertas · {hechas.length}
          </summary>
          <ul className="mt-2 space-y-1">
            {hechas.map(f => (
              <li key={f.pieza.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  <span className="font-semibold">{f.solicitud.nombreTienda}</span> · {textoPieza(f.pieza)}
                  {f.pieza.fabricadaEn ? ` · el ${fmtFechaChile(f.pieza.fabricadaEn)}` : ''}
                </span>
                <button type="button" disabled={ocupado}
                  onClick={() => void hacer(() => cambiarPieza({ accion: 'fabricada', id: f.pieza.id, fabricada: false }))}
                  className="text-sm font-semibold underline disabled:opacity-50">Desmarcar</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function BotonFabricar({ ocupado, alTocar, ancho }: { ocupado: boolean; alTocar: () => void; ancho?: boolean }) {
  return (
    <button type="button" disabled={ocupado} onClick={alTocar}
      className={`${ancho ? 'min-h-[48px] w-full' : 'min-h-[40px]'} rounded-xl px-3 text-sm font-semibold disabled:opacity-50`}
      style={{ background: 'var(--color-bg-2)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}>
      Marcar fabricada
    </button>
  );
}

/** Una pieza sin medida: preguntarla a la tienda y, con la respuesta, anotarla. */
function FaltaMedida(
  { f, ocupado, hacer }:
  { f: FilaTaller; ocupado: boolean; hacer: (fn: () => Promise<unknown>) => Promise<boolean> },
) {
  const [anotando, setAnotando] = useState(false);
  const [campos, setCampos] = useState<CamposPieza>({ ...CAMPOS_PIEZA_VACIOS, cantidad: f.pieza.cantidad });
  const preguntada = preguntasSinResponder(f.solicitud.comentarios).length > 0;
  const ultimaRespuesta = [...f.solicitud.comentarios].reverse().find(c => c.tipo === 'respuesta');
  const r = piezaDesdeCampos(campos);

  return (
    <Tarjeta className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
            {f.zona} · pedida el {fmtFechaChile(f.solicitud.creadaEn)}
          </p>
          <p className="font-semibold">{f.solicitud.nombreTienda} · {tituloDeSolicitud(f.solicitud.descripcion, 60)}</p>
          {ultimaRespuesta && (
            <p className="text-sm"><span className="font-semibold">Respondió la tienda:</span> {ultimaRespuesta.texto}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={ocupado || preguntada}
            onClick={() => void hacer(() => comentar(f.solicitud.id, 'pregunta', PREGUNTA_MEDIDA))}
            className="min-h-[40px] rounded-xl px-3 text-sm font-semibold disabled:opacity-50"
            style={{ background: 'var(--color-bg-2)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}>
            {preguntada ? 'Preguntada: esperando a la tienda' : 'Preguntar la medida a la tienda'}
          </button>
          {!anotando && (
            <button type="button" disabled={ocupado} onClick={() => setAnotando(true)}
              className="min-h-[40px] rounded-xl px-3 text-sm font-semibold disabled:opacity-50"
              style={{ background: 'var(--color-bg-2)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}>
              Anotar medida
            </button>
          )}
        </div>
      </div>
      {anotando && (
        <div className="space-y-2">
          <CamposPiezaForm valor={campos} cambiar={setCampos} idBase={`medir-${f.pieza.id}`} compacto
            permiteSinMedida={false} />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={ocupado || !r.ok}
              onClick={async () => {
                if (!r.ok || r.pieza.altoCm == null || r.pieza.anchoCm == null) return;
                const { altoCm, anchoCm, cantidad, ganchos } = r.pieza;
                if (await hacer(() => cambiarPieza({
                  accion: 'medir', id: f.pieza.id, altoCm, anchoCm, cantidad, ganchos,
                }))) setAnotando(false);
              }}
              className="min-h-[40px] rounded-xl px-4 text-sm font-bold disabled:opacity-50"
              style={{ background: 'var(--color-primary)', color: '#fff' }}>
              Guardar medida
            </button>
            <button type="button" disabled={ocupado} onClick={() => setAnotando(false)}
              className="min-h-[40px] rounded-xl px-4 text-sm font-semibold disabled:opacity-50"
              style={{ background: 'var(--color-bg-2)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </Tarjeta>
  );
}
