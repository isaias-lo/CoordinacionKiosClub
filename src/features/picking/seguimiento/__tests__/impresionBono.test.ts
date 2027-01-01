import { describe, it, expect } from 'vitest';
import { htmlDelBono, periodoImpreso, periodoLargo } from '../impresionBono';
import { tablaBono, type MarcaDeJefatura } from '../bonoComoLaHoja';
import type { PickerStatRow } from '../../picking-types';

const fila = (name: string, unidadesHoja: number, horas: number, ops = 10, lineCount = 100): PickerStatRow => ({
  name, ops, totalMinutes: horas * 60, avgMinutesPerOp: 0, units: 0, lineCount, avgSecondsPerLine: 0, cph: 0, unidadesHoja,
});
const MARCAS: MarcaDeJefatura[] = [
  // Personas y números de ejemplo: el repositorio es público.
  { persona: 'Ana Pérez', indefinido: 'Sí', terminaMes: 'Sí', bloque: '' },
  // A plazo: no es indefinido, pero termina el mes. Y es de Auditoría.
  { persona: 'Bruno Díaz', indefinido: 'No', terminaMes: 'Sí', bloque: '', auditoria: 'Sí' },
  { persona: 'Carla Soto', indefinido: 'Sí', terminaMes: 'Sí', bloque: '' },
  { persona: 'Eva Ruiz', indefinido: 'Sí', terminaMes: 'Sí', bloque: '' },
  { persona: 'Fabio Lara', indefinido: 'Sí', terminaMes: 'Sí', bloque: '' },
];
const ENTRADA = {
  marcas: MARCAS, dias: [], desde: '2026-12-24', hasta: '2026-12-30', hoy: '2026-12-30',
  porEspecialidad: {
    seco: [fila('Ana Pérez', 4000, 20, 30, 1400), fila('Bruno Díaz', 1600, 16, 14, 800), fila('Dana <Prueba> (Apoyo)', 100, 2)],
    // Fabio trabajó en las dos: más horas en Chocolate (5 contra 3), así que va entero a Chocolate.
    chocolates: [fila('Eva Ruiz', 2000, 10, 50, 800), fila('Fabio Lara', 800, 5, 20, 300)],
    congelados: [fila('Carla Soto', 3900, 14, 44, 1100), fila('Fabio Lara', 600, 3, 10, 200)],
  },
};
// 30/12/2026 17:55 en Chile.
const hoja = (marcas = MARCAS, datosHasta = '2026-12-30', cargadoEn = '2026-12-30T20:55:00.000Z') => htmlDelBono({
  tabla: tablaBono({ ...ENTRADA, marcas }), mes: 'diciembre 2026', desde: '2026-12-24', hasta: '2026-12-30', datosHasta,
  generado: '30/12 18:40', cargadoEn,
});

describe('htmlDelBono: una página carta horizontal (31/12/2026)', () => {
  it('carta horizontal, y los fondos se imprimen también en blanco y negro', () => {
    const h = hoja();
    expect(h).toContain('size:Letter landscape');
    expect(h).toContain('print-color-adjust:exact');
  });

  it('solo el equipo, en tres recuadros: Seco, Chocolate y Congelados', () => {
    const h = hoja();
    expect(h).toContain('Ana Pérez');
    expect(h).toContain('Carla Soto');
    expect(h).not.toContain('Prueba');
    expect(h).toContain('<h2>Seco <span>2 personas</span></h2>');
    expect(h).toContain('<h2>Chocolate <span>2 personas</span></h2>');
    expect(h).toContain('<h2>Congelados <span>1 persona</span></h2>');
    expect(h.indexOf('<h2>Seco')).toBeLessThan(h.indexOf('<h2>Chocolate'));
    expect(h.indexOf('<h2>Chocolate')).toBeLessThan(h.indexOf('<h2>Congelados'));
  });

  it('las columnas de la maqueta, con pedidos y SKU, sin puntos, montos ni «Qué mirar»', () => {
    const h = hoja();
    expect(h).toContain('<th>Pedidos</th><th>SKU</th><th>Unidades</th><th>Aporte</th><th>Horas</th><th>Cumple h</th><th>Factor h</th><th>CPH</th>');
    expect(h).toContain('<td>30</td><td>1.400</td><td class="b">4.000</td>');
    for (const no of ['Puntos', 'Bono propuesto', 'Qué mirar', 'Vs. anterior']) expect(h).not.toContain(no);
    expect(h).not.toMatch(/\$\s?\d/);
  });

  it('en Chocolate y en Congelados no van cumple horas ni factor horas', () => {
    const carla = hoja().split('\n').find(l => l.includes('Carla Soto'))!;
    expect(carla).toContain('<td class="c">–</td><td class="c">–</td>');
  });

  it('el aporte y el total se calculan dentro de cada recuadro', () => {
    const h = hoja();
    const eva = h.split('\n').find(l => l.includes('Eva Ruiz'))!, fabio = h.split('\n').find(l => l.includes('Fabio Lara'))!;
    expect(eva).toContain('<td>58,8 %</td>');
    expect(fabio).toContain('<td class="b">1.400</td><td>41,2 %</td><td>8,0</td>');
    expect(h.split('\n').find(l => l.includes('Carla Soto'))).toContain('<td>100,0 %</td>');
    expect(h).toContain('<td class="l">Total</td><td>80</td><td>1.300</td><td>3.400</td><td>100 %</td><td>18,0</td>');
  });

  it('el total de cada bloque: sumas, 100 % y el CPH del bloque', () => {
    const h = hoja();
    expect(h).toContain('<td class="l">Total</td><td>44</td><td>2.200</td><td>5.600</td><td>100 %</td><td>36,0</td>');
    expect(h).toContain('<td>156</td></tr>');
  });

  it('Auditoría en gris (columna T); sin marca, nadie en gris y no se menciona', () => {
    expect(hoja()).toContain('<tr class="aud"><td class="c">2</td><td class="l">Bruno Díaz</td>');
    expect(hoja()).toContain('En gris, equipo de Auditoría.');
    const sin = hoja(MARCAS.map(m => ({ ...m, auditoria: '' })));
    expect(sin).not.toContain('class="aud"');
    expect(sin).not.toContain('En gris');
  });

  it('mientras nadie esté marcado salen todos y lo dice; los nombres van escapados', () => {
    const h = hoja([]);
    expect(h).toContain('salen todos');
    expect(h).toContain('Dana &lt;Prueba&gt;');
    expect(h).not.toContain('<Prueba>');
  });

  it('a mitad de mes dice hasta dónde llegan los datos, y cuándo se pidieron (31/12/2026)', () => {
    expect(periodoImpreso('2026-12-01', '2026-12-31', '2026-12-15', '2026-12-15T13:00:00Z'))
      .toBe('Del 1 al 15 de diciembre de 2026 (mes en curso, datos hasta el 15/12 10:00)');
    expect(periodoImpreso('2027-01-01', '2027-01-31', '2027-01-01', '2027-01-01T13:00:00Z'))
      .toBe('1 de enero de 2027 (mes en curso, datos hasta el 01/01 10:00)');
    expect(hoja(MARCAS, '2026-12-28')).toContain('Del 24 al 28 de diciembre de 2026 (mes en curso, ');
    expect(hoja()).not.toContain('mes en curso');
    expect(hoja()).toContain('Generado el 30/12 18:40<br>Datos de Odoo al 30/12 17:55');
  });

  it('cargado el último día del mes no pasa por el mes cerrado; desde el día siguiente, sí (31/12/2026)', () => {
    const el = (cargadoEn: string) => periodoImpreso('2026-12-01', '2026-12-31', '2026-12-31', cargadoEn);
    expect(el('2026-12-31T13:00:00Z')).toBe('Del 1 al 31 de diciembre de 2026 (datos hasta el 31/12 10:00)');
    // 23:30 del 31 en Chile: en UTC ya es enero.
    expect(el('2027-01-01T02:30:00Z')).toBe('Del 1 al 31 de diciembre de 2026 (datos hasta el 31/12 23:30)');
    expect(el('2027-01-01T12:00:00Z')).toBe('Del 1 al 31 de diciembre de 2026');
    expect(hoja()).toContain('Del 24 al 30 de diciembre de 2026 (datos hasta el 30/12 17:55)');
  });

  it('el período en palabras', () => {
    expect(hoja()).toContain('Del 24 al 30 de diciembre de 2026');
    expect(periodoLargo('2026-12-28', '2027-01-03')).toBe('Del 28 de diciembre de 2026 al 3 de enero de 2027');
    expect(periodoLargo('2027-01-01', '2027-01-31')).toBe('Del 1 al 31 de enero de 2027');
  });
});
