import { describe, it, expect } from 'vitest';
import { skuPorHora, skuPorHoraDelPeriodo, totales, unidadesPorOp, textoHoras } from '../estadisticas';
import type { PickerStatRow } from '../../picking-types';

const fila = (p: Partial<PickerStatRow> = {}): PickerStatRow => ({
  name: 'Cristóbal Labra', ops: 51, units: 65458, lineCount: 4221,
  totalMinutes: 3870, avgMinutesPerOp: 76, avgSecondsPerLine: 55, cph: 1014, ...p,
});

describe('totales: las horas del período', () => {
  it('suma `totalMinutes`, que ya cuenta cada tanda una sola vez', () => {
    const t = totales([fila({ totalMinutes: 600 }), fila({ totalMinutes: 300 })]);
    expect(t.minutos).toBe(900);
  });

  it('NO reconstruye el tiempo como «promedio por pedido × operaciones»', () => {
    // Ese promedio viene redondeado por fila: multiplicarlo de vuelta por 27 personas corre el
    // total. Acá el promedio por pedido es 76 y las ops 51 → 3.876, pero el tiempo real es 3.870.
    const t = totales([fila({ avgMinutesPerOp: 76, ops: 51, totalMinutes: 3870 })]);
    expect(t.minutos).toBe(3870);
    expect(t.minutos).not.toBe(76 * 51);
  });

  it('sin filas no rompe', () => {
    const t = totales([]);
    expect(t.minutos).toBe(0);
    expect(t.cph).toBe(0);
    expect(t.unidadesPorOp).toBe(0);
  });
});

describe('totales: las unidades por hora', () => {
  it('salen del total, no del promedio de los promedios', () => {
    // Promediar los `cph` de cada fila le daría el mismo peso a quien trabajó 1 hora que a quien
    // trabajó 10. El período tiene UN ritmo: sus unidades sobre sus horas.
    const t = totales([
      fila({ units: 1000, totalMinutes: 60,  cph: 1000 }),   // 1 h a 1.000 u/h
      fila({ units: 1000, totalMinutes: 600, cph: 100 }),    // 10 h a 100 u/h
    ]);
    expect(t.cph).toBeCloseTo((2000 / 660) * 60, 4);         // ≈ 182, no 550
    expect(Math.round(t.cph)).toBe(182);
  });

  it('con cero horas medidas da cero y no infinito', () => {
    const t = totales([fila({ units: 500, totalMinutes: 0 })]);
    expect(t.cph).toBe(0);
    expect(Number.isFinite(t.cph)).toBe(true);
  });

  it('como la hoja: las mismas horas con las unidades de la hoja, para leerlas lado a lado', () => {
    // Con la razón medida en diciembre entre las unidades de Odoo y las de la hoja (3,42: Odoo cuenta cada
    // unidad de un pack cerrado), 65.458 de Odoo son unas 19.140 como la hoja. Las mismas 64,5 h.
    const t = totales([fila({ units: 65458, unidadesHoja: 19140, cphHoja: 297, totalMinutes: 3870 })]);
    expect(Math.round(t.cph)).toBe(1014);
    expect(Math.round(t.cphHoja ?? -1)).toBe(297);
  });

  it('sin las unidades como la hoja no hay U/h como la hoja: null, no un cero', () => {
    expect(totales([fila()]).cphHoja).toBeNull();
    expect(totales([fila({ unidadesHoja: 100, totalMinutes: 0 })]).cphHoja).toBe(0);
  });

  it('el caso real de Cristóbal Labra en noviembre', () => {
    // 65.458 unidades en 64,5 h → 1.014 u/h. Antes del #806 su tiempo era 1,7 veces más y el
    // ritmo salía 425.
    const t = totales([fila({ units: 65458, totalMinutes: 3870 })]);
    expect(Math.round(t.cph)).toBe(1014);
  });
});

describe('totales: los ritmos y promedios van solo sobre lo medido (31/12/2026)', () => {
  // 10 operaciones y 1.000 unidades, pero solo la mitad tiene hora: 5 operaciones, 500 unidades y 300 SKU en 5 h.
  const aMedias = fila({ ops: 10, opsMedidas: 5, units: 1000, unidadesHoja: 400, lineCount: 600, totalMinutes: 300,
    cph: 100, cphHoja: 40, lph: 60, avgMinutesPerOp: 60, avgSecondsPerLine: 60 });

  it('con una sola fila, el total dice lo mismo que la fila', () => {
    const t = totales([aMedias]);
    expect(t.cph).toBe(100);      // y no 1.000 ÷ 5 h = 200
    expect(t.cphHoja).toBe(40);   // y no 400 ÷ 5 h = 80
    expect(t.minPorPedido).toBe(60);
    expect(t.segPorSku).toBe(60);
  });

  it('quien no tiene nada medido suma en los totales y no mueve los promedios', () => {
    const sinHora = fila({ ops: 90, opsMedidas: 0, units: 9000, unidadesHoja: 900, lineCount: 5000, totalMinutes: 0,
      cph: 0, cphHoja: 0, lph: 0, avgMinutesPerOp: 0, avgSecondsPerLine: 0 });
    const t = totales([aMedias, sinHora]);
    expect([t.ops, t.unidades, t.sku]).toEqual([100, 10000, 5600]);
    expect([t.cph, t.cphHoja, t.minPorPedido, t.segPorSku]).toEqual([100, 40, 60, 60]);
  });

  it('los tiempos pesan por lo medido de cada uno', () => {
    // 5 pedidos en 5 h y 20 pedidos en 5 h: 25 pedidos en 10 h son 24 min, no el promedio de 60 y 15.
    const rapida = fila({ ops: 20, opsMedidas: 20, totalMinutes: 300, avgMinutesPerOp: 15, lph: 120, avgSecondsPerLine: 30 });
    const t = totales([aMedias, rapida]);
    expect(t.minPorPedido).toBe(24);
    expect(t.segPorSku).toBe(40);   // 90 SKU por hora
  });

  it('el tiempo por SKU no arrastra el redondeo de los SKU por hora', () => {
    // 75 SKU en 10 h: 480 s por SKU y 7,5 por hora, que la fila trae como 8. Al revés daba 450.
    const lenta = fila({ totalMinutes: 600, lph: 8, avgSecondsPerLine: 480 });
    expect(totales([lenta]).segPorSku).toBe(480);
    // Y a quien va rápido no se lo mide con los segundos enteros: 200 por hora son 18 s justos; 210, 17,1 y no 17.
    expect(totales([fila({ totalMinutes: 600, lph: 210, avgSecondsPerLine: 17 })]).segPorSku).toBeCloseTo(3600 / 210, 6);
  });
});

describe('unidadesPorOp', () => {
  it('es el tamaño del pedido, no el ritmo', () => {
    expect(Math.round(unidadesPorOp(fila({ units: 65458, ops: 51 })))).toBe(1283);
  });

  it('sin operaciones no divide por cero', () => {
    expect(unidadesPorOp(fila({ ops: 0 }))).toBe(0);
  });
});

describe('skuPorHora', () => {
  it('usa el `lph` que calculó el servidor', () => {
    expect(skuPorHora(fila({ lph: 66, avgSecondsPerLine: 55 }))).toBe(66);
  });

  it('una fila guardada sin `lph` lo saca de su tiempo por SKU, que es su inverso', () => {
    // 55 segundos por SKU son 3.600 / 55 = 65,45 SKU por hora.
    expect(skuPorHora(fila({ avgSecondsPerLine: 55 }))).toBe(65);
  });

  it('sin tiempo medido da cero, no infinito', () => {
    expect(skuPorHora(fila({ avgSecondsPerLine: 0 }))).toBe(0);
    expect(skuPorHora(fila({ lph: 0 }))).toBe(0);
  });
});

describe('skuPorHoraDelPeriodo', () => {
  it('pesa cada fila por sus horas: 1 h a 100 y 10 h a 50 no dan 75', () => {
    const lph = skuPorHoraDelPeriodo([
      fila({ lph: 100, totalMinutes: 60 }),
      fila({ lph: 50, totalMinutes: 600 }),
    ]);
    expect(lph).toBeCloseTo((100 * 60 + 50 * 600) / 660, 6);   // ≈ 54,5
  });

  it('es el mismo número que da `totales`, para que el indicador y la tabla calcen', () => {
    const filas = [fila({ lph: 72, totalMinutes: 300 }), fila({ lph: 60, totalMinutes: 300 })];
    expect(totales(filas).lph).toBe(66);
  });

  it('NO divide todas las líneas por el reloj: las de operaciones sin hora no tienen reloj', () => {
    // 400 líneas en total, pero solo las de operaciones con hora tienen reloj: 60 por hora en
    // 5 h. `sku ÷ horas` daría 80, un ritmo que nadie tuvo.
    const t = totales([fila({ lph: 60, totalMinutes: 300, lineCount: 400 })]);
    expect(t.lph).toBe(60);
  });

  it('las filas sin reloj no pesan y sin filas da cero', () => {
    expect(skuPorHoraDelPeriodo([fila({ lph: 90, totalMinutes: 0 }), fila({ lph: 60, totalMinutes: 120 })])).toBe(60);
    expect(skuPorHoraDelPeriodo([])).toBe(0);
  });
});

describe('totales: las unidades como la hoja del bono', () => {
  it('suma las de cada fila cuando vienen', () => {
    const t = totales([fila({ unidadesHoja: 19_800 }), fila({ unidadesHoja: 1_200 })]);
    expect(t.unidadesHoja).toBe(21_000);
  });

  it('sin ninguna fila que las traiga es null, no un cero que parezca dato', () => {
    expect(totales([fila(), fila()]).unidadesHoja).toBeNull();
    expect(totales([]).unidadesHoja).toBeNull();
  });

  it('si solo algunas filas las traen, suma esas y no se inventa el resto', () => {
    const t = totales([fila({ unidadesHoja: 500 }), fila()]);
    expect(t.unidadesHoja).toBe(500);
  });
});

describe('textoHoras: horas con un decimal, como las lee la jefatura', () => {
  it('pasa los minutos a horas con coma decimal', () => {
    expect(textoHoras(4428)).toBe('73,8');
    expect(textoHoras(90)).toBe('1,5');
    expect(textoHoras(60)).toBe('1,0');
  });

  it('sin minutos dice «—», no «0,0»', () => {
    expect(textoHoras(0)).toBe('—');
    expect(textoHoras(-5)).toBe('—');
  });
});
