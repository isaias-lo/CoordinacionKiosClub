import { describe, it, expect } from 'vitest';
import { alertasDePicking, relojChile } from '../alertasDePicking';
import type { MovimientoOdoo } from '../desdeOdoo';

// Diciembre: Chile está en UTC-3. Odoo guarda la hora en UTC y sin zona.
const od = (dia: string, hhmm: string) => {
  const [y, m, d] = dia.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, h + 3, mi)).toISOString().slice(0, 19).replace('T', ' ');
};
const a = (dia: string, hhmm: string) => new Date(`${od(dia, hhmm).replace(' ', 'T')}Z`);

const mov = (o: Partial<MovimientoOdoo> & { ref: string }): MovimientoOdoo => ({
  origin: 'Abastecimiento Comida - 33CON', estado: 'done', registros: 10, responsable: 'Control Interno',
  asignadoEn: null, validadoEn: null, dia: '2026-12-22', toLocation: 'WH/PICK/33CON/Stock', partner: '',
  enTanda: true, tanda: 'BATCH/DT/77405', ...o,
});

describe('relojChile', () => {
  it('da la fecha, la hora y el día de la semana de Chile', () => {
    // 24/12/2026 13:15 en Chile = 16:15 UTC. Jueves.
    expect(relojChile(Date.parse('2026-12-24T16:15:00Z'))).toEqual({ fecha: '2026-12-24', minutos: 13 * 60 + 15, diaSemana: 4 });
  });
});

describe('tanda abierta más de 2 h 30', () => {
  // Caso real: BATCH/DT/77405, Control Interno en 33CON, 22/12/2026, asignada 08:31 y validada 11:10.
  const tanda77405 = (abierta: boolean) => [
    mov({ ref: '99REC/DT/165801', asignadoEn: od('2026-12-22', '08:31'), validadoEn: od('2026-12-22', '09:40'), registros: 41 }),
    mov({ ref: '99REC/DT/165802', asignadoEn: od('2026-12-22', '08:31'), validadoEn: od('2026-12-22', '10:22'), registros: 38 }),
    mov({ ref: '99REC/DT/165803', asignadoEn: od('2026-12-22', '08:31'), validadoEn: od('2026-12-22', '10:51'), registros: 35 }),
    mov({ ref: '99REC/DT/165804', asignadoEn: od('2026-12-22', '08:31'), registros: 36,
          ...(abierta ? { estado: 'assigned' } : { validadoEn: od('2026-12-22', '11:10') }) }),
  ];

  it('avisa a las 11:05: 154 minutos, con los SKU de la tanda entera', () => {
    const r = alertasDePicking(tanda77405(true), a('2026-12-22', '11:05'));
    expect(r.tandasLargas).toEqual([{
      tanda: 'BATCH/DT/77405', cuentas: ['Control Interno'], especialidad: 'seco', tiendas: ['33CON'],
      sku: 150, desde: a('2026-12-22', '08:31').getTime(), minutos: 154,
    }]);
  });

  it('no avisa a las 10:55: 144 minutos', () => {
    expect(alertasDePicking(tanda77405(true), a('2026-12-22', '10:55')).tandasLargas).toEqual([]);
  });

  it('2 h 30 justas no son «más de 2 h 30»; 2 h 31 sí', () => {
    expect(alertasDePicking(tanda77405(true), a('2026-12-22', '11:01')).tandasLargas).toEqual([]);
    expect(alertasDePicking(tanda77405(true), a('2026-12-22', '11:02')).tandasLargas).toHaveLength(1);
  });

  it('el mismo movimiento en dos consultas (hoy y el día de una apertura) cuenta una vez', () => {
    const doble = [...tanda77405(true), { ...tanda77405(true)[0], dia: '2026-12-21' }];
    expect(alertasDePicking(doble, a('2026-12-22', '11:05')).tandasLargas[0].sku).toBe(150);
  });

  it('validada entera ya no es alerta, aunque haya durado más', () => {
    expect(alertasDePicking(tanda77405(false), a('2026-12-22', '11:30')).tandasLargas).toEqual([]);
  });

  it('también en Congelados: la decisión fue en las tres áreas', () => {
    const r = alertasDePicking([
      mov({ ref: '99REC/DT/166333', origin: 'Abastecimiento Congelados - 58TAM', responsable: 'Mario Patiño',
            toLocation: 'WH/PICK/58TAM/Stock', tanda: 'BATCH/DT/77950', estado: 'assigned', registros: 31,
            asignadoEn: od('2026-12-22', '08:24') }),
    ], a('2026-12-22', '11:05'));
    expect(r.tandasLargas.map(t => [t.cuentas[0], t.especialidad, t.tiendas[0], t.sku, t.minutos]))
      .toEqual([['Mario Patiño', 'congelados', '58TAM', 31, 161]]);
  });

  it('lo que nació a nombre de «Abastecimiento» y nadie tomó no es una tanda de nadie', () => {
    const r = alertasDePicking([
      mov({ ref: '99REC/DT/166400', responsable: 'Abastecimiento', estado: 'assigned', enTanda: false, tanda: null }),
    ], a('2026-12-22', '15:00'));
    expect(r).toEqual({ tandasLargas: [], sinTanda: [] });
  });
});

describe('sin tanda hace más de 15 minutos', () => {
  // Caso real: Bodega Web el miércoles 23/12/2026. Tandas 08:08–10:36 (77728), 11:00–12:09 (77832),
  // 12:43–14:43 (77896). Lo que todavía no se asignaba no está en Odoo a esa hora.
  const bw = (tanda: string, desde: string, hasta: string, ref: string, tienda = '31TLC') =>
    mov({ ref, responsable: 'Bodega Web', tanda, dia: '2026-12-23', origin: `Abastecimiento Hogar - ${tienda}`,
          toLocation: `WH/PICK/${tienda}/Stock`, asignadoEn: od('2026-12-23', desde), validadoEn: od('2026-12-23', hasta) });
  const hasta1036 = [bw('BATCH/DT/77728', '08:08', '10:36', '99REC/DT/166001')];
  const hasta1209 = [...hasta1036, bw('BATCH/DT/77832', '11:00', '12:09', '99REC/DT/166050', '29CFL')];
  // Lo que queda por asignar ese día: un movimiento con stock y sin nadie. Desde el 27/12/2026 la
  // alerta sale solo si en el área queda algo así (ver la cabecera de alertasDePicking.ts), así que
  // cada caso lo lleva y prueba lo suyo.
  const pendiente = (o: Partial<MovimientoOdoo> = {}) => mov({
    ref: '99REC/DT/166999', responsable: '', estado: 'assigned', enTanda: false, tanda: null, dia: '2026-12-23',
    origin: 'Abastecimiento Comida - 62PLD', toLocation: 'WH/PICK/62PLD/Stock', ...o,
  });
  const conPendiente = (ops: MovimientoOdoo[]) => [...ops, pendiente()];

  it('a las 10:52 avisa en rojo: 16 minutos desde la validación de las 10:36', () => {
    const r = alertasDePicking(conPendiente(hasta1036), a('2026-12-23', '10:52'));
    expect(r.sinTanda).toEqual([{
      cuenta: 'Bodega Web', especialidad: 'seco', ultimaTienda: '31TLC', ultimaTanda: 'BATCH/DT/77728',
      validadaEn: a('2026-12-23', '10:36').getTime(), minutos: 16, colacion: false,
    }]);
  });

  it('trae la tanda de lo último que validó, para que su nombre lleve a esa celda de la Planilla', () => {
    const r = alertasDePicking(conPendiente(hasta1209), a('2026-12-23', '12:26'));
    expect(r.sinTanda.map(s => [s.ultimaTienda, s.ultimaTanda])).toEqual([['29CFL', 'BATCH/DT/77832']]);
  });

  it('a las 10:50, 14 minutos, todavía no', () => {
    expect(alertasDePicking(conPendiente(hasta1036), a('2026-12-23', '10:50')).sinTanda).toEqual([]);
  });

  it('el hueco que empieza a las 12:09 va marcado «¿colación?»: todavía no almorzó', () => {
    const r = alertasDePicking(conPendiente(hasta1209), a('2026-12-23', '12:26'));
    expect(r.sinTanda.map(s => [s.cuenta, s.minutos, s.ultimaTienda, s.colacion])).toEqual([['Bodega Web', 17, '29CFL', true]]);
  });

  it('quien ya almorzó vuelve a salir en rojo (variante del caso real de Pickers 18)', () => {
    // Pickers 18, 23/12: 12:15–14:08 y 15:24–… con la colación de 14:08 a 15:24 (76 min). Si después
    // validara a las 15:40 y a las 15:58 siguiera sin nada, el hueco ya no es la colación.
    const p18 = (tanda: string, desde: string, hasta: string, ref: string) =>
      mov({ ref, responsable: 'Pickers 18', tanda, dia: '2026-12-23', asignadoEn: od('2026-12-23', desde), validadoEn: od('2026-12-23', hasta) });
    const r = alertasDePicking([
      p18('BATCH/DT/77877', '12:15', '14:08', '99REC/DT/166101'),
      p18('BATCH/DT/77945', '15:24', '15:40', '99REC/DT/166150'),
      pendiente(),
    ], a('2026-12-23', '15:58'));
    expect(r.sinTanda.map(s => [s.cuenta, s.minutos, s.colacion])).toEqual([['Pickers 18', 18, false]]);
  });

  it('con una tanda asignada no está sin tanda', () => {
    const r = alertasDePicking([
      ...conPendiente(hasta1036),
      mov({ ref: '99REC/DT/166050', responsable: 'Bodega Web', tanda: 'BATCH/DT/77832', dia: '2026-12-23',
            estado: 'assigned', asignadoEn: od('2026-12-23', '11:00') }),
    ], a('2026-12-23', '11:20'));
    expect(r.sinTanda).toEqual([]);
  });

  it('el 24/12 se salió a las 14:00: sin nada validado en el CD hace 45 min, el día terminó', () => {
    // Las últimas validaciones del 24/12 fueron cerca de las 13:15.
    const dia = '2026-12-24';
    const ops = [
      mov({ ref: '99REC/DT/166501', responsable: 'Pickers 2', tanda: 'BATCH/DT/78010', dia,
            asignadoEn: od(dia, '11:30'), validadoEn: od(dia, '13:10') }),
      mov({ ref: '99REC/DT/166502', responsable: 'Pickers 7', tanda: 'BATCH/DT/78011', dia,
            asignadoEn: od(dia, '12:00'), validadoEn: od(dia, '13:15') }),
      pendiente({ dia }),
    ];
    expect(alertasDePicking(ops, a(dia, '13:40')).sinTanda.map(s => s.cuenta)).toEqual(['Pickers 2', 'Pickers 7']);
    expect(alertasDePicking(ops, a(dia, '14:05')).sinTanda).toEqual([]);
  });

  it('después del fin del turno no avisa (miércoles, 17:30)', () => {
    const ops = conPendiente([bw('BATCH/DT/77992', '16:26', '17:10', '99REC/DT/166300')]);
    expect(alertasDePicking(ops, a('2026-12-23', '17:31')).sinTanda).toEqual([]);
  });

  it('una validación de la última media hora del turno es el cierre del día, no un hueco', () => {
    // Otra cuenta sigue validando, así que el CD no terminó; la de las 17:05 igual no avisa a las 17:25.
    const ops = [
      bw('BATCH/DT/77990', '16:20', '17:05', '99REC/DT/166290'),
      mov({ ref: '99REC/DT/166295', responsable: 'Pickers 14', tanda: 'BATCH/DT/77991', dia: '2026-12-23',
            asignadoEn: od('2026-12-23', '16:30'), validadoEn: od('2026-12-23', '17:20') }),
      pendiente(),
    ];
    expect(alertasDePicking(ops, a('2026-12-23', '17:25')).sinTanda).toEqual([]);
  });

  it('lo validado ayer no cuenta como el último de hoy', () => {
    const ops = conPendiente([mov({ ref: '99REC/DT/165990', responsable: 'Pickers 9', tanda: 'BATCH/DT/77700', dia: '2026-12-22',
                      asignadoEn: od('2026-12-22', '15:00'), validadoEn: od('2026-12-22', '16:50') })]);
    expect(alertasDePicking(ops, a('2026-12-23', '09:00')).sinTanda).toEqual([]);
  });
});

describe('sin tanda: solo mientras quede algo por asignar en su área (27/12/2026)', () => {
  const dia = '2026-12-23';
  const hecho = mov({ ref: '99REC/DT/166001', responsable: 'Bodega Web', tanda: 'BATCH/DT/77728', dia,
    origin: 'Abastecimiento Hogar - 31TLC', toLocation: 'WH/PICK/31TLC/Stock',
    asignadoEn: od(dia, '08:08'), validadoEn: od(dia, '10:36') });
  const libre = (o: Partial<MovimientoOdoo> = {}) => mov({ ref: '99REC/DT/166999', responsable: '', estado: 'assigned',
    enTanda: false, tanda: null, dia, origin: 'Abastecimiento Comida - 62PLD', toLocation: 'WH/PICK/62PLD/Stock', ...o });
  const a1052 = a(dia, '10:52');

  it('con todo asignado ya no avisa: quien terminó no tiene qué tomar', () => {
    expect(alertasDePicking([hecho], a1052).sinTanda).toEqual([]);
  });

  it('con algo sin asignar en Seco, avisa como siempre', () => {
    expect(alertasDePicking([hecho, libre()], a1052).sinTanda.map(s => [s.cuenta, s.minutos])).toEqual([['Bodega Web', 16]]);
  });

  it('lo que falta en Congelados no deja en rojo a quien terminó en Seco', () => {
    expect(alertasDePicking([hecho, libre({ origin: 'Abastecimiento Congelados - 62PLD' })], a1052).sinTanda).toEqual([]);
  });

  it('lo creado a nombre de «Abastecimiento» y sin darse cuenta como por asignar, igual que en la barra', () => {
    expect(alertasDePicking([hecho, libre({ responsable: 'Abastecimiento' })], a1052).sinTanda.map(s => s.cuenta))
      .toEqual(['Bodega Web']);
  });

  it('lo que espera stock no se puede asignar: no cuenta', () => {
    expect(alertasDePicking([hecho, libre({ estado: 'confirmed' })], a1052).sinTanda).toEqual([]);
  });

  it('la de 2 h 30 sigue aunque ya no quede nada por asignar', () => {
    const abierta = mov({ ref: '99REC/DT/166010', responsable: 'Pickers 3', tanda: 'BATCH/DT/77730', dia,
      estado: 'assigned', asignadoEn: od(dia, '08:00') });
    expect(alertasDePicking([hecho, abierta], a(dia, '10:40')).tandasLargas.map(t => [t.tanda, t.minutos]))
      .toEqual([['BATCH/DT/77730', 160]]);
  });
});
