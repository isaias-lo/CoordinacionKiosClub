import { describe, it, expect } from 'vitest';
import { aperturaDelPallet, movimientoDeApertura } from '../aperturaEnEtiqueta';

// Los movimientos reales de la apertura de 66OSO, el 08/12/2026.
const OPS = [
  { name: '99REC/DT/158784', origin: 'Abastecimiento Apertura Comida 7 - 66OSO 08/12/2026' },
  { name: '99REC/DT/158786', origin: 'Abastecimiento Apertura Comida 5 - 66OSO 08/12/2026' },
  { name: '99REC/DT/158782', origin: 'Abastecimiento Apertura Hogar 4 - 66OSO 08/12/2026' },
  { name: '99REC/DT/158778', origin: 'Abastecimiento Apertura Aseo 1 - 66OSO 08/12/2026' },
  { name: '99REC/DT/158791', origin: 'Abastecimiento Apertura Chocolates 2 - 66OSO 08/12/2026' },
];

describe('movimientoDeApertura', () => {
  it('lee la sección y el número del origen', () => {
    expect(movimientoDeApertura('Abastecimiento Apertura Comida 7 - 66OSO 08/12/2026')).toEqual({ seccion: 'COMIDA', numero: 7 });
    expect(movimientoDeApertura('Abastecimiento Apertura Hogar 4 - 66OSO 08/12/2026')).toEqual({ seccion: 'HOGAR', numero: 4 });
  });

  it('chocolate, en singular o plural, y sin importar mayúsculas', () => {
    expect(movimientoDeApertura('ABASTECIMIENTO APERTURA CHOCOLATES 2')).toEqual({ seccion: 'CHOCOLATE', numero: 2 });
    expect(movimientoDeApertura('Abastecimiento apertura chocolate 1 - 66OSO')).toEqual({ seccion: 'CHOCOLATE', numero: 1 });
  });

  it('sin número, o sin apertura, nada', () => {
    expect(movimientoDeApertura('Abastecimiento Apertura Hogar - 66OSO')).toBeNull();
    expect(movimientoDeApertura('Abastecimiento Comida 66OSO 08/12/2026')).toBeNull();
    expect(movimientoDeApertura(null)).toBeNull();
  });
});

describe('aperturaDelPallet', () => {
  it('el P1 de 66OSO lleva Comida 7', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158784')).toEqual({ movimientos: 'COMIDA 7' });
  });

  it('dos movimientos de la misma sección: los dos números, de menor a mayor', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158784+99REC/DT/158786')).toEqual({ movimientos: 'COMIDA 5 Y 7' });
  });

  it('un pallet mixto dice las dos secciones, en el orden de la Planilla', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158782+99REC/DT/158778+99REC/DT/158784'))
      .toEqual({ movimientos: 'COMIDA 7 · ASEO 1 · HOGAR 4' });
  });

  it('chocolate también', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158791')).toEqual({ movimientos: 'CHOCOLATE 2' });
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
