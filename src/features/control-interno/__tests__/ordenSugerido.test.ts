import { describe, it, expect } from 'vitest';
import { aplicarOrdenSugerido, cuantasCambian, diaDeSemana, sugerirOrdenDelDia, type SalidaDespacho } from '../ordenSugerido';

// Seis lunes seguidos (y sus martes), dentro de las 26 semanas antes del 21/12/2026.
const LUNES = ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'];
const MARTES = ['2026-11-10', '2026-11-17', '2026-11-24', '2026-12-01', '2026-12-08', '2026-12-15'];
const HASTA = '2026-12-21';
const s = (fecha: string, cod: string, v1: string, v2 = ''): SalidaDespacho => ({ fecha, cod, v1, v2 });

/** A, B y C salen juntas todos los lunes, en el camión que toque esa semana. */
const GRUPO_LUNES = LUNES.flatMap((f, k) => ['A', 'B', 'C'].map(c => s(f, c, k % 2 ? 'TDCV15' : 'PTFZ21')));
const sinZonas = (rm: string[]) => ({ fal: [], costa: [], rm });

describe('sugerirOrdenDelDia — grupos que salen juntos', () => {
  it('las que comparten viaje casi siempre forman un grupo, aunque el camión cambie', () => {
    const solas = LUNES.map(f => s(f, 'D', 'RGZJ70'));
    const r = sugerirOrdenDelDia([...GRUPO_LUNES, ...solas], 'LU', sinZonas(['D', 'A', 'B', 'C']), { hasta: HASTA });
    expect(r.grupos.rm[0]).toMatchObject({ tiendas: ['A', 'B', 'C'], tipo: 'juntas', juntas: 1, salida: 0, primeraVuelta: 1 });
    expect(r.grupos.rm[0].camiones).toEqual(['PTFZ21', 'TDCV15']);
    expect(r.grupos.rm[1]).toMatchObject({ tiendas: ['D'], tipo: 'rotan', juntas: null, salidas: 6 });
    expect(r.dias).toBe(6);
  });

  it('una tienda que va con ellas menos de la mitad de las veces queda como «rota de camión»', () => {
    // E viaja con el grupo 2 de los 6 lunes; los demás, sola.
    const e = LUNES.map((f, k) => s(f, 'E', k < 2 ? (k % 2 ? 'TDCV15' : 'PTFZ21') : 'VSDR91'));
    const r = sugerirOrdenDelDia([...GRUPO_LUNES, ...e], 'LU', sinZonas(['A', 'B', 'C', 'E']), { hasta: HASTA });
    expect(r.grupos.rm.map(g => [g.tipo, g.tiendas])).toEqual([['juntas', ['A', 'B', 'C']], ['rotan', ['E']]]);
  });

  it('la que sale al día siguiente se mide en su día, y no se junta con las del mismo día', () => {
    // F y G están en el calendario del lunes pero salen los martes, juntas.
    const fg = MARTES.flatMap(f => ['F', 'G'].map(c => s(f, c, 'RZBL80')));
    const r = sugerirOrdenDelDia([...GRUPO_LUNES, ...fg], 'LU', sinZonas(['F', 'G', 'A', 'B', 'C']), { hasta: HASTA });
    expect(r.grupos.rm.map(g => [g.tiendas.join(''), g.salida])).toEqual([['ABC', 0], ['FG', 1]]);
  });

  it('con menos de 3 salidas ese día no hay historia: va al final, en el orden en que estaba', () => {
    const h = LUNES.slice(0, 2).map(f => s(f, 'H', 'VKDZ85'));
    const r = sugerirOrdenDelDia([...GRUPO_LUNES, ...h], 'LU', sinZonas(['I', 'H', 'A', 'B', 'C']), { hasta: HASTA });
    expect(r.grupos.rm.slice(-2).map(g => [g.tipo, g.tiendas[0]])).toEqual([['sinHistorial', 'I'], ['sinHistorial', 'H']]);
  });

  it('el enlace promedio no encadena: A–B siempre y B–C casi siempre no meten a C con A', () => {
    // B va en las dos vueltas: con A en la 1.ª todas las semanas y con C en la 2.ª cuatro de cinco.
    const filas = LUNES.slice(0, 5).flatMap((f, k) => [
      s(f, 'A', 'PTFZ21'), s(f, 'B', 'PTFZ21', 'TDCV15'), s(f, 'C', '', k < 4 ? 'TDCV15' : 'RGZJ70'),
    ]);
    const r = sugerirOrdenDelDia(filas, 'LU', sinZonas(['A', 'B', 'C']), { hasta: HASTA });
    expect(r.grupos.rm.map(g => g.tiendas)).toEqual([['A', 'B'], ['C']]);
  });
});

describe('sugerirOrdenDelDia — el orden', () => {
  const filas = [
    ...GRUPO_LUNES,
    ...MARTES.flatMap(f => ['F', 'G'].map(c => s(f, c, 'RZBL80'))),
    ...LUNES.map(f => s(f, 'D', 'RGZJ70')),
    ...LUNES.slice(0, 2).map(f => s(f, 'H', 'VKDZ85')),
  ];
  const lista = ['I', 'H', 'D', 'F', 'G', 'A', 'B', 'C'];

  it('primero los grupos (los del mismo día antes), después las que rotan y al final las sin historia', () => {
    const r = sugerirOrdenDelDia(filas, 'LU', sinZonas(lista), { hasta: HASTA });
    expect(r.orden.rm).toEqual(['A', 'B', 'C', 'F', 'G', 'D', 'I', 'H']);
  });

  it('el orden tiene exactamente las tiendas de la lista, en cada zona', () => {
    const r = sugerirOrdenDelDia(filas, 'LU', { fal: ['X1', 'X2'], costa: [], rm: lista }, { hasta: HASTA });
    expect([...r.orden.rm].sort()).toEqual([...lista].sort());
    expect(r.orden.fal).toEqual(['X1', 'X2']);
    expect(r.orden.costa).toEqual([]);
  });

  it('las fechas fuera de la ventana no cuentan, tampoco las imposibles', () => {
    const fuera = [s('2099-12-31', 'H', 'VKDZ85'), s('2026-01-05', 'H', 'VKDZ85'), s('2026-12-28', 'H', 'VKDZ85')];
    const r = sugerirOrdenDelDia([...filas, ...fuera], 'LU', sinZonas(lista), { hasta: HASTA });
    expect(r.grupos.rm.find(g => g.tiendas.includes('H'))?.tipo).toBe('sinHistorial');
    expect(r.desde).toBe('2026-06-22');
  });
});

describe('cuantasCambian y diaDeSemana', () => {
  it('cuenta las posiciones que cambian', () => {
    expect(cuantasCambian(['A', 'B', 'C', 'D'], ['A', 'C', 'B', 'D'])).toBe(2);
    expect(cuantasCambian(['A', 'B'], ['A', 'B'])).toBe(0);
  });

  it('la clave del calendario de una fecha no depende de la zona horaria', () => {
    expect(diaDeSemana('2026-12-28')).toBe('LU');
    expect(diaDeSemana('2027-01-01')).toBe('VI');
  });
});

describe('aplicarOrdenSugerido — lo que hace «Aplicar»', () => {
  const lista = { fal: ['50PTM', '57CAS'], costa: [], rm: ['20CTC', '16PQA', '19SUB'] };

  it('deja el día con el orden sugerido, zona por zona', () => {
    const orden = { fal: ['57CAS', '50PTM'], costa: [], rm: ['20CTC', '19SUB', '16PQA'] };
    expect(aplicarOrdenSugerido(lista, orden)).toEqual(orden);
  });

  it('si la lista cambió mientras se miraba la sugerencia, no aplica nada', () => {
    // Alguien agregó 52MUT al día con el panel abierto: la sugerencia era para otra lista.
    const cambiada = { ...lista, rm: [...lista.rm, '52MUT'] };
    expect(aplicarOrdenSugerido(cambiada, { fal: ['57CAS', '50PTM'], costa: [], rm: ['20CTC', '19SUB', '16PQA'] })).toBeNull();
  });

  it('nunca saca ni agrega tiendas: un orden con otra tienda no se aplica', () => {
    expect(aplicarOrdenSugerido(lista, { fal: ['57CAS', '50PTM'], costa: [], rm: ['20CTC', '19SUB', '52MUT'] })).toBeNull();
  });

  it('una zona que falta en la lista cuenta como vacía', () => {
    expect(aplicarOrdenSugerido({ rm: ['A'] }, { fal: [], costa: [], rm: ['A'] })).toEqual({ fal: [], costa: [], rm: ['A'] });
  });
});
