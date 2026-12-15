import { describe, it, expect } from 'vitest';
import {
  estadoDePestana, FaltaGps, filasPorDia, planEscrituraInformeKm, serialDeFecha,
} from '../escrituraInformeKm';
import { fechaDeCelda, type Viaje } from '../informeKm';

function viaje(p: Partial<Viaje>): Viaje {
  return {
    fecha: '2026-10-19', dia: 'Lunes', patente: 'RGZJ70', vuelta: 1, tiendas: ['20CTC'],
    detalleTiendas: '20CTC (Costanera Center)', paradas: 1, pallets: 3, bultos: 1,
    kmLineaRecta: 10, kmEstimados: 13, costo: 6500, sinGps: [], transportista: 'Según sistema: Kios Club',
    ...p,
  };
}

// Como está la planilla el 14/12/2026: RGZJ70 con TOTAL en la 85, RWVD46 en la 8, KM POR DÍA en la 66.
const ESTADO = {
  patentes: ['RGZJ70', 'RWVD46'],
  detalle: {
    RGZJ70: { filaTotal: 85, ultimaFecha: '2026-10-16' },
    RWVD46: { filaTotal: 8, ultimaFecha: '2026-09-25' },
  },
  porDia: { filaTotal: 66, ultimaFecha: '2026-10-16' },
  factor: 1.3,
};

describe('planEscrituraInformeKm', () => {
  it('inserta encima del TOTAL solo los viajes posteriores a la última fecha de cada pestaña', () => {
    const plan = planEscrituraInformeKm({
      ...ESTADO,
      viajes: [
        viaje({ fecha: '2026-10-16' }),                         // ya está
        viaje({ fecha: '2026-10-19' }),
        viaje({ fecha: '2026-10-19', vuelta: 2 }),
        viaje({ fecha: '2026-11-13', patente: 'RWVD46' }),
      ],
    });
    expect(plan.viajesNuevos).toBe(3);
    const [rg, rw, dia] = plan.inserciones;
    expect(rg).toMatchObject({ hoja: 'DETALLE RGZJ70', desdeFila: 85, filaTotalNueva: 87 });
    expect(rg.filas[0]).toEqual([
      serialDeFecha('2026-10-19'), 'Lunes', 1, '20CTC (Costanera Center)', 1, 3, 1, 10,
      '=RESUMEN!$B$13', '=H85*I85', '=J85*RESUMEN!$B$14', 'Según sistema: Kios Club',
    ]);
    expect(rg.filas[1][9]).toBe('=H86*I86');
    expect(rw).toMatchObject({ hoja: 'DETALLE RWVD46', desdeFila: 8, filaTotalNueva: 9 });
    expect(dia).toMatchObject({ hoja: 'KM POR DÍA', desdeFila: 66, filaTotalNueva: 68 });
  });

  it('reescribe TOTAL y RESUMEN con los rangos nuevos (Sheets no estira COUNTA(A3:A84))', () => {
    const plan = planEscrituraInformeKm({ ...ESTADO, viajes: [viaje({}), viaje({ vuelta: 2 })] });
    const f = Object.fromEntries(plan.formulas.map(x => [x.rango, x.valor]));
    expect(f["'DETALLE RGZJ70'!E87"]).toBe('=SUM(E3:E86)');
    expect(f["'DETALLE RWVD46'!K8"]).toBe('=SUM(K3:K7)');
    expect(f["'KM POR DÍA'!G67"]).toBe('=SUM(G3:G66)');
    expect(f['RESUMEN!B17']).toBe("=COUNTA('DETALLE RGZJ70'!A3:A86)+COUNTA('DETALLE RWVD46'!A3:A7)");
    expect(f['RESUMEN!B18']).toBe("=COUNTA('KM POR DÍA'!A3:A66)");
    expect(f['RESUMEN!B23']).toBe("='DETALLE RGZJ70'!K87+'DETALLE RWVD46'!K8");
    expect(f['RESUMEN!G28']).toBe("='DETALLE RWVD46'!K8");
  });

  it('dos veces seguidas no duplica: la segunda no tiene nada que insertar', () => {
    const plan = planEscrituraInformeKm({
      ...ESTADO,
      detalle: { RGZJ70: { filaTotal: 87, ultimaFecha: '2026-10-19' }, RWVD46: ESTADO.detalle.RWVD46 },
      porDia: { filaTotal: 67, ultimaFecha: '2026-10-19' },
      viajes: [viaje({}), viaje({ vuelta: 2 })],
    });
    expect(plan.inserciones).toEqual([]);
    expect(plan.viajesNuevos).toBe(0);
  });

  it('no escribe nada si un viaje nuevo no tiene GPS', () => {
    expect(() => planEscrituraInformeKm({
      ...ESTADO, viajes: [viaje({}), viaje({ fecha: '2026-11-01', kmLineaRecta: null, sinGps: ['61RIO'] })],
    })).toThrow(FaltaGps);
  });
});

describe('filasPorDia', () => {
  it('junta las dos patentes por día: viajes, paradas, pallets, bultos y km estimados', () => {
    const [d] = filasPorDia([
      viaje({ kmLineaRecta: 42.657, paradas: 4, pallets: 9, bultos: 16 }),
      viaje({ patente: 'RWVD46', kmLineaRecta: 10, paradas: 1, pallets: 2, bultos: 0 }),
    ], 66, 1.3);
    expect(d).toEqual([serialDeFecha('2026-10-19'), 'Lunes', 2, 5, 11, 16, 68.454, '=G66*RESUMEN!$B$14']);
  });
});

describe('estadoDePestana', () => {
  it('encuentra el TOTAL y la última fecha', () => {
    const colA = [['DETALLE'], ['Fecha'], [serialDeFecha('2026-07-10')], [serialDeFecha('2026-10-16')], ['TOTAL']];
    expect(estadoDePestana(colA, fechaDeCelda)).toEqual({ filaTotal: 5, ultimaFecha: '2026-10-16' });
  });

  it('sin fila TOTAL avisa en vez de escribir a ciegas', () => {
    expect(() => estadoDePestana([['Fecha']], fechaDeCelda)).toThrow('TOTAL');
  });

  it('serialDeFecha: 10/07/2026 es 46213', () => {
    expect(serialDeFecha('2026-07-10')).toBe(46213);
  });
});
