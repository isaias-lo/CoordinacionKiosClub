import { describe, it, expect } from 'vitest';
import { buildActividadMensaje, ordenToLabel, ACCIONES_ACTIVIDAD } from '../actividad';

describe('ordenToLabel', () => {
  it('convierte orden interno a etiqueta', () => {
    expect(ordenToLabel('pallet1')).toBe('P1');
    expect(ordenToLabel('bulto2')).toBe('B2');
    expect(ordenToLabel('contenedor1')).toBe('C1');
    expect(ordenToLabel('chocolate3')).toBe('CH3');
  });
  it('deja P1 tal cual si ya viene con letra', () => {
    expect(ordenToLabel('P1')).toBe('P1');
    expect(ordenToLabel('1B')).toBe('1B'); // no matchea el patrón letra+número
  });

  it('la adquisición es A y el web/retiro es W', () => {
    // Hueco que dejó el #611: al darles su propia clase, `ordenNacional` pasó a escribir
    // `adquisicion3` / `webretiro2`, y este mapa no los conocía. La bitácora decía
    // "Ingresó adquisicion3" en vez de "Ingresó A3" — el nombre interno crudo, delante de la gente.
    expect(ordenToLabel('adquisicion1')).toBe('A1');
    expect(ordenToLabel('adquisicion3')).toBe('A3');
    expect(ordenToLabel('webretiro2')).toBe('W2');
  });
});

describe('buildActividadMensaje', () => {
  it('registrar_item con peso y tienda', () => {
    expect(buildActividadMensaje('registrar_item', {
      fuente: 'rmcosta', tiendaCod: '33CON', tiendaNombre: 'Concón', label: 'P1', peso: 150,
    })).toBe('Ingresó P1 · 150kg en 33CON Concón');
  });

  it('registrar_item sin peso', () => {
    expect(buildActividadMensaje('registrar_item', {
      fuente: 'nacional', tiendaCod: '43CUR', label: 'B2',
    })).toBe('Ingresó B2 en 43CUR');
  });

  it('unificar arma "P3 con P1"', () => {
    expect(buildActividadMensaje('unificar', {
      fuente: 'rmcosta', tiendaCod: '33CON', tiendaNombre: 'Concón', sourceLabel: 'P3', label: 'P1',
    })).toBe('Unificó P3 con P1 en 33CON Concón');
  });

  it('sumar con delta de peso', () => {
    expect(buildActividadMensaje('sumar', {
      fuente: 'nacional', tiendaCod: '43CUR', sourceLabel: 'bulto', label: 'P1', peso: 20,
    })).toBe('Sumó bulto a P1 en 43CUR (+20kg)');
  });

  it('eliminar_item', () => {
    expect(buildActividadMensaje('eliminar_item', {
      fuente: 'rmcosta', tiendaCod: '33CON', label: 'P2',
    })).toBe('Eliminó P2 en 33CON');
  });

  it('registrar_dia con resumen', () => {
    expect(buildActividadMensaje('registrar_dia', {
      fuente: 'nacional', tiendas: 5, pallets: 12, bultos: 3,
    })).toBe('Registró el despacho NACIONAL — 5 tiendas · 12 pallets · 3 bultos');
  });

  it('registrar_dia RM/Costa sin resumen', () => {
    expect(buildActividadMensaje('registrar_dia', { fuente: 'rmcosta' }))
      .toBe('Registró el despacho RM/Costa');
  });

  it('registrar_dia desde el aviso del borrador lo dice', () => {
    expect(buildActividadMensaje('registrar_dia', { fuente: 'rmcosta', via: 'borrador', tiendas: 2 }))
      .toBe('Registró el despacho RM/Costa — 2 tiendas (desde el aviso del día sin registrar)');
  });

  it('registrar_dia desde el Resumen se lee como siempre', () => {
    expect(buildActividadMensaje('registrar_dia', { fuente: 'nacional', via: 'resumen', tiendas: 1 }))
      .toBe('Registró el despacho NACIONAL — 1 tiendas');
  });

  it('registrar_dia de lo pesado sin registrar cuenta unidades y tiendas', () => {
    expect(buildActividadMensaje('registrar_dia', { fuente: 'nacional', via: 'pesado_sin_registrar', unidades: 5, tiendas: 3 }))
      .toBe('Registró 5 unidades pesadas que faltaban en el despacho NACIONAL — 3 tiendas');
    expect(buildActividadMensaje('registrar_dia', { fuente: 'rmcosta', via: 'pesado_sin_registrar', unidades: 1, tiendas: 1 }))
      .toBe('Registró 1 unidad pesada que faltaba en el despacho RM/Costa — 1 tienda');
  });

  it('lectura_pistola buena dice «leída»', () => {
    expect(buildActividadMensaje('lectura_pistola', { fuente: 'rmcosta', label: '15174', sourceLabel: 'leida' }))
      .toBe('Pistola: 15174 leída');
  });

  it('editar_item con peso antes y después dice el cambio', () => {
    expect(buildActividadMensaje('editar_item', { fuente: 'nacional', label: 'P2', peso: 260, pesoPrevio: 250 }))
      .toBe('Editó P2 (250kg → 260kg)');
    expect(buildActividadMensaje('editar_item', { fuente: 'nacional', label: 'P2', peso: 250, pesoPrevio: 250 }))
      .toBe('Editó P2');
  });

  it('sin tienda no agrega " en ..."', () => {
    expect(buildActividadMensaje('editar_item', { fuente: 'rmcosta', label: 'P1' }))
      .toBe('Editó P1');
  });

  it('reingreso muestra el peso anterior y el nuevo', () => {
    expect(buildActividadMensaje('reingreso', {
      fuente: 'rmcosta', tiendaCod: '33CON', label: 'B2', pesoPrevio: 24, peso: 24.5,
    })).toBe('Reingresó B2 — ya estaba pesado (24kg → 24.5kg) en 33CON');
  });
});

describe('buildActividadMensaje · revertir', () => {
  const base = { fuente: 'rmcosta' as const, tiendaCod: '16PQA' };

  it('una suma revertida dice qué se separó de qué', () => {
    expect(buildActividadMensaje('revertir', { ...base, revierte: 'suma', sourceLabel: 'CH3', label: 'P1' }))
      .toBe('Revirtió la suma de CH3 a P1 en 16PQA');
  });

  it('un borrado revertido nombra lo que volvió', () => {
    expect(buildActividadMensaje('revertir', { ...base, revierte: 'borrado', label: 'CH3' }))
      .toBe('Revirtió el borrado de CH3 en 16PQA');
  });

  it('una unificación revertida nombra a los dos pallets', () => {
    expect(buildActividadMensaje('revertir', { ...base, revierte: 'unificacion', sourceLabel: 'P3', label: 'P1' }))
      .toBe('Revirtió la unificación de P3 con P1 en 16PQA');
  });

  it('sin saber qué se revirtió, no inventa: lo trata como borrado genérico', () => {
    expect(buildActividadMensaje('revertir', { fuente: 'nacional' })).toBe('Revirtió el borrado de ítem');
  });
});

describe('ACCIONES_ACTIVIDAD', () => {
  it('toda acción de la lista tiene su frase — ninguna cae al vacío', () => {
    for (const a of ACCIONES_ACTIVIDAD) {
      expect(buildActividadMensaje(a, { fuente: 'rmcosta' })).toBeTruthy();
    }
  });

  it('incluye revertir, que la API tiene que aceptar', () => {
    expect(ACCIONES_ACTIVIDAD).toContain('revertir');
  });
});
