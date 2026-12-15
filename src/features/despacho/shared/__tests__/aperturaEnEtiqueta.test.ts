import { describe, it, expect } from 'vitest';
import { aperturaDelPallet, movimientoDeApertura } from '../aperturaEnEtiqueta';

// Movimientos reales de la apertura de 66OSO, verificados en Odoo el 08/12/2026.
const OPS = [
  { name: '99REC/DT/158784', origin: 'Abastecimiento Apertura Comida 1 - 66OSO 08/12/2026' },
  { name: '99REC/DT/158785', origin: 'Abastecimiento Apertura Comida 2 - 66OSO 08/12/2026' },
  { name: '99REC/DT/158786', origin: 'Abastecimiento Apertura Comida 3 - 66OSO 08/12/2026' },
  { name: '99REC/DT/158782', origin: 'Abastecimiento Apertura Hogar 3 - 66OSO 08/12/2026' },
  { name: '99REC/DT/158778', origin: 'Abastecimiento Apertura Aseo 1 - 66OSO 08/12/2026' },
  { name: '99REC/DT/158779', origin: 'Abastecimiento Apertura Aseo 2 - 66OSO 08/12/2026' },
  { name: '99REC/DT/158791', origin: 'Abastecimiento Apertura Chocolates 1 - 66OSO 08/12/2026' },
];

describe('movimientoDeApertura', () => {
  it('lee la sección, el número y el texto TAL CUAL lo dice el origen', () => {
    expect(movimientoDeApertura('Abastecimiento Apertura Comida 7 - 66OSO 08/12/2026'))
      .toEqual({ seccion: 'COMIDA', numero: 7, texto: 'Comida 7' });
    expect(movimientoDeApertura('Abastecimiento Apertura Hogar 4 - 66OSO 08/12/2026'))
      .toEqual({ seccion: 'HOGAR', numero: 4, texto: 'Hogar 4' });
  });

  it('chocolate: se ordena como una sola sección, pero el texto es el del origen', () => {
    // El #868 escribía «CHOCOLATE 1»; Odoo dice «Chocolates 1» y eso es lo que se busca.
    expect(movimientoDeApertura('ABASTECIMIENTO APERTURA CHOCOLATES 2'))
      .toEqual({ seccion: 'CHOCOLATE', numero: 2, texto: 'CHOCOLATES 2' });
    expect(movimientoDeApertura('Abastecimiento apertura chocolate 1 - 66OSO'))
      .toEqual({ seccion: 'CHOCOLATE', numero: 1, texto: 'chocolate 1' });
  });

  it('una sección que hoy no existe sale con su nombre, aunque tenga varias palabras', () => {
    expect(movimientoDeApertura('Abastecimiento Apertura Fiambrería y Lácteos 2 - 66OSO 08/12/2026'))
      .toEqual({ seccion: 'FIAMBRERIA Y LACTEOS', numero: 2, texto: 'Fiambrería y Lácteos 2' });
  });

  it('la cola «- 66OSO 08/12/2026» nunca se lee como sección ni como número', () => {
    expect(movimientoDeApertura('Abastecimiento Apertura Aseo 2 - 66OSO 08/12/2026')?.texto).toBe('Aseo 2');
    expect(movimientoDeApertura('Abastecimiento Apertura - 66OSO 08/12/2026')).toBeNull();
  });

  it('sin número, o sin apertura, nada', () => {
    expect(movimientoDeApertura('Abastecimiento Apertura Hogar - 66OSO')).toBeNull();
    expect(movimientoDeApertura('Abastecimiento Comida 66OSO 08/12/2026')).toBeNull();
    expect(movimientoDeApertura(null)).toBeNull();
  });
});

describe('aperturaDelPallet', () => {
  it('el P1 de 66OSO lleva Comida 1', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158784')).toEqual({ movimientos: 'Comida 1' });
  });

  it('el P18 de 66OSO lleva Aseo 2, como dice su documento de origen', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158779')).toEqual({ movimientos: 'Aseo 2' });
  });

  it('dos movimientos de la misma sección: cada uno con su texto, de menor a mayor', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158786+99REC/DT/158784')).toEqual({ movimientos: 'Comida 1 + Comida 3' });
  });

  it('un pallet mixto dice los dos movimientos, en el orden de la Planilla', () => {
    // El P4 de 66OSO: Comida 2 y Aseo 2 en el mismo pallet.
    expect(aperturaDelPallet(OPS, '99REC/DT/158785+99REC/DT/158779')).toEqual({ movimientos: 'Comida 2 + Aseo 2' });
    expect(aperturaDelPallet(OPS, '99REC/DT/158782+99REC/DT/158778+99REC/DT/158784'))
      .toEqual({ movimientos: 'Comida 1 + Aseo 1 + Hogar 3' });
  });

  it('chocolates, con la «s» de Odoo', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158791')).toEqual({ movimientos: 'Chocolates 1' });
  });

  it('el mismo movimiento dos veces se dice una sola vez', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158779+99REC/DT/158779')).toEqual({ movimientos: 'Aseo 2' });
    const dosRefs = [...OPS, { name: '99REC/DT/200000', origin: 'Abastecimiento Apertura Aseo 2 - 66OSO 08/12/2026' }];
    expect(aperturaDelPallet(dosRefs, '99REC/DT/158779+99REC/DT/200000')).toEqual({ movimientos: 'Aseo 2' });
  });

  it('una sección que no está en la Planilla va al final', () => {
    const conOtra = [...OPS, { name: '99REC/DT/200001', origin: 'Abastecimiento Apertura Bazar 1 - 66OSO 08/12/2026' }];
    expect(aperturaDelPallet(conOtra, '99REC/DT/200001+99REC/DT/158791+99REC/DT/158784'))
      .toEqual({ movimientos: 'Comida 1 + Chocolates 1 + Bazar 1' });
  });

  it('sin refs que calcen, dice que es apertura pero no inventa el número', () => {
    expect(aperturaDelPallet(OPS, '')).toEqual({ movimientos: '' });
    expect(aperturaDelPallet(OPS, '99REC/DT/999999')).toEqual({ movimientos: '' });
  });

  it('un pallet de un día normal no es apertura', () => {
    const normales = [{ name: '99REC/DT/1', origin: 'Abastecimiento Comida 16PQA 08/12/2026' }];
    expect(aperturaDelPallet(normales, '99REC/DT/1')).toBeNull();
    expect(aperturaDelPallet(normales, '')).toBeNull();
    expect(aperturaDelPallet([], null)).toBeNull();
  });
});
