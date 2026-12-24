import { describe, it, expect } from 'vitest';
import {
  CambioPiezaSchema, PiezaEntradaSchema, comoLlega, efectoCambioPieza, esCategoriaTaller, faltaMedida,
  leerCentimetros, motivoParaNoPieza, piezaDesdeCampos, piezasDelTaller, piezasParaGuardar, textoPieza,
} from '../piezas';
import type { PiezaMant, SolicitudMant, TiendaMant } from '../../tipos';

let n = 0;
const sol = (p: Partial<SolicitudMant> = {}): SolicitudMant => ({
  id: `s${++n}`, codigoTienda: '05LP', nombreTienda: 'Luis Pasteur', categoria: 'Ranurados y pallets',
  descripcion: 'd', urgencia: null, estado: 'pendiente', origen: 'app', duplicadaDe: null,
  esperaMotivo: null, esperaDesde: null, esperaNota: null, creadaPorNombre: null,
  creadaEn: '2026-11-23T13:00:00Z', fotos: [], comentarios: [], piezas: [], ...p,
});
const pieza = (p: Partial<PiezaMant> = {}): PiezaMant => ({
  id: ++n, altoCm: 128, anchoCm: 82, cantidad: 2, ganchos: 0, sinMedida: false, fabricadaEn: null, ...p,
});
const tiendas: TiendaMant[] = [
  { codigo: '05LP', nombre: 'Luis Pasteur', zona: 'RM' },
  { codigo: '54MPQ', nombre: 'Quilpué', zona: 'Costa' },
  { codigo: '75PUC', nombre: 'Pucón', zona: 'Ruta Sur' },
];

describe('PiezaEntradaSchema', () => {
  it('acepta alto y ancho, y pone cantidad 1 y 0 ganchos por defecto', () => {
    expect(PiezaEntradaSchema.parse({ altoCm: 210, anchoCm: 16 }))
      .toEqual({ altoCm: 210, anchoCm: 16, cantidad: 1, ganchos: 0, sinMedida: false });
  });

  it('acepta una pieza sin medida si lo dice', () => {
    expect(PiezaEntradaSchema.safeParse({ sinMedida: true }).success).toBe(true);
  });

  it('rechaza una pieza sin medida que no lo dice', () => {
    expect(PiezaEntradaSchema.safeParse({ altoCm: 210 }).success).toBe(false);
  });

  it('rechaza decimales, ceros y medidas absurdas', () => {
    expect(PiezaEntradaSchema.safeParse({ altoCm: 128.5, anchoCm: 82 }).success).toBe(false);
    expect(PiezaEntradaSchema.safeParse({ altoCm: 0, anchoCm: 82 }).success).toBe(false);
    expect(PiezaEntradaSchema.safeParse({ altoCm: 1001, anchoCm: 82 }).success).toBe(false);
    expect(PiezaEntradaSchema.safeParse({ altoCm: 128, anchoCm: 82, cantidad: 51 }).success).toBe(false);
  });
});

describe('esCategoriaTaller', () => {
  it('reconoce la categoría sin importar mayúsculas ni espacios de los bordes', () => {
    expect(esCategoriaTaller('Ranurados y pallets')).toBe(true);
    expect(esCategoriaTaller('  RANURADOS Y PALLETS ')).toBe(true);
  });

  it('las demás no son del taller', () => {
    expect(esCategoriaTaller('Eléctrico')).toBe(false);
    expect(esCategoriaTaller(null)).toBe(false);
  });
});

describe('piezasParaGuardar', () => {
  it('guarda las que mandó la pantalla', () => {
    const p = [{ altoCm: 128, anchoCm: 82, cantidad: 2, ganchos: 0, sinMedida: false }];
    expect(piezasParaGuardar('Ranurados y pallets', p)).toEqual(p);
  });

  it('una pieza marcada sin medida no guarda medidas a medias', () => {
    expect(piezasParaGuardar('x', [{ altoCm: 128, anchoCm: null, cantidad: 1, ganchos: 0, sinMedida: true }]))
      .toEqual([{ altoCm: null, anchoCm: null, cantidad: 1, ganchos: 0, sinMedida: true }]);
  });

  it('la categoría del taller sin piezas crea una sin medida, para que no se pierda', () => {
    expect(piezasParaGuardar('Ranurados y pallets', []))
      .toEqual([{ altoCm: null, anchoCm: null, cantidad: 1, ganchos: 0, sinMedida: true }]);
  });

  it('otra categoría sin piezas no crea ninguna', () => {
    expect(piezasParaGuardar('Eléctrico', [])).toEqual([]);
  });
});

describe('leerCentimetros', () => {
  it('lee enteros de 1 a 1000', () => {
    expect(leerCentimetros(' 128 ')).toBe(128);
    expect(leerCentimetros('1000')).toBe(1000);
  });

  it('rechaza la coma en vez de adivinar (el 353,7 → 3537 de Bodega)', () => {
    expect(leerCentimetros('128,5')).toBeNull();
    expect(leerCentimetros('1.28')).toBeNull();
  });

  it('rechaza vacío, cero, negativos y más de 1000', () => {
    expect(leerCentimetros('')).toBeNull();
    expect(leerCentimetros('0')).toBeNull();
    expect(leerCentimetros('-5')).toBeNull();
    expect(leerCentimetros('1001')).toBeNull();
  });
});

describe('textoPieza', () => {
  it('cantidad, medida y ganchos', () => {
    expect(textoPieza(pieza({ cantidad: 2, ganchos: 80, altoCm: 240, anchoCm: 75 })))
      .toBe('2 piezas de 240 × 75 cm, con 80 ganchos');
    expect(textoPieza(pieza({ cantidad: 1, altoCm: 210, anchoCm: 16 }))).toBe('1 pieza de 210 × 16 cm');
  });

  it('un gancho, en singular', () => {
    expect(textoPieza(pieza({ cantidad: 1, ganchos: 1, altoCm: 210, anchoCm: 16 }))).toBe('1 pieza de 210 × 16 cm, con 1 gancho');
  });

  it('sin medida lo dice', () => {
    expect(textoPieza(pieza({ sinMedida: true, altoCm: null, anchoCm: null, cantidad: 1 }))).toBe('Falta la medida');
    expect(textoPieza(pieza({ altoCm: null, cantidad: 4 }))).toBe('4 piezas · falta la medida');
  });
});

describe('comoLlega', () => {
  it('Ruta Sur y Ruta Norte se envían; lo demás se lleva en la visita', () => {
    expect(comoLlega('Ruta Sur')).toBe('Se envía a regiones');
    expect(comoLlega('Ruta Norte')).toBe('Se envía a regiones');
    expect(comoLlega('RM')).toBe('En la visita');
    expect(comoLlega('Costa')).toBe('En la visita');
  });
});

describe('piezasDelTaller', () => {
  it('separa por fabricar, falta medida y fabricadas', () => {
    const a = pieza();
    const b = pieza({ sinMedida: true, altoCm: null, anchoCm: null });
    const c = pieza({ fabricadaEn: '2026-11-30T12:00:00Z' });
    const t = piezasDelTaller([sol({ piezas: [a, b, c] })], tiendas);
    expect(t.porFabricar.map(f => f.pieza.id)).toEqual([a.id]);
    expect(t.faltaMedida.map(f => f.pieza.id)).toEqual([b.id]);
    expect(t.fabricadas.map(f => f.pieza.id)).toEqual([c.id]);
  });

  it('las piezas de una solicitud descartada o unida ya no se fabrican', () => {
    const t = piezasDelTaller([
      sol({ estado: 'descartada', piezas: [pieza()] }),
      sol({ duplicadaDe: 'otra', piezas: [pieza()] }),
    ], tiendas);
    expect(t.porFabricar).toEqual([]);
  });

  it('ordena por zona como sale la cuadrilla: RM, Costa, Ruta Sur', () => {
    const t = piezasDelTaller([
      sol({ codigoTienda: '75PUC', nombreTienda: 'Pucón', piezas: [pieza()] }),
      sol({ codigoTienda: '54MPQ', nombreTienda: 'Quilpué', piezas: [pieza()] }),
      sol({ codigoTienda: '05LP', nombreTienda: 'Luis Pasteur', piezas: [pieza()] }),
    ], tiendas);
    expect(t.porFabricar.map(f => f.zona)).toEqual(['RM', 'Costa', 'Ruta Sur']);
  });

  it('una tienda que no está en la lista queda «Sin zona», al final', () => {
    const t = piezasDelTaller([
      sol({ codigoTienda: 'XX', nombreTienda: 'Nueva', piezas: [pieza()] }),
      sol({ piezas: [pieza()] }),
    ], tiendas);
    expect(t.porFabricar.map(f => f.zona)).toEqual(['RM', 'Sin zona']);
  });
});

describe('CambioPiezaSchema', () => {
  it('acepta marcar fabricada y anotar medida', () => {
    expect(CambioPiezaSchema.safeParse({ accion: 'fabricada', id: 3, fabricada: true }).success).toBe(true);
    expect(CambioPiezaSchema.parse({ accion: 'medir', id: 3, altoCm: 90, anchoCm: 60, cantidad: 1 }))
      .toMatchObject({ ganchos: 0 });
  });

  it('rechaza una medida sin ancho o con decimales', () => {
    expect(CambioPiezaSchema.safeParse({ accion: 'medir', id: 3, altoCm: 90, cantidad: 1 }).success).toBe(false);
    expect(CambioPiezaSchema.safeParse({ accion: 'medir', id: 3, altoCm: 90.5, anchoCm: 60, cantidad: 1 }).success).toBe(false);
  });
});

describe('motivoParaNoPieza', () => {
  it('no se marca fabricada una pieza sin medida', () => {
    expect(motivoParaNoPieza({ accion: 'fabricada', id: 1, fabricada: true }, pieza({ sinMedida: true }), sol()))
      .toMatch(/medida/);
  });

  it('no se toca una pieza de una solicitud cerrada', () => {
    expect(motivoParaNoPieza({ accion: 'fabricada', id: 1, fabricada: true }, pieza(), sol({ estado: 'descartada' })))
      .toMatch(/abierta/);
  });

  it('no se cambia la medida de una pieza ya fabricada', () => {
    const c = { accion: 'medir' as const, id: 1, altoCm: 90, anchoCm: 60, cantidad: 1, ganchos: 0 };
    expect(motivoParaNoPieza(c, pieza({ fabricadaEn: '2026-11-30T12:00:00Z' }), sol())).toMatch(/fabricada/);
  });

  it('lo normal se puede', () => {
    expect(motivoParaNoPieza({ accion: 'fabricada', id: 1, fabricada: true }, pieza(), sol())).toBeNull();
  });
});

describe('efectoCambioPieza', () => {
  const ahora = new Date('2026-12-01T15:00:00Z');

  it('fabricada guarda cuándo y quién, y lo anota', () => {
    const e = efectoCambioPieza({ accion: 'fabricada', id: 1, fabricada: true }, pieza(), 'u1', ahora);
    expect(e.cambios).toEqual({ fabricada_en: '2026-12-01T15:00:00.000Z', fabricada_por: 'u1' });
    expect(e.evento).toEqual({ campo: 'pieza_fabricada', anterior: null, nuevo: '2 piezas de 128 × 82 cm' });
  });

  it('desmarcar limpia las dos columnas', () => {
    const e = efectoCambioPieza({ accion: 'fabricada', id: 1, fabricada: false }, pieza(), 'u1', ahora);
    expect(e.cambios).toEqual({ fabricada_en: null, fabricada_por: null });
  });

  it('medir deja la pieza con medida y anota el antes y el después', () => {
    const e = efectoCambioPieza(
      { accion: 'medir', id: 1, altoCm: 90, anchoCm: 60, cantidad: 1, ganchos: 0 },
      pieza({ sinMedida: true, altoCm: null, anchoCm: null, cantidad: 1 }), 'u1', ahora,
    );
    expect(e.cambios).toEqual({ alto_cm: 90, ancho_cm: 60, cantidad: 1, ganchos: 0, sin_medida: false });
    expect(e.evento).toEqual({ campo: 'pieza_medida', anterior: 'Falta la medida', nuevo: '1 pieza de 90 × 60 cm' });
  });
});

describe('faltaMedida', () => {
  it('sin medida o con una dimensión vacía', () => {
    expect(faltaMedida(pieza({ sinMedida: true }))).toBe(true);
    expect(faltaMedida(pieza({ anchoCm: null }))).toBe(true);
    expect(faltaMedida(pieza())).toBe(false);
  });
});

describe('piezaDesdeCampos', () => {
  const campos = { alto: '128', ancho: '82', cantidad: 2, ganchos: '', sinMedida: false };

  it('lee lo escrito: ganchos vacío es cero', () => {
    expect(piezaDesdeCampos(campos))
      .toEqual({ ok: true, pieza: { altoCm: 128, anchoCm: 82, cantidad: 2, ganchos: 0, sinMedida: false } });
  });

  it('sin medida no pide alto ni ancho', () => {
    expect(piezaDesdeCampos({ ...campos, alto: '', ancho: 'x', sinMedida: true }))
      .toEqual({ ok: true, pieza: { altoCm: null, anchoCm: null, cantidad: 2, ganchos: 0, sinMedida: true } });
  });

  it('una medida con coma no pasa: dice qué falta', () => {
    const r = piezaDesdeCampos({ ...campos, alto: '128,5' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.falta).toMatch(/alto y el ancho/);
  });

  it('unos ganchos mal escritos no se vuelven cero en silencio', () => {
    expect(piezaDesdeCampos({ ...campos, ganchos: '12,5' }).ok).toBe(false);
  });

  it('la cantidad queda entre 1 y 50', () => {
    const r = piezaDesdeCampos({ ...campos, cantidad: 99 });
    expect(r.ok && r.pieza.cantidad).toBe(50);
    const r0 = piezaDesdeCampos({ ...campos, cantidad: 0 });
    expect(r0.ok && r0.pieza.cantidad).toBe(1);
  });
});
