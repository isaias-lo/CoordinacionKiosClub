import { describe, it, expect } from 'vitest';
import { armarPlanilla, type MovimientoPlanilla } from '../armarPlanilla';
import type { AuditorCelda } from '../auditores';
import {
  anchoColumnaNombre, conCargaDeSeco, filasConChocolates, htmlChocolates, htmlDetalle, htmlPlanilla,
  lineaDeNombre, llevaTipo, NOTA_CHOCOLATES, NOTA_PLANILLA, NOTA_TIPO, SECCIONES_SECO, textoFechaLarga,
} from '../hojaImpresa';
import { COLOR_ZONA, type ZonaPlanilla } from '../zonaPlanilla';

function mov(p: Partial<MovimientoPlanilla> & { cod: string }): MovimientoPlanilla {
  return { seccion: 'Comida', registros: 10, picker: 'Cristobal Labra', asignadoEn: null,
           validadoEn: null, estado: 'done', ...p };
}

// Cuatro tiendas de la Planilla del martes 01/12/2026. 01TPS no trae Hogar: esa celda va «sin carga».
const tiendas: Array<{ cod: string; zona: ZonaPlanilla }> = [
  { cod: '24SPP', zona: 'sur' }, { cod: '59EGN', zona: 'mall' },
  { cod: '01TPS', zona: 'rm' }, { cod: '02SCL', zona: 'rm' },
];
const movimientos = [
  mov({ cod: '24SPP', registros: 115 }), mov({ cod: '24SPP', seccion: 'Hogar', registros: 92, picker: 'Juliette Mendoza' }),
  mov({ cod: '59EGN', registros: 41, picker: 'Matias Pereira' }), mov({ cod: '59EGN', seccion: 'Hogar', registros: 58, picker: 'Simon Sabathier' }),
  mov({ cod: '01TPS', registros: 60, picker: 'Francisca Marivil' }),
  mov({ cod: '02SCL', registros: 64, picker: 'Francisca Marivil' }), mov({ cod: '02SCL', seccion: 'Hogar', registros: 100, picker: 'César Salazar' }),
];

/** Las filas de tienda de la hoja, en orden: lo que hay entre `<tbody>` y la fila del total. */
function filasDeTienda(html: string): string[] {
  const cuerpo = html.slice(html.indexOf('<tbody>'), html.indexOf('</tbody>'));
  return cuerpo.split(/(?=<tr)/).filter(t => t.startsWith('<tr') && !t.includes('TOTAL'));
}

describe('htmlPlanilla: filas intercaladas', () => {
  const html = htmlPlanilla(armarPlanilla(movimientos, tiendas), '2026-12-01', new Map());

  it('la segunda y la cuarta tienda llevan la franja; la primera y la tercera, no', () => {
    const filas = filasDeTienda(html);
    expect(filas).toHaveLength(4);
    expect(filas.map(f => f.startsWith('<tr class="par">'))).toEqual([false, true, false, true]);
  });

  it('la fila del total no lleva la franja', () => {
    expect(html).toMatch(/<tr style="background:#E8EDF3"><td><\/td><td[^>]*>TOTAL/);
  });

  it('una hoja filtrada empieza en blanco: la franja sigue a las filas que se imprimen', () => {
    const solo = htmlPlanilla(armarPlanilla(movimientos, tiendas.slice(2)), '2026-12-01', new Map());
    expect(filasDeTienda(solo).map(f => f.startsWith('<tr class="par">'))).toEqual([false, true]);
  });

  it('va por clase y no con :nth-child, para no correrse si entra una fila que no es tienda', () => {
    expect(html).toContain('tr.par > td { background: #ECEFF3; }');
    // Una regla de posición se escribiría `tr:nth-child(even)`. El comentario de la hoja la nombra
    // sin paréntesis, así que se busca la regla y no la palabra.
    expect(html).not.toMatch(/:nth-child\(/);
  });

  it('la tienda conserva el color de su zona también en una fila con franja', () => {
    const egn = filasDeTienda(html)[1];
    expect(egn).toContain(`background:${COLOR_ZONA.mall.bg}`);
  });
});

describe('htmlPlanilla: «sin carga» no se confunde con la franja', () => {
  const html = htmlPlanilla(armarPlanilla(movimientos, tiendas), '2026-12-01', new Map());

  it('la celda sin carga lleva su clase', () => {
    const tps = filasDeTienda(html)[2];
    expect(tps).toContain('class="der nada"');
  });

  it('es más oscura que la franja y le gana también en las filas pares', () => {
    expect(html).toContain('td.nada, tr.par > td.nada { background: #D3D7DD; }');
  });
});

describe('htmlPlanilla: lo que acompaña a la franja', () => {
  const html = htmlPlanilla(armarPlanilla(movimientos, tiendas), '2026-12-01', new Map());

  it('imprime los fondos sin depender de «Gráficos de fondo» del navegador', () => {
    expect(html).toContain('print-color-adjust: exact');
  });

  it('la nota al pie explica la franja y el gris oscuro', () => {
    expect(html).toContain(NOTA_PLANILLA);
    expect(NOTA_PLANILLA).toContain('intercaladas en blanco y gris suave');
    expect(NOTA_PLANILLA).toContain('gris oscuro no');
  });
});

describe('htmlDetalle: no cambia', () => {
  it('no lleva franja y conserva su nota de siempre', () => {
    const html = htmlDetalle(movimientos, '2026-12-01');
    expect(html).not.toContain('<tr class="par">');
    expect(html).toContain('Las celdas en gris no llevan carga.');
  });
});

describe('textoFechaLarga', () => {
  it('dice el día de la semana, que es lo que se busca en un aviso', () => {
    expect(textoFechaLarga('2026-12-01')).toMatch(/martes.*1.*diciembre/);
  });

  it('una fecha que no se entiende vuelve tal cual', () => {
    expect(textoFechaLarga('no-es-fecha')).toBe('no-es-fecha');
  });
});

describe('hoja impresa: los apoyos', () => {
  const conApoyo = [mov({ cod: '59EGN', registros: 41, picker: 'Manuel Castillo', apoyo: true,
                          elegido: { en: 'picking', hora: '12:41', por: null }, cuenta: 'Isaac Henriquez' })];

  it('en la planilla el apoyo sale con el nombre entero y «AP» (27/12/2026; antes «(Apoyo)»)', () => {
    const html = htmlPlanilla(armarPlanilla(conApoyo, [{ cod: '59EGN', zona: 'mall' }]), '2026-12-01', new Map());
    expect(html).toContain('Manuel Castillo <span class="ap">AP</span>');
    expect(html).not.toContain('(Apoyo)');
  });
  it('en el detalle sale el nombre entero con «AP»', () => {
    const det = htmlDetalle(conApoyo, '2026-12-01');
    expect(det).toContain('Manuel Castillo <span class="ap">AP</span>');
    expect(det).not.toContain('(Apoyo)');
  });
  it('en Chocolates también', () => {
    const choc = [mov({ cod: '59EGN', seccion: 'Chocolates', registros: 12, picker: 'Manuel Castillo', apoyo: true })];
    expect(htmlChocolates(armarPlanilla(choc, [{ cod: '59EGN', zona: 'mall' }]), '2026-12-01', new Map()))
      .toContain('Manuel Castillo <span class="ap">AP</span>');
  });
  it('quien no es apoyo sale sin la marca', () => {
    const html = htmlPlanilla(armarPlanilla(movimientos, tiendas), '2026-12-01', new Map());
    expect(html).not.toContain('<span class="ap">');
  });
});

// ── Dos hojas sin firmas (15/12/2026): Seco sin la columna de Chocolates, y Chocolates aparte ──

/** El lunes 14/12/2026 en chico: 05LP trae Comida y Chocolates, 41ANA solo Chocolates, 02SCL solo Comida. */
const tiendasLunes: Array<{ cod: string; zona: ZonaPlanilla }> = [
  { cod: '41ANA', zona: 'norte' }, { cod: '05LP', zona: 'rm' }, { cod: '02SCL', zona: 'rm' },
];
const movsLunes = [
  mov({ cod: '41ANA', seccion: 'Chocolates', registros: 52, picker: 'Diego Farr' }),
  mov({ cod: '05LP', registros: 80, picker: 'Cristobal Labra' }),
  mov({ cod: '05LP', seccion: 'Chocolates', registros: 10, picker: 'Valentina Conejera' }),
  mov({ cod: '02SCL', registros: 61, picker: 'Cristobal Labra' }),
];
const planillaLunes = armarPlanilla(movsLunes, tiendasLunes);
const aud = (nombre: string): AuditorCelda => ({ nombre, cuenta: 'inventario', hora: '13:48' });

describe('hoja de Seco: Comida, Aseo y Hogar, sin Chocolates', () => {
  const html = htmlPlanilla(planillaLunes, '2026-12-14',
    new Map([['02SCL|Comida', [aud('Ariana Nikol Velazco')]]]));

  it('lleva las tres secciones de Seco y no la de Chocolates', () => {
    expect(SECCIONES_SECO).toEqual(['Comida', 'Aseo', 'Hogar']);
    expect(html).toContain('>Comida</th>');
    expect(html).not.toContain('Choc.');
    expect(html).not.toContain('Valentina Conejera');
  });

  it('los nombres van enteros, el del picker y el del auditor', () => {
    expect(html).toContain('Cristobal Labra');
    expect(html).not.toContain('C. Labra');
    expect(html).toContain('Ariana Nikol Velazco');
  });

  it('no lleva firmas: al pie queda solo la nota', () => {
    expect(html).not.toContain('Supervisor de Picking');
    expect(html).not.toContain('Coordinador');
    expect(html).not.toContain('class="firma');
    expect(html).toContain(NOTA_PLANILLA);
  });

  it('sigue en carta apaisada', () => {
    expect(html).toContain('size: letter landscape');
    expect(html).not.toContain('size: letter portrait');
  });

  it('«con carga» cuenta solo Seco: una tienda con solo chocolates sale en gris y no suma', () => {
    expect(conCargaDeSeco(planillaLunes.filas)).toBe(2);
    expect(html).toContain('3 tiendas · 2 con carga');
  });
});

describe('hoja de Chocolates', () => {
  const html = htmlChocolates(planillaLunes, '2026-12-14',
    new Map([['05LP|Chocolates', [aud('Mildred Rojas')]]]));
  const filas = filasDeTienda(html);

  it('solo las tiendas con chocolates, en el orden de la planilla', () => {
    expect(filasConChocolates(planillaLunes.filas).map(f => f.cod)).toEqual(['41ANA', '05LP']);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toContain('41ANA');
    expect(filas[1]).toContain('05LP');
    expect(html).not.toContain('02SCL');
  });

  it('en carta vertical', () => {
    expect(html).toContain('size: letter portrait');
    expect(html).not.toContain('size: letter landscape');
  });

  it('las columnas: #, Tienda, Zona, Registros, Picker, Auditor y Peso (kg); Tipo solo con urgencia', () => {
    const cab = html.slice(html.indexOf('<thead>'), html.indexOf('</thead>'));
    const rotulos = [...cab.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map(m => m[1]);
    // Tipo, al lado de la zona, solo los días con urgencia o apertura (27/12/2026).
    expect(rotulos).toEqual(['#', 'Tienda', 'Zona', 'Registros', 'Picker', 'Auditor', 'Peso (kg)']);
  });

  it('cada fila trae sus registros, el picker entero, el auditor y la casilla del peso en blanco', () => {
    expect(filas[1]).toContain('>10</td>');
    expect(filas[1]).toContain('Valentina Conejera');
    expect(filas[1]).toContain('Mildred Rojas');
    expect(filas[1]).toContain('<td class="peso"></td>');
  });

  it('la tienda lleva el color de su zona, igual que en la de Seco', () => {
    expect(filas[0]).toContain(`background:${COLOR_ZONA.norte.bg}`);
  });

  it('la segunda fila lleva la franja y la casilla del peso sigue en blanco', () => {
    expect(filas.map(f => f.startsWith('<tr class="par">'))).toEqual([false, true]);
    expect(html).toContain('td.peso, tr.par > td.peso { background: #FFFFFF; }');
  });

  it('el total es el de Chocolates y deja su peso en blanco para escribirlo', () => {
    expect(html).toMatch(/TOTAL<\/td><td><\/td>\s*<td class="der">62<\/td>/);
    expect(html).toContain('2 tiendas · 62 registros');
  });

  it('no lleva firmas y explica la hoja al pie', () => {
    expect(html).not.toContain('Supervisor de Picking');
    expect(html).not.toContain('Coordinador');
    expect(html).toContain(NOTA_CHOCOLATES);
    expect(NOTA_CHOCOLATES).toContain('se anota a mano, en kilos');
  });

  it('Picker y Auditor miden lo que el nombre más largo, no el resto de la hoja', () => {
    // «Valentina Conejera» es lo más largo: 18 letras → 111 px. Sin urgencias no hay Tipo:
    // # 26 + Tienda 50 + Zona 64 + Registros 62 + Peso 76 + 2 × 111 = 500.
    expect(html).toContain('<th style="width:111px">Picker</th>');
    expect(html).toContain('<th class="aud" style="width:111px">Auditor</th>');
    expect(html).toContain('<table class="choc" style="width:500px">');
  });

  it('un día sin chocolates imprime la hoja diciendo por qué está vacía', () => {
    const sin = htmlChocolates(armarPlanilla(movsLunes.filter(m => m.seccion !== 'Chocolates'), tiendasLunes),
                               '2026-12-14', new Map());
    expect(sin).toContain('Sin tiendas con chocolates');
    expect(sin).toContain('0 tiendas · 0 registros');
  });

  it('una sola tienda dice «1 tienda»', () => {
    const una = htmlChocolates(armarPlanilla(movsLunes.slice(0, 1), tiendasLunes.slice(0, 1)), '2026-12-14', new Map());
    expect(una).toContain('1 tienda · 52 registros');
  });

  it('una hoja filtrada lo dice arriba, igual que la de Seco', () => {
    expect(htmlChocolates(planillaLunes, '2026-12-14', new Map(), 'Ruta Norte')).toContain('HOJA PARCIAL');
  });
});

// ── La zona en palabras (16/12/2026): la hoja sale en blanco y negro y los colores no se distinguen ──

describe('la columna Zona, para cuando la hoja sale en blanco y negro', () => {
  // Una tienda de cada zona: los cinco rótulos de la leyenda de la pantalla.
  const unaPorZona: Array<{ cod: string; zona: ZonaPlanilla }> = [
    { cod: '41ANA', zona: 'norte' }, { cod: '47PTV', zona: 'sur' }, { cod: '08RNC', zona: 'costa' },
    { cod: '16PQA', zona: 'mall' }, { cod: '05LP', zona: 'rm' },
  ];
  const movs = unaPorZona.flatMap(t => [
    mov({ cod: t.cod, registros: 20 }), mov({ cod: t.cod, seccion: 'Chocolates', registros: 5, picker: 'Diego Farr' }),
  ]);
  const p = armarPlanilla(movs, unaPorZona);
  const esperado = ['Ruta Norte', 'Ruta Sur', 'Costa', 'Mall RM', 'Stripcenter'];

  it('en la de Seco va al lado del código, con el rótulo de su zona', () => {
    const html = htmlPlanilla(p, '2026-12-14', new Map());
    expect(html).toContain('<th style="width:50px">Tienda</th><th style="width:64px">Zona</th>');
    filasDeTienda(html).forEach((fila, i) => {
      expect(fila).toContain(`<td class="zona">${esperado[i]}</td>`);
    });
  });

  it('en la de Chocolates, igual', () => {
    const html = htmlChocolates(p, '2026-12-14', new Map());
    expect(html).toContain('<th style="width:50px">Tienda</th><th style="width:64px">Zona</th>');
    filasDeTienda(html).forEach((fila, i) => {
      expect(fila).toContain(`<td class="zona">${esperado[i]}</td>`);
    });
  });

  it('los colores no cambian: el código sigue con el color de su zona', () => {
    const filas = filasDeTienda(htmlChocolates(p, '2026-12-14', new Map()));
    expect(filas[3]).toContain(`background:${COLOR_ZONA.mall.bg}`);
    expect(filas[3]).toContain(`border-left:3px solid ${COLOR_ZONA.mall.border}`);
  });

  it('la zona no se parte en dos líneas', () => {
    expect(htmlPlanilla(p, '2026-12-14', new Map())).toContain('td.zona { font-size: 9px; white-space: nowrap; }');
  });

  it('las dos notas al pie lo explican', () => {
    expect(NOTA_PLANILLA).toContain('la columna Zona la dice en');
    expect(NOTA_CHOCOLATES).toContain('la columna Zona la dice en palabras');
    expect(NOTA_PLANILLA).toContain('blanco y negro');
  });

  it('el total deja vacía la celda de la zona en las dos hojas', () => {
    // Un día sin urgencias no lleva Tipo: una sola celda vacía antes del primer total.
    expect(htmlPlanilla(p, '2026-12-14', new Map()))
      .toMatch(/<td style="font-size:8px;font-weight:800">TOTAL<\/td><td><\/td><td class="der">100<\/td>/);
    expect(htmlChocolates(p, '2026-12-14', new Map())).toMatch(/TOTAL<\/td><td><\/td>\s*<td class="der">25<\/td>/);
  });
});

describe('anchoColumnaNombre', () => {
  it('mide el nombre más largo: «Valentina Conejera» da 111 px', () => {
    expect(anchoColumnaNombre(['Diego Farr', 'Valentina Conejera', 'Christian Flores'])).toBe(111);
  });

  it('tiene piso: con nombres cortos, o sin ninguno, deja 110 px para escribir uno a mano', () => {
    expect(anchoColumnaNombre(['Ana Paz'])).toBe(110);
    expect(anchoColumnaNombre([])).toBe(110);
  });

  it('tiene techo: un nombre fuera de lo común no pasa de 220 px', () => {
    expect(anchoColumnaNombre(['María José de los Ángeles Fernández Valenzuela (Apoyo)'])).toBe(220);
  });

  it('no cuenta los espacios de las puntas', () => {
    expect(anchoColumnaNombre(['  Valentina Conejera  '])).toBe(111);
  });
});

describe('lineaDeNombre', () => {
  it('el nombre entero', () => {
    expect(lineaDeNombre({ picker: 'Cristobal Labra' })).toBe('Cristobal Labra');
  });
  it('un apoyo lleva « AP»', () => {
    expect(lineaDeNombre({ picker: 'Manuel Castillo', apoyo: true })).toBe('Manuel Castillo AP');
  });
  it('el resto de otro movimiento lleva la marca ANTES del nombre', () => {
    expect(lineaDeNombre({ picker: 'Karla Solar', backorderDe: { ref: '99REC/DT/148618', registros: 4 } })).toBe('↳4 Karla Solar');
  });
  it('sin picker: una raya; y un resto sin picker, solo su marca', () => {
    expect(lineaDeNombre({ picker: '' })).toBe('—');
    expect(lineaDeNombre({ picker: '', backorderDe: { ref: '99REC/DT/148618', registros: 4 } })).toBe('↳4 ');
  });
});

describe('htmlDetalle: sin firmas', () => {
  it('conserva su nota y su hoja apaisada, sin las firmas', () => {
    const html = htmlDetalle(movimientos, '2026-12-01');
    expect(html).not.toContain('Supervisor de Picking');
    expect(html).toContain('size: letter landscape');
  });
});

describe('columna Tipo: urgencia y abastecimiento el mismo día (19/12/2026)', () => {
  const p = armarPlanilla([
    mov({ cod: '01TPS', registros: 134, picker: 'Marjorie Arriagada', tipo: 'Abastecimiento' }),
    mov({ cod: '01TPS', registros: 40, picker: 'Marcelo Vergara', tipo: 'Urgencia' }),
    mov({ cod: '02SCL', registros: 49, picker: 'Simon Sabathier', tipo: 'Urgencia' }),
  ], [{ cod: '01TPS', zona: 'rm' }, { cod: '02SCL', zona: 'rm' }]);
  const auds = new Map([['01TPS|Comida', [
    { ...aud('Bryan Montecinos'), tipo: 'Urgencia' as const },
    { ...aud('Mildred Rojas'), tipo: 'Abastecimiento' as const },
  ]]]);
  const html = htmlPlanilla(p, '2026-12-19', auds);
  const filas = filasDeTienda(html);

  it('la tienda repetida sale en dos filas seguidas, la urgencia primero', () => {
    expect(filas).toHaveLength(3);
    expect(filas[0]).toContain('01TPS');
    expect(filas[0]).toContain('<td class="tipo urg">URGENCIA</td>');
    expect(filas[1]).toContain('01TPS');
    expect(filas[1]).toContain('<td class="tipo">Abastecimiento</td>');
  });

  it('cada fila con lo suyo: el picker y el auditor de su tipo', () => {
    expect(filas[0]).toContain('Marcelo Vergara');
    expect(filas[0]).toContain('Bryan Montecinos');
    expect(filas[0]).not.toContain('Marjorie Arriagada');
    expect(filas[1]).toContain('Marjorie Arriagada');
    expect(filas[1]).toContain('Mildred Rojas');
    expect(filas[1]).not.toContain('Bryan Montecinos');
  });

  it('las dos filas de la tienda llevan el mismo fondo; la tienda siguiente, la franja', () => {
    expect(filas[0]).not.toContain('class="par"');
    expect(filas[1]).not.toContain('class="par"');
    expect(filas[2]).toContain('<tr class="par">');
  });

  it('el encabezado dice cuántas tiendas tienen urgencia, y la columna va al lado de la zona', () => {
    expect(html).toContain('2 tiendas · 2 con carga · 2 con URGENCIA');
    expect(html).toContain('<th style="width:64px">Zona</th><th style="width:80px">Tipo</th>');
  });

  it('un día sin urgencias no las nombra en el encabezado', () => {
    expect(htmlPlanilla(planillaLunes, '2026-12-14', new Map())).not.toContain('con URGENCIA');
  });

  it('el detalle también dice el tipo de cada movimiento', () => {
    const det = htmlDetalle([mov({ cod: '01TPS', tipo: 'Urgencia' }), mov({ cod: '02SCL' })], '2026-12-19');
    expect(det).toContain('<th>Tienda</th><th>Tipo</th><th>Sección</th>');
    expect(det).toContain('<td class="tipo urg">URGENCIA</td>');
    expect(det).toContain('<td class="tipo">Abastecimiento</td>');
  });
});

describe('columna Tipo: solo los días con urgencia o apertura (27/12/2026)', () => {
  const normal = armarPlanilla(movimientos, tiendas);

  it('un día sin urgencias no la lleva: ni en Seco, ni en Chocolates, ni en el Detalle', () => {
    for (const html of [htmlPlanilla(normal, '2026-12-01', new Map()), htmlChocolates(planillaLunes, '2026-12-14', new Map()),
                        htmlDetalle(movimientos, '2026-12-01')]) {
      expect(html).not.toMatch(/<th[^>]*>Tipo<\/th>/);
      expect(html).not.toContain('class="tipo');
      expect(html).not.toContain(NOTA_TIPO);
    }
  });

  it('con una apertura sí la lleva, con su nota', () => {
    const conApertura = armarPlanilla([...movimientos, mov({ cod: '01TPS', seccion: 'Aseo', registros: 7, tipo: 'Apertura' })], tiendas);
    const html = htmlPlanilla(conApertura, '2026-12-01', new Map());
    expect(html).toContain('<th style="width:64px">Zona</th><th style="width:80px">Tipo</th>');
    expect(html).toContain('<td class="tipo">Apertura</td>');
    expect(html).toContain(NOTA_TIPO);
  });

  it('llevaTipo: urgencia o apertura sí; abastecimiento o sin carga, no', () => {
    expect(llevaTipo([null, 'Abastecimiento'])).toBe(false);
    expect(llevaTipo(['Abastecimiento', 'Urgencia'])).toBe(true);
    expect(llevaTipo(['Apertura'])).toBe(true);
    expect(llevaTipo([])).toBe(false);
  });
});

describe('si la hoja sale vertical (27/12/2026)', () => {
  it('la de Seco se achica completa en vez de partir los nombres', () => {
    const html = htmlPlanilla(armarPlanilla(movimientos, tiendas), '2026-12-01', new Map());
    expect(html).toContain('size: letter landscape');
    expect(html).toContain('@media print and (orientation: portrait) { html { zoom: .75; } }');
  });

  it('el Detalle y Chocolates no se achican', () => {
    expect(htmlDetalle(movimientos, '2026-12-01')).not.toContain('orientation: portrait');
    expect(htmlChocolates(planillaLunes, '2026-12-14', new Map())).not.toContain('orientation: portrait');
  });
});
