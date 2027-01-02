'use client';

// La lista de tiendas de Bodega, compartida por Nacional y RM/Costa.
//
// ── POR QUÉ ASÍ ────────────────────────────────────────────────────────────────────────────────
//
// Antes cada tienda era una baldosa de ~160 px en dos columnas: el código, el nombre cortado en
// dos líneas y una fila de insignias punteadas y llenas («2P 1P 4B»). «Buenaventura» y
// «Buenaventura II» se confundían, y para saber cuánto le faltaba a una tienda había que sumar
// insignias de cabeza.
//
// Ahora:
//   1. La barra del día, en una línea: «4/11 listas» y los tres estados con su conteo, que son
//      también los filtros. Las unidades del día van en el rótulo «Hoy».
//   3. «Hoy» en Mosaico (`BaldosaTienda`): anillo de avance con el código, nombre completo y un
//      renglón por tipo con lo pesado y lo que falta. «Todas» sigue en filas (`FilaTienda`). Las
//      dos reciben las mismas props.
//   4. El pie: «Resumen» y un menú ⋯ con lo demás.
//
// Retirar una tienda de hoy pasó al menú ⋯ («Editar tiendas de hoy»): la × en cada baldosa se
// tocaba sin querer. Agregar sigue a mano en «Todas», que es para eso.
//
// La lógica (estado, avance, filtros) vive en `listaTiendas.ts`, sin React.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal, Plus, Truck, X } from 'lucide-react';
import { ESTILO_UNIDAD, type AvanceTienda } from './unidadVisual';
import { BarraAvance, ConteoPorTipo } from './TiendaAbierta';
import { ChipTope } from './ChipTope';
import { estadoTope, textoTope } from './topeTienda';
import { PresenciaBadge } from './PresenciaBadge';
import { useDiasConPendientes, BotonArmado, AvisoDiasAnteriores } from './ElegirDiaBodega';
import { usePesadoSinRegistrar, AvisoPesadoSinRegistrar, PildoraRegistro, type BodegaRegistro } from './AvisoPesadoSinRegistrar';
import { StoreProgressBar } from './StoreProgressBar';
import type { ViendoInfo } from './usePresenciaTienda';
import { chipFila, textoUnidadesDelDia, TITULO_GRUPO, type EstadoLista, type Faltantes, type TonoChip } from './listaTiendas';
import { agregadosBaldosa, ariaBaldosa, avancePesado, lineasBaldosa, pctAnillo, pctOdoo, sinLineas, textoEnCero, textoFalta } from './baldosaTienda';
import { textoJuntadoTienda, type JuntadoTienda } from './juntados';
import { textoCamion, type CargaCamion } from './cargaEnCamion';

export const TONO_CHIP: Record<TonoChip, string> = {
  ok:      'text-est-ok bg-est-ok-suave',
  aviso:   'text-est-aviso bg-est-aviso-suave',
  cerrar:  'text-est-aviso bg-est-aviso-suave',
  curso:   'text-navy bg-navy/[0.08]',
  apagado: 'text-text-sub bg-bg-2',
};

export interface FilaTiendaProps {
  cod: string;
  nombre: string;
  /** Mall / Strip / Tienda, ya resuelto con `tipoBadge`. */
  tipo?: { label: string; bg: string; color: string } | null;
  /** Posiciones de piso ocupadas (pallets + contenedores) y el tope de la tienda. Ver `ChipTope`. */
  piso?: number;
  tope?: number | null;
  estado: EstadoLista;
  activa: boolean;
  conGuia: boolean;
  avance: AvanceTienda;
  /** Adquisiciones y web/retiro: no se pesan, pero existen y hay que verlas. */
  agregados?: { adquisicion: number; webRetiro: number };
  /** Guardadas en 0 kg. Cuentan como pesadas; se dicen aparte (`textoEnCero`). */
  sinPesar: number;
  /** Lo que Picking imprimió y Bodega no guardó, por tipo: el «faltan» de la baldosa. */
  faltan?: Faltantes | null;
  /** Unidades que Picking imprimió después de marcar la tienda terminada. Ver `nuevasTrasTerminar`. */
  nuevas?: number;
  /** Movimientos de Odoo (seco). Sin movimientos, no se dibuja. */
  odoo?: { done: number; total: number };
  viendo?: ViendoInfo[];
  onSelect: () => void;
  onDragStart?: (e: React.DragEvent) => void;
  accion?: { tipo: 'agregar' | 'retirar'; onClick: () => void };
  /** «Hoy» va en baldosas (Mosaico); «Todas» sigue en filas. Mismas props, misma conducta. */
  forma?: 'fila' | 'baldosa';
  /** Unificados y B/CH dentro de un pallet: se ve sin entrar a la tienda. Ver `juntadoDeTienda`. */
  juntado?: JuntadoTienda;
  /** Ya va en un camión cerrado: la tienda se pinta morada con la patente. Ver `cargaEnCamion.ts`. */
  camion?: CargaCamion | null;
}

/** «🚚 TDCV15», morado. La tienda ya se cargó en ese camión. */
function PatenteCamion({ camion, chico = false }: { camion: CargaCamion; chico?: boolean }) {
  return (
    <span title={textoCamion(camion)}
      className={`inline-flex items-center gap-1 rounded-full bg-est-cargado text-est-cargado-letra font-bold whitespace-nowrap tabular-nums ${chico ? 'text-rotulo px-1.5 py-0.5' : 'text-rotulo uppercase px-2 py-0.5'}`}>
      <Truck size={chico ? 12 : 13} aria-hidden="true" />{camion.patente}
    </span>
  );
}

/**
 * Fondo y franja izquierda de la fila: se reconoce de lejos qué tiendas están listas (verde) y
 * cuáles ya tienen guía (celeste). La abierta manda sobre las dos.
 */
function claseFila(activa: boolean, estado: EstadoLista, conGuia: boolean, cargada = false): string {
  if (activa) return 'bg-navy/[0.07] shadow-[inset_4px_0_0_theme(colors.navy.DEFAULT)]';
  // Cargada en un camión gana sobre lista y guía: es lo último que le pasa a una tienda en el día.
  if (cargada) return 'bg-est-cargado-suave shadow-[inset_4px_0_0_var(--est-cargado)] active:bg-bg-2';
  if (estado === 'lista') return 'bg-est-ok-suave shadow-[inset_4px_0_0_var(--est-ok)] active:bg-bg-2';
  if (estado === 'cerrar') return 'bg-est-aviso-suave shadow-[inset_4px_0_0_var(--est-aviso)] active:bg-bg-2';
  if (conGuia) return 'bg-sky-500/10 shadow-[inset_4px_0_0_theme(colors.sky.500)] active:bg-bg-2';
  return 'bg-card active:bg-bg-2';
}

const CLASE_LETRA: Record<string, 'pallet' | 'bulto' | 'contenedor' | 'chocolate'> = {
  P: 'pallet', B: 'bulto', C: 'contenedor', CH: 'chocolate',
};

export function FilaTienda(props: FilaTiendaProps) {
  if (props.forma === 'baldosa') return <BaldosaTienda {...props} />;
  const { cod, nombre, tipo, piso, tope, estado, activa, conGuia, avance, agregados, sinPesar, nuevas, odoo, viendo, onSelect, onDragStart, accion, juntado, camion } = props;
  const textoJuntado = textoJuntadoTienda(juntado);
  const chip = chipFila({ estado, conGuia, nuevas });
  const enCero = textoEnCero(sinPesar);
  const otros = agregados ? [
    agregados.adquisicion > 0 && { letra: 'A', n: agregados.adquisicion, titulo: 'Adquisiciones: no se pesan' },
    agregados.webRetiro > 0 && { letra: 'W', n: agregados.webRetiro, titulo: 'Web / retiro: no se pesan' },
  ].filter(Boolean) as { letra: string; n: number; titulo: string }[] : [];
  return (
    <div
      draggable={!!onDragStart}
      onDragStart={onDragStart}
      className={`relative flex items-stretch border-b border-border transition-colors ${claseFila(activa, estado, conGuia, !!camion)}`}>
      <button type="button" onClick={onSelect} aria-current={activa ? 'true' : undefined} data-tienda-lista=""
        className="flex-1 min-w-0 grid grid-cols-[52px_1fr_auto] gap-x-2.5 gap-y-1 items-center px-3.5 py-2.5 text-left cursor-pointer select-none">
        <span className="row-span-2 relative font-barlow-condensed text-titulo font-extrabold text-navy text-center tabular-nums">
          <PresenciaBadge viendo={viendo} />
          {cod}
        </span>
        <span className="min-w-0 flex items-center gap-1.5">
          <span className="font-semibold text-cuerpo text-text truncate" title={nombre}>{nombre}</span>
          {tipo && (
            <span className="flex-shrink-0 text-rotulo font-extrabold uppercase px-1.5 rounded-full" style={{ background: tipo.bg, color: tipo.color }}>
              {tipo.label}
            </span>
          )}
          {/* Cuánto aguanta recibir la tienda. Es la fila donde se decide a cuál entrar, así que
              el tope tiene que verse ANTES de abrirla. Ver `ChipTope`. */}
          <ChipTope piso={piso ?? 0} tope={tope} />
        </span>
        {/* Un aviso (nuevas de Picking) sigue mandando aunque el camión ya esté cerrado:
            es justo lo que se quedaría abajo. Si no hay aviso, la patente toma el lugar del estado. */}
        {camion && chip.tono !== 'aviso'
          ? <PatenteCamion camion={camion} />
          : (
            <span className={`text-rotulo font-bold uppercase px-2 py-0.5 rounded-full whitespace-nowrap ${TONO_CHIP[chip.tono]}`}>
              {chip.texto}
            </span>
          )}
        <span className="col-span-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0 text-apoyo text-text-sub">
          {avance.total > 0
            ? <><BarraAvance pesadas={avance.pesadas} total={avance.total} /><ConteoPorTipo avance={avance} /></>
            : <span className="flex-1">Sin unidades</span>}
          {enCero && <span className="whitespace-nowrap tabular-nums">{enCero}</span>}
          {otros.map(o => (
            <span key={o.letra} title={o.titulo} className="whitespace-nowrap tabular-nums">
              <span className="font-barlow-condensed font-extrabold text-text-2">{o.letra}</span> {o.n}
            </span>
          ))}
          {conGuia && estado !== 'lista' && (
            <span className="text-rotulo font-bold uppercase px-1.5 rounded-full bg-sky-600 text-white whitespace-nowrap" title="Ya tiene su guía">Guía</span>
          )}
          {textoJuntado && <span className="font-semibold text-text-2 whitespace-nowrap">{textoJuntado}</span>}
          {camion && chip.tono === 'aviso' && <PatenteCamion camion={camion} chico />}
          {camion && <span className="sr-only">{textoCamion(camion)}</span>}
        </span>
        {odoo && odoo.total > 0 && (
          <span className="col-start-2 col-span-2 flex items-center gap-2 text-rotulo text-text-sub" title="Movimientos de Odoo realizados">
            <span className="uppercase font-bold">Odoo</span>
            <StoreProgressBar total={odoo.total} done={odoo.done} variant="list" showCount />
          </span>
        )}
      </button>
      {accion && (
        <button type="button" onClick={accion.onClick}
          aria-label={accion.tipo === 'agregar' ? `Agregar ${nombre} a hoy` : `Retirar ${nombre} de hoy`}
          className={`flex-shrink-0 w-12 flex items-center justify-center border-l border-border cursor-pointer ${accion.tipo === 'agregar' ? 'text-est-ok active:bg-est-ok-suave' : 'text-est-aviso active:bg-est-aviso-suave'}`}>
          {accion.tipo === 'agregar' ? <Plus size={20} aria-hidden="true" /> : <X size={20} aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}

// ── MOSAICO ────────────────────────────────────────────────────────────────────────────────
//
// «Hoy» en baldosas de tres columnas en el teléfono, para ver un día de ~11 tiendas casi sin
// desplazar. Cada baldosa: un anillo con lo pesado sobre el total y el código adentro, el nombre
// COMPLETO (hasta dos líneas: «Buenaventura» y «Buenaventura II» se confundían cuando se cortaba)
// y un renglón por tipo: «P 2/6 · faltan 4». El estado sale de `listaTiendas.ts`, igual que en la
// fila; lo pesado y lo que falta, de `baldosaTienda.ts`.

const CAJA_BALDOSA: Record<EstadoLista, string> = {
  lista:     'border border-est-ok bg-est-ok-suave',
  cerrar:    'border-2 border-est-aviso bg-est-aviso-suave',
  curso:     'border border-border bg-card',
  pendiente: 'border-[1.5px] border-dashed border-border-2 bg-card',
};

/** El color del anillo, como variable: el porcentaje va en `style` y no hay hex sueltos. */
const ANILLO: Record<EstadoLista, string> = {
  lista:     '[--anillo:var(--est-ok)]',
  cerrar:    '[--anillo:var(--est-aviso)]',
  curso:     '[--anillo:theme(colors.navy.DEFAULT)]',
  pendiente: 'bg-bg-3',
};

/** Ya va en un camión cerrado: morado, por encima del estado del día. Ver `cargaEnCamion.ts`. */
const CAJA_CARGADA = 'border-2 border-est-cargado bg-est-cargado-suave';
const ANILLO_CARGADA = '[--anillo:var(--est-cargado)]';

const DETALLE_BALDOSA: Record<EstadoLista, string> = {
  lista:     'text-est-ok',
  cerrar:    'text-est-aviso',
  curso:     'text-navy',
  pendiente: 'text-text-sub',
};

/** La grilla de «Hoy»: tres columnas en el teléfono; desde `md`, las que quepan. */
export const GRILLA_MOSAICO = 'grid grid-cols-3 md:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2 px-2.5 py-2';

/** El centro del anillo: la sigla grande y el número chico debajo. */
function Centro({ sigla, numero, chico = false }: { sigla: string; numero: string; chico?: boolean }) {
  return (
    <span className={`${chico ? 'w-[40px] h-[40px]' : 'w-[48px] h-[48px]'} rounded-full bg-card flex flex-col items-center justify-center leading-none gap-0.5`}>
      <span className="font-barlow-condensed text-cuerpo font-extrabold text-navy">{sigla}</span>
      {numero && <span className="text-rotulo text-text-sub tabular-nums">{numero}</span>}
    </span>
  );
}

export function BaldosaTienda({ cod, nombre, tipo, piso, tope, estado, activa, conGuia, avance, agregados, sinPesar, faltan, nuevas, odoo, viendo, onSelect, onDragStart, accion, juntado, camion }: FilaTiendaProps) {
  const textoJuntado = textoJuntadoTienda(juntado);
  const chip = chipFila({ estado, conGuia, nuevas });
  const enCero = textoEnCero(sinPesar);
  // Lo guardado, también en 0 kg: el anillo, los renglones y el lector de pantalla dicen lo mismo.
  const pesado = avancePesado(avance, faltan);
  const lineas = lineasBaldosa(pesado);
  const pct = pctAnillo(estado, pesado);
  // `formatCod` deja «53 VAL»: las letras distinguen la tienda, el número va chico debajo.
  const [primero, ...resto] = cod.split(' ');
  const sigla = resto.length ? resto.join(' ') : cod;
  const numero = resto.length ? primero : '';
  const otros = agregadosBaldosa(agregados);
  const aviso = chip.tono === 'aviso' ? chip.texto : null;
  // En la baldosa el tope se muestra SOLO si se pasó. La fila tiene ancho para el «máx 4»
  // callado; una baldosa de 116 px no, y un dato de referencia ahí le quita lugar al aviso que
  // sí hay que ver. Se suma a la misma línea que los avisos.
  const avisoTope = estadoTope(piso ?? 0, tope) === 'excedido' ? textoTope(piso ?? 0, tope) : null;
  const conOdoo = !!odoo && odoo.total > 0;
  const odooPct = pctOdoo(odoo);
  const odooListo = odooPct === 100;
  return (
    <div draggable={!!onDragStart} onDragStart={onDragStart} className="relative min-w-0">
      <button type="button" onClick={onSelect} aria-current={activa ? 'true' : undefined} data-tienda-lista=""
        aria-label={[ariaBaldosa({ nombre, cod, estado, avance: pesado, chip: chip.texto, conGuia, agregados, odoo }), enCero, avisoTope, textoJuntado, camion ? textoCamion(camion) : null].filter(Boolean).join(', ')}
        title={tipo ? `${nombre} · ${tipo.label}` : nombre}
        className={`w-full h-full min-h-[116px] rounded-card px-1.5 pt-2 pb-1.5 flex flex-col items-center gap-0.5 text-center cursor-pointer select-none transition-colors active:opacity-80 ${camion ? CAJA_CARGADA : CAJA_BALDOSA[estado]} ${activa ? 'ring-2 ring-navy ring-offset-2 ring-offset-bg' : ''}`}>
        {/* Dos anillos: afuera lo pesado, adentro los movimientos de Odoo (ámbar mientras
            faltan, verde al terminar). Sin movimientos de Odoo, solo el de afuera. */}
        <span aria-hidden="true"
          className={`relative w-16 h-16 rounded-full flex items-center justify-center flex-shrink-0 ${camion && estado !== 'pendiente' ? ANILLO_CARGADA : ANILLO[estado]}`}
          style={estado === 'pendiente' ? undefined : { background: `conic-gradient(var(--anillo) 0 ${pct}%, var(--color-bg-3) ${pct}% 100%)` }}>
          <PresenciaBadge viendo={viendo} />
          <span className="w-[52px] h-[52px] rounded-full bg-card flex items-center justify-center">
            {odooPct !== null ? (
              <span className={`w-[48px] h-[48px] rounded-full flex items-center justify-center ${odooListo ? '[--anillo-odoo:var(--est-ok)]' : '[--anillo-odoo:var(--est-aviso)]'}`}
                style={{ background: `conic-gradient(var(--anillo-odoo) 0 ${odooPct}%, var(--color-bg-3) ${odooPct}% 100%)` }}>
                <Centro sigla={sigla} numero={numero} chico />
              </span>
            ) : <Centro sigla={sigla} numero={numero} />}
          </span>
        </span>
        <span aria-hidden="true" className="w-full text-apoyo font-bold text-text leading-tight line-clamp-2 break-words">{nombre}</span>
        {/* Un renglón por tipo (28 dic): la letra en su color, lo pesado sobre el total y lo que
            falta. Si «faltan 12» no cabe al lado, baja entero al renglón de abajo. La letra tiene
            ancho MÍNIMO, no fijo: la fuente viene de Google Fonts y, con mala señal, la de
            reemplazo es más ancha; con un ancho fijo «CH» se montaba sobre el número. */}
        {lineas.length > 0 ? (
          <span aria-hidden="true" className="w-full flex flex-col gap-px">
            {lineas.map(l => (
              <span key={l.clase} className="w-full flex flex-wrap items-baseline gap-x-0.5 px-0.5 text-apoyo tracking-normal leading-tight tabular-nums">
                <span className={`min-w-[16px] flex-shrink-0 pr-0.5 text-left font-barlow-condensed font-extrabold ${ESTILO_UNIDAD[l.clase].texto}`}>{l.letra}</span>
                <span className="font-extrabold text-text">{l.pesadas}/{l.total}</span>
                <span className={`ml-auto text-rotulo font-bold whitespace-nowrap ${l.faltan ? 'text-est-aviso' : 'text-est-ok'}`}>{textoFalta(l.faltan)}</span>
              </span>
            ))}
          </span>
        ) : (
          <span aria-hidden="true" className={`text-apoyo tracking-normal font-bold leading-tight ${DETALLE_BALDOSA[estado]}`}>{sinLineas(estado)}</span>
        )}
        {estado === 'cerrar' && !camion && (
          <span aria-hidden="true" className="text-rotulo tracking-normal font-bold leading-tight text-est-aviso">Marcar lista ›</span>
        )}
        {camion && <PatenteCamion camion={camion} chico />}
        {textoJuntado && (
          <span aria-hidden="true" className="flex flex-wrap justify-center gap-x-1.5 text-rotulo tracking-normal font-bold leading-tight text-text-2">
            {/* Sin «·»: en la baldosa angosta cada parte cae en su línea y el punto quedaba colgando. */}
            {textoJuntado.split(' · ').map((parte, i) => <span key={i} className="whitespace-nowrap">{parte}</span>)}
          </span>
        )}
        {(aviso || enCero || avisoTope || (conGuia && estado !== 'lista') || otros.length > 0 || conOdoo) && (
          <span aria-hidden="true" className="flex flex-wrap justify-center gap-x-1.5 gap-y-0.5 text-rotulo tracking-normal leading-tight">
            {aviso && <span className="font-bold text-est-aviso">{aviso}</span>}
            {enCero && <span className="text-text-sub tabular-nums">{enCero}</span>}
            {avisoTope && <span className="font-bold text-est-aviso tabular-nums">{avisoTope}</span>}
            {conGuia && estado !== 'lista' && <span className="font-bold uppercase text-sky-600">Guía</span>}
            {otros.map(o => <span key={o} className="text-text-sub">{o}</span>)}
            {conOdoo && <span className={`tabular-nums ${odooListo ? 'font-bold text-est-ok' : 'text-text-sub'}`}>{odooListo ? '✓ ' : ''}Odoo {odoo!.done}/{odoo!.total}</span>}
          </span>
        )}
      </button>
      {tipo && (
        <span aria-hidden="true" className="absolute top-1.5 left-1.5 text-rotulo font-extrabold uppercase px-1.5 rounded-full pointer-events-none" style={{ background: tipo.bg, color: tipo.color }}>
          {tipo.label.charAt(0)}
        </span>
      )}
      {accion && (
        <button type="button" onClick={accion.onClick}
          aria-label={accion.tipo === 'agregar' ? `Agregar ${nombre} a hoy` : `Retirar ${nombre} de hoy`}
          className="absolute -top-1.5 -right-1.5 w-[44px] h-[44px] flex items-center justify-center cursor-pointer">
          <span className={`w-8 h-8 rounded-full border-2 border-card flex items-center justify-center shadow-card ${accion.tipo === 'agregar' ? 'bg-est-ok text-white' : 'bg-est-aviso text-white'}`}>
            {accion.tipo === 'agregar' ? <Plus size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />}
          </span>
        </button>
      )}
    </div>
  );
}

/** La última baldosa de «Hoy»: abre lo mismo que hoy agrega tiendas (la sección «Todas»). */
export function BaldosaAgregar({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="min-h-[116px] rounded-card border-[1.5px] border-dashed border-border-2 bg-transparent text-navy flex flex-col items-center justify-center gap-1.5 cursor-pointer active:bg-bg-2">
      <Plus size={22} aria-hidden="true" />
      <span className="text-apoyo font-bold">Agregar</span>
    </button>
  );
}

/**
 * El título de un grupo dentro del mosaico de «Hoy»: «Por cerrar · todo pesado, falta marcarla
 * lista». Ocupa la fila entera de la grilla. Ver `gruposHoy`.
 */
export function RotuloGrupo({ estado, n }: { estado: EstadoLista; n: number }) {
  const { titulo, ayuda } = TITULO_GRUPO[estado];
  return (
    <div className="col-span-full flex items-baseline justify-between gap-2 pt-2 first:pt-0">
      <span className="font-barlow-condensed text-rotulo font-bold uppercase text-text-2">{titulo} · {n}</span>
      <span className="text-rotulo text-text-sub truncate">{ayuda}</span>
    </div>
  );
}

/**
 * Las unidades del día, «84 P · 40 B», grandes y con el color de su tipo. Van en el rótulo
 * «Hoy», que queda pegado arriba al bajar por la lista: se siguen viendo sin ocupar una fila.
 */
export function UnidadesDelDia({ unidades }: { unidades: { letra: string; n: number }[] }) {
  const visibles = unidades.filter(u => u.n > 0);
  if (visibles.length === 0) return null;
  return (
    // `role="img"`: un `aria-label` en un span sin rol lo ignoran los lectores. Y en palabras: «6 P»
    // se leía «seis pe».
    <span role="img" className="flex items-center gap-1" aria-label={textoUnidadesDelDia(visibles)}>
      {visibles.map(u => {
        const clase = CLASE_LETRA[u.letra];
        const estilo = clase ? ESTILO_UNIDAD[clase] : null;
        return (
          <span key={u.letra} aria-hidden="true" className={`inline-flex items-baseline gap-0.5 rounded-btn px-1.5 normal-case ${estilo?.suave ?? 'bg-bg-2'}`}>
            <span className="font-barlow-condensed text-titulo font-extrabold text-text tabular-nums leading-tight tracking-normal">{u.n}</span>
            <span className={`font-barlow-condensed text-apoyo font-extrabold tracking-normal ${estilo?.texto ?? 'text-text-sub'}`}>{u.letra}</span>
          </span>
        );
      })}
    </span>
  );
}

/**
 * Armado, despacho y (en RM/Costa) los grupos, en una sola línea. Antes eran dos columnas con
 * la fecha larga, y en el teléfono RM|Costa bajaba a una fila propia.
 */
export function FechasBodega({ armado, despacho, min, onDespacho, registrado, ruta, esDeEstaBodega, children }: {
  /** Día de armado, `AAAA-MM-DD`. */
  armado: string;
  /** La página de esta bodega (`/despacho/regiones`, `/despacho/santiago`), para cambiar de día. */
  ruta: string;
  /** Si un código de tienda es de esta bodega: los pendientes de la otra no se muestran acá. */
  esDeEstaBodega: (cod: string) => boolean;
  despacho: string;
  min: string;
  onDespacho: (fecha: string) => void;
  registrado: boolean;
  /** A la derecha: el selector RM|Costa. */
  children?: ReactNode;
}) {
  // «Armado» abre los días con algo sin pesar (pedido del 01/12/2026). Ver `ElegirDiaBodega.tsx`.
  const dias = useDiasConPendientes(esDeEstaBodega);
  // Lo pesado que no llegó al registro (mockup aprobado el 08/12/2026). Ver `AvisoPesadoSinRegistrar.tsx`.
  const bodega: BodegaRegistro = ruta.includes('regiones') ? 'nacional' : 'rm';
  const sinRegistrar = usePesadoSinRegistrar(bodega);
  const faltaHoy = sinRegistrar.dias.find(d => d.dia === armado);
  return (
    <>
    <div className="bg-card border-b border-border px-3 py-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 flex-shrink-0">
      <BotonArmado armado={armado} ruta={ruta} dias={dias} />
      <label className="flex flex-col leading-tight">
        <span className="text-rotulo font-bold uppercase text-text-sub">Despacho</span>
        <input type="date" value={despacho} min={min} onChange={e => onDespacho(e.target.value)}
          className="min-h-[40px] w-[118px] border-[1.5px] border-border rounded-btn px-1 py-0.5 text-apoyo font-bold text-navy bg-card" />
      </label>
      {/* Sin encogerse: en la columna de 320 px el selector RM|Costa se cortaba («Cos»). Si no cabe, baja. */}
      {children && <span className="ml-auto flex-shrink-0">{children}</span>}
      <PildoraRegistro registrado={registrado} falta={faltaHoy} alinear={!children} />
    </div>
    <AvisoDiasAnteriores armado={armado} ruta={ruta} dias={dias} />
    <AvisoPesadoSinRegistrar armado={armado} registrado={registrado} bodega={bodega}
      dias={sinRegistrar.dias} onRegistrado={sinRegistrar.recargar} />
    </>
  );
}

/** Rótulo de sección dentro de la lista: «Hoy», «Todas ▼». */
export function RotuloLista({ children, derecha, onClick }: { children: ReactNode; derecha?: ReactNode; onClick?: () => void }) {
  const cuerpo = (
    <>
      <span className="font-barlow-condensed text-rotulo font-bold uppercase text-text-sub flex-1 text-left">{children}</span>
      {derecha}
    </>
  );
  const clase = 'w-full min-h-[44px] px-3.5 pt-3 pb-1.5 flex items-center gap-2 bg-bg sticky top-0 z-20';
  return onClick
    ? <button type="button" onClick={onClick} className={`${clase} cursor-pointer`}>{cuerpo}</button>
    : <div className={clase}>{cuerpo}</div>;
}

export interface AccionPie {
  id: string;
  icono: ReactNode;
  texto: string;
  onClick: () => void;
  disabled?: boolean;
  /** En el escritorio va como botón con texto. Si no, solo vive en el menú ⋯ del teléfono. */
  enEscritorio?: boolean;
  /** Ocupa el ancho sobrante en el escritorio (el Enrutador, como antes). */
  ancho?: boolean;
}

/**
 * El pie de la lista. En el teléfono y la tablet (< 1280 px): «Resumen» grande y ⋯ con lo demás. En el escritorio el
 * resumen ya está en la columna derecha, así que quedan solo las acciones con texto.
 */
export function PieLista({ resumen, acciones, arriba }: {
  resumen: { texto: string; onClick: () => void }; acciones: AccionPie[];
  /** Lo que va encima de los botones (hoy nada: la barra «X de N listas» se quitó el 18 dic). */
  arriba?: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [menu]);
  const escritorio = acciones.filter(a => a.enEscritorio);
  return (
    <div className="flex-shrink-0 bg-card border-t border-border">
    {arriba}
    <div className="px-3.5 pt-2.5 pb-3 flex gap-2">
      <button type="button" onClick={resumen.onClick}
        className="xl:hidden flex-1 min-h-[48px] rounded-card bg-navy text-white font-barlow-condensed text-titulo font-bold cursor-pointer active:opacity-90">
        {resumen.texto}
      </button>
      <div ref={caja} className="relative xl:hidden">
        <button type="button" onClick={() => setMenu(m => !m)} aria-expanded={menu} aria-label="Más acciones"
          className="w-[52px] h-full min-h-[48px] rounded-card bg-bg-2 text-text-2 flex items-center justify-center cursor-pointer active:bg-bg-3">
          <MoreHorizontal size={22} aria-hidden="true" />
        </button>
        {menu && (
          <div className="absolute right-0 bottom-full mb-2 z-30 w-64 bg-card border border-border rounded-card shadow-card2 p-1.5 flex flex-col">
            {acciones.map(a => (
              <button key={a.id} type="button" disabled={a.disabled}
                onClick={() => { setMenu(false); a.onClick(); }}
                className="flex items-center gap-3 min-h-[44px] px-3 rounded-btn text-cuerpo text-text text-left cursor-pointer active:bg-bg-2 disabled:opacity-50">
                <span className="text-text-sub flex-shrink-0">{a.icono}</span>
                {a.texto}
              </button>
            ))}
          </div>
        )}
      </div>
      {escritorio.map(a => (
        <button key={a.id} type="button" onClick={a.onClick} disabled={a.disabled} title={a.texto}
          className={`hidden xl:flex ${a.ancho ? 'flex-1' : 'flex-shrink-0'} items-center justify-center gap-1.5 py-2.5 px-4 rounded-btn cursor-pointer active:scale-95 bg-bg-2 text-text-2 border border-border disabled:opacity-60`}>
          {a.icono}
          <span className="font-barlow-condensed text-apoyo font-bold">{a.texto}</span>
        </button>
      ))}
    </div>
    </div>
  );
}

/**
 * «Subir guías» en escritorio: una línea discreta que también recibe PDFs soltados encima. Antes
 * era un botón azul a todo el ancho que dominaba la columna, aunque se usa una o dos veces al día
 * (diagnóstico 17 dic). Bajo 1024 px sigue en el menú ⋯ del pie. Nacional y RM/Costa la comparten.
 */
export function ZonaGuias({ cargando, onElegir, onSoltar }: {
  cargando: boolean; onElegir: () => void; onSoltar: (files: FileList) => void;
}) {
  const [encima, setEncima] = useState(false);
  return (
    <div className="hidden lg:flex px-3 py-1 bg-bg border-b border-border flex-shrink-0">
      <button type="button" onClick={() => !cargando && onElegir()} disabled={cargando}
        onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; setEncima(true); } }}
        onDragLeave={e => { e.stopPropagation(); setEncima(false); }}
        onDrop={e => { e.preventDefault(); e.stopPropagation(); setEncima(false); if (!cargando && e.dataTransfer.files.length) onSoltar(e.dataTransfer.files); }}
        className={`flex-1 min-h-[36px] flex items-center justify-center gap-1.5 rounded-btn border border-dashed text-apoyo font-semibold cursor-pointer transition-colors disabled:opacity-60 ${
          encima ? 'border-navy bg-navy/[0.08] text-navy' : 'border-border-2 text-text-sub hover:text-navy hover:border-navy'}`}>
        {cargando
          ? <><span className="w-3 h-3 border-2 border-navy/30 border-t-navy rounded-full animate-spin" aria-hidden="true" />Procesando guías…</>
          : encima ? '↓ Suelta las guías' : <><b className="font-bold">Subir guías</b><span>· PDF, o suéltalas aquí</span></>}
      </button>
    </div>
  );
}
