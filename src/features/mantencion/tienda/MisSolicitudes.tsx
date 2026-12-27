'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useContextoMant } from '../useContextoMant';
import { traerSolicitudes } from '../apiCliente';
import {
  descartarDeCola, drenarSolicitudes, solicitudesEnCola, type SolicitudPendiente,
} from '../colaMantencion';
import { haceCuanto, preguntasSinResponder } from '../utils/conversacion';
import { tituloDeSolicitud } from '../utils/formulario';
import { contar } from '../utils/plural';
import { fechaChile } from '@/lib/fechaChile';
import {
  filasDeTiendas, lineaDeCerrado, pedidosDeLaTienda, seCorrigeORetira,
} from '../utils/pedidoTienda';
import type { ComentarioMant, SolicitudMant } from '../tipos';
import { Aviso, Insignia, Tarjeta } from '../ui';
import { BotonComoFunciona, CuadroAyuda, useAyuda } from '../Ayuda';
import { ListaTiendas } from './ListaTiendas';
import { Responder } from './Responder';
import { FotoDespues, TarjetaPedido } from './TarjetaPedido';

/** Cuántos cerrados se ven antes de «Ver todos». */
const CERRADOS_A_LA_VISTA = 5;

/**
 * /mantencion/tienda — lo que ve quien pide arreglos (tablero 17, aprobado el 26/12/2026).
 *
 * Con varias tiendas abre en la lista de tiendas, con buscador; tocando una se ven sus pedidos.
 * Con una sola, va directo a ella. La tienda elegida viaja en `?tienda=` para que el botón
 * «atrás» del celular vuelva a la lista y para que «Pedir un arreglo» regrese a la misma tienda.
 * Celular primero.
 */
export function MisSolicitudes() {
  const params = useSearchParams();
  const router = useRouter();
  const aviso = params.get('aviso');
  const pedida = params.get('tienda')?.trim().toUpperCase() || null;
  const ayuda = useAyuda('mis');
  const { contexto, error: errorContexto } = useContextoMant();

  const [solicitudes, setSolicitudes] = useState<SolicitudMant[] | null>(null);
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const [cola, setCola] = useState<SolicitudPendiente[]>([]);
  const [sinSenal, setSinSenal] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [verCerrados, setVerCerrados] = useState(false);
  // Si a la tienda se llegó desde la lista, «←» es volver atrás; si se entró directo (al volver de
  // «Pedir un arreglo»), atrás no es la lista y se reemplaza la dirección.
  const vinoDeLaLista = useRef(false);

  const cargarLista = useCallback(async () => {
    try {
      setSolicitudes(await traerSolicitudes());
      setErrorLista(null);
    } catch (e) {
      setErrorLista(e instanceof Error ? e.message : 'No se pudieron cargar');
    }
  }, []);

  const refrescarCola = useCallback(async () => setCola(await solicitudesEnCola()), []);

  const enviarCola = useCallback(async () => {
    const r = await drenarSolicitudes();
    await refrescarCola();
    if (r.enviadas > 0) await cargarLista();
  }, [cargarLista, refrescarCola]);

  useEffect(() => {
    setSinSenal(typeof navigator !== 'undefined' && !navigator.onLine);
    void cargarLista();
    void refrescarCola().then(enviarCola);
    // Al volver la señal se manda lo que quedó en el celular, sin que nadie tenga que tocar nada.
    const alVolver = () => { setSinSenal(false); void enviarCola(); };
    const alCortarse = () => setSinSenal(true);
    window.addEventListener('online', alVolver);
    window.addEventListener('offline', alCortarse);
    return () => {
      window.removeEventListener('online', alVolver);
      window.removeEventListener('offline', alCortarse);
    };
  }, [cargarLista, refrescarCola, enviarCola]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const todas = useMemo(() => solicitudes ?? [], [solicitudes]);
  const preguntas = useMemo(() => preguntasSinResponder(todas.flatMap(s => s.comentarios)), [todas]);
  const conPregunta = useMemo(() => new Set(preguntas.map(p => p.solicitudId)), [preguntas]);

  const tiendas = useMemo(() => contexto?.tiendas ?? [], [contexto]);
  const sinTiendas = contexto !== null && tiendas.length === 0;
  const soloLectura = !!contexto?.veTodo;
  const enCola = cola.filter(i => !i.bloqueado);
  const rechazadas = cola.filter(i => i.bloqueado);

  const filas = useMemo(
    () => filasDeTiendas(tiendas, todas, preguntas, enCola.map(i => i.payload.cuerpo.codigoTienda)),
    [tiendas, todas, preguntas, enCola],
  );
  const unaSola = tiendas.length === 1;
  const elegida = unaSola ? tiendas[0] : tiendas.find(t => t.codigo.toUpperCase() === pedida) ?? null;

  const elegir = (codigo: string) => {
    vinoDeLaLista.current = true;
    setVerCerrados(false);
    router.push(`/mantencion/tienda?tienda=${encodeURIComponent(codigo)}`);
  };
  const aLaLista = () => {
    if (vinoDeLaLista.current) { vinoDeLaLista.current = false; router.back(); return; }
    router.replace('/mantencion/tienda');
  };

  const alCambiar = (id: string, cambio: Partial<SolicitudMant>) =>
    setSolicitudes(prev => prev?.map(s => s.id === id ? { ...s, ...cambio } : s) ?? prev);
  const alComentar = (c: ComentarioMant) =>
    setSolicitudes(prev => prev?.map(s => s.id === c.solicitudId ? { ...s, comentarios: [...s.comentarios, c] } : s) ?? prev);

  const avisos = (
    <>
      {sinSenal && (
        <Aviso tono="aviso">
          Sin señal. Lo que envíes queda guardado en el celular y sale solo cuando vuelva la conexión.
        </Aviso>
      )}
      {aviso === 'enviada' && <Aviso tono="ok">Enviado. Mantención lo revisa y te avisa aquí qué sigue.</Aviso>}
      {aviso === 'guardada' && (
        <Aviso tono="aviso">Quedó guardado en el celular y se envía solo cuando vuelva la señal.</Aviso>
      )}
      {toast && <Aviso tono="ok">{toast}</Aviso>}
      {rechazadas.map(r => (
        <Aviso key={r.id} tono="error">
          <div>No se pudo enviar «{tituloDeSolicitud(r.payload.cuerpo.descripcion, 50)}»: {r.ultimoError ?? 'el servidor lo rechazó'}.</div>
          <button type="button" className="mt-2 underline font-semibold"
            onClick={async () => { await descartarDeCola(r.id); await refrescarCola(); }}>
            Descartarlo y pedirlo de nuevo
          </button>
        </Aviso>
      ))}
      {errorLista && !solicitudes && (
        <Aviso tono="error">
          No se pudieron cargar tus pedidos ({errorLista}).{' '}
          <button type="button" className="underline font-semibold" onClick={() => void cargarLista()}>Reintentar</button>
        </Aviso>
      )}
      {errorContexto && !contexto && <Aviso tono="error">No se pudo cargar Mantención ({errorContexto}).</Aviso>}
    </>
  );

  const pedirArreglo = (codigo?: string) => (
    <Link href={codigo ? `/mantencion/tienda/nueva?tienda=${encodeURIComponent(codigo)}` : '/mantencion/tienda/nueva'}
      className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl text-base font-bold"
      style={{ background: 'var(--color-primary)', color: '#fff' }}>
      <Plus className="h-5 w-5" aria-hidden="true" /> Pedir un arreglo
    </Link>
  );

  const cargando = solicitudes === null && !errorLista;
  const accionAyuda = ayuda.abierta === false ? <BotonComoFunciona onClick={ayuda.abrir} compacto /> : undefined;

  // ── La lista de tiendas ──
  if (!elegida) {
    const subtitulo = [contexto?.nombre, tiendas.length ? contar(tiendas.length, 'tienda') : null].filter(Boolean).join(' · ');
    return (
      // El <main> del AppShell es `overflow-hidden`: cada pantalla trae su propio scroll. Con
      // `min-h-full` el formulario quedaba cortado bajo las medidas y no se podía bajar (03/12/2026).
      <div className="h-full overflow-y-auto" style={{ background: 'var(--color-bg)' }}>
        <PageHeader className="sticky top-0 z-10" title="Mantención" subtitle={subtitulo || 'Pedidos de tienda'} actions={accionAyuda} />
        <main className="mx-auto max-w-xl space-y-4 px-4 py-4">
          {avisos}
          {ayuda.abierta && <CuadroAyuda pantalla="mis" alEntender={ayuda.cerrar} />}
          {sinTiendas ? (
            <Tarjeta>
              <p className="font-semibold">Todavía no tienes tiendas asignadas.</p>
              <p className="mt-1 text-sm" style={{ color: 'var(--color-text-sub)' }}>
                Pídele a Mantención que te asigne las tuyas. Cuando lo haga, aquí vas a poder pedir arreglos.
              </p>
            </Tarjeta>
          ) : (<>
            {pedirArreglo()}
            {cargando || contexto === null
              ? <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Cargando…</p>
              : <ListaTiendas filas={filas} busqueda={busqueda} alBuscar={setBusqueda} alElegir={elegir} todas={soloLectura} />}
          </>)}
        </main>
      </div>
    );
  }

  // ── Los pedidos de una tienda ──
  const { abiertos, cerrados } = pedidosDeLaTienda(todas, elegida.codigo);
  const colaDeEsta = enCola.filter(i => i.payload.cuerpo.codigoTienda.toUpperCase() === elegida.codigo.toUpperCase());
  const esperan = preguntas
    .map(p => ({ pregunta: p, solicitud: abiertos.find(s => s.id === p.solicitudId) }))
    .filter((x): x is { pregunta: ComentarioMant; solicitud: SolicitudMant } => !!x.solicitud);
  const nAbiertos = abiertos.length + colaDeEsta.length;
  const hayRecibidos = !soloLectura && abiertos.some(seCorrigeORetira);
  const cerradosVisibles = verCerrados ? cerrados : cerrados.slice(0, CERRADOS_A_LA_VISTA);
  const hoy = fechaChile();

  return (
    <div className="h-full overflow-y-auto" style={{ background: 'var(--color-bg)' }}>
      <PageHeader className="sticky top-0 z-10" title={elegida.nombre}
        subtitle={`${elegida.codigo} · ${contar(nAbiertos, 'abierta')}`}
        onBack={unaSola ? undefined : aLaLista} actions={accionAyuda} />
      <main className="mx-auto max-w-xl space-y-4 px-4 py-4">
        {avisos}
        {ayuda.abierta && <CuadroAyuda pantalla="mis" alEntender={ayuda.cerrar} />}
        {pedirArreglo(elegida.codigo)}

        {esperan.map(({ pregunta, solicitud }) => (
          <Responder key={pregunta.id} pregunta={pregunta} solicitud={solicitud} alResponder={alComentar} soloLectura={soloLectura} />
        ))}

        <section aria-labelledby="tus-pedidos" className="space-y-3">
          <h2 id="tus-pedidos" className="text-base font-bold">Tus pedidos</h2>
          {hayRecibidos && (
            <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
              Mientras un pedido está <strong>Recibido</strong> lo puedes corregir o retirar. Cuando Mantención lo pone en
              una ruta, ya no se cambia: agrega una aclaración.
            </p>
          )}
          {cargando && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Cargando…</p>}

          {colaDeEsta.map(i => (
            <Tarjeta key={i.id}>
              <div className="flex flex-wrap items-center gap-2">
                <Insignia tono="ambar">Por enviar</Insignia>
                <span className="text-sm" style={{ color: 'var(--color-text-sub)' }}>{haceCuanto(i.payload.vista.creadaEn)}</span>
              </div>
              <p className="mt-2 font-semibold">{tituloDeSolicitud(i.payload.cuerpo.descripcion)}</p>
              <p className="mt-1 text-sm" style={{ color: 'var(--color-text-sub)' }}>
                Guardado en el celular: se envía solo al volver la señal.
              </p>
            </Tarjeta>
          ))}

          {!cargando && nAbiertos === 0 && (
            <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>No hay pedidos abiertos en esta tienda.</p>
          )}

          {abiertos.map(s => (
            <TarjetaPedido key={s.id} s={s} yo={contexto?.nombre} soloLectura={soloLectura} tienePregunta={conPregunta.has(s.id)}
              alCambiar={alCambiar} alComentar={alComentar} alAvisar={setToast} alChocar={() => void cargarLista()} />
          ))}
        </section>

        {cerrados.length > 0 && (
          <section aria-labelledby="cerrados" className="space-y-2">
            <h2 id="cerrados" className="text-base font-bold">Cerrados</h2>
            <ul className="space-y-2">
              {cerradosVisibles.map(s => (
                <li key={s.id} className="rounded-xl px-4 py-3"
                  style={{
                    background: 'var(--color-card)', border: '1px solid var(--color-border)', color: 'var(--color-text)',
                    borderLeft: `6px solid ${s.estado === 'cerrada' && !s.retiradaEn ? 'var(--est-ok)' : 'var(--color-border)'}`,
                  }}>
                  <p className="font-semibold">{tituloDeSolicitud(s.descripcion)}</p>
                  <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
                    {lineaDeCerrado(s, hoy)} · pedido {haceCuanto(s.creadaEn)}
                  </p>
                  <FotoDespues s={s} />
                </li>
              ))}
            </ul>
            {cerrados.length > CERRADOS_A_LA_VISTA && (
              <button type="button" onClick={() => setVerCerrados(v => !v)}
                className="min-h-[44px] text-sm font-semibold underline" style={{ color: 'var(--color-text-sub)' }}>
                {verCerrados ? 'Ver menos' : `Ver los ${cerrados.length} cerrados`}
              </button>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
