import { describe, expect, it, vi } from 'vitest';
import { crearBloqueDia, filasQueFaltan } from '../olasSheet';

// El 31/12/2026 la hoja PICKING tenía 43.953 filas y el último día terminaba en la 40.568.
describe('filasQueFaltan', () => {
  it('mientras el día cabe, la hoja no se toca', () => {
    expect(filasQueFaltan(43953, 40700)).toBe(0);
    expect(filasQueFaltan(43953, 43953)).toBe(0);
  });

  it('cuando no cabe, agrega lo que falta y una reserva', () => {
    expect(filasQueFaltan(43953, 44000)).toBe(47 + 3000);
  });

  it('si Sheets no dice cuántas filas tiene, no inventa', () => {
    expect(filasQueFaltan(undefined, 44000)).toBe(0);
    expect(filasQueFaltan(null, 44000)).toBe(0);
  });
});

// La hoja en memoria: anota en qué orden se le pide cada cosa.
const gs = vi.hoisted(() => ({ filas: 43953, log: [] as string[] }));
vi.mock('googleapis', () => ({ google: {
  auth: { GoogleAuth: class {} },
  sheets: () => ({ spreadsheets: {
    get: async ({ ranges }: { ranges?: string[] }) => {
      if (!ranges) return { data: { sheets: [{ properties: { sheetId: 7, title: 'PICKING', gridProperties: { rowCount: gs.filas } } }] } };
      gs.log.push('leer el rango');
      if (Number(/:Y(\d+)$/.exec(ranges[0])?.[1]) > gs.filas) throw new Error('exceeds grid limits');
      return { data: { sheets: [{ merges: [] }] } };
    },
    batchUpdate: async ({ requestBody }: { requestBody: { requests: Array<{ appendDimension?: { length: number } }> } }) => {
      const n = requestBody.requests[0].appendDimension?.length;
      if (n) { gs.log.push('agregar filas'); gs.filas += n; }
      return { data: {} };
    },
    values: { batchUpdate: async () => ({ data: {} }) },
  } }),
} }));

describe('crearBloqueDia cuando la hoja se acaba', () => {
  it('agrega las filas antes de leer o escribir más abajo del final', async () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({ client_email: 'prueba@ejemplo.cl', private_key: 'solo-prueba' });
    const r = await crearBloqueDia('2027-02-08', [{ tienda: '57CAS', seccion: 'COMIDA' }, { tienda: '', seccion: 'HOGAR' }],
      '#FFFFFF', { ultimaFila: 43952, moldeFila: 43900, colorAnterior: null });
    expect(gs.log).toEqual(['agregar filas', 'leer el rango']);
    expect(r).toEqual({ desde: 43953, hasta: 43954 });
  });
});
