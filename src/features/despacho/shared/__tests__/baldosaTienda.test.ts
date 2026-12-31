import { describe, it, expect } from 'vitest';
import {
  avancePesado, lineasBaldosa, textoFalta, textoEnCero, sinLineas,
  pctAnillo, pctOdoo, ariaBaldosa, agregadosBaldosa,
} from '../baldosaTienda';
import { avanceFila, type Faltantes } from '../listaTiendas';

type Conteo = Partial<Record<'pallet' | 'bulto' | 'contenedor' | 'chocolate', number>>;
const cero = { pallet: 0, bulto: 0, contenedor: 0, chocolate: 0 };
/** Lo que arma cada espejo hoy: guardadas por tipo y lo que espera Picking o el despacho, en cuentas. */
const av = (guardadas: Conteo, esperaMas: Conteo = {}) => avanceFila({ ...cero, ...guardadas }, { ...cero, ...esperaMas });
const falta = (o: Partial<Omit<Faltantes, 'total'>>): Faltantes => {
  const c = { P: 0, B: 0, C: 0, CH: 0, ...o };
  return { ...c, total: c.P + c.B + c.C + c.CH };
};
/** Los renglones como se leen en la baldosa: «P 2/6 faltan 4». */
const renglones = (guardadas: Conteo, esperaMas: Conteo, sinGuardar?: Faltantes | null) =>
  lineasBaldosa(avancePesado(av(guardadas, esperaMas), sinGuardar)).map(l => `${l.letra} ${l.pesadas}/${l.total} ${textoFalta(l.faltan)}`);

// Las tiendas y los totales de Picking son los del jueves 24/12/2026 en RM/Costa; lo pesado es un
// ejemplo de media mañana, el mismo de la maqueta que aprobó el coordinador el 28/12.
describe('una línea por tipo: lo pesado sobre el total y lo que falta (28 dic)', () => {
  it('Trapenses: Picking imprimió 6 pallets, hay 2 pesados y 4 sin guardar', () => {
    expect(renglones({ pallet: 2 }, { pallet: 4 }, falta({ P: 4 }))).toEqual(['P 2/6 faltan 4']);
  });

  it('Pie Andino: cada tipo en su renglón, en singular cuando falta uno', () => {
    expect(renglones({ pallet: 2, bulto: 1 }, { pallet: 1, bulto: 1, chocolate: 1 }, falta({ P: 1, B: 1, CH: 1 })))
      .toEqual(['P 2/3 falta 1', 'B 1/2 falta 1', 'CH 0/1 falta 1']);
  });

  it('lo guardado en 0 kg cuenta como pesado, y se dice aparte (31 dic)', () => {
    // La baldosa ya no recibe cuántas quedaron en 0: 2 pallets y 3 chocolates guardados son 2/2 y 3/3.
    expect(renglones({ pallet: 2, chocolate: 3 }, {}, falta({}))).toEqual(['P 2/2 ✓', 'CH 3/3 ✓']);
    expect(textoEnCero(2)).toBe('2 en 0 kg');
    expect(textoEnCero(0)).toBeNull();
  });

  it('el orden es el de las tarjetas: P, C, B, CH', () => {
    expect(renglones({ chocolate: 1, bulto: 1, contenedor: 1, pallet: 1 }, {}, falta({})).map(r => r.split(' ')[0]))
      .toEqual(['P', 'C', 'B', 'CH']);
  });

  it('una tienda por cerrar nunca dice «faltan»: el total sale del mismo dato que decide el estado', () => {
    // Reñaca: 6 pallets y 3 chocolates, todo guardado (sin guardar 0 → «Por cerrar»).
    expect(renglones({ pallet: 6, chocolate: 3 }, {}, falta({}))).toEqual(['P 6/6 ✓', 'CH 3/3 ✓']);
  });

  it('sin empezar, con lo que Picking ya imprimió', () => {
    // Concón: 4 pallets y 3 chocolates impresos, nada guardado.
    expect(renglones({}, { pallet: 4, chocolate: 3 }, falta({ P: 4, CH: 3 }))).toEqual(['P 0/4 faltan 4', 'CH 0/3 faltan 3']);
  });

  it('sin nada guardado ni nada de Picking, el total es lo que espera el despacho o el calendario', () => {
    expect(renglones({}, { pallet: 4 }, falta({}))).toEqual(['P 0/4 faltan 4']);
  });

  it('una unidad guardada a mano, sin etiqueta de Picking, se suma a lo que falta guardar', () => {
    // 6 impresos: 2 guardados con su etiqueta y 1 a mano. Siguen 4 de Picking sin guardar → 7 en total.
    expect(renglones({ pallet: 3 }, { pallet: 3 }, falta({ P: 4 }))).toEqual(['P 3/7 faltan 4']);
  });

  it('sin el dato de lo que no se guardó, se queda con el total de antes', () => {
    expect(renglones({ pallet: 3 }, { pallet: 2 })).toEqual(['P 3/5 faltan 2']);
  });

  it('sin unidades no hay renglones, y la baldosa lo dice en palabras', () => {
    expect(renglones({}, {}, falta({}))).toEqual([]);
    expect(sinLineas('pendiente')).toBe('Sin unidades');
    expect(sinLineas('lista')).toBe('✓ Lista');
  });

  it('«falta» en singular, «faltan» en plural, y ✓ cuando no falta nada', () => {
    expect(textoFalta(1)).toBe('falta 1');
    expect(textoFalta(4)).toBe('faltan 4');
    expect(textoFalta(0)).toBe('✓');
  });
});

describe('anillo', () => {
  it('lista y por cerrar, siempre completos', () => {
    expect(pctAnillo('lista', av({ pallet: 1 }, { pallet: 1 }))).toBe(100);
    expect(pctAnillo('cerrar', av({ pallet: 3 }))).toBe(100);
  });
  it('pesando: la proporción de lo guardado sobre el total', () => {
    expect(pctAnillo('curso', avancePesado(av({ pallet: 1 }, { pallet: 3 }), falta({ P: 3 })))).toBe(25);
  });
  it('sin total no divide por cero', () => {
    expect(pctAnillo('pendiente', av({}))).toBe(0);
  });
});

describe('aria-label', () => {
  it('nombre, estado y cada tipo con lo pesado y lo que falta', () => {
    const a = ariaBaldosa({ nombre: 'Buenaventura II', cod: '35 BN2', estado: 'curso',
      avance: avancePesado(av({ pallet: 1 }, { pallet: 1 }), falta({ P: 1 })), chip: 'Pesando', conGuia: false });
    expect(a).toBe('Buenaventura II (35 BN2), pesando, 1 de 2 pallets pesados (falta 1)');
  });
  it('un tipo completo no dice que falta, y uno solo va en singular', () => {
    const a = ariaBaldosa({ nombre: 'Reñaca', cod: '08 RNC', estado: 'cerrar',
      avance: avancePesado(av({ pallet: 6, chocolate: 1 }), falta({})), chip: 'Por cerrar', conGuia: false });
    expect(a).toBe('Reñaca (08 RNC), por cerrar, 6 de 6 pallets pesados, 1 de 1 chocolate pesado');
  });
  it('sin unidades lo dice', () => {
    const a = ariaBaldosa({ nombre: 'Concón', cod: '33 CON', estado: 'pendiente', avance: av({}), chip: 'Sin empezar', conGuia: false });
    expect(a).toBe('Concón (33 CON), sin empezar, sin unidades');
  });
  it('suma lo que hay que mirar: aviso, guía, agregados y Odoo', () => {
    const a = ariaBaldosa({ nombre: 'Temuco', cod: '20 TEM', estado: 'curso', avance: avancePesado(av({ pallet: 1 }), falta({ P: 1 })),
      chip: '1 nueva de Picking', conGuia: true, agregados: { adquisicion: 2, webRetiro: 0 }, odoo: { done: 3, total: 5 } });
    expect(a).toContain('1 de 2 pallets pesados (falta 1)');
    expect(a).toContain('1 nueva de Picking');
    expect(a).toContain('con guía');
    expect(a).toContain('2 adq.');
    expect(a).toContain('Odoo 3 de 5');
  });
});

describe('agregados', () => {
  it('solo los que existen', () => {
    expect(agregadosBaldosa({ adquisicion: 2, webRetiro: 0 })).toEqual(['2 adq.']);
    expect(agregadosBaldosa({ adquisicion: 0, webRetiro: 1 })).toEqual(['1 web']);
    expect(agregadosBaldosa(undefined)).toEqual([]);
  });
});

describe('pctOdoo', () => {
  it('sin movimientos no hay anillo', () => {
    expect(pctOdoo(undefined)).toBeNull();
    expect(pctOdoo({ done: 0, total: 0 })).toBeNull();
  });
  it('lleva lo hecho sobre el total, sin pasarse', () => {
    expect(pctOdoo({ done: 3, total: 5 })).toBe(60);
    expect(pctOdoo({ done: 5, total: 5 })).toBe(100);
    expect(pctOdoo({ done: 7, total: 5 })).toBe(100);
  });
});
