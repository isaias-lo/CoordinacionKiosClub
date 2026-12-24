import { describe, it, expect } from 'vitest';
import type { PedidoDeEstadisticas } from '../../picking-types';
import type { RendimientoPicker } from '../rendimiento';
import {
  ARENA, NIEBLA, alinear, colorDeFecha, columnasFaltantes, columnasQueFaltan, fechaHoraDeOdoo, filasDeLaFecha, filasDeMovimientos,
  filasDeResumen, filasReemplazadas, registradoEl, textoAtribucion, textoRespaldoListo, tipoDeOrigen,
} from '../respaldoProductividad';

const CUANDO = '2026-12-16 18:05';
function pedido(p: Partial<PedidoDeEstadisticas> & { pedido: string; origen: string }): PedidoDeEstadisticas {
  return { cod: '42ANP', seccion: 'Comida', cuenta: 'Pickers 12', lineas: 104, unidades: 1310,
           asignadoEn: '2026-12-16 11:13:00', validadoEn: '2026-12-16 12:48:00',
           persona: 'Marcela Ulloa', peso: 1, via: 'registro', ...p };
}

describe('tipoDeOrigen', () => {
  it('lo normal, la apertura, el extra, el agregado y la solicitud', () => {
    expect(tipoDeOrigen('Abastecimiento Comida 42ANP 16/12/2026')).toBe('Abastecimiento');
    expect(tipoDeOrigen('Abastecimiento Apertura Comida 1 65POF 10/12/2026')).toBe('Apertura');
    expect(tipoDeOrigen('Abastecimiento Extra Hogar 41ANA')).toBe('Extra');
    expect(tipoDeOrigen('Abastecimiento Calcetines 06MQH 22/12/2026')).toBe('Agregado');
    expect(tipoDeOrigen('Abastecimiento Cheaf Comida 27MCH 13/12/2026')).toBe('Agregado');
    expect(tipoDeOrigen('Agregado CHEAF ASEO 08RNC 16/12/2026')).toBe('Agregado');
    expect(tipoDeOrigen('Solicitud de tienda 08RNC 16/12/2026')).toBe('Solicitud');
    expect(tipoDeOrigen('')).toBe('Otro');
  });
});

describe('fechaHoraDeOdoo', () => {
  it('una tanda de un día para otro se lee en orden: cada hora con su fecha', () => {
    expect(fechaHoraDeOdoo('2026-12-14 16:42:00')).toBe('2026-12-14 13:42');
    expect(fechaHoraDeOdoo('2026-12-15 12:21:00')).toBe('2026-12-15 09:21');
  });
  it('sin hora, vacío', () => {
    expect(fechaHoraDeOdoo(null)).toBe('');
    expect(fechaHoraDeOdoo('no-es-fecha')).toBe('');
  });
});

describe('registradoEl', () => {
  it('en hora de Chile y en un formato que Sheets lee como fecha y hora', () => {
    // 21:05 UTC del 16/12 son las 18:05 en Chile (verano, UTC−3).
    expect(registradoEl(new Date('2026-12-16T21:05:00Z'))).toBe('2026-12-16 18:05');
  });
});

describe('filasDeMovimientos', () => {
  const pedidos = [
    pedido({ pedido: '99REC/DT/160300', origen: 'Abastecimiento Comida 42ANP 16/12/2026' }),
    pedido({ pedido: '99REC/DT/160350', origen: 'Abastecimiento Chocolates 42ANP 16/12/2026', seccion: 'Chocolates',
             cuenta: 'Pickers 16', persona: 'Christian Flores', lineas: 26, unidades: 260 }),
    pedido({ pedido: '99REC/DT/160410', origen: 'Agregado Chocolates 42ANP 16/12/2026', seccion: null,
             cuenta: 'Pickers 13', persona: 'Valentina Conejera', lineas: 5, unidades: 48,
             asignadoEn: '2026-12-16 15:12:00', validadoEn: '2026-12-16 15:27:00', via: 'anotado',
             anotado: { en: 'picking', hora: '12:10', por: null } }),
    pedido({ pedido: '99REC/DT/160500', origen: 'Abastecimiento Congelados 42ANP 16/12/2026', seccion: 'Congelados',
             cuenta: 'Mario Patiño', persona: 'Joe Idrovo', lineas: 12, unidades: 90, peso: 0.5, via: 'repartido' }),
    pedido({ pedido: '99REC/DT/160500', origen: 'Abastecimiento Congelados 42ANP 16/12/2026', seccion: 'Congelados',
             cuenta: 'Mario Patiño', persona: 'Haisemberg Garmendia', lineas: 12, unidades: 90, peso: 0.5, via: 'repartido' }),
  ];
  const f = filasDeMovimientos(pedidos, '2026-12-16', CUANDO);

  it('cada pedido va a la pestaña de su especialidad', () => {
    expect(f.Chocolates.map(x => x['Movimiento'])).toEqual(['99REC/DT/160350', '99REC/DT/160410']);
    expect(f.Congelados).toHaveLength(2);
  });

  it('un «Agregado Chocolates» va donde lo cuenta Estadísticas: en Chocolates desde el 24/12/2026 (ver especialidad.ts)', () => {
    expect(f.Seco.map(x => x['Movimiento'])).toEqual(['99REC/DT/160300']);
  });

  it('la fila de Seco, columna por columna, con fecha y hora de Chile', () => {
    expect(f.Seco[0]).toEqual({
      'Fecha': '2026-12-16', 'Movimiento': '99REC/DT/160300', 'Tienda': '42ANP', 'Sección': 'Comida',
      'Cuenta': 'Pickers 12', 'Persona': 'Marcela Ulloa', 'Cómo se atribuyó': 'registro de olas',
      'Asignado': '2026-12-16 08:13', 'Validado': '2026-12-16 09:48', 'Registrado el': CUANDO, 'Tipo': 'Abastecimiento',
      'Origen en Odoo': 'Abastecimiento Comida 42ANP 16/12/2026', 'Productos': 104, 'Unidades': 1310,
    });
  });

  it('un agregado sin sección la deja vacía y dice cómo se supo quién fue, como Estadísticas', () => {
    const ag = f.Chocolates.find(x => x['Movimiento'] === '99REC/DT/160410')!;
    expect(ag['Sección']).toBe('');
    expect(ag['Tipo']).toBe('Agregado');
    expect(ag['Cómo se atribuyó']).toBe('anotado en Picking · 12:10');
  });

  it('Congelados lleva el pedido entero y la parte de cada persona', () => {
    const joe = f.Congelados.find(x => x['Persona'] === 'Joe Idrovo')!;
    expect(joe['Parte']).toBe(0.5);
    expect(joe['Productos']).toBe(12);
    expect(joe['Productos de la parte']).toBe(6);
    expect(joe['Unidades de la parte']).toBe(45);
    expect(joe['Cómo se atribuyó']).toBe('repartido ½');
  });

  it('en Seco un reparto ya viene por la parte: sumar la columna no cuenta dos veces', () => {
    const dos = filasDeMovimientos([
      pedido({ pedido: 'X', origen: 'Abastecimiento Hogar 01TPS', persona: 'A', peso: 0.5, via: 'repartido' }),
      pedido({ pedido: 'X', origen: 'Abastecimiento Hogar 01TPS', persona: 'B', peso: 0.5, via: 'repartido' }),
    ], '2026-12-16', CUANDO).Seco;
    expect(dos.reduce((t, x) => t + Number(x['Productos']), 0)).toBe(104);
  });

  it('un apoyo lleva la marca en el nombre', () => {
    const a = filasDeMovimientos([pedido({ pedido: 'Y', origen: 'Abastecimiento Aseo 59EGN', persona: 'Manuel Castillo', apoyo: true })],
                                 '2026-12-16', CUANDO).Seco[0];
    expect(a['Persona']).toBe('Manuel Castillo (Apoyo)');
  });

  it('ordena por hora de validación', () => {
    const o = filasDeMovimientos([
      pedido({ pedido: 'B', origen: 'Abastecimiento Aseo 1', validadoEn: '2026-12-16 14:00:00' }),
      pedido({ pedido: 'A', origen: 'Abastecimiento Aseo 2', validadoEn: '2026-12-16 12:00:00' }),
    ], '2026-12-16', CUANDO).Seco;
    expect(o.map(x => x['Movimiento'])).toEqual(['A', 'B']);
  });
});

describe('filasDeResumen', () => {
  const fila = (p: Partial<RendimientoPicker>): RendimientoPicker => ({
    name: 'Valentina Conejera', ops: 9, totalMinutes: 135, avgMinutesPerOp: 15, units: 900, lineCount: 120,
    avgSecondsPerLine: 67.4, cph: 400.2, opsMedidas: 9, tandas: 8, tandasSolapadas: 0, totalMinutesSumados: 140,
    cuentas: ['Pickers 13'], lph: 53.33, atribucion: { anotado: 7, registro: 2 }, ...p,
  });
  const r = filasDeResumen({ chocolates: [fila({})], congelados: [fila({ name: 'Joe Idrovo', cuentas: ['Mario Patiño'], ops: 4.5 })] },
                           '2026-12-16', CUANDO);

  it('una fila por persona y especialidad, con la especialidad en palabras', () => {
    expect(r.map(x => [x['Persona'], x['Especialidad']])).toEqual([
      ['Valentina Conejera', 'Chocolates'], ['Joe Idrovo', 'Congelados'],
    ]);
  });

  it('horas en horas, segundos por producto como número y ritmos redondeados', () => {
    expect(r[0]['Horas reales']).toBe(2.25);
    expect(r[0]['Seg / producto']).toBe(67);
    expect(r[0]['Productos / h']).toBe(53.3);
    expect(r[0]['Unidades / h']).toBe(400);
    expect(r[1]['Movimientos']).toBe(4.5);
  });

  it('cómo se atribuyó, con las mismas palabras que Estadísticas', () => {
    expect(r[0]['Cómo se atribuyó']).toBe('anotado 7 · registro 2');
    expect(textoAtribucion(undefined)).toBe('');
  });
});

describe('alinear y columnasQueFaltan', () => {
  it('escribe por el NOMBRE del encabezado, sin importar el orden ni los acentos', () => {
    expect(alinear(['Persona', 'FECHA', 'Seccion', 'Otra'], { 'Fecha': '2026-12-16', 'Sección': 'Aseo', 'Persona': 'X' }))
      .toEqual(['X', '2026-12-16', 'Aseo', '']);
  });

  it('dice qué columnas de la app no están en la hoja', () => {
    expect(columnasQueFaltan(['Fecha'], [{ 'Fecha': 'a', 'Tipo': 'b' }])).toEqual(['Tipo']);
  });
});

describe('filasDeLaFecha', () => {
  // 46372 es el serial de Sheets del 16/12/2026.
  it('encuentra los tramos del día, como serial o como texto, y los da del último al primero', () => {
    const col = ['Fecha', 46371, 46372, 46372, '2026-12-17', '16/12/2026', 46372.5, 46373];
    expect(filasDeLaFecha(col, '2026-12-16')).toEqual([{ desde: 5, hasta: 7 }, { desde: 2, hasta: 4 }]);
  });

  it('el encabezado nunca entra, y un día que no está no borra nada', () => {
    expect(filasDeLaFecha(['2026-12-16'], '2026-12-16')).toEqual([]);
    expect(filasDeLaFecha(['Fecha', 46371], '2026-12-16')).toEqual([]);
  });
});

describe('colorDeFecha', () => {
  it('alterna Niebla y Arena de un día al siguiente', () => {
    expect(new Set([colorDeFecha('2026-12-16'), colorDeFecha('2026-12-17')])).toEqual(new Set([NIEBLA, ARENA]));
    expect(colorDeFecha('2026-12-16')).toBe(colorDeFecha('2026-12-18'));
  });
});

describe('lo que se dice al terminar', () => {
  const e = {
    'Seco': { escritas: 88, reemplazadas: 88, faltan: [] },
    'Chocolates': { escritas: 31, reemplazadas: 0, faltan: ['Tipo'] },
    'Congelados': { escritas: 0, reemplazadas: 0, faltan: [] },
    'Resumen diario': { escritas: 25, reemplazadas: 25, faltan: ['Tipo'] },
  };

  it('cuántos movimientos por pestaña y cuántas filas en el resumen', () => {
    expect(textoRespaldoListo(e)).toBe('119 movimientos (Seco 88 · Chocolates 31) y 25 filas en el resumen por persona');
    expect(textoRespaldoListo({ 'Seco': { escritas: 1, reemplazadas: 0, faltan: [] } }))
      .toBe('1 movimiento (Seco 1) y 0 filas en el resumen por persona');
  });

  it('cuántas filas del día ya estaban y se reemplazaron', () => {
    expect(filasReemplazadas(e)).toBe(113);
  });

  it('qué columnas faltan en la hoja, sin repetir', () => {
    expect(columnasFaltantes(e)).toEqual(['Tipo']);
  });
});

describe('tipoDeOrigen: las «Urgencia» (19/12/2026)', () => {
  it('el respaldo dice que fue una urgencia', () => {
    expect(tipoDeOrigen('Urgencia Comida - 20CTC 19/12/2026')).toBe('Urgencia');
    expect(tipoDeOrigen('Abastecimiento Comida 20CTC 18/12/2026')).toBe('Abastecimiento');
  });
});
