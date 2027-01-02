import { describe, it, expect } from 'vitest';
import {
  fechaDeSerial, nombresParaOlas, normalizar, personasDeCongelados, planRegistro, serialDeFecha, tiendaDeCadaFila,
  type FilaHoja, type LineaCongelados,
} from '../registroOlas';
import type { MovimientoPlanilla } from '../armarPlanilla';

// Los nombres son los medidos en la hoja el 05/11/2026. Varios llevan espacio al final a
// propósito: es lo que la hoja tiene y quitarlo rompe el cruce del bono.
const NOMBRES = new Map([
  ['Cristian Morales', 'Cristian Morales '],
  ['Christian Flores', 'Christian Flores'],
  ['Marcelo Vergara', 'MARCELO VERGARA'],
  ['Zervens Louissant', 'Zervens Louissant'],
  ['Simon Sabathier', 'Simón Sabathier'],
  ['Valentina Conejera', 'Valentina Conejera'],
  ['Diego Farr', 'Diego Farr'],
]);

function mov(p: Partial<MovimientoPlanilla> = {}): MovimientoPlanilla {
  return {
    cod: '57CAS', seccion: 'Comida', registros: 30, picker: 'Cristian Morales',
    cuenta: 'Pickers 18', asignadoEn: '2026-11-05 11:00:00', validadoEn: null,
    estado: 'assigned', ...p,
  };
}

/** El esqueleto tal como lo arma la hoja: la tienda solo en la primera fila del grupo. */
function grupo(desde: number, tienda: string): FilaHoja[] {
  return [
    { fila: desde,     tienda, seccion: 'COMIDA', pistolero: '', usuario: '' },
    { fila: desde + 1, tienda: '', seccion: 'ASEO ', pistolero: '', usuario: '' },
    { fila: desde + 2, tienda: '', seccion: 'HOGAR', pistolero: '', usuario: '' },
  ];
}

describe('normalizar', () => {
  it('ignora acentos, mayúsculas y espacios al borde', () => {
    expect(normalizar('ASEO ')).toBe('ASEO');
    expect(normalizar('Simón Sabathier')).toBe('SIMON SABATHIER');
    expect(normalizar('  hogar  ')).toBe('HOGAR');
  });

  it('colapsa la Ñ como el catálogo', () => {
    expect(normalizar('37VIÑ')).toBe(normalizar('37VIN'));
  });
});

describe('tiendaDeCadaFila', () => {
  it('arrastra la tienda a las filas que la dejan en blanco', () => {
    // La hoja pone el código solo en la primera fila del grupo; sin arrastrarlo, Aseo y Hogar
    // no calzarían con ninguna tienda y quedarían sin registrar.
    const m = tiendaDeCadaFila(grupo(10, '57CAS'));
    expect(m.get(10)).toBe('57CAS');
    expect(m.get(11)).toBe('57CAS');
    expect(m.get(12)).toBe('57CAS');
  });

  it('cambia de tienda al llegar al grupo siguiente', () => {
    const m = tiendaDeCadaFila([...grupo(10, '57CAS'), ...grupo(13, '28TEM')]);
    expect(m.get(12)).toBe('57CAS');
    expect(m.get(13)).toBe('28TEM');
    expect(m.get(15)).toBe('28TEM');
  });

  it('chocolates y congelados NO heredan la última tienda', () => {
    // Son del día entero. Si heredaran, el chocolate se registraría como si fuera de la última
    // tienda de la lista.
    const filas: FilaHoja[] = [...grupo(10, '57CAS'),
      { fila: 13, tienda: '', seccion: 'CHOCOLATES', pistolero: '', usuario: '' },
      { fila: 14, tienda: '', seccion: 'CONGELADOS', pistolero: '', usuario: '' }];
    const m = tiendaDeCadaFila(filas);
    expect(m.has(13)).toBe(false);
    expect(m.has(14)).toBe(false);
  });
});

describe('planRegistro: el caso normal', () => {
  it('escribe el nombre de la hoja en F y la cuenta de Odoo en S', () => {
    const p = planRegistro(
      [mov({ seccion: 'Comida' }), mov({ seccion: 'Aseo' }), mov({ seccion: 'Hogar' })],
      grupo(10, '57CAS'), NOMBRES);
    expect(p.escrituras).toEqual([
      { fila: 10, columna: 'F', valor: 'Cristian Morales ' },
      { fila: 10, columna: 'S', valor: 'Pickers 18' },
      { fila: 11, columna: 'F', valor: 'Cristian Morales ' },
      { fila: 11, columna: 'S', valor: 'Pickers 18' },
      { fila: 12, columna: 'F', valor: 'Cristian Morales ' },
      { fila: 12, columna: 'S', valor: 'Pickers 18' },
    ]);
    expect(p.avisos).toEqual([]);
    expect(p.filasAEscribir).toBe(3);
  });

  it('el nombre que va a F NO es el del sistema, es el de la hoja', () => {
    // Es el punto entero: «Simon Sabathier» en el sistema, «Simón Sabathier» en la hoja. Con el
    // del sistema el SUMIFS del bono no encuentra y esa persona cobra cero.
    const p = planRegistro([mov({ cod: '43CUR', picker: 'Simon Sabathier', cuenta: 'Pickers 4' })],
      grupo(10, '43CUR'), NOMBRES);
    expect(p.escrituras[0].valor).toBe('Simón Sabathier');
  });

  it('cada sección puede llevar una persona distinta', () => {
    // 50PTM el 05/11: Comida de Zervens, Aseo y Hogar de Marcelo.
    const p = planRegistro([
      mov({ cod: '50PTM', seccion: 'Comida', picker: 'Zervens Louissant', cuenta: 'Pickers 14' }),
      mov({ cod: '50PTM', seccion: 'Aseo',   picker: 'Marcelo Vergara',   cuenta: 'Pickers 7' }),
      mov({ cod: '50PTM', seccion: 'Hogar',  picker: 'Marcelo Vergara',   cuenta: 'Pickers 7' }),
    ], grupo(10, '50PTM'), NOMBRES);
    expect(p.escrituras.filter(e => e.columna === 'F').map(e => e.valor))
      .toEqual(['Zervens Louissant', 'MARCELO VERGARA', 'MARCELO VERGARA']);
  });

  it('calza la tienda aunque la Ñ venga distinta', () => {
    const p = planRegistro([mov({ cod: '37VIÑ' })], grupo(10, '37VIN'), NOMBRES);
    expect(p.escrituras).toHaveLength(2);
  });

  it('una tienda sin carga deja sus filas vacías, sin avisar', () => {
    // 75PUC el 05/11 no tuvo picker. La hoja la deja en blanco y así está bien.
    const p = planRegistro([], grupo(10, '75PUC'), NOMBRES);
    expect(p.escrituras).toEqual([]);
    expect(p.avisos).toEqual([]);
  });

  it('un movimiento anulado no se registra', () => {
    const p = planRegistro([mov({ estado: 'cancel' }), mov({ estado: 'confirmed' })],
      grupo(10, '57CAS'), NOMBRES);
    expect(p.escrituras).toEqual([]);
  });
});

describe('planRegistro: lo que NO se escribe', () => {
  it('una persona sin nombre para esta planilla se salta y se avisa', () => {
    const p = planRegistro([mov({ picker: 'Alguien Nuevo', cuenta: 'Pickers 99' })],
      grupo(10, '57CAS'), NOMBRES);
    expect(p.escrituras).toEqual([]);
    expect(p.avisos[0].tipo).toBe('sin-nombre-olas');
    expect(p.avisos[0].detalle).toContain('Alguien Nuevo');
  });

  it('dos pickers en una celda que tiene UNA sola fila se dejan a mano', () => {
    // Es un día armado antes del 21/11/2026, con tres filas fijas por tienda. Los dos no caben, y
    // elegir uno sería decidir a quién se le abona. Desde el 21/11 el esqueleto ya arma las dos
    // filas: ver «una celda con varias filas», más abajo.
    const p = planRegistro([
      mov({ seccion: 'Comida', picker: 'Cristian Morales', cuenta: 'Pickers 18', registros: 30 }),
      mov({ seccion: 'Comida', picker: 'Marcelo Vergara', cuenta: 'Pickers 7', registros: 54 }),
    ], grupo(10, '57CAS'), NOMBRES);
    expect(p.escrituras).toEqual([]);
    expect(p.avisos[0].tipo).toBe('pickers-distintos');
  });

  it('dos movimientos de la MISMA persona sí se escriben', () => {
    // 57CAS Comida el 05/11: 30 y 54, los dos de Cristian Morales. Una sola fila, un solo nombre.
    const p = planRegistro([
      mov({ seccion: 'Comida', registros: 30 }),
      mov({ seccion: 'Comida', registros: 54 }),
    ], grupo(10, '57CAS'), NOMBRES);
    expect(p.escrituras).toEqual([
      { fila: 10, columna: 'F', valor: 'Cristian Morales ' },
      { fila: 10, columna: 'S', valor: 'Pickers 18' },
    ]);
  });

  it('una celda que ya dice otra cosa no se pisa', () => {
    const filas = grupo(10, '57CAS');
    filas[0] = { ...filas[0], pistolero: 'OTRA PERSONA', usuario: 'Pickers 2' };
    const p = planRegistro([mov()], filas, NOMBRES);
    expect(p.escrituras).toEqual([]);
    expect(p.avisos[0].tipo).toBe('ya-escrita');
    expect(p.avisos[0].detalle).toContain('OTRA PERSONA');
  });

  it('una celda que ya dice LO MISMO no se reescribe ni avisa', () => {
    const filas = grupo(10, '57CAS');
    filas[0] = { ...filas[0], pistolero: 'Cristian Morales ', usuario: 'Pickers 18' };
    const p = planRegistro([mov()], filas, NOMBRES);
    expect(p.escrituras).toEqual([]);
    expect(p.avisos).toEqual([]);
  });

  it('una tienda con trabajo que no tiene fila en la hoja se avisa', () => {
    // El esqueleto se arma antes del turno y puede quedar corto. Sin aviso, esa tienda
    // simplemente no quedaría registrada y nadie lo notaría.
    const p = planRegistro([mov({ cod: '99XXX' })], grupo(10, '57CAS'), NOMBRES);
    expect(p.avisos.some(a => a.tipo === 'sin-fila' && a.detalle.includes('99XXX'))).toBe(true);
  });

  it('nunca escribe en una columna que no sea F o S', () => {
    // La hoja tiene fórmulas en T, U y X, y A/B/C las pone el esqueleto. Es el invariante que
    // impide que este registro rompa algo que no es suyo.
    const p = planRegistro(
      [mov({ seccion: 'Comida' }), mov({ seccion: 'Aseo' }), mov({ seccion: 'Hogar' })],
      grupo(10, '57CAS'), NOMBRES);
    expect(p.escrituras.every(e => e.columna === 'F' || e.columna === 'S')).toBe(true);
  });
});

describe('planRegistro: los chocolates', () => {
  const filasChoc: FilaHoja[] = [
    { fila: 20, tienda: '', seccion: 'CHOCOLATES', pistolero: '', usuario: '' },
    { fila: 21, tienda: '', seccion: 'CHOCOLATES', pistolero: '', usuario: '' },
  ];

  it('agrupa por persona: una fila por persona, no por tienda', () => {
    // En la planilla el chocolate sale por tienda; en la hoja es una fila por persona del día.
    const p = planRegistro([
      mov({ cod: '57CAS', seccion: 'Chocolates', picker: 'Diego Farr', cuenta: 'Pickers 11', registros: 18 }),
      mov({ cod: '28TEM', seccion: 'Chocolates', picker: 'Valentina Conejera', cuenta: 'Pickers 13', registros: 13 }),
      mov({ cod: '60PBL', seccion: 'Chocolates', picker: 'Diego Farr', cuenta: 'Pickers 11', registros: 8 }),
    ], filasChoc, NOMBRES);
    expect(p.escrituras).toEqual([
      { fila: 20, columna: 'F', valor: 'Diego Farr' },          // 18+8 = 26, va primero
      { fila: 20, columna: 'S', valor: 'Pickers 11' },
      { fila: 21, columna: 'F', valor: 'Valentina Conejera' },  // 13
      { fila: 21, columna: 'S', valor: 'Pickers 13' },
    ]);
  });

  it('el orden sale del volumen, no de en qué tienda apareció primero', () => {
    const p = planRegistro([
      mov({ cod: '57CAS', seccion: 'Chocolates', picker: 'Valentina Conejera', cuenta: 'Pickers 13', registros: 4 }),
      mov({ cod: '28TEM', seccion: 'Chocolates', picker: 'Diego Farr', cuenta: 'Pickers 11', registros: 40 }),
    ], filasChoc, NOMBRES);
    expect(p.escrituras[0].valor).toBe('Diego Farr');
  });

  it('más personas que filas: avisa y escribe las de más volumen', () => {
    const p = planRegistro([
      mov({ seccion: 'Chocolates', picker: 'Diego Farr', cuenta: 'Pickers 11', registros: 30 }),
      mov({ cod: '28TEM', seccion: 'Chocolates', picker: 'Valentina Conejera', cuenta: 'Pickers 13', registros: 20 }),
      mov({ cod: '60PBL', seccion: 'Chocolates', picker: 'Cristian Morales', cuenta: 'Pickers 18', registros: 10 }),
    ], filasChoc, NOMBRES);
    expect(p.avisos.some(a => a.tipo === 'chocolates-no-calza')).toBe(true);
    expect(p.escrituras.filter(e => e.columna === 'F').map(e => e.valor))
      .toEqual(['Diego Farr', 'Valentina Conejera']);
  });

  // El 22/12/2026 una persona hizo chocolates con dos cuentas. Iba una sola fila, con la primera cuenta, y los 23
  // movimientos de la otra quedaron sin registrar: el bono cruza por fecha + cuenta.
  const DE_PRUEBA = new Map([['Ana Prueba', 'Ana Prueba'], ['Beto Prueba', 'Beto Prueba']]);
  const DOS_CUENTAS = [
    mov({ cod: '57CAS', seccion: 'Chocolates', picker: 'Ana Prueba', cuenta: 'Pickers 11', registros: 9 }),
    mov({ cod: '28TEM', seccion: 'Chocolates', picker: 'Ana Prueba', cuenta: 'Pickers 13', registros: 40 }),
  ];

  it('una persona con dos cuentas lleva una fila por cada cuenta', () => {
    const p = planRegistro(DOS_CUENTAS, filasChoc, DE_PRUEBA);
    expect(p.escrituras).toEqual([
      { fila: 20, columna: 'F', valor: 'Ana Prueba' },
      { fila: 20, columna: 'S', valor: 'Pickers 13' },
      { fila: 21, columna: 'F', valor: 'Ana Prueba' },
      { fila: 21, columna: 'S', valor: 'Pickers 11' },
    ]);
    expect(p.avisos).toEqual([]);
  });

  it('si la hoja no tiene fila para la segunda cuenta, dice de quién y de qué cuenta', () => {
    const p = planRegistro(DOS_CUENTAS, filasChoc.slice(0, 1), DE_PRUEBA);
    const aviso = p.avisos.find(a => a.tipo === 'chocolates-no-calza');
    expect(aviso?.detalle).toContain('Ana Prueba');
    expect(aviso?.detalle).toContain('Pickers 11');
  });

  it('registrar otra vez no mueve a nadie aunque haya cambiado quién hizo más', () => {
    // La fila 20 ya es de Ana; en la segunda pasada Beto va primero por volumen. Antes se comparaba fila por
    // fila en orden: la de Ana salía como ajena y Beto, o Ana, quedaba sin escribir.
    const ya: FilaHoja[] = [
      { ...filasChoc[0], pistolero: 'Ana Prueba', usuario: 'Pickers 13' }, filasChoc[1],
    ];
    const p = planRegistro([
      mov({ cod: '57CAS', seccion: 'Chocolates', picker: 'Beto Prueba', cuenta: 'Pickers 11', registros: 90 }),
      mov({ cod: '28TEM', seccion: 'Chocolates', picker: 'Ana Prueba', cuenta: 'Pickers 13', registros: 40 }),
    ], ya, DE_PRUEBA);
    expect(p.avisos).toEqual([]);
    expect(p.escrituras).toEqual([
      { fila: 21, columna: 'F', valor: 'Beto Prueba' },
      { fila: 21, columna: 'S', valor: 'Pickers 11' },
    ]);
  });

  it('una fila con solo el nombre no se queda con la cuenta que ya tiene la suya', () => {
    const ya: FilaHoja[] = [
      { ...filasChoc[0], pistolero: 'Ana Prueba' },
      { ...filasChoc[1], pistolero: 'Ana Prueba', usuario: 'Pickers 13' },
    ];
    const p = planRegistro(DOS_CUENTAS, ya, DE_PRUEBA);
    expect(p.escrituras).toEqual([{ fila: 20, columna: 'S', valor: 'Pickers 11' }]);
    expect(p.avisos).toEqual([]);
  });

  it('sin lo de la vista Congelados, sus filas no se tocan', () => {
    // Como hasta el 30/12/2026: sin las líneas de Congelados no hay a quién escribir.
    const filas: FilaHoja[] = [{ fila: 30, tienda: '', seccion: 'CONGELADOS', pistolero: '', usuario: '' }];
    const p = planRegistro([mov({ seccion: 'Comida' })], filas, NOMBRES);
    expect(p.escrituras).toEqual([]);
  });
});

describe('el serial de la fecha', () => {
  it('convierte en los dos sentidos', () => {
    // Medido contra la hoja: el bloque del 05/11/2026 tiene 46331 en la columna A.
    expect(serialDeFecha('2026-11-05')).toBe(46331);
    expect(fechaDeSerial(46331)).toBe('2026-11-05');
    expect(serialDeFecha('2026-11-06')).toBe(46332);
  });

  it('rechaza el serial roto que la hoja tiene hoy', () => {
    // El 06/11/2026 el bloque del día traía −619871: alguien tipeó el año «0202». Ni esta
    // función ni el XLOOKUP del bono lo encuentran, así que tiene que dar null y no una fecha
    // del año 202 que parecería un dato válido.
    expect(fechaDeSerial(-619871)).toBeNull();
    expect(fechaDeSerial(0)).toBeNull();
    expect(fechaDeSerial(NaN)).toBeNull();
  });

  it('ida y vuelta sobre un mes entero', () => {
    for (let d = 1; d <= 30; d++) {
      const iso = `2026-11-${String(d).padStart(2, '0')}`;
      expect(fechaDeSerial(serialDeFecha(iso))).toBe(iso);
    }
  });
});

describe('planRegistro: la fila de Falabella Full', () => {
  // La hoja la tiene vacía desde el 23/07/2026 y esta planilla no la llena: el trabajo de
  // Falabella Full no se paga por acá. No es una sección DESCONOCIDA —es una que se deja a mano,
  // como congelados—, y tratarla de desconocida sacaba un aviso falso en cada registro de lunes
  // y miércoles.
  const conCola = (seccion: string): FilaHoja[] => [
    ...grupo(10, '57CAS'),
    { fila: 13, tienda: '', seccion: 'CONGELADOS', pistolero: '', usuario: '' },
    { fila: 14, tienda: '', seccion, pistolero: '', usuario: '' },
  ];

  it('no se le escribe nada', () => {
    const plan = planRegistro([mov()], conCola('Fala full'), NOMBRES);
    expect(plan.escrituras.some(e => e.fila === 14)).toBe(false);
  });

  it('no saca un aviso de «sección desconocida», en ninguna de sus grafías', () => {
    // «FALABELLA FULL» es la que se escribe desde el 12/11/2026. Las dos en minúscula quedaron en
    // 45 filas históricas y tienen que seguir pasando: si dejaran de reconocerse, cada lunes y
    // cada miércoles anterior a la unificación sacaría un aviso falso. «Falabella Full» entra de
    // yapa porque el calce es normalizado.
    for (const grafia of ['Fala full', 'falabella full', 'FALABELLA FULL', 'Falabella Full']) {
      const plan = planRegistro([mov()], conCola(grafia), NOMBRES);
      expect(plan.avisos.map(a => a.detalle).join(' | ')).not.toContain('desconocida');
    }
  });

  it('una sección que de verdad no se conoce sigue avisando', () => {
    const plan = planRegistro([mov()], conCola('PANADERÍA'), NOMBRES);
    expect(plan.avisos.some(a => a.detalle.includes('desconocida'))).toBe(true);
  });
});

describe('planRegistro: una celda con varias filas', () => {
  // 62PLD, miércoles 18/11/2026. La Comida la hicieron dos cuentas; desde el 21/11/2026 el
  // esqueleto le arma dos filas de COMIDA a esa tienda.
  const NOMBRES_PLD = new Map([...NOMBRES, ['Sebasthian Cortez', 'SEBASTHIAN CORTEZ']]);

  const pld = (): FilaHoja[] => [
    { fila: 10, tienda: '62PLD', seccion: 'COMIDA', pistolero: '', usuario: '' },
    { fila: 11, tienda: '',      seccion: 'COMIDA', pistolero: '', usuario: '' },
    { fila: 12, tienda: '',      seccion: 'ASEO ',  pistolero: '', usuario: '' },
    { fila: 13, tienda: '',      seccion: 'HOGAR',  pistolero: '', usuario: '' },
  ];

  const sebas = (p: Partial<MovimientoPlanilla> = {}) =>
    mov({ cod: '62PLD', picker: 'Sebasthian Cortez', cuenta: 'Adquisiciones', registros: 40, ...p });
  const marcelo = (p: Partial<MovimientoPlanilla> = {}) =>
    mov({ cod: '62PLD', picker: 'Marcelo Vergara', cuenta: 'Pickers 7', registros: 20, ...p });

  const MOVS = [
    sebas({ seccion: 'Comida' }), marcelo({ seccion: 'Comida' }),
    sebas({ seccion: 'Aseo' }), sebas({ seccion: 'Hogar' }),
  ];

  /** La hoja después de escribir lo que dice el plan. */
  const aplicar = (filas: FilaHoja[], escrituras: { fila: number; columna: 'F' | 'S'; valor: string }[]) =>
    filas.map(f => {
      const g = { ...f };
      for (const e of escrituras) {
        if (e.fila !== f.fila) continue;
        if (e.columna === 'F') g.pistolero = e.valor; else g.usuario = e.valor;
      }
      return g;
    });

  it('el caso del 18/11: cada uno queda en su fila de COMIDA', () => {
    const p = planRegistro(MOVS, pld(), NOMBRES_PLD);
    expect(p.escrituras).toEqual([
      { fila: 10, columna: 'F', valor: 'SEBASTHIAN CORTEZ' },
      { fila: 10, columna: 'S', valor: 'Adquisiciones' },
      { fila: 11, columna: 'F', valor: 'MARCELO VERGARA' },
      { fila: 11, columna: 'S', valor: 'Pickers 7' },
      { fila: 12, columna: 'F', valor: 'SEBASTHIAN CORTEZ' },
      { fila: 12, columna: 'S', valor: 'Adquisiciones' },
      { fila: 13, columna: 'F', valor: 'SEBASTHIAN CORTEZ' },
      { fila: 13, columna: 'S', valor: 'Adquisiciones' },
    ]);
    expect(p.avisos).toEqual([]);
    expect(p.filasAEscribir).toBe(4);
  });

  it('la primera fila de la sección es para el que hizo más', () => {
    const p = planRegistro([sebas({ registros: 5 }), marcelo({ registros: 90 })], pld(), NOMBRES_PLD);
    expect(p.escrituras.find(e => e.fila === 10 && e.columna === 'F')?.valor).toBe('MARCELO VERGARA');
  });

  it('registrar dos veces no reescribe nada ni avisa', () => {
    const primera = planRegistro(MOVS, pld(), NOMBRES_PLD);
    const segunda = planRegistro(MOVS, aplicar(pld(), primera.escrituras), NOMBRES_PLD);
    expect(segunda.escrituras).toEqual([]);
    expect(segunda.avisos).toEqual([]);
  });

  it('si entre un registro y otro cambia quién hizo más, nadie se mueve de fila', () => {
    // A media mañana Sebasthian iba adelante; al cierre, Marcelo. Las filas ya escritas se
    // reconocen por lo que dicen, no por el orden de volumen.
    const manana = planRegistro([sebas({ registros: 40 }), marcelo({ registros: 20 })], pld(), NOMBRES_PLD);
    const hoja = aplicar(pld(), manana.escrituras);
    const cierre = planRegistro([sebas({ registros: 40 }), marcelo({ registros: 95 })], hoja, NOMBRES_PLD);
    expect(cierre.escrituras).toEqual([]);
    expect(cierre.avisos).toEqual([]);
  });

  it('una fila que alguien completó a mano con uno de los dos se reconoce, y el otro va a la libre', () => {
    const filas = pld();
    filas[1] = { ...filas[1], pistolero: 'SEBASTHIAN CORTEZ', usuario: 'Adquisiciones' };
    const p = planRegistro([sebas(), marcelo()], filas, NOMBRES_PLD);
    expect(p.escrituras).toEqual([
      { fila: 10, columna: 'F', valor: 'MARCELO VERGARA' },
      { fila: 10, columna: 'S', valor: 'Pickers 7' },
    ]);
    expect(p.avisos).toEqual([]);
  });

  it('una fila a medio llenar se completa con el par que calza en lo que tiene', () => {
    // La fila 11 tiene solo la cuenta de Marcelo: es suya, aunque él sea el de menos volumen.
    const filas = pld();
    filas[1] = { ...filas[1], usuario: 'Pickers 7' };
    const p = planRegistro([sebas(), marcelo()], filas, NOMBRES_PLD);
    expect(p.escrituras).toEqual([
      { fila: 10, columna: 'F', valor: 'SEBASTHIAN CORTEZ' },
      { fila: 10, columna: 'S', valor: 'Adquisiciones' },
      { fila: 11, columna: 'F', valor: 'MARCELO VERGARA' },
    ]);
  });

  it('una fila con alguien que no hizo la celda no se pisa, y se avisa a quién le faltó lugar', () => {
    const filas = pld();
    filas[0] = { ...filas[0], pistolero: 'OTRA PERSONA', usuario: 'Pickers 2' };
    const p = planRegistro([sebas(), marcelo()], filas, NOMBRES_PLD);
    // Sebasthian, el de más volumen, toma la única libre; Marcelo queda sin fila.
    expect(p.escrituras.filter(e => e.columna === 'F'))
      .toEqual([{ fila: 11, columna: 'F', valor: 'SEBASTHIAN CORTEZ' }]);
    expect(p.avisos.map(a => a.tipo)).toEqual(['ya-escrita', 'sin-fila-libre']);
    expect(p.avisos[1].detalle).toContain('Marcelo Vergara');
  });

  it('alguien sin nombre para esta planilla se avisa y su fila queda libre para escribirlo a mano', () => {
    const p = planRegistro(
      [sebas(), mov({ cod: '62PLD', picker: 'Alguien Nuevo', cuenta: 'Pickers 99', registros: 60 })],
      pld(), NOMBRES_PLD);
    expect(p.avisos.map(a => a.tipo)).toEqual(['sin-nombre-olas']);
    // Aunque Alguien Nuevo hizo más, no puede escribirse: Sebasthian va a la primera libre y la
    // otra queda vacía.
    expect(p.escrituras).toEqual([
      { fila: 10, columna: 'F', valor: 'SEBASTHIAN CORTEZ' },
      { fila: 10, columna: 'S', valor: 'Adquisiciones' },
    ]);
  });

  it('la misma persona con dos cuentas queda en dos filas, una por cuenta', () => {
    const p = planRegistro(
      [marcelo({ cuenta: 'Pickers 7', registros: 30 }), marcelo({ cuenta: 'Adquisiciones', registros: 10 })],
      pld(), NOMBRES_PLD);
    expect(p.escrituras.filter(e => e.columna === 'S').map(e => [e.fila, e.valor]))
      .toEqual([[10, 'Pickers 7'], [11, 'Adquisiciones']]);
  });

  it('una línea agregada a mano, sin cuenta, no abre otra fila', () => {
    // Se suma a la de esa persona, que sí tiene cuenta. Una celda de dos filas con un solo par
    // deja la segunda vacía, como una tienda sin carga.
    const p = planRegistro([sebas(), sebas({ cuenta: undefined, registros: 3 })], pld(), NOMBRES_PLD);
    expect(p.escrituras).toEqual([
      { fila: 10, columna: 'F', valor: 'SEBASTHIAN CORTEZ' },
      { fila: 10, columna: 'S', valor: 'Adquisiciones' },
    ]);
    expect(p.avisos).toEqual([]);
  });

  it('tres pares y dos filas: la celda entera queda a mano, como antes', () => {
    const p = planRegistro([
      sebas(), marcelo(),
      mov({ cod: '62PLD', picker: 'Cristian Morales', cuenta: 'Pickers 18', registros: 10 }),
    ], pld(), NOMBRES_PLD);
    expect(p.escrituras.some(e => e.fila === 10 || e.fila === 11)).toBe(false);
    expect(p.avisos[0].tipo).toBe('pickers-distintos');
    expect(p.avisos[0].detalle).toContain('2 filas');
  });

  it('las escrituras salen en orden de fila aunque se decidan en otro orden', () => {
    // La fila 11 se reconoce primero —ya tiene algo— y la 10 se llena después, por libre.
    const filas = pld();
    filas[1] = { ...filas[1], usuario: 'Pickers 7' };
    const p = planRegistro(MOVS, filas, NOMBRES_PLD);
    const orden = p.escrituras.map(e => e.fila);
    expect(orden).toEqual([...orden].sort((a, b) => a - b));
  });
});

describe('nombresParaOlas', () => {
  const DUENOS = [
    { display_name: 'Cristian Morales', nombre_olas: 'Cristian Morales ' },
    { display_name: 'Francisca Marivil', nombre_olas: 'Francisca Marivil' },
    { display_name: 'Bryan Montecinos', nombre_olas: null },
    { display_name: null, nombre_olas: null },
  ];

  it('los dueños van con su nombre de olas, sin recortar', () => {
    const m = nombresParaOlas(DUENOS, []);
    expect(m.get('Cristian Morales')).toBe('Cristian Morales ');
    expect(m.has('Bryan Montecinos')).toBe(false);
  });
  it('un apoyo de la lista va con su nombre tal cual', () => {
    const m = nombresParaOlas(DUENOS, [{ nombre: 'Manuel Castillo', apoyo: true, activo: true }]);
    expect(m.get('Manuel Castillo')).toBe('Manuel Castillo');
  });
  it('alguien del equipo sin cuenta propia SÍ, con su nombre (Demian Sierra, 08/12/2026)', () => {
    // El 08/12 usó la cuenta de Jefferson Negrete junto con Javiera Gonzalez, y su fila quedó
    // vacía. La grafía del bono la pone después `nombresParaElBono`.
    const m = nombresParaOlas(DUENOS, [{ nombre: 'Demian Sierra', apoyo: false, activo: true }]);
    expect(m.get('Demian Sierra')).toBe('Demian Sierra');
  });
  it('alguien del equipo que se llama como un dueño tampoco le pisa el nombre de olas', () => {
    const m = nombresParaOlas(DUENOS, [{ nombre: 'Cristian Morales', apoyo: false, activo: true }]);
    expect(m.get('Cristian Morales')).toBe('Cristian Morales ');
  });
  it('quien se quitó de la lista no entra', () => {
    const m = nombresParaOlas(DUENOS, [{ nombre: 'Joshua Ortiz', apoyo: true, activo: false }]);
    expect(m.has('Joshua Ortiz')).toBe(false);
  });
  it('un apoyo que se llama como un dueño no le pisa el nombre de olas', () => {
    const m = nombresParaOlas(DUENOS, [{ nombre: 'Cristian Morales', apoyo: true, activo: true }]);
    expect(m.get('Cristian Morales')).toBe('Cristian Morales ');
  });
  it('ni le inventa uno a un dueño que no lo tiene', () => {
    const m = nombresParaOlas(DUENOS, [{ nombre: 'Bryan Montecinos', apoyo: true, activo: true }]);
    expect(m.has('Bryan Montecinos')).toBe(false);
  });
});

describe('planRegistro: un nombre elegido en Picking', () => {
  it('el apoyo va a F con su nombre, sin «(Apoyo)», y la cuenta que usó a S', () => {
    const nombres = nombresParaOlas([{ display_name: 'Francisca Marivil', nombre_olas: 'Francisca Marivil' }],
      [{ nombre: 'Benjamín Leiva', apoyo: true, activo: true }]);
    const p = planRegistro(
      [mov({ cod: '02SCL', picker: 'Benjamín Leiva', cuenta: 'Supervisor Web', apoyo: true, elegido: { en: 'picking', hora: '12:41', por: null } })],
      grupo(10, '02SCL'), nombres);
    expect(p.escrituras).toEqual([
      { fila: 10, columna: 'F', valor: 'Benjamín Leiva' },
      { fila: 10, columna: 'S', valor: 'Supervisor Web' },
    ]);
    expect(p.avisos).toEqual([]);
  });
  it('alguien que no está en la lista se avisa, y el aviso dice dónde se completa', () => {
    const p = planRegistro(
      [mov({ cod: '06MQH', picker: 'Constanza Huinca', cuenta: 'Supervisor Web', elegido: { en: 'picking', hora: '12:41', por: null } })],
      grupo(10, '06MQH'), NOMBRES);
    expect(p.escrituras).toEqual([]);
    expect(p.avisos).toEqual([{ tipo: 'sin-nombre-olas',
      detalle: '06MQH Comida: «Constanza Huinca» no tiene nombre para esta planilla — se completa en Ajustes › Pickers y apoyos' }]);
  });
});

describe('planRegistro: una cuenta con dos personas el mismo día', () => {
  // El 04/12/2026: Control Interno hizo 20CTC. Si en la Planilla se elige a Geraldine Guerra (apoyo)
  // para Hogar y Aseo queda con el dueño, cada uno va en su fila — y la hoja del bono, que busca por
  // fecha + cuenta, igual pondría todo con el nombre de la primera fila.
  const nombres = nombresParaOlas([{ display_name: 'Martin Villarroel', nombre_olas: 'Martin Villarroel' }],
                                  [{ nombre: 'Geraldine Guerra', apoyo: true, activo: true }]);
  const movs = [
    mov({ cod: '20CTC', seccion: 'Aseo', picker: 'Martin Villarroel', cuenta: 'Control Interno', registros: 18, estado: 'done' }),
    mov({ cod: '20CTC', seccion: 'Hogar', picker: 'Geraldine Guerra', cuenta: 'Control Interno', registros: 50, estado: 'done' }),
  ];

  it('escribe a cada uno en su fila', () => {
    const { escrituras } = planRegistro(movs, grupo(10, '20CTC'), nombres);
    expect(escrituras).toContainEqual({ fila: 11, columna: 'F', valor: 'Martin Villarroel' });
    expect(escrituras).toContainEqual({ fila: 12, columna: 'F', valor: 'Geraldine Guerra' });
  });

  it('y avisa que la hoja del bono va a poner todo con el nombre de la primera fila', () => {
    const { avisos } = planRegistro(movs, grupo(10, '20CTC'), nombres);
    const compartidas = avisos.filter(a => a.tipo === 'cuenta-compartida');
    expect(compartidas).toHaveLength(1);
    expect(compartidas[0].detalle).toContain('Martin Villarroel (20CTC Aseo) y Geraldine Guerra (20CTC Hogar)');
    expect(compartidas[0].detalle).toContain('va a quedar a nombre de Martin Villarroel');
  });

  it('con una sola persona por cuenta no avisa nada', () => {
    const { avisos } = planRegistro([movs[0]], grupo(10, '20CTC'), nombres);
    expect(avisos.filter(a => a.tipo === 'cuenta-compartida')).toEqual([]);
  });
});

// Congelados, desde el 30/12/2026: «Registrar en olas» llena sus dos filas, una por persona. Casos reales del 29/12:
// Joe Idrovo con «Movimiento interno» (8 movimientos, 299 líneas) y Haisemberg Garmendia con «Mario Patiño» (18, 494).
describe('las filas de CONGELADOS', () => {
  const NOMBRES_CONG = new Map([...NOMBRES, ['Joe Idrovo', 'Joe Idrovo'], ['Haisemberg Garmendia', 'Haisemberg Garmendia']]);
  const cong = (persona: string, cuenta: string, registros: number, estado = 'done'): LineaCongelados =>
    ({ persona, cuenta, registros, estado });
  const DIA_29: LineaCongelados[] = [
    cong('Joe Idrovo', 'Movimiento interno', 299), cong('Haisemberg Garmendia', 'Mario Patiño', 494),
  ];
  const dosFilas = (f = ['', ''], s = ['', '']): FilaHoja[] => [
    { fila: 13, tienda: '', seccion: 'CONGELADOS', pistolero: f[0], usuario: s[0] },
    { fila: 14, tienda: '', seccion: 'CONGELADOS', pistolero: f[1], usuario: s[1] },
  ];

  it('una fila por persona, de la que más hizo a la que menos, con su cuenta en S', () => {
    const p = planRegistro([mov()], dosFilas(), NOMBRES_CONG, DIA_29);
    expect(p.escrituras).toEqual([
      { fila: 13, columna: 'F', valor: 'Haisemberg Garmendia' }, { fila: 13, columna: 'S', valor: 'Mario Patiño' },
      { fila: 14, columna: 'F', valor: 'Joe Idrovo' }, { fila: 14, columna: 'S', valor: 'Movimiento interno' },
    ]);
    expect(p.avisos.filter(a => a.tipo.startsWith('congelados'))).toEqual([]);
  });

  it('lo que ya se llenó a mano se reconoce: registrar después no mueve a nadie de fila', () => {
    const p = planRegistro([mov()], dosFilas(['Joe Idrovo', ''], ['Movimiento interno', '']), NOMBRES_CONG, DIA_29);
    expect(p.escrituras).toEqual([
      { fila: 14, columna: 'F', valor: 'Haisemberg Garmendia' }, { fila: 14, columna: 'S', valor: 'Mario Patiño' },
    ]);
  });

  it('una fila con las cuentas cruzadas (el 23/12) no se pisa: se avisa', () => {
    const p = planRegistro([mov()], dosFilas(['Haisemberg Garmendia', ''], ['Movimiento interno', '']),
      NOMBRES_CONG, DIA_29);
    expect(p.escrituras.filter(e => e.fila === 13)).toEqual([]);
    expect(p.avisos.some(a => a.tipo === 'ya-escrita' && a.detalle.includes('Fila 13 (Congelados)'))).toBe(true);
  });

  it('con tres personas no se agrega fila: van las dos que más hicieron y se avisa de la tercera', () => {
    const p = planRegistro([mov()], dosFilas(), NOMBRES_CONG,
      [...DIA_29, cong('Christian Flores', 'Pickers 16', 120)]);
    expect(p.escrituras.map(e => e.valor)).not.toContain('Christian Flores');
    expect(p.avisos.find(a => a.tipo === 'congelados-no-calza')?.detalle).toContain('«Christian Flores»');
  });

  it('quien cubre va en el recuadro vacío, con la cuenta que usó', () => {
    // 26/10/2026: faltó uno y Christian Flores cubrió con «Pickers 16».
    const p = planRegistro([mov()], dosFilas(['Joe Idrovo', ''], ['Mario Patiño', '']), NOMBRES_CONG,
      [cong('Joe Idrovo', 'Mario Patiño', 300), cong('Christian Flores', 'Pickers 16', 120)]);
    expect(p.escrituras).toEqual([
      { fila: 14, columna: 'F', valor: 'Christian Flores' }, { fila: 14, columna: 'S', valor: 'Pickers 16' },
    ]);
  });

  it('una persona sin nombre para la planilla no toma fila y se avisa dónde se completa', () => {
    const p = planRegistro([mov()], dosFilas(), NOMBRES_CONG, [cong('Persona Nueva', 'Pickers 30', 50)]);
    expect(p.escrituras).toEqual([]);
    expect(p.avisos.find(a => a.tipo === 'sin-nombre-olas')?.detalle).toContain('Congelados: «Persona Nueva»');
  });

  it('si la hoja no tiene filas de CONGELADOS ese día, no se escribe nada y no se inventa', () => {
    expect(planRegistro([mov()], grupo(10, '57CAS'), NOMBRES_CONG, DIA_29).escrituras
      .some(e => e.valor === 'Joe Idrovo')).toBe(false);
  });
});

describe('personasDeCongelados', () => {
  it('junta por persona, suma líneas y elige la cuenta con más; avisa si usó dos', () => {
    const r = personasDeCongelados([
      { persona: 'Joe Idrovo', cuenta: 'Movimiento interno', registros: 200, estado: 'done' },
      { persona: 'joe idrovo ', cuenta: 'Mario Patiño', registros: 40, estado: 'assigned' },
      { persona: 'Joe Idrovo', cuenta: 'Movimiento interno', registros: 99, estado: 'done' },
    ]);
    expect(r).toEqual([{ persona: 'Joe Idrovo', cuenta: 'Movimiento interno', registros: 339,
      cuentas: ['Movimiento interno', 'Mario Patiño'] }]);
    const p = planRegistro([mov()], [{ fila: 13, tienda: '', seccion: 'CONGELADOS', pistolero: '', usuario: '' }],
      new Map([['Joe Idrovo', 'Joe Idrovo']]), [
        { persona: 'Joe Idrovo', cuenta: 'Movimiento interno', registros: 200, estado: 'done' },
        { persona: 'Joe Idrovo', cuenta: 'Mario Patiño', registros: 40, estado: 'done' },
      ]);
    expect(p.avisos.find(a => a.tipo === 'congelados-dos-cuentas')?.detalle).toContain('en S va Movimiento interno');
  });

  it('lo anulado, lo sin liberar y lo sin persona no cuentan', () => {
    expect(personasDeCongelados([
      { persona: 'Joe Idrovo', cuenta: 'Movimiento interno', registros: 10, estado: 'cancel' },
      { persona: '', cuenta: 'Mario Patiño', registros: 10, estado: 'done' },
      { persona: 'Haisemberg Garmendia', cuenta: 'Mario Patiño', registros: 10, estado: 'confirmed' },
    ])).toEqual([]);
  });
});
