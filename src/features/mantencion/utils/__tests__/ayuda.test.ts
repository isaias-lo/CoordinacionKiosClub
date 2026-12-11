import { describe, it, expect } from 'vitest';
import {
  AYUDA, AYUDA_CERRADA, ETAPAS, PANTALLAS_AYUDA, ayudaAbierta, claveAyuda, esPantallaAyuda, recorrido,
} from '../ayuda';
import { ETIQUETA_MOTIVO, MOTIVOS_ESPERA } from '../../tipos';

describe('AYUDA: los textos de cada pantalla', () => {
  it('cada pantalla tiene título y exactamente tres pasos con texto', () => {
    for (const p of PANTALLAS_AYUDA) {
      expect(AYUDA[p].titulo.trim()).not.toBe('');
      expect(AYUDA[p].pasos).toHaveLength(3);
      for (const paso of AYUDA[p].pasos) expect(paso.trim().length).toBeGreaterThan(10);
    }
  });

  it('la etapa de cada pantalla existe en el recorrido (o es 0, la vista de la tienda)', () => {
    for (const p of PANTALLAS_AYUDA) {
      expect(AYUDA[p].etapa).toBeGreaterThanOrEqual(0);
      expect(AYUDA[p].etapa).toBeLessThanOrEqual(ETAPAS.length);
    }
  });

  it('el aviso rojo del Tablero NO se atribuye a la antigüedad (la antigüedad es ámbar)', () => {
    const paso = AYUDA.tablero.pasos[2];
    const rojo = paso.slice(paso.indexOf('Rojo'), paso.indexOf('Ámbar'));
    expect(rojo).not.toMatch(/antigua/);
    expect(paso.slice(paso.indexOf('Ámbar'))).toMatch(/antigua/);
  });

  it('En espera nombra todos los motivos que existen', () => {
    const texto = AYUDA.espera.pasos[0].toLowerCase();
    const palabra: Record<(typeof MOTIVOS_ESPERA)[number], string> = {
      material: 'material', compra: 'compra', aprobacion: 'aprobación', proveedor: 'proveedor', permiso: 'permiso',
    };
    for (const m of MOTIVOS_ESPERA) {
      expect(ETIQUETA_MOTIVO[m]).toBeDefined();
      expect(texto).toContain(palabra[m]);
    }
  });
});

describe('esPantallaAyuda', () => {
  it('reconoce las pantallas con ayuda', () => {
    expect(esPantallaAyuda('tablero')).toBe(true);
    expect(esPantallaAyuda('nueva')).toBe(true);
  });

  it('Ajustes no tiene ayuda, ni lo que no es texto', () => {
    expect(esPantallaAyuda('ajustes')).toBe(false);
    expect(esPantallaAyuda(null)).toBe(false);
    expect(esPantallaAyuda(3)).toBe(false);
  });
});

describe('recorrido', () => {
  it('son cinco etapas numeradas de 1 a 5', () => {
    expect(recorrido('tablero').map(e => e.n)).toEqual([1, 2, 3, 4, 5]);
  });

  it('Por revisar marca solo su etapa (la 2)', () => {
    const r = recorrido('revisar');
    expect(r.filter(e => e.aqui).map(e => e.n)).toEqual([2]);
    expect(r.every(e => e.ramaAqui === null)).toBe(true);
  });

  it('En espera marca su desvío del Tablero, no la etapa del Tablero', () => {
    const r = recorrido('espera');
    expect(r.some(e => e.aqui)).toBe(false);
    expect(r.find(e => e.n === 3)?.ramaAqui).toBe('espera');
  });

  it('Materiales marca el desvío de En espera: lo que falta deja la solicitud en espera', () => {
    expect(recorrido('materiales').find(e => e.n === 3)?.ramaAqui).toBe('espera');
  });

  it('Por cerrar es el cierre (la etapa 5)', () => {
    expect(recorrido('cerrar').find(e => e.aqui)?.n).toBe(5);
  });

  it('Taller marca su desvío', () => {
    expect(recorrido('taller').find(e => e.n === 3)?.ramaAqui).toBe('taller');
  });

  it('Mis solicitudes no marca ninguna etapa: es la vista de la tienda sobre todo el recorrido', () => {
    const r = recorrido('mis');
    expect(r.some(e => e.aqui || e.ramaAqui)).toBe(false);
  });

  it('Nueva solicitud e Ingresar visita son la primera etapa', () => {
    expect(recorrido('nueva').find(e => e.aqui)?.n).toBe(1);
    expect(recorrido('visita').find(e => e.aqui)?.n).toBe(1);
  });

  it('ya no queda ninguna etapa marcada como Fase 2: técnico y cierre existen (11/12/2026)', () => {
    expect(recorrido('tablero').filter(e => e.fase2).map(e => e.titulo)).toEqual([]);
  });
});

describe('claveAyuda', () => {
  it('distingue persona y pantalla', () => {
    const a = claveAyuda('u1', 'tablero');
    expect(claveAyuda('u2', 'tablero')).not.toBe(a);
    expect(claveAyuda('u1', 'taller')).not.toBe(a);
    expect(claveAyuda('u1', 'tablero')).toBe(a);
  });

  it('sin persona usa una clave común, no una vacía', () => {
    expect(claveAyuda(null, 'mis')).toBe(claveAyuda(undefined, 'mis'));
    expect(claveAyuda('   ', 'mis')).toBe(claveAyuda(null, 'mis'));
    expect(claveAyuda(null, 'mis')).toContain('sin-sesion');
  });
});

describe('ayudaAbierta', () => {
  it('la primera vez (nada guardado) arranca abierta', () => {
    expect(ayudaAbierta(null)).toBe(true);
    expect(ayudaAbierta(undefined)).toBe(true);
  });

  it('después de «Entendido» arranca cerrada', () => {
    expect(ayudaAbierta(AYUDA_CERRADA)).toBe(false);
  });

  it('un valor que no se reconoce abre: ante la duda, se muestra', () => {
    expect(ayudaAbierta('basura')).toBe(true);
  });
});
