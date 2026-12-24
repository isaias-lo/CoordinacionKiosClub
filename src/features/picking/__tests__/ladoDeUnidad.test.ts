import { describe, it, expect } from 'vitest';
import { esDeLaPestana, ladoDeUnidad, opsDeLaPestana, tieneLosDosLados, unidadNuevaDeLaPestana } from '../ladoDeUnidad';
import { categoriasDelGrupo } from '../picking-secciones';

// Las operaciones REALES de la cuenta «Movimiento interno» en 29CFL el 23/12/2026 (Odoo).
const COMIDA_CFL     = { name: '99REC/DT/166092', categories: ['Comida'] };      // BATCH/DT/77842, Josué
const ASEO_CFL       = { name: '99REC/DT/166095', categories: ['Aseo'] };        // BATCH/DT/77842, Josué
const CONGELADOS_CFL = { name: '99REC/DT/166096', categories: ['Congelados'] };  // BATCH/DT/77792, Joe
const CUENTA_EN_CFL  = [COMIDA_CFL, ASEO_CFL, CONGELADOS_CFL];

// Las unidades de esa tarjeta (picking_pallets, 29CFL__movimiento interno, 23/12).
const P3 = { id: 16745, tipo: 'P',  section: 'congelados', contenido: 'congelados' }; // armado en Seco, mal marcado
const P4 = { id: 16746, tipo: 'P',  section: 'congelados', contenido: 'congelados' }; // ídem
const CN = { id: 16773, tipo: 'CN', section: 'congelados', contenido: 'congelados' };
const CC = { id: 16774, tipo: 'CC', section: 'congelados', contenido: 'congelados' };

/** Lo que arma la tarjeta para una unidad nueva, igual que `propsDeTarjeta`. */
function unidadNueva(esTabCongelados: boolean, ops = CUENTA_EN_CFL, opciones: {
  sectionFilter?: 'all' | 'comida' | 'aseo' | 'hogar' | 'chocolates'; slots?: typeof P3[];
} = {}) {
  const sectionFilter = esTabCongelados ? 'all' : (opciones.sectionFilter ?? 'all');
  const deLaPestana = opsDeLaPestana(ops, esTabCongelados);
  const slots = (opciones.slots ?? []).filter(s => esDeLaPestana(s, esTabCongelados));
  return unidadNuevaDeLaPestana({
    esTabCongelados, sectionFilter,
    seccionActiva: sectionFilter === 'all' ? null : sectionFilter,
    opsDeLaPestana: deLaPestana,
    categorias: categoriasDelGrupo(deLaPestana, slots),
  });
}

describe('EL CASO 29CFL del 23/12: un pallet armado en Seco es de Seco', () => {
  it('nace con el contenido de la tanda de Seco, no «congelados»', () => {
    // Antes: la tarjeta miraba la cuenta ENTERA en la tienda, veía la operación de Congelados de
    // Joe y el pallet de Josué nacía «congelados». Ninguna de las dos Bodegas lo mostraba.
    const nueva = unidadNueva(false);
    expect(nueva.contenido).toBe('comida-aseo');
    expect(nueva.section).toBeNull();               // mixto: suma en «Todas», como cualquier mixto
  });

  it('lleva solo las referencias de Seco', () => {
    expect(unidadNueva(false).ops.map(o => o.name)).toEqual(['99REC/DT/166092', '99REC/DT/166095']);
  });

  it('dentro de Comida, sigue siendo de Comida con su sola operación (caso 20CTC)', () => {
    const nueva = unidadNueva(false, CUENTA_EN_CFL, { sectionFilter: 'comida' });
    expect(nueva).toMatchObject({ contenido: 'comida', section: 'comida' });
    expect(nueva.ops.map(o => o.name)).toEqual(['99REC/DT/166092']);
  });

  it('una caja armada en Congelados es de Congelados, con solo su operación', () => {
    const nueva = unidadNueva(true);
    expect(nueva).toMatchObject({ contenido: 'congelados', section: 'congelados' });
    expect(nueva.ops.map(o => o.name)).toEqual(['99REC/DT/166096']);
  });
});

describe('los otros dos casos de la misma cuenta (22/12)', () => {
  it('21NUC: Comida + Congelados → su pallet de Seco es de Comida', () => {
    const ops = [{ name: '99REC/DT/165589', categories: ['Comida'] }, { name: '99REC/DT/165593', categories: ['Congelados'] }];
    expect(unidadNueva(false, ops)).toMatchObject({ contenido: 'comida', section: 'comida' });
  });

  it('58TAM: Hogar y Aseo + Congelados → su pallet de Seco es aseo-hogar, mixto', () => {
    const ops = [
      { name: '99REC/DT/165660', categories: ['Hogar'] }, { name: '99REC/DT/165661', categories: ['Aseo'] },
      { name: '99REC/DT/165662', categories: ['Congelados'] },
    ];
    expect(unidadNueva(false, ops)).toMatchObject({ contenido: 'aseo-hogar', section: null });
  });
});

describe('una cuenta que hace un solo lado queda como estaba', () => {
  it('Comida, Aseo y Hogar en Seco → «completo», mixto', () => {
    const ops = [{ name: 'a', categories: ['Comida'] }, { name: 'b', categories: ['Aseo'] }, { name: 'c', categories: ['Hogar'] }];
    expect(unidadNueva(false, ops)).toMatchObject({ contenido: 'completo', section: null });
  });

  it('en Chocolates el pallet es de chocolate', () => {
    const ops = [{ name: 'a', categories: ['Chocolates'] }];
    expect(unidadNueva(false, ops, { sectionFilter: 'chocolates' })).toMatchObject({ contenido: 'chocolate', section: 'chocolates' });
  });

  it('solo Congelados, en Congelados → congelados', () => {
    expect(unidadNueva(true, [CONGELADOS_CFL])).toMatchObject({ contenido: 'congelados', section: 'congelados' });
  });
});

describe('encargado manual (sin operaciones de Odoo)', () => {
  it('en Seco no hereda «congelados» de un pallet mal marcado de antes', () => {
    // El pallet viejo cuenta en Seco por su tipo, pero su contenido no contagia al nuevo.
    const nueva = unidadNueva(false, [], { slots: [P3] });
    expect(nueva.contenido).not.toBe('congelados');
    expect(nueva.section).not.toBe('congelados');
  });

  it('en Congelados, la caja nueva es de Congelados', () => {
    expect(unidadNueva(true, [], { slots: [CN] })).toMatchObject({ contenido: 'congelados', section: 'congelados' });
  });
});

describe('ladoDeUnidad: el tipo decide', () => {
  it('las cajas CC y CN son de Congelados', () => {
    expect(ladoDeUnidad(CN)).toBe('congelados');
    expect(ladoDeUnidad(CC)).toBe('congelados');
    expect(ladoDeUnidad({ tipo: 'cn ' })).toBe('congelados');
  });

  it('un pallet es de Seco aunque diga «congelados» (los 4 mal marcados del 22-23/12)', () => {
    expect(ladoDeUnidad(P3)).toBe('seco');
    expect(ladoDeUnidad({ tipo: 'B', section: 'congelados', contenido: 'congelados' })).toBe('seco');
    expect(ladoDeUnidad({ tipo: 'CH', section: 'chocolates', contenido: 'chocolate' })).toBe('seco');
  });

  it('sin tipo, cae a la regla de Bodega: section o contenido', () => {
    expect(ladoDeUnidad({ tipo: '', section: 'congelados' })).toBe('congelados');
    expect(ladoDeUnidad({ tipo: null, contenido: 'congelados' })).toBe('congelados');
    expect(ladoDeUnidad({ tipo: null, section: 'comida', contenido: 'comida' })).toBe('seco');
    expect(ladoDeUnidad(null)).toBe('seco');
  });
});

describe('cada pestaña ve solo su lado de la tarjeta', () => {
  const tarjeta = [P3, P4, CN, CC];

  it('Seco: los dos pallets, sin las cajas de Joe', () => {
    // Antes, en Seco con «Todas», la tarjeta contaba e imprimía también CN y CC.
    expect(tarjeta.filter(s => esDeLaPestana(s, false)).map(s => s.id)).toEqual([16745, 16746]);
  });

  it('Congelados: las dos cajas, sin los pallets de Josué', () => {
    expect(tarjeta.filter(s => esDeLaPestana(s, true)).map(s => s.id)).toEqual([16773, 16774]);
  });

  it('las operaciones también se parten: 2 de Seco y 1 de Congelados', () => {
    expect(opsDeLaPestana(CUENTA_EN_CFL, false)).toEqual([COMIDA_CFL, ASEO_CFL]);
    expect(opsDeLaPestana(CUENTA_EN_CFL, true)).toEqual([CONGELADOS_CFL]);
  });
});

describe('tieneLosDosLados: la tarjeta que ven las dos pestañas', () => {
  it('29CFL el 23/12: Comida y Aseo de Seco más Congelados con la misma cuenta', () => {
    expect(tieneLosDosLados(CUENTA_EN_CFL)).toBe(true);
  });

  it('una cuenta de un solo lado no', () => {
    expect(tieneLosDosLados([COMIDA_CFL, ASEO_CFL])).toBe(false);
    expect(tieneLosDosLados([CONGELADOS_CFL])).toBe(false);
  });

  it('sin operaciones (encargado manual) no', () => {
    expect(tieneLosDosLados([])).toBe(false);
  });
});
