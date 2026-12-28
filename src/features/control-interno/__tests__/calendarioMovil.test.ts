import { describe, it, expect } from 'vitest';
import {
  agregarAlFinal, barraConElegido, devolverTienda, diaVecino, diasDeLaBarra, diasDeTienda, nombreDelDia,
  quitarTienda, rangoDeDias, textoDiasDeTienda, totalDelDia,
} from '../calendarioMovil';
import type { CalGrupos } from '../grupoCalendario';

const vacio = () => ({ rm: [] as string[], costa: [] as string[], fal: [] as string[] });

// La semana del 28 al 31/12/2026: se trabajó de lunes a jueves y viernes, sábado y domingo quedaron vacíos.
const semana2831: CalGrupos = {
  LU: { rm: ['20CTC', '19SUB', '52MUT'], costa: ['33CON'], fal: ['36CHL'] },
  MA: { rm: ['29CFL', '16PQA'], costa: [], fal: ['50PTM'] },
  MI: { rm: ['07CCR'], costa: ['37VIÑ'], fal: [] },
  JU: { rm: ['17MAI'], costa: [], fal: ['63CAL'] },
  VI: vacio(), SA: vacio(), DO: vacio(),
};

// 07CCR en la semana normal guardada el 21/12/2026: lunes 5.ª, miércoles 5.ª, viernes 4.ª y sábado 10.ª.
const relleno = (n: number) => Array.from({ length: n }, (_, i) => `R${i}`);
const semanaNormal: CalGrupos = {
  LU: { rm: [...relleno(4), '07CCR', 'X1'], costa: [], fal: [] },
  MA: { rm: ['29CFL'], costa: [], fal: [] },
  MI: { rm: [...relleno(4), '07CCR'], costa: [], fal: [] },
  JU: { rm: ['16PQA'], costa: [], fal: [] },
  VI: { rm: [...relleno(3), '07CCR'], costa: [], fal: [] },
  SA: { rm: [...relleno(9), '07CCR'], costa: [], fal: [] },
  DO: vacio(),
};

describe('la barra de días', () => {
  it('con «Ocultar días sin tiendas», la semana del 28 al 31/12 muestra de lunes a jueves', () => {
    expect(diasDeLaBarra(semana2831, 6, true)).toEqual(['LU', 'MA', 'MI', 'JU']);
  });
  it('sin ocultar, muestra los días del «Días» aunque estén vacíos', () => {
    expect(diasDeLaBarra(semana2831, 6, false)).toEqual(['LU', 'MA', 'MI', 'JU', 'VI', 'SA']);
  });
  it('el «Días» del computador corta desde el lunes: con 4, de lunes a jueves', () => {
    expect(diasDeLaBarra(semanaNormal, 4, false)).toEqual(['LU', 'MA', 'MI', 'JU']);
  });
  it('un «Días» fuera de rango queda entre 1 y 7', () => {
    expect(diasDeLaBarra(semanaNormal, 0, false)).toEqual(['LU']);
    expect(diasDeLaBarra(semanaNormal, 9, false)).toHaveLength(7);
  });
  it('cuenta las tres zonas: un día con tiendas solo en Costa no es vacío', () => {
    expect(totalDelDia(semana2831, 'MI')).toBe(2);
    expect(totalDelDia(semana2831, 'VI')).toBe(0);
  });
  it('el día abierto desde el buscador entra a la barra en su orden', () => {
    expect(barraConElegido(['LU', 'MA', 'JU'], 'SA')).toEqual(['LU', 'MA', 'JU', 'SA']);
    expect(barraConElegido(['LU', 'MA'], 'MA')).toEqual(['LU', 'MA']);
  });
  it('deslizar pasa al día de al lado y en la punta se queda', () => {
    const barra = ['LU', 'MA', 'MI', 'JU'];
    expect(diaVecino(barra, 'MA', 1)).toBe('MI');
    expect(diaVecino(barra, 'MA', -1)).toBe('LU');
    expect(diaVecino(barra, 'JU', 1)).toBe('JU');
    expect(diaVecino(barra, 'VI', 1)).toBe('LU');
  });
  it('dice el rango en palabras', () => {
    expect(rangoDeDias(1)).toBe('Solo lunes');
    expect(rangoDeDias(2)).toBe('Lunes y martes');
    expect(rangoDeDias(4)).toBe('Lunes a jueves');
    expect(rangoDeDias(7)).toBe('Lunes a domingo');
  });
});

describe('quitar, deshacer y agregar', () => {
  it('quitar devuelve la tienda y no toca el calendario de entrada', () => {
    const antes = JSON.stringify(semana2831);
    const r = quitarTienda(semana2831, 'LU', 'rm', 1);
    expect(r.quitada).toBe('19SUB');
    expect(r.cal.LU.rm).toEqual(['20CTC', '52MUT']);
    expect(JSON.stringify(semana2831)).toBe(antes);
  });
  it('un lugar que no existe no quita nada', () => {
    expect(quitarTienda(semana2831, 'LU', 'rm', 9)).toEqual({ cal: semana2831, quitada: null });
  });
  it('«Deshacer» la vuelve a su lugar', () => {
    const r = quitarTienda(semana2831, 'LU', 'rm', 1);
    expect(devolverTienda(r.cal, 'LU', 'rm', 1, '19SUB').LU.rm).toEqual(['20CTC', '19SUB', '52MUT']);
  });
  it('si la lista quedó más corta, la deja al final; y nunca la duplica', () => {
    expect(devolverTienda(semana2831, 'MI', 'rm', 5, '19SUB').MI.rm).toEqual(['07CCR', '19SUB']);
    expect(devolverTienda(semana2831, 'LU', 'rm', 0, '52MUT')).toBe(semana2831);
  });
  it('agregar la pone al final, sin duplicar, y crea el día si falta', () => {
    expect(agregarAlFinal(semana2831, 'MA', 'rm', '07CCR').MA.rm).toEqual(['29CFL', '16PQA', '07CCR']);
    expect(agregarAlFinal(semana2831, 'MA', 'rm', '29CFL')).toBe(semana2831);
    const sinViernes: CalGrupos = { LU: vacio() };
    expect(agregarAlFinal(sinViernes, 'VI', 'costa', '33CON').VI).toEqual({ rm: [], costa: ['33CON'], fal: [] });
  });
});

describe('el buscador: qué días sale una tienda', () => {
  it('07CCR: lunes 5.ª, miércoles 5.ª, viernes 4.ª y sábado 10.ª', () => {
    expect(diasDeTienda(semanaNormal, '07CCR')).toEqual([
      { dia: 'LU', grupo: 'rm', puesto: 5 }, { dia: 'MI', grupo: 'rm', puesto: 5 },
      { dia: 'VI', grupo: 'rm', puesto: 4 }, { dia: 'SA', grupo: 'rm', puesto: 10 },
    ]);
  });
  it('dice la zona donde está ese día', () => {
    expect(diasDeTienda(semana2831, '37VIÑ')).toEqual([{ dia: 'MI', grupo: 'costa', puesto: 1 }]);
  });
  it('lo dice en palabras', () => {
    expect(textoDiasDeTienda(diasDeTienda(semanaNormal, '07CCR'))).toBe('Sale 4 días: lunes, miércoles, viernes y sábado');
    expect(textoDiasDeTienda([{ dia: 'MA' }])).toBe('Sale 1 día: martes');
    expect(textoDiasDeTienda(diasDeTienda(semanaNormal, '99XXX'))).toBe('No sale en esta semana');
  });
  it('los nombres de los días', () => {
    expect(nombreDelDia('MI')).toBe('miércoles');
    expect(nombreDelDia('XX')).toBe('XX');
  });
});
