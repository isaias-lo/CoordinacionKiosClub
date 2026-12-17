import { describe, it, expect } from 'vitest';
import {
  armarFilas, capacidadObservada, coberturaVolumen, grupoDeCarga, medirError, palletsEstimados,
  volumenDeLineas, type MovimientoVolumen, type UnidadBodega,
} from '../prediccionPallets';

const CODS = new Set(['24SPP', '31TLC', '51SER']);

function mov(p: Partial<MovimientoVolumen>): MovimientoVolumen {
  return {
    ref: '99REC/DT/1', origen: 'Abastecimiento Comida 24SPP 14/12/2026', destino: '24SPP/Entrada',
    kg: 300, volumen: 1.2, lineas: 10, lineasSinVolumen: 0, ...p,
  };
}
const pallet = (cod: string, carga: string): UnidadBodega => ({ cod, tipo: 'Pallet', carga });

describe('grupoDeCarga', () => {
  it('separa comida, hogar-aseo, mixto y chocolate', () => {
    expect(grupoDeCarga('Comida')).toBe('comida');
    expect(grupoDeCarga('Hogar')).toBe('hogarAseo');
    expect(grupoDeCarga('Hogar-Aseo')).toBe('hogarAseo');
    expect(grupoDeCarga('Aseo')).toBe('hogarAseo');
    expect(grupoDeCarga('Comida-Hogar-Aseo')).toBe('mixto');
    expect(grupoDeCarga('Comida-Aseo')).toBe('mixto');
    expect(grupoDeCarga('Chocolate')).toBe('chocolate');
  });
  it('lo desconocido o vacío no va a ningún grupo', () => {
    expect(grupoDeCarga('')).toBeNull();
    expect(grupoDeCarga('Congelados')).toBeNull();
  });
});

describe('armarFilas', () => {
  it('suma Odoo por grupo y cuenta pallets de Bodega', () => {
    const filas = armarFilas(
      [
        mov({ ref: 'A' }),
        mov({ ref: 'B', origen: 'Abastecimiento Hogar 24SPP 14/12/2026', kg: 100, volumen: 0.8 }),
        mov({ ref: 'C', origen: 'Abastecimiento Aseo 24SPP 14/12/2026', kg: 50, volumen: 0.4 }),
      ],
      [pallet('24SPP', 'Comida'), pallet('24SPP', 'Hogar-Aseo'), { cod: '24SPP', tipo: 'Bulto CH', carga: 'Chocolate' }],
      CODS,
    );
    expect(filas).toHaveLength(1);
    const f = filas[0];
    expect(f.kg).toEqual({ comida: 300, hogarAseo: 150 });
    expect(f.volumen.hogarAseo).toBeCloseTo(1.2);
    expect(f.real).toEqual({ comida: 1, hogarAseo: 1, mixto: 0 });
    expect(f.realTotal).toBe(2);
    expect(f.bultosChocolate).toBe(1);
  });

  it('un movimiento repetido se suma una vez', () => {
    const [f] = armarFilas([mov({ ref: 'A' }), mov({ ref: 'A' })], [], CODS);
    expect(f.kg.comida).toBe(300);
  });

  it('deja fuera chocolate, congelados, auditoría y destinos que no son tienda', () => {
    const filas = armarFilas([
      mov({ ref: '1', origen: 'Abastecimiento Chocolates 24SPP' }),
      mov({ ref: '2', origen: 'Abastecimiento Congelados 24SPP' }),
      mov({ ref: '3', origen: 'AUDITORIA Abastecimiento Comida 24SPP' }),
      mov({ ref: '4', destino: '88ML/Stock' }),
    ], [], CODS);
    expect(filas).toHaveLength(0);
  });

  it('los pallets de chocolate y los mixtos no se confunden con los grupos', () => {
    const [f] = armarFilas([], [pallet('31TLC', 'Chocolate'), pallet('31TLC', 'Comida-Hogar-Aseo')], CODS);
    expect(f.palletsChocolate).toBe(1);
    expect(f.real.mixto).toBe(1);
    expect(f.realTotal).toBe(1);
    expect(f.conOdoo).toBe(false);
  });
});

describe('capacidadObservada', () => {
  it('divide volumen por pallets, solo en tiendas sin mixtos y con las dos fuentes', () => {
    const filas = armarFilas(
      [
        mov({ ref: 'A', volumen: 3 }),
        mov({ ref: 'B', destino: '31TLC', origen: 'Abastecimiento Comida 31TLC', volumen: 100 }),
        mov({ ref: 'C', destino: '51SER', origen: 'Abastecimiento Comida 51SER', volumen: 50 }),
      ],
      [
        pallet('24SPP', 'Comida'), pallet('24SPP', 'Comida'),
        pallet('31TLC', 'Comida-Hogar'), // mixto: fuera
        // 51SER sin Bodega: fuera
      ],
      CODS,
    );
    const c = capacidadObservada(filas);
    expect(c.tiendas).toBe(1);
    expect(c.volumen.comida).toBeCloseTo(1.5);
    expect(c.kg.comida).toBeCloseTo(150);
    expect(c.volumen.hogarAseo).toBeNull();
  });
});

describe('palletsEstimados', () => {
  it('suma fracciones de los grupos antes de redondear', () => {
    expect(palletsEstimados({ comida: 2.4, hogarAseo: 0.6 }, { comida: 1.6, hogarAseo: 1.2 })).toBe(2);
  });
  it('al menos 1 si hay algo, 0 si no hay nada', () => {
    expect(palletsEstimados({ comida: 0.1, hogarAseo: 0 }, { comida: 1.6, hogarAseo: 1.2 })).toBe(1);
    expect(palletsEstimados({ comida: 0, hogarAseo: 0 }, { comida: 1.6, hogarAseo: 1.2 })).toBe(0);
  });
  it('un grupo sin capacidad no suma (no divide por cero)', () => {
    expect(palletsEstimados({ comida: 3, hogarAseo: 1 }, { comida: 1.5, hogarAseo: 0 })).toBe(2);
  });
});

describe('medirError', () => {
  it('compara con lo real solo donde hay Odoo y Bodega', () => {
    const filas = armarFilas(
      [mov({ ref: 'A' }), mov({ ref: 'B', destino: '31TLC', origen: 'Abastecimiento Comida 31TLC' })],
      [pallet('24SPP', 'Comida'), pallet('24SPP', 'Comida'), pallet('31TLC', 'Comida'), pallet('51SER', 'Comida')],
      CODS,
    );
    const e = medirError(filas, () => 2);
    expect(e.tiendas).toBe(2);
    expect(e.exactas).toBe(1);
    expect(e.dentroDeUno).toBe(2);
    expect(e.errorMedio).toBeCloseTo(0.5);
  });
});

describe('volumenDeLineas y cobertura', () => {
  it('multiplica cantidad por volumen y cuenta lo que no tiene volumen', () => {
    const r = volumenDeLineas(
      [{ productoId: 1, cantidad: 10 }, { productoId: 2, cantidad: 5 }, { productoId: null, cantidad: 1 }],
      new Map([[1, 0.002], [2, 0]]),
    );
    expect(r.volumen).toBeCloseTo(0.02);
    expect(r.lineas).toBe(3);
    expect(r.lineasSinVolumen).toBe(2);
  });
  it('una cantidad negativa no resta volumen', () => {
    expect(volumenDeLineas([{ productoId: 1, cantidad: -4 }], new Map([[1, 1]])).volumen).toBe(0);
  });
  it('cobertura en %', () => {
    const filas = armarFilas([mov({ ref: 'A', lineas: 10, lineasSinVolumen: 3 })], [], CODS);
    expect(coberturaVolumen(filas)).toBeCloseTo(70);
    expect(coberturaVolumen([])).toBeNull();
  });
});
