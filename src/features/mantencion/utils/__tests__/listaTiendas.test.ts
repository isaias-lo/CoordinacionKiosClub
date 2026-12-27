import { describe, it, expect } from 'vitest';
import {
  esOrden, estadoEnLista, leerCanasta, lineaDePedido, ordenarFichas, quePasa, repartirCanasta, textoLoHizo, ultimaCerrada,
} from '../listaTiendas';
import type { SolicitudMant } from '../../tipos';
import type { VisitaMant } from '../visitaTienda';

const HOY = '2026-12-27';
const AHORA = new Date('2026-12-27T15:00:00Z');
let n = 0;
const sol = (p: Partial<SolicitudMant> = {}): SolicitudMant => ({
  id: `s${++n}`, codigoTienda: '05LP', nombreTienda: 'Luis Pasteur', categoria: null, descripcion: 'Foco apagado',
  urgencia: 'leve', estado: 'pendiente', origen: 'app', duplicadaDe: null, esperaMotivo: null, esperaDesde: null, esperaNota: null,
  creadaPorNombre: 'Ingrid Muñoz', creadaEn: '2026-12-24T13:00:00Z', fotos: [], comentarios: [], piezas: [], ...p,
});
const visita = (p: Partial<VisitaMant> = {}): VisitaMant => ({
  fecha: '2026-12-28', tecnicos: ['Pedro Rojas'], llegadaEn: null, resultado: null, resultadoEn: null,
  resultadoPorNombre: null, cierreEn: null, ...p,
});

describe('ordenarFichas', () => {
  const f = (codigo: string, urgentes: number, abiertas: number, diasMasAntigua: number) => ({ codigo, urgentes, abiertas, diasMasAntigua });
  // Llegan en orden de prioridad.
  const fichas = [f('A', 1, 3, 9), f('B', 0, 4, 21), f('C', 0, 5, 14), f('D', 1, 1, 2), f('E', 0, 2, 6)];
  const orden = (o: Parameters<typeof ordenarFichas>[1]) => ordenarFichas(fichas, o).map(x => x.codigo);

  it('prioridad deja el orden con que llegan', () => {
    expect(orden('prioridad')).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  it('urgencias: más urgentes primero, y a igual cantidad la más antigua', () => {
    expect(orden('urgencias')).toEqual(['A', 'D', 'B', 'C', 'E']);
  });

  it('cantidad: más abiertas primero', () => {
    expect(orden('cantidad')).toEqual(['C', 'B', 'A', 'E', 'D']);
  });

  it('antigüedad: la que lleva más días primero', () => {
    expect(orden('antiguedad')).toEqual(['B', 'C', 'A', 'E', 'D']);
  });

  it('un empate completo respeta la prioridad, para que nada salte de lugar al refrescar', () => {
    const iguales = [f('X', 0, 1, 1), f('Y', 0, 1, 1)];
    expect(ordenarFichas(iguales, 'cantidad').map(x => x.codigo)).toEqual(['X', 'Y']);
  });

  it('no cambia la lista que recibe', () => {
    const copia = [...fichas];
    ordenarFichas(fichas, 'cantidad');
    expect(fichas).toEqual(copia);
  });

  it('esOrden reconoce los cuatro y nada más', () => {
    expect(esOrden('urgencias')).toBe(true);
    expect(esOrden('otro')).toBe(false);
    expect(esOrden(null)).toBe(false);
  });
});

describe('quePasa', () => {
  const ficha = (p: Partial<{ diasMasAntigua: number; porRevisar: number }> = {}) => ({ diasMasAntigua: 3, porRevisar: 0, ...p });

  it('una urgente sin programar va primero', () => {
    expect(quePasa(ficha(), [sol({ urgencia: 'urgente' }), sol(), sol()], HOY, 7)).toBe('1 urgente sin programar · 2 sin programar');
  });

  it('sin programar con la más antigua pasada del umbral', () => {
    expect(quePasa(ficha({ diasMasAntigua: 21 }), [sol(), sol(), sol(), sol()], HOY, 7))
      .toBe('4 sin programar · la más antigua lleva 21 días');
  });

  it('las sin clasificar se cuentan una vez, como «por revisar»', () => {
    expect(quePasa(ficha({ porRevisar: 2 }), [sol({ urgencia: null }), sol({ urgencia: null }), sol()], HOY, 7))
      .toBe('2 por revisar · 1 sin programar');
  });

  it('la urgente que ya va en una ruta lo dice, con el día', () => {
    expect(quePasa(ficha(), [sol({ urgencia: 'urgente', estado: 'programada', visita: visita() })], HOY, 7))
      .toBe('La urgente ya va en la ruta de mañana');
  });

  it('en espera, con sus motivos; y la medida que falta del taller', () => {
    expect(quePasa(ficha(), [sol({ esperaMotivo: 'material' })], HOY, 7)).toBe('1 en espera (material)');
    expect(quePasa(ficha(), [sol({ estado: 'programada', piezas: [
      { id: 1, altoCm: null, anchoCm: null, cantidad: 2, ganchos: 0, sinMedida: true, fabricadaEn: null },
    ] })], HOY, 7)).toBe('Falta la medida de 2 piezas (taller)');
  });

  it('todo en ruta y nada más: cuántas van en ruta', () => {
    expect(quePasa(ficha(), [sol({ estado: 'programada' }), sol({ estado: 'en_ejecucion' })], HOY, 7)).toBe('2 en ruta');
  });

  it('las cerradas y las unidas no cuentan', () => {
    expect(quePasa(ficha(), [sol({ estado: 'cerrada' }), sol({ estado: 'descartada', duplicadaDe: 'x' }), sol()], HOY, 7))
      .toBe('1 sin programar');
  });
});

describe('estadoEnLista y lineaDePedido', () => {
  it('el estado de cada pedido en la lista', () => {
    expect(estadoEnLista(sol({ estado: 'programada', visita: visita() }), HOY)).toBe('En ruta mañana');
    expect(estadoEnLista(sol({ estado: 'programada' }), HOY)).toBe('En ruta');
    expect(estadoEnLista(sol({ estado: 'en_ejecucion' }), HOY)).toBe('El técnico está en la tienda');
    expect(estadoEnLista(sol({ estado: 'por_cerrar' }), HOY)).toBe('Por cerrar');
    expect(estadoEnLista(sol({ esperaMotivo: 'material' }), HOY)).toBe('En espera: material');
    expect(estadoEnLista(sol({ estado: 'no_resuelta' }), HOY)).toBe('No se pudo: reprogramar');
    expect(estadoEnLista(sol({ urgencia: null }), HOY)).toBe('Sin clasificar');
    expect(estadoEnLista(sol(), HOY)).toBe('Sin programar');
  });

  it('quién lo ingresó, por dónde y hace cuánto', () => {
    expect(lineaDePedido(sol(), HOY, AHORA).quien).toBe('Ingresó Ingrid Muñoz · por la app · hace 3 días');
    expect(lineaDePedido(sol({ origen: 'whatsapp', creadaPorNombre: 'Jesús' }), HOY, AHORA).quien)
      .toBe('Ingresó Jesús · por WhatsApp · hace 3 días');
    expect(lineaDePedido(sol({ creadaPorNombre: null, origen: 'visita' }), HOY, AHORA).quien)
      .toBe('Ingresó la tienda · en visita · hace 3 días');
  });
});

describe('textoLoHizo y ultimaCerrada', () => {
  it('lo hizo quien marcó el trabajo, el día que lo marcó', () => {
    const s = sol({ estado: 'cerrada', visita: visita({ fecha: '2026-12-19', resultadoPorNombre: 'Pedro Rojas', resultadoEn: '2026-12-19T15:00:00Z' }) });
    expect(textoLoHizo(s, HOY)).toBe('Lo hizo Pedro Rojas el 19/12');
  });

  it('sin nombre de quien marcó, los técnicos de la ruta', () => {
    expect(textoLoHizo(sol({ estado: 'por_cerrar', visita: visita({ fecha: '2026-12-26', tecnicos: ['Pedro Rojas', 'Luis Soto'] }) }), HOY))
      .toBe('Lo hizo Pedro Rojas y Luis Soto ayer');
  });

  it('abierta o sin visita: nada', () => {
    expect(textoLoHizo(sol({ visita: visita() }), HOY)).toBeNull();
    expect(textoLoHizo(sol({ estado: 'cerrada' }), HOY)).toBeNull();
  });

  it('la última cerrada es la de cierre más nuevo, con quién la hizo', () => {
    const vieja = sol({ estado: 'cerrada', descripcion: 'Vidrio trizado', visita: visita({ cierreEn: '2026-12-10T15:00:00Z', resultadoPorNombre: 'Luis Soto', resultadoEn: '2026-12-09T15:00:00Z' }) });
    const nueva = sol({ estado: 'cerrada', descripcion: 'Repisa suelta', visita: visita({ cierreEn: '2026-12-20T15:00:00Z', resultadoPorNombre: 'Pedro Rojas', resultadoEn: '2026-12-19T15:00:00Z' }) });
    expect(ultimaCerrada([vieja, nueva, sol()], HOY)).toBe('Última cerrada: Repisa suelta · lo hizo Pedro Rojas el 19/12');
  });

  it('sin cerradas: «Sin cierres»', () => {
    expect(ultimaCerrada([sol(), sol({ estado: 'descartada' })], HOY)).toBe('Sin cierres');
  });
});

describe('la canasta «+ A la ruta»', () => {
  it('leerCanasta: separa por comas, limpia y no repite', () => {
    expect(leerCanasta('05LP, 41VIN,,05LP ')).toEqual(['05LP', '41VIN']);
    expect(leerCanasta(null)).toEqual([]);
    expect(leerCanasta('')).toEqual([]);
  });

  it('leerCanasta: no deja pasar más de 50', () => {
    expect(leerCanasta(Array.from({ length: 60 }, (_, i) => `T${i}`).join(','))).toHaveLength(50);
  });

  it('repartirCanasta: van las que tienen trabajo para programar, en el orden elegido; las otras se dicen', () => {
    const candidatas = [{ codigo: '05LP' }, { codigo: '23PEÑ' }, { codigo: '41VIN' }];
    expect(repartirCanasta(['41VIN', '02SCL', '05lp'], candidatas)).toEqual({ van: ['41VIN', '05LP'], noVan: ['02SCL'] });
  });
});
