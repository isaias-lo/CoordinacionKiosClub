import { describe, it, expect } from 'vitest';
import { avanceFila, chipFila, estadoLista, filtroVigente, gruposHoy, nuevasTrasTerminar, pasaFiltro, resumenDia, chipResumen, siguienteConFaltantes, textoFaltan, textoUnidadesDelDia } from '../listaTiendas';

const cero = { pallet: 0, bulto: 0, contenedor: 0, chocolate: 0 };

describe('estadoLista', () => {
  it('terminada gana, aunque tenga cosas por pesar', () => {
    expect(estadoLista({ cargadas: 0, terminada: true })).toBe('lista');
  });
  it('con algo cargado está en curso; sin nada, sin empezar', () => {
    expect(estadoLista({ cargadas: 2, terminada: false })).toBe('curso');
    expect(estadoLista({ cargadas: 0, terminada: false })).toBe('pendiente');
  });
});

describe('avanceFila', () => {
  it('suma lo que Picking imprimió y falta cargar al total de cada tipo', () => {
    const a = avanceFila({ ...cero, pallet: 4, bulto: 1 }, { ...cero, pallet: 1, bulto: 2 });
    expect(a.porTipo).toEqual([
      { clase: 'pallet', pesadas: 4, total: 5 },
      { clase: 'bulto', pesadas: 1, total: 3 },
    ]);
    expect(a.pesadas).toBe(5);
    expect(a.total).toBe(8);
  });
  it('va en el orden de las tarjetas y omite los tipos sin unidades', () => {
    const a = avanceFila({ ...cero, chocolate: 1, contenedor: 1 }, { ...cero, pallet: 2 });
    expect(a.porTipo.map(t => t.clase)).toEqual(['pallet', 'contenedor', 'chocolate']);
  });
  it('una tienda vacía no tiene avance', () => {
    expect(avanceFila(cero, cero)).toEqual({ pesadas: 0, total: 0, porTipo: [] });
  });
});

describe('resumenDia y filtros', () => {
  const r = resumenDia(['lista', 'curso', 'curso', 'pendiente']);
  it('cuenta por estado', () => {
    expect(r).toEqual({ total: 4, lista: 1, cerrar: 0, curso: 2, pendiente: 1 });
  });
  it('«todas» deja pasar todo; un filtro, solo lo suyo', () => {
    expect(pasaFiltro('pendiente', 'todas')).toBe(true);
    expect(pasaFiltro('pendiente', 'curso')).toBe(false);
    expect(pasaFiltro('curso', 'curso')).toBe(true);
  });
  it('un filtro que se quedó sin tiendas vuelve a «todas»', () => {
    expect(filtroVigente('lista', { ...r, lista: 0 })).toBe('todas');
    expect(filtroVigente('curso', r)).toBe('curso');
  });
});

describe('chipFila', () => {
  it('lo sin pesar gana sobre todo', () => {
    expect(chipFila({ estado: 'lista', sinPesar: 2, conGuia: true })).toEqual({ texto: '2 sin pesar', tono: 'aviso' });
  });
  it('terminada sin guía avisa; con guía, lista', () => {
    expect(chipFila({ estado: 'lista', sinPesar: 0, conGuia: false }).texto).toBe('Falta guía');
    expect(chipFila({ estado: 'lista', sinPesar: 0, conGuia: true })).toEqual({ texto: 'Lista', tono: 'ok' });
  });
  it('en curso y sin empezar', () => {
    expect(chipFila({ estado: 'curso', sinPesar: 0, conGuia: false }).texto).toBe('Pesando');
    expect(chipFila({ estado: 'pendiente', sinPesar: 0, conGuia: false }).tono).toBe('apagado');
  });
});

describe('terminada, y Picking imprime algo después', () => {
  it('deja de estar lista: vuelve a curso con su avance real', () => {
    expect(estadoLista({ cargadas: 4, terminada: true, nuevas: 1 })).toBe('curso');
    expect(estadoLista({ cargadas: 4, terminada: true, nuevas: 0 })).toBe('lista');
  });
  it('solo cuenta en una tienda terminada', () => {
    expect(nuevasTrasTerminar(true, 2)).toBe(2);
    expect(nuevasTrasTerminar(false, 2)).toBe(0);
  });
  it('el aviso gana sobre todo lo demás', () => {
    expect(chipFila({ estado: 'curso', sinPesar: 3, conGuia: true, nuevas: 1 })).toEqual({ texto: '1 nueva de Picking', tono: 'aviso' });
    expect(chipFila({ estado: 'curso', sinPesar: 0, conGuia: true, nuevas: 2 }).texto).toBe('2 nuevas de Picking');
  });
});


describe('textoUnidadesDelDia', () => {
  it('en palabras, con singular y plural, sin los ceros', () => {
    expect(textoUnidadesDelDia([{ letra: 'P', n: 6 }, { letra: 'B', n: 1 }, { letra: 'CH', n: 0 }, { letra: 'C', n: 2 }]))
      .toBe('6 pallets, 1 bulto, 2 contenedores');
  });
  it('una letra desconocida se deja como viene', () => {
    expect(textoUnidadesDelDia([{ letra: 'X', n: 3 }])).toBe('3 X');
  });
});

describe('por cerrar: todo pesado, falta marcarla lista (17 dic)', () => {
  it('sin nada de Picking por guardar ni guardado sin pesar, pide que la cierren', () => {
    expect(estadoLista({ cargadas: 5, terminada: false, faltan: 0, sinPesar: 0 })).toBe('cerrar');
  });
  it('si falta algo de Picking, sigue pesando', () => {
    expect(estadoLista({ cargadas: 3, terminada: false, faltan: 2, sinPesar: 0 })).toBe('curso');
  });
  it('una unidad guardada sin peso no la deja «por cerrar»', () => {
    expect(estadoLista({ cargadas: 5, terminada: false, faltan: 0, sinPesar: 1 })).toBe('curso');
  });
  it('sin saber qué falta nunca sale por cerrar: el dato es obligatorio para afirmarlo', () => {
    expect(estadoLista({ cargadas: 5, terminada: false })).toBe('curso');
  });
  it('vacía sigue sin empezar aunque no le falte nada', () => {
    expect(estadoLista({ cargadas: 0, terminada: false, faltan: 0, sinPesar: 0 })).toBe('pendiente');
  });
  it('marcada gana: la marca sigue siendo manual', () => {
    expect(estadoLista({ cargadas: 5, terminada: true, faltan: 0, sinPesar: 0 })).toBe('lista');
  });
  it('el chip la nombra «Por cerrar» y la barra la cuenta aparte', () => {
    expect(chipFila({ estado: 'cerrar', sinPesar: 0, conGuia: false })).toEqual({ texto: 'Por cerrar', tono: 'cerrar' });
    expect(resumenDia(['cerrar', 'cerrar', 'lista']).cerrar).toBe(2);
  });
});

describe('textoFaltan', () => {
  const f = (o: Partial<{ P: number; B: number; C: number; CH: number }>) => {
    const c = { P: 0, B: 0, C: 0, CH: 0, ...o };
    return { ...c, total: c.P + c.B + c.C + c.CH };
  };
  it('dice lo que falta por tipo, en el orden de las tarjetas', () => {
    expect(textoFaltan(f({ P: 2, B: 1 }))).toBe('Faltan 2 P · 1 B');
    expect(textoFaltan(f({ CH: 2, C: 1 }))).toBe('Faltan 1 C · 2 CH');
  });
  it('en singular cuando es una', () => {
    expect(textoFaltan(f({ CH: 1 }))).toBe('Falta 1 CH');
  });
  it('nada que decir si no falta nada', () => {
    expect(textoFaltan(f({}))).toBeNull();
    expect(textoFaltan(undefined)).toBeNull();
  });
});

describe('gruposHoy', () => {
  const estados: Record<string, 'lista' | 'cerrar' | 'curso' | 'pendiente'> = { A: 'curso', B: 'lista', C: 'cerrar', D: 'curso', E: 'pendiente' };
  it('primero por cerrar, después pesando, sin empezar y al final las listas', () => {
    const g = gruposHoy(['A', 'B', 'C', 'D', 'E'], t => estados[t]);
    expect(g.map(x => x.estado)).toEqual(['cerrar', 'curso', 'pendiente', 'lista']);
  });
  it('dentro de cada grupo respeta el orden del calendario', () => {
    const g = gruposHoy(['D', 'A'], t => estados[t]);
    expect(g).toEqual([{ estado: 'curso', tiendas: ['D', 'A'] }]);
  });
  it('los grupos vacíos no salen', () => {
    expect(gruposHoy([], t => estados[t as string])).toEqual([]);
  });
});

describe('siguienteConFaltantes', () => {
  const tiendas = [{ c: 'A', f: 0 }, { c: 'B', f: 2 }, { c: 'C', f: 0 }, { c: 'D', f: 1 }];
  const sig = (actual: string, ts = tiendas) => siguienteConFaltantes(ts, actual, t => t.c, t => t.f)?.c ?? null;

  it('da la próxima con faltantes después de la actual', () => {
    expect(sig('A')).toBe('B');
    expect(sig('B')).toBe('D');
  });
  it('da la vuelta al llegar al final', () => {
    expect(sig('D')).toBe('B');
  });
  it('nunca devuelve la misma tienda', () => {
    expect(sig('B', [{ c: 'A', f: 0 }, { c: 'B', f: 3 }])).toBeNull();
  });
  it('null si a nadie le falta nada', () => {
    expect(sig('A', [{ c: 'A', f: 0 }, { c: 'B', f: 0 }])).toBeNull();
  });
  it('si la actual no está en la lista, empieza desde el principio', () => {
    expect(sig('Z')).toBe('B');
  });
});

describe('chipResumen', () => {
  const f = (o: Partial<{ P: number; B: number; C: number; CH: number }>) => ({ P: 0, B: 0, C: 0, CH: 0, ...o, total: Object.values(o).reduce((a, b) => a + (b ?? 0), 0) });
  it('dice el estado en palabras', () => {
    expect(chipResumen('lista')).toEqual({ texto: '✓ Lista', tono: 'ok' });
    expect(chipResumen('cerrar')).toEqual({ texto: 'Por cerrar', tono: 'cerrar' });
    expect(chipResumen('pendiente')).toEqual({ texto: 'Sin empezar', tono: 'apagado' });
  });
  it('pesando: lo que falta, o «Pesando» si no se sabe', () => {
    expect(chipResumen('curso', f({ CH: 2 })).texto).toBe('Faltan 2 CH');
    expect(chipResumen('curso', null).texto).toBe('Pesando');
  });
});
