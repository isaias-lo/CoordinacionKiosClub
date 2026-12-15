import { describe, it, expect } from 'vitest';
import { avisosDeBodega, desdeParaReponer, faltantes, filaDesdeSlot, porDia, rotuloDeSlot, textoDeTiendas, textoKg, type SlotPesado } from '../pesadoSinRegistrar';
import { COLUMNAS_DESPACHO } from '../hojaDespacho';

function slot(p: Partial<SlotPesado> = {}): SlotPesado {
  return {
    id: 12284, date: '2026-12-04', store_cod: '16PQA', tipo: 'P', seq: 1, contenido: 'comida',
    peso_kg: 219.5, alto: 1.6, largo: 1.2, ancho: 1, peso_v: 320, estado: 'Listo para despachar',
    refs: '99REC/DT/160001+99REC/DT/160002', batch: 'BATCH/DT/70001',
    created_at: '2026-12-04T18:48:00Z', ...p,
  };
}

describe('faltantes: pesado y sin fila con peso', () => {
  it('con una fila con peso posterior, está registrado', () => {
    expect(faltantes([slot()], [{ picking_slot_id: 12284, peso_kg: 219.5, created_at: '2026-12-04T20:00:00Z' }]))
      .toEqual([]);
  });

  it('sin ninguna fila, falta', () => {
    expect(faltantes([slot()], [])).toHaveLength(1);
  });

  it('una fila sin peso no cuenta: es la que deja Picking al crear el pallet', () => {
    expect(faltantes([slot()], [{ picking_slot_id: 12284, peso_kg: null, created_at: '2026-12-04T19:00:00Z' }]))
      .toHaveLength(1);
  });

  it('una fila MIGRADA con el mismo número de pallet no cuenta', () => {
    // El 20/11 parecía tener 49 pallets registrados: eran filas de agosto con ids del proyecto viejo.
    expect(faltantes([slot()], [{ picking_slot_id: 12284, peso_kg: 145, created_at: '2026-09-28T21:36:00Z' }]))
      .toHaveLength(1);
  });

  it('unas horas antes del pallet sí cuenta: son relojes distintos, no días distintos', () => {
    expect(faltantes([slot()], [{ picking_slot_id: 12284, peso_kg: 219.5, created_at: '2026-12-04T10:00:00Z' }]))
      .toEqual([]);
  });

  it('lo que no está pesado no es un faltante de registro', () => {
    expect(faltantes([slot({ peso_kg: null }), slot({ id: 2, peso_kg: 0 })], [])).toEqual([]);
  });

  it('solo los envases que se pesan y se registran', () => {
    expect(faltantes([slot({ tipo: 'A' }), slot({ id: 3, tipo: 'CH' })], []).map(s => s.id)).toEqual([3]);
  });
});

describe('porDia', () => {
  const faltan = [
    slot({ id: 1, store_cod: '01TPS', tipo: 'CH', seq: 1, peso_kg: 31 }),
    slot({ id: 2, store_cod: '01TPS', tipo: 'P', seq: 4, peso_kg: 198 }),
    slot({ id: 3, store_cod: '16PQA', tipo: 'P', seq: 1, peso_kg: 219.5 }),
    slot({ id: 4, date: '2026-12-03', store_cod: '26ALC', tipo: 'P', seq: 1, peso_kg: 271.5 }),
  ];

  it('agrupa por día, del más reciente al más viejo, y por tienda', () => {
    const r = porDia(faltan);
    expect(r.map(d => d.dia)).toEqual(['2026-12-04', '2026-12-03']);
    expect(r[0]).toMatchObject({ unidades: 3, kg: 448.5 });
    expect(r[0].tiendas.map(t => t.cod)).toEqual(['01TPS', '16PQA']);
  });

  it('cada tienda dice qué unidades le faltan, con el rótulo de Bodega', () => {
    const [d] = porDia(faltan);
    expect(d.tiendas[0]).toEqual({ cod: '01TPS', unidades: 2, kg: 229, rotulos: ['CH1', 'P4'] });
  });
});

describe('rotuloDeSlot', () => {
  it('el mismo rótulo que escribe Bodega en N_PALLET_BULTO', () => {
    expect(rotuloDeSlot({ tipo: 'P', seq: 1 })).toBe('P1');
    expect(rotuloDeSlot({ tipo: 'B', seq: 2 })).toBe('B2');
    expect(rotuloDeSlot({ tipo: 'CH', seq: 3 })).toBe('CH3');
    expect(rotuloDeSlot({ tipo: 'C', seq: 1 })).toBe('C1');
  });
});

describe('filaDesdeSlot: la fila como la arma Bodega', () => {
  const tienda = { tienda: 'PARQUE ARAUCO', region: 'RM', comuna: 'Las Condes', tipo_comuna: 'Urbano' };

  it('tiene las columnas del sistema, en su orden', () => {
    expect(filaDesdeSlot(slot(), tienda, null, '2026-12-05')).toHaveLength(COLUMNAS_DESPACHO.length);
  });

  it('el id lleva el sello del día de DESPACHO, como Registrar', () => {
    const f = filaDesdeSlot(slot(), tienda, null, '2026-12-05');
    expect(f[0]).toBe('P116PQA05122026P');
    expect(f[COLUMNAS_DESPACHO.indexOf('FECHA')]).toBe('04/12/2026');
    expect(f[COLUMNAS_DESPACHO.indexOf('FECHA ARMADO')]).toBe('04/12/2026');
  });

  it('peso, medidas, rótulo, pallet, referencia y batch salen del pallet', () => {
    const f = filaDesdeSlot(slot(), tienda, null, '2026-12-05');
    const col = (n: (typeof COLUMNAS_DESPACHO)[number]) => f[COLUMNAS_DESPACHO.indexOf(n)];
    expect(col('PESO_KG')).toBe(219.5);
    expect(col('TIPO')).toBe('Pallet');
    expect(col('CARGA')).toBe('Comida');
    expect(col('N_PALLET_BULTO')).toBe('P1');
    expect(col('CÓDIGO')).toBe(12284);
    expect(col('REFERENCIA')).toBe('99REC/DT/160001, 99REC/DT/160002');
    expect(col('BATCH')).toBe('BATCH/DT/70001');
  });

  it('sin ruteo, el transporte de Bodega por defecto y sin patente', () => {
    const f = filaDesdeSlot(slot(), tienda, null, '2026-12-05');
    expect(f[COLUMNAS_DESPACHO.indexOf('TRANSPORTE')]).toBe('Luis Fica');
    expect(f[COLUMNAS_DESPACHO.indexOf('PATENTE')]).toBe('');
  });

  it('con el ruteo del día, va el mismo camión que el resto de la tienda', () => {
    const ruteo = { transporte: 'Ortiz', patente: 'RGZJ70', conductor: 'Juan Pérez', ruta: 'R3', supervisor: 'Ana' };
    const f = filaDesdeSlot(slot(), tienda, ruteo, '2026-12-05');
    expect(f[COLUMNAS_DESPACHO.indexOf('TRANSPORTE')]).toBe('Ortiz');
    expect(f[COLUMNAS_DESPACHO.indexOf('PATENTE')]).toBe('RGZJ70');
    expect(f[COLUMNAS_DESPACHO.indexOf('CONDUCTOR')]).toBe('Juan Pérez');
  });

  it('un bulto escribe el número antes de la letra, como su etiqueta', () => {
    expect(filaDesdeSlot(slot({ tipo: 'B', seq: 1 }), tienda, null, '2026-12-05')[0]).toBe('1B16PQA05122026B');
  });
});

describe('avisosDeBodega', () => {
  const d = (dia: string, unidades = 1) => ({ dia, unidades, kg: 10, tiendas: [] });

  it('el día que se trabaja solo avisa si ya se registró', () => {
    expect(avisosDeBodega([d('2026-12-07')], '2026-12-07', false).delDia).toBeNull();
    expect(avisosDeBodega([d('2026-12-07')], '2026-12-07', true).delDia?.dia).toBe('2026-12-07');
  });

  it('de los días anteriores, el más reciente y cuántos más hay', () => {
    const r = avisosDeBodega([d('2026-12-07'), d('2026-12-04'), d('2026-12-02')], '2026-12-07', true);
    expect(r.anterior?.dia).toBe('2026-12-04');
    expect(r.otrosAnteriores).toBe(1);
  });

  it('sin nada pendiente, nada', () => {
    expect(avisosDeBodega([], '2026-12-07', true)).toEqual({ delDia: null, anterior: null, otrosAnteriores: 0 });
  });
});

describe('textos', () => {
  it('los kilos en formato chileno', () => {
    expect(textoKg(2824.8)).toBe('2.824,8 kg');
    expect(textoKg(31)).toBe('31 kg');
  });

  it('una línea por tienda con lo que se va a registrar', () => {
    const [dia] = porDia([slot({ id: 1, store_cod: '01TPS', tipo: 'CH', seq: 1, peso_kg: 31 }),
                          slot({ id: 2, store_cod: '16PQA', tipo: 'P', seq: 1, peso_kg: 219.5 })]);
    expect(textoDeTiendas(dia)).toBe('01TPS: CH1 · 31 kg\n16PQA: P1 · 219,5 kg');
  });
});

describe('desdeParaReponer', () => {
  it('lee la fecha de la URL', () => {
    expect(desdeParaReponer('?reponerDesde=2026-11-08', '2026-12-08')).toBe('2026-11-08');
    expect(desdeParaReponer('?dia=2026-12-04&reponerDesde=2026-11-08', '2026-12-08')).toBe('2026-11-08');
  });

  it('sin el parámetro, o con algo que no es una fecha anterior a hoy, nada', () => {
    expect(desdeParaReponer('', '2026-12-08')).toBeNull();
    expect(desdeParaReponer('?reponerDesde=ayer', '2026-12-08')).toBeNull();
    expect(desdeParaReponer('?reponerDesde=2026-12-09', '2026-12-08')).toBeNull();
    expect(desdeParaReponer(null, '2026-12-08')).toBeNull();
  });
});
