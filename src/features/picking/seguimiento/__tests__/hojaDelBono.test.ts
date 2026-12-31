import { describe, it, expect } from 'vitest';
import { controlDelPeriodo, diasDeLaHoja, diasSinUnidadesHoja, marcasDeLaHoja, periodoDeLaHoja } from '../hojaDelBono';

// Sheets con UNFORMATTED_VALUE: las fechas llegan como número de serie (46380 = 24/12/2026).
const S = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000) + 25569;

describe('periodoDeLaHoja y marcas', () => {
  it('lee B1 y D1 de «Bono», en serial o en texto', () => {
    expect(periodoDeLaHoja(['Desde', S('2026-12-24'), 'Hasta', S('2026-12-31')]))
      .toEqual({ desde: '2026-12-24', hasta: '2026-12-31' });
    expect(periodoDeLaHoja(['Desde', '01/01/2027', 'Hasta', '31/01/2027'])).toEqual({ desde: '2027-01-01', hasta: '2027-01-31' });
    expect(periodoDeLaHoja([])).toBeNull();
  });

  it('las marcas de P a S, sin las filas vacías', () => {
    expect(marcasDeLaHoja([['Joe Idrovo', 'Sí', 'Sí', ''], ['', '', '', ''], ['Haisemberg Garmendia', 'Sí', '', 'Congelados- Chocolate']]))
      .toEqual([
        { persona: 'Joe Idrovo', indefinido: 'Sí', terminaMes: 'Sí', bloque: '', auditoria: '' },
        { persona: 'Haisemberg Garmendia', indefinido: 'Sí', terminaMes: '', bloque: 'Congelados- Chocolate', auditoria: '' },
      ]);
  });
});

describe('diasDeLaHoja', () => {
  it('fecha, feriado, especial, hora de salida y vale', () => {
    expect(diasDeLaHoja([
      [S('2026-12-24'), 'jueves', '', 'Sí', 'Nochebuena', '13:12', '14:00', 6, 8.5, 0.71],
      [S('2026-12-25'), 'viernes', 'Sí', '', 'Navidad', '', '', '', 7, 0],
      ['', '', '', '', '', '', '', '', '', ''],
      [S('2026-12-31'), 'jueves', '', 'Sí', 'Fin de año', '', '', '', 8.5, 1],
    ])).toEqual([
      { fecha: '2026-12-24', feriado: false, especial: true, salida: '14:00', vale: 0.71 },
      { fecha: '2026-12-25', feriado: true, especial: false, salida: '', vale: 0 },
      { fecha: '2026-12-31', feriado: false, especial: true, salida: '', vale: 1 },
    ]);
  });
});

describe('controlDelPeriodo', () => {
  const ENC = ['Fecha', 'Copiado', 'Mov. en Odoo', 'En el respaldo', 'Persona segura', 'Repartidos', 'Por dueño',
    'Cuenta con 2 personas', 'Fuera de la hoja del bono', 'No validadas a tiempo', 'Estado', 'Detalle'];

  it('las filas del período, por nombre de columna, la última de cada día', () => {
    const r = controlDelPeriodo([
      ENC,
      [S('2026-12-23'), '23/12 22:00', 150, 150, '95%', 0, 0, 0, 0, 0, 'Cerrado', ''],
      [S('2026-12-28'), '28/12 15:23', 174, 174, '87%', 0, 21, 1, 0, 0, 'Revisar', 'Por dueño: 21 movimientos'],
      [S('2026-12-28'), '28/12 23:15', 180, 178, '99%', 0, 0, 1, 0, 0, 'Revisar', 'Cuenta con 2 personas: …'],
    ], '2026-12-24', '2026-12-31');
    expect(r).toEqual([{ fecha: '2026-12-28', movOdoo: 180, enRespaldo: 178, porDueno: 0, cuentaCon2: 1,
      estado: 'Revisar', detalle: 'Cuenta con 2 personas: …' }]);
  });

  it('con las columnas en otro orden, igual: se buscan por nombre', () => {
    const r = controlDelPeriodo([['Estado', 'Fecha', 'Por dueño'], ['Revisar', '28/12/2026', 21]], '2026-12-24', '2026-12-31');
    expect(r[0]).toMatchObject({ fecha: '2026-12-28', porDueno: 21, movOdoo: null });
  });
});

describe('diasSinUnidadesHoja', () => {
  it('los días con horas y ninguna «Unidades hoja»: del 17 al 23/12 se copiaron antes de la columna', () => {
    const ENC = ['Fecha', 'Persona', 'Área', 'Horas reales', 'Unidades hoja'];
    expect(diasSinUnidadesHoja([
      ENC,
      [S('2026-12-22'), 'Joe Idrovo', 'Congelados', 7.2, ''],
      [S('2026-12-22'), 'Cristobal Labra', 'Seco', 8.1, ''],
      [S('2026-12-24'), 'Joe Idrovo', 'Congelados', 5.1, 980],
      [S('2026-12-26'), 'Nadie', 'Seco', 0, ''],
    ], '2026-12-01', '2026-12-31')).toEqual(['2026-12-22']);
  });

  it('sin la columna «Unidades hoja», todos los días con horas', () => {
    expect(diasSinUnidadesHoja([['Fecha', 'Horas reales'], ['17/12/2026', 3]], '2026-12-01', '2026-12-31')).toEqual(['2026-12-17']);
  });
});

describe('la columna T: Auditoría (31/12/2026)', () => {
  it('se lee con las demás marcas', () => {
    expect(marcasDeLaHoja([['Karla Solar', 'Sí', 'Sí', '', 'Sí']])[0].auditoria).toBe('Sí');
  });
});
