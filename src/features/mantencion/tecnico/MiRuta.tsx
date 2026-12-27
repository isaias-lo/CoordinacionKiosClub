'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from '@/components/layout/PageHeader';
import { processPhoto } from '@/features/auditoria/utils/photos';
import { fechaChile } from '@/lib/fechaChile';
import { marcarEnRuta, traerRutas } from '../apiCliente';
import { accionesEnCola, drenarAcciones, encolarAccion } from '../colaTecnico';
import { aDataUrl, nuevoId } from '../navegador';
import type { ParadaMant, SolicitudMant, TrabajoMant } from '../tipos';
import { Aviso, Tarjeta } from '../ui';
import { BotonComoFunciona, CuadroAyuda, useAyuda } from '../Ayuda';
import {
  ETIQUETA_NO_SE_PUDO, MOTIVOS_NO_SE_PUDO, avanceRuta, estadoParada, urlComoLlegar, urlRutaGoogle,
  type AccionTecnico, type MotivoNoSePudo,
} from '../utils/rutas';
import {
  FRASES_LISTO, aplicarFrase, avisoDeParadaTerminada, conPendientes, filaDeLaRuta, paradasDelDia, rutasPorDia,
  siguienteParada, textoAvance, type TonoFila,
} from '../utils/miRuta';
import { horaChile, nombresTecnicos } from '../utils/rutasHoy';
import { llevaDeSolicitud } from '../utils/armarRuta';

/** Qué se ve: la siguiente parada (lo normal), u otra que el técnico abrió desde «La ruta». */
type Pantalla = { tipo: 'ruta' } | { tipo: 'parada'; paradaId: number; yaHecha: boolean };
type Formulario = { trabajoId: number; tipo: 'listo' | 'no' } | null;
interface Material { id: string; material: string; cantidad: string }

const AZUL = '#0F5E9C';
const URGENCIA: Record<string, { texto: string; fondo: string; letra: string; barra: string }> = {
  urgente: { texto: 'Urgente', fondo: 'var(--est-error-suave)', letra: 'var(--est-error)', barra: 'var(--est-error)' },
  media:   { texto: 'Media',   fondo: 'var(--est-aviso-suave)', letra: 'var(--est-aviso)', barra: 'var(--est-aviso)' },
  leve:    { texto: 'Leve',    fondo: 'var(--est-ok-suave)',    letra: 'var(--est-ok)',    barra: 'var(--est-ok)' },
};
const COLOR_FILA: Record<TonoFila, string> = { hecha: 'var(--est-ok)', fallida: 'var(--est-error)', actual: AZUL, pendiente: '#8A96A3' };
const sumar = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fechaLarga = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const estaHecha = (p: ParadaMant) => { const e = estadoParada(p); return e === 'lista' || e === 'no_se_pudo'; };
const llevaDe = (p: ParadaMant, solicitud: Map<string, SolicitudMant>) => p.trabajos
  .map(t => solicitud.get(t.solicitudId)).filter((s): s is SolicitudMant => !!s).map(llevaDeSolicitud).filter((x): x is string => !!x);

/**
 * /mantencion/tecnico — la ruta del día del técnico, en el celular (tablero 15, aprobado el 21/12/2026;
 * reemplaza la lista del tablero 11).
 *
 * Abre en la SIGUIENTE parada, con «Cómo llegar», «Llamar a la tienda» y «Llegué» a la vista, y sus
 * trabajos ahí mismo: no hay que entrar a otra pantalla. Al terminar la parada pasa sola a la que
 * sigue. Debajo, «La ruta» completa; tocar una parada la abre (por si cambia el orden en terreno).
 *
 * Funciona sin señal: lo que marca queda en la cola del celular (`colaTecnico.ts`) y se ve marcado
 * igual (`conPendientes`), con un aviso de que falta enviarlo. Al volver la señal sale solo.
 */
export function MiRuta() {
  const hoy = fechaChile();
  const ayuda = useAyuda('tecnico');
  const [datos, setDatos] = useState<{
    rutas: Awaited<ReturnType<typeof traerRutas>>['rutas']; solicitudes: SolicitudMant[]; telefonoMantencion: string | null;
  } | null>(null);
  const [pendientes, setPendientes] = useState<AccionTecnico[]>([]);
  /** Lo que se envió bien en esta sesión: se sigue viendo marcado aunque la recarga falle. */
  const [enviados, setEnviados] = useState<AccionTecnico[]>([]);
  const [rechazos, setRechazos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pantalla, setPantalla] = useState<Pantalla>({ tipo: 'ruta' });
  const [formulario, setFormulario] = useState<Formulario>(null);
  const [sinSenal, setSinSenal] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try { await drenarAcciones(); } catch { /* sin señal: queda en la cola */ }
    const cola = await accionesEnCola().catch(() => []);
    setPendientes(cola.filter(c => !c.bloqueado).map(c => c.payload));
    setRechazos(cola.filter(c => c.bloqueado).map(c => c.ultimoError ?? 'El servidor lo rechazó'));
    try {
      const r = await traerRutas({ desde: hoy, hasta: sumar(hoy, 14) });
      setDatos({ rutas: r.rutas, solicitudes: r.solicitudes ?? [], telefonoMantencion: r.telefonoMantencion ?? null });
      setError(null); setSinSenal(false);
    } catch (e) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) setSinSenal(true);
      else setError(e instanceof Error ? e.message : 'No se pudo cargar tu ruta');
    }
  }, [hoy]);

  useEffect(() => {
    void cargar();
    const volver = () => { setSinSenal(false); void cargar(); };
    const cortar = () => setSinSenal(true);
    window.addEventListener('online', volver);
    window.addEventListener('offline', cortar);
    return () => { window.removeEventListener('online', volver); window.removeEventListener('offline', cortar); };
  }, [cargar]);

  const vista = useMemo(() => conPendientes(datos?.rutas ?? [], pendientes, new Date(), enviados), [datos, pendientes, enviados]);
  const { hoy: deHoy, proximas } = rutasPorDia(vista.rutas, hoy);
  const solicitud = useMemo(() => new Map((datos?.solicitudes ?? []).map(s => [s.id, s])), [datos]);
  const paradas = paradasDelDia(deHoy);
  const iSiguiente = siguienteParada(paradas);
  const siguiente = iSiguiente >= 0 ? paradas[iSiguiente] : null;
  const abierta = pantalla.tipo === 'parada' ? paradas.find(p => p.id === pantalla.paradaId) ?? null : null;
  const actual = abierta ?? siguiente;
  const { hechas, total } = avanceRuta(paradas);

  // Pasa sola a la siguiente: si la parada que se abrió a mano queda hecha, se vuelve a la siguiente.
  // Una que ya estaba hecha al abrirla (para mirarla) no rebota.
  useEffect(() => {
    if (pantalla.tipo === 'parada' && !pantalla.yaHecha && abierta && estaHecha(abierta)) {
      setPantalla({ tipo: 'ruta' });
      setAviso(avisoDeParadaTerminada(abierta, null));
    }
  }, [pantalla, abierta]);

  // Avisa el cambio de parada cuando la siguiente termina: «✓ Las Brujas lista. Sigue Florida.»
  const anterior = useRef<ParadaMant | null>(null);
  useEffect(() => {
    const antes = anterior.current;
    anterior.current = siguiente;
    if (!antes || antes.id === siguiente?.id) return;
    const terminada = paradas.find(p => p.id === antes.id);
    if (terminada && estaHecha(terminada)) setAviso(avisoDeParadaTerminada(terminada, siguiente));
  }, [siguiente, paradas]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 8000);
    return () => clearTimeout(t);
  }, [aviso]);

  /** Manda; sin señal, a la cola. Devuelve un error para mostrar, o null si quedó (enviado o guardado). */
  const marcar = async (a: AccionTecnico): Promise<string | null> => {
    const r = await marcarEnRuta(a);
    if (r.ok) { setEnviados(e => [...e, a]); await cargar(); return null; }
    if (!r.red) return r.error;
    if (!(await encolarAccion(a))) return 'No hay señal y no se pudo guardar en el celular. Intenta de nuevo.';
    setPendientes(p => [...p, a]); setSinSenal(true);
    return null;
  };

  const abrir = (p: ParadaMant) => {
    setFormulario(null);
    setPantalla(p.id === siguiente?.id ? { tipo: 'ruta' } : { tipo: 'parada', paradaId: p.id, yaHecha: estaHecha(p) });
  };

  const porEnviar = pendientes.length;
  const tecnicos = deHoy.length ? nombresTecnicos(deHoy[0].tecnicos.map(t => t.nombre)) : '';
  const subtitulo = deHoy.length ? textoAvance(hechas, total, tecnicos) : fechaLarga(hoy);
  const telJesus = datos?.telefonoMantencion ?? null;

  return (
    <div className="h-full overflow-y-auto" style={{ background: 'var(--color-bg)', color: 'var(--color-text)' }}>
      <PageHeader className="sticky top-0 z-10" title="Mi ruta de hoy" subtitle={subtitulo}
        onBack={abierta ? () => setPantalla({ tipo: 'ruta' }) : undefined}
        actions={(
          <div className="flex items-center gap-2">
            {telJesus && (
              <a href={`tel:${telJesus}`} aria-label="Llamar a Jesús"
                className="flex min-h-[40px] items-center rounded-full px-3 text-sm font-semibold text-white"
                style={{ border: '1px solid rgba(255,255,255,0.4)' }}>☎ Jesús</a>
            )}
            {ayuda.abierta === false && <BotonComoFunciona onClick={ayuda.abrir} compacto />}
          </div>
        )} />
      {total > 0 && (
        <div className="h-1.5" style={{ background: 'var(--color-bg-2)' }} aria-hidden="true">
          <div className="h-full" style={{ width: `${Math.round((hechas / total) * 100)}%`, background: 'var(--est-ok)' }} />
        </div>
      )}
      <main className="mx-auto max-w-xl space-y-3 px-4 py-4">
        {(sinSenal || porEnviar > 0) && (
          <Aviso tono="aviso">
            {sinSenal ? 'Sin señal. ' : ''}
            {porEnviar ? `${porEnviar} ${porEnviar === 1 ? 'cosa marcada queda' : 'cosas marcadas quedan'} en el celular y ${porEnviar === 1 ? 'sale sola' : 'salen solas'} al volver la conexión.`
              : 'Lo que marques queda guardado en el celular y sale solo al volver la conexión.'}
          </Aviso>
        )}
        {rechazos.map((m, i) => <Aviso key={i} tono="error">No se pudo enviar algo que marcaste: {m}. Avísale a Jesús.</Aviso>)}
        {error && <Aviso tono="error">{error} <button type="button" className="font-semibold underline" onClick={() => void cargar()}>Reintentar</button></Aviso>}
        {aviso && <Aviso tono="ok">{aviso}</Aviso>}
        {ayuda.abierta && <CuadroAyuda pantalla="tecnico" alEntender={ayuda.cerrar} />}

        {datos === null && !error && !sinSenal && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Cargando…</p>}
        {datos && deHoy.length === 0 && (
          <Tarjeta className="space-y-1">
            <p className="font-semibold">Hoy no tienes ruta.</p>
            {proximas[0] ? (
              <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
                La próxima es el {fechaLarga(proximas[0].fecha)}: {proximas[0].paradas.length} {proximas[0].paradas.length === 1 ? 'parada' : 'paradas'}.
              </p>
            ) : <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Cuando Jesús te asigne una, aparece aquí.</p>}
          </Tarjeta>
        )}

        {deHoy.length > 0 && !actual && (
          <section className="rounded-2xl p-4 text-center" style={{ background: 'var(--est-ok-suave)', border: '1px solid var(--est-ok)' }}>
            <p className="text-3xl" aria-hidden="true">✓</p>
            <p className="text-lg font-bold">Ruta terminada</p>
            <p style={{ color: 'var(--est-ok)' }}>Jesús ya ve todo en «Por cerrar». Vuelve al CD.</p>
          </section>
        )}

        {actual && (
          <ParadaAlFrente parada={actual} solicitud={solicitud}
            etiqueta={abierta && abierta.id !== siguiente?.id ? `PARADA ${actual.orden}` : actual.llegadaEn ? 'ESTÁS AQUÍ' : 'SIGUIENTE PARADA'}
            porEnviar={vista.trabajosPorEnviar} llegadaPorEnviar={vista.llegadasPorEnviar.has(actual.id)}
            formulario={formulario} abrirFormulario={setFormulario}
            llegue={() => marcar({ accion: 'llegue', paradaId: actual.id })}
            listo={async (t, texto, fotos, usados) => {
              const e = await marcar({ accion: 'listo', trabajoId: t, texto, fotos, usados, clientOpId: nuevoId() });
              if (!e) setFormulario(null);
              return e;
            }}
            no={async (t, motivo, texto, faltan) => {
              const e = await marcar({ accion: 'no_se_pudo', trabajoId: t, motivo, texto, faltan, clientOpId: nuevoId() });
              if (!e) setFormulario(null);
              return e;
            }} />
        )}

        {paradas.length > 0 && (
          <section aria-label="La ruta" className="space-y-1.5 pt-1">
            <h2 className="text-xs font-bold tracking-wider" style={{ color: 'var(--color-text-sub)' }}>LA RUTA</h2>
            <ol className="space-y-1.5">
              {paradas.map((p, i) => {
                const f = filaDeLaRuta(p, i === iSiguiente, llevaDe(p, solicitud));
                const enFrente = p.id === actual?.id;
                return (
                  <li key={p.id}>
                    <button type="button" onClick={() => abrir(p)} aria-current={enFrente ? 'step' : undefined}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left"
                      style={{ background: 'var(--color-card)', border: `1px solid ${enFrente ? AZUL : 'var(--color-border)'}`, opacity: f.tono === 'hecha' ? 0.75 : 1 }}>
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                        style={{ background: COLOR_FILA[f.tono] }}>{f.marca}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{p.nombreTienda}</span>
                        <span className="block text-xs" style={{ color: 'var(--color-text-sub)' }}>{f.detalle}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <a href={urlRutaGoogle(paradas.filter(p => p.lat != null && p.lon != null).map(p => ({ lat: p.lat!, lon: p.lon! })))}
              target="_blank" rel="noopener noreferrer"
              className="mt-1 flex min-h-[44px] items-center justify-center rounded-xl font-bold" style={{ border: `1px solid ${AZUL}`, color: AZUL }}>
              Abrir toda la ruta en Google Maps
            </a>
          </section>
        )}
      </main>
    </div>
  );
}

function ParadaAlFrente(
  { parada, solicitud, etiqueta, porEnviar, llegadaPorEnviar, formulario, abrirFormulario, llegue, listo, no }:
  {
    parada: ParadaMant; solicitud: Map<string, SolicitudMant>; etiqueta: string;
    porEnviar: Set<number>; llegadaPorEnviar: boolean;
    formulario: Formulario; abrirFormulario: (f: Formulario) => void;
    llegue: () => Promise<string | null>;
    listo: (trabajoId: number, texto: string, fotos: string[], usados: Array<{ material: string; cantidad: number }>) => Promise<string | null>;
    no: (trabajoId: number, motivo: MotivoNoSePudo, texto: string, faltan: Array<{ material: string; cantidad: number }>) => Promise<string | null>;
  },
) {
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const lleva = llevaDe(parada, solicitud);
  const hecha = estaHecha(parada);
  return (
    <section aria-label={etiqueta.toLowerCase()} className="space-y-2.5 rounded-2xl p-3.5"
      style={{ background: 'var(--color-card)', border: `2px solid ${hecha ? 'var(--color-border)' : AZUL}` }}>
      <p className="text-xs font-bold tracking-wider" style={{ color: AZUL }}>{etiqueta}</p>
      <div className="flex items-start gap-2.5">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold text-white" style={{ background: hecha ? 'var(--est-ok)' : AZUL }}>
          {hecha ? '✓' : parada.orden}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold leading-snug">{parada.nombreTienda}</p>
          {parada.direccion && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>{parada.direccion}</p>}
          {lleva.length > 0 && <p className="text-sm font-bold" style={{ color: 'var(--est-ok)' }}>Lleva: {lleva.join(' y ')}</p>}
        </div>
      </div>

      {!parada.llegadaEn && !hecha && (
        <>
          {(parada.lat != null && parada.lon != null) || parada.telefono ? (
            <div className="grid grid-cols-2 gap-2">
              {parada.lat != null && parada.lon != null && (
                <a href={urlComoLlegar({ lat: parada.lat, lon: parada.lon })} target="_blank" rel="noopener noreferrer"
                  className={`flex min-h-[48px] items-center justify-center rounded-xl font-bold ${parada.telefono ? '' : 'col-span-2'}`}
                  style={{ border: '1px solid var(--color-border)' }}>🧭 Cómo llegar</a>
              )}
              {parada.telefono && (
                <a href={`tel:${parada.telefono}`}
                  className={`flex min-h-[48px] items-center justify-center rounded-xl font-bold ${parada.lat != null && parada.lon != null ? '' : 'col-span-2'}`}
                  style={{ border: '1px solid var(--color-border)' }}>☎ Llamar a la tienda</a>
              )}
            </div>
          ) : null}
          <button type="button" disabled={ocupado} onClick={async () => { setOcupado(true); setError(await llegue()); setOcupado(false); }}
            className="min-h-[56px] w-full rounded-2xl text-lg font-bold text-white disabled:opacity-50" style={{ background: AZUL }}>
            {ocupado ? 'Marcando…' : 'Llegué'}
          </button>
        </>
      )}
      {parada.llegadaEn && (
        <p className="rounded-lg px-2.5 py-1.5 text-sm font-bold" style={{ background: 'var(--uni-pallet-suave)', color: AZUL }}>
          En la tienda desde las {horaChile(parada.llegadaEn)}{llegadaPorEnviar ? ' · por enviar' : ''}
        </p>
      )}
      {error && <p role="alert" className="text-sm" style={{ color: 'var(--est-error)' }}>{error}</p>}

      {(parada.llegadaEn || hecha) && parada.trabajos.map(t => (
        <TarjetaTrabajo key={t.id} t={t} s={solicitud.get(t.solicitudId)} porEnviar={porEnviar.has(t.id)}
          abierto={formulario?.trabajoId === t.id ? formulario.tipo : null}
          abrir={tipo => abrirFormulario(tipo ? { trabajoId: t.id, tipo } : null)}
          listo={(texto, fotos, usados) => listo(t.id, texto, fotos, usados)}
          no={(motivo, texto, faltan) => no(t.id, motivo, texto, faltan)} />
      ))}
      {!parada.llegadaEn && !hecha && parada.trabajos.length > 0 && (
        <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
          {parada.trabajos.length === 1 ? '1 trabajo' : `${parada.trabajos.length} trabajos`}: aparecen al tocar «Llegué».
        </p>
      )}
    </section>
  );
}

function TarjetaTrabajo(
  { t, s, porEnviar, abierto, abrir, listo, no }:
  {
    t: TrabajoMant; s?: SolicitudMant; porEnviar: boolean; abierto: 'listo' | 'no' | null; abrir: (tipo: 'listo' | 'no' | null) => void;
    listo: (texto: string, fotos: string[], usados: Array<{ material: string; cantidad: number }>) => Promise<string | null>;
    no: (motivo: MotivoNoSePudo, texto: string, faltan: Array<{ material: string; cantidad: number }>) => Promise<string | null>;
  },
) {
  const u = URGENCIA[s?.urgencia ?? 'leve'];
  const foto = s?.fotos.find(f => f.tipo === 'antes' && f.url);
  const nota = s?.comentarios.filter(c => c.tipo === 'nota_mantencion').at(-1);
  // Lo último que escribió la tienda: en ruta ya no corrige el texto, solo suma aclaraciones
  // (ver `utils/pedidoTienda.ts`), y el técnico tiene que verlas.
  const deLaTienda = s?.comentarios.filter(c => c.tipo === 'respuesta').at(-1);
  return (
    <article className="space-y-2 rounded-xl p-3"
      style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderLeft: `6px solid ${t.resultado === 'listo' ? 'var(--est-ok)' : t.resultado ? 'var(--est-error)' : u.barra}` }}>
      <div className="flex gap-2.5">
        {foto?.url && (
          <a href={foto.url} target="_blank" rel="noopener noreferrer" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={foto.url} alt={`Foto de la tienda: ${s?.descripcion ?? ''}`} className="h-14 w-[72px] rounded-lg object-cover" />
          </a>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: u.fondo, color: u.letra }}>{u.texto}</span>
            {s?.categoria && <span className="text-xs" style={{ color: 'var(--color-text-sub)' }}>{s.categoria}</span>}
          </div>
          <p className="font-bold">{s?.descripcion ?? 'Trabajo'}</p>
          {nota && <p className="text-sm"><span className="font-semibold">Jesús:</span> {nota.texto}</p>}
          {deLaTienda && <p className="text-sm"><span className="font-semibold">La tienda:</span> {deLaTienda.texto}</p>}
        </div>
      </div>
      {t.resultado ? (
        <p role="status" className="font-bold" style={{ color: t.resultado === 'listo' ? 'var(--est-ok)' : 'var(--est-error)' }}>
          {t.resultado === 'listo' ? '✓ Enviado a Jesús. Queda «Por cerrar» hasta que lo revise.' : `✕ No se pudo: ${t.motivo ? ETIQUETA_NO_SE_PUDO[t.motivo] : ''}. Jesús ya lo ve.`}
          {porEnviar && <span className="font-semibold" style={{ color: 'var(--est-aviso)' }}> Por enviar: sale al volver la señal.</span>}
        </p>
      ) : abierto === 'listo' ? (
        <FormListo enviar={listo} cancelar={() => abrir(null)} />
      ) : abierto === 'no' ? (
        <FormNoSePudo enviar={no} cancelar={() => abrir(null)} />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => abrir('listo')} className="min-h-[50px] rounded-xl font-bold text-white" style={{ background: 'var(--est-ok)' }}>Listo</button>
          <button type="button" onClick={() => abrir('no')} className="min-h-[50px] rounded-xl font-bold"
            style={{ border: '1px solid var(--est-error)', color: 'var(--est-error)', background: 'var(--color-card)' }}>No se pudo</button>
        </div>
      )}
    </article>
  );
}

function CamposMateriales(
  { lista, cambiar, etiqueta }: { lista: Material[]; cambiar: (l: Material[]) => void; etiqueta: string },
) {
  return (
    <div className="space-y-2">
      {lista.map((m, i) => (
        <div key={m.id} className="flex gap-2">
          <input aria-label={`${etiqueta} ${i + 1}`} value={m.material} placeholder="Ej.: foco LED 50 W"
            onChange={e => cambiar(lista.map(x => (x.id === m.id ? { ...x, material: e.target.value } : x)))}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl px-3" style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }} />
          <input aria-label={`Cantidad ${i + 1}`} value={m.cantidad} inputMode="numeric"
            onChange={e => cambiar(lista.map(x => (x.id === m.id ? { ...x, cantidad: e.target.value.replace(/\D/g, '').slice(0, 3) } : x)))}
            className="min-h-[44px] w-16 rounded-xl px-3" style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }} />
          <button type="button" aria-label={`Quitar ${i + 1}`} onClick={() => cambiar(lista.filter(x => x.id !== m.id))}
            className="h-11 w-11 shrink-0 rounded-xl" style={{ border: '1px solid var(--color-border)', color: 'var(--est-error)' }}>✕</button>
        </div>
      ))}
      <button type="button" onClick={() => cambiar([...lista, { id: nuevoId(), material: '', cantidad: '1' }])}
        className="min-h-[40px] rounded-xl px-3 text-sm font-semibold" style={{ border: '1px solid var(--color-border)' }}>
        + Agregar material
      </button>
    </div>
  );
}

const materialesValidos = (l: Material[]) => l
  .map(m => ({ material: m.material.trim(), cantidad: Math.max(1, Math.min(999, Number(m.cantidad) || 1)) }))
  .filter(m => m.material);

function FormListo(
  { enviar, cancelar }: { enviar: (texto: string, fotos: string[], usados: Array<{ material: string; cantidad: number }>) => Promise<string | null>; cancelar: () => void },
) {
  const [texto, setTexto] = useState('');
  const [foto, setFoto] = useState<{ archivo: File; vista: string } | null>(null);
  const [usados, setUsados] = useState<Material[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const camara = useRef<HTMLInputElement>(null);
  const falta = [!texto.trim() && 'qué hiciste', !foto && 'la foto del después'].filter(Boolean);

  return (
    <div className="space-y-3 pt-1">
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 text-sm font-bold">¿Qué hiciste? Toca una o escribe:</legend>
        <div className="flex flex-wrap gap-1.5">
          {FRASES_LISTO.map(f => {
            const on = texto.includes(f);
            return (
              <button key={f} type="button" aria-pressed={on} onClick={() => setTexto(aplicarFrase(texto, f))}
                className="min-h-[38px] rounded-full px-3 text-sm font-semibold"
                style={on ? { background: 'var(--color-text)', color: 'var(--color-bg)' } : { border: '1px solid var(--color-border)', background: 'var(--color-card)' }}>
                {f}
              </button>
            );
          })}
        </div>
      </fieldset>
      <textarea aria-label="Qué hiciste y cómo quedó" rows={2} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ej.: cambié el sifón y probé: ya no gotea"
        className="w-full rounded-xl p-3" style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }} />
      <div>
        <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden"
          onChange={async e => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            try { const p = await processPhoto(f); setFoto({ archivo: p.compressed, vista: p.previewUrl }); }
            catch { setError('No se pudo leer la foto. Intenta de nuevo.'); }
          }} />
        <button type="button" onClick={() => camara.current?.click()} className="flex min-h-[52px] w-full items-center justify-center gap-3 rounded-xl font-bold"
          style={foto ? { border: '2px dashed var(--est-ok)', background: 'var(--est-ok-suave)', color: 'var(--est-ok)' } : { border: '2px dashed var(--color-border)', background: 'var(--color-card)' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {foto && <img src={foto.vista} alt="Foto del después" className="h-10 w-10 rounded object-cover" />}
          {foto ? '✓ Foto del después · tocar para cambiarla' : '📷 Foto del después (obligatoria)'}
        </button>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">¿Usaste materiales? <span className="font-normal" style={{ color: 'var(--color-text-sub)' }}>(opcional)</span></summary>
        <div className="pt-2"><CamposMateriales lista={usados} cambiar={setUsados} etiqueta="Material usado" /></div>
      </details>
      {error && <p role="alert" className="text-sm" style={{ color: 'var(--est-error)' }}>{error}</p>}
      <button type="button" disabled={falta.length > 0 || enviando}
        onClick={async () => {
          if (!foto) return;
          setEnviando(true); setError(null);
          const e = await enviar(texto.trim(), [await aDataUrl(foto.archivo)], materialesValidos(usados));
          setEnviando(false); if (e) setError(e);
        }}
        className="min-h-[52px] w-full rounded-xl text-base font-bold text-white disabled:opacity-40" style={{ background: 'var(--est-ok)' }}>
        {enviando ? 'Enviando…' : 'Enviar a Jesús'}
      </button>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span style={{ color: 'var(--color-text-sub)' }}>{falta.length ? `Para enviar: ${falta.join(' y ')}.` : 'Le llega a Jesús en «Por cerrar».'}</span>
        <button type="button" onClick={cancelar} className="shrink-0 font-semibold underline">Cancelar</button>
      </div>
    </div>
  );
}

function FormNoSePudo(
  { enviar, cancelar }: { enviar: (motivo: MotivoNoSePudo, texto: string, faltan: Array<{ material: string; cantidad: number }>) => Promise<string | null>; cancelar: () => void },
) {
  const [motivo, setMotivo] = useState<MotivoNoSePudo | null>(null);
  const [texto, setTexto] = useState('');
  const [faltan, setFaltan] = useState<Material[]>([{ id: nuevoId(), material: '', cantidad: '1' }]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const validos = materialesValidos(faltan);
  const falta = [!motivo && 'el motivo', !texto.trim() && 'qué pasó', motivo === 'material' && !validos.length && 'qué material falta'].filter(Boolean);

  return (
    <div className="space-y-3 pt-1">
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 text-sm font-bold">¿Por qué no se pudo?</legend>
        <div className="flex flex-col gap-1.5">
          {MOTIVOS_NO_SE_PUDO.map(m => (
            <button key={m} type="button" aria-pressed={motivo === m} onClick={() => setMotivo(m)}
              className="min-h-[44px] rounded-xl px-3 text-left font-semibold"
              style={motivo === m ? { background: 'var(--color-text)', color: 'var(--color-bg)' } : { border: '1px solid var(--color-border)', background: 'var(--color-card)' }}>
              {ETIQUETA_NO_SE_PUDO[m]}
            </button>
          ))}
        </div>
      </fieldset>
      {motivo === 'material' && (
        <div className="space-y-1.5 rounded-xl p-3" style={{ background: 'var(--color-bg-2)' }}>
          <p className="font-semibold">¿Qué falta?</p>
          <CamposMateriales lista={faltan} cambiar={setFaltan} etiqueta="Material que falta" />
          <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Le llega a Jesús en «Materiales». El trabajo queda en espera hasta que llegue.</p>
        </div>
      )}
      <textarea aria-label="Cuéntale a Jesús qué pasó" rows={2} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Cuéntale a Jesús qué pasó. Ej.: el foco que llevaba es de otra rosca"
        className="w-full rounded-xl p-3" style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }} />
      {error && <p role="alert" className="text-sm" style={{ color: 'var(--est-error)' }}>{error}</p>}
      <button type="button" disabled={falta.length > 0 || enviando}
        onClick={async () => {
          if (!motivo) return;
          setEnviando(true); setError(null);
          const e = await enviar(motivo, texto.trim(), motivo === 'material' ? validos : []);
          setEnviando(false); if (e) setError(e);
        }}
        className="min-h-[52px] w-full rounded-xl text-base font-bold text-white disabled:opacity-40" style={{ background: 'var(--est-error)' }}>
        {enviando ? 'Enviando…' : 'Enviar'}
      </button>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span style={{ color: 'var(--color-text-sub)' }}>{falta.length ? `Para enviar: ${falta.join(', ')}.` : ''}</span>
        <button type="button" onClick={cancelar} className="shrink-0 font-semibold underline">Cancelar</button>
      </div>
    </div>
  );
}
