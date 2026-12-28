import { describe, it, expect } from 'vitest';
import { filaTablaDia, textoTablaDia, tiposDeLaTabla, totalesTablaDia } from '../tablaDelDia';
import { avancePesado } from '../baldosaTienda';
import { avanceDeConteos, esperadasConEstimacion, type EstadoLista, type Faltantes } from '../listaTiendas';

type Conteo = Partial<Record<'pallet' | 'bulto' | 'contenedor' | 'chocolate', number>>;
const cero = { pallet: 0, bulto: 0, contenedor: 0, chocolate: 0 };
const falta = (o: Partial<Omit<Faltantes, 'total'>>): Faltantes => {
  const c = { P: 0, B: 0, C: 0, CH: 0, ...o };
  return { ...c, total: c.P + c.B + c.C + c.CH };
};
/** Una tienda como la arma su baldosa: guardadas, lo que espera Picking, lo sin pesar y lo sin guardar. */
const tienda = (cod: string, nombre: string, estado: EstadoLista, guardadas: Conteo, sinGuardar: Conteo, sinPesar: Conteo = {}) => {
  const g = { ...cero, ...guardadas }, s = { ...cero, ...sinGuardar };
  const esperadas = { pallet: g.pallet + s.pallet, bulto: g.bulto + s.bulto, contenedor: g.contenedor + s.contenedor, chocolate: g.chocolate + s.chocolate };
  const avance = avancePesado(avanceDeConteos(g, esperadas), sinPesar,
    falta({ P: s.pallet, B: s.bulto, C: s.contenedor, CH: s.chocolate }));
  return filaTablaDia(cod, nombre, estado, avance);
};

// Las tiendas y los totales de Picking son los del jueves 24/12/2026 en RM/Costa; lo pesado es el ejemplo de
// media mañana de la maqueta que aprobó el coordinador (forma B) el 28/12. En el orden de «Hoy».
const DIA = [
  tienda('08RNC', 'Reñaca', 'cerrar', { pallet: 6, chocolate: 3 }, {}),
  tienda('01TPS', 'Trapenses', 'curso', { pallet: 2 }, { pallet: 4 }),
  tienda('13PIE', 'Pie Andino', 'curso', { pallet: 2, bulto: 1 }, { pallet: 1, bulto: 1, chocolate: 1 }),
  tienda('16PQA', 'Parque Arauco', 'curso', { pallet: 2, chocolate: 3 }, {}, { chocolate: 2 }),
  tienda('33CON', 'Concón', 'pendiente', {}, { pallet: 4, chocolate: 3 }),
  tienda('37VIÑ', 'Viña del Mar', 'lista', { pallet: 7 }, {}),
];
const texto = textoTablaDia({ filas: DIA, titulo: 'METROPOLITANA / COSTA', dia: 'jue 24/12', hora: '11:05' });

/**
 * Lo que hace `parseManual` (RutasScreen) con el texto pegado, copiado tal cual: primero borra los espacios
 * y los caracteres invisibles de TODO el texto; después toma como tienda cada línea que empieza con «código: nP».
 */
const leidasComoTienda = (t: string) => t.replace(/[⁠​‌‍﻿ ]/g, '').split('\n')
  .map(l => l.trim()).filter(Boolean)
  .filter(l => /^([A-Za-záéíóúÁÉÍÓÚñÑ0-9]+)\s*:?\s*(\d+)\s*[Pp]\s*(?:[+\-]?\s*(\d+)\s*[Bb])?/.test(l));

describe('el texto de «Copiar tabla» (forma B)', () => {
  it('es el de la maqueta: encabezado, la tabla en letra fija y lo que queda por pesar', () => {
    expect(texto).toBe([
      '*TABLA DEL DÍA · METROPOLITANA / COSTA · jue 24/12 · 11:05*',
      'pesado / de Picking',
      '```|TIENDA|    P|  B|  CH|',
      '|08RNC |  6/6|  -| 3/3|',
      '|01TPS |  2/6|  -|   -|',
      '|13PIE |  2/3|1/2| 0/1|',
      '|16PQA |  2/2|  -| 1/3|',
      '|33CON |  0/4|  -| 0/3|',
      '|37VIÑ |  7/7|  -|   -|',
      '|TOTAL |19/28|1/2|4/10|```',
      'Por pesar · 9 P · 1 B · 6 CH',
    ].join('\n'));
  });

  it('pegado por error en el Enrutador (modo Manual), no carga ninguna tienda', () => {
    expect(leidasComoTienda(texto)).toEqual([]);
    // Control: la prueba sí reconoce una línea del Manual, que el Enrutador tiene que seguir leyendo.
    expect(leidasComoTienda('13PIE: 3P - 2B - 1CH · ⚠ 1 alto')).toHaveLength(1);
    // Y lo que leía mal la primera versión, sin el «|» y con «:».
    expect(leidasComoTienda('13PIE   2/3  1/2  0/1\nPor pesar: 9 P · 1 B')).toHaveLength(2);
  });

  it('cada renglón de la tabla cabe en la burbuja del teléfono: 23 letras, sin contar las comillas', () => {
    const tabla = texto.split('\n').slice(2, -1).map(l => l.split('`').join(''));
    for (const l of tabla) expect([...l].length).toBe(23);
  });

  it('solo van las columnas de los tipos que hay ese día, en el orden de las baldosas', () => {
    expect(tiposDeLaTabla(DIA)).toEqual(['P', 'B', 'CH']);
    const conCont = [...DIA, tienda('05LP', 'Luis Pasteur', 'curso', { contenedor: 1 }, { contenedor: 1 })];
    expect(tiposDeLaTabla(conCont)).toEqual(['P', 'C', 'B', 'CH']);
    expect(textoTablaDia({ filas: conCont, titulo: 'X' }).split('\n')[2]).toBe('```|TIENDA|    P|  C|  B|  CH|');
  });

  it('el total suma lo pesado, lo de Picking y lo que falta de cada tipo', () => {
    expect(totalesTablaDia(DIA)).toEqual({
      P: { pesadas: 19, total: 28, faltan: 9 }, B: { pesadas: 1, total: 2, faltan: 1 }, CH: { pesadas: 4, total: 10, faltan: 6 },
    });
  });

  it('con todo pesado lo dice, y sin tiendas no hay nada que copiar', () => {
    const fin = textoTablaDia({ filas: [DIA[0], DIA[5]], titulo: 'REGIONES', dia: 'jue 24/12', hora: '18:00' });
    expect(fin.split('\n').at(-1)).toBe('Todo pesado');
    expect(fin.split('\n')[0]).toBe('*TABLA DEL DÍA · REGIONES · jue 24/12 · 18:00*');
    expect(textoTablaDia({ filas: [], titulo: 'REGIONES' })).toBe('');
  });

  it('las tiendas sin ninguna unidad todavía no arman una tabla vacía', () => {
    expect(textoTablaDia({ filas: [tienda('33CON', 'Concón', 'pendiente', {}, {})], titulo: 'X' })).toBe('*TABLA DEL DÍA · X*\nSin unidades todavía');
  });
});

describe('la cuenta de la baldosa, compartida con la tabla', () => {
  it('avanceDeConteos: lo que se espera de más es lo que falta; lo guardado de más no resta', () => {
    expect(avanceDeConteos({ ...cero, pallet: 2, chocolate: 3 }, { pallet: 6, chocolate: 3 }).porTipo)
      .toEqual([{ clase: 'pallet', pesadas: 2, total: 6 }, { clase: 'chocolate', pesadas: 3, total: 3 }]);
    expect(avanceDeConteos({ ...cero, pallet: 5 }, { pallet: 4 }).porTipo).toEqual([{ clase: 'pallet', pesadas: 5, total: 5 }]);
    expect(avanceDeConteos(cero, {}).porTipo).toEqual([]);
  });

  it('Nacional: sin Picking ni nada guardado, la estimación del calendario hace de total', () => {
    expect(esperadasConEstimacion(cero, 0, { pallets: 4, bultos: 2 })).toEqual({ pallet: 4, bulto: 2, contenedor: 0, chocolate: 0 });
  });

  it('Nacional: con algo de Picking, o con algo guardado, manda lo real y no la estimación', () => {
    const picking = { ...cero, pallet: 3 };
    expect(esperadasConEstimacion(picking, 0, { pallets: 4, bultos: 2 })).toBe(picking);
    expect(esperadasConEstimacion(cero, 1, { pallets: 4, bultos: 2 })).toBe(cero);
    expect(esperadasConEstimacion(cero, 0, null)).toBe(cero);
  });
});
