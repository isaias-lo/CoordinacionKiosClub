import { describe, it, expect } from 'vitest';
import { aCeldas, filasDeLaP, nombreDePestana, nombreDelMes, revisarCierre, ultimoDelMes } from '../cierreDelMes';

describe('revisarCierre: cuándo se puede cerrar el mes', () => {
  it('con el período que tiene hoy el respaldo (24/12 → 31/12) no: no es un mes completo', () => {
    const r = revisarCierre({ desde: '2026-12-24', hasta: '2026-12-31', hoy: '2026-12-29', pestanas: [] });
    expect(r.puede).toBe(false);
    expect(r.motivo).toContain('no es un mes completo');
  });

  it('diciembre completo, el 29/12, todavía no: el mes no terminó', () => {
    const r = revisarCierre({ desde: '2026-12-01', hasta: '2026-12-31', hoy: '2026-12-29', pestanas: [] });
    expect(r).toMatchObject({ puede: false, pestana: 'dic 2026' });
    expect(r.motivo).toContain('todavía no termina');
  });

  it('el último día del mes tampoco: recién al día siguiente', () => {
    expect(revisarCierre({ desde: '2026-12-01', hasta: '2026-12-31', hoy: '2026-12-31', pestanas: [] }).puede).toBe(false);
  });

  it('diciembre completo, el 02/01/2027, sí: crea «dic 2026»', () => {
    expect(revisarCierre({ desde: '2026-12-01', hasta: '2026-12-31', hoy: '2027-01-02', pestanas: ['Hoja 1'] }))
      .toEqual({ puede: true, pestana: 'dic 2026' });
  });

  it('una sola vez por mes: si «dic 2026» ya está en los históricos, no se pisa', () => {
    const r = revisarCierre({ desde: '2026-12-01', hasta: '2026-12-31', hoy: '2027-01-05', pestanas: ['Hoja 1', 'DIC 2026'] });
    expect(r.puede).toBe(false);
    expect(r.motivo).toContain('ya se cerró');
  });

  it('un mes que no empieza el 1 o no termina el último día no se cierra', () => {
    expect(revisarCierre({ desde: '2026-11-01', hasta: '2026-12-01', hoy: '2027-01-02', pestanas: [] }).puede).toBe(false);
    expect(revisarCierre({ desde: '2026-12-02', hasta: '2026-12-31', hoy: '2027-01-02', pestanas: [] }).puede).toBe(false);
  });

  it('sin poder leer el período no se cierra', () => {
    expect(revisarCierre({ desde: '', hasta: '', hoy: '2027-01-02', pestanas: [] }).puede).toBe(false);
  });
});

describe('nombres del mes', () => {
  it('la pestaña y el mes en palabras', () => {
    expect(nombreDePestana('2026-12-01')).toBe('dic 2026');
    expect(nombreDelMes('2027-01-01')).toBe('enero 2027');
  });

  it('el último día de cada mes, con febrero bisiesto', () => {
    expect(ultimoDelMes('2027-02-01')).toBe('2027-02-28');
    expect(ultimoDelMes('2028-02-01')).toBe('2028-02-29');
    expect(ultimoDelMes('2026-11-15')).toBe('2026-11-30');
  });
});

describe('filasDeLaP: después de cerrar salen de la P los «No» en «Termina mes»', () => {
  // Jordi Caceres dejó de trabajar el 22/12/2026: en diciembre iría en «No».
  const ps = [
    ['Ariana Nikol Velazco', 'Sí', 'Sí', ''],
    ['Jordi Caceres', 'No', 'No', ''],
    ['Bryan Montecinos', 'Sí', '', ''],
    ['', '', '', ''],
    ['Christian Flores', 'Sí', 'Sí', 'Congelados- Chocolate'],
  ];

  it('quedan los demás en el mismo orden, juntos arriba, con sus marcas pegadas', () => {
    expect(filasDeLaP(ps)).toEqual({
      quedan: [['Ariana Nikol Velazco', 'Sí', 'Sí', '', ''], ['Bryan Montecinos', 'Sí', '', '', ''], ['Christian Flores', 'Sí', 'Sí', 'Congelados- Chocolate', '']],
      sacar: ['Jordi Caceres'],
    });
  });

  it('quien todavía no tiene marca en «Termina mes» se queda', () => {
    expect(filasDeLaP([['Camilo Sanchez', '', '', '']]).sacar).toEqual([]);
  });

  it('«NO» o « no » también cuentan como «No»', () => {
    expect(filasDeLaP([['A', '', 'NO', ''], ['B', '', ' no ', '']]).sacar).toEqual(['A', 'B']);
  });

  it('filas cortas o vacías no rompen nada', () => {
    expect(filasDeLaP([['Carlos Mañan'], [], [null, null, 'No']])).toEqual({ quedan: [['Carlos Mañan', '', '', '', '']], sacar: [] });
  });
});

describe('aCeldas: la copia es de valores, nunca de fórmulas', () => {
  it('números, textos y vacíos tal cual', () => {
    expect(aCeldas([['Desde', '01-12-2026', 'Hasta', '31-12-2026'], ['Meta: horas por día hábil', 6.5], []])).toEqual([
      { values: [
        { userEnteredValue: { stringValue: 'Desde' } }, { userEnteredValue: { stringValue: '01-12-2026' } },
        { userEnteredValue: { stringValue: 'Hasta' } }, { userEnteredValue: { stringValue: '31-12-2026' } },
      ] },
      { values: [{ userEnteredValue: { stringValue: 'Meta: horas por día hábil' } }, { userEnteredValue: { numberValue: 6.5 } }] },
      { values: [] },
    ]);
  });

  it('un texto que empieza con «=» queda como texto, no se vuelve fórmula', () => {
    expect(aCeldas([["=TO_DATE('Todo'!B1)"]])[0].values[0]).toEqual({ userEnteredValue: { stringValue: "=TO_DATE('Todo'!B1)" } });
  });

  it('las celdas vacías entre medio no corren las columnas', () => {
    const fila = aCeldas([['Ana', '', null, 0]])[0].values;
    expect(fila).toHaveLength(4);
    expect(fila[1]).toEqual({});
    expect(fila[2]).toEqual({});
    expect(fila[3]).toEqual({ userEnteredValue: { numberValue: 0 } });
  });
});

describe('filasDeLaP: la T (Auditoría) se mueve con su persona (31/12/2026)', () => {
  it('al sacar a alguien de arriba, la marca de quien sube va con él', () => {
    const r = filasDeLaP([['Jordi Caceres', 'No', 'No', '', ''], ['Karla Solar', 'Sí', 'Sí', '', 'Sí']]);
    expect(r.quedan).toEqual([['Karla Solar', 'Sí', 'Sí', '', 'Sí']]);
  });
});
