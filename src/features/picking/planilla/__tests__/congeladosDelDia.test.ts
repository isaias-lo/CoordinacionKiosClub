import { describe, it, expect } from 'vitest';
import {
  carriles, diaDeCongelados, esDeCongelados, filasDeCongelados, filtrarCongelados, resumenPorPersona, sinMovimiento,
  tipoDeCongelados,
} from '../congeladosDelDia';
import type { MovimientoOdoo } from '../desdeOdoo';

// Movimientos reales del martes 29/12/2026 (horas de Odoo, en UTC: Chile está en UTC-3).
const DIA = '2026-12-29';
const mov = (ref: string, cod: string, cuenta: string, tanda: string, a: string, v: string, lineas: number,
  p: Partial<MovimientoOdoo> = {}): MovimientoOdoo => ({
  ref, origin: `Abastecimiento Congelados ${cod} 29/12/2026`, estado: 'done', registros: lineas,
  responsable: cuenta, asignadoEn: `${DIA} ${a}`, validadoEn: `${DIA} ${v}`, dia: DIA,
  toLocation: cod, partner: 'KIOSCLUB AMERICAN SUPERMARKET SPA', tanda, ...p,
});
const MI = 'Movimiento interno', MP = 'Mario Patiño';
const CRUDOS: MovimientoOdoo[] = [
  mov('99REC/DT/167244', '75PUC', MI, 'BATCH/DT/79561', '12:07:07', '12:12:53', 1),
  mov('99REC/DT/167205', '58TAM', MI, 'BATCH/DT/79834', '16:10:52', '16:20:03', 16),
  mov('99REC/DT/167186', '10TRQ', MI, 'BATCH/DT/79842', '16:20:29', '16:38:31', 24),
  mov('99REC/DT/167162', '12LAS', MP, 'BATCH/DT/79867', '16:54:48', '17:21:44', 27),
  mov('99REC/DT/167168', '07CCR', MP, 'BATCH/DT/79869', '16:56:57', '17:52:36', 30),
  mov('99REC/DT/167270', '62PLD', MP, 'BATCH/DT/79872', '16:57:27', '18:06:14', 28),
  mov('99REC/DT/167200', '14PF', MP, 'BATCH/DT/79871', '16:57:17', '18:19:23', 26),
  mov('99REC/DT/167133', '13PIE', MP, 'BATCH/DT/79870', '16:57:07', '17:37:59', 31),
];
// La dueña de cada cuenta en Congelados ese día (Ajustes): Movimiento interno → Joe desde el 21/12.
const DUENA: Record<string, string> = { [MI]: 'Joe Idrovo', [MP]: 'Haisemberg Garmendia' };
const persona = (cuenta: string) => DUENA[cuenta] ?? '';

describe('esDeCongelados', () => {
  it('solo lo de Congelados asignado o hecho, sin auditorías', () => {
    expect(esDeCongelados({ origin: 'Abastecimiento Congelados 67ACH 29/12/2026', estado: 'done' })).toBe(true);
    expect(esDeCongelados({ origin: 'Abastecimiento Congelados 67ACH 29/12/2026', estado: 'assigned' })).toBe(true);
    expect(esDeCongelados({ origin: 'Abastecimiento Congelados 67ACH 29/12/2026', estado: 'cancel' })).toBe(false);
    expect(esDeCongelados({ origin: 'AUDITORIA Abastecimiento Congelados 67ACH 29/12/2026', estado: 'done' })).toBe(false);
    expect(esDeCongelados({ origin: 'Abastecimiento Comida 67ACH 29/12/2026', estado: 'done' })).toBe(false);
    // Los agregados de congelados también (30/12/2026): el «Agregado helado Congelados» de 65POF.
    expect(esDeCongelados({ origin: 'Agregado helado Congelados 65POF 30/12/2026', estado: 'done' })).toBe(true);
  });
});

describe('filasDeCongelados', () => {
  it('una fila por movimiento, en el orden en que se asignaron, con la persona y los minutos', () => {
    const filas = filasDeCongelados(CRUDOS, DIA, { persona });
    expect(filas.map(f => f.cod)).toEqual(['75PUC', '58TAM', '10TRQ', '12LAS', '07CCR', '13PIE', '14PF', '62PLD']);
    const tps = filas[0];
    expect(tps).toMatchObject({ persona: 'Joe Idrovo', cuenta: MI, tanda: 'BATCH/DT/79561', minutos: 5, registros: 1 });
  });

  it('marca en paralelo las cinco tandas que Haisemberg abrió entre las 13:54 y las 13:57', () => {
    const filas = filasDeCongelados(CRUDOS, DIA, { persona });
    const par = filas.filter(f => f.enParalelo).map(f => f.cod).sort();
    expect(par).toEqual(['07CCR', '12LAS', '13PIE', '14PF', '62PLD']);
  });

  it('una que empieza justo cuando termina la anterior no está en paralelo (58TAM → 10TRQ a las 13:20)', () => {
    const filas = filasDeCongelados(CRUDOS, DIA, { persona });
    expect(filas.find(f => f.cod === '58TAM')?.enParalelo).toBe(false);
    expect(filas.find(f => f.cod === '10TRQ')?.enParalelo).toBe(false);
  });

  it('la lista sale de Odoo: una tienda fuera del calendario aparece igual, marcada', () => {
    const cal = ['58TAM', '10TRQ', '12LAS', '07CCR', '62PLD', '14PF', '13PIE'];
    const filas = filasDeCongelados(CRUDOS, DIA, { persona, calendario: cal });
    expect(filas.find(f => f.cod === '75PUC')?.fueraDelCalendario).toBe(true);
    expect(filas.filter(f => f.fueraDelCalendario)).toHaveLength(1);
  });

  it('sin calendario (un día pasado) no marca nada como fuera', () => {
    expect(filasDeCongelados(CRUDOS, DIA, { persona, calendario: null }).some(f => f.fueraDelCalendario)).toBe(false);
  });

  it('las unidades van solo en lo validado; en curso no tiene minutos ni unidades', () => {
    const enCurso = mov('99REC/DT/167999', '67ACH', MI, 'BATCH/DT/79900', '13:44:31', '13:44:31', 90,
      { estado: 'assigned', validadoEn: null });
    const unidades = new Map([['99REC/DT/167244', 6], ['99REC/DT/167999', 566]]);
    const filas = filasDeCongelados([...CRUDOS, enCurso], DIA, { persona, unidades });
    expect(filas.find(f => f.cod === '75PUC')?.unidades).toBe(6);
    expect(filas.find(f => f.cod === '67ACH')).toMatchObject({ unidades: null, minutos: null, validadoEn: null });
  });

  it('deja fuera lo de otro día, lo de Seco y lo repetido; sin nombre, la cuenta', () => {
    const filas = filasDeCongelados([
      ...CRUDOS.slice(0, 1), CRUDOS[0],
      mov('99REC/DT/1', '01TPS', MI, 'B', '12:00:00', '12:10:00', 3, { dia: '2026-12-28' }),
      mov('99REC/DT/2', '01TPS', MI, 'B', '12:00:00', '12:10:00', 3, { origin: 'Abastecimiento Comida 01TPS 29/12/2026' }),
    ], DIA, { persona: () => '' });
    expect(filas).toHaveLength(1);
    expect(filas[0].persona).toBe(MI);
  });
});

describe('resumenPorPersona', () => {
  it('las horas son la unión: las cinco tandas en paralelo cuentan 1 h 25, no 4 h 34', () => {
    const r = resumenPorPersona(filasDeCongelados(CRUDOS.slice(3), DIA, { persona }));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ persona: 'Haisemberg Garmendia', tiendas: 5, lineas: 142, minutos: 85 });
    const suma = filasDeCongelados(CRUDOS.slice(3), DIA, { persona }).reduce((t, f) => t + (f.minutos ?? 0), 0);
    expect(suma).toBe(274);
  });

  it('una tarjeta por persona, en el orden en que empezaron, con desde y hasta', () => {
    const r = resumenPorPersona(filasDeCongelados(CRUDOS, DIA, { persona }));
    expect(r.map(p => p.persona)).toEqual(['Joe Idrovo', 'Haisemberg Garmendia']);
    expect(r[0]).toMatchObject({ cuentas: [MI], tiendas: 3, lineas: 41, desde: `${DIA} 12:07:07`, hasta: `${DIA} 16:38:31` });
    expect(r[0].minutos).toBe(5 + 10 + 18);
  });

  it('sin unidades todavía, el total es null y no un cero que parezca dato', () => {
    expect(resumenPorPersona(filasDeCongelados(CRUDOS, DIA, { persona }))[0].unidades).toBeNull();
  });
});

describe('sinMovimiento, filtrar y carriles', () => {
  it('sinMovimiento: las del calendario sin ninguna fila', () => {
    const filas = filasDeCongelados(CRUDOS, DIA, { persona });
    expect(sinMovimiento(['58TAM', '43cur ', '75PUC'], filas)).toEqual(['43CUR']);
    expect(sinMovimiento(null, filas)).toEqual([]);
  });

  it('el buscador encuentra por tienda, persona (sin tildes) y cuenta', () => {
    const filas = filasDeCongelados(CRUDOS, DIA, { persona });
    expect(filtrarCongelados(filas, '75puc').map(f => f.cod)).toEqual(['75PUC']);
    expect(filtrarCongelados(filas, 'joe')).toHaveLength(3);
    expect(filtrarCongelados(filas, 'patino')).toHaveLength(5);
    expect(filtrarCongelados(filas, '')).toHaveLength(8);
  });

  it('carriles: las tandas abiertas a la vez van una debajo de otra', () => {
    const filas = filasDeCongelados(CRUDOS.slice(3), DIA, { persona });
    const c = carriles(filas);
    expect(new Set(filas.map(f => c.get(f.ref))).size).toBe(5);
    const seguidas = carriles(filasDeCongelados(CRUDOS.slice(1, 3), DIA, { persona }));
    expect([...seguidas.values()]).toEqual([0, 0]);
  });
});

describe('diaDeCongelados', () => {
  it('el martes 29/12 es MA, y el domingo es DO: no se pliega al lunes como en Seco', () => {
    expect(diaDeCongelados('2026-12-29')).toBe('MA');
    expect(diaDeCongelados('2026-12-27')).toBe('DO');
    expect(diaDeCongelados('2026-12-18')).toBe('VI');
  });

  it('una fecha que no existe no inventa un día', () => {
    expect(diaDeCongelados('2026-02-30')).toBeNull();
    expect(diaDeCongelados('hoy')).toBeNull();
  });
});

describe('el nombre elegido para la tanda (30/12/2026)', () => {
  it('marca qué filas tienen nombre elegido y cuáles son de la dueña de la cuenta', () => {
    const elegidas = new Set(['BATCH/DT/79867']);
    const filas = filasDeCongelados(CRUDOS, DIA, {
      persona: (c, tanda) => (tanda && elegidas.has(tanda) ? 'Christian Flores' : persona(c)),
      elegido: (_c, tanda) => !!tanda && elegidas.has(tanda),
    });
    expect(filas.find(f => f.cod === '12LAS')).toMatchObject({ persona: 'Christian Flores', elegido: true });
    expect(filas.find(f => f.cod === '07CCR')).toMatchObject({ persona: 'Haisemberg Garmendia', elegido: false });
  });

  it('sin la función, ninguno se da por elegido', () => {
    expect(filasDeCongelados(CRUDOS, DIA, { persona }).every(f => !f.elegido)).toBe(true);
  });
});

describe('el agregado se nombra (30/12/2026)', () => {
  it('el abastecimiento de siempre no lleva marca, tampoco con Urgencia, Apertura o un paréntesis al final', () => {
    expect(tipoDeCongelados('Abastecimiento Congelados 65POF 30/12/2026')).toBeNull();
    expect(tipoDeCongelados('Urgencia Congelados - 20CTC 19/12/2026')).toBeNull();
    expect(tipoDeCongelados('Abastecimiento Apertura Congelados 62PLD 01/10/2026')).toBeNull();
    expect(tipoDeCongelados('Abastecimiento Congelados 58TAM 16/12/2026 (MOV RECUPERADO)')).toBeNull();
  });

  it('los orígenes reales de noviembre y diciembre, con su nombre corto', () => {
    expect(tipoDeCongelados('Agregado helado Congelados 65POF 30/12/2026')).toBe('Agregado helado');
    expect(tipoDeCongelados('Agregado Congelados 34SMB 23/12/2026')).toBe('Agregado');
    expect(tipoDeCongelados('Agregado Congelados Cinnamon 37VIÑ 05/11/2026')).toBe('Agregado Cinnamon');
    expect(tipoDeCongelados('Agregado Cheaf Congelados 31TLC 07/12/2026')).toBe('Agregado Cheaf');
    expect(tipoDeCongelados('Agregado de bolsas con congelados 20CTC 03/11/2026')).toBe('Agregado de bolsas');
    expect(tipoDeCongelados('Abastecimiento Emergencia 58TAM con Congelados 16/12/2026')).toBe('Emergencia');
  });

  it('un texto largo se corta, y sin nada que decir queda «Agregado»', () => {
    const largo = tipoDeCongelados('Agregado helados de temporada para la vitrina nueva 65POF 30/12/2026') ?? '';
    expect(largo.length).toBeLessThanOrEqual(24);
    expect(largo.endsWith('…')).toBe(true);
    expect(tipoDeCongelados('FC helados 65POF 30/12/2026')).toBe('FC helados');
    expect(tipoDeCongelados('Abastecimiento con Congelados 65POF 30/12/2026')).toBe('Agregado');
  });

  // El 30/12, 56PZA y 65POF tuvieron el abastecimiento y el agregado en la misma tanda, con las mismas horas.
  const D30 = '2026-12-30';
  const m30 = (ref: string, origin: string, cod: string, cuenta: string, tanda: string, a: string, v: string, lineas: number) =>
    mov(ref, cod, cuenta, tanda, a, v, lineas, { origin, dia: D30, asignadoEn: `${D30} ${a}`, validadoEn: `${D30} ${v}` });
  const DIA30: MovimientoOdoo[] = [
    m30('99REC/DT/167524', 'Abastecimiento Congelados 56PZA 30/12/2026', '56PZA', MI, 'BATCH/DT/80509', '14:27:57', '14:38:44', 8),
    m30('99REC/DT/167693', 'Agregado helado Congelados 56PZA 30/12/2026', '56PZA', MI, 'BATCH/DT/80509', '14:27:57', '14:38:44', 9),
    m30('99REC/DT/167603', 'Abastecimiento Congelados 65POF 30/12/2026', '65POF', MP, 'BATCH/DT/80511', '14:30:53', '14:41:44', 9),
    m30('99REC/DT/167692', 'Agregado helado Congelados 65POF 30/12/2026', '65POF', MP, 'BATCH/DT/80511', '14:30:53', '14:41:44', 9),
  ];

  it('las dos filas de la misma tienda se distinguen: una sin marca y la otra «Agregado helado»', () => {
    const filas = filasDeCongelados(DIA30, D30, { persona });
    for (const cod of ['56PZA', '65POF']) {
      const xs = filas.filter(f => f.cod === cod);
      expect(xs.map(f => f.tipo).sort()).toEqual(['Agregado helado', null]);
    }
    expect(filas.find(f => f.ref === '99REC/DT/167692')?.origen).toBe('Agregado helado Congelados 65POF 30/12/2026');
  });

  it('el buscador encuentra los agregados por su marca', () => {
    const filas = filasDeCongelados(DIA30, D30, { persona });
    expect(filtrarCongelados(filas, 'agregado').map(f => f.ref).sort()).toEqual(['99REC/DT/167692', '99REC/DT/167693']);
  });
});
