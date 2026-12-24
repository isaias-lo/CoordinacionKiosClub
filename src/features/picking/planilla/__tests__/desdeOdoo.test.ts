import { describe, it, expect } from 'vitest';
import { aunSinDar, movimientosDesdeOdoo, type MovimientoOdoo } from '../desdeOdoo';

const NOMBRES = { 'Pickers 15': 'Cristobal Labra', 'Pickers 1': 'Maria Camila' };
const HOY = '2026-11-03';

function crudo(p: Partial<MovimientoOdoo>): MovimientoOdoo {
  return {
    ref: '99REC/DT/146059', origin: 'Abastecimiento Comida 27MCH 03/11/2026',
    estado: 'done', registros: 134, responsable: 'Pickers 1',
    asignadoEn: '2026-11-03 11:51:12', validadoEn: '2026-11-03 13:52:10', dia: HOY,
    toLocation: '', partner: '', ...p,
  };
}
/** Todas las tiendas piden hoy, salvo las que se pasen distinto. */
function dias(extra: Record<string, string> = {}): Map<string, string> {
  const m = new Map<string, string>();
  for (const cod of ['27MCH', '23PEÑ', '34SMB', '56PZA', '01TPS']) m.set(cod, HOY);
  for (const [cod, d] of Object.entries(extra)) m.set(cod, d);
  return m;
}

describe('movimientosDesdeOdoo', () => {
  it('con duenoDelDia, cada movimiento lleva a quien armaba Seco con la cuenta ESE día', () => {
    // Pickers 1 cambió de manos: el día de antes sigue siendo de quien la usaba.
    const quien = (cuenta: string, dia: string) =>
      cuenta === 'Pickers 1' ? (dia < '2026-11-30' ? 'Maria Camila Gonzalez' : 'Marjorie Arriagada') : '';
    const [antes] = movimientosDesdeOdoo([crudo({})], NOMBRES, dias(), quien);
    expect(antes.picker).toBe('Maria Camila Gonzalez');
    const [despues] = movimientosDesdeOdoo([crudo({ dia: '2026-11-30' })], NOMBRES, dias({ '27MCH': '2026-11-30' }), quien);
    expect(despues.picker).toBe('Marjorie Arriagada');
  });

  it('con duenoDelDia y sin nadie para la cuenta, sale la cuenta cruda como siempre', () => {
    const [m] = movimientosDesdeOdoo([crudo({ responsable: 'Pickers 99' })], NOMBRES, dias(), () => '');
    expect(m.picker).toBe('Pickers 99');
  });

  it('saca el código, la sección y el nombre traducido', () => {
    const [m] = movimientosDesdeOdoo([crudo({})], NOMBRES, dias());
    expect(m.cod).toBe('27MCH');
    expect(m.seccion).toBe('Comida');
    expect(m.picker).toBe('Maria Camila');
    expect(m.registros).toBe(134);
    expect(m.estado).toBe('done');
  });

  it('descarta la auditoría aunque venga con la errata «AUDIOTORIA»', () => {
    // El caso real del 19/11/2026: 53VAL Comida tenía el movimiento de Pickers 16 (89 líneas,
    // quien pickeó) y su gemelo de auditoría con Movimiento interno. El `not ilike 'AUDITORIA'`
    // de la consulta no vio la errata, la celda quedó con dos personas y el registro de olas
    // saltó la fila.
    const movs = movimientosDesdeOdoo([
      crudo({ origin: 'Abastecimiento Comida 27MCH 03/11/2026', responsable: 'Pickers 1' }),
      crudo({ origin: 'AUDIOTORIA Abastecimiento Comida 27MCH 03/11/2026',
              responsable: 'Pickers 15', ref: '99REC/DT/153399' }),
      crudo({ origin: 'AUDITORIA Abastecimiento Comida 27MCH 03/11/2026',
              responsable: 'Pickers 15', ref: '99REC/DT/153400' }),
    ], NOMBRES, dias());
    expect(movs).toHaveLength(1);
    expect(movs[0].picker).toBe('Maria Camila');
  });

  it('un código con Ñ se reconoce', () => {
    const [m] = movimientosDesdeOdoo(
      [crudo({ origin: 'Abastecimiento Aseo 23PEÑ 03/11/2026', responsable: 'Pickers 15' })],
      NOMBRES, dias());
    expect(m.cod).toBe('23PEÑ');
    expect(m.picker).toBe('Cristobal Labra');
  });

  it('la grafía ASCII de la Ñ se canoniza: 23PEN cae en la tienda 23PEÑ', () => {
    // ESTE es el caso que obliga a usar `resolveStoreCode` y no `extractStoreCode`. El test de
    // arriba pasa el código ya con Ñ, así que pasaría igual sin canonizar: no prueba nada.
    // Odoo escribe a veces «23PEN», y sin canonizar el movimiento no calzaría con ninguna tienda
    // del día: caería en `fueraDelCalendario` y 23PEÑ saldría «sin carga» teniéndola.
    // Comprobado: `canonicalStoreCode('23PEN')` devuelve `'23PEÑ'`.
    const desdeDestino = movimientosDesdeOdoo(
      [crudo({ origin: 'Abastecimiento Aseo 03/11/2026', toLocation: '23PEN' })], NOMBRES, dias());
    expect(desdeDestino[0].cod).toBe('23PEÑ');

    const desdeOrigin = movimientosDesdeOdoo(
      [crudo({ origin: 'Abastecimiento Aseo 23PEN 03/11/2026' })], NOMBRES, dias());
    expect(desdeOrigin[0].cod).toBe('23PEÑ');
  });

  it('Congelados no es de esta planilla y se deja fuera', () => {
    expect(movimientosDesdeOdoo(
      [crudo({ origin: 'Abastecimiento Congelados 01TPS 03/11/2026' })], NOMBRES, dias()),
    ).toHaveLength(0);
  });

  it('un origin sin sección ni código se descarta en vez de inventar', () => {
    expect(movimientosDesdeOdoo(
      [crudo({ origin: 'Merma Abastecimiento 14PF/INT/02745' })], NOMBRES, dias()),
    ).toHaveLength(0);
  });

  it('una cuenta sin persona en el catálogo sale con su nombre crudo, no vacía', () => {
    // 34SMB usa la cuenta genérica «Abastecimiento»; 04PDG, un usuario llamado «06MQH».
    const [m] = movimientosDesdeOdoo(
      [crudo({ origin: 'Abastecimiento Hogar 34SMB 03/11/2026', responsable: 'Abastecimiento' })],
      NOMBRES, dias());
    expect(m.picker).toBe('Abastecimiento');
  });

  it('sin responsable el picker queda vacío', () => {
    const [m] = movimientosDesdeOdoo(
      [crudo({ origin: 'Abastecimiento Comida 56PZA 03/11/2026', responsable: '' })],
      NOMBRES, dias());
    expect(m.picker).toBe('');
  });
});

describe('movimientosDesdeOdoo: cada tienda solo toma los movimientos de SU día', () => {
  it('una apertura toma los de su día y no los de hoy', () => {
    // 62PLD abre: sus movimientos están fechados el 30/10 aunque la planilla sea del 03/11.
    const d = dias({ '62PLD': '2026-10-30' });
    const out = movimientosDesdeOdoo([
      crudo({ origin: 'Abastecimiento Apertura Hogar 1 - 62PLD 30/10/2026',
              registros: 60, responsable: '', dia: '2026-10-30' }),
    ], NOMBRES, d);
    expect(out).toHaveLength(1);
    expect(out[0].cod).toBe('62PLD');
    expect(out[0].seccion).toBe('Hogar');   // «Abastecimiento Apertura Hogar» también se reconoce
  });

  it('un movimiento del día de la apertura NO se le cuenta a una tienda normal', () => {
    // Al traer el 30/10 por 62PLD también vienen los movimientos de 27MCH de ese día: no van.
    const d = dias({ '62PLD': '2026-10-30' });
    const out = movimientosDesdeOdoo([
      crudo({ dia: '2026-10-30' }),   // 27MCH, pero del 30/10
    ], NOMBRES, d);
    expect(out).toHaveLength(0);
  });

  it('un movimiento de hoy NO se le cuenta a la tienda de apertura', () => {
    const d = dias({ '62PLD': '2026-10-30' });
    const out = movimientosDesdeOdoo([
      crudo({ origin: 'Abastecimiento Hogar 62PLD 03/11/2026', dia: HOY }),
    ], NOMBRES, d);
    expect(out).toHaveLength(0);
  });

  it('una tienda que no está en el mapa de días se descarta', () => {
    const out = movimientosDesdeOdoo(
      [crudo({ origin: 'Abastecimiento Comida 99XXX 03/11/2026' })], NOMBRES, dias());
    expect(out).toHaveLength(0);
  });
});

describe('movimientosDesdeOdoo: los backorders', () => {
  // El caso real medido el 05/11/2026: al validar, Odoo cerró 148618 con 4 registros y mandó el
  // resto —1 registro— a 148785, con backorder_id apuntando al primero.
  const ORIGINAL = crudo({ ref: '99REC/DT/148618', estado: 'done', registros: 4 });
  const RESTO = crudo({
    ref: '99REC/DT/148785', estado: 'assigned', registros: 1, responsable: '',
    validadoEn: null, backorderDe: '99REC/DT/148618',
  });

  it('lo que no es backorder no trae el campo', () => {
    const [m] = movimientosDesdeOdoo([ORIGINAL], NOMBRES, dias());
    expect(m.backorderDe).toBeUndefined();
  });

  it('el resto dice de qué movimiento quedó y con cuántos registros', () => {
    const out = movimientosDesdeOdoo([ORIGINAL, RESTO], NOMBRES, dias());
    expect(out).toHaveLength(2);
    expect(out[1].backorderDe).toEqual({ ref: '99REC/DT/148618', registros: 4 });
  });

  it('el índice se arma antes de descartar: un original ANULADO igual da su número', () => {
    // El original suele estar `done`, pero puede estar `cancel` y entonces no llega a la hoja.
    // Si el índice se armara después del descarte, la etiqueta quedaría sin número justo ahí.
    const out = movimientosDesdeOdoo(
      [{ ...ORIGINAL, estado: 'cancel' }, RESTO], NOMBRES, dias());
    expect(out.find(m => m.ref === '99REC/DT/148785')?.backorderDe)
      .toEqual({ ref: '99REC/DT/148618', registros: 4 });
  });

  it('si el original no vino, sigue marcado como resto pero sin número', () => {
    const [m] = movimientosDesdeOdoo([RESTO], NOMBRES, dias());
    expect(m.backorderDe).toEqual({ ref: '99REC/DT/148618', registros: null });
  });

  it('el original de OTRA tienda no se usa para resolver', () => {
    // El índice es por referencia, que es única en Odoo; esto fija que no se resuelva por
    // tienda o por sección, que sí se repiten.
    const out = movimientosDesdeOdoo([
      crudo({ ref: '99REC/DT/148618', origin: 'Abastecimiento Comida 34SMB 03/11/2026', registros: 4 }),
      { ...RESTO, origin: 'Abastecimiento Comida 27MCH 03/11/2026' },
    ], NOMBRES, dias());
    const resto = out.find(m => m.ref === '99REC/DT/148785');
    expect(resto?.cod).toBe('27MCH');
    expect(resto?.backorderDe).toEqual({ ref: '99REC/DT/148618', registros: 4 });
  });
});

describe('movimientosDesdeOdoo: el nombre de la cuenta', () => {
  it('una cuenta sin dueño sale con su nombre de Odoo, no en blanco', () => {
    // «Isaac Henriquez» quedó sin dueño el 02/12/2026. Con `nombres[c] ?? c` el nombre vacío no
    // caía a la cuenta —un texto vacío no es `null`— y la celda se leía «sin asignar».
    const [m] = movimientosDesdeOdoo([crudo({ responsable: 'Isaac Henriquez' })],
      { ...NOMBRES, 'Isaac Henriquez': '' }, dias());
    expect(m.picker).toBe('Isaac Henriquez');
    expect(m.cuenta).toBe('Isaac Henriquez');
  });
  it('el dueño se encuentra aunque Odoo escriba la cuenta con otras mayúsculas', () => {
    const [m] = movimientosDesdeOdoo([crudo({ responsable: 'Control Interno' })],
      { 'control interno': 'Cristobal Labra' }, dias());
    expect(m.picker).toBe('Cristobal Labra');
  });
});

describe('aunSinDar: lo que sigue a nombre de quien lo creó', () => {
  // 64PTE, 02/12/2026: los movimientos de la apertura nacen a nombre de «Abastecimiento», sin tanda
  // y sin hora, hasta que se le dan a una pistola.
  const recien = { responsable: 'Abastecimiento', asignadoEn: null, enTanda: false, estado: 'assigned' };

  it('con responsable, sin hora y sin tanda, todavía no se le dio a nadie', () => {
    expect(aunSinDar(recien)).toBe(true);
  });
  it('en cuanto tiene tanda, o su hora, ya es de quien lo tiene', () => {
    expect(aunSinDar({ ...recien, enTanda: true })).toBe(false);
    expect(aunSinDar({ ...recien, asignadoEn: '2026-12-02 18:02:00' })).toBe(false);
  });
  it('uno validado conserva su nombre: es el de quien lo cerró', () => {
    expect(aunSinDar({ ...recien, estado: 'done' })).toBe(false);
  });
  it('sin el dato de la tanda no se adivina', () => {
    expect(aunSinDar({ ...recien, enTanda: undefined })).toBe(false);
  });
  it('sin responsable no hay nada que esconder', () => {
    expect(aunSinDar({ ...recien, responsable: '' })).toBe(false);
  });

  it('la Planilla lo muestra sin asignar, sin cuenta y sin hora', () => {
    const [m] = movimientosDesdeOdoo([crudo({ responsable: 'Abastecimiento', asignadoEn: null,
      validadoEn: null, estado: 'assigned', enTanda: false })], NOMBRES, dias());
    expect(m.picker).toBe('');
    expect(m.cuenta).toBeUndefined();
    expect(m.asignadoEn).toBeNull();
  });
  it('y en cuanto se lo dan, sale la persona de la cuenta, con la hora de su tanda', () => {
    const [m] = movimientosDesdeOdoo([crudo({ responsable: 'Pickers 15', asignadoEn: '2026-12-02 18:02:00',
      validadoEn: null, estado: 'assigned', enTanda: true })], NOMBRES, dias());
    expect(m).toMatchObject({ picker: 'Cristobal Labra', cuenta: 'Pickers 15', asignadoEn: '2026-12-02 18:02:00' });
  });
});

describe('movimientosDesdeOdoo: las «Urgencia» (19/12/2026)', () => {
  it('una urgencia entra en la celda de su sección, con la tienda del destino', () => {
    const [m] = movimientosDesdeOdoo([crudo({
      ref: '99REC/DT/164786', origin: 'Urgencia Hogar - 01TPS 19/12/2026', toLocation: '01TPS/Entrada',
    })], NOMBRES, dias());
    expect(m.cod).toBe('01TPS');
    expect(m.seccion).toBe('Hogar');
  });
});

describe('movimientosDesdeOdoo: el tipo de cada movimiento (19/12/2026)', () => {
  it('urgencia, apertura o abastecimiento, por su origen', () => {
    const movs = movimientosDesdeOdoo([
      crudo({ ref: '1', origin: 'Urgencia Comida - 27MCH 03/11/2026' }),
      crudo({ ref: '2', origin: 'Abastecimiento Comida 27MCH 03/11/2026' }),
    ], NOMBRES, dias());
    expect(movs.map(m => m.tipo)).toEqual(['Urgencia', 'Abastecimiento']);
  });
});
