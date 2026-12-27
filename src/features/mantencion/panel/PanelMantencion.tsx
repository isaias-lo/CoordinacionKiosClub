'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useContextoMant } from '../useContextoMant';
import { useCambiosMant } from '../useCambiosMant';
import { traerAjustes, traerPanel, type DatosAjustes, type DatosPanel } from '../apiCliente';
import { CONFIG_POR_DEFECTO, contadoresDelTablero, fichasDelTablero, solicitudesEnEspera } from '../utils/tablero';
import { piezasDelTaller } from '../utils/piezas';
import { Aviso, Tarjeta } from '../ui';
import { BotonComoFunciona, CuadroAyuda, useAyuda } from '../Ayuda';
import { esPantallaAyuda } from '../utils/ayuda';
import { Tablero } from './Tablero';
import { PorRevisar } from './PorRevisar';
import { Ajustes } from './Ajustes';
import { EnEspera } from './EnEspera';
import { Taller } from './Taller';
import { Visita } from './Visita';
import { ArmarRuta } from './ArmarRuta';
import { leerCanasta } from '../utils/listaTiendas';
import { RutasHoy } from './RutasHoy';
import { PorCerrar } from './PorCerrar';
import { Materiales } from './Materiales';

type Pestana = 'tablero' | 'revisar' | 'armar' | 'hoy' | 'cerrar' | 'espera' | 'taller' | 'materiales' | 'visita' | 'ajustes';
const PESTANAS: { id: Pestana; texto: string }[] = [
  { id: 'tablero', texto: 'Tablero' },
  { id: 'revisar', texto: 'Por revisar' },
  // Fase 2 (mockup aprobado el 11/12/2026, tablero 10).
  { id: 'armar', texto: 'Armar ruta' },
  { id: 'hoy', texto: 'Rutas de hoy' },
  { id: 'cerrar', texto: 'Por cerrar' },
  { id: 'espera', texto: 'En espera' },
  { id: 'taller', texto: 'Taller' },
  { id: 'materiales', texto: 'Materiales' },
  { id: 'visita', texto: 'Ingresar visita' },
  { id: 'ajustes', texto: 'Ajustes' },
];

/**
 * /mantencion — el panel de Jesús, encargado de Mantención. Escritorio primero.
 *
 * Una sola ruta con pestañas, como el mockup aprobado: así el rol `encargado-mantencion` necesita un
 * solo permiso (`/mantencion`). La pestaña y la tienda abierta viajan en la URL (`?tab=…&tienda=…`)
 * para que un enlace o un recargar dejen todo donde estaba.
 *
 * Las pestañas de rutas, precierres y materiales del mockup son de la Fase 2: no están. «En espera»,
 * «Taller» e «Ingresar visita» salen de la planilla de Jesús (mockup aprobado el 01/12/2026).
 */
export function PanelMantencion() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const pestana = (PESTANAS.find(p => p.id === params.get('tab'))?.id ?? 'tablero') as Pestana;
  const tiendaAbierta = params.get('tienda');
  const aviso = params.get('aviso');
  // Ajustes no tiene ayuda: es configuración, no un paso del trabajo (mockup del 09/12/2026).
  const pantallaAyuda = esPantallaAyuda(pestana) ? pestana : null;
  const ayuda = useAyuda(pantallaAyuda);

  const { contexto } = useContextoMant();
  const [datos, setDatos] = useState<DatosPanel | null>(null);
  const [ajustes, setAjustes] = useState<DatosAjustes | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setDatos(await traerPanel());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar');
    }
  }, []);
  const cargarAjustes = useCallback(async () => {
    try { setAjustes(await traerAjustes()); } catch { /* el tablero sigue con la semilla */ }
  }, []);

  useEffect(() => { void cargar(); void cargarAjustes(); }, [cargar, cargarAjustes]);
  useCambiosMant(cargar);

  const ir = (cambios: Record<string, string | null>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(cambios)) { if (v === null) q.delete(k); else q.set(k, v); }
    q.delete('aviso');
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  const config = ajustes?.config ?? CONFIG_POR_DEFECTO;
  const solicitudes = useMemo(() => datos?.solicitudes ?? [], [datos]);
  const pares = useMemo(() => datos?.paresDescartados ?? [], [datos]);
  const fichas = useMemo(
    () => fichasDelTablero(solicitudes, contexto?.tiendas ?? [], config, pares),
    [solicitudes, contexto, config, pares],
  );
  const cuenta = contadoresDelTablero(fichas, solicitudes, pares);
  const enEspera = useMemo(() => solicitudesEnEspera(solicitudes).length, [solicitudes]);
  const taller = useMemo(() => {
    const t = piezasDelTaller(solicitudes, contexto?.tiendas ?? []);
    return t.porFabricar.length + t.faltaMedida.length;
  }, [solicitudes, contexto]);
  const porCerrar = useMemo(() => solicitudes.filter(s => s.estado === 'por_cerrar').length, [solicitudes]);
  const numero: Partial<Record<Pestana, number>> = { revisar: cuenta.porRevisar, cerrar: porCerrar, espera: enEspera, taller };

  const sinPermiso = contexto && !contexto.veTodo;

  return (
    // El <main> del AppShell es `overflow-hidden`: cada pantalla trae su propio scroll. Con
    // `min-h-full` el formulario quedaba cortado bajo las medidas y no se podía bajar (03/12/2026).
    <div className="h-full overflow-y-auto" style={{ background: 'var(--color-bg)', color: 'var(--color-text)' }}>
      <PageHeader
        className="sticky top-0 z-10"
        title="Mantención"
        subtitle="Panel del encargado"
        actions={(
          <div className="flex items-center gap-2">
            {ayuda.abierta === false && <BotonComoFunciona onClick={ayuda.abrir} compacto />}
            <Link href="/mantencion/nueva" aria-label="Ingresar por WhatsApp"
              className="flex min-h-[40px] items-center gap-2 rounded-xl px-3 text-sm font-semibold"
              style={{ background: 'rgba(255,255,255,0.10)', color: '#fff' }}>
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Ingresar por WhatsApp</span>
            </Link>
          </div>
        )}
      />
      <main className="mx-auto max-w-7xl space-y-4 px-4 py-4">
        {sinPermiso && <Aviso tono="error">Este panel es de Mantención. Tu cuenta no tiene ese permiso.</Aviso>}
        {aviso === 'enviada' && <Aviso tono="ok">Solicitud ingresada. Está en «Por revisar».</Aviso>}
        {aviso === 'guardada' && <Aviso tono="aviso">Sin conexión: quedó guardada y se envía sola al volver la señal.</Aviso>}
        {error && (
          <Aviso tono="error">
            No se pudo cargar ({error}).{' '}
            <button type="button" className="font-semibold underline" onClick={() => void cargar()}>Reintentar</button>
          </Aviso>
        )}

        {/* En el celular, una fila de 4 números chicos: en tarjetas grandes ocupaban media pantalla antes
            de llegar al trabajo (revisión del 10/12/2026, tablero 12). Desde `md`, como siempre. */}
        <div className="grid grid-cols-4 gap-1.5 md:gap-3">
          <Contador titulo="Abiertas" corto="Abiertas" valor={cuenta.abiertas} nota="en todas las tiendas" />
          <Contador titulo="Tiendas en alerta" corto="En alerta" valor={cuenta.tiendasEnAlerta} nota="pasan algún umbral" alerta={cuenta.tiendasEnAlerta > 0} />
          <Contador titulo="Urgentes" corto="Urgentes" valor={cuenta.urgentes} nota="clasificadas urgentes" alerta={cuenta.urgentes > 0} />
          <Contador titulo="Por revisar" corto="Por revisar" valor={cuenta.porRevisar} nota="sin clasificar o duplicadas" />
        </div>

        {/* En el celular, botones que bajan de línea: como pestañas se cortaban y «Ingresar visita» y
            «Ajustes» quedaban fuera de la pantalla (revisión del 10/12/2026). Desde `sm`, pestañas. */}
        <div role="tablist" aria-label="Secciones"
          className="flex flex-wrap gap-1.5 sm:flex-nowrap sm:gap-1 sm:overflow-x-auto sm:border-b"
          style={{ borderColor: 'var(--color-border)' }}>
          {PESTANAS.map(p => (
            <button key={p.id} role="tab" type="button" aria-selected={pestana === p.id}
              onClick={() => ir({ tab: p.id, tienda: null, paradas: null })}
              className={`min-h-[38px] shrink-0 rounded-full border px-3 text-sm font-semibold
                sm:-mb-px sm:min-h-[44px] sm:rounded-none sm:border-0 sm:border-b-2 sm:bg-transparent sm:px-4 ${pestana === p.id
                  ? 'border-[color:var(--color-text)] bg-[color:var(--color-text)] text-[color:var(--color-bg)] sm:border-[color:var(--color-primary)] sm:text-[color:var(--color-text)]'
                  : 'border-[color:var(--color-border)] bg-[color:var(--color-card)] text-[color:var(--color-text)] sm:border-transparent sm:text-[color:var(--color-text-sub)]'}`}>
              {p.texto}{numero[p.id] ? ` (${numero[p.id]})` : ''}
            </button>
          ))}
        </div>

        {pantallaAyuda && ayuda.abierta && <CuadroAyuda pantalla={pantallaAyuda} alEntender={ayuda.cerrar} />}

        {datos === null && !error && <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Cargando…</p>}

        {datos && pestana === 'tablero' && (
          <Tablero fichas={fichas} solicitudes={solicitudes} tiendaAbierta={tiendaAbierta}
            abrirTienda={cod => ir({ tienda: cod })} alCambiar={cargar} diasAntiguedad={config.diasAntiguedad}
            armarRuta={cods => ir({ tab: 'armar', tienda: null, paradas: cods.join(',') })} />
        )}
        {datos && pestana === 'revisar' && (
          <PorRevisar solicitudes={solicitudes} pares={pares} alCambiar={cargar} />
        )}
        {datos && pestana === 'armar' && (
          <ArmarRuta solicitudes={solicitudes} tiendas={contexto?.tiendas ?? []} fichas={fichas} alPublicar={cargar}
            desdeTablero={leerCanasta(params.get('paradas'))} />
        )}
        {pestana === 'hoy' && <RutasHoy solicitudes={solicitudes} />}
        {pestana === 'cerrar' && <PorCerrar diasAviso={config.diasAvisoPrecierre} alCambiar={cargar} />}
        {pestana === 'materiales' && <Materiales alCambiar={cargar} />}
        {datos && pestana === 'espera' && <EnEspera solicitudes={solicitudes} alCambiar={cargar} />}
        {datos && pestana === 'taller' && (
          <Taller solicitudes={solicitudes} tiendas={contexto?.tiendas ?? []} alCambiar={cargar} />
        )}
        {pestana === 'visita' && (
          <Visita tiendas={contexto?.tiendas ?? []} categorias={contexto?.categorias ?? []} alCambiar={cargar} />
        )}
        {pestana === 'ajustes' && (
          ajustes
            ? <Ajustes datos={ajustes} alGuardar={cargarAjustes} />
            : <Tarjeta><p className="text-sm">Cargando ajustes…</p></Tarjeta>
        )}
      </main>
    </div>
  );
}

function Contador(
  { titulo, corto, valor, nota, alerta }:
  { titulo: string; corto: string; valor: number; nota: string; alerta?: boolean },
) {
  return (
    <div className="rounded-xl px-1 py-1.5 text-center md:p-4 md:text-left"
      style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)', color: 'var(--color-text)' }}>
      <p className="hidden text-xs font-semibold uppercase tracking-wide md:block" style={{ color: 'var(--color-text-sub)' }}>{titulo}</p>
      <p className="text-xl font-bold leading-tight tabular-nums md:mt-1 md:text-3xl" style={{ color: alerta ? 'var(--est-error)' : 'var(--color-text)' }}>{valor}</p>
      <p className="text-[11px] leading-tight md:hidden" style={{ color: 'var(--color-text-sub)' }}>{corto}</p>
      <p className="hidden text-xs md:block" style={{ color: 'var(--color-text-sub)' }}>{nota}</p>
    </div>
  );
}
