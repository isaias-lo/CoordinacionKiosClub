import { describe, it, expect } from 'vitest';
import { compararPeriodos, periodoAnterior, previoDelChip, previoVigente, resumen, textoDelta } from '../tendencia';
import type { RendimientoPicker } from '../rendimiento';

// La flecha compara SKU POR HORA desde el 01/12/2026 —la misma métrica con la que se ordena la
// tabla—. Ver el encabezado de `tendencia.ts`.
function fila(p: Partial<RendimientoPicker> = {}): RendimientoPicker {
  return {
    name: 'Cristobal Labra', cuentas: ['Pickers 15'],
    ops: 20, opsMedidas: 20, tandas: 8, tandasSolapadas: 0, totalMinutesSumados: 600,
    units: 2000, lineCount: 200,
    totalMinutes: 600, avgMinutesPerOp: 30, avgSecondsPerLine: 180, cph: 200, lph: 60, ...p,
  };
}

describe('compararPeriodos: la dirección', () => {
  it('sube cuando los SKU por hora crecen más que el umbral', () => {
    const [t] = compararPeriodos([fila({ lph: 72 })], [fila({ lph: 60 })]);
    expect(t.direccion).toBe('sube');
    expect(t.delta).toBe(20);
  });

  it('baja cuando caen más que el umbral', () => {
    const [t] = compararPeriodos([fila({ lph: 45 })], [fila({ lph: 60 })]);
    expect(t.direccion).toBe('baja');
    expect(t.delta).toBe(-25);
  });

  it('una diferencia chica es IGUAL, no una flecha', () => {
    // Sin umbral nadie quedaría nunca igual y el tablero sería todo alarmas que no significan
    // nada: un 2% es qué tiendas le tocaron esa semana, no su ritmo.
    const [t] = compararPeriodos([fila({ lph: 61.2 })], [fila({ lph: 60 })]);
    expect(t.direccion).toBe('igual');
    expect(t.delta).toBe(2);
  });

  it('la misma persona escrita distinto en cada período se compara con ella misma', () => {
    const t = compararPeriodos([fila({ name: 'Ana Núñez', lph: 72 })], [fila({ name: 'ana nunez', lph: 60 })]);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ nombre: 'Ana Núñez', direccion: 'sube' });
  });

  it('el umbral se puede mover', () => {
    const arriba = compararPeriodos([fila({ lph: 61.2 })], [fila({ lph: 60 })], { umbralPct: 1 });
    expect(arriba[0].direccion).toBe('sube');
  });

  it('justo en el umbral todavía es igual', () => {
    const [t] = compararPeriodos([fila({ lph: 63 })], [fila({ lph: 60 })], { umbralPct: 5 });
    expect(t.delta).toBe(5);
    expect(t.direccion).toBe('sube');   // 5 no es «< 5»
  });
});

describe('compararPeriodos: mide SKU por hora, no unidades por hora', () => {
  it('si los SKU por hora bajan, la flecha baja aunque las unidades por hora suban', () => {
    // Le tocaron tiendas de líneas grandes: más unidades por hora sin trabajar más rápido. Con
    // la flecha en u/h subía, y la tabla —ordenada por SKU por hora— lo bajaba de puesto.
    const [t] = compararPeriodos([fila({ lph: 54, cph: 260 })], [fila({ lph: 60, cph: 200 })]);
    expect(t.direccion).toBe('baja');
    expect(t.delta).toBe(-10);
  });

  it('una fila guardada antes de `lph` se compara con su tiempo por SKU', () => {
    // El período anterior viene del cache: 60 segundos por SKU son 60 SKU por hora.
    const previo = fila({ avgSecondsPerLine: 60 });
    delete (previo as Partial<RendimientoPicker>).lph;
    const [t] = compararPeriodos([fila({ lph: 72 })], [previo]);
    expect(t.delta).toBe(20);
    expect(t.direccion).toBe('sube');
  });
});

describe('compararPeriodos: cuándo NO se puede decir nada', () => {
  it('con muy pocas operaciones medidas no se compara, y se explica', () => {
    // Un −60% calculado sobre 2 operaciones mide la muestra, no a la persona, y alguien lo va a
    // leer como un problema de desempeño.
    const [t] = compararPeriodos([fila({ opsMedidas: 2, lph: 24 })], [fila({ lph: 60 })]);
    expect(t.direccion).toBe('sin-datos');
    expect(t.delta).toBeNull();
    expect(t.motivo).toContain('pocas operaciones');
  });

  it('el mínimo aplica a los DOS períodos', () => {
    const [t] = compararPeriodos([fila({ lph: 60 })], [fila({ opsMedidas: 1, lph: 24 })]);
    expect(t.direccion).toBe('sin-datos');
  });

  it('sin ritmo en el período anterior no hay con qué dividir', () => {
    const [t] = compararPeriodos([fila({ lph: 60 })], [fila({ lph: 0 })]);
    expect(t.direccion).toBe('sin-datos');
    expect(t.delta).toBeNull();
  });

  it('quien no estaba antes sale como nuevo, no como una subida infinita', () => {
    const [t] = compararPeriodos([fila()], []);
    expect(t.direccion).toBe('nuevo');
    expect(t.delta).toBeNull();
    expect(t.previo).toBeNull();
  });

  it('quien dejó de trabajar SIGUE apareciendo', () => {
    // Si solo se listaran los del período actual, desaparecería de la vista sin que nadie lo note.
    const [t] = compararPeriodos([], [fila()]);
    expect(t.nombre).toBe('Cristobal Labra');
    expect(t.actual).toBeNull();
    expect(t.direccion).toBe('sin-datos');
    expect(t.motivo).toContain('no trabajó en este período');
  });
});

describe('compararPeriodos: el orden', () => {
  it('manda el volumen del período actual, no el alfabeto', () => {
    const t = compararPeriodos([
      fila({ name: 'Ana', units: 100 }),
      fila({ name: 'Zoe', units: 5000 }),
      fila({ name: 'Beto', units: 900 }),
    ], []);
    expect(t.map(x => x.nombre)).toEqual(['Zoe', 'Beto', 'Ana']);
  });

  it('los que no trabajaron ahora van al final', () => {
    const t = compararPeriodos(
      [fila({ name: 'Ana', units: 100 })],
      [fila({ name: 'Zoe', units: 9000 })]);
    expect(t.map(x => x.nombre)).toEqual(['Ana', 'Zoe']);
  });
});

describe('resumen', () => {
  it('cuenta cuántos hay en cada dirección', () => {
    const t = compararPeriodos(
      [fila({ name: 'A', lph: 90 }), fila({ name: 'B', lph: 30 }), fila({ name: 'C', lph: 60.6 })],
      [fila({ name: 'A', lph: 60 }), fila({ name: 'B', lph: 60 }), fila({ name: 'C', lph: 60 })]);
    expect(resumen(t)).toEqual({ sube: 1, baja: 1, igual: 1, nuevo: 0, 'sin-datos': 0 });
  });
});

describe('periodoAnterior', () => {
  it('siete días contra los siete previos', () => {
    expect(periodoAnterior('2026-11-08', '2026-11-14'))
      .toEqual({ desde: '2026-11-01', hasta: '2026-11-07' });
  });

  it('un solo día contra el mismo día de la semana pasada', () => {
    expect(periodoAnterior('2026-11-05', '2026-11-05'))
      .toEqual({ desde: '2026-10-29', hasta: '2026-10-29' });
  });

  it('un lunes no se compara con el domingo', () => {
    // Retrocediendo solo un día, el lunes caía en un domingo sin picking y no salía tendencia.
    expect(periodoAnterior('2026-11-16', '2026-11-16'))
      .toEqual({ desde: '2026-11-09', hasta: '2026-11-09' });
  });

  it('la semana en curso contra los mismos días de la semana pasada', () => {
    // Lunes 16 a sábado 21 contra lunes 9 a sábado 14, no contra martes 10 a domingo 15.
    expect(periodoAnterior('2026-11-16', '2026-11-21'))
      .toEqual({ desde: '2026-11-09', hasta: '2026-11-14' });
  });

  it('desde una semana, el período inmediatamente anterior', () => {
    expect(periodoAnterior('2026-11-02', '2026-11-22'))
      .toEqual({ desde: '2026-10-12', hasta: '2026-11-01' });
  });

  it('cruza el cambio de mes sin perder un día', () => {
    expect(periodoAnterior('2026-11-03', '2026-12-02'))
      .toEqual({ desde: '2026-10-04', hasta: '2026-11-02' });
  });

  it('los dos períodos tienen el MISMO largo, salvo el mes', () => {
    // Comparar contra un período de otro largo compararía también el tamaño de la muestra. El mes
    // es la excepción buscada: noviembre entero contra octubre entero (ver los tests de abajo).
    const dia = 86_400_000;
    const largo = (d: string, h: string) =>
      Math.round((Date.parse(h + 'T00:00:00Z') - Date.parse(d + 'T00:00:00Z')) / dia) + 1;
    for (const [d, h] of [['2026-11-01', '2026-11-07'], ['2026-01-01', '2026-01-01'],
                          ['2026-02-25', '2026-03-05']]) {
      const p = periodoAnterior(d, h);
      expect(largo(p.desde, p.hasta)).toBe(largo(d, h));
    }
  });

  it('cruza el año', () => {
    expect(periodoAnterior('2027-01-01', '2027-01-03'))
      .toEqual({ desde: '2026-12-25', hasta: '2026-12-27' });
    expect(periodoAnterior('2027-01-02', '2027-01-11'))
      .toEqual({ desde: '2026-12-23', hasta: '2027-01-01' });
  });

  describe('un mes va contra los mismos días del mes anterior', () => {
    it('el mes en curso contra los mismos días del mes pasado', () => {
      // El 15/12: «cómo va diciembre contra noviembre», no contra el 16/11 → 30/11.
      expect(periodoAnterior('2026-12-01', '2026-12-15'))
        .toEqual({ desde: '2026-11-01', hasta: '2026-11-15' });
    });

    it('un mes entero contra el anterior entero, aunque tengan distinto largo', () => {
      expect(periodoAnterior('2026-11-01', '2026-11-30'))
        .toEqual({ desde: '2026-10-01', hasta: '2026-10-31' });
      expect(periodoAnterior('2026-10-01', '2026-10-31'))
        .toEqual({ desde: '2026-09-01', hasta: '2026-09-30' });
    });

    it('como la hoja del bono, hasta el día 1 del mes siguiente', () => {
      expect(periodoAnterior('2026-11-01', '2026-12-01'))
        .toEqual({ desde: '2026-10-01', hasta: '2026-11-01' });
    });

    it('el fin no pasa del último día del mes anterior', () => {
      expect(periodoAnterior('2027-03-01', '2027-03-30'))
        .toEqual({ desde: '2027-02-01', hasta: '2027-02-28' });
      expect(periodoAnterior('2027-03-01', '2027-03-31'))
        .toEqual({ desde: '2027-02-01', hasta: '2027-02-28' });
      expect(periodoAnterior('2028-03-01', '2028-03-31'))     // 2028 es bisiesto
        .toEqual({ desde: '2028-02-01', hasta: '2028-02-29' });
    });

    it('enero contra diciembre del año anterior', () => {
      expect(periodoAnterior('2027-01-01', '2027-01-10'))
        .toEqual({ desde: '2026-12-01', hasta: '2026-12-10' });
      expect(periodoAnterior('2027-01-01', '2027-01-31'))
        .toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
    });

    it('los primeros seis días siguen la regla de la semana', () => {
      // El 01/12 contra el domingo 01/11 no daría nada: va contra el martes de la semana pasada.
      expect(periodoAnterior('2026-12-01', '2026-12-03'))
        .toEqual({ desde: '2026-11-24', hasta: '2026-11-26' });
      expect(periodoAnterior('2026-12-01', '2026-12-06'))
        .toEqual({ desde: '2026-11-24', hasta: '2026-11-29' });
    });

    it('lo que no empieza el día 1 sigue con el período inmediatamente anterior', () => {
      expect(periodoAnterior('2026-11-02', '2026-11-30'))
        .toEqual({ desde: '2026-10-04', hasta: '2026-11-01' });
    });

    it('más de un mes no se compara con el mes anterior: se pisaría consigo mismo', () => {
      // 01/10 → 30/11 contra 01/09 → 31/10 tendría octubre en los dos lados.
      expect(periodoAnterior('2026-10-01', '2026-11-30'))
        .toEqual({ desde: '2026-08-01', hasta: '2026-09-30' });
      expect(periodoAnterior('2026-11-01', '2026-12-02'))
        .toEqual({ desde: '2026-09-30', hasta: '2026-10-31' });
    });
  });
});

describe('previoVigente', () => {
  it('vale si las filas guardadas son del período que hoy corresponde', () => {
    expect(previoVigente({ desde: '2026-12-01', hasta: '2026-12-07',
      previoDesde: '2026-11-01', previoHasta: '2026-11-07' })).toBe(true);
  });

  it('no vale un cache guardado con la regla de antes', () => {
    // «Este mes» al 07/12 se comparaba con los siete días justo antes: 24/11 → 30/11.
    expect(previoVigente({ desde: '2026-12-01', hasta: '2026-12-07',
      previoDesde: '2026-11-24', previoHasta: '2026-11-30' })).toBe(false);
  });

  it('no vale un cache sin las fechas del período anterior', () => {
    expect(previoVigente({ desde: '2026-12-01', hasta: '2026-12-07' })).toBe(false);
    expect(previoVigente({ previoDesde: '2026-11-01', previoHasta: '2026-11-07' })).toBe(false);
  });
});

describe('previoDelChip: con un chip, la flecha compara la MISMA especialidad (09/12/2026)', () => {
  // Cristobal Labra, «Este mes» del 09/12/2026: 68 SKU/h en seco; en noviembre 64 en total y 66 en seco.
  const ahora = [fila({ lph: 68 })];
  const antesTodo = [fila({ lph: 64 })];
  const antesPorEsp = { seco: [fila({ lph: 66 })], chocolates: [], congelados: [] };

  it('sin chip compara contra el total, como siempre', () => {
    expect(previoDelChip('todas', antesTodo, antesPorEsp)).toBe(antesTodo);
  });

  it('con «Seco» compara contra el seco del período anterior, no contra el total', () => {
    expect(previoDelChip('seco', antesTodo, antesPorEsp)).toBe(antesPorEsp.seco);
  });

  it('el caso real: contra el total salía ▲ +6,3%; seco contra seco es +3%, igual', () => {
    const [mal] = compararPeriodos(ahora, antesTodo);
    const [bien] = compararPeriodos(ahora, previoDelChip('seco', antesTodo, antesPorEsp)!);
    expect(mal.direccion).toBe('sube');
    expect(bien.direccion).toBe('igual');
  });

  it('un cache viejo, sin el anterior por especialidad, no muestra flecha en vez de una equivocada', () => {
    expect(previoDelChip('seco', antesTodo, undefined)).toBeNull();
    expect(previoDelChip('seco', antesTodo, null)).toBeNull();
  });

  it('sin período anterior no hay flecha, con o sin chip', () => {
    expect(previoDelChip('todas', null, antesPorEsp)).toBeNull();
    expect(previoDelChip('seco', null, antesPorEsp)).toBeNull();
  });

  it('una especialidad que nadie hizo antes viene vacía: todos «nuevo», que es lo cierto', () => {
    const previo = previoDelChip('chocolates', antesTodo, antesPorEsp)!;
    expect(previo).toEqual([]);
    expect(compararPeriodos(ahora, previo)[0].direccion).toBe('nuevo');
  });

  it('una especialidad que el período anterior ni siquiera trae no se inventa como vacía', () => {
    expect(previoDelChip('seco', antesTodo, { chocolates: [] })).toBeNull();
  });
});

describe('textoDelta: la variación con coma, como se lee en Chile', () => {
  it('sube con signo más y coma decimal', () => {
    expect(textoDelta(17.7)).toBe('+17,7%');
  });

  it('baja con signo menos', () => {
    expect(textoDelta(-7.5)).toBe('-7,5%');
  });

  it('un entero va sin decimales, y el cero sin signo', () => {
    expect(textoDelta(1)).toBe('+1%');
    expect(textoDelta(0)).toBe('0%');
  });
});
