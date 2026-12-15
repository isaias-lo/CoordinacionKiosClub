import { describe, it, expect } from 'vitest';
import { armarPlanilla, type MovimientoPlanilla } from '../armarPlanilla';
import { htmlDetalle, htmlPlanilla, NOTA_PLANILLA, textoFechaLarga } from '../hojaImpresa';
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

  it('en la planilla el apoyo sale abreviado y con «(Apoyo)», como en la etiqueta del pallet', () => {
    const html = htmlPlanilla(armarPlanilla(conApoyo, [{ cod: '59EGN', zona: 'mall' }]), '2026-12-01', new Map());
    expect(html).toContain('M. Castillo (Apoyo)');
  });
  it('en el detalle sale el nombre entero con «(Apoyo)»', () => {
    expect(htmlDetalle(conApoyo, '2026-12-01')).toContain('Manuel Castillo (Apoyo)');
  });
  it('quien no es apoyo sale sin la marca', () => {
    const html = htmlPlanilla(armarPlanilla(movimientos, tiendas), '2026-12-01', new Map());
    expect(html).not.toContain('(Apoyo)');
  });
});
