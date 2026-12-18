'use client';

// Las piezas de la tienda abierta en Bodega, compartidas por Nacional y RM/Costa.
//
// ── POR QUÉ ASÍ ────────────────────────────────────────────────────────────────────────────────
//
// Antes cada unidad era una tarjeta de formulario completa, en dos columnas de ~160 px en el
// teléfono: las pesadas y las por pesar al mismo volumen, todo a 10-11 px. La pantalla contestaba
// "¿cómo registro?" antes de "¿qué me falta?".
//
// Ahora la tienda se lee de arriba abajo:
//   1. La cabecera: cuánto lleva («5 de 8 pesados») y, por tipo, «P 4/5 · B 1/3».
//   2. AHORA: UNA tarjeta abierta, grande — la que se está pesando.
//   3. FALTAN: el resto por pesar, como fichas. Tocar una la abre; escanear también.
//   4. PESADOS: una línea por unidad. El ✎ despliega editar, duplicar, sumar, unificar y borrar.
//
// Agregar una unidad a mano (+ Pallet, + Bulto, …, + Web / retiro) vive en el «+» de la cabecera,
// junto al ⋯. Antes eran dos filas de seis botones al final de la tienda, que en una tienda larga
// quedaban a varios desplazamientos y se confundían con el contenido.
//
// Nacional y RM/Costa usan estas mismas piezas: si cambian, cambian juntas.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal, Pencil, ChevronLeft, ChevronRight, ChevronDown, Lock, Plus, Layers, PackagePlus, Truck } from 'lucide-react';
import { textoUnificado } from './unifyPallets';
import { firmaPieza, lineaJuntado, pesoDePiezas, textoPieza, textoSumados, verboPieza, type Juntado } from './juntados';
import { ESTILO_UNIDAD, LETRA_UNIDAD, esCambioDeUnidad, type AvanceTienda, type ClaseUnidad } from './unidadVisual';
import { ChipTope } from './ChipTope';

/** «P1», «B3»: la etiqueta de la unidad, en el color de su tipo. */
export function EtiquetaUnidad({ clase, children, grande }: { clase: ClaseUnidad; children: ReactNode; grande?: boolean }) {
  const e = ESTILO_UNIDAD[clase];
  return (
    <span className={`inline-flex items-center justify-center rounded-md px-2 font-barlow-condensed font-extrabold leading-none flex-shrink-0 ${grande ? 'text-titulo h-8' : 'text-cuerpo h-7'} ${e.texto} ${e.suave}`}>
      {children}
    </span>
  );
}

/** «P 4/5 · B 1/3». Lo pesado en grande; el total en gris, porque es contexto. */
export function ConteoPorTipo({ avance }: { avance: AvanceTienda }) {
  return (
    <span className="inline-flex items-center gap-3 whitespace-nowrap">
      {avance.porTipo.map(t => (
        <span key={t.clase} className="inline-flex items-baseline gap-1">
          <span className={`self-center rounded px-1.5 font-barlow-condensed font-extrabold text-rotulo leading-[18px] ${ESTILO_UNIDAD[t.clase].texto} ${ESTILO_UNIDAD[t.clase].suave}`}>
            {LETRA_UNIDAD[t.clase]}
          </span>
          <span className="font-barlow-condensed font-extrabold text-cuerpo text-text tabular-nums">{t.pesadas}</span>
          <span className="text-apoyo text-text-sub tabular-nums">/{t.total}</span>
        </span>
      ))}
    </span>
  );
}

export function BarraAvance({ pesadas, total }: { pesadas: number; total: number }) {
  const pct = total > 0 ? Math.round((pesadas / total) * 100) : 0;
  return (
    <div className="h-2 rounded-full bg-bg-3 overflow-hidden flex-1 min-w-[60px]" role="progressbar"
      aria-valuemin={0} aria-valuemax={total} aria-valuenow={pesadas} aria-label={`${pesadas} de ${total} pesados`}>
      <div className="h-full bg-est-ok rounded-full transition-[width] duration-300" style={{ width: `${pct}%` }} />
    </div>
  );
}

export interface OpcionAgregar {
  /** «Pallet», «Bulto», «Cont.», «Choc.», «Adquisición», «Web / retiro». */
  texto: string;
  /** El color sale del tipo; las que no se pesan van en gris. */
  clase: ClaseUnidad;
  /** Una línea debajo, para las que no son obvias («no se pesa»). */
  detalle?: string;
  onClick: () => void;
}

/**
 * El «+» de la cabecera: abre las unidades que se pueden agregar a mano. Primero las que se pesan
 * (en el color de su tipo), después las que no (adquisición y web/retiro, en gris).
 */
export function MenuAgregar({ opciones, bloqueado }: { opciones: OpcionAgregar[]; bloqueado?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', esc); };
  }, [abierto]);
  useEffect(() => { if (bloqueado) setAbierto(false); }, [bloqueado]);

  const pesables = opciones.filter(o => o.clase !== 'agregado');
  const otras = opciones.filter(o => o.clase === 'agregado');
  const boton = (o: OpcionAgregar) => {
    const e = ESTILO_UNIDAD[o.clase];
    return (
      <button key={o.texto} type="button" onClick={() => { setAbierto(false); o.onClick(); }}
        className={`min-h-[48px] rounded-btn border-[1.5px] px-2 py-1.5 flex flex-col items-start justify-center text-left cursor-pointer active:opacity-80 ${e.borde} ${e.suave}`}>
        <span className={`flex items-center gap-1 text-cuerpo font-bold ${e.texto}`}>
          <Plus size={16} aria-hidden="true" />{o.texto}
        </span>
        {o.detalle && <span className="text-rotulo text-text-sub">{o.detalle}</span>}
      </button>
    );
  };
  return (
    <div ref={caja} className="relative touch-auto flex-shrink-0">
      <button type="button" onClick={() => setAbierto(a => !a)} disabled={bloqueado}
        aria-expanded={abierto} aria-label="Agregar a esta tienda"
        title={bloqueado ? 'Tienda terminada: reábrela para agregar' : 'Agregar pallet, bulto, contenedor, chocolate…'}
        className="w-[44px] h-[44px] flex items-center justify-center rounded-btn bg-navy text-white active:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed">
        <Plus size={22} aria-hidden="true" />
      </button>
      {abierto && (
        <div className="absolute right-0 top-12 z-30 w-72 max-w-[calc(100vw-2rem)] bg-card border border-border rounded-card shadow-card2 p-2 flex flex-col gap-2">
          <span className="px-1 text-rotulo font-bold uppercase text-text-sub">Agregar</span>
          <div className="grid grid-cols-2 gap-1.5">{pesables.map(boton)}</div>
          {otras.length > 0 && (
            <>
              <span className="px-1 text-rotulo font-bold uppercase text-text-sub">Sin pesar</span>
              <div className="grid grid-cols-2 gap-1.5">{otras.map(boton)}</div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * La cabecera de la tienda abierta.
 *
 * Clara, no navy: el navy queda para la barra de la app y las acciones. Registrar y Marcar
 * terminada viven en el menú ⋯ para que no compitan con el pesaje; "Marcar terminada" vuelve a
 * aparecer grande al pie cuando ya no falta nada (eso lo decide la pantalla).
 */
/**
 * El color de una tienda «por cerrar» (todo pesado, sin marcar): la cabecera y el fondo de la tienda
 * entera se tiñen, en vez de un botón grande (Isaias, 18 dic: «que toda la carta agarre otro color»).
 * Un solo lugar para cambiarlo: la lista, la tienda y la mejora de categorías lo leen de acá.
 */
export type TonoTienda = 'aviso' | 'ok';
export const TONO_POR_CERRAR: TonoTienda = 'aviso';
export const CLASES_TONO: Record<TonoTienda, { fondo: string; borde: string; texto: string }> = {
  aviso: { fondo: 'bg-est-aviso-suave', borde: 'border-est-aviso', texto: 'text-est-aviso' },
  ok:    { fondo: 'bg-est-ok-suave',    borde: 'border-est-ok',    texto: 'text-est-ok' },
};

export function CabeceraTienda({ tono, nombre, subtitulo, avance, faltan, indicador, piso, tope, estado, acciones, agregar, onVolver, arrastre }: {
  /** Tiñe la cabecera (tienda «por cerrar»). Ver `TONO_POR_CERRAR`. */
  tono?: TonoTienda;
  nombre: string;
  subtitulo: string;
  avance: AvanceTienda;
  /** «Faltan 2 CH», en palabras (`textoFaltan`). Si viene, reemplaza el «P 3/3 · CH 0/2»: la
   *  cabecera tenía tres avances para lo mismo (barra, «3 de 5 pesados» y el conteo por tipo). */
  faltan?: string | null;
  /** El indicador del canal en vivo, o lo que la pantalla quiera junto al nombre. */
  indicador?: ReactNode;
  /** Piso ocupado (pallets + contenedores) y tope de la tienda. Acá es donde se está pesando:
   *  el quinto pallet aparece en esta pantalla, no en la lista. Ver `ChipTope`. */
  piso?: number;
  tope?: number | null;
  /** Una ficha de estado visible sin abrir el menú (p. ej. «✓ Terminada»). */
  estado?: ReactNode;
  /** Lo que va dentro del menú ⋯. */
  acciones?: ReactNode;
  /** Las unidades que se pueden agregar a mano: van en el «+», a la izquierda del ⋯. */
  agregar?: { opciones: OpcionAgregar[]; bloqueado?: boolean };
  onVolver?: () => void;
  /** En el teléfono, la cabecera es el asa para arrastrar la hoja hacia abajo. */
  arrastre?: { onTouchStart: (e: React.TouchEvent) => void; onTouchMove: (e: React.TouchEvent) => void; onTouchEnd: () => void };
}) {
  const [menu, setMenu] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  // Al abrir una tienda desde la lista, el foco pasa a su nombre: con teclado o lector de pantalla
  // el foco se quedaba en la lista y había que adivinar dónde había aparecido la tienda (análisis
  // del 22/10/2026). Solo si venía de la lista o de ningún lado: si el lector ya puso el cursor en
  // Peso (`enfocarPeso`), no se lo quita.
  useEffect(() => {
    const a = document.activeElement;
    const desdeLista = !a || a === document.body || !!a.closest('[data-tienda-lista]');
    const h = titulo.current;
    if (desdeLista && h && h.getClientRects().length > 0) h.focus({ preventScroll: true });
  }, [nombre]);
  useEffect(() => {
    if (!menu) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [menu]);

  return (
    <div className={`${tono ? `${CLASES_TONO[tono].fondo} ${CLASES_TONO[tono].borde}` : 'bg-card border-border'} border-b px-3.5 pt-2 pb-3 flex flex-col gap-2 flex-shrink-0 ${arrastre ? 'touch-none select-none' : ''}`}
      {...arrastre}>
      {arrastre && <span className="w-10 h-1.5 rounded-full bg-border-2 self-center" aria-hidden="true" />}
      <div className="flex items-start gap-2">
        {onVolver && (
          <button type="button" onClick={onVolver} aria-label="Volver a la lista"
            className="touch-auto w-[44px] h-[44px] -ml-1 flex items-center justify-center rounded-btn text-text-2 bg-bg-2 active:bg-bg-3 flex-shrink-0">
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 ref={titulo} tabIndex={-1} className="font-barlow-condensed text-titulo font-extrabold text-text truncate m-0 focus:outline-none">{nombre}</h2>
            <ChipTope piso={piso ?? 0} tope={tope} grande />
            {indicador}
          </div>
          <div className="font-mono text-apoyo text-text-sub truncate">{subtitulo}</div>
        </div>
        {estado}
        {agregar && agregar.opciones.length > 0 && <MenuAgregar {...agregar} />}
        {acciones && (
          <div ref={caja} className="relative touch-auto flex-shrink-0">
            <button type="button" onClick={() => setMenu(m => !m)} aria-expanded={menu} aria-label="Acciones de la tienda"
              className="w-[44px] h-[44px] flex items-center justify-center rounded-btn text-text-2 bg-bg-2 active:bg-bg-3">
              <MoreHorizontal size={22} aria-hidden="true" />
            </button>
            {menu && (
              // El clic en una acción cierra el menú; cada acción hace su propia confirmación.
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
              <div onClick={() => setMenu(false)}
                className="absolute right-0 top-12 z-30 w-64 bg-card border border-border rounded-card shadow-card2 p-2 flex flex-col gap-1.5">
                {acciones}
              </div>
            )}
          </div>
        )}
      </div>
      {avance.total > 0 && (
        <div className="flex items-center gap-3 flex-wrap">
          <BarraAvance pesadas={avance.pesadas} total={avance.total} />
          <span className="text-apoyo font-semibold text-text-sub whitespace-nowrap tabular-nums">
            <b className="text-text">{avance.pesadas} de {avance.total}</b> pesados{faltan ? <> · <span className="text-navy font-bold">{faltan.replace(/^F/, 'f')}</span></> : null}
          </span>
          {faltan === undefined && <ConteoPorTipo avance={avance} />}
        </div>
      )}
    </div>
  );
}

/**
 * Encima de una tienda que ya va en un camión cerrado: lo que se pese ahora no sube a ese camión
 * solo. Isaias, 05/11/2026. Ver `cargaEnCamion.ts`.
 */
export function AvisoCamionCargado({ patente, hora }: { patente: string; hora?: string }) {
  return (
    <div role="status" className="mx-1 mt-1 mb-2 rounded-card border-2 border-est-cargado bg-est-cargado-suave px-3 py-2.5 flex items-center gap-3">
      <Truck size={22} aria-hidden="true" className="flex-shrink-0 text-est-cargado" />
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="font-barlow-condensed text-cuerpo font-extrabold uppercase text-est-cargado">
          Cargada en {patente}{hora ? ` · ${hora}` : ''}
        </span>
        <span className="text-apoyo text-text">El camión ya se cerró. Si pesas algo más, avisa a quien despacha.</span>
      </div>
    </div>
  );
}

/**
 * Encima de una tienda terminada, que no se puede editar. Si Picking imprimió algo DESPUÉS de
 * terminarla, el aviso pasa a ámbar y ofrece reabrirla ahí mismo: la unidad nueva está adentro,
 * bloqueada, y sin reabrir no hay cómo pesarla.
 */
export function AvisoTiendaTerminada({ nuevas = 0, onReabrir }: { nuevas?: number; onReabrir?: () => void }) {
  if (nuevas > 0) {
    return (
      <div role="alert" className="mx-1 mt-1 mb-2 rounded-card border border-est-aviso bg-est-aviso-suave px-3 py-2.5 flex items-center gap-3">
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="font-barlow-condensed text-cuerpo font-extrabold uppercase text-est-aviso">
            {nuevas} {nuevas === 1 ? 'unidad nueva' : 'unidades nuevas'} de Picking
          </span>
          <span className="text-apoyo text-text">Llegó después de marcarla terminada. Reábrela para pesarla.</span>
        </div>
        {onReabrir && (
          <button type="button" onClick={onReabrir}
            className="flex-shrink-0 min-h-[44px] px-3 rounded-btn bg-est-aviso text-white text-apoyo font-bold cursor-pointer active:opacity-80">
            Reabrir
          </button>
        )}
      </div>
    );
  }
  return (
    <div role="status" className="mx-1 mt-1 mb-2 rounded-card border border-est-ok bg-est-ok-suave px-3 py-2.5 flex flex-col gap-0.5">
      <span className="font-barlow-condensed text-cuerpo font-extrabold uppercase text-est-ok">✓ Tienda terminada</span>
      <span className="text-apoyo text-text">No se puede editar. Para cambiar algo, reábrela desde el menú ⋯.</span>
    </div>
  );
}

/**
 * Arriba de la tienda cuando ya no le falta nada y nadie la marcó: «Todo pesado» y el botón grande
 * para marcarla lista (17 dic). Antes el único camino era el menú ⋯, y FLORIDA con 5 de 5 pesados
 * se quedaba «en curso». La marca sigue siendo de Bodega: el botón pide confirmación como siempre.
 */
export function TarjetaTodoPesado({ pesadas, kg, detalle, children, tono = TONO_POR_CERRAR }: {
  pesadas: number; kg: number; tono?: TonoTienda;
  /** Lo que va entre el título y el botón. Por defecto, la explicación de la marca manual. Queda
   *  abierto para enchufar otra lectura (p. ej. las categorías de Odoo) sin rehacer la tarjeta. */
  detalle?: ReactNode;
  children: ReactNode;
}) {
  return (
    // Sin marco propio: el fondo teñido ya es de la tienda entera. Es una línea, no un cartel.
    <div role="status" className="mx-1 mt-0.5 mb-3 flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`font-barlow-condensed text-titulo font-extrabold ${CLASES_TONO[tono].texto}`}>Todo pesado</span>
        <span className="text-apoyo text-text tabular-nums">
          <b>{pesadas} de {pesadas}</b> · {kg.toLocaleString('es-CL', { maximumFractionDigits: 1 })} kg
        </span>
      </div>
      {detalle ?? (
        <p className="m-0 text-apoyo text-text leading-snug">
          Si Picking ya no imprime nada más, márcala lista. Si llega algo nuevo, vuelve sola a «pesando».
        </p>
      )}
      {children}
    </div>
  );
}

/**
 * Al pie de una tienda que ya no tiene nada por pesar: la próxima de hoy a la que le falta algo,
 * con lo que le falta. Un toque y se abre. Ver `siguienteConFaltantes`.
 */
export function BotonSiguienteTienda({ nombre, faltan, onClick }: { nombre: string; faltan: string; onClick: () => void }) {
  return (
    <div className="flex flex-col gap-1 mb-3">
      <span className="text-rotulo text-text-sub px-1">Siguiente que le falta algo</span>
      <button type="button" onClick={onClick}
        className="w-full min-h-[52px] flex items-center justify-between gap-2 px-4 rounded-card bg-navy text-white border-none cursor-pointer active:opacity-90">
        <span className="font-barlow-condensed text-titulo font-bold truncate">{nombre} · {faltan.replace(/^F/, 'f')}</span>
        <ChevronRight size={20} aria-hidden="true" className="flex-shrink-0" />
      </button>
    </div>
  );
}

/** «AHORA», «FALTAN 3», «PESADOS 5 · 4.210 kg». */
export function RotuloSeccion({ children, derecha }: { children: ReactNode; derecha?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2 px-1 pt-3 pb-1.5">
      <span className="font-barlow-condensed text-rotulo font-bold uppercase text-text-sub">{children}</span>
      {derecha && <span className="text-rotulo font-semibold text-text-sub tabular-nums">{derecha}</span>}
    </div>
  );
}

/**
 * Tienda sin ninguna unidad: Picking todavía no armó nada para ella. Antes el cuerpo quedaba en
 * blanco bajo el cruce y no se sabía si estaba cargando, si falló o si de verdad no había nada.
 */
export function TiendaSinUnidades() {
  return (
    <div className="mx-1 mt-3 rounded-xl border border-dashed border-border px-4 py-6 text-center">
      <div className="font-bold text-text">Esta tienda no tiene unidades de Picking</div>
      <div className="mt-1 text-apoyo text-text-sub">Escanea una etiqueta o agrega una unidad con el botón +.</div>
    </div>
  );
}

/** El nombre del tipo, para el rótulo «Ahora · Bulto B2». */
export const NOMBRE_CLASE: Record<ClaseUnidad, string> = {
  pallet: 'Pallet', bulto: 'Bulto', contenedor: 'Contenedor', chocolate: 'Chocolate', agregado: 'Agregado',
};

/**
 * La sección «Ahora» con su tarjeta, y el efecto al CAMBIAR de unidad (Isaias, 20/10/2026: «al
 * estar en una tienda y en un pallet, que haga un efecto al cambiar de pallet, bulto o chocolate;
 * hoy suele ser confuso»).
 *
 * Por qué confundía: las tarjetas de pallet, bulto y chocolate tienen el mismo formulario y el
 * mismo lugar. Guardar y seguir, tocar una ficha o escanear otra etiqueta reemplazaba la tarjeta en
 * el acto, sin movimiento: solo cambiaban «P1» por «B1» y el color del borde. Con la vista en la
 * balanza, no se notaba que ya era otra unidad.
 *
 * Ahora:
 *   · El rótulo dice qué es, en su color y siempre: «Ahora · Bulto B2».
 *   · Al cambiar, la tarjeta entra deslizándose con un destello del color del tipo, y un cartel
 *     grande «BULTO B2» aparece encima y se desvanece. No hay temporizador: es una animación CSS
 *     que corre una vez cada vez que cambia `id` (`.unidad-cambia` en index.css).
 *   · Al abrir la tienda (la primera tarjeta) no hay efecto: no hubo cambio.
 */
export function AhoraUnidad({ id, clase, etiqueta, children }: {
  id: string;
  clase: ClaseUnidad;
  etiqueta: string;
  children: ReactNode;
}) {
  // Lo del render anterior, guardado en estado y ajustado durante el render (patrón de React para
  // "derivar de la vez anterior"): así la animación sale en el mismo cuadro que la tarjeta nueva.
  const [vista, setVista] = useState<{ id: string; cambio: boolean }>({ id, cambio: false });
  let cambio = vista.cambio;
  if (vista.id !== id) {
    cambio = esCambioDeUnidad(vista.id, id);
    setVista({ id, cambio });
  }
  const nombre = `${NOMBRE_CLASE[clase]} ${etiqueta}`;
  return (
    <>
      <div className="flex items-baseline gap-1.5 px-1 pt-3 pb-1.5 font-barlow-condensed text-rotulo font-bold uppercase">
        <span className="text-text-sub">Ahora</span>
        <span className="text-text-sub" aria-hidden="true">·</span>
        <span className={ESTILO_UNIDAD[clase].texto} aria-live="polite">{nombre}</span>
      </div>
      <div key={id} data-clase={clase} className={cambio ? 'relative unidad-cambia' : 'relative'}>
        {cambio && (
          <div aria-hidden="true" className="unidad-cambia-cartel font-barlow-condensed text-titulo font-extrabold uppercase">
            {nombre}
          </div>
        )}
        {children}
      </div>
    </>
  );
}

/** La tarjeta que se está pesando. Los atributos `data-*` los usa el lector (useLectorBodega). */
export function TarjetaActiva({ clase, slotId, resaltada, children }: {
  clase: ClaseUnidad;
  slotId?: number;
  resaltada?: boolean;
  children: ReactNode;
}) {
  return (
    <div id={slotId != null ? `pallet-card-${slotId}` : undefined}
      data-tarjeta-bodega="" data-slot={slotId ?? undefined}
      className={`relative bg-card rounded-kios border-2 p-3 flex flex-col gap-2.5 shadow-kios ${ESTILO_UNIDAD[clase].borde} ${resaltada ? 'tarjeta-escaneada' : ''}`}>
      {children}
    </div>
  );
}

/**
 * «UNIFICADO · 2 en 1», en morado lleno: la unidad juntó dos o más (Isaias, 20/10/2026: que el
 * pallet unificado sea notable, desde lejos, sin tener que leer la etiqueta). Nada si no se unificó.
 */
export function ChipUnificado({ unidos, grande }: { unidos?: number | null; grande?: boolean }) {
  const texto = textoUnificado(unidos);
  if (!texto) return null;
  return (
    <span className={`chip-unificado inline-flex items-center gap-1 rounded-full font-barlow-condensed font-extrabold uppercase leading-none flex-shrink-0 ${grande ? 'text-cuerpo px-3 h-8' : 'text-rotulo px-2.5 h-7'}`}>
      <Layers size={grande ? 16 : 14} aria-hidden="true" /> {texto}
    </span>
  );
}

/**
 * «+2 CH», en café lleno: lo que se le sumó a un pallet. Sin esto, sumar un chocolate solo cambiaba
 * el peso y el CH desaparecía de la lista sin dejar rastro (análisis del 22/10/2026). Nada si no se
 * le sumó nada. Ver `textoSumados`.
 */
export function ChipSumados({ juntado, grande }: { juntado?: Juntado | null; grande?: boolean }) {
  const texto = textoSumados(juntado);
  if (!texto) return null;
  return (
    <span className={`chip-sumado inline-flex items-center gap-1 rounded-full font-barlow-condensed font-extrabold uppercase leading-none flex-shrink-0 ${grande ? 'text-cuerpo px-3 h-8' : 'text-rotulo px-2.5 h-7'}`}>
      <PackagePlus size={grande ? 16 : 14} aria-hidden="true" /> {texto}
    </span>
  );
}

/**
 * «Se unió Comida + Aseo · se le sumaron 2 CH», en una línea propia. Nada si no hay qué contar.
 *
 * Con desglose (lo juntado desde el 05/11/2026), la línea se toca y despliega cada unidad que
 * quedó adentro: etiqueta, tipo, peso al juntarse, quién y a qué hora. Isaias pidió «saber la
 * información» de lo que se unió o se sumó a un pallet, no solo cuántos.
 */
export function DetalleJuntado({ juntado, className = '' }: { juntado?: Juntado | null; className?: string }) {
  const [abierto, setAbierto] = useState(false);
  const linea = lineaJuntado(juntado);
  if (!linea) return null;
  const piezas = juntado?.piezas ?? [];
  if (piezas.length < 2) return <div className={`text-apoyo font-semibold text-text-2 ${className}`}>{linea}</div>;
  return (
    <div className={className}>
      <button type="button" onClick={() => setAbierto(a => !a)} aria-expanded={abierto}
        className="min-h-[44px] -my-2 flex items-center gap-1 text-left text-apoyo font-semibold text-text-2 cursor-pointer">
        <span>{linea}</span>
        <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-text font-bold underline underline-offset-2">
          · Desglose <ChevronDown size={14} aria-hidden="true" className={abierto ? 'rotate-180' : ''} />
        </span>
      </button>
      {abierto && (
        <ol className="mt-1 mb-1 rounded-btn border border-border bg-bg-2/60 divide-y divide-border">
          {piezas.map((p, i) => {
            const firma = firmaPieza(p, verboPieza(p));
            return (
              <li key={`${p.etiqueta}-${i}`} className="px-2.5 py-1.5 text-apoyo">
                <span className="font-semibold text-text tabular-nums">{textoPieza(p)}</span>
                <span className="text-text-sub">
                  {i === 0 ? ' · base' : firma ? ` · ${firma}` : ''}
                  {p.conAnterior ? ' · ya traía cosas unidas antes' : ''}
                </span>
              </li>
            );
          })}
          <li className="px-2.5 py-1.5 text-apoyo text-text-sub tabular-nums">
            Suma de las partes: <span className="font-semibold text-text">{pesoDePiezas(piezas).toLocaleString('es-CL', { maximumFractionDigits: 1 })} kg</span>
          </li>
        </ol>
      )}
    </div>
  );
}

export interface FichaPendiente {
  id: string;
  clase: ClaseUnidad;
  etiqueta: string;
  slotId?: number;
  /** Tiene datos escritos sin guardar. */
  aMedias?: boolean;
}

/** Lo que falta pesar, fuera de la tarjeta abierta. Tocar una ficha la abre. */
export function ColaPendientes({ fichas, onElegir }: { fichas: FichaPendiente[]; onElegir: (id: string) => void }) {
  if (!fichas.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {fichas.map(f => (
        <button key={f.id} type="button" onClick={() => onElegir(f.id)}
          className="min-h-[44px] inline-flex items-center gap-2 pl-1.5 pr-3 rounded-btn border-[1.5px] border-dashed border-border-2 bg-card active:bg-bg-2">
          <EtiquetaUnidad clase={f.clase}>{f.etiqueta}</EtiquetaUnidad>
          {f.slotId != null && <span className="font-mono text-apoyo text-text">#{f.slotId}</span>}
          {f.aMedias && <span className="text-rotulo font-bold uppercase text-est-aviso">a medias</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * Una unidad ya pesada, en una línea. El ✎ despliega sus acciones (`children`).
 *
 * Recién escaneada (`resaltada`) y con `campos`, se muestra como la tarjeta grande pero celeste y
 * bloqueada: se ve lo guardado, no se puede escribir, y Editar (que pide confirmar) es la salida.
 */
export function FilaPesada({ clase, etiqueta, slotId, resumen, detalle, aviso, resaltada, seleccion, campos, unidos, juntado, children }: {
  clase: ClaseUnidad;
  etiqueta: string;
  slotId?: number;
  /** «498 kg · 150 cm». */
  resumen: ReactNode;
  /** «Comida», «60×40 cm», quién lo armó. */
  detalle?: ReactNode;
  /** Ficha de aviso, p. ej. «sin pesar». */
  aviso?: ReactNode;
  resaltada?: boolean;
  /** La casilla de «sumar en masa», cuando aplica. */
  seleccion?: ReactNode;
  /** Lo guardado, campo por campo, para la vista grande. */
  campos?: { rotulo: string; valor: string }[];
  /** Unidades que se le unificaron: la fila se marca para verse de lejos. Ver `ChipUnificado`. */
  unidos?: number;
  /** Lo que se le juntó: el tipo de cada pallet unido y los B/CH sumados. Ver `DetalleJuntado`. */
  juntado?: Juntado;
  children?: ReactNode;
}) {
  const unificada = !!textoUnificado(unidos);
  const [abierta, setAbierta] = useState(false);
  if (resaltada && campos && campos.length > 0) {
    return (
      <div id={slotId != null ? `pallet-card-${slotId}` : undefined}
        className="relative tarjeta-escaneada bg-sky-500/10 border-2 border-sky-500 rounded-kios px-3 py-3 m-1 flex flex-col gap-2.5">
        <div className="flex items-center gap-2.5">
          {seleccion}
          <EtiquetaUnidad clase={clase} grande>{etiqueta}</EtiquetaUnidad>
          {slotId != null && <span className="font-mono text-apoyo text-text-sub">#{slotId}</span>}
          {aviso}
          <ChipUnificado unidos={unidos} />
          <ChipSumados juntado={juntado} />
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-sky-600 text-white px-2.5 py-1 text-rotulo font-bold uppercase">
            <Lock size={12} aria-hidden="true" /> Guardado
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {campos.map(c => (
            <div key={c.rotulo} className="rounded-btn border border-sky-500/40 bg-card/70 px-3 py-2">
              <div className="text-rotulo font-bold uppercase text-text-sub">{c.rotulo}</div>
              <div className="font-barlow-condensed text-cifra font-extrabold text-text tabular-nums leading-tight">{c.valor}</div>
            </div>
          ))}
        </div>
        <DetalleJuntado juntado={juntado} />
        {detalle && <div className="text-apoyo text-text-sub">{detalle}</div>}
        {children && <div className="flex flex-col gap-2">{children}</div>}
      </div>
    );
  }
  return (
    <div id={slotId != null ? `pallet-card-${slotId}` : undefined}
      className={`bg-card ${unificada ? 'fila-unificada' : ''} ${resaltada ? 'relative tarjeta-escaneada' : ''}`}>
      <div className="flex items-center gap-2.5 px-3 py-2 min-h-[52px]">
        {seleccion}
        <EtiquetaUnidad clase={clase}>{etiqueta}</EtiquetaUnidad>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-cuerpo font-semibold text-text tabular-nums">{resumen}</span>
            <ChipUnificado unidos={unidos} />
            <ChipSumados juntado={juntado} />
            {aviso}
          </div>
          <DetalleJuntado juntado={juntado} />
          {(detalle || slotId != null) && (
            <div className="text-apoyo text-text-sub truncate">
              {slotId != null && <span className="font-mono">#{slotId}</span>}
              {slotId != null && detalle ? ' · ' : ''}
              {detalle}
            </div>
          )}
        </div>
        {children && (
          <button type="button" onClick={() => setAbierta(a => !a)} aria-expanded={abierta}
            aria-label={`Acciones de ${etiqueta}`}
            className={`w-[44px] h-[44px] flex items-center justify-center rounded-btn flex-shrink-0 ${abierta ? 'bg-navy text-white' : 'bg-bg-2 text-text-2 active:bg-bg-3'}`}>
            <Pencil size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      {abierta && children && (
        <div className="px-3 pb-3 flex flex-col gap-2">{children}</div>
      )}
    </div>
  );
}

/** Botón de acción dentro de una fila desplegada o del menú ⋯. */
export function BotonAccion({ onClick, children, tono = 'normal', title, disabled }: {
  onClick: () => void;
  children: ReactNode;
  tono?: 'normal' | 'peligro' | 'principal';
  title?: string;
  disabled?: boolean;
}) {
  const cls = tono === 'peligro'
    ? 'text-est-error border-border bg-card'
    : tono === 'principal'
      ? 'text-white border-navy bg-navy'
      : 'text-text border-border bg-card';
  return (
    <button type="button" onClick={onClick} title={title} disabled={disabled}
      className={`min-h-[44px] px-3 rounded-btn border font-barlow-condensed text-cuerpo font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform disabled:opacity-40 ${cls}`}>
      {children}
    </button>
  );
}
