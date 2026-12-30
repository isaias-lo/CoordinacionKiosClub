import { describe, it, expect } from 'vitest';
import { diasAPedir, tiendasConCarga } from '../loDelDia';
import { codsDelDia, type CalendarioSemanal } from '../codsDelDia';
import type { MovimientoOdoo } from '../desdeOdoo';

const VIERNES = '2026-12-18', SABADO = '2026-12-19';

const crudo = (p: Partial<MovimientoOdoo>): MovimientoOdoo => ({
  ref: '99REC/DT/160001', origin: 'Abastecimiento Comida 01TPS 18/12/2026', estado: 'done', registros: 12,
  responsable: 'Pickers 2', asignadoEn: null, validadoEn: null, dia: VIERNES,
  toLocation: '', partner: '', ...p,
});

describe('diasAPedir', () => {
  it('con la lista vacía pide igual el día que se mira: era lo que dejaba en blanco el 18 y el 19/12', () => {
    expect(diasAPedir([], VIERNES)).toEqual([VIERNES]);
  });

  it('el día que se mira va primero y no se repite', () => {
    expect(diasAPedir([{ dia: VIERNES }], VIERNES)).toEqual([VIERNES]);
    expect(diasAPedir([{ dia: '2026-12-16' }, { dia: VIERNES }], VIERNES)).toEqual([VIERNES, '2026-12-16']);
  });
});

describe('tiendasConCarga', () => {
  it('saca las tiendas de los movimientos de sección del día, ordenadas y sin repetir', () => {
    expect(tiendasConCarga([
      crudo({ origin: 'Abastecimiento Hogar 20CTC 18/12/2026' }),
      crudo({ origin: 'Abastecimiento Comida 01TPS 18/12/2026' }),
      crudo({ origin: 'Abastecimiento Aseo 01TPS 18/12/2026' }),
      crudo({ origin: 'Abastecimiento Chocolates 16PQA 18/12/2026' }),
    ], VIERNES)).toEqual(['01TPS', '16PQA', '20CTC']);
  });

  it('lo que la Planilla no dibuja no suma una tienda: Congelados y auditorías', () => {
    expect(tiendasConCarga([
      crudo({ origin: 'Abastecimiento Congelados 67ACH 18/12/2026' }),
      crudo({ origin: 'AUDITORIA Abastecimiento Comida 05LP 18/12/2026' }),
    ], VIERNES)).toEqual([]);
  });

  it('solo lo asignado o hecho es trabajo: un anulado o uno sin stock liberado no suman', () => {
    expect(tiendasConCarga([
      crudo({ origin: 'Abastecimiento Comida 05LP 18/12/2026', estado: 'cancel' }),
      crudo({ origin: 'Abastecimiento Comida 06MQH 18/12/2026', estado: 'confirmed' }),
      crudo({ origin: 'Abastecimiento Comida 07CCR 18/12/2026', estado: 'assigned' }),
    ], VIERNES)).toEqual(['07CCR']);
  });

  it('solo los pedidos para ESE día: los del día que se miraba antes no se cuelan', () => {
    expect(tiendasConCarga([
      crudo({ origin: 'Abastecimiento Comida 01TPS 18/12/2026', dia: VIERNES }),
      crudo({ origin: 'Abastecimiento Comida 02SCL 19/12/2026', dia: SABADO }),
    ], SABADO)).toEqual(['02SCL']);
  });

  it('un destino que no es tienda queda fuera', () => {
    expect(tiendasConCarga([crudo({ origin: 'Abastecimiento Comida 01TPS 18/12/2026' })],
      VIERNES, cod => cod !== '01TPS')).toEqual([]);
  });

  it('sin respuesta de Odoo todavía, ninguna', () => {
    expect(tiendasConCarga(null, VIERNES)).toEqual([]);
  });
});

describe('el viernes 18/12 con el calendario de hoy (VI vacío)', () => {
  const HOY: CalendarioSemanal = { LU: { rm: ['01TPS'] }, VI: { rm: [], costa: [], fal: [] }, SA: { rm: [] } };

  it('la lista queda con las tiendas que trabajaron, en vez de vacía', () => {
    const carga = tiendasConCarga([
      crudo({ origin: 'Abastecimiento Comida 20CTC 18/12/2026' }),
      crudo({ origin: 'Abastecimiento Aseo 01TPS 18/12/2026' }),
    ], VIERNES);
    expect(codsDelDia(HOY, VIERNES, carga.map(cod => ({ cod })))).toEqual(['01TPS', '20CTC']);
  });

  it('con el calendario de ese día, las del calendario van primero y las de adelanto al final', () => {
    const CAL: CalendarioSemanal = { VI: { rm: ['20CTC', '05LP'] } };
    const carga = tiendasConCarga([
      crudo({ origin: 'Abastecimiento Comida 20CTC 18/12/2026' }),
      crudo({ origin: 'Abastecimiento Comida 01TPS 18/12/2026' }),
    ], VIERNES);
    expect(codsDelDia(CAL, VIERNES, carga.map(cod => ({ cod })))).toEqual(['20CTC', '05LP', '01TPS']);
  });
});
