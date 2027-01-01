import { describe, it, expect } from 'vitest';
import {
  chipsDeAtribucion, esRitmo, ordenarConPuestos, parteAscendente, textoOperaciones, valorDe,
} from '../puestosTabla';
import type { PickerStatRow } from '../../picking-types';

const fila = (p: Partial<PickerStatRow> & { name: string }): PickerStatRow => ({
  ops: 30, opsMedidas: 30, units: 3000, lineCount: 300,
  totalMinutes: 300, avgMinutesPerOp: 10, avgSecondsPerLine: 60, cph: 600, lph: 60, ...p,
});

const nombres = (xs: ReadonlyArray<{ fila: PickerStatRow } | PickerStatRow>) =>
  xs.map(x => ('fila' in x ? x.fila : x).name);

describe('ordenarConPuestos: quien tiene pocas operaciones queda sin puesto', () => {
  // El caso del mockup: sin la vara, una sola tanda rápida queda primera.
  const filas = [
    fila({ name: 'Juliette', lph: 72, opsMedidas: 30 }),
    fila({ name: 'Morales', lph: 71, opsMedidas: 25 }),
    fila({ name: 'Canales', lph: 71, opsMedidas: 40 }),
    fila({ name: 'Una tanda', lph: 90, ops: 1, opsMedidas: 1 }),
    fila({ name: 'Sin reloj', lph: 0, cph: 0, totalMinutes: 0, ops: 12, opsMedidas: 0 }),
  ];

  it('una sola tanda rápida NO sale primera: va abajo y sin número', () => {
    const t = ordenarConPuestos(filas, 'lph', false);
    expect(nombres(t.conPuesto)).toEqual(['Juliette', 'Morales', 'Canales']);
    expect(nombres(t.sinPuesto)).toEqual(['Una tanda', 'Sin reloj']);
  });

  it('la vara es la regla que ya existe: un tercio del más cargado, con tope de 10', () => {
    // El más cargado tiene 40 → 14, y el tope la deja en 10.
    expect(ordenarConPuestos(filas, 'lph', false).minOps).toBe(10);
  });

  it('en un día la vara baja sola: máximo 7 → 3, como lo midió `rankingEspecialidad`', () => {
    const dia = [
      fila({ name: 'A', opsMedidas: 7, lph: 60 }),
      fila({ name: 'B', opsMedidas: 3, lph: 70 }),
      fila({ name: 'C', opsMedidas: 2, lph: 80 }),
    ];
    const t = ordenarConPuestos(dia, 'lph', false);
    expect(t.minOps).toBe(3);
    expect(nombres(t.conPuesto)).toEqual(['B', 'A']);
    expect(nombres(t.sinPuesto)).toEqual(['C']);
  });

  it('cuenta las operaciones CON HORA, que son el divisor del ritmo', () => {
    // 12 operaciones en la columna, pero solo 8 con hora de asignación: el ritmo sale de 8.
    const t = ordenarConPuestos([
      fila({ name: 'Cargado', opsMedidas: 30 }),
      fila({ name: 'Doce con ocho', ops: 12, opsMedidas: 8, lph: 99 }),
    ], 'lph', false);
    expect(nombres(t.sinPuesto)).toEqual(['Doce con ocho']);
  });

  it('una fila guardada sin `opsMedidas` usa sus operaciones', () => {
    const vieja = fila({ name: 'Del cache', ops: 30, lph: 80 });
    delete vieja.opsMedidas;
    const t = ordenarConPuestos([fila({ name: 'Nueva', opsMedidas: 30 }), vieja], 'lph', false);
    expect(nombres(t.conPuesto)).toEqual(['Del cache', 'Nueva']);
    expect(t.sinPuesto).toEqual([]);
  });

  it('aplica a los otros ritmos y promedios, también de menor a mayor', () => {
    // T. prom. / SKU de menor a mayor: el más rápido primero. Sin la vara, la fila sin dato
    // —«—», que vale 0— quedaba primera.
    for (const o of ['cph', 'avgSecondsPerLine', 'avgMinutesPerOp', 'porOp'] as const) {
      expect(esRitmo(o)).toBe(true);
    }
    const t = ordenarConPuestos([
      fila({ name: 'Lento', avgSecondsPerLine: 70 }),
      fila({ name: 'Rápido', avgSecondsPerLine: 50 }),
      fila({ name: 'Sin dato', avgSecondsPerLine: 0, totalMinutes: 0, cph: 0, lph: 0 }),
    ], 'avgSecondsPerLine', true);
    expect(nombres(t.conPuesto)).toEqual(['Rápido', 'Lento']);
    expect(nombres(t.sinPuesto)).toEqual(['Sin dato']);
  });
});

describe('ordenarConPuestos: por un total o por nombre nadie se aparta', () => {
  const filas = [
    fila({ name: 'Mucho', units: 9000 }),
    fila({ name: 'Una tanda', units: 50, ops: 1, opsMedidas: 1 }),
  ];

  it('por unidades, la de una tanda también tiene puesto', () => {
    for (const o of ['ops', 'lineCount', 'units', 'totalMinutes', 'name'] as const) {
      expect(esRitmo(o)).toBe(false);
    }
    const t = ordenarConPuestos(filas, 'units', false);
    expect(t.minOps).toBeNull();
    expect(t.sinPuesto).toEqual([]);
    expect(t.conPuesto.map(x => [x.fila.name, x.puesto])).toEqual([['Mucho', 1], ['Una tanda', 2]]);
  });

  it('por nombre, cada fila es la siguiente', () => {
    const t = ordenarConPuestos(
      [fila({ name: 'Zoe' }), fila({ name: 'Ana' }), fila({ name: 'Beto' })], 'name', true);
    expect(t.conPuesto.map(x => [x.fila.name, x.puesto])).toEqual([['Ana', 1], ['Beto', 2], ['Zoe', 3]]);
  });
});

describe('ordenarConPuestos: el empate comparte puesto', () => {
  it('dos con 71 SKU por hora son el mismo puesto, y el siguiente salta', () => {
    const t = ordenarConPuestos([
      fila({ name: 'Juliette', lph: 72 }),
      fila({ name: 'Morales', lph: 71 }),
      fila({ name: 'Canales', lph: 71 }),
      fila({ name: 'Sabathier', lph: 70 }),
    ], 'lph', false);
    expect(t.conPuesto.map(x => x.puesto)).toEqual([1, 2, 2, 4]);
  });

  it('compara el número que se VE: 61 y 62 minutos dicen los dos «1,0» horas', () => {
    const t = ordenarConPuestos([
      fila({ name: 'A', totalMinutes: 62 }),
      fila({ name: 'B', totalMinutes: 61 }),
      fila({ name: 'C', totalMinutes: 30 }),
    ], 'totalMinutes', false);
    expect(t.conPuesto.map(x => x.puesto)).toEqual([1, 1, 3]);
  });
});

describe('el puesto 1 es el mejor, se mire como se mire (31/12/2026)', () => {
  const puestos = (o: 'lph' | 'avgSecondsPerLine' | 'avgMinutesPerOp' | 'name', asc: boolean) =>
    ordenarConPuestos([
      fila({ name: 'Lenta', avgSecondsPerLine: 70, avgMinutesPerOp: 90, lph: 51 }),
      fila({ name: 'Media', avgSecondsPerLine: 60, avgMinutesPerOp: 60, lph: 60 }),
      fila({ name: 'Rápida', avgSecondsPerLine: 50, avgMinutesPerOp: 30, lph: 72 }),
    ], o, asc).conPuesto.map(x => [x.fila.name, x.puesto]);

  it('en los tiempos promedio el 1 es el más rápido, también de mayor a menor', () => {
    for (const o of ['avgSecondsPerLine', 'avgMinutesPerOp'] as const) {
      expect(puestos(o, true)).toEqual([['Rápida', 1], ['Media', 2], ['Lenta', 3]]);
      expect(puestos(o, false)).toEqual([['Lenta', 3], ['Media', 2], ['Rápida', 1]]);
    }
  });

  it('invertir el orden por SKU por hora no le da el 1 al último', () => {
    expect(puestos('lph', true)).toEqual([['Lenta', 3], ['Media', 2], ['Rápida', 1]]);
  });

  it('el empate comparte el mismo puesto en los dos sentidos', () => {
    const filas = [72, 71, 71, 70].map((lph, i) => fila({ name: `P${i}`, lph }));
    expect(ordenarConPuestos(filas, 'lph', true).conPuesto.map(x => x.puesto)).toEqual([4, 2, 2, 1]);
  });

  it('al tocar la columna, el orden parte con el mejor arriba', () => {
    expect(parteAscendente('name')).toBe(true);
    expect(parteAscendente('avgSecondsPerLine')).toBe(true);
    expect(parteAscendente('avgMinutesPerOp')).toBe(true);
    for (const o of ['lph', 'cph', 'ops', 'units', 'totalMinutes', 'porOp'] as const) expect(parteAscendente(o)).toBe(false);
  });
});

describe('valorDe', () => {
  it('SKU por hora y promedio por operación se calculan; lo demás es el campo', () => {
    const r = fila({ name: 'A', lph: 66, units: 3000, ops: 30, cph: 612 });
    expect(valorDe(r, 'lph')).toBe(66);
    expect(valorDe(r, 'porOp')).toBe(100);
    expect(valorDe(r, 'cph')).toBe(612);
    expect(valorDe(r, 'name')).toBe('A');
  });
});

describe('chipsDeAtribucion', () => {
  it('de la vía con más operaciones a la de menos', () => {
    const c = chipsDeAtribucion({ registro: 40, 'misma-cuenta': 3, cuenta: 5 });
    expect(c.map(x => [x.texto, x.n])).toEqual([['registro', 40], ['sin registro', 5], ['la cuenta ese día', 3]]);
  });

  it('un empate sigue el orden en que se busca la persona', () => {
    const c = chipsDeAtribucion({ cuenta: 2, 'dia-vecino': 2, repartido: 2 });
    expect(c.map(x => x.via)).toEqual(['repartido', 'dia-vecino', 'cuenta']);
  });

  it('cada etiqueta explica qué significa', () => {
    const [c] = chipsDeAtribucion({ repartido: 10.5 });
    expect(c.texto).toBe('repartido');
    expect(c.n).toBe(10.5);
    expect(c.ayuda).toContain('partes iguales');
  });

  it('sin atribución —un cache viejo— no hay etiquetas, y los ceros no se dibujan', () => {
    expect(chipsDeAtribucion(undefined)).toEqual([]);
    expect(chipsDeAtribucion({ registro: 0 })).toEqual([]);
  });
});

describe('textoOperaciones', () => {
  it('un repartido deja media operación, y «0» sería mentira', () => {
    expect(textoOperaciones(0.5)).toBe('0,5');
    expect(textoOperaciones(10.5)).toBe('10,5');
    expect(textoOperaciones(12)).toBe('12');
    expect(textoOperaciones(1234)).toBe('1.234');
  });
});

describe('chipsDeAtribucion: lo anotado', () => {
  it('tiene su etiqueta, y en un empate va primero porque es lo primero que se busca', () => {
    const chips = chipsDeAtribucion({ registro: 3, anotado: 3 });
    expect(chips.map(c => c.via)).toEqual(['anotado', 'registro']);
    expect(chips[0].texto).toBe('anotado');
  });
});
