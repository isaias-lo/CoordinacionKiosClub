import { beforeEach, describe, expect, it, vi } from 'vitest';

const base = vi.hoisted(() => ({ cal: null as Record<string, unknown> | null }));
vi.mock('@/lib/calendarioSync', () => ({
  fetchCalendarioSupa: async () => base.cal,
  subscribeToCalendarioSupa: () => () => {},
}));

import { esCalendarioDelCodigo, refreshCalendario } from '../useCalendario';

describe('esCalendarioDelCodigo', () => {
  beforeEach(() => { base.cal = null; });

  it('si la base no contesta, se sabe que el calendario no es el guardado', async () => {
    expect(esCalendarioDelCodigo(await refreshCalendario())).toBe(true);
  });
  it('el guardado, no', async () => {
    base.cal = { JU: { rm: ['59EGN'], costa: [], fal: [] } };
    expect(esCalendarioDelCodigo(await refreshCalendario())).toBe(false);
  });
});
