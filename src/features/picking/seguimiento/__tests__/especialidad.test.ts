import { describe, it, expect } from 'vitest';
import { especialidadDeOrigin, ESPECIALIDADES, fueraDeEstadisticas, NOMBRE_ESPECIALIDAD } from '../especialidad';

describe('especialidadDeOrigin', () => {
  it('reconoce las tres', () => {
    expect(especialidadDeOrigin('Abastecimiento Comida 41ANA 16/11/2026')).toBe('seco');
    expect(especialidadDeOrigin('Abastecimiento Aseo 41ANA')).toBe('seco');
    expect(especialidadDeOrigin('Abastecimiento Hogar 41ANA')).toBe('seco');
    expect(especialidadDeOrigin('Abastecimiento Chocolates 41ANA')).toBe('chocolates');
    expect(especialidadDeOrigin('Abastecimiento Congelados 58TAM 01/10/2026')).toBe('congelados');
  });

  it('acepta «Apertura» en el medio', () => {
    expect(especialidadDeOrigin('Abastecimiento Apertura Comida 39PSB')).toBe('seco');
    expect(especialidadDeOrigin('Abastecimiento Apertura Hogar 39PSB')).toBe('seco');
  });

  it('acepta el singular «Chocolate», que la hoja también usa', () => {
    expect(especialidadDeOrigin('Abastecimiento Chocolate 29CFL')).toBe('chocolates');
  });

  it('no distingue mayúsculas', () => {
    expect(especialidadDeOrigin('ABASTECIMIENTO CONGELADOS 58TAM')).toBe('congelados');
    expect(especialidadDeOrigin('abastecimiento chocolates 29CFL')).toBe('chocolates');
  });

  it('lo que no calza es SECO, no un cuarto grupo', () => {
    // «Agregado», «Pack» y «Solicitud de tienda» son abastecimiento de seco con el origen
    // escrito a mano: 179 movimientos del mes. Un grupo «otro» los sacaría de la vista.
    for (const o of ['Agregado', 'AGREGADO', 'Pack', 'Solicitud de tienda 43CUR', 'Regularización', ''])
      expect(especialidadDeOrigin(o)).toBe('seco');
  });

  it('un origen ausente no rompe', () => {
    expect(especialidadDeOrigin(null)).toBe('seco');
    expect(especialidadDeOrigin(undefined)).toBe('seco');
  });

  it('«Congelados» dentro de otro texto no se confunde sin «Abastecimiento» delante', () => {
    // El prefijo es parte del patrón: un comentario suelto no cambia la especialidad.
    expect(especialidadDeOrigin('Devolución de Congelados')).toBe('seco');
  });

  it('las tres tienen nombre para pantalla', () => {
    for (const e of ESPECIALIDADES) expect(NOMBRE_ESPECIALIDAD[e]).toBeTruthy();
    expect(ESPECIALIDADES).toHaveLength(3);
  });
});

describe('especialidadDeOrigin: las «Urgencia» (19/12/2026)', () => {
  it('la de Chocolates suma en Chocolates y la de Congelados en Congelados', () => {
    expect(especialidadDeOrigin('Urgencia Chocolates - 29CFL 19/12/2026')).toBe('chocolates');
    expect(especialidadDeOrigin('Urgencia Congelados - 58TAM 19/12/2026')).toBe('congelados');
    expect(especialidadDeOrigin('Urgencia Hogar - 01TPS 19/12/2026')).toBe('seco');
  });
});

describe('especialidadDeOrigin: los agregados de chocolates (24/12/2026)', () => {
  // Orígenes reales de Odoo, del 01/11 al 24/12/2026.
  it.each([
    'Agregado Chocolates 29CFL 23/12/2026',
    'Agregado Merry Candy Box 18/12/2026 (Chocolates)',
    'Agregado FC CHOCOLATES 01TPS 12/12/2026',
    'Agregado Calendario Adviento (Chocolates)',
    'Abastecimiento CANDYBOX Chocolates 58TAM 15/12/2026',
    'Abastecimiento Extra Chocolates Navideños 21NUC 19/12/2026',
    'Abastecimiento Extra Apertura Chocolates 62PLD 10/12/2026',
    'Agregado Chocolate 41ANA 05/12/2026',
    'FC A 01TPS 11/111/2026 Chocolates',
  ])('«%s» va a Chocolates', origen => {
    expect(especialidadDeOrigin(origen)).toBe('chocolates');
  });

  it('sin «agregado» o «abastecimiento» delante sigue en Seco, como «Devolución de Congelados»', () => {
    expect(especialidadDeOrigin('Devolución de Chocolates')).toBe('seco');
  });

  it('los agregados que no son de chocolates siguen en Seco', () => {
    expect(especialidadDeOrigin('Agregado Tienda 01TPS 26/11/2026 (espejo ANP a CD)')).toBe('seco');
    expect(especialidadDeOrigin('Abastecimiento Calcetines 06MQH 22/12/2026')).toBe('seco');
  });

  it('un agregado de congelados no se va a Chocolates', () => {
    expect(especialidadDeOrigin('Abastecimiento Congelados 58TAM 22/12/2026')).toBe('congelados');
  });
});

describe('especialidadDeOrigin: los agregados de congelados (30/12/2026)', () => {
  it.each([
    'Agregado helado Congelados 65POF 30/12/2026',
    'Agregado helado Congelados 56PZA 30/12/2026',
    'Agregado Congelados 34SMB 23/12/2026',
    'Abastecimiento Emergencia 58TAM con Congelados 16/12/2026',
    'Agregado helados 01TPS 30/12/2026',
  ])('«%s» va a Congelados', origen => {
    expect(especialidadDeOrigin(origen)).toBe('congelados');
  });

  it('el prefijo manda: una devolución de congelados sigue en Seco', () => {
    expect(especialidadDeOrigin('Devolución de Congelados 01TPS')).toBe('seco');
  });

  it('un agregado de chocolates sigue en Chocolates', () => {
    expect(especialidadDeOrigin('Agregado Chocolates 41ANA 22/12/2026')).toBe('chocolates');
  });
});

describe('fueraDeEstadisticas: Meli y Walmart Full (24/12/2026)', () => {
  it.each([
    'Abastecimiento Meli Full 99REC/Stock NonFood 21/12/2026',
    'Abastecimiento Meli Full Almacenamiento 10/12/2026',
    'Abastecimiento Walmart Full Food 18/12/2026',
    'Abastecimiento Walmart Full Altura 03/12/2026',
    'Agregado Sandalias Meli 14/12/2026',
    'Agregados Meli 09/12/2026',
  ])('«%s» queda fuera', origen => {
    expect(fueraDeEstadisticas(origen)).toBe(true);
  });

  it('lo de las tiendas queda, también una que se llama parecido', () => {
    expect(fueraDeEstadisticas('Abastecimiento Comida 41ANA 16/11/2026')).toBe(false);
    expect(fueraDeEstadisticas('Abastecimiento Hogar Melipilla 16/11/2026')).toBe(false);
    expect(fueraDeEstadisticas('Agregado Chocolates 29CFL 23/12/2026')).toBe(false);
    expect(fueraDeEstadisticas(null)).toBe(false);
  });
});

describe('fueraDeEstadisticas: otras áreas con la regla de la Planilla (29/12/2026)', () => {
  // Movimientos reales del 21/09 al 29/12/2026 que se colaban con la regla solo por origen.
  it.each([
    ['Abastecimiento Prioritarios 88ML 13/11/2026', '88ML/Stock'],
    ['Faltantes ML Full 20/10/2026', '88ML/Stock'],
    ['Abastecimiento Faltantes 28/12/2026', '88ML/Stock'],
    ['No Etiquetados a Web 01/10/2026', '99WEB/WR01-101-1'],
    ['Traspaso Seremi a Web 12/11/2026', '99WEB/Seremi - 1'],
    ['Agregado Seremi a Tiendas 29CFL 17/11/2026 (Con Fecha corta)', '29CFL/Entrada'],
  ])('«%s» a %s queda fuera', (origen, destino) => {
    expect(fueraDeEstadisticas(origen, destino)).toBe(true);
  });

  it('Walmart se reconoce también por el destino', () => {
    expect(fueraDeEstadisticas('Abastecimiento Prioritarios', '88WLT/Stock')).toBe(true);
  });

  it('Seremi y los traspasos a la Web se reconocen sin el destino, como en la Planilla', () => {
    expect(fueraDeEstadisticas('Agregado Seremi a Tiendas 32BNV 16/11/2026')).toBe(true);
    expect(fueraDeEstadisticas('Traspaso Seremi a Web PT2 25/11/2026')).toBe(true);
  });

  it.each([
    ['Abastecimiento Comida 78FER 27/11/2026', '78FER/Stock'],
    ['Abastecimiento Apertura Hogar 1 - 62PLD', '62PLD/Entrada'],
    ['Agregado exhibidores 03/11/2026', '29CFL/Entrada'],
    ['Abastecimiento Congelados 34SMB 02/11/2026', '99REC/Stock'],
  ])('lo de tienda queda: «%s» a %s', (origen, destino) => {
    expect(fueraDeEstadisticas(origen, destino)).toBe(false);
  });

  it('Falabella Full queda fuera por el destino (decisión del 29/12/2026)', () => {
    // 99REC/DT/154518 y 154517 (Pickers 1, 24 y 27/11) y uno a 88FAL cuyo origen no lo nombra.
    expect(fueraDeEstadisticas('Abastecimiento Falabella Full Picking NonFood 24/11/2026', '88FAL/Stock')).toBe(true);
    expect(fueraDeEstadisticas('Abastecimiento Almacenamiento 23/11/2026', '88FAL/Stock')).toBe(true);
  });

  it('un destino vacío, raro o con espacios no rompe nada', () => {
    expect(fueraDeEstadisticas('Abastecimiento Comida 41ANA', '')).toBe(false);
    expect(fueraDeEstadisticas('Abastecimiento Comida 41ANA', null)).toBe(false);
    expect(fueraDeEstadisticas('Abastecimiento Comida 41ANA', ' 88ml /Stock')).toBe(true);
  });
});
