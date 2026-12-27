'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { comentar, decidir } from '../apiCliente';
import { haceCuanto, preguntasSinResponder, type Tono } from '../utils/conversacion';
import { cuandoCorto } from '../utils/pedidoTienda';
import { textoLoHizo } from '../utils/listaTiendas';
import { tituloDeSolicitud } from '../utils/formulario';
import { esTrabajoAbierto } from '../utils/tablero';
import { textoPieza } from '../utils/piezas';
import {
  estadoDeTarjeta, etiquetaUrgencia, otraFoto, textoMasFotos, textoOrigen, textoSinFoto,
} from '../utils/tarjeta';
import { fechaChile, fmtFechaChile } from '@/lib/fechaChile';
import {
  ETIQUETA_MOTIVO, MOTIVOS_ESPERA, URGENCIAS, type FotoMant, type MotivoEspera, type SolicitudMant,
} from '../tipos';
import { Insignia, estiloCampo } from '../ui';

/** El color de cada tono como trazo: la barra del borde izquierdo y la letra de la etiqueta. */
const COLOR_TONO: Record<Tono, string> = {
  neutro: 'var(--color-text)',
  ambar:  'var(--est-aviso)',
  azul:   'var(--uni-pallet)',
  verde:  'var(--est-ok)',
  gris:   'var(--color-text-sub)',
  rojo:   'var(--est-error)',
};

type Panel = 'pregunta' | 'nota' | 'espera' | 'descartar';

const SEPARADOR = '1px solid var(--color-border)';

/**
 * Una solicitud vista por Mantención, con lo que puede decidir sobre ella: urgencia, pregunta a la
 * tienda, nota para el técnico, ponerla en espera y descartar. Se usa en «Por revisar» y en el
 * detalle de tienda del tablero.
 *
 * Mockup aprobado «6 · Por revisar: una tarjeta por solicitud» (09/12/2026). En la primera prueba en
 * vivo Jesús no distinguía dónde terminaba una tarjeta y empezaba la otra: todas las acciones
 * estaban abiertas a la vez, una debajo de otra. Ahora cada tarjeta tiene barra de color, cabecera
 * con la tienda, la foto a la derecha y las acciones en el pie; pregunta, nota, espera y descarte se
 * abren solo cuando se tocan, de a uno.
 */
export function TarjetaGestion(
  { s, alCambiar, abiertaDeEntrada = false, posicion }:
  {
    s: SolicitudMant; alCambiar: () => void; abiertaDeEntrada?: boolean;
    /** «1 de 3» en la cabecera, para no perderse en una lista larga. */
    posicion?: { n: number; total: number };
  },
) {
  const [abierta, setAbierta] = useState(abiertaDeEntrada);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fotoGrande, setFotoGrande] = useState<number | null>(null);
  const activa = esTrabajoAbierto(s);
  const esperaRespuesta = preguntasSinResponder(s.comentarios).length > 0;
  const estado = estadoDeTarjeta(s);
  const loHizo = textoLoHizo(s, fechaChile());
  const barra = estado.tono === 'gris' ? 'var(--color-border-2)' : COLOR_TONO[estado.tono];
  const titulo = tituloDeSolicitud(s.descripcion);
  const categoria = s.categoria ?? 'Sin categoría';
  const idPanel = `panel-${s.id}`;

  /** Devuelve si se guardó: el panel solo se cierra si el envío salió. */
  const hacer = async (fn: () => Promise<unknown>): Promise<boolean> => {
    setOcupado(true);
    setError(null);
    try { await fn(); alCambiar(); return true; }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); return false; }
    finally { setOcupado(false); }
  };
  const hacerYCerrar = async (fn: () => Promise<unknown>): Promise<boolean> => {
    const ok = await hacer(fn);
    if (ok) setPanel(null);
    return ok;
  };
  const alternar = (p: Panel) => setPanel(actual => (actual === p ? null : p));

  return (
    <article
      aria-label={`${posicion ? `Solicitud ${posicion.n} de ${posicion.total}: ` : ''}${s.nombreTienda}, ${titulo}`}
      className="overflow-hidden rounded-xl"
      style={{
        background: 'var(--color-card)', color: 'var(--color-text)',
        border: '1px solid var(--color-border-2)', borderLeft: `6px solid ${barra}`, boxShadow: 'var(--shadow-card)',
      }}
    >
      {/* Cabecera: lo que distingue una tarjeta de otra. Tocarla abre o cierra la tarjeta. */}
      <button
        type="button" onClick={() => setAbierta(a => !a)} aria-expanded={abierta}
        className="flex w-full flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3 text-left sm:px-5"
        style={{ background: 'var(--color-bg-2)', borderBottom: abierta ? SEPARADOR : 'none' }}
      >
        <span className="block min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wider" style={{ color: COLOR_TONO[estado.tono] }}>
            {posicion ? `${posicion.n} de ${posicion.total} · ` : ''}{estado.texto}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-lg font-semibold leading-tight">{s.nombreTienda}</span>
            <span className="rounded-md px-2 py-0.5 text-xs font-bold" style={{ background: 'var(--color-bg-3)', color: 'var(--color-text-2)' }}>
              {s.codigoTienda}
            </span>
            <span className="text-sm" style={{ color: 'var(--color-text-sub)' }}>· {categoria}</span>
          </span>
          {/* Cerrada, la cabecera es lo único que se ve: sin el título, las de una misma tienda serían iguales. */}
          {!abierta && <span className="mt-1 block text-sm font-medium">{titulo}</span>}
          {/* «Los tickets no muestran quién lo hizo» (Jesús, 24/12): sale de la visita (`visitaTienda.ts`). */}
          {loHizo && <span className="mt-0.5 block text-xs font-semibold" style={{ color: 'var(--est-ok)' }}>{loHizo}</span>}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {esperaRespuesta && <Insignia tono="azul">Esperando a la tienda</Insignia>}
          <span className="text-xs" style={{ color: 'var(--color-text-sub)' }}>
            {haceCuanto(s.creadaEn)} · {textoOrigen(s.origen)}
          </span>
          <Flecha abierta={abierta} />
        </span>
      </button>

      {abierta && (
        <>
          {/* La foto va a la derecha también en el celular, en miniatura: abajo alargaba cada tarjeta al doble. */}
          <div className="flex gap-3 px-4 py-4 sm:gap-5 sm:px-5">
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-sub)' }}>Dice la tienda</p>
                <p className="mt-1 whitespace-pre-line">{s.descripcion}</p>
                {s.creadaPorNombre && (
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--color-text-sub)' }}>— {s.creadaPorNombre}</p>
                )}
                {s.editadaEn && (
                  <p className="mt-0.5 text-xs font-semibold" style={{ color: 'var(--est-aviso)' }}>
                    ✎ La tienda lo corrigió {cuandoCorto(s.editadaEn)}
                  </p>
                )}
              </div>

              {s.piezas.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {s.piezas.map(p => (
                    <li key={p.id} className="rounded-lg px-2.5 py-1.5 text-sm"
                      style={{ background: 'var(--uni-pallet-suave)', color: 'var(--uni-pallet)' }}>
                      <span className="font-semibold">Para el taller:</span> {textoPieza(p)}{p.fabricadaEn ? ' · ya fabricada' : ''}
                    </li>
                  ))}
                </ul>
              )}

              {s.esperaMotivo && (
                <p className="rounded-lg px-2.5 py-1.5 text-sm" style={{ background: 'var(--color-bg-2)' }}>
                  <span className="font-semibold">En espera: {ETIQUETA_MOTIVO[s.esperaMotivo].texto}</span>
                  {s.esperaDesde ? ` desde el ${fmtFechaChile(s.esperaDesde)}` : ''}{s.esperaNota ? ` · ${s.esperaNota}` : ''}
                </p>
              )}

              {s.comentarios.length > 0 && (
                <ul className="space-y-1 text-sm">
                  {s.comentarios.map(c => (
                    <li key={c.id}>
                      <span className="font-semibold">
                        {c.tipo === 'pregunta' ? 'Pregunta de Mantención' : c.tipo === 'respuesta' ? 'Respuesta de la tienda' : 'Nota para el técnico'}:
                      </span>{' '}{c.texto}
                      <span className="text-xs" style={{ color: 'var(--color-text-sub)' }}> · {haceCuanto(c.creadoEn)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <FotoPrincipal s={s} alVer={() => setFotoGrande(0)} />
          </div>

          {activa && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 sm:px-5"
              style={{ background: 'var(--color-bg-2)', borderTop: SEPARADOR }}>
              <div role="group" aria-label="Urgencia" className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-sm font-semibold">Urgencia</span>
                {URGENCIAS.map(u => {
                  const e = etiquetaUrgencia(u);
                  const color = COLOR_TONO[e.tono];
                  const marcada = s.urgencia === u;
                  return (
                    <button key={u} type="button" disabled={ocupado} aria-pressed={marcada}
                      onClick={() => void hacer(() => decidir(s.id, { accion: 'clasificar', urgencia: u }))}
                      className="min-h-[40px] rounded-lg px-3.5 text-sm font-semibold disabled:opacity-50"
                      style={marcada
                        ? { background: color, color: 'var(--color-card)', border: `1px solid ${color}` }
                        : { background: 'var(--color-card)', color, border: `1px solid ${color}` }}>
                      {e.texto}
                    </button>
                  );
                })}
              </div>

              <div aria-hidden="true" className="hidden w-px self-stretch sm:block" style={{ background: 'var(--color-border-2)' }} />

              <div className="flex flex-wrap gap-1.5">
                <BotonPanel activo={panel === 'pregunta'} controla={idPanel} disabled={ocupado} onClick={() => alternar('pregunta')}>
                  Preguntar a la tienda
                </BotonPanel>
                <BotonPanel activo={panel === 'nota'} controla={idPanel} disabled={ocupado} onClick={() => alternar('nota')}>
                  Nota al técnico
                </BotonPanel>
                <BotonPanel activo={panel === 'espera'} controla={idPanel} disabled={ocupado} onClick={() => alternar('espera')}>
                  {s.esperaMotivo ? 'Cambiar motivo' : 'Poner en espera'}
                </BotonPanel>
                {s.esperaMotivo && (
                  <BotonPanel activo={false} disabled={ocupado}
                    onClick={() => void hacerYCerrar(() => decidir(s.id, { accion: 'quitar_espera' }))}>
                    Quitar espera
                  </BotonPanel>
                )}
              </div>

              <button type="button" disabled={ocupado} onClick={() => alternar('descartar')}
                aria-expanded={panel === 'descartar'} aria-controls={idPanel}
                className="ml-auto min-h-[40px] px-1 text-sm font-semibold underline disabled:opacity-50"
                style={{ color: 'var(--est-error)' }}>
                Descartar
              </button>
            </div>
          )}

          {activa && panel && (
            <div id={idPanel}>
              {panel === 'pregunta' && (
                <PanelTexto
                  id={`preg-${s.id}`} etiqueta="Pregunta para la tienda" ayuda="la ve arriba de su pantalla, en «Te esperan»"
                  ejemplo="Ej.: ¿Nos mandas la medida del espacio? Alto × ancho, en centímetros." boton="Enviar pregunta"
                  ocupado={ocupado} alCancelar={() => setPanel(null)}
                  alEnviar={texto => hacerYCerrar(() => comentar(s.id, 'pregunta', texto))}
                />
              )}
              {panel === 'nota' && (
                <PanelTexto
                  id={`nota-${s.id}`} etiqueta="Nota para el técnico" ayuda="la tienda no la ve"
                  ejemplo="Ej.: llevar escalera y cinta aislante" boton="Guardar nota"
                  ocupado={ocupado} alCancelar={() => setPanel(null)}
                  alEnviar={texto => hacerYCerrar(() => comentar(s.id, 'nota_mantencion', texto))}
                />
              )}
              {panel === 'espera' && (
                <PanelEspera
                  s={s} ocupado={ocupado} alCancelar={() => setPanel(null)}
                  alConfirmar={(motivo, nota) => hacerYCerrar(() => decidir(s.id, { accion: 'esperar', motivo, nota }))}
                />
              )}
              {panel === 'descartar' && (
                <div className="flex flex-wrap items-center gap-2.5 px-4 py-3 sm:px-5"
                  style={{ background: 'var(--est-error-suave)', borderTop: SEPARADOR }}>
                  <p className="font-semibold" style={{ color: 'var(--est-error)' }}>
                    ¿Descartar esta solicitud? Queda registrada, pero deja de contar.
                  </p>
                  <button type="button" disabled={ocupado}
                    onClick={() => void hacerYCerrar(() => decidir(s.id, { accion: 'descartar' }))}
                    className="min-h-[40px] rounded-lg px-4 text-sm font-bold disabled:opacity-50"
                    style={{ background: 'var(--est-error)', color: 'var(--color-card)' }}>
                    Sí, descartar
                  </button>
                  <BotonCancelar disabled={ocupado} onClick={() => setPanel(null)}>No</BotonCancelar>
                </div>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="px-4 pb-3 pt-2 text-sm sm:px-5" style={{ color: 'var(--est-error)' }}>{error}</p>
          )}
        </>
      )}

      {fotoGrande !== null && (
        <VisorFotos
          fotos={s.fotos} inicio={fotoGrande} titulo={`${s.nombreTienda} · ${categoria}`}
          alCerrar={() => setFotoGrande(null)}
        />
      )}
    </article>
  );
}

function Flecha({ abierta }: { abierta: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      style={{ transform: abierta ? 'rotate(180deg)' : 'none', color: 'var(--color-text-sub)' }}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/** La primera foto, a la derecha del texto; tocarla la abre en grande con las demás. */
function FotoPrincipal({ s, alVer }: { s: SolicitudMant; alVer: () => void }) {
  const primera = s.fotos[0];
  if (!primera) {
    return (
      <div className="flex aspect-[4/3] w-28 shrink-0 items-center justify-center self-start rounded-lg p-2 text-center text-xs sm:w-60 sm:p-4 sm:text-sm"
        style={{ border: '1px dashed var(--color-border-2)', background: 'var(--color-bg-2)', color: 'var(--color-text-sub)' }}>
        {textoSinFoto(s.origen)}
      </div>
    );
  }
  const mas = textoMasFotos(s.fotos.length);
  return (
    <div className="flex w-28 shrink-0 flex-col items-center gap-1 self-start sm:w-60">
      <button type="button" onClick={alVer}
        aria-label={`Ver en grande la foto 1 de ${s.fotos.length} de ${s.nombreTienda}`}
        className="relative block aspect-[4/3] w-full overflow-hidden rounded-lg"
        style={{ border: '1px solid var(--color-border-2)', background: 'var(--color-bg-2)' }}>
        {primera.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={primera.url} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <span className="flex h-full items-center justify-center text-xs" style={{ color: 'var(--color-text-sub)' }}>
            Foto no disponible
          </span>
        )}
        {mas && (
          <span className="absolute bottom-2 right-2 rounded-full px-2 py-0.5 text-xs font-semibold"
            style={{ background: 'rgba(0,0,0,0.72)', color: '#fff' }}>
            {mas}
          </span>
        )}
      </button>
      <span className="text-center text-xs leading-tight" style={{ color: 'var(--color-text-sub)' }}>Toca para verla grande</span>
    </div>
  );
}

/**
 * Las fotos en grande. Es un `<dialog>` modal nativo: queda por encima de todo aunque el `<main>`
 * del AppShell tenga `transform` (que encierra a los `position: fixed`), y Escape lo cierra solo.
 */
function VisorFotos(
  { fotos, inicio, titulo, alCerrar }:
  { fotos: FotoMant[]; inicio: number; titulo: string; alCerrar: () => void },
) {
  const ref = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(inicio);
  // Sin cierre en la limpieza: en modo estricto el efecto corre dos veces y el `close` dispararía
  // `alCerrar` apenas abierto. Al desmontarse, el `<dialog>` sale solo de la capa superior.
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const f = fotos[i];
  const varias = fotos.length > 1;

  return (
    <dialog ref={ref} onClose={alCerrar} aria-label={`Fotos de ${titulo}`}
      className="m-auto w-[min(900px,94vw)] max-w-none rounded-xl p-0 backdrop:bg-black/80"
      style={{ background: 'var(--color-card)', color: 'var(--color-text)' }}>
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <p className="min-w-0 truncate font-semibold">
          {titulo}{varias ? ` · foto ${i + 1} de ${fotos.length}` : ''}
        </p>
        <BotonCancelar onClick={() => ref.current?.close()}>Cerrar</BotonCancelar>
      </div>
      <div className="flex items-center justify-center" style={{ background: '#000' }}>
        {f?.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={f.url} alt={`Foto ${i + 1} de ${fotos.length}: ${titulo}`} className="max-h-[75vh] w-full object-contain" />
        ) : (
          <p className="p-10 text-sm" style={{ color: '#fff' }}>Foto no disponible</p>
        )}
      </div>
      {varias && (
        <div className="flex justify-between gap-2 px-4 py-3">
          <BotonCancelar onClick={() => setI(x => otraFoto(x, fotos.length, -1))}>← Anterior</BotonCancelar>
          <BotonCancelar onClick={() => setI(x => otraFoto(x, fotos.length, 1))}>Siguiente →</BotonCancelar>
        </div>
      )}
    </dialog>
  );
}

function BotonPanel(
  { activo, controla, disabled, onClick, children }:
  { activo: boolean; controla?: string; disabled?: boolean; onClick: () => void; children: ReactNode },
) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      aria-expanded={controla ? activo : undefined} aria-controls={controla && activo ? controla : undefined}
      className="min-h-[40px] rounded-lg px-3 text-sm font-medium disabled:opacity-50"
      style={activo
        ? { background: 'var(--color-bg-3)', color: 'var(--color-text)', border: '1px solid var(--color-text)' }
        : { background: 'var(--color-card)', color: 'var(--color-text)', border: '1px solid var(--color-border-2)' }}>
      {children}
    </button>
  );
}

function BotonGuardar({ disabled, onClick, children }: { disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className="min-h-[40px] rounded-lg px-4 text-sm font-bold disabled:opacity-40"
      style={{ background: 'var(--color-primary)', color: '#fff' }}>
      {children}
    </button>
  );
}

function BotonCancelar({ disabled, onClick, children }: { disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className="min-h-[40px] rounded-lg px-4 text-sm font-semibold disabled:opacity-50"
      style={{ background: 'var(--color-card)', color: 'var(--color-text)', border: '1px solid var(--color-border-2)' }}>
      {children}
    </button>
  );
}

/** Lleva el foco al campo apenas se abre el panel: se abrió para escribir. */
function useFocoAlAbrir<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return ref;
}

function PanelTexto(
  { id, etiqueta, ayuda, ejemplo, boton, ocupado, alEnviar, alCancelar }:
  {
    id: string; etiqueta: string; ayuda: string; ejemplo: string; boton: string; ocupado: boolean;
    alEnviar: (texto: string) => Promise<boolean>; alCancelar: () => void;
  },
) {
  const [texto, setTexto] = useState('');
  const ref = useFocoAlAbrir<HTMLTextAreaElement>();
  return (
    <div className="space-y-2 px-4 py-3.5 sm:px-5" style={{ borderTop: SEPARADOR }}>
      <label htmlFor={id} className="block text-sm font-semibold">
        {etiqueta} <span className="font-normal" style={{ color: 'var(--color-text-sub)' }}>· {ayuda}</span>
      </label>
      <textarea ref={ref} id={id} value={texto} onChange={e => setTexto(e.target.value)} rows={2} maxLength={2000}
        placeholder={ejemplo} className="w-full rounded-lg p-2.5 text-sm" style={estiloCampo} />
      <div className="flex flex-wrap gap-2">
        <BotonGuardar disabled={ocupado || !texto.trim()} onClick={() => void alEnviar(texto.trim())}>{boton}</BotonGuardar>
        <BotonCancelar disabled={ocupado} onClick={alCancelar}>Cancelar</BotonCancelar>
      </div>
    </div>
  );
}

/**
 * Poner en espera o cambiar el motivo. Lo que espera no suma a «sin programar» ni a los días de la
 * tienda (ver la cabecera de `tablero.ts`): por eso pide motivo, y no un «bloqueada» a secas.
 *
 * El botón dice «Confirmar espera» y no «Poner en espera» otra vez: en la prueba del 09/12 el
 * primer «Poner en espera» abría los motivos, el segundo (con el mismo nombre) no se tocó y la
 * espera nunca llegó a la base.
 */
function PanelEspera(
  { s, ocupado, alConfirmar, alCancelar }:
  {
    s: SolicitudMant; ocupado: boolean; alCancelar: () => void;
    alConfirmar: (motivo: MotivoEspera, nota: string | undefined) => Promise<boolean>;
  },
) {
  const [motivo, setMotivo] = useState<MotivoEspera>(s.esperaMotivo ?? 'material');
  const [nota, setNota] = useState(s.esperaNota ?? '');
  const nombre = `motivo-${s.id}`;
  return (
    // El separador va en un <div> y no en el <fieldset>: con borde, la <legend> se monta sobre la línea, y
    // flotarla para evitarlo empujaba la primera opción fuera de lugar en el celular.
    <div className="px-4 py-3.5 sm:px-5" style={{ borderTop: SEPARADOR }}>
    <fieldset className="m-0 min-w-0 space-y-1 border-0 p-0">
      <legend className="mb-1.5 p-0 text-sm font-bold">¿Qué está esperando? Elige uno y confirma.</legend>
      {MOTIVOS_ESPERA.map(m => (
        <label key={m} className="flex min-h-[40px] items-center gap-3 text-sm">
          <input type="radio" name={nombre} checked={motivo === m} onChange={() => setMotivo(m)} className="h-[18px] w-[18px]" />
          <span>
            <span className="font-semibold">{ETIQUETA_MOTIVO[m].texto}</span>{' '}
            <span style={{ color: 'var(--color-text-sub)' }}>{ETIQUETA_MOTIVO[m].ejemplo}</span>
          </span>
        </label>
      ))}
      <label htmlFor={`${nombre}-nota`} className="block pt-1 text-sm font-semibold">
        Nota <span className="font-normal" style={{ color: 'var(--color-text-sub)' }}>(opcional)</span>
      </label>
      <input id={`${nombre}-nota`} value={nota} onChange={e => setNota(e.target.value)} maxLength={300}
        placeholder="Ej.: Adquisiciones la compra esta semana"
        className="w-full min-h-[44px] rounded-lg px-3 text-sm" style={estiloCampo} />
      <div className="flex flex-wrap gap-2 pt-2">
        <BotonGuardar disabled={ocupado} onClick={() => void alConfirmar(motivo, nota.trim() || undefined)}>
          {s.esperaMotivo ? 'Guardar motivo' : 'Confirmar espera'}
        </BotonGuardar>
        <BotonCancelar disabled={ocupado} onClick={alCancelar}>Cancelar</BotonCancelar>
      </div>
    </fieldset>
    </div>
  );
}
