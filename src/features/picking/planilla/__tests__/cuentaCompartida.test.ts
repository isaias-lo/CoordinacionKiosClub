import { describe, it, expect } from 'vitest';
import { avisoDeCuentaCompartida, cuentasCompartidas } from '../cuentaCompartida';
import type { Escritura, FilaHoja } from '../registroOlas';

const fila = (n: number, tienda: string, seccion: string, pistolero = '', usuario = ''): FilaHoja =>
  ({ fila: n, tienda, seccion, pistolero, usuario });
const esc = (n: number, columna: 'F' | 'S', valor: string): Escritura => ({ fila: n, columna, valor });
/** La tienda arrastrada de cada fila, como la arma `tiendaDeCadaFila`. */
const tiendas = (pares: Array<[number, string]>) => new Map(pares);

describe('cuentasCompartidas', () => {
  it('Martin en 20CTC Aseo y Geraldine en 20CTC Hogar con la misma cuenta: todo queda con el nombre de la primera fila', () => {
    const filas = [fila(10, '20CTC', 'ASEO '), fila(11, '', 'HOGAR')];
    const escrituras = [esc(10, 'F', 'Martin Villarroel'), esc(10, 'S', 'Control Interno'),
                        esc(11, 'F', 'Geraldine Guerra'), esc(11, 'S', 'Control Interno')];
    const [c, ...resto] = cuentasCompartidas(filas, escrituras, tiendas([[10, '20CTC'], [11, '20CTC']]));
    expect(resto).toEqual([]);
    expect(c.cuenta).toBe('Control Interno');
    expect(c.primera).toBe('Martin Villarroel');
    expect(c.personas).toEqual([
      { nombre: 'Martin Villarroel', lugares: ['20CTC Aseo'] },
      { nombre: 'Geraldine Guerra', lugares: ['20CTC Hogar'] },
    ]);
  });

  it('manda la fila más arriba: si Geraldine queda primero, todo queda con su nombre', () => {
    const filas = [fila(10, '20CTC', 'ASEO'), fila(11, '', 'HOGAR')];
    const escrituras = [esc(10, 'F', 'Geraldine Guerra'), esc(10, 'S', 'Control Interno'),
                        esc(11, 'F', 'Martin Villarroel'), esc(11, 'S', 'Control Interno')];
    expect(cuentasCompartidas(filas, escrituras, tiendas([[10, '20CTC'], [11, '20CTC']]))[0].primera)
      .toBe('Geraldine Guerra');
  });

  it('la misma persona en varias filas de su cuenta no es una cuenta compartida', () => {
    const filas = [fila(10, '20CTC', 'ASEO'), fila(11, '', 'HOGAR')];
    const escrituras = [esc(10, 'F', 'Martin Villarroel'), esc(10, 'S', 'Control Interno'),
                        esc(11, 'F', 'Martin Villarroel'), esc(11, 'S', 'Control Interno')];
    expect(cuentasCompartidas(filas, escrituras, tiendas([[10, '20CTC'], [11, '20CTC']]))).toEqual([]);
  });

  it('cuenta lo que ya estaba escrito a mano, no solo lo que se va a escribir', () => {
    // Congelados lo llena el coordinador a mano; el XLOOKUP de la hoja no distingue quién escribió.
    const filas = [fila(50, '', 'CONGELADOS', 'Joe Idrovo', 'Mario Patiño'),
                   fila(51, '', 'CONGELADOS', 'Haisemberg Garmendia', 'Mario Patiño')];
    const [c] = cuentasCompartidas(filas, [], tiendas([]));
    expect(c.primera).toBe('Joe Idrovo');
    expect(c.personas.map(p => p.lugares)).toEqual([['congelados'], ['congelados']]);
  });

  it('las mayúsculas y las tildes no separan una cuenta en dos', () => {
    const filas = [fila(10, '20CTC', 'ASEO', 'Martin Villarroel', 'Control Interno'),
                   fila(11, '33CON', 'COMIDA', 'Geraldine Guerra', 'control interno')];
    expect(cuentasCompartidas(filas, [], tiendas([[10, '20CTC'], [11, '33CON']]))).toHaveLength(1);
  });

  it('dos cuentas distintas no se mezclan', () => {
    const filas = [fila(10, '20CTC', 'ASEO', 'Martin Villarroel', 'Control Interno'),
                   fila(11, '33CON', 'COMIDA', 'Juliette Mendoza', 'Pickers 6')];
    expect(cuentasCompartidas(filas, [], tiendas([[10, '20CTC'], [11, '33CON']]))).toEqual([]);
  });

  it('una fila sin persona o sin cuenta no cuenta', () => {
    const filas = [fila(10, '20CTC', 'ASEO', 'Martin Villarroel', 'Control Interno'),
                   fila(11, '33CON', 'COMIDA', '', 'Control Interno'),
                   fila(12, '45BEL', 'HOGAR', 'Geraldine Guerra', '')];
    expect(cuentasCompartidas(filas, [], tiendas([[10, '20CTC'], [11, '33CON'], [12, '45BEL']]))).toEqual([]);
  });

  it('caso real, 02/11 Pickers 11: comida y chocolates de dos personas — todo quedó con el nombre de la primera fila', () => {
    const filas = [fila(35820, '54MPQ', 'Comida', 'Diego Echeverría', 'Pickers 11'),
                   fila(35878, '', 'chocolates', 'Diego Farr', 'Pickers 11')];
    const [c] = cuentasCompartidas(filas, [], tiendas([[35820, '54MPQ']]));
    expect(c.primera).toBe('Diego Echeverría');
    expect(c.personas).toEqual([
      { nombre: 'Diego Echeverría', lugares: ['54MPQ Comida'] },
      { nombre: 'Diego Farr', lugares: ['chocolates'] },
    ]);
  });
});

describe('avisoDeCuentaCompartida', () => {
  it('dice quién, dónde y a quién le va a quedar todo', () => {
    const texto = avisoDeCuentaCompartida({
      cuenta: 'Control Interno', primera: 'Martin Villarroel',
      personas: [{ nombre: 'Martin Villarroel', lugares: ['20CTC Aseo'] },
                 { nombre: 'Geraldine Guerra', lugares: ['20CTC Hogar'] }],
    });
    expect(texto).toBe('Control Interno: Martin Villarroel (20CTC Aseo) y Geraldine Guerra (20CTC Hogar). ' +
      'Se escribe cada uno en su fila, pero la hoja del bono busca el nombre por fecha + cuenta y se queda ' +
      'con la primera fila: todo lo de Control Interno de este día va a quedar a nombre de Martin Villarroel.');
  });

  it('con tres personas las enumera, y con muchos lugares cuenta los que sobran', () => {
    const texto = avisoDeCuentaCompartida({
      cuenta: 'Pickers 2', primera: 'Ana',
      personas: [{ nombre: 'Ana', lugares: ['01TPS Aseo', '02SCL Aseo', '05LP Aseo', '06MQH Aseo', '07CCR Aseo'] },
                 { nombre: 'Beto', lugares: ['12LAS Hogar'] }, { nombre: 'Carla', lugares: ['chocolates'] }],
    });
    expect(texto).toContain('Ana (01TPS Aseo, 02SCL Aseo, 05LP Aseo y 2 más), Beto (12LAS Hogar) y Carla (chocolates)');
  });
});
