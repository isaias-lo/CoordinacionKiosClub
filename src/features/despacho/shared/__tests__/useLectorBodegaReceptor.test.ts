// @vitest-environment jsdom
// Tienda terminada en la handheld (Isaias, 15/12/2026): todos los campos apagados, el cursor en
// ningún lado, y una pistola que PEGA el código en el campo con cursor en vez de teclearlo. Antes
// la lectura no llegaba a ninguna parte; ahora la recibe el campo invisible y el lector la entrega.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useLectorBodega } from '../useLectorBodega';
import { ATRIBUTO_RECEPTOR, ESPERA_FOCO_MS } from '../receptorLector';
import { LECTOR } from '../lectorBodega';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ANDROID = 'Mozilla/5.0 (Linux; Android 11; PDA) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
const ETIQUETA = 'P130PHU21102026P';
let root: Root | null = null;

function simular(ua: string, tactil: boolean) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
  window.matchMedia = ((q: string) => ({ matches: tactil && q === '(pointer: coarse)', media: q })) as unknown as typeof window.matchMedia;
}

function montar(activo = true) {
  const leidas: string[] = [];
  function Pantalla({ on }: { on: boolean }) {
    useLectorBodega({ activo: on, reconoce: c => c === ETIQUETA, alEscanear: c => { leidas.push(c); } });
    return null;
  }
  const div = document.createElement('div');
  root = createRoot(div);
  act(() => { root!.render(React.createElement(Pantalla, { on: activo })); });
  return { leidas, rerender: (on: boolean) => act(() => { root!.render(React.createElement(Pantalla, { on })); }) };
}

const receptor = () => document.querySelector<HTMLInputElement>(`[${ATRIBUTO_RECEPTOR}]`);

/** Lo que hace la pistola en modo «Entrada de enfoque»: pega el código entero en el campo con cursor. */
function pegar(texto: string) {
  const el = document.activeElement;
  const e = new InputEvent('beforeinput', { data: texto, inputType: 'insertText', bubbles: true, cancelable: true });
  (el ?? window).dispatchEvent(e);
  if (!e.defaultPrevented && el instanceof HTMLInputElement) {
    el.value += texto.replace(/[\r\n]/g, '');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  act(() => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useLectorBodega · receptor de la handheld', () => {
  it('sin ningún campo con cursor, el receptor lo toma y la lectura pegada llega', () => {
    simular(ANDROID, true);
    const { leidas } = montar();
    const r = receptor();
    expect(r).not.toBeNull();
    expect(document.activeElement).toBe(r);
    expect(r!.getAttribute('inputmode')).toBe('none');

    pegar(ETIQUETA);
    act(() => { vi.advanceTimersByTime(LECTOR.silencioMs + 10); });
    expect(leidas).toEqual([ETIQUETA]);
    expect(r!.value).toBe('');
  });

  it('con Enter al final también llega', () => {
    simular(ANDROID, true);
    const { leidas } = montar();
    pegar(`${ETIQUETA}\n`);
    expect(leidas).toEqual([ETIQUETA]);
  });

  it('el campo terminado se apaga con el cursor adentro → el receptor lo recupera', () => {
    simular(ANDROID, true);
    montar();
    const peso = document.createElement('input');
    peso.setAttribute('data-campo', 'peso');
    document.body.appendChild(peso);
    peso.focus();
    act(() => { vi.advanceTimersByTime(ESPERA_FOCO_MS + 10); });
    // No le quita el cursor a Peso.
    expect(document.activeElement).toBe(peso);
    // La tienda se termina: el campo se va con el cursor adentro (sin evento en Chrome).
    peso.remove();
    act(() => { vi.advanceTimersByTime(1000 + ESPERA_FOCO_MS + 10); });
    expect(document.activeElement).toBe(receptor());
  });

  it('un botón con foco (el título, «Volver») no se queda con la lectura', () => {
    simular(ANDROID, true);
    montar();
    const b = document.createElement('button');
    document.body.appendChild(b);
    b.focus();
    act(() => { vi.advanceTimersByTime(ESPERA_FOCO_MS + 10); });
    expect(document.activeElement).toBe(receptor());
  });

  it('no se mete en un diálogo', () => {
    simular(ANDROID, true);
    montar();
    const d = document.createElement('div');
    d.setAttribute('role', 'alertdialog');
    const b = document.createElement('button');
    d.appendChild(b);
    document.body.appendChild(d);
    b.focus();
    act(() => { vi.advanceTimersByTime(ESPERA_FOCO_MS + 10); });
    expect(document.activeElement).toBe(b);
  });

  it('con un diálogo de Bodega abierto (lector apagado) no hay receptor', () => {
    simular(ANDROID, true);
    const { rerender } = montar();
    expect(receptor()).not.toBeNull();
    rerender(false);
    expect(receptor()).toBeNull();
  });

  it('en escritorio no hay receptor (la barra espaciadora sigue desplazando la página)', () => {
    simular('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120', false);
    montar();
    expect(receptor()).toBeNull();
  });
});
