import { describe, it, expect } from 'vitest';
import {
  DIAS_ESPECIALES, FERIADOS_CHILE, FILAS_DE_PERSONAS, LEEME, PRIMERA_FILA_TODO, cambiosDiasEspeciales, columnaDe,
  contenidoBono, contenidoBonoDelEquipo, PESTANAS_DE_FORMULAS, personasParaAgregar, PRIMERA_FILA_BONO, contenidoDiasHabiles, contenidoLeeme, contenidoTodo, diaDeLaSemana, formulasDeDia, horaChileDeOdoo,
  isoDeCelda, letra, paraLocale, sumarMinutos, ultimoValidado, ultimosPorDia,
} from '../planillaFormulas';

// «Resumen diario» como queda con la planilla nueva: los encabezados reales al 26/12/2026, renombrados
// en su lugar, con las columnas nuevas al final (ver `encabezadosAlDia`).
const RESUMEN = ['Fecha', 'Persona', 'Área', 'Cuenta', 'Movimientos', 'SKU', 'Unidades Odoo', 'Horas reales', 'SKU / h',
  'Seg / SKU', 'Unidades Odoo / h', 'Cómo se atribuyó', 'Registrado el', 'Unidades hoja', 'Unidades hoja / h',
  'No validadas a tiempo', 'Clave'];

/** Todas las fórmulas de un contenido. */
const formulas = (valores: ReadonlyArray<ReadonlyArray<unknown>>) =>
  valores.flat().filter((v): v is string => typeof v === 'string' && v.startsWith('='));

/** Lo que una fórmula tiene fuera de las comillas. */
const fueraDeComillas = (f: string) => f.replace(/"[^"]*"/g, '""');

describe('letra y columnaDe', () => {
  it('cuenta columnas como la hoja', () => {
    expect([0, 16, 25, 26].map(letra)).toEqual(['A', 'Q', 'Z', 'AA']);
  });
  it('encuentra la columna por su nombre, sin importar acentos ni mayúsculas', () => {
    expect([columnaDe(RESUMEN, 'Fecha'), columnaDe(RESUMEN, 'area'), columnaDe(RESUMEN, 'Clave')]).toEqual(['A', 'C', 'Q']);
  });
  it('una columna que no está es un error, no una fórmula que suma la columna equivocada', () => {
    expect(() => columnaDe(['Fecha'], 'Clave')).toThrow('«Clave»');
  });
});

describe('paraLocale', () => {
  it('en es_ES, como la hoja, queda tal cual', () => {
    expect(paraLocale('=IF(A1="";"";1)', 'es_ES')).toBe('=IF(A1="";"";1)');
  });
  it('con punto decimal, «;» pasa a «,» fuera de las comillas', () => {
    expect(paraLocale('=IF(A1="a;b";1;2)', 'en_US')).toBe('=IF(A1="a;b",1,2)');
  });
  it('un texto que no es fórmula no se toca', () => {
    expect(paraLocale('uno; dos', 'en_US')).toBe('uno; dos');
  });
});

describe('todas las fórmulas se pueden leer en una hoja es_ES', () => {
  const todas = [
    ...formulas(contenidoTodo(RESUMEN).valores), ...formulas(contenidoDiasHabiles().valores),
    ...formulas(contenidoBono().valores), ...formulas(contenidoBonoDelEquipo().valores),
  ];

  it('paréntesis y comillas parejos', () => {
    for (const f of todas) {
      const sin = fueraDeComillas(f);
      expect((f.match(/"/g) ?? []).length % 2, f).toBe(0);
      expect((sin.match(/\(/g) ?? []).length, f).toBe((sin.match(/\)/g) ?? []).length);
    }
  });

  it('ni una coma de argumento ni un decimal con punto: en es_ES se rompen', () => {
    for (const f of todas) {
      const sin = fueraDeComillas(f);
      expect(sin.includes(','), f).toBe(false);
      expect(/\d\.\d/.test(sin), f).toBe(false);
    }
  });
});

describe('Todo', () => {
  const t = contenidoTodo(RESUMEN);
  const fila = (n: number) => t.valores[n - 1];

  it('tres filas de encabezado y una por persona posible', () => {
    expect(t.valores).toHaveLength(3 + FILAS_DE_PERSONAS);
    expect(fila(3).slice(0, 4)).toEqual(['Persona', 'SKU', 'Unidades', 'Horas']);
    expect(fila(2).slice(1, 11)).toEqual(['Seco', '', '', 'Chocolates', '', '', 'Congelados', '', '', 'Total']);
  });

  it('desde el 24/12/2026, y después el mes en curso, con formato de fecha (MAX solo daba «46380»)', () => {
    expect(fila(1)[1]).toBe('=TO_DATE(MAX(DATE(2026;12;24);EOMONTH(TODAY();-1)+1))');
    expect(fila(1)[3]).toBe('=TO_DATE(EOMONTH(B1;0))');
  });

  it('la lista de personas es una sola fórmula que se derrama; las celdas de abajo quedan libres', () => {
    expect(fila(4)[17]).toBe(`=IFERROR(SORT(UNIQUE(FILTER('Resumen diario'!$Q$2:$Q;'Resumen diario'!$A$2:$A>=$B$1;`
      + `'Resumen diario'!$A$2:$A<=$D$1;'Resumen diario'!$Q$2:$Q<>"")));"")`);
    expect(fila(5)[17]).toBe('');
  });

  it('el SKU de Seco suma la columna «SKU» de esa persona, en Seco y en el período', () => {
    expect(fila(4)[1]).toBe(`=IF($R4="";"";SUMIFS('Resumen diario'!$F$2:$F;'Resumen diario'!$Q$2:$Q;$R4;`
      + `'Resumen diario'!$C$2:$C;"Seco";'Resumen diario'!$A$2:$A;">="&$B$1;'Resumen diario'!$A$2:$A;"<="&$D$1))`);
  });

  it('las horas de Congelados suman «Horas reales»; las unidades de la hoja, todas las áreas', () => {
    expect(fila(4)[9]).toContain("SUMIFS('Resumen diario'!$H$2:$H;");
    expect(fila(4)[9]).toContain('"Congelados"');
    expect(fila(4)[15]).toContain("SUMIFS('Resumen diario'!$N$2:$N;");
    expect(fila(4)[15]).not.toContain("'Resumen diario'!$C$2:$C");
  });

  it('cada fila apunta a su propia persona', () => {
    const ultima = PRIMERA_FILA_TODO + FILAS_DE_PERSONAS - 1;
    expect(fila(ultima)[12]).toBe(`=IF($R${ultima}="";"";D${ultima}+G${ultima}+J${ultima})`);
  });
});

describe('Días hábiles', () => {
  const d = contenidoDiasHabiles();

  it('los feriados y los dos días especiales, ordenados, con su día de la semana', () => {
    const filas = d.valores.slice(1).filter(f => f[0] !== '');
    expect(filas).toHaveLength(FERIADOS_CHILE.length + DIAS_ESPECIALES.length);
    expect(filas.slice(0, 4).map(f => f.slice(0, 5))).toEqual([
      ['2026-12-08', 'martes', 'Sí', '', 'Inmaculada Concepción'],
      ['2026-12-24', 'jueves', '', 'Sí', 'Nochebuena: se salió temprano'],
      ['2026-12-25', 'viernes', 'Sí', '', 'Navidad'],
      ['2026-12-31', 'jueves', '', 'Sí', 'Fin de año: la hora real se confirma ese día'],
    ]);
  });

  it('los feriados de 2027 caen el día que dice la ley', () => {
    const dia = Object.fromEntries(FERIADOS_CHILE.map(f => [f.fecha, diaDeLaSemana(f.fecha)]));
    expect([dia['2027-01-01'], dia['2027-03-26'], dia['2027-06-28'], dia['2027-10-11'], dia['2027-11-01']])
      .toEqual(['viernes', 'viernes', 'lunes', 'lunes', 'lunes']);
  });

  it('las fórmulas de cada fila apuntan a su fila', () => {
    expect(d.valores[2].slice(7)).toEqual(formulasDeDia(3));
    expect(formulasDeDia(3)[0]).toBe('=IF(D3<>"Sí";"";IF(G3="";"";MAX(0;(G3-TIME(8;0;0))*24-IF(G3>TIME(14;0;0);1;0))))');
  });

  it('hay filas libres con fórmulas para agregar días', () => {
    const libres = d.valores.filter(f => f[0] === '' && String(f[7]).startsWith('='));
    expect(libres.length).toBeGreaterThanOrEqual(30);
  });
});

describe('Bono', () => {
  const b = contenidoBono();

  it('los parámetros de la hoja de Mario, salvo la meta: 6,5 h por día hábil', () => {
    expect(b.valores.slice(1, 4).map(f => f.slice(0, 2))).toEqual([
      ['$ por punto', 2], ['Tope por persona', ''], ['Meta: horas por día hábil', 6.5],
    ]);
    expect(b.valores[5].slice(0, 2)).toEqual(['Meta de horas', '=B4*B5']);
    expect(b.valores.slice(8, 11).map(f => f[1])).toEqual([0.75, 10, 0.6]);
  });

  it('los días hábiles restan los feriados y la parte que no se trabajó de los días especiales', () => {
    const f = String(b.valores[4][1]);
    expect(f).toContain("NETWORKDAYS(B1;D1;IFERROR(FILTER('Días hábiles'!A2:A;'Días hábiles'!C2:C=\"Sí\")");
    expect(f).toContain("('Días hábiles'!D2:D=\"Sí\")*(1-IFERROR('Días hábiles'!J2:J*1;1))");
  });

  it('el período viene de «Todo», como fecha', () => {
    expect(b.valores[0]).toEqual(['Desde', "=TO_DATE('Todo'!B1)", 'Hasta', "=TO_DATE('Todo'!D1)"]);
  });

  it('la fila 14 del bono es la fila 4 de «Todo»', () => {
    const f = b.valores[13];
    expect(f[0]).toBe("=IF('Todo'!A4=\"\";\"\";'Todo'!A4)");
    expect(f[4]).toBe("=IF($A14=\"\";\"\";'Todo'!P4)");
    expect(f[5]).toBe("=IF($A14=\"\";\"\";'Todo'!M4)");
  });

  it('la cadena de la hoja: cumplimiento, factor horas, factor ritmo, puntos', () => {
    const f = b.valores[13];
    expect(f[6]).toBe('=IF($A14="";"";IF($B$6>0;MIN(F14/$B$6;1);0))');
    expect(f[7]).toBe('=IF($A14="";"";(1-$B$11)+$B$11*G14)');
    expect(f[9]).toBe('=IF($A14="";"";IF($B$8>0;MAX($B$9;MIN($B$10;I14/$B$8));$B$9))');
    expect(f[10]).toBe('=IF($A14="";"";E14*J14*H14)');
  });

  it('Congelados- Chocolate cobra unidades × $, sin factores, como la hoja', () => {
    expect(String(b.valores[13][12])).toContain('IF(B14="Congelados- Chocolate";E14;K14)*$B$2');
  });

  it('el mínimo de unidades es solo de Seco: en la hoja de Mario, Congelados- Chocolate lo tiene en «Si» a mano', () => {
    expect(b.valores[13][11]).toBe('=IF($A14="";"";IF(B14="Congelados- Chocolate";"Sí";IF(E14>=$B$7;"Sí";"No")))');
  });
});

describe('Léeme', () => {
  it('dice de dónde sale cada cosa, con las decisiones del 24 y el 26/12', () => {
    const c = contenidoLeeme();
    expect(c.valores[0]).toEqual(['Palabra', 'Qué es', 'De dónde sale']);
    const texto = LEEME.map(f => f.join(' ')).join(' ');
    expect(texto).toContain('las vacaciones y licencias no se descuentan');
    expect(texto).toContain('más 45 minutos');
    expect(texto).toContain('celda D1');
  });
});

describe('los días especiales: último validado + 45 minutos', () => {
  it('sumarMinutos', () => {
    expect([sumarMinutos('13:15', 45), sumarMinutos('9:30', 45), sumarMinutos('23:30', 45), sumarMinutos('x', 45)])
      .toEqual(['14:00', '10:15', '00:15', '']);
  });

  it('el último validado del día y su hora de Chile', () => {
    // El 24/12/2026 lo último se validó cerca de las 13:15 de Chile (16:15 UTC).
    const u = ultimoValidado([{ validadoEn: '2026-12-24 15:02:00' }, { validadoEn: '2026-12-24 16:15:00' }, { validadoEn: null }]);
    expect(u).toBe('2026-12-24 16:15:00');
    expect(horaChileDeOdoo(u)).toBe('13:15');
    expect(ultimoValidado([])).toBeNull();
  });

  it('ultimosPorDia: la hora de Chile del último validado de cada día; un día sin nada no entra', () => {
    expect([...ultimosPorDia([
      ['2026-12-24', [{ validadoEn: '2026-12-24 16:15:00' }]],
      ['2026-12-25', []],
    ])]).toEqual([['2026-12-24', '13:15']]);
  });

  it('isoDeCelda lee la fecha como la devuelve la hoja', () => {
    expect([isoDeCelda('24/12/2026'), isoDeCelda('2026-12-24'), isoDeCelda(46380), isoDeCelda('otra')])
      .toEqual(['2026-12-24', '2026-12-24', '2026-12-24', '']);
  });

  const ultimos = new Map([['2026-12-24', '13:15']]);

  it('sin hora de salida, la app pone el último validado más 45 minutos', () => {
    expect(cambiosDiasEspeciales([['24/12/2026', 'jueves', '', 'Sí', 'Nochebuena', '', '']], ultimos))
      .toEqual([{ fila: 2, ultimo: '13:15', salida: '14:00' }]);
  });

  it('si se validó algo después, la salida de la app se corre', () => {
    expect(cambiosDiasEspeciales([['24/12/2026', 'jueves', '', 'Sí', 'x', '12:50', '13:35']], ultimos))
      .toEqual([{ fila: 2, ultimo: '13:15', salida: '14:00' }]);
  });

  it('la hora que escribió la jefatura no se toca', () => {
    expect(cambiosDiasEspeciales([['24/12/2026', 'jueves', '', 'Sí', 'x', '12:50', '14:30']], ultimos))
      .toEqual([{ fila: 2, ultimo: '13:15' }]);
  });

  it('sin cambios no escribe; un día que no es especial o sin dato, tampoco', () => {
    expect(cambiosDiasEspeciales([
      ['24/12/2026', 'jueves', '', 'Sí', 'x', '13:15', '14:00'],
      ['25/12/2026', 'viernes', 'Sí', '', 'Navidad', '', ''],
      ['31/12/2026', 'jueves', '', 'Sí', 'Fin de año', '', ''],
    ], ultimos)).toEqual([]);
  });
});

// Los nombres son los de «Bono» del respaldo el 29/12/2026 (46 personas, A14:A59). César Salazar aparece en «Resumen
// diario» desde el 17/12.
describe('personasParaAgregar: los nombres nuevos llegan solos a la columna P de «Bono»', () => {
  const A = ['Ariana Nikol Velazco', 'Bryan Montecinos', 'Camilo Sanchez', 'Carlos Mañan'];

  it('con la P vacía, van todos los de A, en su orden, desde la primera fila de personas', () => {
    expect(personasParaAgregar(A, [])).toEqual({ nombres: A, desdeFila: PRIMERA_FILA_BONO, sinLugar: 0 });
    expect(PRIMERA_FILA_BONO).toBe(14);
  });

  it('solo agrega a quien falta, después de la última P con algo, sin repetir a los que ya están', () => {
    const r = personasParaAgregar([...A, 'César Salazar'], ['Ariana Nikol Velazco', 'Bryan Montecinos', 'Camilo Sanchez', 'Carlos Mañan']);
    expect(r).toEqual({ nombres: ['César Salazar'], desdeFila: 18, sinLugar: 0 });
  });

  it('no distingue mayúsculas, como el VLOOKUP de las columnas C y D', () => {
    expect(personasParaAgregar(['bryan montecinos'], ['Bryan Montecinos']).nombres).toEqual([]);
  });

  it('un espacio de más sí cuenta, igual que en el VLOOKUP: ese nombre no calzaría', () => {
    expect(personasParaAgregar(['Bryan Montecinos'], ['Bryan Montecinos ']).nombres).toEqual(['Bryan Montecinos']);
  });

  it('no rellena un hueco que alguien dejó en la P: escribe después de la última fila usada', () => {
    const r = personasParaAgregar([...A, 'César Salazar'], ['Ariana Nikol Velazco', '', 'Camilo Sanchez', 'Carlos Mañan', '']);
    expect(r).toEqual({ nombres: ['Bryan Montecinos', 'César Salazar'], desdeFila: 18, sinLugar: 0 });
  });

  it('ignora las celdas vacías y los repetidos de A', () => {
    expect(personasParaAgregar(['', 'Carlos Mañan', 'Carlos Mañan', undefined, null], []).nombres).toEqual(['Carlos Mañan']);
  });

  it('lo que pasa de la última fila no se escribe y se informa', () => {
    const r = personasParaAgregar(A, ['Uno', 'Dos'], 17);
    expect(r).toEqual({ nombres: ['Ariana Nikol Velazco', 'Bryan Montecinos'], desdeFila: 16, sinLugar: 2 });
  });
});

describe('Bono: «Indefinido» y «Termina mes» con lista Sí / No', () => {
  it('al crear la pestaña, Q y R de todas las filas de personas solo aceptan «Sí» o «No»', () => {
    expect(contenidoBono().validaciones).toEqual([{ filaDesde: 13, filaHasta: 113, colDesde: 16, colHasta: 18,
      valores: ['Sí', 'No'], ayuda: 'Elige Sí o No. Solo cuenta «Sí» con tilde.' }]);
  });

  it('las fórmulas comparan con «Sí» con tilde, el mismo valor de la lista', () => {
    const fila = contenidoBono().valores[PRIMERA_FILA_BONO - 1].map(String);
    expect(fila.some(f => f.includes('C14="Sí"') && f.includes('D14="Sí"'))).toBe(true);
  });
});

describe('Bono del equipo: lo que se imprime (30/12/2026)', () => {
  const c = contenidoBonoDelEquipo();

  it('se crea después de «Bono», que es de donde sale', () => {
    expect(PESTANAS_DE_FORMULAS.indexOf('Bono del equipo')).toBe(PESTANAS_DE_FORMULAS.indexOf('Bono') + 1);
  });

  it('las filas de «Bono» con «Sí» en Indefinido o en Termina mes, Seco primero y por unidades', () => {
    const f = String(c.valores[5][0]);
    expect(f).toContain('FILTER(Bono!A14:M113;(Bono!C14:C113="Sí")+(Bono!D14:D113="Sí"))');
    expect(f).toContain(';2;FALSE;5;FALSE)');
    expect(f.startsWith('=IFERROR(SORT(')).toBe(true);
  });

  it('el encabezado es el de «Bono», de Persona a Bono propuesto, y queda fijo arriba', () => {
    expect(c.valores[4]).toEqual(contenidoBono().valores[12].slice(0, 13));
    expect(c.valores[4][0]).toBe('Persona');
    expect(c.valores[4][12]).toBe('Bono propuesto');
    expect(c.fijas).toBe(5);
    expect(c.negrita).toEqual([4]);
  });

  it('el período y los números de arriba salen de «Bono», sin escribir nada propio', () => {
    expect(c.valores[0].slice(0, 4)).toEqual(['Desde', '=TO_DATE(Bono!B1)', 'Hasta', '=TO_DATE(Bono!D1)']);
    expect(c.valores[1]).toEqual(['Meta de horas', '=Bono!B6', 'Días hábiles', '=Bono!B5']);
    expect(c.valores[2].slice(0, 4)).toEqual(['Objetivo (CPH)', '=Bono!B8', 'Mínimo de unidades', '=Bono!B7']);
  });

  it('«Léeme» la explica', () => {
    expect(LEEME.some(f => f[0] === 'Bono del equipo')).toBe(true);
  });
});
