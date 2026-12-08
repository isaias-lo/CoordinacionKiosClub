import { describe, it, expect } from 'vitest';
import {
  contarAuditorias, contarEstados, describirEstados, estadoDeTienda, estadoPorCod, textoEstado,
} from '../estadoTienda';
import { armarPlanilla, type FilaPlanilla, type MovimientoPlanilla } from '../armarPlanilla';
import type { AuditorCelda } from '../auditores';

function mov(p: Partial<MovimientoPlanilla> = {}): MovimientoPlanilla {
  return {
    cod: '39PSB', seccion: 'Comida', registros: 99, picker: 'Fabian Hernandez',
    asignadoEn: '2026-12-02 11:24:00', validadoEn: '2026-12-02 13:24:00', estado: 'done', ...p,
  };
}
const TIENDAS = [{ cod: '39PSB', zona: 'norte' as const }, { cod: '63CAL', zona: 'norte' as const },
                 { cod: '19SUB', zona: 'mall' as const }, { cod: '16PQA', zona: 'mall' as const },
                 { cod: '75PUC', zona: 'rm' as const }];
const fila = (movs: MovimientoPlanilla[], cod: string): FilaPlanilla =>
  armarPlanilla(movs, TIENDAS).filas.find(f => f.cod === cod)!;

describe('estadoDeTienda', () => {
  it('todo validado: lista', () => {
    expect(estadoDeTienda(fila([mov({}), mov({ seccion: 'Aseo', registros: 24 })], '39PSB'))).toBe('lista');
  });

  it('nada asignado: sin empezar', () => {
    const sin = { picker: '', asignadoEn: null, validadoEn: null, estado: 'assigned' };
    expect(estadoDeTienda(fila([mov({ cod: '19SUB', ...sin }), mov({ cod: '19SUB', seccion: 'Hogar', ...sin })], '19SUB')))
      .toBe('sin-empezar');
  });

  it('algo asignado y sin validar: en curso', () => {
    expect(estadoDeTienda(fila([mov({ cod: '16PQA', validadoEn: null, estado: 'assigned' })], '16PQA'))).toBe('en-curso');
  });

  it('validado con un resto (↳) sin asignar: en curso, no lista ni sin empezar', () => {
    // El caso de 63CAL el 02/12: el original validado y Odoo creó el resto de 1 sin responsable.
    const resto = mov({ cod: '63CAL', registros: 1, picker: '', asignadoEn: null, validadoEn: null,
                        estado: 'assigned', backorderDe: { ref: '99REC/DT/1', registros: 208 } });
    expect(estadoDeTienda(fila([mov({ cod: '63CAL', registros: 208 }), resto], '63CAL'))).toBe('en-curso');
  });

  it('sin carga: no tiene estado', () => {
    expect(estadoDeTienda(fila([mov({})], '75PUC'))).toBeNull();
  });
});

describe('contarEstados y estadoPorCod', () => {
  const p = armarPlanilla([
    mov({}),
    mov({ cod: '16PQA', validadoEn: null, estado: 'assigned' }),
    mov({ cod: '19SUB', picker: '', asignadoEn: null, validadoEn: null, estado: 'assigned' }),
  ], TIENDAS);

  it('cuenta cada tienda una vez y deja fuera las que no tienen carga', () => {
    expect(contarEstados(p)).toEqual({ lista: 1, 'en-curso': 1, 'sin-empezar': 1 });
  });

  it('el estado por código sirve para filtrar la vista Detalle', () => {
    const m = estadoPorCod(p);
    expect(m.get('39PSB')).toBe('lista');
    expect(m.get('16PQA')).toBe('en-curso');
    expect(m.get('19SUB')).toBe('sin-empezar');
    expect(m.has('75PUC')).toBe(false);
  });
});

describe('textos', () => {
  it('singular y plural de «lista»', () => {
    expect(textoEstado('lista', 1)).toBe('1 lista');
    expect(textoEstado('lista', 3)).toBe('3 listas');
    expect(textoEstado('en-curso', 17)).toBe('17 en curso');
    expect(textoEstado('sin-empezar', 9)).toBe('9 sin empezar');
  });

  it('los estados elegidos en el orden de la pantalla, no en el que se tocaron', () => {
    expect(describirEstados(new Set(['sin-empezar', 'lista'] as const))).toBe('listas + sin empezar');
  });
});

describe('contarAuditorias', () => {
  it('validadas y en curso, sumando todas las celdas', () => {
    const a = (validadoEn: string | null): AuditorCelda =>
      ({ nombre: 'Karla Solar', cuenta: 'Bodega Web', hora: validadoEn ? '11:48' : null, asignadoEn: '2026-12-02 14:10:00', validadoEn });
    const m = new Map([['39PSB|Comida', [a('2026-12-02 14:48:00')]], ['42ANP|Comida', [a(null)]], ['39PSB|Hogar', [a(null)]]]);
    expect(contarAuditorias(m)).toEqual({ validadas: 1, enCurso: 2 });
  });
});
