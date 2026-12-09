import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// «Reescribir la hoja» es de Mantención: se corta antes de tocar la base o Google.

let persona: { id: string; role: string; name: string } | null = null;
let sincronizo = false;

vi.mock('@/lib/apiAuth', () => ({ verifyPersona: async () => persona }));
vi.mock('@/lib/mantencionHoja', () => ({
  sincronizarHojaMantencion: async () => {
    sincronizo = true;
    return { solicitudes: { agregadas: 1, actualizadas: 0, titulosNuevos: [] }, taller: { agregadas: 0, actualizadas: 0, titulosNuevos: [] } };
  },
}));

const { POST } = await import('../hoja/route');
const pedir = () => POST(new NextRequest('http://x/api/mantencion/hoja', { method: 'POST' }));

beforeEach(() => { sincronizo = false; });

describe('POST /api/mantencion/hoja', () => {
  it('sin sesión, 401', async () => {
    persona = null;
    expect((await pedir()).status).toBe(401);
    expect(sincronizo).toBe(false);
  });

  it('el supervisor de tienda no reescribe la hoja: 403', async () => {
    persona = { id: 'u', role: 'supervisor-tienda', name: 'Ingri' };
    expect((await pedir()).status).toBe(403);
    expect(sincronizo).toBe(false);
  });

  it('Mantención sí, y recibe el resultado', async () => {
    persona = { id: 'u', role: 'encargado-mantencion', name: 'Jesús' };
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(sincronizo).toBe(true);
    expect((await r.json()).solicitudes.agregadas).toBe(1);
  });
});
