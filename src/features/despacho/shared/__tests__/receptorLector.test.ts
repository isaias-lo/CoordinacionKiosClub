import { describe, it, expect } from 'vitest';
import { esHandheld, receptorDebeTomarFoco, type FocoVisto } from '../receptorLector';

const ANDROID = 'Mozilla/5.0 (Linux; Android 11; PDA) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const ESCRITORIO = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';

const foco = (f: Partial<FocoVisto>): FocoVisto => ({ esReceptor: false, escribe: false, enDialogo: false, ...f });

describe('esHandheld', () => {
  it('Android táctil sí', () => expect(esHandheld(ANDROID, true)).toBe(true));
  it('escritorio, iPhone o Android con mouse no', () => {
    expect(esHandheld(ESCRITORIO, false)).toBe(false);
    expect(esHandheld(IPHONE, true)).toBe(false);
    expect(esHandheld(ANDROID, false)).toBe(false);
  });
});

describe('receptorDebeTomarFoco', () => {
  const base = { handheld: true, visible: true };

  it('tienda terminada: el foco quedó en <body> → lo toma', () => {
    expect(receptorDebeTomarFoco({ ...base, foco: null })).toBe(true);
  });

  it('el foco en un botón o en el título de la tienda → lo toma (ahí la pistola no puede pegar)', () => {
    expect(receptorDebeTomarFoco({ ...base, foco: foco({}) })).toBe(true);
  });

  it('no le quita el cursor a un campo que escribe (Peso, buscador, Guía, una lista)', () => {
    expect(receptorDebeTomarFoco({ ...base, foco: foco({ escribe: true }) })).toBe(false);
  });

  it('no se mete en un diálogo abierto', () => {
    expect(receptorDebeTomarFoco({ ...base, foco: foco({ enDialogo: true }) })).toBe(false);
  });

  it('si ya lo tiene, nada', () => {
    expect(receptorDebeTomarFoco({ ...base, foco: foco({ esReceptor: true }) })).toBe(false);
  });

  it('fuera de la handheld o con la página oculta, nunca', () => {
    expect(receptorDebeTomarFoco({ handheld: false, visible: true, foco: null })).toBe(false);
    expect(receptorDebeTomarFoco({ handheld: true, visible: false, foco: null })).toBe(false);
  });
});
