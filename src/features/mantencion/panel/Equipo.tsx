'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { asignarTienda, guardarTelefonoMantencion, quitarTienda, traerEquipo, type DatosEquipo } from '../apiCliente';
import { telefonoLegible } from '../utils/telefono';
import { armarEquipo, estadoEquipo, type SupervisorConTiendas, type TiendaEquipo } from '../utils/equipo';
import { buscarTiendas } from '../utils/buscarTienda';
import { Aviso, Tarjeta, estiloCampo } from '../ui';
import { fmtFechaChile } from '@/lib/fechaChile';

/**
 * Ajustes › Equipo (tablero 16, aprobado el 21/12/2026): a qué tiendas pide cada supervisor y quiénes
 * son los técnicos. Lo usa Jesús, o un administrador. Ver la cabecera de `utils/equipo.ts`.
 */
export function Equipo() {
  const [datos, setDatos] = useState<DatosEquipo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try { setDatos(await traerEquipo()); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar el equipo'); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const equipo = useMemo(() => (datos ? armarEquipo(datos.supervisores, datos.asignaciones, datos.tiendas) : null), [datos]);

  if (error) return <Aviso tono="error">{error} <button type="button" className="font-semibold underline" onClick={() => void cargar()}>Reintentar</button></Aviso>;
  if (!datos || !equipo) return <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Cargando el equipo…</p>;
  const estado = estadoEquipo(equipo, datos.tecnicos.length);

  return (
    <div className="space-y-4">
      <Aviso tono={estado.tono === 'ok' ? 'ok' : 'aviso'}><strong>{estado.titulo}.</strong> {estado.texto}</Aviso>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <Tarjeta className="space-y-1">
          <h2 className="text-base font-bold">Supervisores y sus tiendas</h2>
          <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
            Cada supervisor ve y pide solo para sus tiendas. Sin tiendas, no puede pedir nada.
          </p>
          {equipo.supervisores.length === 0 && <p className="pt-2 text-sm">Todavía no hay ninguno.</p>}
          <ul className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
            {equipo.supervisores.map(s => (
              <FilaSupervisor key={s.id} s={s} tiendas={datos.tiendas} alCambiar={cargar} />
            ))}
          </ul>
        </Tarjeta>
        <div className="space-y-4">
          <Tarjeta className="space-y-2">
            <h2 className="text-base font-bold">Técnicos</h2>
            <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>Aparecen en «Quién va» al armar una ruta.</p>
            {datos.tecnicos.length === 0 && <p className="text-sm">Todavía no hay ninguno.</p>}
            <ul className="space-y-1">
              {datos.tecnicos.map(t => (
                <li key={t.id} className="flex justify-between gap-2 text-sm">
                  <span className="font-semibold">{t.nombre}</span>
                  <span style={{ color: 'var(--color-text-sub)' }}>{t.ultimaRuta ? `última ruta: ${fmtFechaChile(`${t.ultimaRuta}T12:00:00Z`)}` : 'sin rutas todavía'}</span>
                </li>
              ))}
            </ul>
            <TelefonoMantencion actual={datos.telefonoMantencion} alGuardar={cargar} />
          </Tarjeta>
          <Tarjeta className="space-y-2">
            <h2 className="text-base font-bold">
              Tiendas sin supervisor <span style={{ color: equipo.sinSupervisor.length ? 'var(--est-aviso)' : 'var(--color-text-sub)' }}>· {equipo.sinSupervisor.length}</span>
            </h2>
            <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
              Nadie puede pedir arreglos para ellas desde la app; sí tú, por WhatsApp o en visita.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {equipo.sinSupervisor.map(t => (
                <span key={t.codigo} className="rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: 'var(--est-aviso-suave)', color: 'var(--est-aviso)' }}>
                  {t.codigo} · {t.nombre}
                </span>
              ))}
            </div>
          </Tarjeta>
          <div className="rounded-xl p-4 text-sm" style={{ border: '1px dashed var(--color-border)', color: 'var(--color-text-sub)' }}>
            <p className="font-semibold" style={{ color: 'var(--color-text)' }}>¿Sumar a alguien?</p>
            La cuenta la crea un administrador en <strong>Usuarios</strong>, con el rol «Supervisor de tienda» o «Técnico de
            Mantención». Apenas exista, aparece aquí.
          </div>
        </div>
      </div>
    </div>
  );
}

/** El número del botón «☎ Jesús» en la ruta del técnico (tablero 15). Vacío: el botón no aparece. */
function TelefonoMantencion({ actual, alGuardar }: { actual: string | null; alGuardar: () => Promise<void> }) {
  const [texto, setTexto] = useState(actual ? telefonoLegible(actual) : '');
  const [estado, setEstado] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { setTexto(actual ? telefonoLegible(actual) : ''); }, [actual]);
  const cambio = texto.trim() !== (actual ? telefonoLegible(actual) : '');
  return (
    <div className="space-y-1.5 border-t pt-3" style={{ borderColor: 'var(--color-border)' }}>
      <label htmlFor="tel-mantencion" className="block text-sm font-semibold">Tu teléfono para los técnicos</label>
      <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>Lo ven en su ruta como «☎ Jesús». Vacío, el botón no aparece.</p>
      <div className="flex gap-2">
        <input id="tel-mantencion" type="tel" inputMode="tel" value={texto} placeholder="9 1234 5678"
          onChange={e => { setTexto(e.target.value); setEstado(null); }} className="min-h-[44px] min-w-0 flex-1 rounded-xl px-3" style={estiloCampo} />
        <button type="button" disabled={!cambio || guardando}
          onClick={async () => {
            setGuardando(true);
            try { await guardarTelefonoMantencion(texto); setEstado({ tono: 'ok', texto: texto.trim() ? 'Guardado.' : 'Borrado.' }); await alGuardar(); }
            catch (e) { setEstado({ tono: 'error', texto: e instanceof Error ? e.message : 'No se pudo guardar' }); }
            finally { setGuardando(false); }
          }}
          className="min-h-[44px] shrink-0 rounded-xl px-4 text-sm font-bold disabled:opacity-40"
          style={{ background: 'var(--color-text)', color: 'var(--color-bg)' }}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
      {estado && <p role="status" className="text-sm" style={{ color: estado.tono === 'ok' ? 'var(--est-ok)' : 'var(--est-error)' }}>{estado.texto}</p>}
    </div>
  );
}

function FilaSupervisor({ s, tiendas, alCambiar }: { s: SupervisorConTiendas; tiendas: TiendaEquipo[]; alCambiar: () => Promise<void> }) {
  const [eligiendo, setEligiendo] = useState(false);
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mias = new Set(s.tiendas.map(t => t.codigo.toUpperCase()));
  const libres = tiendas.filter(t => !mias.has(t.codigo.toUpperCase())).map(t => ({ ...t, zona: '' }));
  const opciones = (texto.trim() ? buscarTiendas(libres, texto) : libres).slice(0, 8);

  const hacer = async (fn: () => Promise<void>) => {
    setOcupado(true); setError(null);
    try { await fn(); await alCambiar(); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); }
    finally { setOcupado(false); }
  };

  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-bold">{s.nombre}</p>
          {s.correo && <p className="text-xs" style={{ color: 'var(--color-text-sub)' }}>{s.correo}</p>}
        </div>
        <span className="rounded-full px-2.5 py-0.5 text-xs font-bold"
          style={s.tiendas.length
            ? { background: 'var(--est-ok-suave)', color: 'var(--est-ok)' }
            : { background: 'var(--est-error-suave)', color: 'var(--est-error)' }}>
          {s.tiendas.length ? `${s.tiendas.length} ${s.tiendas.length === 1 ? 'tienda' : 'tiendas'}` : 'Sin tiendas: no puede pedir'}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {s.tiendas.map(t => (
          <span key={t.codigo} className="inline-flex items-center gap-1.5 rounded-full py-0.5 pl-2.5 pr-1 text-sm font-semibold" style={{ background: 'var(--color-bg-2)' }}>
            {t.codigo} · {t.nombre}
            <button type="button" disabled={ocupado} aria-label={`Quitar ${t.nombre} a ${s.nombre}`}
              onClick={() => void hacer(() => quitarTienda(s.id, t.codigo))}
              className="h-6 w-6 rounded-full text-xs disabled:opacity-40" style={{ background: 'var(--color-card)', color: 'var(--est-error)' }}>✕</button>
          </span>
        ))}
        <button type="button" onClick={() => setEligiendo(e => !e)} aria-expanded={eligiendo}
          className="min-h-[32px] rounded-full px-3 text-sm font-semibold" style={{ border: '1px dashed var(--uni-pallet)', color: 'var(--uni-pallet)' }}>
          + Asignar tienda
        </button>
      </div>
      {eligiendo && (
        <div className="space-y-2 rounded-lg p-3" style={{ background: 'var(--uni-pallet-suave)' }}>
          <input aria-label={`Buscar tienda para ${s.nombre}`} value={texto} onChange={e => setTexto(e.target.value)} autoFocus
            placeholder="Nombre o código, ej.: LP" className="min-h-[40px] w-full rounded-lg px-3" style={estiloCampo} />
          <div className="flex flex-wrap gap-1.5">
            {opciones.map(t => (
              <button key={t.codigo} type="button" disabled={ocupado} onClick={() => void hacer(() => asignarTienda(s.id, t.codigo))}
                className="min-h-[34px] rounded-lg px-2.5 text-sm font-semibold disabled:opacity-40"
                style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}>
                {t.codigo} · {t.nombre}
              </button>
            ))}
            {opciones.length === 0 && <p className="text-sm">No hay tiendas con ese nombre o código.</p>}
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm" style={{ color: 'var(--est-error)' }}>{error}</p>}
    </li>
  );
}
