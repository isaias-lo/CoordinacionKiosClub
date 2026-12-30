import { describe, it, expect } from 'vitest';
import { csvVistaPlanilla, csvVistaDetalle, csvCongelados } from '../csvPlanilla';
import type { FilaCongelados } from '../congeladosDelDia';
import { armarPlanilla, type MovimientoPlanilla } from '../armarPlanilla';

const TIENDAS = [{ cod: '38SP2', zona: 'sur' as const }, { cod: '75PUC', zona: 'sur' as const }];

const MOVS: MovimientoPlanilla[] = [
  { cod: '38SP2', seccion: 'Hogar', registros: 63, picker: 'Marcelo Vergara',
    asignadoEn: '2026-11-03 11:00:00', validadoEn: '2026-11-03 13:26:00', estado: 'done' },
  { cod: '38SP2', seccion: 'Hogar', registros: 46, picker: 'Marcelo Vergara',
    asignadoEn: '2026-11-03 14:00:00', validadoEn: null, estado: 'assigned' },
  { cod: '38SP2', seccion: 'Comida', registros: 119, picker: 'Ignacio Poblete',
    asignadoEn: '2026-11-03 11:30:00', validadoEn: '2026-11-03 14:00:00', estado: 'done' },
];

describe('csvVistaPlanilla', () => {
  const csv = csvVistaPlanilla(armarPlanilla(MOVS, TIENDAS), '2026-11-03');
  const lineas = csv.split('\n');

  it('la primera línea son los encabezados', () => {
    expect(lineas[0]).toBe('Fecha,#,Tienda,Zona,Comida,Usuario Comida,Aseo,Usuario Aseo,Hogar,Usuario Hogar,Chocolates,Usuario Chocolates');
  });

  it('una celda con dos movimientos no rompe las columnas', () => {
    // Los dos valores van en UNA celda separados por « / ». No se entrecomillan porque el
    // separador no es una coma: entrecomillar sin necesidad va contra el RFC 4180 y obliga a
    // mantener un segundo camino de escape. Lo que importa es que la línea siga teniendo 12
    // campos, y eso es lo que se mide.
    expect(lineas[1]).toContain('63 / 46');
    expect(lineas[1]).toContain('Marcelo Vergara / Marcelo Vergara');
    // 12 encabezados ⇒ 11 comas fuera de las comillas.
    expect(lineas[1].replace(/"[^"]*"/g, 'X').split(',')).toHaveLength(12);
  });

  it('la tienda sin carga sale con sus celdas vacías', () => {
    expect(lineas[2]).toBe('2026-11-03,2,75PUC,Ruta Sur,,,,,,,,');
  });

  it('la última línea son los totales', () => {
    expect(lineas[lineas.length - 1]).toBe('2026-11-03,,TOTAL,,119,,0,,109,,0,');
  });
});

describe('csvVistaDetalle', () => {
  const csv = csvVistaDetalle(MOVS, '2026-11-03');
  const lineas = csv.split('\n');

  it('la primera línea son los encabezados', () => {
    expect(lineas[0]).toBe('Fecha,Tienda,Seccion,Usuario,Registros,Inicio,Validado,Duracion,Estado,Resto de');
  });

  it('una fila por movimiento, ordenada por hora de inicio', () => {
    expect(lineas).toHaveLength(4);   // encabezado + 3
    expect(lineas[1]).toBe('2026-11-03,38SP2,Hogar,Marcelo Vergara,63,08:00,10:26,2 h 26,done,');
  });

  it('un movimiento sin validar deja la duración en raya y la hora vacía', () => {
    expect(lineas[3]).toBe('2026-11-03,38SP2,Hogar,Marcelo Vergara,46,11:00,,—,assigned,');
  });

  it('un nombre con coma iría entre comillas', () => {
    const uno = csvVistaDetalle(
      [{ ...MOVS[0], picker: 'Vergara, Marcelo' }], '2026-11-03').split('\n')[1];
    expect(uno).toContain('"Vergara, Marcelo"');
  });

  it('un backorder trae la referencia del movimiento del que quedó', () => {
    // En el detalle hay espacio para la referencia entera, que es con lo que se busca el
    // original en Odoo. La columna va al final para no correr las que ya existían.
    const uno = csvVistaDetalle([{
      ...MOVS[1], backorderDe: { ref: '99REC/DT/148618', registros: 4 },
    }], '2026-11-03').split('\n')[1];
    expect(uno.endsWith(',99REC/DT/148618')).toBe(true);
  });
});

describe('csvVistaPlanilla con backorders', () => {
  it('la marca ↳ va pegada al nombre, sin agregar columnas', () => {
    const csv = csvVistaPlanilla(armarPlanilla([
      { ...MOVS[0], backorderDe: { ref: '99REC/DT/148618', registros: 4 } },
    ], TIENDAS), '2026-11-03');
    const linea = csv.split('\n')[1];
    expect(linea).toContain('↳4 Marcelo Vergara');
    // Lo que importa: sigue teniendo 12 campos. Una columna de más correría todo lo que sigue.
    expect(linea.replace(/"[^"]*"/g, 'X').split(',')).toHaveLength(12);
  });

  it('un backorder sin picker queda con la marca sola', () => {
    const csv = csvVistaPlanilla(armarPlanilla([
      { ...MOVS[1], picker: '', backorderDe: { ref: '99REC/DT/148618', registros: 4 } },
    ], TIENDAS), '2026-11-03');
    expect(csv.split('\n')[1]).toContain('↳4 ');
  });
});

describe('csvCongelados', () => {
  const base: FilaCongelados = {
    ref: '99REC/DT/167244', cod: '75PUC', cuenta: 'Movimiento interno', persona: 'Joe Idrovo', elegido: false,
    tanda: 'BATCH/DT/79561', estado: 'done', asignadoEn: '2026-12-29 12:07:07', validadoEn: '2026-12-29 12:12:53',
    minutos: 5, enParalelo: false, registros: 1, unidades: 6, fueraDelCalendario: true,
    origen: 'Abastecimiento Congelados 75PUC 29/12/2026', tipo: null,
  };

  it('una línea por movimiento, con la hora de Chile y las unidades como la hoja', () => {
    const [enc, l1] = csvCongelados([base], '2026-12-29').split('\n');
    expect(enc.split(',')).toHaveLength(15);
    expect(l1).toBe('2026-12-29,75PUC,Joe Idrovo,Movimiento interno,BATCH/DT/79561,99REC/DT/167244,Validado,09:07,09:12,5,,1,6,sí,');
  });

  it('en curso: sin validado, sin minutos y sin unidades, en vez de ceros', () => {
    const l = csvCongelados([{ ...base, estado: 'assigned', validadoEn: null, minutos: null, unidades: null,
      fueraDelCalendario: false }], '2026-12-29').split('\n')[1];
    expect(l).toBe('2026-12-29,75PUC,Joe Idrovo,Movimiento interno,BATCH/DT/79561,99REC/DT/167244,En curso,09:07,,,,1,,,');
  });
});
