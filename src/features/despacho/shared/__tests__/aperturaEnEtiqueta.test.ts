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
  it('el P1 de 66OSO lleva Comida 1', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158784')).toEqual({ movimientos: 'COMIDA 1' });
  });

  it('dos movimientos de la misma sección: los dos números, de menor a mayor', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158786+99REC/DT/158784')).toEqual({ movimientos: 'COMIDA 1 Y 3' });
  });

  it('un pallet mixto dice las dos secciones, en el orden de la Planilla', () => {
    // El P4 de 66OSO: Comida 2 y Aseo 2 en el mismo pallet.
    expect(aperturaDelPallet(OPS, '99REC/DT/158785+99REC/DT/158779')).toEqual({ movimientos: 'COMIDA 2 · ASEO 2' });
    expect(aperturaDelPallet(OPS, '99REC/DT/158782+99REC/DT/158778+99REC/DT/158784'))
      .toEqual({ movimientos: 'COMIDA 1 · ASEO 1 · HOGAR 3' });
  });

  it('chocolate también', () => {
    expect(aperturaDelPallet(OPS, '99REC/DT/158791')).toEqual({ movimientos: 'CHOCOLATE 1' });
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
