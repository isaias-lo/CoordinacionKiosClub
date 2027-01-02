import { describe, it, expect } from 'vitest';
import type { PedidoDeEstadisticas } from '../../picking-types';
import type { RendimientoPicker } from '../rendimiento';
import {
  ARENA, COLUMNAS, NIEBLA, alinear, armarRespaldo, claveDePersona, coloresPorBloque, columnasFaltantes, columnasQueFaltan,
  diasDelCierre, encabezadosAlDia, fechaHoraDeOdoo, filaDeControl, filasDeLaFecha, filasDeMovimientos, filasDeNoValidadas,
  filasDeResumen, filasReemplazadas, juntarPestanas, registradoEl, textoAtribucion, textoRespaldoListo, tipoDeOrigen,
  tramosDeLasFechas, bloqueEscrito, bloqueIntacto, tramosAReemplazar, leerDatosDelDia, corregidasAMano,
} from '../respaldoProductividad';
import type { TandaNoValidada } from '../noValidadasATiempo';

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
      'Origen en Odoo': 'Abastecimiento Comida 42ANP 16/12/2026',
      // Planilla nueva (26/12/2026): «SKU», las unidades de Odoo dichas, la parte y las de la hoja.
      // Sin `conPacks` las de la hoja quedan vacías: nunca un cero que parezca medido.
      'Parte': 1, 'SKU': 104, 'Unidades Odoo': 1310, 'Unidades hoja': '',
    });
  });

  it('con las unidades como la hoja, van al lado de las de Odoo, por la parte', () => {
    const s = filasDeMovimientos([pedido({ pedido: 'Z', origen: 'Abastecimiento Comida 42ANP', unidadesHoja: 412, peso: 0.5 })],
                                 '2026-12-16', CUANDO).Seco[0];
    expect([s['Parte'], s['SKU'], s['Unidades Odoo'], s['Unidades hoja']]).toEqual([0.5, 52, 655, 206]);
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
    expect(joe['SKU']).toBe(12);
    expect(joe['SKU de la parte']).toBe(6);
    expect(joe['Unidades Odoo de la parte']).toBe(45);
    expect(joe['Cómo se atribuyó']).toBe('repartido ½');
  });

  it('en Seco un reparto ya viene por la parte: sumar la columna no cuenta dos veces', () => {
    const dos = filasDeMovimientos([
      pedido({ pedido: 'X', origen: 'Abastecimiento Hogar 01TPS', persona: 'A', peso: 0.5, via: 'repartido' }),
      pedido({ pedido: 'X', origen: 'Abastecimiento Hogar 01TPS', persona: 'B', peso: 0.5, via: 'repartido' }),
    ], '2026-12-16', CUANDO).Seco;
    expect(dos.reduce((t, x) => t + Number(x['SKU']), 0)).toBe(104);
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

  it('una fila por persona y especialidad, con el área en palabras', () => {
    expect(r.map(x => [x['Persona'], x['Área']])).toEqual([
      ['Valentina Conejera', 'Chocolates'], ['Joe Idrovo', 'Congelados'],
    ]);
  });

  it('horas en horas, segundos por SKU como número y ritmos redondeados', () => {
    expect(r[0]['Horas reales']).toBe(2.25);
    expect(r[0]['Seg / SKU']).toBe(67);
    expect(r[0]['SKU / h']).toBe(53.3);
    expect(r[0]['Unidades Odoo / h']).toBe(400);
    expect(r[1]['Movimientos']).toBe(4.5);
  });

  it('las unidades como la hoja y su ritmo, como el CPH del bono; sin ellas, vacío', () => {
    const [con] = filasDeResumen({ seco: [fila({ unidadesHoja: 450 })] }, '2026-12-16', CUANDO);
    expect([con['Unidades hoja'], con['Unidades hoja / h']]).toEqual([450, 200]);
    expect([r[0]['Unidades hoja'], r[0]['Unidades hoja / h']]).toEqual(['', '']);
  });

  it('cuántas tandas no validó a tiempo, y la clave con que «Todo» la junta', () => {
    const [x] = filasDeResumen({ seco: [fila({ name: 'Josué Suazo', apoyo: true, noValidadasATiempo: 2 })] }, '2026-12-16', CUANDO);
    expect([x['Persona'], x['No validadas a tiempo'], x['Clave']]).toEqual(['Josué Suazo (Apoyo)', 2, 'josue suazo']);
    expect(r[0]['No validadas a tiempo']).toBe(0);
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

describe('coloresPorBloque: cada día registrado toma el color siguiente', () => {
  // 46373, 46377 y 46378 son los seriales de Sheets del 17, el 21 y el 22/12/2026.
  it('el 17 y el 21 de Congelados ya no salen iguales aunque falten el 18, 19 y 20', () => {
    expect(coloresPorBloque(['Fecha', 46373, 46373, 46377, 46377, 46378])).toEqual([
      { desde: 1, hasta: 3, color: NIEBLA }, { desde: 3, hasta: 5, color: ARENA }, { desde: 5, hasta: 6, color: NIEBLA },
    ]);
  });

  it('una fecha escrita como texto es el mismo día que su serial', () => {
    expect(coloresPorBloque(['Fecha', 46377, '2026-12-21', '21/12/2026', 46378])).toEqual([
      { desde: 1, hasta: 4, color: NIEBLA }, { desde: 4, hasta: 5, color: ARENA },
    ]);
  });

  it('una fila sin fecha no se pinta ni cambia el color que sigue', () => {
    expect(coloresPorBloque(['Fecha', 46377, '', 46378, null, 46379])).toEqual([
      { desde: 1, hasta: 2, color: NIEBLA }, { desde: 3, hasta: 4, color: ARENA }, { desde: 5, hasta: 6, color: NIEBLA },
    ]);
  });

  it('el mismo día en dos lugares son dos bloques, cada uno con su turno', () => {
    expect(coloresPorBloque(['Fecha', 46377, 46378, 46377]).map(b => b.color)).toEqual([NIEBLA, ARENA, NIEBLA]);
  });

  it('el encabezado no se pinta, y sin filas no hay nada que pintar', () => {
    expect(coloresPorBloque(['Fecha'])).toEqual([]);
    expect(coloresPorBloque([])).toEqual([]);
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

// ── La planilla nueva (aprobada el 26/12/2026) ────────────────────────────────────────────────

describe('encabezadosAlDia, con los encabezados reales de la hoja al 26/12/2026', () => {
  const SECO_HOY = ['Fecha', 'Movimiento', 'Tienda', 'Sección', 'Cuenta', 'Persona', 'Cómo se atribuyó', 'Asignado',
    'Validado', 'Productos', 'Unidades', 'Registrado el', 'Tipo', 'Origen en Odoo'];
  const CONGELADOS_HOY = ['Fecha', 'Movimiento', 'Tienda', 'Sección', 'Cuenta', 'Persona', 'Cómo se atribuyó', 'Parte',
    'Asignado', 'Validado', 'Productos', 'Unidades', 'Productos de la parte', 'Unidades de la parte', 'Registrado el',
    'Tipo', 'Origen en Odoo'];
  const RESUMEN_HOY = ['Fecha', 'Persona', 'Especialidad', 'Cuenta', 'Movimientos', 'Productos', 'Unidades',
    'Horas reales', 'Productos / h', 'Seg / producto', 'Unidades / h', 'Cómo se atribuyó', 'Registrado el'];

  it('Seco: «SKU» y «Unidades Odoo» en su lugar, y al final lo que falta', () => {
    expect(encabezadosAlDia(SECO_HOY, 'Seco')).toEqual({ cambio: true, encabezados: [
      'Fecha', 'Movimiento', 'Tienda', 'Sección', 'Cuenta', 'Persona', 'Cómo se atribuyó', 'Asignado', 'Validado',
      'SKU', 'Unidades Odoo', 'Registrado el', 'Tipo', 'Origen en Odoo', 'Parte', 'Unidades hoja',
    ] });
  });

  it('Congelados: las cuatro columnas de la parte con su nombre nuevo, y las de la hoja al final', () => {
    expect(encabezadosAlDia(CONGELADOS_HOY, 'Congelados').encabezados).toEqual([
      'Fecha', 'Movimiento', 'Tienda', 'Sección', 'Cuenta', 'Persona', 'Cómo se atribuyó', 'Parte', 'Asignado', 'Validado',
      'SKU', 'Unidades Odoo', 'SKU de la parte', 'Unidades Odoo de la parte', 'Registrado el', 'Tipo', 'Origen en Odoo',
      'Unidades hoja', 'Unidades hoja de la parte',
    ]);
  });

  it('Resumen diario: el área, los ritmos con SKU, y al final las unidades de la hoja, las no validadas y la clave', () => {
    expect(encabezadosAlDia(RESUMEN_HOY, 'Resumen diario').encabezados).toEqual([
      'Fecha', 'Persona', 'Área', 'Cuenta', 'Movimientos', 'SKU', 'Unidades Odoo', 'Horas reales', 'SKU / h',
      'Seg / SKU', 'Unidades Odoo / h', 'Cómo se atribuyó', 'Registrado el',
      'Unidades hoja', 'Unidades hoja / h', 'No validadas a tiempo', 'Clave',
    ]);
  });

  it('la segunda vez no cambia nada: no se reescribe la fila 1 cada noche', () => {
    const una = encabezadosAlDia(SECO_HOY, 'Seco').encabezados;
    expect(encabezadosAlDia(una, 'Seco')).toEqual({ encabezados: una, cambio: false });
  });

  it('una pestaña nueva nace con todas sus columnas', () => {
    expect(encabezadosAlDia([], 'Control')).toEqual({ encabezados: [...COLUMNAS['Control']], cambio: true });
  });

  it('si alguien ya escribió el nombre nuevo, el viejo se deja: dos columnas iguales no se sabrían escribir', () => {
    expect(encabezadosAlDia(['Fecha', 'Productos', 'SKU'], 'Seco').encabezados.slice(0, 3)).toEqual(['Fecha', 'Productos', 'SKU']);
  });
});

describe('claveDePersona', () => {
  it('sin tildes, mayúsculas, espacios de más ni «(Apoyo)»', () => {
    expect(['Josué Suazo', 'Josue Suazo', '  JOSUÉ  suazo (Apoyo) '].map(claveDePersona)).toEqual(['josue suazo', 'josue suazo', 'josue suazo']);
  });
});

// Las dos tandas reales de diciembre de la lista del mockup.
const tandaPickers2: TandaNoValidada = {
  tanda: 'BATCH/DT/76712', cuentas: ['Pickers 2'], personas: ['Pickers 2'], especialidad: 'seco', tiendas: [],
  asignada: '2026-12-14T16:42:00.000Z', validada: '2026-12-15T12:21:00.000Z', minutos: 1179, cruzaDia: true, sku: 8, unidades: 96,
};

describe('filasDeNoValidadas', () => {
  it('una fila por tanda, con la fecha en que se validó y las dos horas de Chile', () => {
    expect(filasDeNoValidadas([tandaPickers2], '2026-12-15', CUANDO)).toEqual([{
      'Fecha': '2026-12-15', 'Tanda': 'BATCH/DT/76712', 'Persona': 'Pickers 2', 'Cuenta': 'Pickers 2', 'Área': 'Seco',
      'Tienda': '', 'Asignada': '2026-12-14 13:42', 'Validada': '2026-12-15 09:21', 'Horas abierta': 19.65,
      'De un día a otro': 'Sí', 'SKU': 8, 'Unidades Odoo': 96, 'Registrado el': CUANDO,
    }]);
  });
});

describe('filaDeControl', () => {
  const seguros = [
    pedido({ pedido: 'A', origen: 'Abastecimiento Comida 42ANP', via: 'registro', persona: 'Marcela Ulloa' }),
    pedido({ pedido: 'B', origen: 'Abastecimiento Aseo 42ANP', via: 'anotado', persona: 'Marcela Ulloa' }),
  ];
  const base = { total: 2, noValidadas: 0, nombresBono: ['Marcela Ulloa'], cierre: false };

  it('un día limpio: todo seguro, nada que revisar; «Abierto» mientras se sigue copiando', () => {
    const c = filaDeControl('2026-12-24', CUANDO, { ...base, pedidos: seguros });
    expect(c).toEqual({
      'Fecha': '2026-12-24', 'Copiado': CUANDO, 'Mov. en Odoo': 2, 'En el respaldo': 2, 'Persona segura': '100%',
      'Repartidos': 0, 'Por dueño': 0, 'Cuenta con 2 personas': 0, 'Fuera de la hoja del bono': 0,
      'No validadas a tiempo': 0, 'Estado': 'Abierto', 'Detalle': '',
    });
    expect(filaDeControl('2026-12-24', CUANDO, { ...base, pedidos: seguros, cierre: true })['Estado']).toBe('Cerrado');
  });

  it('lo dudoso se marca «Revisar» y el detalle dice quiénes', () => {
    // Como el 17/12: Congelados repartido en una cuenta con dos personas y otro movimiento al dueño.
    const c = filaDeControl('2026-12-17', CUANDO, { ...base, total: 3, cierre: true, pedidos: [
      pedido({ pedido: 'C', origen: 'Abastecimiento Congelados 42ANP', cuenta: 'Mario Patiño', persona: 'Joe Idrovo', peso: 0.5, via: 'repartido' }),
      pedido({ pedido: 'C', origen: 'Abastecimiento Congelados 42ANP', cuenta: 'Mario Patiño', persona: 'Haisemberg Garmendia', peso: 0.5, via: 'repartido' }),
      pedido({ pedido: 'D', origen: 'Abastecimiento Comida 42ANP', via: 'cuenta', persona: 'Marcela Ulloa' }),
    ] });
    expect([c['Persona segura'], c['Repartidos'], c['Por dueño'], c['Cuenta con 2 personas'], c['Estado']])
      .toEqual(['0%', 1, 1, 1, 'Revisar']);
    expect(c['Detalle']).toBe('Por dueño: 1 movimiento · Cuenta con 2 personas: Mario Patiño (Haisemberg Garmendia, Joe Idrovo) · '
      + 'Fuera de la hoja del bono: Haisemberg Garmendia, Joe Idrovo');
  });

  it('compara con el nombre de olas, no con el de la app (15 de 30 difieren)', () => {
    const p = [pedido({ pedido: 'E', origen: 'Abastecimiento Hogar 01TPS', persona: 'Cristóbal Labra', via: 'registro' })];
    const sin = filaDeControl('2026-12-24', CUANDO, { ...base, pedidos: p, nombresBono: ['Cristobal Labra Soto'] });
    const con = filaDeControl('2026-12-24', CUANDO, { ...base, pedidos: p, nombresBono: ['Cristobal Labra Soto'],
                                                     nombreOlas: () => 'Cristobal Labra Soto' });
    expect([sin['Fuera de la hoja del bono'], con['Fuera de la hoja del bono']]).toEqual([1, 0]);
  });

  it('los apoyos no van en el bono: no tener fila no es un aviso', () => {
    const p = [pedido({ pedido: 'F', origen: 'Abastecimiento Aseo 59EGN', persona: 'Manuel Castillo', apoyo: true })];
    expect(filaDeControl('2026-12-24', CUANDO, { ...base, pedidos: p })['Fuera de la hoja del bono']).toBe(0);
  });

  it('sin la hoja del bono dice «·»: no se supo, no es un cero', () => {
    expect(filaDeControl('2026-12-24', CUANDO, { ...base, pedidos: seguros, nombresBono: null })['Fuera de la hoja del bono']).toBe('·');
  });
});

describe('armarRespaldo y juntarPestanas', () => {
  const dia = (fecha: string) => armarRespaldo(fecha, {
    pedidos: [pedido({ pedido: `X-${fecha}`, origen: 'Abastecimiento Comida 42ANP' })],
    porEspecialidad: {}, noValidadasATiempo: [tandaPickers2], total: 1,
  }, CUANDO, { nombresBono: null, cierre: false });

  it('arma las seis pestañas de un día, con una fila de Control', () => {
    const r = dia('2026-12-24');
    expect(Object.keys(r)).toEqual(['Seco', 'Chocolates', 'Congelados', 'Resumen diario', 'No validadas a tiempo', 'Control']);
    expect([r['Seco'].length, r['No validadas a tiempo'].length, r['Control'].length]).toEqual([1, 1, 1]);
    expect(r['Control'][0]['No validadas a tiempo']).toBe(1);
  });

  it('junta varios días pestaña por pestaña, en orden', () => {
    const j = juntarPestanas([dia('2026-12-24'), dia('2026-12-25')]);
    expect(j['Seco'].map(f => f['Fecha'])).toEqual(['2026-12-24', '2026-12-25']);
    expect(j['Control']).toHaveLength(2);
  });
});

describe('diasDelCierre', () => {
  it('hoy y los dos anteriores, del más viejo al más nuevo, cruzando mes y año', () => {
    expect(diasDelCierre('2026-12-26')).toEqual(['2026-12-24', '2026-12-25', '2026-12-26']);
    expect(diasDelCierre('2027-01-01')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });
});

describe('tramosDeLasFechas', () => {
  // 46378 y 46379 son los seriales de Sheets del 22 y el 23/12/2026.
  it('borra los tramos de varios días del último al primero, sin que uno corra al otro', () => {
    const col = ['Fecha', 46377, 46378, 46378, 46379, 46379, 46380];
    expect(tramosDeLasFechas(col, ['2026-12-22', '2026-12-23'])).toEqual([{ desde: 4, hasta: 6 }, { desde: 2, hasta: 4 }]);
  });
});

describe('bloqueEscrito', () => {
  it('lo que dice `values.append` que escribió, como índices de fila (0 es el encabezado)', () => {
    expect(bloqueEscrito("'Seco'!A412:Q430")).toEqual({ desde: 411, hasta: 430 });
    expect(bloqueEscrito("'Resumen diario'!A2:M3")).toEqual({ desde: 1, hasta: 3 });
  });
  it('una sola fila, y sin comillas', () => {
    expect(bloqueEscrito('Seco!A5:Q5')).toEqual({ desde: 4, hasta: 5 });
    expect(bloqueEscrito('Seco!A5')).toEqual({ desde: 4, hasta: 5 });
  });
  it('si no se entiende, o dice el encabezado, no hay bloque: entonces no se borra nada', () => {
    expect(bloqueEscrito(undefined)).toBeNull();
    expect(bloqueEscrito('')).toBeNull();
    expect(bloqueEscrito("'Seco'!A1:Q1")).toBeNull();
    expect(bloqueEscrito("'Seco'!A9:Q4")).toBeNull();
  });
});

describe('tramosAReemplazar', () => {
  // 46373 es el 17/12/2026, 46374 el 18/12 y 46376 el 20/12.
  it('re-copiar el 17/12: borra las filas viejas del día y no las recién escritas al final', () => {
    const col = ['Fecha', 46372, 46373, 46373, 46373, 46374, 46376, 46373, 46373];
    expect(tramosAReemplazar(col, ['2026-12-17'], { desde: 7, hasta: 9 })).toEqual([{ desde: 2, hasta: 5 }]);
  });
  it('si el día era el último de la hoja, lo viejo queda pegado a lo nuevo y se corta justo antes', () => {
    const col = ['Fecha', 46372, 46373, 46373, 46373, 46373];
    expect(tramosAReemplazar(col, ['2026-12-17'], { desde: 4, hasta: 6 })).toEqual([{ desde: 2, hasta: 4 }]);
  });
  it('si no se escribió nada (el día no tiene filas en esa pestaña), se borra todo lo del día', () => {
    const col = ['Fecha', 46372, 46373, 46373, 46374];
    expect(tramosAReemplazar(col, ['2026-12-17'], null)).toEqual([{ desde: 2, hasta: 4 }]);
  });
  it('el cierre de tres días: borra lo viejo de los tres, del último tramo al primero', () => {
    const col = ['Fecha', 46378, 46379, 46379, 46380, 46378, 46379, 46380];
    expect(tramosAReemplazar(col, ['2026-12-22', '2026-12-23', '2026-12-24'], { desde: 5, hasta: 8 }))
      .toEqual([{ desde: 4, hasta: 5 }, { desde: 2, hasta: 4 }, { desde: 1, hasta: 2 }]);
  });
  it('lo de otros días no se toca', () => {
    const col = ['Fecha', 46372, 46374, 46373];
    expect(tramosAReemplazar(col, ['2026-12-17'], { desde: 3, hasta: 4 })).toEqual([]);
  });
});

describe('bloqueIntacto', () => {
  it('lo recién escrito sigue en su lugar: se puede borrar lo viejo', () => {
    const col = ['Fecha', 46372, 46373, 46373, 46374, 46373, 46373];
    expect(bloqueIntacto(col, ['2026-12-17'], { desde: 5, hasta: 7 })).toBe(true);
  });
  it('el cierre: un bloque con tres días seguidos también está intacto', () => {
    const col = ['Fecha', 46377, 46378, 46379, 46380];
    expect(bloqueIntacto(col, ['2026-12-22', '2026-12-23', '2026-12-24'], { desde: 2, hasta: 5 })).toBe(true);
  });
  it('otra copia borró filas de arriba entre medio: el bloque se corrió y pasa del final', () => {
    // Se escribió en las filas 5 y 6; otra copia borró 2 de arriba y ahora la columna tiene 5.
    const col = ['Fecha', 46372, 46374, 46373, 46373];
    expect(bloqueIntacto(col, ['2026-12-17'], { desde: 5, hasta: 7 })).toBe(false);
  });
  it('en el lugar del bloque hay una fila de otro día: no se borra nada', () => {
    const col = ['Fecha', 46372, 46373, 46374, 46373];
    expect(bloqueIntacto(col, ['2026-12-17'], { desde: 2, hasta: 4 })).toBe(false);
  });
});

describe('leerDatosDelDia', () => {
  it('la respuesta de Estadísticas, con lo que falte en vacío', () => {
    expect(leerDatosDelDia(true, 200, { pedidos: [{ id: 1 }], porEspecialidad: { seco: [] }, total: 209 }))
      .toEqual({ pedidos: [{ id: 1 }], porEspecialidad: { seco: [] }, noValidadasATiempo: [], total: 209 });
  });
  it('un día sin movimientos no es un error: viene sin pedidos y decide quien llama', () => {
    expect(leerDatosDelDia(true, 200, { pedidos: [] })).toMatchObject({ pedidos: [], total: null });
  });
  it('Odoo apagado responde 200 con un error: es un error', () => {
    expect(leerDatosDelDia(true, 200, { error: 'Odoo está desactivado por el administrador', disabled: true }))
      .toEqual({ error: 'Odoo está desactivado por el administrador' });
  });
  it('sin sesión, o sin respuesta legible, dice qué pasó', () => {
    expect(leerDatosDelDia(false, 401, { error: 'No autorizado' })).toEqual({ error: 'No autorizado' });
    expect(leerDatosDelDia(false, 502, null)).toEqual({ error: 'Estadísticas respondió 502' });
  });

  // Hasta el 31/12/2026 estos avisos se perdían: el día se copiaba igual, con todo puesto al dueño de cada cuenta, y
  // decía «✓ Copiado».
  const completo = { pedidos: [{ id: 1 }], porEspecialidad: {}, total: 1, registroOlas: true, anotado: true, nombres: true,
    conPacks: true, unidadesDudosas: false, horasDeTanda: true, truncado: false };
  it('un día con todas sus lecturas se copia', () => {
    expect(leerDatosDelDia(true, 200, completo)).not.toHaveProperty('error');
  });
  it.each([
    [{ registroOlas: false }, 'el registro de olas'],
    [{ anotado: false }, 'lo anotado en Picking y en la Planilla'],
    [{ nombres: false }, 'la lista de nombres'],
    [{ duenos: false }, 'de quién es cada cuenta'],
    [{ conPacks: false }, 'las unidades como la hoja'],
    [{ unidadesDudosas: true }, 'las unidades de Odoo'],
    [{ horasDeTanda: false }, 'la hora en que se creó cada tanda'],
    [{ truncado: true }, 'todos los movimientos'],
  ])('si falta una lectura no se copia, y dice cuál: %o', (falla, texto) => {
    expect(leerDatosDelDia(true, 200, { ...completo, ...falla })).toEqual({ error: `no se pudo leer ${texto}` });
  });
  it('si faltan dos, nombra las dos', () => {
    expect(leerDatosDelDia(true, 200, { ...completo, registroOlas: false, nombres: false }))
      .toEqual({ error: 'no se pudo leer el registro de olas ni la lista de nombres' });
  });
});

describe('corregidasAMano', () => {
  const fechas = ['Fecha', 46376, 46377, 46377, 46378, '21/12/2026'];
  const como = ['Cómo se atribuyó', 'registro de olas', 'corrección del coordinador 30/12', 'registro de olas', 'repartido ½', 'Corregido a mano'];
  it('cuenta las del día, con la fecha como número o como texto', () => {
    expect([...corregidasAMano(fechas, como, ['2026-12-21'])]).toEqual([['2026-12-21', 2]]);
  });
  it('un día sin correcciones no sale', () => {
    expect(corregidasAMano(fechas, como, ['2026-12-20', '2026-12-22']).size).toBe(0);
  });
});
