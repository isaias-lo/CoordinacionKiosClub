import { describe, it, expect, vi, beforeEach } from 'vitest';

// La tabla ya tiene filas: `pushCounts` lee primero y escribe solo la diferencia.
const h = vi.hoisted(() => {
  const leer = vi.fn();
  const enTabla = vi.fn().mockResolvedValue({ error: null });
  const upsert = vi.fn().mockResolvedValue({ error: null });
  const del = vi.fn(() => ({ eq: () => ({ eq: () => ({ in: enTabla }) }) }));
  return { leer, enTabla, upsert, del };
});
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u' } } } }) },
    from: () => ({ upsert: h.upsert, delete: h.del, select: () => ({ eq: () => ({ eq: h.leer }) }) }),
  },
}));
vi.mock('../actividad', () => ({ logActividad: vi.fn() }));
import { pushCounts } from '../despachoSesion';

const fila = (tienda_cod: string, pallets: number) => ({ tienda_cod, pallets, bultos: 0, contenedores: 0, chocolates: 0 });
const c = (p: number) => ({ p, b: 0, c: 0, ch: 0 });

beforeEach(() => { vi.clearAllMocks(); });

describe('pushCounts escribe solo lo que cambió', () => {
  it('nada cambió: ni una escritura', async () => {
    h.leer.mockResolvedValue({ data: [fila('A', 1), fila('B', 2)], error: null });
    await pushCounts('regiones', { A: c(1), B: c(2) }, ['A', 'B', 'VACIA'], '2026-12-21');
    expect(h.upsert).not.toHaveBeenCalled();
    expect(h.del).not.toHaveBeenCalled();
  });
  it('sube solo la tienda distinta', async () => {
    h.leer.mockResolvedValue({ data: [fila('A', 1), fila('B', 2)], error: null });
    await pushCounts('regiones', { A: c(1), B: c(3) }, ['A', 'B'], '2026-12-21');
    expect(h.upsert.mock.calls[0][0]).toEqual([expect.objectContaining({ tienda_cod: 'B', pallets: 3 })]);
  });
  it('borra la que quedó sin carga solo si estaba en la tabla', async () => {
    h.leer.mockResolvedValue({ data: [fila('A', 1), fila('X', 2)], error: null });
    await pushCounts('regiones', { A: c(1) }, ['A', 'X', 'NUNCA'], '2026-12-21');
    expect(h.enTabla).toHaveBeenCalledWith('tienda_cod', ['X']);
  });
  it('si la lectura falla, escribe todo como antes', async () => {
    h.leer.mockResolvedValue({ data: null, error: { message: 'x' } });
    await pushCounts('regiones', { A: c(1), B: c(2) }, ['A', 'B'], '2026-12-21');
    expect(h.upsert.mock.calls[0][0]).toHaveLength(2);
  });
});
