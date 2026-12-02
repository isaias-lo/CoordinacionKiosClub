import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// Solo Mantención anota sobre las piezas del taller: se corta en la API, antes de tocar la base.

let persona: { id: string; role: string; name: string } | null = null;
let tocoLaBase = false;

vi.mock('@/lib/apiAuth', () => ({ verifyPersona: async () => persona }));
vi.mock('@/lib/supabaseServer', () => ({
  supabaseServer: () => { tocoLaBase = true; throw new Error('no debería consultar'); },
}));

const { PATCH } = await import('../piezas/route');
const pedir = (cuerpo: unknown) => PATCH(
  new NextRequest('http://x/api/mantencion/piezas', { method: 'PATCH', body: JSON.stringify(cuerpo) }),
);

beforeEach(() => { tocoLaBase = false; });

describe('PATCH /api/mantencion/piezas', () => {
  it('sin sesión, 401', async () => {
    persona = null;
    expect((await pedir({ accion: 'fabricada', id: 1, fabricada: true })).status).toBe(401);
  });

  it('el supervisor de tienda no marca piezas: 403 sin tocar la base', async () => {
    persona = { id: 'u', role: 'supervisor-tienda', name: 'Ingri' };
    expect((await pedir({ accion: 'fabricada', id: 1, fabricada: true })).status).toBe(403);
    expect(tocoLaBase).toBe(false);
  });

  it('un cambio mal formado es 400, sin consultar', async () => {
    persona = { id: 'u', role: 'encargado-mantencion', name: 'Jesús' };
    expect((await pedir({ accion: 'fabricada', id: 1 })).status).toBe(400);
    expect((await pedir({ accion: 'medir', id: 1, altoCm: 12.5, anchoCm: 60, cantidad: 1 })).status).toBe(400);
    expect((await pedir({ accion: 'borrar', id: 1 })).status).toBe(400);
    expect(tocoLaBase).toBe(false);
  });
});
