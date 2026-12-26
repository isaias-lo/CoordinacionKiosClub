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
import { conPendientes, rutasPorDia, siguienteParada } from '../utils/miRuta';
import { horaChile, nombresTecnicos } from '../utils/rutasHoy';
import { llevaDeSolicitud } from '../utils/armarRuta';
import { contar } from '../utils/plural';

type Pantalla = { tipo: 'ruta' } | { tipo: 'parada'; paradaId: number } | { tipo: 'listo' | 'no'; paradaId: number; trabajoId: number };
interface Material { id: string; material: string; cantidad: string }

const URGENCIA: Record<string, { texto: string; fondo: string; letra: string; barra: string }> = {
  urgente: { texto: 'Urgente', fondo: 'var(--est-error-suave)', letra: 'var(--est-error)', barra: 'var(--est-error)' },
  media:   { texto: 'Media',   fondo: 'var(--est-aviso-suave)', letra: 'var(--est-aviso)', barra: 'var(--est-aviso)' },
  leve:    { texto: 'Leve',    fondo: 'var(--est-ok-suave)',    letra: 'var(--est-ok)',    barra: 'var(--est-ok)' },
};
const sumar = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fechaLarga = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/**
 * /mantencion/tecnico — la ruta del día del técnico, en el celular (Fase 2, tablero 11).
 *
 * Funciona sin señal: lo que marca queda en la cola del celular (`colaTecnico.ts`) y se ve marcado
 * igual (`conPendientes`), con un aviso de que falta enviarlo. Al volver la señal sale solo.
 */
export function MiRuta() {
  const hoy = fechaChile();
  const ayuda = useAyuda('tecnico');
  const [datos, setDatos] = useState<{ rutas: Awaited<ReturnType<typeof traerRutas>>['rutas']; solicitudes: SolicitudMant[] } | null>(null);
  const [pendientes, setPendientes] = useState<AccionTecnico[]>([]);
  /** Lo que se envió bien en esta sesión: se sigue viendo marcado aunque la recarga falle. */
  const [enviados, setEnviados] = useState<AccionTecnico[]>([]);
  const [rechazos, setRechazos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pantalla, setPantalla] = useState<Pantalla>({ tipo: 'ruta' });
  const [sinSenal, setSinSenal] = useState(false);

  const cargar = useCallback(async () => {
    try { await drenarAcciones(); } catch { /* sin señal: queda en la cola */ }
    const cola = await accionesEnCola().catch(() => []);
    setPendientes(cola.filter(c => !c.bloqueado).map(c => c.payload));
    setRechazos(cola.filter(c => c.bloqueado).map(c => c.ultimoError ?? 'El servidor lo rechazó'));
    try {
      const r = await traerRutas({ desde: hoy, hasta: sumar(hoy, 14) });
      setDatos({ rutas: r.rutas, solicitudes: r.solicitudes ?? [] });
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
  const paradas = deHoy.flatMap(r => r.paradas);
  const parada = 'paradaId' in pantalla ? paradas.find(p => p.id === pantalla.paradaId) ?? null : null;
  const trabajo = pantalla.tipo === 'listo' || pantalla.tipo === 'no' ? parada?.trabajos.find(t => t.id === pantalla.trabajoId) ?? null : null;

  /** Manda; sin señal, a la cola. Devuelve un error para mostrar, o null si quedó (enviado o guardado). */
  const marcar = async (a: AccionTecnico): Promise<string | null> => {
    const r = await marcarEnRuta(a);
    if (r.ok) { setEnviados(e => [...e, a]); await cargar(); return null; }
    if (!r.red) return r.error;
    if (!(await encolarAccion(a))) return 'No hay señal y no se pudo guardar en el celular. Intenta de nuevo.';
    setPendientes(p => [...p, a]); setSinSenal(true);
    return null;
  };

  const porEnviar = pendientes.length;
  const titulo = pantalla.tipo === 'ruta' ? 'Mi ruta de hoy' : pantalla.tipo === 'listo' ? 'Listo' : pantalla.tipo === 'no' ? 'No se pudo' : parada?.nombreTienda ?? 'Parada';
  const subtitulo = pantalla.tipo === 'ruta'
    ? `${fechaLarga(hoy)}${deHoy.length ? ` · ${nombresTecnicos(deHoy[0].tecnicos.map(t => t.nombre))}` : ''}`
    : parada ? `${parada.orden} de ${contar(paradas.length, 'parada')}` : undefined;
  const atras = pantalla.tipo === 'ruta' ? undefined
    : () => setPantalla(pantalla.tipo === 'parada' ? { tipo: 'ruta' } : { tipo: 'parada', paradaId: pantalla.paradaId });

  return (
    <div className="h-full overflow-y-auto" style={{ background: 'var(--color-bg)', color: 'var(--color-text)' }}>
      <PageHeader className="sticky top-0 z-10" title={titulo} subtitle={subtitulo} onBack={atras}
        actions={pantalla.tipo === 'ruta' && ayuda.abierta === false ? <BotonComoFunciona onClick={ayuda.abrir} compacto /> : undefined} />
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

        {pantalla.tipo === 'ruta' && (
          <>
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
            {deHoy.map(r => <ListaDeParadas key={r.id} paradas={r.paradas} solicitud={solicitud}
              abrir={id => setPantalla({ tipo: 'parada', paradaId: id })} />)}
          </>
        )}

        {pantalla.tipo === 'parada' && parada && (
          <VistaParada parada={parada} solicitud={solicitud} porEnviar={vista.trabajosPorEnviar} llegadaPorEnviar={vista.llegadasPorEnviar.has(parada.id)}
            llegue={() => marcar({ accion: 'llegue', paradaId: parada.id })}
            listo={t => setPantalla({ tipo: 'listo', paradaId: parada.id, trabajoId: t })}
            no={t => setPantalla({ tipo: 'no', paradaId: parada.id, trabajoId: t })} />
        )}

        {pantalla.tipo === 'listo' && parada && trabajo && (
          <FormListo titulo={solicitud.get(trabajo.solicitudId)?.descripcion ?? 'Trabajo'}
            enviar={async (texto, fotos, usados) => {
              const e = await marcar({ accion: 'listo', trabajoId: trabajo.id, texto, fotos, usados, clientOpId: nuevoId() });
              if (!e) setPantalla({ tipo: 'parada', paradaId: parada.id });
              return e;
            }} />
        )}

        {pantalla.tipo === 'no' && parada && trabajo && (
          <FormNoSePudo titulo={solicitud.get(trabajo.solicitudId)?.descripcion ?? 'Trabajo'}
            enviar={async (motivo, texto, faltan) => {
              const e = await marcar({ accion: 'no_se_pudo', trabajoId: trabajo.id, motivo, texto, faltan, clientOpId: nuevoId() });
              if (!e) setPantalla({ tipo: 'parada', paradaId: parada.id });
              return e;
            }} />
        )}
      </main>
    </div>
  );
}

function ListaDeParadas(
  { paradas, solicitud, abrir }:
  { paradas: ParadaMant[]; solicitud: Map<string, SolicitudMant>; abrir: (paradaId: number) => void },
) {
  const { hechas, total } = avanceRuta(paradas);
  const siguiente = siguienteParada(paradas);
  const ubicadas = paradas.filter(p => p.lat != null && p.lon != null).map(p => ({ lat: p.lat!, lon: p.lon! }));
  return (
    <>
      <Tarjeta className="space-y-2">
        <div className="flex justify-between font-bold"><span>{hechas} de {total} {total === 1 ? 'parada hecha' : 'paradas hechas'}</span></div>
        <div className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--color-bg-2)' }}>
          <div className="h-full" style={{ width: `${total ? Math.round((hechas / total) * 100) : 0}%`, background: 'var(--est-ok)' }} />
        </div>
        <a href={urlRutaGoogle(ubicadas)} target="_blank" rel="noopener noreferrer"
          className="flex min-h-[48px] items-center justify-center rounded-xl font-bold" style={{ border: '1px solid var(--uni-pallet)', color: 'var(--uni-pallet)' }}>
          Abrir toda la ruta en Google Maps
        </a>
      </Tarjeta>
      <ol className="space-y-2.5">
        {paradas.map((p, i) => {
          const e = estadoParada(p);
          const hecha = e === 'lista' || e === 'no_se_pudo';
          const actual = i === siguiente;
          const lleva = p.trabajos.map(t => solicitud.get(t.solicitudId)).filter((s): s is SolicitudMant => !!s).map(llevaDeSolicitud).filter(Boolean);
          const chip = hecha ? (e === 'lista' ? { t: 'Lista', f: 'var(--est-ok-suave)', l: 'var(--est-ok)' } : { t: 'No se pudo', f: 'var(--est-error-suave)', l: 'var(--est-error)' })
            : e === 'en_tienda' ? { t: 'En la tienda', f: 'var(--uni-pallet-suave)', l: 'var(--uni-pallet)' }
              : { t: actual ? 'Siguiente' : 'Por visitar', f: 'var(--color-bg-2)', l: 'var(--color-text-sub)' };
          return (
            <li key={p.id}>
              <Tarjeta className="space-y-2" >
                <div className="flex items-start gap-2.5" style={{ opacity: hecha ? 0.75 : 1 }}>
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-bold text-white"
                    style={{ background: hecha ? 'var(--est-ok)' : actual ? '#0F5E9C' : '#8A96A3' }}>{hecha ? '✓' : p.orden}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{p.nombreTienda}</p>
                    {p.direccion && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>{p.direccion}</p>}
                    <p className="text-sm">{p.trabajos.length} {p.trabajos.length === 1 ? 'trabajo' : 'trabajos'}</p>
                    {lleva.length > 0 && <p className="text-sm font-semibold" style={{ color: 'var(--est-ok)' }}>Lleva: {lleva.join(' y ')}</p>}
                  </div>
                  <span className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: chip.f, color: chip.l }}>{chip.t}</span>
                </div>
                <div className="flex gap-2">
                  {p.lat != null && p.lon != null && (
                    <a href={urlComoLlegar({ lat: p.lat, lon: p.lon })} target="_blank" rel="noopener noreferrer"
                      className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl font-semibold" style={{ border: '1px solid var(--color-border)' }}>
                      Cómo llegar
                    </a>
                  )}
                  <button type="button" onClick={() => abrir(p.id)} className="min-h-[44px] flex-1 rounded-xl font-bold"
                    style={actual ? { background: '#0F5E9C', color: '#fff' } : { background: 'var(--color-bg-2)', border: '1px solid var(--color-border)' }}>
                    {hecha ? 'Ver' : 'Ver trabajos'}
                  </button>
                </div>
              </Tarjeta>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function VistaParada(
  { parada, solicitud, porEnviar, llegadaPorEnviar, llegue, listo, no }:
  {
    parada: ParadaMant; solicitud: Map<string, SolicitudMant>; porEnviar: Set<number>; llegadaPorEnviar: boolean;
    llegue: () => Promise<string | null>; listo: (trabajoId: number) => void; no: (trabajoId: number) => void;
  },
) {
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const lleva = parada.trabajos.map(t => solicitud.get(t.solicitudId)).filter((s): s is SolicitudMant => !!s).map(llevaDeSolicitud).filter(Boolean);
  return (
    <>
      <Tarjeta className="space-y-2">
        {parada.direccion && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>{parada.direccion}</p>}
        <div className="flex gap-2">
          {parada.lat != null && parada.lon != null && (
            <a href={urlComoLlegar({ lat: parada.lat, lon: parada.lon })} target="_blank" rel="noopener noreferrer"
              className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl font-semibold" style={{ border: '1px solid var(--color-border)' }}>
              Cómo llegar
            </a>
          )}
          {parada.llegadaEn ? (
            <p className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl text-sm font-bold" style={{ background: 'var(--uni-pallet-suave)', color: 'var(--uni-pallet)' }}>
              En la tienda desde las {horaChile(parada.llegadaEn)}{llegadaPorEnviar ? ' · por enviar' : ''}
            </p>
          ) : (
            <button type="button" disabled={ocupado} onClick={async () => { setOcupado(true); setError(await llegue()); setOcupado(false); }}
              className="min-h-[44px] flex-1 rounded-xl font-bold text-white disabled:opacity-50" style={{ background: '#0F5E9C' }}>
              Llegué
            </button>
          )}
        </div>
        {lleva.length > 0 && <p className="text-sm font-semibold" style={{ color: 'var(--est-ok)' }}>Entregar: {lleva.join(' y ')}</p>}
        {error && <p role="alert" className="text-sm" style={{ color: 'var(--est-error)' }}>{error}</p>}
      </Tarjeta>
      {parada.trabajos.map(t => <TarjetaTrabajo key={t.id} t={t} s={solicitud.get(t.solicitudId)} porEnviar={porEnviar.has(t.id)}
        listo={() => listo(t.id)} no={() => no(t.id)} />)}
    </>
  );
}

function TarjetaTrabajo({ t, s, porEnviar, listo, no }: { t: TrabajoMant; s?: SolicitudMant; porEnviar: boolean; listo: () => void; no: () => void }) {
  const u = URGENCIA[s?.urgencia ?? 'leve'];
  const foto = s?.fotos.find(f => f.tipo === 'antes' && f.url);
  const nota = s?.comentarios.filter(c => c.tipo === 'nota_mantencion').at(-1);
  return (
    <article className="space-y-2 rounded-xl p-3"
      style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)', borderLeft: `6px solid ${t.resultado === 'listo' ? 'var(--est-ok)' : t.resultado ? 'var(--est-error)' : u.barra}` }}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: u.fondo, color: u.letra }}>{u.texto}</span>
        {s?.categoria && <span className="text-sm" style={{ color: 'var(--color-text-sub)' }}>{s.categoria}</span>}
      </div>
      <p className="font-bold">{s?.descripcion ?? 'Trabajo'}</p>
      {foto?.url && (
        <a href={foto.url} target="_blank" rel="noopener noreferrer" className="block w-28">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={foto.url} alt={`Foto de la tienda: ${s?.descripcion ?? ''}`} className="h-20 w-28 rounded-lg object-cover" />
        </a>
      )}
      {nota && <p className="rounded-lg px-2.5 py-2 text-sm" style={{ background: 'var(--color-bg-2)' }}><span className="font-semibold">Nota de Jesús:</span> {nota.texto}</p>}
      {t.resultado ? (
        <p role="status" className="font-bold" style={{ color: t.resultado === 'listo' ? 'var(--est-ok)' : 'var(--est-error)' }}>
          {t.resultado === 'listo' ? '✓ Enviado a Jesús. Queda «Por cerrar» hasta que lo revise.' : `✕ No se pudo: ${t.motivo ? ETIQUETA_NO_SE_PUDO[t.motivo] : ''}.`}
          {porEnviar && <span className="font-semibold" style={{ color: 'var(--est-aviso)' }}> Por enviar: sale al volver la señal.</span>}
        </p>
      ) : (
        <div className="flex gap-2">
          <button type="button" onClick={listo} className="min-h-[48px] flex-1 rounded-xl font-bold text-white" style={{ background: 'var(--est-ok)' }}>Listo</button>
          <button type="button" onClick={no} className="min-h-[48px] flex-1 rounded-xl font-bold"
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
  { titulo, enviar }: { titulo: string; enviar: (texto: string, fotos: string[], usados: Array<{ material: string; cantidad: number }>) => Promise<string | null> },
) {
  const [texto, setTexto] = useState('');
  const [foto, setFoto] = useState<{ archivo: File; vista: string } | null>(null);
  const [usados, setUsados] = useState<Material[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const camara = useRef<HTMLInputElement>(null);
  const falta = [!texto.trim() && 'qué hiciste', !foto && 'la foto del después'].filter(Boolean);

  return (
    <Tarjeta className="space-y-3">
      <p className="font-bold">{titulo}</p>
      <label htmlFor="que-hice" className="block font-semibold">¿Qué hiciste y cómo quedó?</label>
      <textarea id="que-hice" rows={3} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ej.: cambié el sifón y probé: ya no gotea"
        className="w-full rounded-xl p-3" style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }} />
      <div>
        <p className="mb-1.5 font-semibold">Foto del después <span className="font-normal" style={{ color: 'var(--est-error)' }}>(obligatoria)</span></p>
        <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden"
          onChange={async e => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            try { const p = await processPhoto(f); setFoto({ archivo: p.compressed, vista: p.previewUrl }); }
            catch { setError('No se pudo leer la foto. Intenta de nuevo.'); }
          }} />
        <button type="button" onClick={() => camara.current?.click()} className="flex min-h-[56px] w-full items-center justify-center gap-3 rounded-xl font-bold"
          style={foto ? { border: '2px dashed var(--est-ok)', background: 'var(--est-ok-suave)', color: 'var(--est-ok)' } : { border: '2px dashed var(--color-border)' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {foto && <img src={foto.vista} alt="Foto del después" className="h-10 w-10 rounded object-cover" />}
          {foto ? '✓ Foto lista · tocar para cambiarla' : 'Sacar foto'}
        </button>
      </div>
      <div>
        <p className="mb-1.5 font-semibold">¿Usaste materiales? <span className="font-normal" style={{ color: 'var(--color-text-sub)' }}>(opcional)</span></p>
        <CamposMateriales lista={usados} cambiar={setUsados} etiqueta="Material usado" />
      </div>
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
      <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>{falta.length ? `Para enviar: ${falta.join(' y ')}.` : 'Le llega a Jesús en «Por cerrar».'}</p>
    </Tarjeta>
  );
}

function FormNoSePudo(
  { titulo, enviar }: { titulo: string; enviar: (motivo: MotivoNoSePudo, texto: string, faltan: Array<{ material: string; cantidad: number }>) => Promise<string | null> },
) {
  const [motivo, setMotivo] = useState<MotivoNoSePudo | null>(null);
  const [texto, setTexto] = useState('');
  const [faltan, setFaltan] = useState<Material[]>([{ id: nuevoId(), material: '', cantidad: '1' }]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const validos = materialesValidos(faltan);
  const falta = [!motivo && 'el motivo', !texto.trim() && 'qué pasó', motivo === 'material' && !validos.length && 'qué material falta'].filter(Boolean);

  return (
    <Tarjeta className="space-y-3">
      <p className="font-bold">{titulo}</p>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 font-semibold">¿Por qué no se pudo?</legend>
        <div className="flex flex-col gap-1.5">
          {MOTIVOS_NO_SE_PUDO.map(m => (
            <button key={m} type="button" aria-pressed={motivo === m} onClick={() => setMotivo(m)}
              className="min-h-[44px] rounded-xl px-3 text-left font-semibold"
              style={motivo === m ? { background: 'var(--color-text)', color: 'var(--color-bg)' } : { border: '1px solid var(--color-border)' }}>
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
      <label htmlFor="que-paso" className="block font-semibold">Cuéntale a Jesús qué pasó</label>
      <textarea id="que-paso" rows={3} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ej.: el foco que llevaba es de otra rosca"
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
      {falta.length > 0 && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Para enviar: {falta.join(', ')}.</p>}
    </Tarjeta>
  );
}
