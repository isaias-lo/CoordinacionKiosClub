import { describe, it, expect } from 'vitest';
import { htmlParaImprimir, type HojaImpresa } from '../impresionEstadisticas';

// Dos filas reales de noviembre (maqueta del 04/12/2026) y una con pocas operaciones.
const hoja: HojaImpresa = {
  titulo: 'Seco', periodo: '01/11 → 30/11', generado: '02/12 10:15',
  encabezados: ['SKU / HORA', 'U / HORA', 'HORAS'],
  filas: [
    { puesto: 1, nombre: 'Diego Echeverría', detalle: 'Pickers 4 · registro 79', celdas: [{ valor: '71,9' }, { valor: '970', notas: ['como la hoja 227'] }, { valor: '73,8', notas: ['planilla 94,7'] }], vs: '▲ +14,9%' },
    { puesto: 2, nombre: 'Cristian Morales', celdas: [{ valor: '70,8' }, { valor: '916' }, { valor: '135,8' }], vs: '▲ +5,9%' },
    { puesto: null, nombre: 'Persona <de prueba>', celdas: [{ valor: '—' }, { valor: '—' }, { valor: '0,4' }] },
  ],
  total: [{ valor: '68,1' }, { valor: '903', notas: ['como la hoja 216'] }, { valor: '1.119,1' }],
  vsTotal: '▲10 =1',
};

describe('htmlParaImprimir', () => {
  const html = htmlParaImprimir(hoja);
  it('lleva la especialidad, el período y las columnas que se están mirando', () => {
    expect(html).toContain('Estadísticas de pickers · Seco');
    expect(html).toContain('01/11 → 30/11 · desde Odoo');
    expect(html).toContain('<th>SKU / HORA</th><th>U / HORA</th><th>HORAS</th><th>VS. PERÍODO ANTERIOR</th>');
  });
  it('las filas van en el orden de la pantalla, con su puesto y lo que va debajo en ámbar', () => {
    expect(html.indexOf('Diego Echeverría')).toBeLessThan(html.indexOf('Cristian Morales'));
    expect(html).toContain('<td class="p">1</td>');
    expect(html).toContain('<span class="nota">como la hoja 227</span>');
    expect(html).toContain('<span class="nota">planilla 94,7</span>');
  });
  it('los sin puesto van abajo, separados, como en la pantalla', () => {
    expect(html.indexOf('Con pocas operaciones, sin puesto')).toBeGreaterThan(html.indexOf('Cristian Morales'));
    expect(html.indexOf('Con pocas operaciones, sin puesto')).toBeLessThan(html.indexOf('Persona &lt;de prueba&gt;'));
  });
  it('escapa los nombres: un nombre no puede meter HTML en la hoja', () => {
    expect(html).not.toContain('<de prueba>');
  });
  it('sin la comparación con el período anterior, no va esa columna', () => {
    const sinVs = htmlParaImprimir({ ...hoja, filas: hoja.filas.map(f => ({ ...f, vs: undefined })), vsTotal: undefined });
    expect(sinVs).not.toContain('VS. PERÍODO ANTERIOR');
  });
});
