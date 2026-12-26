import { describe, it, expect } from 'vitest';
import {
  atribuir, filasDeRegistro, indiceRegistro, opParaAtribuir, resumenAtribucion, seccionDeHoja,
  traductorDeRegistro, type FilaRegistro, type OpParaAtribuir,
} from '../atribucion';

// Las personas y cuentas son las reales de noviembre de 2026; el registro está recortado.
const fila = (fecha: string, tienda: string, seccion: FilaRegistro['seccion'], persona: string, cuenta: string): FilaRegistro =>
  ({ fecha, tienda, seccion, persona, cuenta });

const REGISTRO: FilaRegistro[] = [
  fila('2026-11-02', '41ANA', 'Comida', 'Maria Camila Gonzalez', 'Pickers 1'),
  fila('2026-11-02', '41ANA', 'Aseo', 'Israel Bustos', 'Pickers 12'),
  fila('2026-11-02', '17MAI', 'Comida', 'Christian Flores', 'Pickers 16'),
  fila('2026-11-02', '', 'Chocolates', 'Diego Farr', 'Pickers 11'),
  fila('2026-11-02', '', 'Congelados', 'Joe Idrovo', 'Mario Patiño'),
  fila('2026-11-02', '', 'Congelados', 'Haisemberg Garmendia', 'Mario Patiño'),
  // El 03/11 las filas de CONGELADOS quedaron sin cuenta escrita, como el 11 y el 13/11 reales.
  fila('2026-11-03', '41ANA', 'Comida', 'Maria Camila Gonzalez', 'Pickers 1'),
  fila('2026-11-03', '', 'Congelados', 'Joe Idrovo', ''),
  fila('2026-11-03', '', 'Congelados', 'Haisemberg Garmendia', ''),
  fila('2026-11-05', '41ANA', 'Comida', 'Maria Camila Gonzalez', 'Pickers 1'),
];
const IDX = indiceRegistro(REGISTRO);
// El dueño ACTUAL de cada cuenta, como lo guarda `picker_canonical_names` el 30/11.
const DUENO: Record<string, string> = { 'pickers 1': 'Marjorie Arriagada', 'pickers 16': 'Christian Flores' };
const dueno = (c: string) => DUENO[c.toLowerCase()] ?? c;

describe('seccionDeHoja', () => {
  it('lee las cinco secciones aunque la hoja cambie las mayúsculas', () => {
    expect(seccionDeHoja('COMIDA')).toBe('Comida');
    expect(seccionDeHoja('ASEO ')).toBe('Aseo');
    expect(seccionDeHoja('hogar')).toBe('Hogar');
    expect(seccionDeHoja('chocolates')).toBe('Chocolates');
    expect(seccionDeHoja('congelados')).toBe('Congelados');
  });
  it('Falabella Full y lo vacío no son secciones de picking', () => {
    expect(seccionDeHoja('FALABELLA FULL')).toBeNull();
    expect(seccionDeHoja('Fala full')).toBeNull();
    expect(seccionDeHoja('')).toBeNull();
  });
});

describe('filasDeRegistro', () => {
  const cruda = (fila: number, fecha: string, tienda: string, seccion: string, pistolero: string, usuario: string) =>
    ({ fila, fecha, tienda, seccion, pistolero, usuario });

  it('arrastra la tienda dentro del día; chocolates y congelados son del día entero', () => {
    const r = filasDeRegistro([
      cruda(1, '2026-11-02', '41ANA', 'COMIDA', 'Juliette Mendoza', 'Pickers 6'),
      cruda(2, '2026-11-02', '', 'ASEO ', 'Jhon Negrette', 'Pickers 3'),
      cruda(3, '2026-11-02', '', 'CHOCOLATES', 'Diego Farr', 'Pickers 11'),
      cruda(4, '2026-11-02', '', 'CONGELADOS', 'Joe Idrovo', 'Mario Patiño'),
    ]);
    expect(r.map(f => [f.tienda, f.seccion])).toEqual([
      ['41ANA', 'Comida'], ['41ANA', 'Aseo'], ['', 'Chocolates'], ['', 'Congelados'],
    ]);
  });

  it('no arrastra la tienda de un día al siguiente', () => {
    const r = filasDeRegistro([
      cruda(1, '2026-11-02', '41ANA', 'COMIDA', 'Juliette Mendoza', 'Pickers 6'),
      cruda(2, '2026-11-03', '', 'COMIDA', 'Juliette Mendoza', 'Pickers 6'),
    ]);
    expect(r[1].tienda).toBe('');
  });

  it('descarta las filas sin persona', () => {
    expect(filasDeRegistro([cruda(1, '2026-11-02', '41ANA', 'COMIDA', '  ', 'Pickers 6')])).toEqual([]);
  });
});

describe('indiceRegistro', () => {
  it('la cuenta compartida es la que tiene dos personas en congelados el mismo día', () => {
    expect([...IDX.cuentasCompartidas]).toEqual(['MARIO PATINO']);
  });
});

describe('atribuir: el orden de búsqueda', () => {
  it('la fila del registro gana al dueño actual de la cuenta', () => {
    // Pickers 1 pasó a Marjorie Arriagada el 30/11; el 02/11 la usaba Maria Camila Gonzalez.
    expect(atribuir({ cuenta: 'Pickers 1', dia: '2026-11-02', cod: '41ANA', seccion: 'Comida' }, IDX, dueno))
      .toEqual([{ persona: 'Maria Camila Gonzalez', peso: 1, via: 'registro' }]);
  });

  it('un movimiento sin fila —un Agregado— va a quien usó esa cuenta ese día', () => {
    expect(atribuir({ cuenta: 'Pickers 1', dia: '2026-11-02', cod: '27MCH', seccion: null }, IDX, dueno))
      .toEqual([{ persona: 'Maria Camila Gonzalez', peso: 1, via: 'misma-cuenta' }]);
  });

  it('congelados de la cuenta compartida: partes iguales', () => {
    expect(atribuir({ cuenta: 'Mario Patiño', dia: '2026-11-02', seccion: 'Congelados' }, IDX, dueno)).toEqual([
      { persona: 'Joe Idrovo', peso: 0.5, via: 'repartido' },
      { persona: 'Haisemberg Garmendia', peso: 0.5, via: 'repartido' },
    ]);
  });

  it('las filas de congelados sin cuenta escrita valen para la cuenta compartida', () => {
    const r = atribuir({ cuenta: 'Mario Patiño', dia: '2026-11-03', seccion: 'Congelados' }, IDX, dueno);
    expect(r.map(a => a.persona)).toEqual(['Joe Idrovo', 'Haisemberg Garmendia']);
    expect(r.every(a => a.via === 'repartido' && a.peso === 0.5)).toBe(true);
  });

  it('pero no para quien apoya con su propia cuenta', () => {
    // Christian Flores (Pickers 16) no quedó escrito el 03/11. Antes del arreglo, 186 productos
    // suyos de noviembre se repartieron entre Joe y Haisemberg.
    const r = atribuir({ cuenta: 'Pickers 16', dia: '2026-11-03', seccion: 'Congelados' }, IDX, dueno);
    expect(r).toEqual([{ persona: 'Christian Flores', peso: 1, via: 'dia-vecino' }]);
  });

  it('un día sin registro toma a la persona de los días vecinos si los dos dicen lo mismo', () => {
    expect(atribuir({ cuenta: 'Pickers 1', dia: '2026-11-04', cod: '41ANA', seccion: 'Comida' }, IDX, dueno))
      .toEqual([{ persona: 'Maria Camila Gonzalez', peso: 1, via: 'dia-vecino' }]);
  });

  it('si los días vecinos dicen personas distintas, no se adivina: el dueño actual', () => {
    const idx = indiceRegistro([
      ...REGISTRO.filter(f => f.fecha !== '2026-11-05'),
      fila('2026-11-05', '41ANA', 'Comida', 'Marjorie Arriagada', 'Pickers 1'),
    ]);
    expect(atribuir({ cuenta: 'Pickers 1', dia: '2026-11-04', cod: '41ANA', seccion: 'Comida' }, idx, dueno))
      .toEqual([{ persona: 'Marjorie Arriagada', peso: 1, via: 'cuenta' }]);
  });

  it('después del último día registrado —hoy— manda el dueño actual, no el día vecino', () => {
    // La cuenta pudo cambiar de manos esta mañana: el 30/11 Pickers 1 ya era de Marjorie.
    expect(atribuir({ cuenta: 'Pickers 1', dia: '2026-11-30', cod: '41ANA', seccion: 'Comida' }, IDX, dueno))
      .toEqual([{ persona: 'Marjorie Arriagada', peso: 1, via: 'cuenta' }]);
  });

  it('si el bloque quedó en el día de validación, se busca ahí', () => {
    expect(atribuir({ cuenta: 'Pickers 1', dia: '2026-10-30', diaValidado: '2026-11-02', cod: '41ANA', seccion: 'Comida' }, IDX, dueno))
      .toEqual([{ persona: 'Maria Camila Gonzalez', peso: 1, via: 'registro' }]);
  });

  it('dos personas con la misma cuenta el mismo día: la tienda decide', () => {
    const idx = indiceRegistro([
      fila('2026-11-02', '41ANA', 'Comida', 'Israel Bustos', 'Pickers 12'),
      fila('2026-11-02', '17MAI', 'Comida', 'Marcela Ulloa', 'Pickers 12'),
    ]);
    expect(atribuir({ cuenta: 'Pickers 12', dia: '2026-11-02', cod: '17MAI', seccion: 'Comida' }, idx, dueno))
      .toEqual([{ persona: 'Marcela Ulloa', peso: 1, via: 'registro' }]);
    // Sin tienda ni sección que las separe, se reparte en vez de elegir a una.
    expect(atribuir({ cuenta: 'Pickers 12', dia: '2026-11-02', seccion: null }, idx, dueno).map(a => a.via))
      .toEqual(['repartido', 'repartido']);
  });

  it('la Ñ de la tienda no impide calzar', () => {
    const idx = indiceRegistro([fila('2026-11-02', '23PEÑ', 'Hogar', 'Gaston Canales', 'Pickers 8')]);
    expect(atribuir({ cuenta: 'Pickers 8', dia: '2026-11-02', cod: '23PEN', seccion: 'Hogar' }, idx, dueno)[0].via)
      .toBe('registro');
  });

  it('sin registro ninguno, el dueño actual', () => {
    expect(atribuir({ cuenta: 'Pickers 1', dia: '2026-11-02' }, indiceRegistro([]), dueno))
      .toEqual([{ persona: 'Marjorie Arriagada', peso: 1, via: 'cuenta' }]);
  });
});

describe('traductorDeRegistro', () => {
  const t = traductorDeRegistro([
    { display_name: 'Bryan Montecinos', nombre_olas: 'Bryan montesino' },
    { display_name: 'César Salazar', nombre_olas: 'CESAR SALAZAR' },
    { display_name: 'Diego Farr', nombre_olas: null },
  ]);
  it('lleva el nombre de la hoja al de la app', () => {
    expect(t('Bryan montesino')).toBe('Bryan Montecinos');
    expect(t('cesar salazar')).toBe('César Salazar');
    expect(t('Diego Farr')).toBe('Diego Farr');
  });
  it('un nombre que la tabla ya no tiene —el dueño anterior— queda como lo escribe la hoja', () => {
    expect(t('Maria Camila Gonzalez')).toBe('Maria Camila Gonzalez');
  });
});

describe('opParaAtribuir', () => {
  it('el día es el programado; el de validación queda de respaldo', () => {
    // 62PLD, real: programada el viernes 30/10 a las 00:00 de Chile, validada el sábado 31/10.
    const op = opParaAtribuir({
      cuenta: 'Pickers 11', origin: 'Abastecimiento Apertura Chocolates 2 - 62PLD 30/10/2026',
      programado: '2026-10-30 03:00:00', validado: '2026-10-31 14:47:19',
      toLocation: '62PLD/Entrada', especialidad: 'chocolates',
    });
    expect(op).toEqual({ cuenta: 'Pickers 11', dia: '2026-10-30', diaValidado: '2026-10-31', cod: '62PLD', seccion: 'Chocolates' });
  });

  it('congelados toma su sección de la especialidad', () => {
    const op = opParaAtribuir({ cuenta: 'Mario Patiño', origin: 'Abastecimiento Congelados 41ANA 02/11/2026', programado: '2026-11-02 12:00:00', especialidad: 'congelados' });
    expect(op.seccion).toBe('Congelados');
  });

  it('un Agregado no tiene sección, y sin fecha programada vale la de validación', () => {
    const op = opParaAtribuir({ cuenta: 'Pickers 1', origin: 'Agregado Cheaf 27MCH 13/11/2026', programado: false, validado: '2026-11-13 15:00:00' });
    expect(op.seccion).toBeNull();
    expect(op.dia).toBe('2026-11-13');
    expect(op.cod).toBe('27MCH');
  });
});

describe('resumenAtribucion', () => {
  it('suma movimientos y unidades por vía, con el peso de los repartos', () => {
    expect(resumenAtribucion([
      { via: 'registro', units: 100 },
      { via: 'repartido', peso: 0.5, units: 40 },
      { via: 'repartido', peso: 0.5, units: 40 },
      { units: 5 },
    ])).toEqual({ registro: { movimientos: 1, unidades: 100 }, repartido: { movimientos: 1, unidades: 40 } });
  });
});

describe('atribuir: lo anotado en Picking o en la Planilla va primero', () => {
  // 41ANA Comida, 02/11: el registro dice Maria Camila Gonzalez con Pickers 1.
  const op = { cuenta: 'Pickers 1', dia: '2026-11-02', cod: '41ANA', seccion: 'Comida' as const };
  const anotado = (persona: string, extra: Partial<{ apoyo: boolean; en: 'picking' | 'planilla' }> = {}) =>
    ({ persona, apoyo: false, en: 'planilla' as const, hora: '13:55', por: 'Erick Arcila', ...extra });

  it('lo anotado manda sobre la fila de olas, y la fila de olas se devuelve para compararla', () => {
    const anotados = new Map([['2026-11-02|41ANA__pickers 1', anotado('Geraldine Guerra', { apoyo: true })]]);
    expect(atribuir(op, IDX, dueno, anotados)).toEqual([{
      persona: 'Geraldine Guerra', peso: 1, via: 'anotado', apoyo: true,
      anotado: { en: 'planilla', hora: '13:55', por: 'Erick Arcila' },
      filaDeOlas: 'Maria Camila Gonzalez',
    }]);
  });

  it('HOY, sin registro, lo anotado le gana al dueño de la cuenta', () => {
    const hoy = { cuenta: 'Control Interno', dia: '2026-12-04', cod: '20CTC', seccion: 'Hogar' as const };
    const anotados = new Map([['2026-12-04|20CTC__control interno', anotado('Geraldine Guerra', { apoyo: true })]]);
    const [a] = atribuir(hoy, IDX, () => 'Martin Villarroel', anotados);
    expect(a.persona).toBe('Geraldine Guerra');
    expect(a.via).toBe('anotado');
    expect(a.filaDeOlas).toBeUndefined();
  });

  it('un agregado de una cuenta compartida va a quien se anotó, en vez de repartirse', () => {
    // El 02/11 congelados repartía entre Joe y Haisemberg; con lo anotado para esa tienda, no.
    const agregado = { cuenta: 'Mario Patiño', dia: '2026-11-02', cod: '17MAI', seccion: null };
    const anotados = new Map([['2026-11-02|17MAI__mario patiño', anotado('Joe Idrovo', { en: 'picking' })]]);
    expect(atribuir(agregado, IDX, dueno, anotados)).toMatchObject([{ persona: 'Joe Idrovo', peso: 1, via: 'anotado' }]);
  });

  it('busca también el día de validación, como el registro', () => {
    const tarde = { ...op, dia: '2026-11-01', diaValidado: '2026-11-02' };
    const anotados = new Map([['2026-11-02|41ANA__pickers 1', anotado('Israel Bustos')]]);
    expect(atribuir(tarde, IDX, dueno, anotados)[0].persona).toBe('Israel Bustos');
  });

  it('sin tienda resuelta no hay tarjeta: se sigue por el registro', () => {
    const sinTienda = { ...op, cod: '' };
    const anotados = new Map([['2026-11-02|41ANA__pickers 1', anotado('Geraldine Guerra')]]);
    expect(atribuir(sinTienda, IDX, dueno, anotados)[0].via).not.toBe('anotado');
  });

  it('lo anotado para otra cuenta u otra tienda no se aplica', () => {
    const anotados = new Map([
      ['2026-11-02|41ANA__pickers 12', anotado('Geraldine Guerra')],
      ['2026-11-02|17MAI__pickers 1', anotado('Geraldine Guerra')],
    ]);
    expect(atribuir(op, IDX, dueno, anotados)).toEqual([{ persona: 'Maria Camila Gonzalez', peso: 1, via: 'registro' }]);
  });

  it('sin índice de lo anotado, todo queda como antes', () => {
    expect(atribuir(op, IDX, dueno)).toEqual([{ persona: 'Maria Camila Gonzalez', peso: 1, via: 'registro' }]);
  });
});

describe('atribuir: dos personas con la misma cuenta en la misma tienda (66OSO, 08/12/2026)', () => {
  // Lo real: la cuenta de Jefferson Negrete la usaron Javiera Gonzalez y Demian Sierra. En 66OSO
  // Javiera hizo Comida 2 y Demian Aseo 2; la tarjeta de 66OSO dice Javiera (un nombre por tienda)
  // y la hoja de olas, corregida a mano, una fila por sección.
  const CUENTA = 'Jefferson Negrete';
  const REG = indiceRegistro([
    fila('2026-12-08', '66OSO', 'Comida', 'Javiera Gonzalez', CUENTA),
    fila('2026-12-08', '66OSO', 'Aseo', 'Demian Sierra', CUENTA),
    fila('2026-12-08', '11ILC', 'Comida', 'Demian Sierra', CUENTA),
    fila('2026-12-08', '34SMB', 'Comida', 'Javiera Gonzalez', CUENTA),
  ]);
  const nota = (persona: string) => ({ persona, apoyo: false, en: 'planilla' as const, hora: '16:32', por: 'Nathaly Rubio' });
  const ANOTADOS = new Map([
    ['2026-12-08|66OSO__jefferson negrete', nota('Javiera Gonzalez')],
    ['2026-12-08|11ILC__jefferson negrete', nota('Demian Sierra')],
  ]);
  const mov = (cod: string, seccion: 'Comida' | 'Aseo' | null, extra: object = {}) =>
    ({ cuenta: CUENTA, dia: '2026-12-08', cod, seccion, ...extra });
  const dueña = () => 'Javiera Gonzalez';

  it('la hoja reparte la tienda: el Aseo 2 de 66OSO es de Demian, aunque la tarjeta diga Javiera', () => {
    expect(atribuir(mov('66OSO', 'Aseo'), REG, dueña, ANOTADOS))
      .toEqual([{ persona: 'Demian Sierra', peso: 1, via: 'registro' }]);
  });

  it('y la Comida 2 de la misma tienda sigue siendo de Javiera, por la tarjeta', () => {
    expect(atribuir(mov('66OSO', 'Comida'), REG, dueña, ANOTADOS)).toMatchObject([
      { persona: 'Javiera Gonzalez', via: 'anotado', filaDeOlas: 'Javiera Gonzalez' },
    ]);
  });

  it('en una tienda que hizo una sola persona, manda la tarjeta como siempre (11ILC)', () => {
    expect(atribuir(mov('11ILC', 'Comida'), REG, dueña, ANOTADOS)).toMatchObject([{ persona: 'Demian Sierra', via: 'anotado' }]);
  });

  it('si la hoja dice UNA persona para toda la tienda, manda la tarjeta: pudo corregirse después de registrar', () => {
    const unaSola = indiceRegistro([
      fila('2026-12-08', '66OSO', 'Comida', 'Javiera Gonzalez', CUENTA),
      fila('2026-12-08', '66OSO', 'Aseo', 'Javiera Gonzalez', CUENTA),
    ]);
    const corregida = new Map([['2026-12-08|66OSO__jefferson negrete', nota('Demian Sierra')]]);
    expect(atribuir(mov('66OSO', 'Aseo'), unaSola, dueña, corregida)).toMatchObject([
      { persona: 'Demian Sierra', via: 'anotado', filaDeOlas: 'Javiera Gonzalez' },
    ]);
  });

  it('un movimiento sin sección en una tienda repartida no se adivina por la hoja: sigue la tarjeta', () => {
    expect(atribuir(mov('66OSO', null), REG, dueña, ANOTADOS)).toMatchObject([{ persona: 'Javiera Gonzalez', via: 'anotado' }]);
  });

  it('también cuando el registro quedó en el día de validación', () => {
    const tarde = mov('66OSO', 'Aseo', { dia: '2026-12-07', diaValidado: '2026-12-08' });
    expect(atribuir(tarde, REG, dueña, ANOTADOS)).toEqual([{ persona: 'Demian Sierra', peso: 1, via: 'registro' }]);
  });
});

describe('atribuir: lo anotado por tanda (65POF, 10/12/2026)', () => {
  // Con la cuenta de Jefferson Negrete, Demian Sierra hizo Aseo 2 en la tanda 73961 y Javiera
  // Gonzalez Hogar 1 en la 73940. Desde el 11/12 cada tanda guarda su nombre.
  const CUENTA = 'Jefferson Negrete';
  const nota = (persona: string) => ({ persona, apoyo: false, en: 'planilla' as const, hora: '12:41', por: 'Erick Arcila' });
  const ANOTADOS = new Map([
    ['2026-12-10|65POF__jefferson negrete', nota('Javiera Gonzalez')],
    ['2026-12-10|65POF__jefferson negrete|BATCH/DT/73961', nota('Demian Sierra')],
  ]);
  const mov = (seccion: 'Aseo' | 'Hogar', tanda: string, extra: object = {}) =>
    ({ cuenta: CUENTA, dia: '2026-12-10', cod: '65POF', seccion, tanda, ...extra });
  const dueña = () => 'Javiera Gonzalez';
  const SIN_REGISTRO = indiceRegistro([]);

  it('el movimiento de una tanda con su nombre va a esa persona', () => {
    expect(atribuir(mov('Aseo', 'BATCH/DT/73961'), SIN_REGISTRO, dueña, ANOTADOS))
      .toMatchObject([{ persona: 'Demian Sierra', via: 'anotado' }]);
  });

  it('una tanda sin nombre propio toma el de la tarjeta', () => {
    expect(atribuir(mov('Hogar', 'BATCH/DT/73940'), SIN_REGISTRO, dueña, ANOTADOS))
      .toMatchObject([{ persona: 'Javiera Gonzalez', via: 'anotado' }]);
  });

  it('lo anotado para la tanda manda aunque la hoja de olas reparta la tienda', () => {
    const REG = indiceRegistro([
      fila('2026-12-10', '65POF', 'Aseo', 'Javiera Gonzalez', CUENTA),
      fila('2026-12-10', '65POF', 'Hogar', 'Demian Sierra', CUENTA),
    ]);
    expect(atribuir(mov('Aseo', 'BATCH/DT/73961'), REG, dueña, ANOTADOS))
      .toMatchObject([{ persona: 'Demian Sierra', via: 'anotado', filaDeOlas: 'Javiera Gonzalez' }]);
  });

  it('también si quedó anotado en el día de validación', () => {
    const tarde = mov('Aseo', 'BATCH/DT/73961', { dia: '2026-12-09', diaValidado: '2026-12-10' });
    expect(atribuir(tarde, SIN_REGISTRO, dueña, ANOTADOS)).toMatchObject([{ persona: 'Demian Sierra', via: 'anotado' }]);
  });

  it('opParaAtribuir lleva la tanda', () => {
    expect(opParaAtribuir({ cuenta: CUENTA, origin: 'Abastecimiento Apertura Aseo 2 65POF 10/12/2026',
      programado: '2026-12-10 13:00:00', toLocation: '65POF/Stock', tanda: 'BATCH/DT/73961' }).tanda)
      .toBe('BATCH/DT/73961');
  });
});

describe('atribuir: una cuenta con una persona en cada lado (Movimiento interno, 21–24/12/2026)', () => {
  // Olas registró solo las filas de Seco de la cuenta; Ajustes dice que Congelados lo armó Joe.
  const REG = indiceRegistro([
    fila('2026-12-24', '13PIE', 'Comida', 'Josué Suazo', 'Movimiento interno'),
    fila('2026-12-24', '13PIE', 'Aseo', 'Josué Suazo', 'Movimiento interno'),
    fila('2026-12-28', '41ANA', 'Comida', 'Maria Camila Gonzalez', 'Pickers 1'),
  ]);
  const duenoPorLado = (_c: string, op: OpParaAtribuir) => (op.seccion === 'Congelados' ? 'Joe Idrovo' : 'Josué Suazo');
  const dividida = (c: string, d: string) => c === 'Movimiento interno' && d >= '2026-12-21' && d <= '2026-12-24';
  const cong: OpParaAtribuir = { cuenta: 'Movimiento interno', dia: '2026-12-24', cod: '22LGN', seccion: 'Congelados' };

  it('lo de Congelados ya no se le carga a quien olas registra en Seco', () => {
    expect(atribuir(cong, REG, duenoPorLado, undefined, dividida))
      .toEqual([{ persona: 'Joe Idrovo', peso: 1, via: 'cuenta' }]);
  });

  it('sin la cuenta dividida sigue como antes: la única persona de la cuenta ese día', () => {
    expect(atribuir(cong, REG, duenoPorLado))
      .toEqual([{ persona: 'Josué Suazo', peso: 1, via: 'misma-cuenta' }]);
  });

  it('lo de Seco sin fila propia —un Agregado— sigue yendo a quien armó Seco', () => {
    const agregado: OpParaAtribuir = { cuenta: 'Movimiento interno', dia: '2026-12-24', cod: '27MCH', seccion: null };
    expect(atribuir(agregado, REG, duenoPorLado, undefined, dividida))
      .toEqual([{ persona: 'Josué Suazo', peso: 1, via: 'misma-cuenta' }]);
  });

  it('una fila de CONGELADOS de la cuenta sigue mandando', () => {
    const conFila = indiceRegistro([...REG.porDiaCuenta.values()].flat()
      .concat(fila('2026-12-24', '', 'Congelados', 'Joe Idrovo', 'Movimiento interno')));
    expect(atribuir(cong, conFila, () => 'nadie', undefined, dividida))
      .toEqual([{ persona: 'Joe Idrovo', peso: 1, via: 'registro' }]);
  });

  it('el día vecino tampoco cruza de un lado al otro', () => {
    // El 23/12 la cuenta no figura; el 24 solo con filas de Seco: Congelados va al dueño de su lado.
    expect(atribuir({ ...cong, dia: '2026-12-23' }, REG, duenoPorLado, undefined, dividida))
      .toEqual([{ persona: 'Joe Idrovo', peso: 1, via: 'cuenta' }]);
    expect(atribuir({ ...cong, dia: '2026-12-23' }, REG, duenoPorLado))
      .toEqual([{ persona: 'Josué Suazo', peso: 1, via: 'dia-vecino' }]);
  });
});
