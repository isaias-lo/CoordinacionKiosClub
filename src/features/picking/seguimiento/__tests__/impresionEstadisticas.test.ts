import { describe, it, expect } from 'vitest';
import { htmlParaImprimir, type HojaImpresa } from '../impresionEstadisticas';

// Dos filas reales de noviembre (maqueta del 04/12/2026) y una con pocas operaciones.
const hoja: HojaImpresa = {
  titulo: 'Seco', periodo: '01/11 → 30/11', generado: '02/12 10:15',
  encabezados: ['SKU / HORA', 'U / HORA', 'HORAS'],
  filas: [
    { puesto: 1, nombre: 'Persona Uno', detalle: 'Pickers 4 · registro 10', celdas: [{ valor: '60,0' }, { valor: '500', notas: ['como la hoja 150'] }, { valor: '50,0', notas: ['Tiempo Picking 65,5'] }], vs: '▲ +10,0%' },
    { puesto: 2, nombre: 'Persona Dos', celdas: [{ valor: '55,0' }, { valor: '450' }, { valor: '80,0' }], vs: '▲ +6,0%' },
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
    expect(html.indexOf('Persona Uno')).toBeLessThan(html.indexOf('Persona Dos'));
    expect(html).toContain('<td class="p">1</td>');
    expect(html).toContain('<span class="nota">como la hoja 150</span>');
    expect(html).toContain('<span class="nota">Tiempo Picking 65,5</span>');
  });
  it('los sin puesto van abajo, separados, como en la pantalla', () => {
    expect(html.indexOf('Con pocas operaciones, sin puesto')).toBeGreaterThan(html.indexOf('Persona Dos'));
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
