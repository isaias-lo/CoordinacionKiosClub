import { describe, it, expect } from 'vitest';
import {
  analizarBono, claseDeEtiqueta, finDeMes, historicoMensual, lunesDe, mesesEntre, parseParticipantes,
  nombreCorto, rangoDePeriodo, rankingDe, slotsEliminados, type FilaBono,
} from '../rankingBono';

let seq = 0;
// 14:00 UTC = 11:00 en Chile (verano): el día de Chile es el mismo que el de la fecha.
function fila(p: Partial<FilaBono> & { accion: string; detalle?: Record<string, unknown> | null }): FilaBono {
  seq++;
  return {
    id: seq, created_at: p.created_at ?? `2026-12-09T14:${String(seq % 60).padStart(2, '0')}:00Z`,
    actor_id: p.actor_id === undefined ? 'seba' : p.actor_id, actor_name: p.actor_name ?? 'Sebastian',
    accion: p.accion, fuente: p.fuente ?? 'nacional', tienda_cod: p.tienda_cod ?? '39PSB',
    tienda_nombre: p.tienda_nombre ?? 'La Serena', mensaje: p.mensaje ?? null, detalle: p.detalle ?? null,
  };
}
const reg = (slotId: number | null, label: string, peso: number, extra: Partial<FilaBono> = {}) =>
  fila({ accion: 'registrar_item', detalle: { slotId, label, peso }, ...extra });

describe('claseDeEtiqueta', () => {
  it('reconoce las etiquetas de las dos bodegas', () => {
    expect(claseDeEtiqueta('P3')).toBe('pallet');
    expect(claseDeEtiqueta('CH12')).toBe('chocolate');
    expect(claseDeEtiqueta('B2')).toBe('bulto');   // Nacional
    expect(claseDeEtiqueta('2B')).toBe('bulto');   // RM/Costa (orden crudo)
    expect(claseDeEtiqueta('W1')).toBe('web');
  });
  it('deja fuera contenedor, adquisición y basura', () => {
    expect(claseDeEtiqueta('C1')).toBeNull();
    expect(claseDeEtiqueta('A1')).toBeNull();
    expect(claseDeEtiqueta('ítem')).toBeNull();
    expect(claseDeEtiqueta(null)).toBeNull();
  });
});

describe('analizarBono', () => {
  it('la unidad cuenta para quien la pesó primero; repesar no suma', () => {
    const { unidades, registros } = analizarBono([
      reg(1, 'P1', 300, { created_at: '2026-12-09T14:00:00Z' }),
      reg(1, 'P1', 300, { created_at: '2026-12-09T14:01:00Z', actor_id: 'steven', actor_name: 'Steven' }),
    ]);
    expect(unidades).toHaveLength(1);
    expect(unidades[0].actorId).toBe('seba');
    expect(registros.map(r => r.motivo)).toEqual(['cuenta', 'repetido']);
    expect(registros[1].primero).toBe('Sebastian');
  });

  it('el orden de llegada de las filas no cambia quién se la lleva', () => {
    const a = reg(1, 'P1', 300, { created_at: '2026-12-09T14:05:00Z', actor_id: 'steven', actor_name: 'Steven' });
    const b = reg(1, 'P1', 300, { created_at: '2026-12-09T14:00:00Z' });
    expect(analizarBono([a, b]).unidades[0].actorId).toBe('seba');
  });

  it('sin peso no cuenta, y quien lo pesa después se lo lleva', () => {
    const { unidades, registros } = analizarBono([
      reg(2, 'P1', 0, { created_at: '2026-12-09T14:00:00Z' }),
      reg(2, 'P1', 250, { created_at: '2026-12-09T14:02:00Z', actor_id: 'daniel', actor_name: 'Daniel' }),
    ]);
    expect(registros[0].motivo).toBe('sin_peso');
    expect(unidades.map(u => u.actorId)).toEqual(['daniel']);
  });

  it('web / retiro cuenta aunque no tenga peso', () => {
    const { unidades } = analizarBono([reg(3, 'W1', 0)]);
    expect(unidades[0].clase).toBe('web');
  });

  it('lo eliminado no cuenta, salvo que el borrado se revierta', () => {
    const borrado = [
      reg(4, 'B1', 10, { created_at: '2026-12-09T14:00:00Z' }),
      fila({ accion: 'eliminar_item', created_at: '2026-12-09T14:10:00Z', detalle: { slotId: 4, label: 'B1' } }),
    ];
    expect(analizarBono(borrado).unidades).toHaveLength(0);
    expect(analizarBono(borrado).registros[0].motivo).toBe('eliminado');
    const revertido = [...borrado,
      fila({ accion: 'revertir', created_at: '2026-12-09T14:11:00Z', mensaje: 'Revirtió el borrado de B1 en 39PSB', detalle: { slotId: 4 } })];
    expect(analizarBono(revertido).unidades).toHaveLength(1);
  });

  it('revertir una suma no restaura nada', () => {
    const filas = [
      fila({ accion: 'eliminar_item', created_at: '2026-12-09T14:10:00Z', detalle: { slotId: 5 } }),
      fila({ accion: 'revertir', created_at: '2026-12-09T14:11:00Z', detalle: { slotId: 5, revierte: 'suma' } }),
    ];
    expect(slotsEliminados(filas).has(5)).toBe(true);
  });

  it('lo sumado o unido a un pallet sigue contando, y la unión aparece en la lista', () => {
    const { unidades, registros } = analizarBono([
      reg(6, 'CH1', 12, { created_at: '2026-12-09T14:00:00Z' }),
      fila({ accion: 'sumar', created_at: '2026-12-09T14:01:00Z', actor_id: 'steven', actor_name: 'Steven',
        detalle: { slotId: 7, label: 'P1', sourceLabel: 'CH1', peso: 12 } }),
    ]);
    expect(unidades).toHaveLength(1);
    expect(registros[1]).toMatchObject({ accion: 'sumar', actorName: 'Steven', sourceLabel: 'CH1', motivo: null });
  });

  it('sin slot o de un tipo fuera del bono no cuenta', () => {
    const { unidades, registros } = analizarBono([reg(null, 'P1', 200), reg(8, 'C1', 50)]);
    expect(unidades).toHaveLength(0);
    expect(registros.map(r => r.motivo)).toEqual(['no_aplica', 'no_aplica']);
  });

  it('el día es el de Chile, no el UTC', () => {
    // 02:30 UTC del 10 = 23:30 del 9 en Chile.
    const { unidades } = analizarBono([reg(9, 'P1', 100, { created_at: '2026-12-10T02:30:00Z' })]);
    expect(unidades[0].dia).toBe('2026-12-09');
  });
});

describe('períodos', () => {
  it('la semana va de lunes a domingo', () => {
    expect(lunesDe('2026-12-10')).toBe('2026-12-07'); // jueves
    expect(lunesDe('2026-12-07')).toBe('2026-12-07'); // lunes
    expect(lunesDe('2026-12-13')).toBe('2026-12-07'); // domingo
    expect(rangoDePeriodo('semana', '2026-12-01')).toEqual({ desde: '2026-11-30', hasta: '2026-12-06' });
  });
  it('mes y día', () => {
    expect(rangoDePeriodo('mes', '2026-02-15')).toEqual({ desde: '2026-02-01', hasta: '2026-02-28' });
    expect(rangoDePeriodo('hoy', '2026-12-10')).toEqual({ desde: '2026-12-10', hasta: '2026-12-10' });
    expect(finDeMes('2028-02')).toBe('2028-02-29');
  });
  it('meses entre dos fechas, cruzando el año', () => {
    expect(mesesEntre('2026-11-02', '2027-01-05')).toEqual(['2026-11', '2026-12', '2027-01']);
  });
});

describe('rankingDe', () => {
  const { unidades } = analizarBono([
    reg(1, 'P1', 300), reg(2, 'P2', 200), reg(3, 'CH1', 10),
    reg(4, 'P1', 250, { actor_id: 'steven', actor_name: 'Steven' }),
    reg(5, '1B', 20, { actor_id: 'steven', actor_name: 'Steven' }),
    reg(6, 'CH2', 10, { actor_id: 'steven', actor_name: 'Steven' }),
    reg(7, 'P3', 100, { actor_id: 'isaias', actor_name: 'Isaias' }),
  ]);

  it('suma por persona y ordena por pallets', () => {
    const r = rankingDe(unidades, '2026-12-01', '2026-12-31', null);
    expect(r.map(f => f.actorId)).toEqual(['seba', 'steven', 'isaias']);
    expect(r[0]).toMatchObject({ pallets: 2, chocolates: 1, totalBultos: 1, kg: 510, puestoPallets: 1, puestoBultos: 2 });
    expect(r[1]).toMatchObject({ pallets: 1, bultos: 1, chocolates: 1, totalBultos: 2, puestoBultos: 1 });
  });

  it('los participantes fijan quién entra, aunque tengan cero', () => {
    const r = rankingDe(unidades, '2026-12-01', '2026-12-31', ['seba', 'steven', 'daniel'], { daniel: 'Daniel' });
    expect(r.map(f => f.actorId)).toEqual(['seba', 'steven', 'daniel']);
    expect(r[2]).toMatchObject({ nombre: 'Daniel', pallets: 0, totalBultos: 0, puestoPallets: 3 });
  });

  it('los empates comparten puesto', () => {
    const r = rankingDe(unidades, '2026-12-01', '2026-12-31', ['steven', 'isaias']);
    expect(r.map(f => f.puestoPallets)).toEqual([1, 1]);
  });

  it('fuera del rango no cuenta', () => {
    expect(rankingDe(unidades, '2026-11-01', '2026-11-30', null)).toEqual([]);
  });

  it('histórico: del mes más reciente al más antiguo', () => {
    const h = historicoMensual(unidades, ['2026-11', '2026-12'], null);
    expect(h.map(m => m.mes)).toEqual(['2026-12', '2026-11']);
    expect(h[1].filas).toEqual([]);
  });
});

describe('parseParticipantes', () => {
  it('lee un arreglo de ids y descarta lo demás', () => {
    expect(parseParticipantes('["a"," b ","a",3]')).toEqual(['a', 'b']);
    expect(parseParticipantes('[]')).toBeNull();
    expect(parseParticipantes('{"a":1}')).toBeNull();
    expect(parseParticipantes('no json')).toBeNull();
    expect(parseParticipantes(null)).toBeNull();
  });
});

describe('nombreCorto', () => {
  it('nombre + primer apellido', () => {
    expect(nombreCorto('Sebastian Antonio Jimenez Gatica')).toBe('Sebastian Jimenez');
    expect(nombreCorto('Steven Plaza')).toBe('Steven Plaza');
    expect(nombreCorto('Christian  Flores')).toBe('Christian Flores');
    expect(nombreCorto('Ana Pérez Soto')).toBe('Ana Pérez');
    expect(nombreCorto('Chocolate')).toBe('Chocolate');
  });
});
