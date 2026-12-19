'use client';

// El lector de la handheld en Bodega (Nacional y RM/Costa), esté donde esté el cursor.
//
// Tres cosas, todas escuchando el teclado de la ventana entera:
//
//   1. Reconoce una lectura del lector (ver `lectorBodega.ts`) aunque el cursor esté en el buscador,
//      en Peso o en ningún lado, y se la entrega a la pantalla con `alEscanear`.
//   2. Si el lector escribió dentro de un campo, deja ese campo como estaba antes del primer
//      carácter. Sin esto, escanear con el cursor en Peso dejaba el código como peso.
//      Solo en los campos de la tarjeta (`data-campo`) y el buscador (`data-buscador-bodega`): en
//      cualquier otro campo (Guía, por ejemplo) una lectura puede ser justo lo que se quiere
//      escribir, y se deja pasar como siempre.
//   3. Enter en un campo de la tarjeta (`data-campo`) pasa al siguiente, y en el último toca el
//      botón de guardar (`data-accion="guardar"`) — el mismo botón, con las mismas validaciones.
//   4. En la handheld, si ningún campo tiene el cursor (tienda terminada, tarjeta recién guardada),
//      un campo invisible lo toma, para las pistolas que PEGAN el código en el campo con cursor
//      en vez de teclearlo. Ver `receptorLector.ts`.
//
// Escucha en fase de captura sobre `window` para ver el Enter del lector ANTES que los `onKeyDown`
// de React (el del buscador saltaba por su cuenta) y poder quedárselo.
//
// ── Android ────────────────────────────────────────────────────────────────────────────────────
//
// Con el teclado de Android (IME) activo, `keydown` llega como "Unidentified" y el carácter solo
// aparece en `beforeinput`. Auditoría ya lo resolvió así (`BarcodeInputScanner.tsx`); acá se usa
// `beforeinput` cuando la tecla no traía el carácter, y `keyup` como respaldo del Enter.

import { useEffect, useRef } from 'react';
import { Rafaga, LECTOR, siguienteCampo, puedeSerLecturaLenta, pareceEtiqueta, type Cierre } from './lectorBodega';
import { ATRIBUTO_RECEPTOR, ESPERA_FOCO_MS, esHandheld, receptorDebeTomarFoco, type FocoVisto } from './receptorLector';
import { abreTeclado } from '@/lib/tecladoHuerfano';

interface Marca {
  el: HTMLInputElement | HTMLTextAreaElement | null;
  valor: string;
}

export interface OpcionesLector {
  /** Apagado mientras hay un diálogo abierto que recibe la lectura por su cuenta. */
  activo: boolean;
  /** ¿Calza con una etiqueta? Solo se consulta cuando la lectura llega sin Enter. */
  reconoce: (codigo: string) => boolean;
  alEscanear: (codigo: string) => void;
  /** Lo que la pistola casi pierde: lecturas rescatadas y descartadas. Ver `DiagnosticoLectura`. */
  alDiagnosticar?: (d: DiagnosticoLectura) => void;
}

/**
 * Para medir cuántas veces «la pistola no lee» (pedido de Isaias, 4/11/2026), en vez de depender
 * de lo que se cuenta de palabra:
 *   · `rescatada`: llegó con frenadas y antes se habría perdido; ahora se leyó.
 *   · `descartada`: tenía forma de etiqueta pero llegó tan lento que no se tomó. Si una persona la
 *     tecleó, no es un problema; si son muchas, los umbrales de `LECTOR` quedaron cortos.
 */
export interface DiagnosticoLectura {
  resultado: 'rescatada' | 'descartada';
  codigo: string;
  maxMs: number;
  promedioMs: number;
}

/** ¿Una lectura que empezó con el foco acá es de Bodega? Sin foco en un campo, siempre. */
function campoDeEscaneo(el: Marca['el']): boolean {
  return !el || el.hasAttribute('data-campo') || el.hasAttribute('data-buscador-bodega') || el.hasAttribute(ATRIBUTO_RECEPTOR);
}

function focoVisto(): FocoVisto | null {
  const a = document.activeElement as HTMLElement | null;
  if (!a || a === document.body || a === document.documentElement) return null;
  return {
    esReceptor: a.hasAttribute(ATRIBUTO_RECEPTOR),
    escribe: a.tagName === 'SELECT' || abreTeclado(a as HTMLInputElement),
    enDialogo: !!a.closest('[role="dialog"],[role="alertdialog"],[aria-modal="true"],dialog'),
  };
}

/**
 * Monta el campo invisible que recibe la pistola cuando no hay un campo con cursor. Devuelve cómo
 * desmontarlo. Fuera de la handheld no hace nada. Por qué: `receptorLector.ts`.
 */
function montarReceptor(): () => void {
  const handheld = esHandheld(navigator.userAgent, !!window.matchMedia?.('(pointer: coarse)').matches);
  if (!handheld) return () => {};
  const el = document.createElement('input');
  el.type = 'text';
  el.setAttribute(ATRIBUTO_RECEPTOR, '');
  el.setAttribute('inputmode', 'none');
  el.setAttribute('autocomplete', 'off');
  el.setAttribute('aria-label', 'Lector de códigos');
  el.tabIndex = -1;
  // 16 px para que no haga zoom al enfocarlo. Fijo arriba: enfocarlo no desplaza la página.
  el.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px;border:0;padding:0';
  document.body.appendChild(el);

  let espera: ReturnType<typeof setTimeout> | null = null;
  let limpiar: ReturnType<typeof setTimeout> | null = null;
  const mirar = () => {
    espera = null;
    if (!el.isConnected) return;
    if (receptorDebeTomarFoco({ handheld, visible: document.visibilityState !== 'hidden', foco: focoVisto() })) {
      el.focus({ preventScroll: true });
    }
  };
  const programar = () => { if (!espera) espera = setTimeout(mirar, ESPERA_FOCO_MS); };
  // Lo que quedó escrito y no fue lectura (el lector ya deja vacía la que sí): que no se acumule.
  const alEscribir = () => {
    if (limpiar) clearTimeout(limpiar);
    limpiar = setTimeout(() => { limpiar = null; el.value = ''; }, 1000);
  };
  el.addEventListener('input', alEscribir);
  document.addEventListener('focusin', programar, true);
  document.addEventListener('focusout', programar, true);
  document.addEventListener('visibilitychange', programar);
  // Un campo que desaparece con el cursor adentro (se guardó la tarjeta, se terminó la tienda) deja
  // el foco en <body> sin ningún evento: se revisa también cada tanto.
  const ronda = setInterval(programar, 1000);
  mirar();
  return () => {
    if (espera) clearTimeout(espera);
    if (limpiar) clearTimeout(limpiar);
    clearInterval(ronda);
    el.removeEventListener('input', alEscribir);
    document.removeEventListener('focusin', programar, true);
    document.removeEventListener('focusout', programar, true);
    document.removeEventListener('visibilitychange', programar);
    el.remove();
  };
}

/** Escribe `valor` en un input controlado por React y le avisa, como si lo hubiera tecleado. */
function escribirEnCampo(el: HTMLInputElement | HTMLTextAreaElement, valor: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, valor);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Enter en un campo de la tarjeta. `true` si lo manejó. */
function avanzarCampo(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLInputElement)) return false;
  const campo = el.dataset.campo;
  const tarjeta = el.closest('[data-tarjeta-bodega]');
  if (!campo || !tarjeta) return false;
  const campos = [...tarjeta.querySelectorAll<HTMLInputElement>('input[data-campo]')];
  const vacios = new Set(campos.filter(c => c.value.trim() === '').map(c => c.dataset.campo ?? ''));
  const sig = siguienteCampo(campos.map(c => c.dataset.campo ?? ''), campo, vacios);
  if (sig === null) return false;
  if (sig === 'guardar') {
    // Soltar el foco primero: la tarjeta se vuelve "guardada" y el campo desaparece, y así el
    // teclado en pantalla se cierra y el próximo escaneo no cae en ningún campo.
    el.blur();
    tarjeta.querySelector<HTMLButtonElement>('[data-accion="guardar"]')?.click();
    return true;
  }
  const siguiente = campos.find(c => c.dataset.campo === sig);
  siguiente?.focus();
  siguiente?.select();
  return true;
}

/**
 * La tarjeta de un slot que se ve en pantalla.
 *
 * El formulario se dibuja dos veces —el panel de escritorio (oculto en el teléfono) y la hoja del
 * teléfono (oculta en escritorio)—, así que hay dos elementos con el mismo id y `getElementById`
 * devuelve siempre el del panel de escritorio. En la handheld ese está oculto: el salto no hacía
 * scroll ni podía poner el cursor en él.
 */
export function tarjetaVisible(slotId: number): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const todas = document.querySelectorAll<HTMLElement>(`[id="pallet-card-${slotId}"]`);
  for (const el of todas) if (el.getClientRects().length > 0) return el;
  return null;
}

/**
 * Tras saltar a una tarjeta: el cursor en Peso, listo para teclear. En una tarjeta ya guardada no
 * hay campos y no hace nada.
 */
export function enfocarPeso(tarjeta: Element): void {
  const peso = tarjeta.querySelector<HTMLInputElement>('input[data-campo="peso"]');
  if (!peso) return;
  peso.focus({ preventScroll: true });
  peso.select();
}

/** Cuándo fue el último salto a una tarjeta. Ver `huboSaltoReciente`. */
let ultimoSalto = 0;

/**
 * ¿Hubo un salto a una tarjeta en el último segundo?
 *
 * Al abrir una tienda, el formulario vuelve arriba con un `scrollTo({ top: 0 })` diferido. Si el
 * salto ya había bajado hasta la tarjeta, ese scroll lo deshacía: en una tienda con muchos pallets
 * se llegaba a la tienda pero había que bajar a buscar el escaneado. Quien vuelve arriba pregunta
 * esto antes.
 */
export function huboSaltoReciente(): boolean {
  return performance.now() - ultimoSalto < 1000;
}

/**
 * Lleva la tarjeta del slot arriba de la lista, deja el cursor en Peso, y la mantiene ahí un momento.
 *
 * "Un momento" porque justo después de un salto la pantalla se mueve sola: el formulario de la
 * tienda recién abierta se reconstruye (y puede volver a dibujar las tarjetas), y al poner el
 * cursor en Peso el teclado del teléfono se abre y achica la pantalla. Cualquiera de las dos cosas
 * puede dejar la tarjeta fuera de la vista o sin cursor. Durante `ms` se revisa y se corrige; si la
 * persona toca o desplaza la pantalla, se deja de corregir para no pelearle.
 *
 * Devuelve `false` si la tarjeta todavía no está en pantalla (el llamador reintenta).
 */
export function llevarATarjeta(slotId: number, ms = 1500): boolean {
  if (typeof window === 'undefined' || !tarjetaVisible(slotId)) return false;
  ultimoSalto = performance.now();
  const fin = ultimoSalto + ms;
  let vivo = true;
  const soltar = () => { vivo = false; };
  const eventos = ['touchstart', 'pointerdown', 'wheel'] as const;
  for (const ev of eventos) window.addEventListener(ev, soltar, { once: true, passive: true });

  const paso = () => {
    if (!vivo || performance.now() > fin) {
      for (const ev of eventos) window.removeEventListener(ev, soltar);
      return;
    }
    ultimoSalto = performance.now();
    const el = tarjetaVisible(slotId);
    if (el) {
      const alto = window.visualViewport?.height ?? window.innerHeight;
      const { top } = el.getBoundingClientRect();
      // Arriba y no al centro: con el teclado abierto, el centro queda tapado.
      if (top < 0 || top > alto * 0.45) el.scrollIntoView({ block: 'start', behavior: 'auto' });
      if (!el.contains(document.activeElement)) enfocarPeso(el);
    }
    setTimeout(paso, 120);
  };
  paso();
  return true;
}

/**
 * ¿Hay una tarjeta a medio llenar que un salto a otra unidad dejaría atrás?
 *
 * Mira solo la tarjeta que tiene el foco: es la que se está escribiendo. Sin guardar = todavía
 * tiene su botón de guardar; a medio llenar = algún campo con algo escrito.
 */
export function tarjetaAMedias(slotDestino: number): boolean {
  if (typeof document === 'undefined') return false;
  const tarjeta = document.activeElement?.closest?.('[data-tarjeta-bodega]');
  if (!tarjeta) return false;
  if (tarjeta.getAttribute('data-slot') === String(slotDestino)) return false;
  if (!tarjeta.querySelector('[data-accion="guardar"]')) return false;
  return [...tarjeta.querySelectorAll<HTMLInputElement>('input[data-campo]')].some(c => c.value.trim() !== '');
}

/**
 * Cuándo llegó la tecla al equipo, no cuándo la atendió la página.
 *
 * Con el cursor en Peso cada carácter re-dibuja la tarjeta, y en un equipo lento los siguientes
 * esperan en cola: medido con `performance.now()` al atenderlos, una lectura de 8 ms entre teclas
 * se veía de 70-130 ms, la ráfaga se cortaba en dos y la etiqueta salía mocha («S09102026B no
 * encontrada»). `timeStamp` es la hora del evento, en el mismo reloj que `performance.now()`.
 */
function horaDe(e: Event): number {
  return e.timeStamp > 0 ? e.timeStamp : performance.now();
}

export function useLectorBodega({ activo, reconoce, alEscanear, alDiagnosticar }: OpcionesLector): void {
  // Las funciones cambian en cada render de la pantalla; los listeners se registran una vez.
  const cb = useRef({ reconoce, alEscanear, alDiagnosticar });
  useEffect(() => { cb.current = { reconoce, alEscanear, alDiagnosticar }; });

  useEffect(() => {
    if (!activo || typeof window === 'undefined') return;
    const rafaga = new Rafaga<Marca>();
    let silencio: ReturnType<typeof setTimeout> | null = null;
    // La última keydown ya sumó su carácter: el beforeinput que la sigue no lo suma otra vez.
    let teclaSumada = false;
    // El Enter ya se atendió en keydown: el keyup no lo repite.
    let enterAtendido = false;
    // Hora de la última tecla sin carácter (IME). Su carácter llega después en `beforeinput`, cuya
    // hora es la de cuando la página lo atendió: con el equipo ocupado eso suma pausas que el lector
    // no hizo y cortaba la lectura. Se usa la hora de la tecla.
    let horaTeclaIme: number | null = null;

    const marcar = (): Marca => {
      const el = document.activeElement;
      return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
        ? { el, valor: el.value }
        : { el: null, valor: '' };
    };

    const entregar = ({ codigo, marca, rescate }: { codigo: string; marca: Marca; rescate?: DiagnosticoLectura }) => {
      if (marca.el?.isConnected && marca.el.value !== marca.valor) escribirEnCampo(marca.el, marca.valor);
      cb.current.alEscanear(codigo);
      if (rescate) cb.current.alDiagnosticar?.(rescate);
    };

    /**
     * Qué se lee de una ráfaga. Primero lo escrito lento, si calza con una etiqueta (ver
     * `puedeSerLecturaLenta`): con una frenada en medio, la parte rápida es solo la cola de la
     * etiqueta y daba «no encontrada». Si no, la del lector si fue rápida y empezó en un campo de
     * escaneo. `rapidaAjena`: el lector escribió en otro campo (Guía): se deja pasar como texto.
     */
    const lecturaDe = ({ rapida, lenta }: Cierre<Marca>, exigirEtiqueta: boolean) => {
      // Al cerrar con Enter (no en el silencio, que puede ser solo una pausa), una lectura lenta con
      // forma de etiqueta y ritmo de lector también vale aunque no sea de la carga de hoy: así cae
      // en «de otro día» / «borrado» / «no encontrada» con su aviso, en vez de no hacer nada.
      const lentaValida = !!lenta && campoDeEscaneo(lenta.marca.el)
        && puedeSerLecturaLenta(lenta.codigo, !!lenta.marca.el?.hasAttribute('data-campo'));
      if (lenta && lentaValida && (cb.current.reconoce(lenta.codigo)
        // Sin tramo rápido: si lo hay, la lectura del lector es esa y lo de antes era otra cosa.
        || (!exigirEtiqueta && !rapida && pareceEtiqueta(lenta.codigo) && lenta.promedioMs <= LECTOR.maxPromedioLentaMs))) {
        const { codigo, maxMs, promedioMs } = lenta;
        return { lectura: { ...lenta, rescate: { resultado: 'rescatada' as const, codigo, maxMs, promedioMs: Math.round(promedioMs) } }, rapidaAjena: false };
      }
      if (rapida) {
        if (!campoDeEscaneo(rapida.marca.el)) return { lectura: null, rapidaAjena: true };
        if (exigirEtiqueta && !cb.current.reconoce(rapida.codigo)) return { lectura: null, rapidaAjena: false };
        return { lectura: rapida, rapidaAjena: false };
      }
      if (!exigirEtiqueta && lenta && campoDeEscaneo(lenta.marca.el) && pareceEtiqueta(lenta.codigo)) {
        cb.current.alDiagnosticar?.({ resultado: 'descartada', codigo: lenta.codigo, maxMs: lenta.maxMs, promedioMs: Math.round(lenta.promedioMs) });
      }
      return { lectura: null, rapidaAjena: false };
    };

    const cancelarSilencio = () => {
      if (silencio) { clearTimeout(silencio); silencio = null; }
    };

    // Equipos configurados sin Enter al final: tras un silencio, se evalúa lo leído. Sin Enter no
    // hay una señal de fin, así que además tiene que calzar con una etiqueta real.
    const esperarSilencio = () => {
      cancelarSilencio();
      silencio = setTimeout(() => {
        silencio = null;
        // Sin vaciar si no calza: puede ser una pausa del equipo en medio de la lectura, y el resto
        // (con su Enter) todavía viene. Ver `puedeSerLecturaLenta`.
        const { lectura } = lecturaDe(rafaga.mirar(), true);
        if (lectura) { rafaga.descartar(); entregar(lectura); }
      }, LECTOR.silencioMs);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter' || e.key === 'Tab') {
        cancelarSilencio();
        enterAtendido = e.key === 'Enter';
        const { lectura, rapidaAjena } = lecturaDe(rafaga.cerrarConLenta(), false);
        if (lectura) {
          e.preventDefault();
          e.stopImmediatePropagation();
          entregar(lectura);
          return;
        }
        if (rapidaAjena) return; // lectura en otro campo: sigue su camino normal
        if (e.key === 'Enter' && avanzarCampo(e.target)) e.preventDefault();
        return;
      }
      if (e.key.length === 1) {
        rafaga.agregar(e.key, horaDe(e), marcar);
        teclaSumada = true;
        horaTeclaIme = null;
        esperarSilencio();
        return;
      }
      // "Unidentified" / "Process": el carácter llega en beforeinput.
      teclaSumada = false;
      horaTeclaIme = horaDe(e);
    };

    const onBeforeInput = (e: Event) => {
      const ie = e as InputEvent;
      if (teclaSumada) { teclaSumada = false; return; }
      if (!ie.data) return;
      rafaga.agregar(ie.data, horaTeclaIme ?? horaDe(ie), marcar);
      horaTeclaIme = null;
      if (/[\r\n]/.test(ie.data)) {
        cancelarSilencio();
        const { lectura } = lecturaDe(rafaga.cerrarConLenta(), false);
        if (lectura) { ie.preventDefault(); entregar(lectura); }
        return;
      }
      esperarSilencio();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      teclaSumada = false;
      if (e.key !== 'Enter' && e.keyCode !== 13) return;
      if (enterAtendido) { enterAtendido = false; return; }
      // El keydown del Enter llegó sin identificar (IME): se atiende acá.
      cancelarSilencio();
      const { lectura, rapidaAjena } = lecturaDe(rafaga.cerrarConLenta(), false);
      if (lectura) entregar(lectura);
      else if (!rapidaAjena) avanzarCampo(e.target);
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('beforeinput', onBeforeInput, true);
    window.addEventListener('keyup', onKeyUp, true);
    const desmontarReceptor = montarReceptor();
    return () => {
      desmontarReceptor();
      cancelarSilencio();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('beforeinput', onBeforeInput, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [activo]);
}
