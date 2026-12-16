import { describe, it, expect } from 'vitest';
import {
  columnaDelExtra, extrasPorColumna, pideSeccionPorProductos, seccionDeCategoria, seccionEnElOrigen,
  seccionPorProductos, textoEtiquetaExtra, totalesDeExtras,
} from '../columnaExtra';

describe('seccionDeCategoria', () => {
  it('va por el segundo nivel de la categoría de Odoo', () => {
    expect(seccionDeCategoria('All / Limpieza y Aseo / Limpiadores Baño Cocina Otros')).toBe('Aseo');
    expect(seccionDeCategoria('All / Vestuario y Accesorios / Calzado')).toBe('Hogar');
    expect(seccionDeCategoria('All / Deporte y Outdoor / Deportes acuáticos')).toBe('Hogar');
    expect(seccionDeCategoria('All / Desayuno / Café Té Otros')).toBe('Comida');
  });

  it('en «Dulces y Chocolates» decide el tercer nivel: Chocolates es de Chocolates, el resto de Comida', () => {
    expect(seccionDeCategoria('All / Dulces y Chocolates / Chocolates')).toBe('Chocolates');
    expect(seccionDeCategoria('All / Dulces y Chocolates / Caramelos')).toBe('Comida');
  });

  it('lo que no es de ninguna sección, o no se conoce, no tiene', () => {
    expect(seccionDeCategoria('All / X Activos de Uso Kios')).toBeNull();
    expect(seccionDeCategoria('')).toBeNull();
    expect(seccionDeCategoria('All')).toBeNull();
  });
});

describe('seccionPorProductos', () => {
  it('la de la mayoría de sus líneas', () => {
    expect(seccionPorProductos([
      'All / Dulces y Chocolates / Chocolates', 'All / Dulces y Chocolates / Chocolates',
      'All / Despensa / Galletas Dulces',
    ])).toBe('Chocolates');
  });

  it('las líneas que no se conocen no votan', () => {
    expect(seccionPorProductos(['All / X Activos de Uso Kios', 'All / Jardín y Terraza / Terraza'])).toBe('Hogar');
  });

  it('sin ninguna línea conocida, ninguna', () => {
    expect(seccionPorProductos(['All / X Activos de Uso Kios', 'All / X Activos de Uso Kios'])).toBeNull();
    expect(seccionPorProductos([])).toBeNull();
  });

  it('un empate se rompe por el orden de la Planilla, no por el orden de las líneas', () => {
    const a = ['All / Hogar / Muebles y Decoración', 'All / Desayuno / Café Té Otros'];
    expect(seccionPorProductos(a)).toBe('Comida');
    expect(seccionPorProductos([...a].reverse())).toBe('Comida');
  });
});

describe('seccionEnElOrigen', () => {
  it('la palabra escrita en el origen, sin importar mayúsculas', () => {
    expect(seccionEnElOrigen('Agregado CHEAF ASEO 08RNC 16/12/2026')).toBe('Aseo');
    expect(seccionEnElOrigen('Solicitudes Tiendas hogar 36CHL 16/12/2026')).toBe('Hogar');
    expect(seccionEnElOrigen('Agregado FC CHOCOLATES 02SCL')).toBe('Chocolates');
    expect(seccionEnElOrigen('Agregado Chocolates 42ANP 16/12/2026')).toBe('Chocolates');
  });

  it('sin la palabra, ninguna', () => {
    expect(seccionEnElOrigen('Solicitud de tienda 08RNC 16/12/2026')).toBeNull();
    expect(seccionEnElOrigen('Agregado Sandalias 41ANA')).toBeNull();
  });
});

describe('pideSeccionPorProductos', () => {
  it('solo cuando el origen no dice la sección', () => {
    expect(pideSeccionPorProductos('Solicitud de tienda 08RNC 16/12/2026')).toBe(true);
    expect(pideSeccionPorProductos('Agregado Bodyboard 47PTV')).toBe(true);
    expect(pideSeccionPorProductos('Abastecimiento Comida 42ANP 16/12/2026')).toBe(false);
    expect(pideSeccionPorProductos('Agregado CHEAF ASEO 08RNC 16/12/2026')).toBe(false);
  });

  it('nunca para lo que la Planilla no muestra: Congelados y otras áreas', () => {
    expect(pideSeccionPorProductos('Abastecimiento Congelados 41ANA 16/12/2026')).toBe(false);
    expect(pideSeccionPorProductos('Agregado Seremi a Tiendas 29CFL')).toBe(false);
  });
});

describe('columnaDelExtra', () => {
  const x = (origin: string, extra: Partial<Parameters<typeof columnaDelExtra>[0]> = {}) =>
    columnaDelExtra({ seccion: null, origin, ...extra });

  it('1 · la sección que ya trae el extra manda', () => {
    expect(x('Abastecimiento Extra Hogar 41ANA', { seccion: 'Hogar', seccionProductos: 'Comida' })).toBe('Hogar');
  });

  it('2 · después, la palabra del origen, aunque los productos digan otra cosa', () => {
    expect(x('Solicitud de tienda aseo 13PIE', { seccionProductos: 'Hogar' })).toBe('Aseo');
  });

  it('3 · Merry Candy y el Calendario de Adviento van a Chocolates', () => {
    expect(x('Agregado Merry Candy Box 05LP')).toBe('Chocolates');
    expect(x('Agregado Calendario de Adviento 12LAS')).toBe('Chocolates');
  });

  it('4 · si el origen no dice nada, la de sus productos', () => {
    expect(x('Agregado Sandalias 41ANA', { seccionProductos: 'Hogar' })).toBe('Hogar');
    expect(x('Agregado Cheaf 33CON', { seccionProductos: 'Aseo' })).toBe('Aseo');
  });

  it('5 · sin nada de eso, sin sección', () => {
    expect(x('Solicitud de tienda 08RNC 16/12/2026')).toBeNull();
    expect(x('Agregado Display 20CTC', { seccionProductos: null })).toBeNull();
  });
});

describe('extrasPorColumna', () => {
  it('reparte los de 08RNC del 16/12/2026: Aseo, Chocolates y uno sin sección', () => {
    const cheaf = { seccion: null, origin: 'Agregado CHEAF ASEO 08RNC 16/12/2026', ref: 'a' };
    const choc = { seccion: null, origin: 'Agregado Chocolates 08RNC 16/12/2026', ref: 'b' };
    const cinta = { seccion: null, origin: 'Solicitud de tienda 08RNC 16/12/2026', ref: 'c', seccionProductos: null };
    const { porSeccion, sinSeccion } = extrasPorColumna([cheaf, choc, cinta]);
    expect(porSeccion.Aseo).toEqual([cheaf]);
    expect(porSeccion.Chocolates).toEqual([choc]);
    expect(porSeccion.Comida).toEqual([]);
    expect(porSeccion.Hogar).toEqual([]);
    expect(sinSeccion).toEqual([cinta]);
  });

  it('conserva el orden en que llegaron dentro de cada columna', () => {
    const a = { seccion: null, origin: 'Agregado Chocolates 41ANA', ref: '1' };
    const b = { seccion: null, origin: 'Agregado FC CHOCOLATES 41ANA', ref: '2' };
    expect(extrasPorColumna([a, b]).porSeccion.Chocolates.map(e => e.ref)).toEqual(['1', '2']);
  });
});

describe('textoEtiquetaExtra', () => {
  it('un Agregado lleva la palabra: «Chocolates» solo se leía como la sección', () => {
    expect(textoEtiquetaExtra({ tipo: 'Agregado', etiqueta: 'Chocolates' })).toBe('Agregado · Chocolates');
  });
  it('un Extra y una Solicitud ya la traen', () => {
    expect(textoEtiquetaExtra({ tipo: 'Extra', etiqueta: 'Extra · Comida' })).toBe('Extra · Comida');
    expect(textoEtiquetaExtra({ tipo: 'Solicitud', etiqueta: 'Solicitud de tienda' })).toBe('Solicitud de tienda');
  });
});

describe('totalesDeExtras', () => {
  it('suma los registros por columna y los sin sección, como los tres de 41ANA, 42ANP y 08RNC del 16/12', () => {
    const r = (o: string, registros: number, seccionProductos: null | 'Hogar' = null) =>
      ({ seccion: null, origin: o, registros, seccionProductos });
    const t = totalesDeExtras([
      extrasPorColumna([r('Agregado Chocolates 41ANA', 7)]),
      extrasPorColumna([r('Agregado Chocolates 42ANP', 5)]),
      extrasPorColumna([r('Agregado CHEAF ASEO 08RNC', 3), r('Agregado Chocolates 08RNC', 4),
                        r('Solicitud de tienda 08RNC', 2)]),
    ]);
    expect(t.porSeccion).toEqual({ Comida: 0, Aseo: 3, Hogar: 0, Chocolates: 16 });
    expect(t.sinSeccion).toBe(2);
    expect(t.total).toBe(21);
  });

  it('sin tiendas, todo en cero', () => {
    expect(totalesDeExtras([])).toEqual({ porSeccion: { Comida: 0, Aseo: 0, Hogar: 0, Chocolates: 0 }, sinSeccion: 0, total: 0 });
  });
});
