import { describe, it, expect } from 'vitest';
import {
  esTipoDeNombre, nombreParaTandas, numeroDeTanda, palletsDelCambio, parteDeMovimiento, tandaDelTipo,
  tandaValida, tandasDeOperaciones, tandasDelBatch, tandasDistintas, tipoNombreDeTanda, tituloDeTanda,
} from '../nombrePorTanda';
import { claveSesion, parseClaveSesion } from '@/lib/sessionStateKeys';

// El caso que lo motivó: 65POF, 10/12/2026, cuenta de Jefferson Negrete.
const ASEO = 'BATCH/DT/73961';   // Demian Sierra, Aseo 2
const HOGAR = 'BATCH/DT/73940';  // Javiera Gonzalez, Hogar 1

describe('el tipo de la fila del nombre de una tanda', () => {
  it('lleva la tanda después de «P:»', () => {
    expect(tipoNombreDeTanda(ASEO)).toBe('P:BATCH/DT/73961');
  });

  it('se lee de vuelta', () => {
    expect(tandaDelTipo('P:BATCH/DT/73961')).toBe(ASEO);
  });

  it('el nombre de la tarjeta y los otros usos de la tabla no son de una tanda', () => {
    expect(tandaDelTipo('P')).toBeNull();
    expect(tandaDelTipo('batch')).toBeNull();
    expect(tandaDelTipo('peso-total-CH')).toBeNull();
    expect(tandaDelTipo('P:')).toBeNull();
    expect(tandaDelTipo(null)).toBeNull();
  });

  it('la clave lleva el sufijo y no pisa la fila de la tarjeta, que es la clave pelada', () => {
    const tarjeta = '65POF__jefferson negrete';
    const clave = claveSesion(tarjeta, tipoNombreDeTanda(ASEO));
    expect(clave).toBe('65POF__jefferson negrete::P:BATCH/DT/73961');
    expect(clave).not.toBe(claveSesion(tarjeta, 'P'));
    expect(parseClaveSesion({ state_key: clave, tipo: tipoNombreDeTanda(ASEO) }))
      .toEqual({ stateKey: tarjeta, tipo: 'P:BATCH/DT/73961' });
  });

  it('es un nombre la fila de la tarjeta, la de una tanda y la vieja sin tipo; el batch y el peso no', () => {
    expect(esTipoDeNombre('P')).toBe(true);
    expect(esTipoDeNombre('P:BATCH/DT/73961')).toBe(true);
    expect(esTipoDeNombre(null)).toBe(true);
    expect(esTipoDeNombre('batch')).toBe(false);
    expect(esTipoDeNombre('peso-total-CC')).toBe(false);
    expect(esTipoDeNombre('odoo-progress')).toBe(false);
  });
});

describe('tandaValida', () => {
  it('acepta la tanda de Odoo, limpia', () => {
    expect(tandaValida('  BATCH/DT/73961 ')).toBe(ASEO);
  });

  it('rechaza lo vacío y lo que rompería la unión de tandas o las llaves', () => {
    expect(tandaValida('')).toBeNull();
    expect(tandaValida(null)).toBeNull();
    expect(tandaValida(`${ASEO}+${HOGAR}`)).toBeNull();
    expect(tandaValida('BATCH|1')).toBeNull();
    expect(tandaValida('a,b')).toBeNull();
    expect(tandaValida('x'.repeat(61))).toBeNull();
  });
});

describe('las tandas de un pallet', () => {
  it('uno armado dentro de una sección lleva solo su tanda', () => {
    expect(tandasDelBatch(ASEO)).toEqual([ASEO]);
  });

  it('uno armado en «Todas» lleva las tandas unidas con «+»', () => {
    expect(tandasDelBatch(`${ASEO}+${HOGAR}`)).toEqual([ASEO, HOGAR]);
  });

  it('sin batch —anterior al 15/10 o manual— no tiene tanda', () => {
    expect(tandasDelBatch('')).toEqual([]);
    expect(tandasDelBatch(null)).toEqual([]);
  });

  it('las tandas distintas, en orden y sin vacíos', () => {
    expect(tandasDistintas([HOGAR, '', ASEO, HOGAR, null, ' '])).toEqual([HOGAR, ASEO]);
  });
});

describe('numeroDeTanda', () => {
  it('muestra solo el número', () => {
    expect(numeroDeTanda(ASEO)).toBe('73961');
  });

  it('sin número al final deja la tanda tal cual', () => {
    expect(numeroDeTanda('BATCH/ESPECIAL')).toBe('BATCH/ESPECIAL');
  });
});

describe('nombreParaTandas: qué nombre le toca', () => {
  const nombres = new Map([[ASEO, 'Demian Sierra']]);

  it('la tanda con su nombre manda sobre el de la tarjeta', () => {
    expect(nombreParaTandas([ASEO], nombres, 'Javiera Gonzalez')).toBe('Demian Sierra');
  });

  it('una tanda sin nombre propio toma el de la tarjeta', () => {
    expect(nombreParaTandas([HOGAR], nombres, 'Javiera Gonzalez')).toBe('Javiera Gonzalez');
  });

  it('sin tanda, el de la tarjeta', () => {
    expect(nombreParaTandas([], nombres, 'Javiera Gonzalez')).toBe('Javiera Gonzalez');
  });

  it('un pallet con dos tandas de personas distintas lleva el de la tarjeta', () => {
    expect(nombreParaTandas([ASEO, HOGAR], nombres, 'Javiera Gonzalez')).toBe('Javiera Gonzalez');
  });

  it('un pallet con dos tandas de la MISMA persona lleva ese nombre', () => {
    const iguales = new Map([[ASEO, 'Demian Sierra'], [HOGAR, 'Demian Sierra']]);
    expect(nombreParaTandas([ASEO, HOGAR], iguales, 'Javiera Gonzalez')).toBe('Demian Sierra');
  });
});

describe('palletsDelCambio: qué pallets pasan a decir el nombre nuevo', () => {
  const pallets = [
    { id: 1, batch: ASEO },
    { id: 2, batch: HOGAR },
    { id: 3, batch: `${ASEO}+${HOGAR}` },
    { id: 4, batch: '' },
    { id: 5, batch: null },
  ];

  it('con varias tandas, solo los de la tanda elegida', () => {
    expect(palletsDelCambio(pallets, { nombre: 'Demian Sierra', tanda: ASEO, soloTanda: true }, new Map()))
      .toEqual([1]);
  });

  it('con varias tandas y sin tanda, ninguno: no hay a qué aplicarlo', () => {
    expect(palletsDelCambio(pallets, { nombre: 'Demian Sierra', tanda: null, soloTanda: true }, new Map()))
      .toEqual([]);
  });

  it('para toda la tarjeta, todos los pallets', () => {
    expect(palletsDelCambio(pallets, { nombre: 'Demian Sierra', tanda: ASEO, soloTanda: false }, new Map()))
      .toEqual([1, 2, 3, 4, 5]);
  });

  it('para toda la tarjeta, salvo los de otra tanda que ya tiene otro nombre', () => {
    const propios = new Map([[HOGAR, 'Javiera Gonzalez']]);
    expect(palletsDelCambio(pallets, { nombre: 'Demian Sierra', tanda: ASEO, soloTanda: false }, propios))
      .toEqual([1, 3, 4, 5]);
  });

  it('la otra tanda con el MISMO nombre no se salta', () => {
    const propios = new Map([[HOGAR, 'Demian Sierra']]);
    expect(palletsDelCambio(pallets, { nombre: 'Demian Sierra', tanda: ASEO, soloTanda: false }, propios))
      .toEqual([1, 2, 3, 4, 5]);
  });
});

describe('lo que lleva cada tanda', () => {
  it('una apertura se nombra como dice el origen', () => {
    expect(parteDeMovimiento('Abastecimiento Apertura Aseo 2 65POF 10/12/2026', 'Aseo')).toBe('Aseo 2');
  });

  it('un día normal, por la sección', () => {
    expect(parteDeMovimiento('Abastecimiento Comida 41ANA 04/11/2026', 'Comida')).toBe('Comida');
  });

  it('el título une las partes sin repetir', () => {
    expect(tituloDeTanda(['Comida 2', 'Aseo 2', 'Comida 2'])).toBe('Comida 2 + Aseo 2');
  });
});

describe('tandasDeOperaciones', () => {
  const op = (name: string, batch: string, origin: string, state = 'done') =>
    ({ name, batch, origin, state, categories: [] as string[] });

  it('65POF: dos tandas, cada una con lo suyo', () => {
    expect(tandasDeOperaciones([
      op('99REC/DT/1', ASEO, 'Abastecimiento Apertura Aseo 2 65POF 10/12/2026'),
      op('99REC/DT/2', HOGAR, 'Abastecimiento Apertura Hogar 1 65POF 10/12/2026'),
    ])).toEqual([{ tanda: ASEO, titulo: 'Aseo 2' }, { tanda: HOGAR, titulo: 'Hogar 1' }]);
  });

  it('dos movimientos en la misma tanda son UNA tanda', () => {
    expect(tandasDeOperaciones([
      op('99REC/DT/1', ASEO, 'Abastecimiento Comida 41ANA 04/11/2026'),
      op('99REC/DT/2', ASEO, 'Abastecimiento Hogar 41ANA 04/11/2026'),
    ])).toEqual([{ tanda: ASEO, titulo: 'Comida + Hogar' }]);
  });

  it('no cuentan las anuladas, las auditorías ni lo que no tiene tanda', () => {
    expect(tandasDeOperaciones([
      op('99REC/DT/1', ASEO, 'Abastecimiento Aseo 65POF 10/12/2026'),
      op('99REC/DT/2', HOGAR, 'Abastecimiento Hogar 65POF 10/12/2026', 'cancel'),
      op('99REC/DT/3', 'BATCH/DT/80000', 'AUDITORIA Aseo 65POF 10/12/2026'),
      op('99REC/DT/4', '', 'Abastecimiento Comida 65POF 10/12/2026'),
    ])).toEqual([{ tanda: ASEO, titulo: 'Aseo' }]);
  });

  it('sin sección en el origen usa la categoría, y si no, el nombre del movimiento', () => {
    expect(tandasDeOperaciones([
      { name: '99REC/DT/9', batch: ASEO, origin: 'Agregado Cheaf 27MCH 13/11/2026', categories: ['Comida'] },
      { name: '99REC/DT/8', batch: HOGAR, origin: 'Agregado Cheaf 27MCH 13/11/2026' },
    ])).toEqual([{ tanda: ASEO, titulo: 'Comida' }, { tanda: HOGAR, titulo: '99REC/DT/8' }]);
  });
});
