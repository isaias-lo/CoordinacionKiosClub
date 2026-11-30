import { describe, it, expect } from 'vitest';
import {
  agruparPorDia, diasPendientes, detallePendiente, movimientosDelAviso, ventanaAviso, DIAS_AVISO,
  UMBRAL_LLENO,
  type DiaConTrabajo, type DiaEnHoja,
} from '../diasPendientes';

const HOY = '2026-11-16';
const trabajo = (fecha: string, movimientos = 135, tiendas = 31): DiaConTrabajo =>
  ({ fecha, movimientos, tiendas });
const enHoja = (fecha: string, filas: number, conNombre: number): DiaEnHoja =>
  ({ fecha, filas, conNombre, desde: 1, hasta: filas });

describe('diasPendientes: los dos casos reales', () => {
  it('el viernes 13: tuvo trabajo y no está en la hoja', () => {
    const r = diasPendientes([trabajo('2026-11-13', 135, 31)], [], HOY);
    expect(r).toEqual([{ fecha: '2026-11-13', motivo: 'sin-bloque', movimientos: 135, tiendas: 31 }]);
  });

  it('el miércoles 11: el bloque está, pero con 17 de 68', () => {
    const r = diasPendientes([trabajo('2026-11-11', 149, 21)], [enHoja('2026-11-11', 68, 17)], HOY);
    expect(r).toHaveLength(1);
    expect(r[0].motivo).toBe('incompleto');
    expect(r[0].conNombre).toBe(17);
    expect(r[0].filas).toBe(68);
  });
});

describe('diasPendientes: lo que NO se avisa', () => {
  it('un día sin movimientos no es un día pendiente', () => {
    // El sábado 14 tuvo cero. Un aviso que sale todos los lunes por un día que nunca tuvo
    // trabajo se deja de leer, y con él los que sí importan.
    expect(diasPendientes([trabajo('2026-11-14', 0, 0)], [], HOY)).toEqual([]);
  });

  it('HOY nunca se avisa, aunque no esté registrado', () => {
    // Que hoy no esté registrado es lo normal hasta que se cierra el turno.
    expect(diasPendientes([trabajo(HOY, 36, 30)], [], HOY)).toEqual([]);
  });

  it('un día futuro tampoco', () => {
    expect(diasPendientes([trabajo('2026-11-20')], [], HOY)).toEqual([]);
  });

  it('un día bien registrado no aparece', () => {
    // jue 12/11: 88 de 91 = 97%.
    expect(diasPendientes([trabajo('2026-11-12', 151, 29)], [enHoja('2026-11-12', 91, 88)], HOY)).toEqual([]);
  });
});

describe('diasPendientes: el umbral, contra los días reales', () => {
  const sanos: [string, number, number][] = [
    ['2026-11-10', 88, 88],   // 100%
    ['2026-11-06', 88, 87],   //  99%
    ['2026-11-09', 95, 93],   //  98%
    ['2026-11-04', 68, 66],   //  97%
    ['2026-11-12', 91, 88],   //  97%
  ];

  it.each(sanos)('%s con %i filas y %i nombres NO se avisa', (fecha, filas, conNombre) => {
    expect(diasPendientes([trabajo(fecha)], [enHoja(fecha, filas, conNombre)], HOY)).toEqual([]);
  });

  it('el 11/11 con 17 de 68 SÍ se avisa', () => {
    expect(diasPendientes([trabajo('2026-11-11')], [enHoja('2026-11-11', 68, 17)], HOY)).toHaveLength(1);
  });

  it('un día con varias tiendas sin carga pasa igual', () => {
    // Cinco tiendas sin carga dejan 15 filas vacías sobre 95: 84%, por encima del umbral.
    expect(diasPendientes([trabajo('2026-11-05')], [enHoja('2026-11-05', 95, 80)], HOY)).toEqual([]);
  });

  it('el umbral es el 80% y se puede mover para probar', () => {
    expect(UMBRAL_LLENO).toBe(0.8);
    const casi = [enHoja('2026-11-05', 100, 85)];
    expect(diasPendientes([trabajo('2026-11-05')], casi, HOY, 0.9)).toHaveLength(1);
    expect(diasPendientes([trabajo('2026-11-05')], casi, HOY, 0.8)).toEqual([]);
  });

  it('un bloque de cero filas no divide por cero', () => {
    const r = diasPendientes([trabajo('2026-11-05')], [enHoja('2026-11-05', 0, 0)], HOY);
    expect(r).toHaveLength(1);
    expect(r[0].motivo).toBe('incompleto');
  });
});

describe('diasPendientes: el orden', () => {
  it('del más reciente al más viejo', () => {
    const r = diasPendientes(
      [trabajo('2026-11-05'), trabajo('2026-11-13'), trabajo('2026-11-11')], [], HOY);
    expect(r.map(d => d.fecha)).toEqual(['2026-11-13', '2026-11-11', '2026-11-05']);
  });

  it('no depende del orden en que llegan', () => {
    const dias = [trabajo('2026-11-11'), trabajo('2026-11-13')];
    const a = diasPendientes(dias, [], HOY).map(d => d.fecha);
    const b = diasPendientes([...dias].reverse(), [], HOY).map(d => d.fecha);
    expect(a).toEqual(b);
  });
});

describe('detallePendiente', () => {
  it('sin bloque dice el trabajo que quedó afuera', () => {
    expect(detallePendiente({ fecha: '2026-11-13', motivo: 'sin-bloque', movimientos: 135, tiendas: 31 }))
      .toBe('135 movimientos · 31 tiendas');
  });

  it('incompleto dice cuánto falta llenar', () => {
    expect(detallePendiente({ fecha: '2026-11-11', motivo: 'incompleto', movimientos: 149,
      tiendas: 21, filas: 68, conNombre: 17 })).toBe('17 de 68 filas con nombre');
  });

  it('el singular no queda feo', () => {
    expect(detallePendiente({ fecha: '2026-11-13', motivo: 'sin-bloque', movimientos: 1, tiendas: 1 }))
      .toBe('1 movimiento · 1 tienda');
  });
});

// El domingo 29/11/2026, tal como lo devolvió Odoo: 11 movimientos con tanda, uno por tienda.
const EMERGENCIAS_29_11 = [
  '16PQA', '29CFL', '59EGN', '17MAI', '18FLO', '02SCL', '19SUB', '56PZA', '22LGN', '21NUC', '05LP',
].map(cod => ({ dia: '2026-11-29', origin: `Abastecimiento de emergencia Black ${cod} 29/11/2026` }));

describe('agruparPorDia: cuenta solo lo que la Planilla puede registrar', () => {
  it('el domingo 29/11/2026 tuvo 11 emergencias con tanda y nada que registrar', () => {
    // Antes daba «11 movimientos · 11 tiendas», y el aviso mandaba a un día que la Planilla
    // mostraba vacío, donde «Registrar» solo podía crear 105 filas vacías en la hoja del bono.
    expect(agruparPorDia(EMERGENCIAS_29_11)).toEqual([]);
  });

  it('un día normal cuenta sus secciones y deja afuera todo lo demás', () => {
    const r = agruparPorDia([
      { dia: '2026-11-04', origin: 'Abastecimiento Comida 41ANA 04/11/2026' },
      { dia: '2026-11-04', origin: 'Abastecimiento Aseo 41ANA 04/11/2026' },
      { dia: '2026-11-04', origin: 'Abastecimiento Chocolate 17MAI 04/11/2026' },
      // Nada de esto tiene celda, y sus tiendas tampoco cuentan:
      { dia: '2026-11-04', origin: 'Abastecimiento Congelados 41ANA 04/11/2026' },
      { dia: '2026-11-04', origin: 'Abastecimiento Extra Comida 02SCL 04/11/2026' },
      { dia: '2026-11-04', origin: 'Agregado Cheaf 27MCH 04/11/2026' },
      { dia: '2026-11-04', origin: 'Solicitud de tienda 05LP' },
      { dia: '2026-11-04', origin: 'AUDIOTORIA Abastecimiento Comida 53VAL 04/11/2026' },
      { dia: '2026-11-04', origin: 'Abastecimiento de emergencia Black 16PQA 04/11/2026' },
      { dia: '2026-11-04', origin: null },
    ]);
    expect(r).toEqual([{ fecha: '2026-11-04', movimientos: 3, tiendas: 2 }]);
  });

  it('el domingo de emergencias no avisa; el lunes con secciones sí', () => {
    const conTrabajo = agruparPorDia([
      ...EMERGENCIAS_29_11,
      { dia: '2026-11-30', origin: 'Abastecimiento Comida 41ANA 30/11/2026' },
      { dia: '2026-11-30', origin: 'Abastecimiento Hogar 42ANP 30/11/2026' },
    ]);
    const r = diasPendientes(conTrabajo, [], '2026-12-01');
    expect(r).toEqual([
      { fecha: '2026-11-30', motivo: 'sin-bloque', movimientos: 2, tiendas: 2 },
    ]);
  });
});

describe('agruparPorDia: el bug que mandó una fila por movimiento', () => {
  it('agrupa por día, no por movimiento', () => {
    const r = agruparPorDia([
      { dia: '2026-11-04', origin: 'Abastecimiento Comida 41ANA 04/11/2026' },
      { dia: '2026-11-04', origin: 'Abastecimiento Aseo 41ANA 04/11/2026' },
      { dia: '2026-11-04', origin: 'Abastecimiento Hogar 17MAI 04/11/2026' },
      { dia: '2026-11-03', origin: 'Abastecimiento Comida 05LP 03/11/2026' },
    ]);
    expect(r).toEqual([
      { fecha: '2026-11-04', movimientos: 3, tiendas: 2 },
      { fecha: '2026-11-03', movimientos: 1, tiendas: 1 },
    ]);
  });

  it('una MARCA DE TIEMPO no es un día y se descarta', () => {
    // Es el bug exacto: `odooDateToISO` devuelve «2026-11-04T13:19:46Z» y cada movimiento quedó
    // siendo su propio día. Con esto el resultado queda VACÍO y se nota, en vez de producir una
    // lista larga y creíble de «1 movimiento · 0 tiendas».
    const r = agruparPorDia([
      { dia: '2026-11-04T13:19:46Z', origin: 'Abastecimiento Comida 41ANA' },
      { dia: '2026-11-04T13:16:03Z', origin: 'Abastecimiento Aseo 41ANA' },
    ]);
    expect(r).toEqual([]);
  });

  it('descarta cualquier clave que no sea un día', () => {
    expect(agruparPorDia([{ dia: '' }, { dia: '2026-11' }, { dia: 'hoy' }])).toEqual([]);
  });

  it('un origen sin código de tienda cuenta el movimiento pero no la tienda', () => {
    // Tiene sección, así que tiene celda; la tienda no se sabe. (Hasta el 30/11/2026 este caso se
    // probaba con «Pack», que no tiene sección y ya no cuenta: ver el bloque de abajo.)
    const r = agruparPorDia([
      { dia: '2026-11-04', origin: 'Abastecimiento Comida' },
      { dia: '2026-11-04', origin: 'Abastecimiento Comida 41ANA 04/11/2026' },
    ]);
    expect(r).toEqual([{ fecha: '2026-11-04', movimientos: 2, tiendas: 1 }]);
  });

  it('la misma tienda dos veces cuenta una', () => {
    const r = agruparPorDia([
      { dia: '2026-11-04', origin: 'Abastecimiento Comida 23PEÑ' },
      { dia: '2026-11-04', origin: 'Abastecimiento Aseo 23peñ' },
    ]);
    expect(r[0].tiendas).toBe(1);
  });

  it('del día más reciente al más viejo', () => {
    const r = agruparPorDia([
      { dia: '2026-11-02', origin: 'Abastecimiento Comida 41ANA' },
      { dia: '2026-11-13', origin: 'Abastecimiento Aseo 05LP' },
      { dia: '2026-11-06', origin: 'Abastecimiento Hogar 17MAI' },
    ]);
    expect(r.map(d => d.fecha)).toEqual(['2026-11-13', '2026-11-06', '2026-11-02']);
  });

  it('sin movimientos no rompe', () => {
    expect(agruparPorDia([])).toEqual([]);
  });
});

describe('ventanaAviso — los días que mira el aviso', () => {
  it('va de hace 12 días hasta hoy', () => {
    expect(ventanaAviso('2026-11-22')).toEqual({ desde: '2026-11-10', hasta: '2026-11-22' });
    expect(DIAS_AVISO).toBe(12);
  });
  it('sale del día local que recibe, sin importar la hora UTC', () => {
    // A las 22:00 de Chile del 22/11 ya es 23/11 en UTC: con toISOString() la ventana se corría.
    expect(ventanaAviso('2026-11-22').desde).toBe('2026-11-10');
  });
  it('cruza el cambio de mes y de año', () => {
    expect(ventanaAviso('2026-12-05')).toEqual({ desde: '2026-11-23', hasta: '2026-12-05' });
    expect(ventanaAviso('2027-01-03')).toEqual({ desde: '2026-12-22', hasta: '2027-01-03' });
  });
  it('acepta otro largo', () => {
    expect(ventanaAviso('2026-11-22', 7)).toEqual({ desde: '2026-11-15', hasta: '2026-11-22' });
  });
});

describe('movimientosDelAviso: el día es el PROGRAMADO, no el de validación', () => {
  // Las dos filas son reales, tal como las devolvió Odoo.
  const PLD = {
    origin: 'Abastecimiento Apertura Chocolates 2 - 62PLD 30/10/2026',
    scheduled_date: '2026-10-30 03:00:00',   // vie 30/10, 00:00 de Chile
    date_done: '2026-10-31 14:47:19',        // sáb 31/10, 11:47 de Chile
  };
  const RIO = {
    origin: 'Abastecimiento Apertura Comida 1 - 61RIO 02/10/2026',
    scheduled_date: '2026-10-02 03:00:00',   // vie 02/10
    date_done: '2026-10-04 15:05:43',        // dom 04/10
  };

  it('una apertura validada el sábado cuenta el viernes en que estaba programada', () => {
    expect(movimientosDelAviso([PLD])).toEqual([{ dia: '2026-10-30', origin: PLD.origin }]);
  });

  it('las dos aperturas de fin de semana ya no hacen avisar un sábado ni un domingo', () => {
    const conTrabajo = agruparPorDia(movimientosDelAviso([
      PLD, RIO,
      { origin: 'Abastecimiento Comida 41ANA 30/10/2026', scheduled_date: '2026-10-30 12:00:00' },
    ]));
    expect(conTrabajo.map(d => d.fecha)).toEqual(['2026-10-30', '2026-10-02']);
    expect(diasPendientes(conTrabajo, [], '2026-11-02').map(d => d.fecha))
      .toEqual(['2026-10-30', '2026-10-02']);
  });

  it('el día es el de Chile, no el UTC', () => {
    // 02:30 UTC del 05/11 son las 23:30 del 04/11 en Chile.
    const [m] = movimientosDelAviso([{ origin: 'Abastecimiento Comida 41ANA', scheduled_date: '2026-11-05 02:30:00' }]);
    expect(m.dia).toBe('2026-11-04');
  });

  it('sin fecha programada queda sin día, y agruparPorDia lo descarta', () => {
    const r = movimientosDelAviso([{ origin: 'Abastecimiento Comida 41ANA', scheduled_date: false }]);
    expect(r[0].dia).toBe('');
    expect(agruparPorDia(r)).toEqual([]);
  });

  it('un origen vacío de Odoo llega como null', () => {
    const [m] = movimientosDelAviso([{ origin: false, scheduled_date: '2026-11-04 12:00:00' }]);
    expect(m.origin).toBeNull();
  });
});
