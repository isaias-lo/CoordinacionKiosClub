import { describe, it, expect } from 'vitest';
import {
  candidatasParaRuta, cuerpoDePublicacion, etiquetaDeDia, fueraDeLaLista, llevaDeSolicitud, opcionesDeDia, resumenCandidata,
  proyeccion, manejoDeTramos, textoManejo,
} from '../armarRuta';
import type { FichaTienda } from '../tablero';
import type { SolicitudMant, TiendaMant } from '../../tipos';

let n = 0;
const sol = (p: Partial<SolicitudMant> = {}): SolicitudMant => ({
  id: `s${++n}`, codigoTienda: '11ILC', nombreTienda: 'Isabel la Católica', categoria: null, descripcion: 'd',
  urgencia: 'media', estado: 'pendiente', origen: 'app', duplicadaDe: null, esperaMotivo: null, esperaDesde: null, esperaNota: null,
  creadaPorNombre: null, creadaEn: '2026-12-01T13:00:00Z', fotos: [], comentarios: [], piezas: [], ...p,
});
const ficha = (codigoTienda: string, diasMasAntigua = 3): FichaTienda =>
  ({ codigoTienda, nombre: codigoTienda, zona: 'RM', diasMasAntigua } as unknown as FichaTienda);

const tiendas: TiendaMant[] = [
  { codigo: '11ILC', nombre: 'Isabel la Católica', zona: 'RM', lat: -33.4262, lon: -70.577 },
  { codigo: '02SCL', nombre: 'San Carlos de Apoquindo', zona: 'RM', lat: -33.3919, lon: -70.5065 },
  { codigo: '31TLC', nombre: 'Talca', zona: 'Ruta Sur', lat: -35.4, lon: -71.6 },
  { codigo: 'CD', nombre: 'Bodega (CD)', zona: 'RM' },
];

describe('candidatasParaRuta', () => {
  it('sigue el orden del Tablero, no el de las solicitudes', () => {
    const c = candidatasParaRuta([ficha('02SCL'), ficha('11ILC')],
      [sol(), sol({ codigoTienda: '02SCL' })], tiendas);
    expect(c.map(x => x.codigo)).toEqual(['02SCL', '11ILC']);
  });

  it('urgentes primero; dentro de cada urgencia, la más antigua primero', () => {
    const [c] = candidatasParaRuta([ficha('11ILC')], [
      sol({ id: 'leve', urgencia: 'leve', creadaEn: '2026-11-01T10:00:00Z' }),
      sol({ id: 'media-nueva', urgencia: 'media', creadaEn: '2026-12-05T10:00:00Z' }),
      sol({ id: 'urg', urgencia: 'urgente', creadaEn: '2026-12-08T10:00:00Z' }),
      sol({ id: 'media-vieja', urgencia: 'media', creadaEn: '2026-11-20T10:00:00Z' }),
    ], tiendas);
    expect(c.trabajos.map(s => s.id)).toEqual(['urg', 'media-vieja', 'media-nueva', 'leve']);
    expect(c.urgentes).toBe(1);
  });

  it('deja fuera lo que no se puede programar: sin clasificar, en espera, ya programado', () => {
    const [c] = candidatasParaRuta([ficha('11ILC')], [
      sol({ id: 'ok' }), sol({ urgencia: null }), sol({ estado: 'programada' }),
      sol({ esperaMotivo: 'compra', esperaDesde: '2026-12-01T10:00:00Z' }),
    ], tiendas);
    expect(c.trabajos.map(s => s.id)).toEqual(['ok']);
  });

  it('una tienda de Ruta Sur o sin coordenadas no aparece', () => {
    const c = candidatasParaRuta([ficha('31TLC'), ficha('CD')],
      [sol({ codigoTienda: '31TLC' }), sol({ codigoTienda: 'CD' })], tiendas);
    expect(c).toEqual([]);
  });

  it('lo ya fabricado en Taller aparece como «lleva»', () => {
    const [c] = candidatasParaRuta([ficha('11ILC')], [sol({
      piezas: [{ id: 1, altoCm: 120, anchoCm: 90, cantidad: 2, ganchos: 0, sinMedida: false, fabricadaEn: '2026-12-10T10:00:00Z' }],
    })], tiendas);
    expect(c.lleva).toBe('2 piezas de 120 × 90 cm');
  });
});

describe('llevaDeSolicitud', () => {
  it('lo que falta fabricar no se lleva', () => {
    expect(llevaDeSolicitud(sol({
      piezas: [{ id: 1, altoCm: 120, anchoCm: 90, cantidad: 1, ganchos: 0, sinMedida: false, fabricadaEn: null }],
    }))).toBeNull();
  });
});

describe('resumenCandidata', () => {
  it('singular y plural', () => {
    expect(resumenCandidata({ trabajos: [sol()], urgentes: 0, diasMasAntigua: 1 })).toBe('1 trabajo · la más antigua: 1 día');
    expect(resumenCandidata({ trabajos: [sol(), sol()], urgentes: 2, diasMasAntigua: 9 }))
      .toBe('2 trabajos · 2 urgentes · la más antigua: 9 días');
  });
});

describe('fueraDeLaLista', () => {
  it('cuenta por qué cada cosa no aparece', () => {
    expect(fueraDeLaLista([
      sol({ esperaMotivo: 'proveedor', esperaDesde: 'x' }), sol({ codigoTienda: '31TLC' }),
      sol({ urgencia: null }), sol({ codigoTienda: 'CD' }), sol(),
    ], tiendas)).toEqual({ enEspera: 1, seEnvia: 1, porRevisar: 1, sinUbicacion: 1 });
  });
});

describe('opcionesDeDia', () => {
  it('jueves 10/12/2026: hoy, mañana y siguientes, sin domingo', () => {
    const o = opcionesDeDia('2026-12-10');
    expect(o.map(x => x.fecha)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-14', '2026-12-15', '2026-12-16']);
    expect(o[0].texto).toBe('Hoy, jue 10');
    expect(o[1].texto).toBe('Mañana, vie 11');
    expect(o[3].texto).toBe('Lun 14');
  });

  it('un sábado: mañana es domingo y se salta, pero «Mañana» no se le pone al lunes', () => {
    const o = opcionesDeDia('2026-12-12', 3);
    expect(o.map(x => x.texto)).toEqual(['Hoy, sáb 12', 'Lun 14', 'Mar 15']);
  });

  it('un domingo no se ofrece hoy: el lunes sí es «Mañana»', () => {
    expect(opcionesDeDia('2026-12-20', 2).map(x => x.texto)).toEqual(['Mañana, lun 21', 'Mar 22']);
  });
});

describe('etiquetaDeDia', () => {
  it('un domingo, «Rutas de hoy» dice «Hoy, dom 20» y no «Mañana, lun 21»', () => {
    expect(etiquetaDeDia('2026-12-20', '2026-12-20')).toBe('Hoy, dom 20');
  });

  it('mañana y los días siguientes', () => {
    expect(etiquetaDeDia('2026-12-21', '2026-12-20')).toBe('Mañana, lun 21');
    expect(etiquetaDeDia('2026-12-23', '2026-12-20')).toBe('Mié 23');
  });

  it('cruza el fin de mes', () => {
    expect(etiquetaDeDia('2027-01-01', '2026-12-31')).toBe('Mañana, vie 1');
  });
});

describe('cuerpoDePublicacion', () => {
  it('quita los trabajos desmarcados y las paradas que quedan vacías, respetando el orden', () => {
    expect(cuerpoDePublicacion('2026-12-12', ['t1', 't2'], [
      { codigo: '02SCL', trabajos: ['a', 'b'] }, { codigo: '11ILC', trabajos: ['c'] },
    ], new Set(['b', 'c']))).toEqual({
      fecha: '2026-12-12', tecnicoIds: ['t1', 't2'], paradas: [{ codigoTienda: '02SCL', solicitudIds: ['a'] }],
    });
  });
});

describe('proyeccion (mapa esquemático)', () => {
  const CD = { lat: -33.4126, lon: -70.6324 };
  const ILC = { lat: -33.4262, lon: -70.577 };
  const FLO = { lat: -33.5279, lon: -70.5758 };

  it('todo queda dentro del cuadro, con margen', () => {
    const pos = proyeccion([CD, ILC, FLO]);
    for (const p of [CD, ILC, FLO]) {
      const q = pos(p);
      expect(q.x).toBeGreaterThan(5); expect(q.x).toBeLessThan(95);
      expect(q.y).toBeGreaterThan(5); expect(q.y).toBeLessThan(95);
    }
  });

  it('el norte queda arriba y el este a la derecha', () => {
    const pos = proyeccion([CD, ILC, FLO]);
    expect(pos(FLO).y).toBeGreaterThan(pos(ILC).y);
    expect(pos(ILC).x).toBeGreaterThan(pos(CD).x);
  });

  it('un solo punto no divide por cero: queda al centro', () => {
    expect(proyeccion([CD])(CD)).toEqual({ x: 50, y: 50 });
  });
});

describe('manejoDeTramos / textoManejo (recorrido por calles, como el Enrutador)', () => {
  it('suma los tramos: metros → km con un decimal, segundos → minutos', () => {
    expect(manejoDeTramos([
      { distance: { value: 8200 }, duration: { value: 1140 } },
      { distance: { value: 10230 }, duration: { value: 1380 } },
    ])).toEqual({ km: 18.4, minutos: 42 });
  });

  it('un tramo sin dato cuenta cero', () => {
    expect(manejoDeTramos([{ distance: { value: 5000 } }, {}])).toEqual({ km: 5, minutos: 0 });
  });

  it('menos de una hora, más de una hora, horas justas', () => {
    expect(textoManejo({ km: 18.4, minutos: 42 })).toBe('18,4 km · 42 min de manejo');
    expect(textoManejo({ km: 31, minutos: 72 })).toBe('31 km · 1 h 12 min de manejo');
    expect(textoManejo({ km: 40.5, minutos: 120 })).toBe('40,5 km · 2 h de manejo');
  });
});
