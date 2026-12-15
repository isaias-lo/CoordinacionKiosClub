'use client';

// La ayuda «¿Cómo funciona?» de cada pantalla de Mantención (mockup aprobado el 09/12/2026, tablero 9).
// Los textos y las reglas viven en `utils/ayuda.ts`; acá solo se dibujan y se recuerda si se cerró.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import {
  AYUDA, AYUDA_CERRADA, ayudaAbierta, claveAyuda, recorrido, type PantallaAyuda,
} from './utils/ayuda';

/**
 * Si la ayuda de `pantalla` está abierta, y cómo abrirla o cerrarla.
 *
 * `abierta` es `null` mientras no se sabe (sesión cargando, o antes de leer el dispositivo): así no
 * aparece un instante para desaparecer enseguida. El estado se guarda junto con la pantalla y la
 * persona a la que pertenece; al cambiar de pestaña no se arrastra el de la anterior.
 *
 * Nunca lanza: sin `localStorage` (modo privado, permisos) la ayuda arranca abierta cada vez, que
 * es lo seguro.
 */
export function useAyuda(pantalla: PantallaAyuda | null) {
  const { user, loading } = useAuth();
  const usuario = user?.id ?? null;
  const [estado, setEstado] = useState<{ clave: string; abierta: boolean } | null>(null);
  const clave = pantalla && !loading ? claveAyuda(usuario, pantalla) : null;

  useEffect(() => {
    if (!clave) return;
    let guardado: string | null = null;
    try { guardado = window.localStorage.getItem(clave); } catch { /* sin almacenamiento */ }
    setEstado({ clave, abierta: ayudaAbierta(guardado) });
  }, [clave]);

  const abierta = clave && estado?.clave === clave ? estado.abierta : null;

  /** Volver a verla es de esta vez: no borra el «Entendido» guardado. */
  const abrir = useCallback(() => {
    if (clave) setEstado({ clave, abierta: true });
  }, [clave]);

  const cerrar = useCallback(() => {
    if (!clave) return;
    setEstado({ clave, abierta: false });
    try { window.localStorage.setItem(clave, AYUDA_CERRADA); } catch { /* sin almacenamiento */ }
  }, [clave]);

  return { abierta, abrir, cerrar };
}

/**
 * El botón del encabezado oscuro, para volver a ver la ayuda después de «Entendido».
 *
 * `compacto`: en el celular queda solo el «?» redondo. Es para el panel de Jesús, cuyo encabezado
 * ya lleva otro botón y partía el subtítulo en dos líneas (tablero 12, 10/12/2026). En las
 * pantallas de la tienda el texto sigue visible: ahí es lo que hace que se encuentre.
 */
export function BotonComoFunciona({ onClick, compacto }: { onClick: () => void; compacto?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={compacto ? '¿Cómo funciona?' : undefined}
      className={`flex min-h-[40px] shrink-0 items-center gap-2 rounded-full text-sm font-semibold ${compacto ? 'min-w-[40px] justify-center px-0 sm:px-3' : 'px-3'}`}
      style={{ background: 'rgba(255,255,255,0.10)', color: '#fff', border: '1px solid rgba(255,255,255,0.35)' }}>
      <span aria-hidden="true"
        className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-full text-xs font-bold"
        style={{ background: '#fff', color: '#17212B' }}>?</span>
      <span className={compacto ? 'hidden sm:inline' : undefined}>¿Cómo funciona?</span>
    </button>
  );
}

/** El recuadro con los tres pasos de la pantalla, «Entendido» y el recorrido completo. */
export function CuadroAyuda({ pantalla, alEntender }: { pantalla: PantallaAyuda; alEntender: () => void }) {
  const a = AYUDA[pantalla];
  const [verRecorrido, setVerRecorrido] = useState(false);

  return (
    <section aria-label={`Cómo funciona ${a.titulo}`} className="space-y-3 rounded-xl px-4 py-3"
      style={{ background: 'var(--uni-pallet-suave)', border: '1px solid var(--uni-pallet)', color: 'var(--color-text)' }}>
      <div className="flex items-center gap-2">
        <span aria-hidden="true"
          className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[13px] font-bold"
          style={{ background: 'var(--uni-pallet)', color: 'var(--color-bg)' }}>?</span>
        <h2 className="text-[15px] font-bold">Cómo funciona «{a.titulo}»</h2>
      </div>
      <ol className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        {a.pasos.map((p, i) => (
          <li key={i} className="flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-sm"
            style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}>
            <span aria-hidden="true"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold"
              style={{ background: 'var(--color-text)', color: 'var(--color-bg)' }}>{i + 1}</span>
            <span>{p}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={alEntender}
          className="min-h-[40px] rounded-lg px-4 text-sm font-bold"
          style={{ background: 'var(--uni-pallet)', color: 'var(--color-bg)' }}>
          Entendido
        </button>
        <button type="button" onClick={() => setVerRecorrido(true)}
          className="min-h-[40px] px-2 text-left text-sm font-semibold underline"
          style={{ color: 'var(--uni-pallet)' }}>
          Ver el recorrido completo de una solicitud
        </button>
      </div>
      {verRecorrido && <Recorrido pantalla={pantalla} alCerrar={() => setVerRecorrido(false)} />}
    </section>
  );
}

/** El camino de una solicitud, de la tienda al cierre, con «Estás aquí» en la pantalla actual. */
function Recorrido({ pantalla, alCerrar }: { pantalla: PantallaAyuda; alCerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Sin cierre en la limpieza, igual que el visor de fotos: en modo estricto el efecto corre dos
  // veces y el `close` dispararía `alCerrar` apenas abierto.
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const etapas = recorrido(pantalla);

  return (
    <dialog ref={ref} onClose={alCerrar} aria-label="El recorrido de una solicitud"
      className="m-auto w-[min(860px,94vw)] max-w-none rounded-xl p-0 backdrop:bg-black/60"
      style={{ background: 'var(--color-card)', color: 'var(--color-text)' }}>
      <div className="space-y-3 px-4 py-4 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-bold">El recorrido de una solicitud</h2>
          <button type="button" onClick={() => ref.current?.close()}
            className="min-h-[40px] shrink-0 rounded-lg px-3.5 text-sm font-semibold"
            style={{ background: 'var(--color-bg-2)', border: '1px solid var(--color-border)' }}>
            Cerrar
          </button>
        </div>
        <ol className="space-y-2">
          {etapas.map((e, i) => {
            const marcada = e.aqui || e.ramaAqui !== null;
            return (
              <li key={e.n} className="flex items-stretch gap-3">
                <div className="flex w-[34px] shrink-0 flex-col items-center">
                  <span className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-full text-sm font-bold"
                    style={marcada
                      ? { background: 'var(--uni-pallet)', color: 'var(--color-bg)' }
                      : e.fase2
                        ? { background: 'var(--color-bg-3)', color: 'var(--color-text-sub)' }
                        : { background: 'var(--color-text)', color: 'var(--color-bg)' }}>
                    {e.n}
                  </span>
                  {i < etapas.length - 1 && (
                    <span aria-hidden="true" className="mt-1 w-0.5 flex-1" style={{ background: 'var(--color-border)' }} />
                  )}
                </div>
                <div className="mb-1 min-w-0 flex-1 rounded-lg px-3 py-2.5"
                  style={e.aqui
                    ? { background: 'var(--uni-pallet-suave)', border: '2px solid var(--uni-pallet)' }
                    : { background: 'var(--color-card)', border: `1px ${e.fase2 ? 'dashed' : 'solid'} var(--color-border)` }}>
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{e.titulo}</strong>
                    <span className="text-xs" style={{ color: 'var(--color-text-sub)' }}>{e.quien}</span>
                    {e.aqui && <MarcaAqui />}
                    {e.fase2 && (
                      <span className="rounded-full px-2 py-0.5 text-xs font-semibold"
                        style={{ border: '1px dashed var(--color-text-sub)', color: 'var(--color-text-sub)' }}>
                        Fase 2
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm" style={{ color: 'var(--color-text-sub)' }}>{e.texto}</p>
                  {e.ramas && (
                    <div className="mt-2 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
                      <Rama titulo="En espera" aqui={e.ramaAqui === 'espera'} fondo="var(--est-aviso-suave)" borde="var(--est-aviso)">
                        compra, aprobación, proveedor, permiso o material. No suma a las alertas.
                      </Rama>
                      <Rama titulo="Taller" aqui={e.ramaAqui === 'taller'} fondo="var(--est-ok-suave)" borde="var(--est-ok)">
                        ranurados y pallets: se fabrican; a regiones se envían.
                      </Rama>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <p className="rounded-lg px-3 py-2 text-sm"
          style={{ background: 'var(--color-bg-2)', border: '1px solid var(--color-border)', color: 'var(--color-text-sub)' }}>
          Cada cambio se copia solo a la hoja de Google «Mantención KiosClub — Registro». La tienda ve el estado en «Mis solicitudes».
        </p>
      </div>
    </dialog>
  );
}

function MarcaAqui() {
  return (
    <span className="rounded-full px-2 py-0.5 text-xs font-bold"
      style={{ background: 'var(--uni-pallet)', color: 'var(--color-bg)' }}>
      Estás aquí
    </span>
  );
}

function Rama(
  { titulo, aqui, fondo, borde, children }:
  { titulo: string; aqui: boolean; fondo: string; borde: string; children: React.ReactNode },
) {
  return (
    <div className="rounded-lg px-2.5 py-2 text-sm"
      style={aqui
        ? { background: 'var(--uni-pallet-suave)', border: '2px solid var(--uni-pallet)' }
        : { background: fondo, border: `1px solid ${borde}` }}>
      <strong>{titulo}</strong> · {children}
      {aqui && <> <MarcaAqui /></>}
    </div>
  );
}
