'use client';

// La puerta para trabajar un día anterior en Bodega: el botón de «Armado» y la línea ámbar.
// La lógica es pura y vive en `diasConPendientes.ts`; el mecanismo del día, en `diaDeTrabajo.ts`.
//
// Cambiar de día RECARGA la página entera (`urlConDia` explica por qué). Recargar no pierde lo
// guardado: al ocultarse la página los contextos suben lo pendiente con keepalive
// (`subidaAlCerrar.ts`). Lo único que se perdería es un peso escrito y sin guardar en una
// tarjeta, y por eso si hay un campo de una tarjeta con el foco se pregunta antes.

import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarClock, ChevronDown, Check } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { fechaChile } from '@/lib/fechaChile';
import { pestanaALaVista } from '@/lib/ritmoDePoll';
import { urlConDia, diaEnPalabras } from './diaDeTrabajo';
import {
  pendientesPorDia, opcionesDeDia, avisoPendientes, textoConteo, inicioDeVentana,
  TIPOS_QUE_SE_PESAN, type DiaConPendientes, type ConteoPendiente, type SlotParaPendientes,
} from './diasConPendientes';
import { confirmar } from './confirmar';
import { EnCampana } from '@/components/campana/EnCampana';

/** Cada cuánto se vuelve a mirar (alguien pudo terminar de pesar ese día en otro equipo). */
const REFRESCO_MS = 5 * 60_000;

/**
 * Los días de la ventana con algo sin pesar, de ESTA bodega. Consulta con piso y techo
 * (CLAUDE.md, regla 2): desde el inicio de la ventana hasta ayer, nunca «todo lo anterior».
 */
export function useDiasConPendientes(esDeEstaBodega: (cod: string) => boolean): DiaConPendientes[] {
  const [dias, setDias] = useState<DiaConPendientes[]>([]);
  // El clasificador puede ser una función nueva en cada render; se lee de un ref para no
  // disparar la consulta cada vez.
  const clasificar = useRef(esDeEstaBodega);
  clasificar.current = esDeEstaBodega;

  const cargar = useCallback(async () => {
    const hoy = fechaChile();
    const { data, error } = await supabase
      .from('picking_pallets')
      .select('date, store_cod, tipo, peso_kg, is_active, section, contenido')
      .gte('date', inicioDeVentana(hoy))
      .lt('date', hoy)
      .eq('is_active', true)
      .is('peso_kg', null)
      .in('tipo', [...TIPOS_QUE_SE_PESAN])
      .limit(1000);
    if (error || !data) return;   // es una ayuda: si falla, no hay puerta extra, nada más
    setDias(pendientesPorDia(data as SlotParaPendientes[], cod => clasificar.current(cod)));
  }, []);

  useEffect(() => {
    cargar();
    // Con la pantalla oculta no se consulta; al volver, solo si ya tocaba.
    let ultima = Date.now();
    const siToca = () => {
      if (!pestanaALaVista() || Date.now() - ultima < REFRESCO_MS) return;
      ultima = Date.now();
      void cargar();
    };
    const t = setInterval(siToca, 60_000);
    document.addEventListener('visibilitychange', siToca);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', siToca); };
  }, [cargar]);

  return dias;
}

/** «lun 30 nov» */
function diaCorto(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.,]/g, '');
}

function detalle(c: ConteoPendiente): string {
  return `${textoConteo(c)} sin pesar · ${c.tiendas} tienda${c.tiendas === 1 ? '' : 's'}`;
}

/**
 * Ir a ese día. Si alguien está escribiendo en una tarjeta, se pregunta: recargar se llevaría lo
 * que no se guardó. Sin campo con foco, se va directo — elegir el día en la lista ya es la decisión.
 */
async function irADia(ruta: string, dia: string, esHoy: boolean): Promise<void> {
  const foco = typeof document !== 'undefined' ? document.activeElement : null;
  const escribiendo = !!foco && foco.closest?.('[data-tarjeta-bodega]') && (foco as HTMLInputElement).value;
  if (escribiendo) {
    const ok = await confirmar({
      titulo: esHoy ? '¿Volver a hoy?' : `¿Ir al ${diaEnPalabras(dia).replace(',', '')}?`,
      detalle: 'Hay un peso escrito en una tarjeta. Si no lo guardaste, se pierde al cambiar de día.',
      aceptar: 'Cambiar de día',
      cancelar: 'Seguir acá',
      tono: 'aviso',
    });
    if (!ok) return;
  }
  window.location.href = urlConDia(ruta, esHoy ? null : dia);
}

/** «Armado» como botón: abre la lista de días (hoy + los pasados con algo sin pesar). */
export function BotonArmado({ armado, ruta, dias }: { armado: string; ruta: string; dias: DiaConPendientes[] }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const hoy = fechaChile();
  const opciones = opcionesDeDia(hoy, armado, dias);
  const otrosConPendientes = opciones.filter(o => !o.esHoy && !o.actual && o.conteo).length;

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', esc); };
  }, [abierto]);

  return (
    <div ref={caja} className="relative">
      <button type="button" onClick={() => setAbierto(a => !a)} aria-expanded={abierto} aria-haspopup="true"
        title="Cambiar el día que estás pesando"
        className="flex flex-col items-start leading-tight min-h-[40px] -mx-1 px-1 rounded-btn cursor-pointer hover:bg-bg-2 active:bg-bg-3">
        <span className="text-rotulo font-bold uppercase text-text-sub">Armado</span>
        <span className="text-apoyo text-text-2 whitespace-nowrap flex items-center gap-1">
          {diaCorto(armado)}
          {otrosConPendientes > 0 && (
            <span aria-label={`${otrosConPendientes} día${otrosConPendientes === 1 ? '' : 's'} con pendientes`}
              className="inline-block w-2 h-2 rounded-full bg-est-aviso" />
          )}
          <ChevronDown size={14} aria-hidden="true" />
        </span>
      </button>

      {abierto && (
        <div role="menu" aria-label="Día que estás pesando"
          className="absolute left-0 top-full mt-1 z-40 w-[min(20rem,calc(100vw-1.5rem))] bg-card border border-border rounded-card shadow-lg overflow-hidden">
          {opciones.map(o => (
            <button key={o.dia} type="button" role="menuitem"
              onClick={() => { setAbierto(false); if (!o.actual) void irADia(ruta, o.dia, o.esHoy); }}
              className={`w-full min-h-[48px] px-3 py-2 flex items-center gap-2 text-left border-b border-border last:border-b-0 cursor-pointer
                ${o.actual ? 'bg-bg-2' : 'bg-card hover:bg-bg-2 active:bg-bg-3'}`}>
              <span className="flex-1 min-w-0">
                <span className="block text-apoyo font-bold text-text">
                  {o.esHoy ? `Hoy · ${diaCorto(o.dia)}` : diaCorto(o.dia)}
                </span>
                {o.conteo && (
                  <span className="block text-rotulo normal-case tracking-normal font-semibold text-est-aviso">
                    {detalle(o.conteo)}
                  </span>
                )}
              </span>
              {o.actual && (
                <span className="flex items-center gap-1 text-rotulo font-bold text-text-sub normal-case tracking-normal">
                  <Check size={14} aria-hidden="true" /> Estás acá
                </span>
              )}
            </button>
          ))}
          <p className="px-3 py-2 text-rotulo normal-case tracking-normal text-text-sub bg-bg">
            Solo aparecen los días de la última semana con algo sin pesar. Lo que peses queda en
            ese día, para que el cruce de pesos cuadre.
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * La línea ámbar de arriba: «Ayer quedaron 11 P · 12 B sin pesar». Es lo que habría evitado
 * pesar los pallets del 30/11 como si fueran nuevos de hoy.
 */
export function AvisoDiasAnteriores({ armado, ruta, dias }: { armado: string; ruta: string; dias: DiaConPendientes[] }) {
  const aviso = avisoPendientes(fechaChile(), armado, dias);
  if (!aviso) return null;
  const titulo = `${aviso.cuando} quedaron ${textoConteo(aviso.conteo)} sin pesar`;
  // En la campana (pedido del 10/12/2026): en la handheld la franja ámbar le quitaba una línea a
  // la lista de tiendas. Sin campana montada se dibuja en su sitio, como antes. Ver `EnCampana`.
  return (
    <EnCampana id={`dias-anteriores-${ruta}`} nivel="aviso" titulo={titulo}>
    <div role="status" className="flex items-center gap-2 px-3 py-1.5 bg-est-aviso-suave border-b border-border flex-shrink-0">
      <CalendarClock size={16} aria-hidden="true" className="flex-shrink-0 text-est-aviso" />
      <span className="flex-1 min-w-0 text-apoyo leading-tight text-text">
        <strong>{aviso.cuando}</strong> quedaron {textoConteo(aviso.conteo)} sin pesar
        <span className="text-text-sub"> · {aviso.conteo.tiendas} tienda{aviso.conteo.tiendas === 1 ? '' : 's'}</span>
      </span>
      <button type="button" onClick={() => void irADia(ruta, aviso.dia, false)}
        className="flex-shrink-0 min-h-[40px] px-3 rounded-btn bg-navy text-white text-apoyo font-bold cursor-pointer active:scale-95">
        Pesarlos
      </button>
    </div>
    </EnCampana>
  );
}
