import { describe, it, expect } from 'vitest';
import {
  COLUMNAS_PIEZA, COLUMNAS_SOLICITUD, piezaDeFila, solicitudDeFila, comentarioDeFila,
  type FilaPieza, type FilaSolicitud,
} from '../filas';

const fila: FilaSolicitud = {
  id: 's1', codigo_tienda: '26ALC', categoria: ' Eléctrico ', descripcion: 'No hay luz',
  urgencia: null, estado: 'pendiente', origen: 'app', duplicada_de: null,
  espera_motivo: null, espera_desde: null, espera_nota: null,
  creada_por_nombre: 'Ingri', created_at: '2026-11-21T15:00:00Z',
  retirada_en: null,
};

describe('solicitudDeFila', () => {
  it('pasa a camelCase y limpia la categoría', () => {
    expect(solicitudDeFila(fila, { nombreTienda: 'Alcántara' })).toMatchObject({
      id: 's1', codigoTienda: '26ALC', nombreTienda: 'Alcántara', categoria: 'Eléctrico',
      urgencia: null, estado: 'pendiente', esperaMotivo: null, fotos: [], comentarios: [], piezas: [],
    });
  });

  it('sin nombre de tienda usa el código', () => {
    expect(solicitudDeFila(fila).nombreTienda).toBe('26ALC');
  });

  it('trae cuándo la tienda la corrigió o la retiró', () => {
    const s = solicitudDeFila({ ...fila, retirada_en: '2026-12-27T14:22:00Z' }, { editadaEn: '2026-12-22T21:05:00Z' });
    expect(s.editadaEn).toBe('2026-12-22T21:05:00Z');
    expect(s.retiradaEn).toBe('2026-12-27T14:22:00Z');
    expect(solicitudDeFila(fila)).toMatchObject({ editadaEn: null, retiradaEn: null });
  });

  it('categoría vacía es «sin categoría»', () => {
    expect(solicitudDeFila({ ...fila, categoria: '  ' }).categoria).toBeNull();
  });

  it('un estado o una urgencia que la app no conoce no pasan tal cual', () => {
    const s = solicitudDeFila({ ...fila, estado: 'inventado', urgencia: 'altísima' });
    expect(s.estado).toBe('pendiente');
    expect(s.urgencia).toBeNull();
  });

  it('los orígenes conocidos pasan; uno desconocido es app', () => {
    expect(solicitudDeFila({ ...fila, origen: 'whatsapp' }).origen).toBe('whatsapp');
    expect(solicitudDeFila({ ...fila, origen: 'visita' }).origen).toBe('visita');
    expect(solicitudDeFila({ ...fila, origen: 'planilla' }).origen).toBe('planilla');
    expect(solicitudDeFila({ ...fila, origen: 'otro' }).origen).toBe('app');
  });

  it('en espera: motivo, fecha y nota', () => {
    const s = solicitudDeFila({
      ...fila, espera_motivo: 'aprobacion', espera_desde: '2026-11-25T12:00:00Z', espera_nota: ' gerencia ',
    });
    expect(s).toMatchObject({ esperaMotivo: 'aprobacion', esperaDesde: '2026-11-25T12:00:00Z', esperaNota: 'gerencia' });
  });

  it('un motivo de espera desconocido no deja la solicitud en espera a medias', () => {
    const s = solicitudDeFila({ ...fila, espera_motivo: 'otro', espera_desde: '2026-11-25T12:00:00Z', espera_nota: 'x' });
    expect(s).toMatchObject({ esperaMotivo: null, esperaDesde: null, esperaNota: null });
  });

  it('las columnas del select son las de la fila', () => {
    expect(COLUMNAS_SOLICITUD.split(',').map(c => c.trim()).sort()).toEqual(Object.keys(fila).sort());
  });
});

describe('piezaDeFila', () => {
  const fp: FilaPieza = {
    id: 7, solicitud_id: 's1', alto_cm: 128, ancho_cm: 82, cantidad: 2, ganchos: 0,
    sin_medida: false, fabricada_en: null,
  };

  it('pasa a camelCase', () => {
    expect(piezaDeFila(fp)).toEqual({
      id: 7, altoCm: 128, anchoCm: 82, cantidad: 2, ganchos: 0, sinMedida: false, fabricadaEn: null,
    });
  });

  it('una medida que no es un entero positivo queda sin medida', () => {
    expect(piezaDeFila({ ...fp, alto_cm: 0, ancho_cm: null, cantidad: 0 }))
      .toMatchObject({ altoCm: null, anchoCm: null, cantidad: 1 });
  });

  it('las columnas del select son las de la fila', () => {
    expect(COLUMNAS_PIEZA.split(',').map(c => c.trim()).sort()).toEqual(Object.keys(fp).sort());
  });
});

describe('comentarioDeFila', () => {
  it('pasa a camelCase', () => {
    expect(comentarioDeFila({
      id: 1, solicitud_id: 's1', tipo: 'pregunta', texto: '¿Desde cuándo?', autor_nombre: 'Jesús',
      created_at: '2026-11-21T15:00:00Z',
    })).toEqual({
      id: 1, solicitudId: 's1', tipo: 'pregunta', texto: '¿Desde cuándo?', autorNombre: 'Jesús',
      creadoEn: '2026-11-21T15:00:00Z',
    });
  });

  it('un tipo desconocido se descarta', () => {
    expect(comentarioDeFila({
      id: 1, solicitud_id: 's1', tipo: 'chisme', texto: 'x', autor_nombre: null, created_at: '',
    })).toBeNull();
  });
});
