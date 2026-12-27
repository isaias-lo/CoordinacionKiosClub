import { describe, it, expect } from 'vitest';
import {
  TOLERANCIA_DEL_DEDO_PX, esMovimientoReal, indiceDestino, ladoDeLinea, moverEnLista, seMovioDemasiado,
} from '../reordenarTactil';

describe('indiceDestino — a qué parada corresponde soltar', () => {
  it('lee el índice de la fila bajo el dedo', () => {
    expect(indiceDestino('0', 7)).toBe(0);
    expect(indiceDestino('6', 7)).toBe(6);
  });

  it('fuera de la lista no hay dónde soltar', () => {
    expect(indiceDestino('7', 7)).toBeNull();
    expect(indiceDestino('-1', 7)).toBeNull();
  });

  it('soltar sobre algo que no es una fila no hace nada', () => {
    // `null` es "no pasó nada", nunca "soltar en 0": soltar donde la persona no eligió es peor
    // que no soltar.
    for (const v of [null, undefined, '', 'abc', '1.5']) expect(indiceDestino(v, 7)).toBeNull();
  });

  it('una lista vacía no acepta ningún destino', () => {
    expect(indiceDestino('0', 0)).toBeNull();
  });
});

describe('esMovimientoReal — no marcar orden manual por un toque que no movió nada', () => {
  it('mover a otra posición sí cuenta', () => {
    expect(esMovimientoReal(2, 0)).toBe(true);
  });

  it('soltar sobre sí misma no', () => {
    expect(esMovimientoReal(3, 3)).toBe(false);
  });

  it('sin origen o sin destino, no', () => {
    expect(esMovimientoReal(null, 2)).toBe(false);
    expect(esMovimientoReal(2, null)).toBe(false);
    expect(esMovimientoReal(null, null)).toBe(false);
  });

  it('el índice 0 no se confunde con ausencia', () => {
    expect(esMovimientoReal(0, 3)).toBe(true);
    expect(esMovimientoReal(3, 0)).toBe(true);
  });
});

describe('ladoDeLinea — dónde se anuncia que va a caer la parada', () => {
  it('bajando, la línea va DEBAJO de la fila de destino', () => {
    // 0 → 3: la parada sale de la lista y se inserta en 3, o sea después de la que ahí estaba.
    expect(ladoDeLinea(0, 3)).toBe('abajo');
  });

  it('subiendo, la línea va ENCIMA', () => {
    expect(ladoDeLinea(4, 1)).toBe('arriba');
  });

  it('sin movimiento real no se dibuja nada', () => {
    expect(ladoDeLinea(2, 2)).toBeNull();
    expect(ladoDeLinea(null, 2)).toBeNull();
    expect(ladoDeLinea(2, null)).toBeNull();
  });
});

describe('seMovioDemasiado — mantener presionado o deslizar la lista', () => {
  it('un dedo quieto, o que tiembla un poco, sigue esperando', () => {
    expect(seMovioDemasiado(100, 200, 100, 200)).toBe(false);
    expect(seMovioDemasiado(100, 200, 106, 205)).toBe(false);
  });

  it('deslizar para bajar por la lista es scroll, no arrastre', () => {
    expect(seMovioDemasiado(100, 200, 100, 230)).toBe(true);
  });

  it('cuenta la distancia en diagonal, no cada eje por separado', () => {
    // 8 y 8 son 11,3 px: ningún eje pasa la tolerancia, la diagonal sí.
    expect(seMovioDemasiado(0, 0, 8, 8)).toBe(true);
    expect(seMovioDemasiado(0, 0, TOLERANCIA_DEL_DEDO_PX, 0)).toBe(false);
  });
});

describe('moverEnLista — mover una tienda dentro del día', () => {
  const dia = ['16PQA', '01TPS', '02SCL', '62PLD'];

  it('bajando, queda después de la de destino (como dice la línea azul)', () => {
    expect(moverEnLista(dia, 0, 2)).toEqual(['01TPS', '02SCL', '16PQA', '62PLD']);
  });

  it('subiendo, queda antes de la de destino', () => {
    expect(moverEnLista(dia, 3, 1)).toEqual(['16PQA', '62PLD', '01TPS', '02SCL']);
  });

  it('a la primera y a la última posición', () => {
    expect(moverEnLista(dia, 2, 0)).toEqual(['02SCL', '16PQA', '01TPS', '62PLD']);
    expect(moverEnLista(dia, 0, 3)).toEqual(['01TPS', '02SCL', '62PLD', '16PQA']);
  });

  it('soltar sobre sí misma o fuera de la lista no cambia nada', () => {
    expect(moverEnLista(dia, 1, 1)).toEqual(dia);
    expect(moverEnLista(dia, 1, 4)).toEqual(dia);
    expect(moverEnLista(dia, -1, 2)).toEqual(dia);
  });

  it('no modifica la lista original', () => {
    const original = [...dia];
    moverEnLista(dia, 0, 3);
    expect(dia).toEqual(original);
  });
});
