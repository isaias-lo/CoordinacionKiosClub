import { describe, it, expect } from 'vitest';
import {
  claveDeTarjeta, conNombresDePicking, etiquetasPorTarjeta, quienDiceLaEtiqueta,
} from '../nombreDePicking';
import { conCorrecciones, type FilaGuardada } from '../conCorrecciones';
import { movimientosDesdeOdoo } from '../desdeOdoo';
import type { MovimientoPlanilla } from '../armarPlanilla';
import type { ExtraPlanilla } from '../extrasPlanilla';
import { elegibles, type PersonaPicking } from '../../ajustes/personasPicking';

// Las cuentas y los nombres son los de la Planilla del 01/12/2026.
const DUENOS = {
  'Supervisor Web': 'Francisca Marivil',
  'Pickers 8': 'Gaston Canales',
  'Pickers 13': 'Valentina Conejera',
  'Pickers 6': 'Juliette Mendoza',
  'Isaac Henriquez': '',          // sin dueño desde el 02/12: la usan los apoyos
};
const persona = (id: number, nombre: string, apoyo = true, area: PersonaPicking['area'] = 'Web'): PersonaPicking =>
  ({ id, nombre, clave: nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(), apoyo, area, activo: true });
const LISTA = elegibles(DUENOS, [
  persona(1, 'Manuel Castillo', true, 'Control interno'),
  persona(2, 'Benjamín Leiva'),
  persona(3, 'Johan Cáceres', true, 'Etiquetado'),
]);

function mov(p: Partial<MovimientoPlanilla> = {}): MovimientoPlanilla & { ref: string } {
  return {
    ref: '99REC/DT/156918', cod: '59EGN', seccion: 'Comida', registros: 41,
    picker: 'Isaac Henriquez', cuenta: 'Isaac Henriquez',
    asignadoEn: '2026-12-01 13:20:00', validadoEn: '2026-12-01 13:39:00', estado: 'done', ...p,
  } as MovimientoPlanilla & { ref: string };
}
const etiquetas = (pares: Record<string, string>) => new Map(Object.entries(pares));

describe('claveDeTarjeta', () => {
  it('arma la misma llave que la tarjeta de Picking: tienda y cuenta en minúscula', () => {
    expect(claveDeTarjeta('59EGN', 'Isaac Henriquez')).toBe('59EGN__isaac henriquez');
  });
  it('no depende de cómo venga escrita la cuenta ni la tienda', () => {
    expect(claveDeTarjeta(' 23peñ', '  Control Interno ')).toBe('23PEÑ__control interno');
  });
});

describe('etiquetasPorTarjeta', () => {
  it('toma el nombre de cada tarjeta', () => {
    const m = etiquetasPorTarjeta([
      { state_key: '59EGN__isaac henriquez', picker_label: 'MANUEL CASTILLO (APOYO)', tipo: 'P' },
    ]);
    expect([...m]).toEqual([['59EGN__isaac henriquez', 'MANUEL CASTILLO (APOYO)']]);
  });
  it('lo que no es un nombre no entra: batch, peso, progreso de Odoo, tienda terminada', () => {
    const m = etiquetasPorTarjeta([
      { state_key: '59EGN__pickers 13::batch', picker_label: '4417', tipo: 'batch' },
      { state_key: '59EGN__pickers 13', picker_label: '4415', tipo: 'batch' },   // fila vieja, sin sufijo
      { state_key: '59EGN__pickers 13::peso-total-CH', picker_label: '{"total":12}', tipo: 'peso-total-CH' },
      { state_key: '59EGN', picker_label: '12/30', tipo: 'odoo-progress' },
      { state_key: '59EGN::tienda-terminada', picker_label: 'si', tipo: 'tienda-terminada' },
    ]);
    expect(m.size).toBe(0);
  });
  it('una etiqueta vacía no es un nombre, y una clave sin tienda no es una tarjeta', () => {
    const m = etiquetasPorTarjeta([
      { state_key: '59EGN__pickers 13', picker_label: '   ', tipo: 'P' },
      { state_key: '__pickers 13', picker_label: 'Valentina Conejera', tipo: 'P' },
      { state_key: 'pickers 13', picker_label: 'Valentina Conejera', tipo: 'P' },
    ]);
    expect(m.size).toBe(0);
  });
  it('sin `tipo` cuenta como nombre, que es el uso original de la tabla', () => {
    const m = etiquetasPorTarjeta([{ state_key: '02SCL__supervisor web', picker_label: 'Benjamin Leiva' }]);
    expect(m.get('02SCL__supervisor web')).toBe('Benjamin Leiva');
  });
});

describe('quienDiceLaEtiqueta', () => {
  it('lo escrito a mano y lo elegido en el selector dan la misma persona de la lista', () => {
    const esperado = { persona: 'Manuel Castillo', apoyo: true, enLista: true };
    expect(quienDiceLaEtiqueta('MANUEL CASTILLO (APOYO)', LISTA)).toEqual(esperado);
    expect(quienDiceLaEtiqueta('MANUEL CASTILLO APOYO)', LISTA)).toEqual(esperado);
    expect(quienDiceLaEtiqueta('Manuel Castillo (Apoyo)', LISTA)).toEqual(esperado);
  });
  it('el nombre sale como está en la lista, con sus tildes', () => {
    expect(quienDiceLaEtiqueta('BENJAMIN LEIVA (APOYO)', LISTA)?.persona).toBe('Benjamín Leiva');
  });
  it('un dueño de cuenta también es de la lista, y no es apoyo', () => {
    expect(quienDiceLaEtiqueta('GASTON CANALES', LISTA)).toEqual({ persona: 'Gaston Canales', apoyo: false, enLista: true });
  });
  it('alguien que no está en la lista sale igual, limpio', () => {
    expect(quienDiceLaEtiqueta('VALERIA VERGARA', LISTA)).toEqual({ persona: 'Valeria Vergara', apoyo: false, enLista: false });
    expect(quienDiceLaEtiqueta(' valeria vergara', LISTA)?.persona).toBe('Valeria Vergara');
  });
  it('si lo escrito dice «apoyo», es apoyo aunque todavía no esté cargado', () => {
    expect(quienDiceLaEtiqueta('JOSHUA ORTIZ (APOYO)', LISTA)).toEqual({ persona: 'Joshua Ortiz', apoyo: true, enLista: false });
  });
  it('«apoyo» dentro de otra palabra no lo marca', () => {
    expect(quienDiceLaEtiqueta('APOYOLA PEREZ', LISTA)?.apoyo).toBe(false);
  });
  it('dos personas en una etiqueta no se parten ni se adivinan: sale lo escrito', () => {
    expect(quienDiceLaEtiqueta('Marjorie Arriagada y Steven', LISTA))
      .toEqual({ persona: 'Marjorie Arriagada y Steven', apoyo: false, enLista: false });
  });
  it('una etiqueta que solo dice «(APOYO)» no dice quién', () => {
    expect(quienDiceLaEtiqueta('(APOYO)', LISTA)).toBeNull();
    expect(quienDiceLaEtiqueta('  ', LISTA)).toBeNull();
  });
  it('sin lista cargada, lo escrito igual se muestra', () => {
    expect(quienDiceLaEtiqueta('MANUEL CASTILLO (APOYO)', [])).toEqual({ persona: 'Manuel Castillo', apoyo: true, enLista: false });
  });
});

describe('conNombresDePicking', () => {
  it('pone en la Planilla a quien eligieron en la tarjeta de esa tienda y cuenta', () => {
    const [m] = conNombresDePicking([mov()], etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(m).toMatchObject({ picker: 'Manuel Castillo', apoyo: true, desdePicking: true, cuenta: 'Isaac Henriquez' });
  });
  it('reemplaza al dueño de la cuenta cuando la tarjeta dice otra persona', () => {
    const [m] = conNombresDePicking(
      [mov({ cod: '02SCL', picker: 'Francisca Marivil', cuenta: 'Supervisor Web' })],
      etiquetas({ '02SCL__supervisor web': 'BENJAMIN LEIVA (APOYO)' }), LISTA);
    expect(m).toMatchObject({ picker: 'Benjamín Leiva', apoyo: true, desdePicking: true });
  });
  it('si la tarjeta dice el mismo dueño, no marca nada', () => {
    const [m] = conNombresDePicking(
      [mov({ cod: '22LGN', picker: 'Gaston Canales', cuenta: 'Pickers 8' })],
      etiquetas({ '22LGN__pickers 8': 'GASTON CANALES' }), LISTA);
    expect(m.desdePicking).toBeUndefined();
    expect(m.picker).toBe('Gaston Canales');
  });
  it('alguien que no está en la lista también entra: es quien usó la pistola', () => {
    const [m] = conNombresDePicking(
      [mov({ cod: '06MQH', picker: 'Francisca Marivil', cuenta: 'Supervisor Web' })],
      etiquetas({ '06MQH__supervisor web': 'CONSTANZA HUINCA' }), LISTA);
    expect(m).toMatchObject({ picker: 'Constanza Huinca', apoyo: false, desdePicking: true });
  });
  it('la tarjeta de OTRA tienda con la misma cuenta no se mezcla', () => {
    const [m] = conNombresDePicking([mov({ cod: '13PIE' })], etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(m.picker).toBe('Isaac Henriquez');
    expect(m.desdePicking).toBeUndefined();
  });
  it('la cuenta se cruza sin importar las mayúsculas de Odoo', () => {
    const [m] = conNombresDePicking(
      [mov({ cod: '11ILC', picker: 'Control Interno', cuenta: 'Control Interno' })],
      etiquetas({ '11ILC__control interno': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(m.picker).toBe('Manuel Castillo');
  });
  it('una línea agregada a mano no tiene cuenta ni tarjeta: queda igual', () => {
    const aMano = { ...mov({ picker: 'Juliette Mendoza' }), cuenta: undefined, ref: undefined };
    const [m] = conNombresDePicking([aMano], etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(m.picker).toBe('Juliette Mendoza');
  });
  it('no modifica lo que recibe', () => {
    const entrada = [mov()];
    conNombresDePicking(entrada, etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(entrada[0].picker).toBe('Isaac Henriquez');
  });
});

describe('conNombresDePicking: la corrección de la Planilla manda', () => {
  const guardada = (p: Partial<FilaGuardada>): FilaGuardada => ({
    id: 7, ref: '99REC/DT/156918', cod: '59EGN', seccion: 'Comida', registrosOdoo: 41, pickerOdoo: 'Isaac Henriquez',
    asignadoEn: null, registros: null, picker: null, ...p,
  });
  const tarjeta = etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' });

  it('si el coordinador corrigió el nombre, Picking no lo pisa', () => {
    const corregidos = conCorrecciones([mov()], [guardada({ picker: 'Juliette Mendoza' })]);
    const [m] = conNombresDePicking(corregidos, tarjeta, LISTA);
    expect(m.picker).toBe('Juliette Mendoza');
    expect(m.desdePicking).toBeUndefined();
  });
  it('si corrigió solo el número, el nombre sí sale de Picking', () => {
    const corregidos = conCorrecciones([mov()], [guardada({ registros: 40 })]);
    const [m] = conNombresDePicking(corregidos, tarjeta, LISTA);
    expect(m).toMatchObject({ registros: 40, picker: 'Manuel Castillo', desdePicking: true });
  });
  it('un nombre corregido que es de apoyo lleva su marca igual', () => {
    const corregidos = conCorrecciones([mov()], [guardada({ picker: 'Johan Cáceres' })]);
    const [m] = conNombresDePicking(corregidos, new Map(), LISTA);
    expect(m).toMatchObject({ picker: 'Johan Cáceres', apoyo: true });
    expect(m.desdePicking).toBeUndefined();
  });
});

describe('conNombresDePicking: los extras', () => {
  it('un Agregado de esa tienda y cuenta toma el mismo nombre que las secciones', () => {
    const x: ExtraPlanilla = {
      ref: '99REC/DT/157001', cod: '59EGN', tipo: 'Agregado', etiqueta: 'Cheaf', seccion: null,
      especialidad: 'Seco', origin: 'Agregado Cheaf 59EGN 01/12/2026', registros: 3,
      picker: 'Isaac Henriquez', cuenta: 'Isaac Henriquez', estado: 'done', asignadoEn: null, validadoEn: null,
    };
    const [y] = conNombresDePicking([x], etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(y).toMatchObject({ picker: 'Manuel Castillo', apoyo: true, desdePicking: true, tipo: 'Agregado' });
  });
});

describe('de Odoo a la Planilla, con la tarjeta de Picking', () => {
  it('una tienda con Ñ calza aunque Odoo la escriba sin ella', () => {
    // Picking arma la llave con el código del catálogo («23PEÑ») y Odoo a veces escribe «23PEN»:
    // `resolveStoreCode` canoniza, y sin eso el nombre de la tarjeta no llegaría nunca a la celda.
    const vivos = movimientosDesdeOdoo([{
      ref: '99REC/DT/156950', origin: 'Abastecimiento Comida 23PEN 01/12/2026', estado: 'done', registros: 52,
      responsable: 'Isaac Henriquez', asignadoEn: null, validadoEn: null, dia: '2026-12-01',
      toLocation: '', partner: '',
    }], DUENOS, new Map([['23PEÑ', '2026-12-01']]));
    const filas = [{ state_key: '23PEÑ__isaac henriquez', picker_label: 'JOSHUA ORTIZ (APOYO)', tipo: 'P' }];
    const [m] = conNombresDePicking(vivos, etiquetasPorTarjeta(filas), LISTA);
    expect(m).toMatchObject({ cod: '23PEÑ', picker: 'Joshua Ortiz', apoyo: true, desdePicking: true });
  });
});
