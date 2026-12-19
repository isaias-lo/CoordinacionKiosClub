import { describe, it, expect } from 'vitest';
import {
  agruparPorTipo, lineaSubtotal, lineaTienda, llevaBloques, marcaOtrosTipos, rotuloDe, textoTiendasPorTipo,
  tipoPrincipal, tiposDesdeMovimientos, tiposDesdePickings, totalDe, type TiposPorTienda,
} from '../tiendasPorTipo';
import type { ManualLine } from '../manualText';
import type { ResumenPesaje } from '../manualPesaje';

const L = (cod: string, p: number, b: number, ch: number, c = 0): ManualLine => ({ cod, g: 'rm', p, b, c, ch });

// Cuatro tiendas del sábado 19/12/2026, el primer día con urgencias, como las tenía Bodega.
const lineas = [L('01TPS', 4, 3, 1), L('07CCR', 3, 0, 3), L('09LEO', 2, 1, 2), L('13PIE', 3, 1, 2)];
const avisos = { '01TPS': { cerca: 1, excede: 0 }, '07CCR': { cerca: 0, excede: 1 } };
const tipos: TiposPorTienda = {
  '01TPS': ['Urgencia'], '13PIE': ['Urgencia'], '07CCR': ['Abastecimiento'], '09LEO': ['Abastecimiento'],
};
const resumen: ResumenPesaje = {
  p: { pesados: 12, total: 12 }, b: { pesados: 5, total: 5 }, ch: { pesados: 8, total: 8 }, c: { pesados: 0, total: 0 },
  todos: { pesados: 25, total: 25 }, pct: 100, a: 0, w: 0,
};
const PIE = ['TOTAL: 12P - 13B - 4 TIENDAS', 'PESADOS: 25 de 25 (100%)', 'Pallets: 12/12 (100%)', 'Bultos: 5/5 (100%)', 'Chocolates: 8/8 (100%)'];
const todosDe = (tipo: 'Urgencia' | 'Abastecimiento'): TiposPorTienda =>
  Object.fromEntries(lineas.map(l => [l.cod, [tipo]]));

describe('textoTiendasPorTipo — el texto que se pega en WhatsApp', () => {
  it('el 19/12: urgencias primero, cada bloque con su subtotal en el formato del TOTAL', () => {
    expect(textoTiendasPorTipo({ lineas, avisos, resumen, tipos, dia: 'sáb 19/12', hora: '18:01' })).toBe([
      '*BODEGA · sáb 19/12 · 18:01*', '',
      '*🚨 URGENCIA: 7P - 7B - 2 TIENDAS*',
      '01TPS: 4P - 3B - 1CH · ⚠ 1 alto',
      '13PIE: 3P - 1B - 2CH', '',
      '*ABASTECIMIENTO: 5P - 6B - 2 TIENDAS*',
      '07CCR: 3P - 3CH · ⚠ 1 alto',
      '09LEO: 2P - 1B - 2CH', '',
      ...PIE,
    ].join('\n'));
  });

  it('un día de puro abastecimiento queda como siempre: sin títulos', () => {
    expect(textoTiendasPorTipo({ lineas, avisos, resumen, tipos: todosDe('Abastecimiento'), dia: 'vie 18/12', hora: '17:00' })).toBe([
      '*BODEGA · vie 18/12 · 17:00*', '',
      '01TPS: 4P - 3B - 1CH · ⚠ 1 alto', '07CCR: 3P - 3CH · ⚠ 1 alto', '09LEO: 2P - 1B - 2CH', '13PIE: 3P - 1B - 2CH', '',
      ...PIE,
    ].join('\n'));
  });

  it('sin Odoo no se sabe el tipo: la lista sale igual, sin títulos', () => {
    const t = textoTiendasPorTipo({ lineas, avisos, resumen, tipos: {} });
    expect(t.split('\n').slice(0, 4)).toEqual(['01TPS: 4P - 3B - 1CH · ⚠ 1 alto', '07CCR: 3P - 3CH · ⚠ 1 alto', '09LEO: 2P - 1B - 2CH', '13PIE: 3P - 1B - 2CH']);
  });

  it('un día de pura urgencia sí lleva su título: es justo lo que hay que ver', () => {
    expect(textoTiendasPorTipo({ lineas, avisos, resumen, tipos: todosDe('Urgencia') }).split('\n')[0])
      .toBe('*🚨 URGENCIA: 12P - 13B - 4 TIENDAS*');
  });

  it('una tienda con urgencia y abastecimiento va en Urgencia, marcada', () => {
    const t = textoTiendasPorTipo({ lineas, avisos, resumen, tipos: { ...tipos, '01TPS': ['Urgencia', 'Abastecimiento'] } });
    expect(t).toContain('01TPS: 4P - 3B - 1CH · + abast. · ⚠ 1 alto');
    expect(t.split('\n')[0]).toBe('*🚨 URGENCIA: 7P - 7B - 2 TIENDAS*');
  });

  it('con bloques, la tienda sin movimiento del día va al final, en OTRAS', () => {
    const sin09: TiposPorTienda = { '01TPS': ['Urgencia'], '13PIE': ['Urgencia'], '07CCR': ['Abastecimiento'] };
    const t = textoTiendasPorTipo({ lineas, avisos, resumen, tipos: sin09 }).split('\n');
    expect(t.slice(t.indexOf('*OTRAS: 2P - 3B - 1 TIENDA*'), t.indexOf('*OTRAS: 2P - 3B - 1 TIENDA*') + 2))
      .toEqual(['*OTRAS: 2P - 3B - 1 TIENDA*', '09LEO: 2P - 1B - 2CH']);
    expect(t.indexOf('*OTRAS: 2P - 3B - 1 TIENDA*')).toBeGreaterThan(t.indexOf('*ABASTECIMIENTO: 3P - 3B - 1 TIENDA*'));
  });

  it('una apertura tiene su bloque', () => {
    const t = textoTiendasPorTipo({ lineas: [L('67ACH', 11, 2, 0), L('07CCR', 3, 0, 3)], avisos: {}, resumen,
      tipos: { '67ACH': ['Apertura'], '07CCR': ['Abastecimiento'] } });
    expect(t.split('\n').slice(0, 6)).toEqual([
      '*ABASTECIMIENTO: 3P - 3B - 1 TIENDA*', '07CCR: 3P - 3CH', '',
      '*APERTURA: 11P - 2B - 1 TIENDA*', '67ACH: 11P - 2B', '']);
  });

  it('los agregados van en su línea y en el subtotal', () => {
    const t = textoTiendasPorTipo({ lineas, avisos, resumen, tipos, agregados: { '01TPS': { a: 2, w: 0 } } });
    expect(t).toContain('*🚨 URGENCIA: 7P - 7B - 2A - 2 TIENDAS*');
    expect(t).toContain('01TPS: 4P - 3B - 1CH - 2A · ⚠ 1 alto');
  });

  it('sin día y hora no hay encabezado; sin tiendas no hay nada que copiar', () => {
    expect(textoTiendasPorTipo({ lineas, avisos, resumen, tipos }).split('\n')[0]).toBe('*🚨 URGENCIA: 7P - 7B - 2 TIENDAS*');
    expect(textoTiendasPorTipo({ lineas: [], avisos, resumen, tipos, dia: 'sáb 19/12', hora: '18:01' })).toBe('');
  });

  it('cada tienda se sigue pudiendo pegar en el Enrutador (modo Manual)', () => {
    // La regex de `parseManual` en RutasScreen, copiada tal cual: anclada al inicio de la línea.
    const PARSE = /^([A-Za-záéíóúÁÉÍÓÚñÑ0-9]+)\s*:?\s*(\d+)\s*[Pp]\s*(?:[+\-]?\s*(\d+)\s*[Bb])?/;
    const t = textoTiendasPorTipo({ lineas, avisos, resumen, tipos: { ...tipos, '01TPS': ['Urgencia', 'Abastecimiento'] }, dia: 'sáb 19/12', hora: '18:01' });
    for (const l of lineas) {
      const fila = t.split('\n').find(x => x.startsWith(`${l.cod}:`))!;
      const m = PARSE.exec(fila);
      expect(m?.[1]).toBe(l.cod);
      expect(Number(m?.[2])).toBe(l.p);
      expect(Number(m?.[3] ?? 0)).toBe(l.b);
    }
    // Y ningún título ni el encabezado se confunde con una tienda.
    for (const x of t.split('\n').filter(x => x.startsWith('*'))) expect(PARSE.test(x)).toBe(false);
  });
});

describe('lineaTienda', () => {
  it('el aviso de alto va separado con «·», en singular o plural', () => {
    expect(lineaTienda(L('05LP', 3, 4, 3), { aviso: { cerca: 1, excede: 1 } })).toBe('05LP: 3P - 4B - 3CH · ⚠ 2 altos');
    expect(lineaTienda(L('13PIE', 3, 1, 2))).toBe('13PIE: 3P - 1B - 2CH');
    expect(lineaTienda(L('13PIE', 3, 1, 2), { aviso: { cerca: 0, excede: 0 } })).toBe('13PIE: 3P - 1B - 2CH');
  });
});

describe('el tipo de cada tienda', () => {
  it('desde Odoo: urgencia, abastecimiento y apertura, en el orden de la hoja', () => {
    expect(tiposDesdePickings([
      { origin: 'Abastecimiento Hogar 02SCL 19/12/2026', state: 'done', toLocation: '02SCL/Stock' },
      { origin: 'Urgencia Comida - 02SCL 19/12/2026', state: 'done', toLocation: '02SCL/Stock' },
      { origin: 'Urgencia Chocolates - 01TPS 19/12/2026', state: 'assigned', toLocation: '01TPS/Stock' },
      { origin: 'Abastecimiento Apertura Comida 67ACH 19/12/2026', state: 'assigned', toLocation: '67ACH/Entrada' },
    ])).toEqual({ '02SCL': ['Urgencia', 'Abastecimiento'], '01TPS': ['Urgencia'], '67ACH': ['Apertura'] });
  });

  it('desde Odoo: lo mismo que entra a la Planilla — sin restos, congelados, auditorías ni movimientos internos', () => {
    expect(tiposDesdePickings([
      { origin: 'Abastecimiento Hogar 48BRU 19/12/2026', state: 'confirmed', toLocation: '48BRU/Stock' },
      { origin: 'Urgencia Congelados - 05LP 19/12/2026', state: 'done', toLocation: '05LP/Stock' },
      { origin: 'Abastecimiento Congelados 05LP 19/12/2026', state: 'done', toLocation: '05LP/Stock' },
      { origin: 'AUDITORIA Comida 01TPS', state: 'done', toLocation: '01TPS/Stock' },
      { origin: '', state: 'done', toLocation: 'Picking/Y-367' },
      { origin: 'Agregado Cheaf 01TPS', state: 'done', toLocation: '01TPS/Stock' },
    ])).toEqual({});
  });

  it('desde Odoo: la tienda sale del destino aunque el origen venga mal escrito', () => {
    expect(tiposDesdePickings([{ origin: 'Urgencia Aseo - 1TPS 19/12/2026', state: 'done', toLocation: '01TPS/Stock' }]))
      .toEqual({ '01TPS': ['Urgencia'] });
  });

  it('desde la Planilla: un movimiento sin tipo es abastecimiento', () => {
    expect(tiposDesdeMovimientos([{ cod: '07CCR' }, { cod: '01TPS', tipo: 'Urgencia' }, { cod: '01TPS', tipo: 'Abastecimiento' }, { cod: '' }]))
      .toEqual({ '07CCR': ['Abastecimiento'], '01TPS': ['Urgencia', 'Abastecimiento'] });
  });

  it('el principal es el primero según la hoja, y la marca nombra los otros', () => {
    expect(tipoPrincipal(['Abastecimiento', 'Urgencia'])).toBe('Urgencia');
    expect(tipoPrincipal(undefined)).toBeNull();
    expect(marcaOtrosTipos(['Urgencia', 'Abastecimiento', 'Apertura'])).toBe('+ abast. + apertura');
    expect(marcaOtrosTipos(['Abastecimiento'])).toBe('');
    expect(marcaOtrosTipos(undefined)).toBe('');
  });
});

describe('los bloques', () => {
  it('en el orden de la hoja, OTRAS al final y sin bloques vacíos', () => {
    const g = agruparPorTipo(lineas, { '01TPS': ['Apertura'], '07CCR': ['Urgencia'] });
    expect(g.map(x => [x.tipo, x.lineas.map(l => l.cod)])).toEqual([
      ['Urgencia', ['07CCR']], ['Apertura', ['01TPS']], [null, ['09LEO', '13PIE']]]);
    expect(rotuloDe(null)).toBe('OTRAS');
  });

  it('solo hay títulos si hay urgencias o aperturas', () => {
    expect(llevaBloques(agruparPorTipo(lineas, todosDe('Abastecimiento')))).toBe(false);
    expect(llevaBloques(agruparPorTipo(lineas, { '01TPS': ['Abastecimiento'] }))).toBe(false);
    expect(llevaBloques(agruparPorTipo(lineas, { '01TPS': ['Apertura'] }))).toBe(true);
    expect(llevaBloques(agruparPorTipo(lineas, tipos))).toBe(true);
  });

  it('el subtotal suma los chocolates como bultos, igual que el TOTAL', () => {
    expect(totalDe(lineas)).toEqual({ p: 12, b: 5, c: 0, ch: 8 });
    expect(lineaSubtotal({ tipo: 'Urgencia', lineas: [L('01TPS', 4, 3, 1), L('13PIE', 3, 1, 2)] }))
      .toBe('🚨 URGENCIA: 7P - 7B - 2 TIENDAS');
  });
});
