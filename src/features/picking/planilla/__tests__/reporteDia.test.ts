import { describe, it, expect } from 'vitest';
import type { MovimientoPlanilla } from '../armarPlanilla';
import type { ExtraPlanilla } from '../extrasPlanilla';
import {
  armarReporte, contarPalletsDelDia, diaCorto, diaDelReporte, horaDelReporte, htmlReporte, textoReporte,
} from '../reporteDia';

function mov(p: Partial<MovimientoPlanilla> & { cod: string }): MovimientoPlanilla {
  return { seccion: 'Comida', registros: 10, picker: 'Marcelo Vergara', asignadoEn: null,
           validadoEn: null, estado: 'assigned', ...p };
}
const extra = (p: Partial<ExtraPlanilla>): ExtraPlanilla =>
  ({ ref: 'x', cod: '01TPS', tipo: 'Agregado', etiqueta: '', seccion: null, especialidad: 'Seco', origin: '',
     registros: 3, picker: 'Juliette Mendoza', cuenta: 'Pickers 6', estado: 'done', asignadoEn: null, validadoEn: null, ...p });

// Un día chico con lo del 19/12/2026: urgencias, abastecimiento y una apertura sin repartir.
const movimientos = [
  mov({ cod: '01TPS', tipo: 'Urgencia', estado: 'done', registros: 40 }),
  mov({ cod: '01TPS', tipo: 'Urgencia', seccion: 'Hogar', registros: 76 }),
  mov({ cod: '02SCL', tipo: 'Urgencia', seccion: 'Chocolates', estado: 'done', registros: 10 }),
  mov({ cod: '02SCL', tipo: 'Abastecimiento', seccion: 'Aseo', picker: '', registros: 23 }),
  mov({ cod: '67ACH', tipo: 'Apertura', picker: '', registros: 104 }),
  mov({ cod: '67ACH', tipo: 'Apertura', seccion: 'Hogar', picker: '', registros: 90 }),
];
const r = armarReporte({
  fecha: '2026-12-19', hora: '11:31', movimientos,
  extras: {
    porTienda: new Map([['01TPS', [extra({ etiqueta: 'Cheaf', origin: 'Agregado Cheaf 01TPS' }),
                                   extra({ tipo: 'Solicitud', etiqueta: 'Solicitud de tienda', estado: 'assigned' })]]]),
    fueraDelDia: [extra({ tipo: 'Abastecimiento', origin: 'Urgencia Comida - 65POF 19/12/2026' })],
  },
  estados: { lista: 1, 'en-curso': 2, 'sin-empezar': 0 },
  auditorias: { validadas: 0, enCurso: 1 },
  pallets: contarPalletsDelDia([{ tipo: 'P', peso_kg: 300 }, { tipo: 'CH', peso_kg: null }, { tipo: 'CH', peso_kg: 12.5 }, { tipo: 'B', peso_kg: 0 }]),
});

describe('armarReporte', () => {
  it('los movimientos con la regla de la barra: sin nombre es por asignar', () => {
    expect(r.movimientos).toMatchObject({ total: 6, hechos: 2, enCurso: 1, porAsignar: 3, asignados: 3, pct: 50, tiendasPorAsignar: 2 });
    expect(r.movimientos.lineas).toBe(343);
  });
  it('por tipo, en el orden de la Planilla, con las tiendas de cada uno', () => {
    expect(r.porTipo.map(t => [t.tipo, t.conteo.hechos, t.conteo.total])).toEqual([
      ['Urgencia', 2, 3], ['Abastecimiento', 0, 1], ['Apertura', 0, 2]]);
    expect(r.porTipo[2].tiendas).toEqual(['67ACH']);
  });
  it('agregados, extras y solicitudes aparte; Cheaf contado; lo de tiendas que no despachan no se cuela', () => {
    expect(r.extras.map(x => [x.tipo, x.conteo.total])).toEqual([['Agregados', 1], ['Extra', 0], ['Solicitudes', 1]]);
    expect(r.cheaf).toBe(1);
  });
  it('por sección y las tiendas con pendientes', () => {
    expect(r.porSeccion.map(s => [s.seccion, s.conteo.porAsignar])).toEqual([['Comida', 1], ['Aseo', 1], ['Hogar', 1], ['Chocolates', 0]]);
    expect(r.pendientes).toEqual([
      { cod: '02SCL', secciones: ['Aseo'], n: 1, tipos: ['Abastecimiento'] },
      { cod: '67ACH', secciones: ['Comida', 'Hogar'], n: 2, tipos: ['Apertura'] },
    ]);
  });
  it('tiendas y auditorías tal como llegan', () => {
    expect(r.tiendas).toEqual({ total: 3, listas: 1, enCurso: 2, sinEmpezar: 0 });
    expect(r.auditorias).toEqual({ validadas: 0, enCurso: 1 });
  });
});

describe('contarPalletsDelDia', () => {
  it('cuenta por tipo y cuántos ya tienen peso', () => {
    expect(contarPalletsDelDia([{ tipo: 'P', peso_kg: '300' }, { tipo: 'cc', peso_kg: 5 }, { tipo: 'C', peso_kg: null }, { tipo: 'X', peso_kg: 0 }]))
      .toEqual({ pallets: 1, bultos: 0, chocolates: 0, contenedores: 1, congelados: 1, otros: 1, total: 4, pesados: 2 });
  });
});

describe('textoReporte', () => {
  it('el texto que se pega, entero: el resumen en cita, un bloque por tipo y el resto abajo', () => {
    expect(textoReporte(r)).toBe([
      '*REPORTE PICKING · sáb 19/12 · 11:31*', '',
      '> *6 movimientos · 50% asignado*',
      '> Hechos 2 · En curso 1',
      '> Por asignar 3: 02SCL, 67ACH',
      '> Comida 1 · Aseo 1 · Hogar 1',
      '> *4 unidades* · 2 pesadas',
      '> *1 de 3 tiendas* lista', '',
      '*🚨 URGENCIA · 2 tiendas*', '2 de 3 hechos', '⏳ 1 en curso', '',
      '*ABASTECIMIENTO · 1 tienda*', '0 de 1 hecho', '⏳ 1 por asignar', '',
      '*APERTURA · 67ACH*', '0 de 2 hechos', '⏳ 2 por asignar', '',
      '*AGREGADOS Y SOLICITUDES*', 'Agregados 1 de 1 (Cheaf 1)', 'Solicitudes 0 de 1 · Extra 0', '',
      '*AUDITORÍAS*', '0 validadas · 1 en curso',
    ].join('\n'));
  });
  it('con más de 3 tiendas por asignar dice cuántas, no cuáles', () => {
    const muchas = armarReporte({ fecha: '2026-12-19', hora: '11:31',
      movimientos: ['01TPS', '02SCL', '05LP', '13PIE'].map(cod => mov({ cod, tipo: 'Urgencia', picker: '' })),
      extras: { porTienda: new Map(), fueraDelDia: [] }, estados: { lista: 0, 'en-curso': 0, 'sin-empezar': 4 },
      auditorias: { validadas: 0, enCurso: 0 }, pallets: null });
    expect(textoReporte(muchas)).toContain('> Por asignar 4, en 4 tiendas\n> Comida 4');
  });
  it('las unidades de cada tipo: cada tienda en el primero de los suyos, y las sin tipo fuera', () => {
    const conUnidades = armarReporte({ fecha: '2026-12-19', hora: '11:31', movimientos,
      extras: { porTienda: new Map(), fueraDelDia: [] }, estados: { lista: 1, 'en-curso': 2, 'sin-empezar': 0 },
      auditorias: { validadas: 0, enCurso: 0 }, pallets: null,
      unidadesPorTienda: { '01TPS': 8, '02SCL': 9, '67ACH': 13, '99XXX': 2 } });
    // 02SCL tiene urgencia y abastecimiento: cuenta en Urgencia. 99XXX no tiene movimientos del día.
    expect(conUnidades.porTipo.map(t => [t.tipo, t.unidades])).toEqual([['Urgencia', 17], ['Abastecimiento', 0], ['Apertura', 13]]);
    expect(textoReporte(conUnidades)).toContain('*🚨 URGENCIA · 2 tiendas*\n2 de 3 hechos · 17 unidades');
    expect(r.porTipo.every(t => t.unidades === null)).toBe(true);
  });
  it('sin pallets leídos, el resto sale igual', () => {
    const t = textoReporte({ ...r, pallets: null });
    expect(t).not.toContain('unidades*');
    expect(t).toContain('> *1 de 3 tiendas* lista');
  });
  it('sin nada por asignar lo dice, y el tipo completo lleva su ✅', () => {
    const sin = armarReporte({ fecha: '2026-12-19', hora: '18:00', movimientos: [mov({ cod: '01TPS', estado: 'done' })],
      extras: { porTienda: new Map(), fueraDelDia: [] }, estados: { lista: 1, 'en-curso': 0, 'sin-empezar': 0 },
      auditorias: { validadas: 1, enCurso: 0 }, pallets: null });
    const t = textoReporte(sin);
    expect(t).toContain('> *1 movimiento · 100% asignado*\n> Hechos 1 · En curso 0\n> Nada por asignar ✅');
    expect(t).toContain('*ABASTECIMIENTO · 1 tienda*\n1 de 1 hecho ✅\n\n');
    expect(t).toContain('*AUDITORÍAS*\n1 validada · 0 en curso');
  });
  it('un tipo sin movimientos no ocupa bloque', () => {
    const t = textoReporte(armarReporte({ fecha: '2026-12-18', hora: '18:00', movimientos: [mov({ cod: '01TPS', estado: 'done' })],
      extras: { porTienda: new Map(), fueraDelDia: [] }, estados: { lista: 1, 'en-curso': 0, 'sin-empezar': 0 },
      auditorias: { validadas: 0, enCurso: 0 }, pallets: null }));
    expect(t).not.toContain('URGENCIA');
    expect(t).not.toContain('APERTURA');
  });
});

describe('htmlReporte', () => {
  it('lleva las secciones, la lista de pendientes y escapa lo que viene de Odoo', () => {
    const html = htmlReporte({ ...r, pendientes: [...r.pendientes, { cod: '<b>X', secciones: ['Comida'], n: 1, tipos: ['Abastecimiento'] }] });
    expect(html).toContain('Reporte del día · sábado 19/12 · 11:31');
    expect(html).toContain('Agregados (Cheaf incluido)');
    expect(html).toContain('<b>67ACH</b> Apertura: Comida, Hogar');
    expect(html).toContain('&lt;b&gt;X');
    expect(html).toContain('print-color-adjust: exact');
  });
});

describe('día y hora', () => {
  it('«sábado 19/12» y la hora de Chile', () => {
    expect(diaDelReporte('2026-12-19')).toBe('sábado 19/12');
    expect(diaCorto('2026-12-19')).toBe('sáb 19/12');
    expect(diaCorto('2026-12-21')).toBe('lun 21/12');
    expect(diaCorto('mal')).toBe('mal');
    expect(horaDelReporte(new Date('2026-12-19T14:31:00Z'))).toBe('11:31');
  });
});
