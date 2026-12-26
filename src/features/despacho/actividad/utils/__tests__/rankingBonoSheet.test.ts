import { describe, it, expect } from 'vitest';
import { analizarBono, type FilaBono } from '../rankingBono';
import {
  idDePlanilla, pestanaDiaria, pestanaMensual, pestanaParticipantes, pestanaRegistros, pestanaSemanal, pestanasBono,
  type PestanaBono,
} from '../rankingBonoSheet';

let seq = 0;
function fila(p: Partial<FilaBono> & { accion: string }): FilaBono {
  seq++;
  return {
    id: seq, created_at: p.created_at ?? '2026-12-09T14:00:00Z',
    actor_id: p.actor_id === undefined ? 'seba' : p.actor_id, actor_name: p.actor_name ?? 'Sebastian',
    accion: p.accion, fuente: p.fuente ?? 'nacional', tienda_cod: '39PSB', tienda_nombre: 'La Serena',
    mensaje: p.mensaje ?? null, detalle: p.detalle ?? null,
  };
}
const reg = (slotId: number, label: string, peso: number, extra: Partial<FilaBono> = {}) =>
  fila({ accion: 'registrar_item', detalle: { slotId, label, peso, contenido: 'comida' }, ...extra });
const STEVEN = { actor_id: 'steven', actor_name: 'Steven' };
const ISAIAS = { actor_id: 'isaias', actor_name: 'Isaias' };

/** Una fila como objeto { encabezado: valor }, para no depender del orden de las columnas. */
const comoObjeto = (p: PestanaBono, i: number) => Object.fromEntries(p.encabezados.map((h, j) => [h, p.filas[i][j]]));
const buscar = (p: PestanaBono, campo: string, valor: unknown) => {
  const j = p.encabezados.indexOf(campo);
  const i = p.filas.findIndex(f => f[j] === valor);
  return i < 0 ? null : comoObjeto(p, i);
};

// 9 dic (miércoles) y 10 dic; 14:00 UTC = 11:00 en Chile.
const filas = [
  reg(1, 'P1', 300, { created_at: '2026-12-09T13:00:00Z' }),
  reg(2, 'P2', 200, { created_at: '2026-12-09T15:00:00Z' }),
  reg(3, 'CH1', 10, { created_at: '2026-12-09T15:30:00Z' }),
  reg(1, 'P1', 300, { created_at: '2026-12-09T16:00:00Z', ...STEVEN }),          // repetido
  reg(4, '2B', 20, { created_at: '2026-12-09T14:00:00Z', ...STEVEN }),
  fila({ accion: 'unificar', created_at: '2026-12-09T16:10:00Z', ...STEVEN, detalle: { slotId: 4, label: 'P1', sourceLabel: 'P3', peso: 400 } }),
  reg(5, 'P1', 500, { created_at: '2026-12-09T14:00:00Z', ...ISAIAS }),          // jefatura
  reg(6, 'P3', 250, { created_at: '2026-12-10T14:00:00Z' }),
  reg(7, 'W1', 0, { created_at: '2026-12-10T14:05:00Z', ...STEVEN }),
];
const { unidades, registros } = analizarBono(filas);
const participan = new Set(['seba', 'steven']);

describe('pestanaRegistros', () => {
  const p = pestanaRegistros(registros, participan);

  it('trae TODO, también a quien no participa, con su motivo', () => {
    expect(p.filas).toHaveLength(filas.length);
    expect(buscar(p, 'Asistente', 'Isaias')).toMatchObject({ 'Participa del bono': 'No', 'Cuenta para el bono': 'No', Estado: 'Suma' });
  });

  it('dice por qué un repetido no suma y quién se lo llevó', () => {
    const j = p.encabezados.indexOf('Estado');
    const fila = p.filas.find(f => f[j] === 'Repetido')!;
    expect(fila[p.encabezados.indexOf('Por qué')]).toBe('Ya lo había registrado Sebastian');
    expect(fila[p.encabezados.indexOf('Cuenta para el bono')]).toBe('No');
  });

  it('la más reciente arriba, con semana y mes', () => {
    expect(comoObjeto(p, 0)).toMatchObject({ Fecha: '2026-12-10', 'Semana (lunes)': '2026-12-07', Mes: '2026-12', Tipo: 'Web / retiro' });
  });

  it('las uniones salen como «origen → destino»', () => {
    expect(buscar(p, 'Tipo', 'Unión')).toMatchObject({ Ítem: 'P3 → P1', Estado: 'Solo registro' });
  });
});

describe('pestanaDiaria', () => {
  const p = pestanaDiaria(unidades, registros, participan);

  it('una fila por día y persona; sin la jefatura', () => {
    expect(p.filas).toHaveLength(4);
    expect(p.encabezados.includes('Asistente')).toBe(true);
    expect(p.filas.some(f => f.includes('Isaias'))).toBe(false);
  });

  it('peso, cantidades y ritmo del día', () => {
    const j = p.encabezados.indexOf('Fecha');
    const k = p.encabezados.indexOf('Asistente');
    const i = p.filas.findIndex(f => f[j] === '2026-12-09' && f[k] === 'Sebastian');
    expect(comoObjeto(p, i)).toMatchObject({
      Pallets: 2, 'Kg pallets': 500, 'Kg promedio por pallet': 250, Chocolates: 1, 'Total bultos': 1,
      'Kg bultos': 10, 'Kg total': 510, 'Primer pesaje': '10:00', 'Último pesaje': '12:30',
      'Horas (primer a último)': 2.5, 'Unidades por hora': 1.2, 'Kg por hora': 204,
    });
  });

  it('uniones y repetidos van con quien los hizo', () => {
    const j = p.encabezados.indexOf('Fecha');
    const k = p.encabezados.indexOf('Asistente');
    const i = p.filas.findIndex(f => f[j] === '2026-12-09' && f[k] === 'Steven');
    expect(comoObjeto(p, i)).toMatchObject({ 'Bultos hogar': 1, Uniones: 1, Repetidos: 1, Pallets: 0, 'Kg promedio por pallet': null });
  });

  it('un solo pesaje no inventa un ritmo', () => {
    const j = p.encabezados.indexOf('Fecha');
    const i = p.filas.findIndex(f => f[j] === '2026-12-10' && f.includes('Steven'));
    expect(comoObjeto(p, i)).toMatchObject({ 'Web / retiro': 1, 'Horas (primer a último)': null, 'Kg por hora': null });
  });

  it('el día más reciente arriba', () => {
    expect(p.filas[0][0]).toBe('2026-12-10');
  });
});

describe('pestanaMensual y pestanaSemanal', () => {
  const m = pestanaMensual(unidades, registros, participan);

  it('puestos, % del equipo, días y mejor día', () => {
    expect(buscar(m, 'Asistente', 'Sebastian')).toMatchObject({
      Mes: '2026-12', 'Puesto pallets': 1, 'Puesto kg': 1, Pallets: 3, 'Kg total': 760,
      'Días trabajados': 2, 'Pallets por día': 1.5, 'Mejor día (kg)': 510, 'Fecha mejor día': '2026-12-09',
      'Máx. pallets en un día': 2, '% del kg del equipo': 97.4,
    });
    expect(buscar(m, 'Asistente', 'Steven')).toMatchObject({ 'Puesto bultos': 1, 'Total bultos': 2, 'Puesto pallets': 2 });
  });

  it('sin lista de participantes entran todos', () => {
    expect(pestanaMensual(unidades, registros, null).filas).toHaveLength(3);
  });

  it('la semana se agrupa por su lunes', () => {
    const s = pestanaSemanal(unidades, registros, participan);
    expect(s.filas.map(f => f[0])).toEqual(['2026-12-07', '2026-12-07']);
  });
});

describe('pestanaParticipantes', () => {
  it('primero los que cuentan', () => {
    const p = pestanaParticipantes(
      [{ id: 'isaias', nombre: 'Isaias', unidades: 900 }, { id: 'seba', nombre: 'Sebastian', unidades: 50 }], participan);
    expect(p.filas).toEqual([['Sebastian', 'Sí', 50], ['Isaias', 'No', 900]]);
  });
});

describe('pestanasBono', () => {
  it('las seis pestañas, con la ficha primero', () => {
    const t = pestanasBono({ unidades, registros, participantes: ['seba'], candidatos: [], copiadoEl: 'x', desde: '2026-09-29', hasta: '2026-12-10' });
    expect(t.map(p => p.titulo)).toEqual(['Cómo se cuenta', 'Resumen mensual', 'Resumen semanal', 'Resumen diario', 'Registros', 'Participantes']);
    expect(t[0].encabezados).toEqual([]);
    // Cada fila tiene tantas celdas como encabezados: una columna corrida rompe el filtro.
    for (const p of t.slice(1)) for (const f of p.filas) expect(f).toHaveLength(p.encabezados.length);
  });
});

describe('idDePlanilla', () => {
  const ID = '1dD9B-kjRmCzjHBTNPV749T65x3UAGtfu7wU1x-oNB60';
  it('acepta el link entero o el id', () => {
    expect(idDePlanilla(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`)).toBe(ID);
    expect(idDePlanilla(`  ${ID} `)).toBe(ID);
  });
  it('rechaza lo que no es una planilla', () => {
    expect(idDePlanilla('https://docs.google.com/document/d/abc/edit')).toBeNull();
    expect(idDePlanilla('hola')).toBeNull();
    expect(idDePlanilla(null)).toBeNull();
  });
});
