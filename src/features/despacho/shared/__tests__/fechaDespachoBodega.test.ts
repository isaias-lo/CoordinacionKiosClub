import { describe, it, expect } from 'vitest';
import { fechaDespachoBodega, fechasDelRegistro } from '../fechaLocal';

describe('fechaDespachoBodega — de acá sale el id de cada fila', () => {
  it('si hay una fecha elegida, manda esa', () => {
    expect(fechaDespachoBodega('2026-10-15')).toBe('2026-10-15');
  });

  it('sin fecha elegida, mañana', () => {
    expect(fechaDespachoBodega(null, new Date('2026-09-30T12:00:00-03:00'))).toBe('2026-10-01');
  });

  it('cruza fin de mes', () => {
    expect(fechaDespachoBodega(null, new Date('2026-09-30T20:00:00-03:00'))).toBe('2026-10-01');
    expect(fechaDespachoBodega(null, new Date('2026-12-31T10:00:00-03:00'))).toBe('2027-01-01');
  });

  it('LO QUE DE VERDAD PROTEGE: dos llamadas del mismo día dan lo mismo', () => {
    // De esta fecha sale el `stamp` del id (`${orden}${cod}${stamp}${prefijo}`), y de la igualdad
    // de ese id depende que registrar UNA tienda y después el día entero no duplique nada. Si el
    // botón y el modal calcularan "mañana" cada uno por su lado, una corrida a las 23:59 y otra a
    // las 00:01 darían ids distintos y la tienda saldría dos veces.
    const a = fechaDespachoBodega(null, new Date('2026-09-30T08:00:00-03:00'));
    const b = fechaDespachoBodega(null, new Date('2026-09-30T23:59:00-03:00'));
    expect(a).toBe(b);
  });

  it('una cadena vacía cuenta como "no elegida"', () => {
    expect(fechaDespachoBodega('', new Date('2026-09-30T12:00:00-03:00'))).toBe('2026-10-01');
  });
});

describe('fechasDelRegistro — un día anterior se registra con SU fecha', () => {
  it('armado es el día que se trabaja y el despacho, el siguiente', () => {
    expect(fechasDelRegistro('2026-12-04')).toEqual({ armado: '2026-12-04', despacho: '2026-12-05' });
  });

  it('una fecha de despacho elegida a mano manda', () => {
    expect(fechasDelRegistro('2026-11-11', '2026-11-11')).toEqual({ armado: '2026-11-11', despacho: '2026-11-11' });
  });

  it('cruza el fin de mes y de año', () => {
    expect(fechasDelRegistro('2026-11-30').despacho).toBe('2026-12-01');
    expect(fechasDelRegistro('2026-12-31').despacho).toBe('2027-01-01');
  });

  it('da los MISMOS ids que el registro de ese día, aunque se registre días después', () => {
    // El 04/12 se registró con sello 05/12. Volver a registrarlo el 07/12 tiene que dar ese
    // mismo sello, o cada pallet ya registrado sale con una segunda fila.
    expect(fechasDelRegistro('2026-12-04').despacho).toBe(fechaDespachoBodega(null, new Date('2026-12-04T15:00:00-03:00')));
  });

  it('una fecha elegida vacía cuenta como no elegida', () => {
    expect(fechasDelRegistro('2026-12-04', '').despacho).toBe('2026-12-05');
  });
});
