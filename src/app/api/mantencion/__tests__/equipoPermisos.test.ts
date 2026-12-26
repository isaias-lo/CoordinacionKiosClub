import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// Ajustes › Equipo: solo Jesús y los administradores organizan quién pide para qué tienda. Un
// cuerpo inválido se corta antes de tocar la base (`supabaseServer` revienta si alguien lo llama).

let persona: { id: string; role: string; name: string } | null = null;
let tocoLaBase = false;

vi.mock('@/lib/apiAuth', () => ({ verifyPersona: async () => persona }));
vi.mock('@/lib/supabaseServer', () => ({
  supabaseServer: () => { tocoLaBase = true; throw new Error('este caso no debía tocar la base'); },
}));

const equipo = await import('../equipo/route');
const SUP = '11111111-1111-4111-8111-111111111111';
const req = (method: string, cuerpo?: unknown) => new NextRequest('http://x/api/mantencion/equipo', cuerpo === undefined ? { method } : {
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
});

beforeEach(() => { tocoLaBase = false; });

describe('/api/mantencion/equipo', () => {
  it.each([['GET'], ['POST'], ['DELETE']])('sin sesión, %s da 401', async (m) => {
    persona = null;
    const fn = m === 'GET' ? equipo.GET : m === 'POST' ? equipo.POST : equipo.DELETE;
    expect((await fn(req(m, m === 'GET' ? undefined : { supervisorId: SUP, codigoTienda: '05LP' }))).status).toBe(401);
    expect(tocoLaBase).toBe(false);
  });

  it.each([['supervisor-tienda'], ['tecnico-mantencion']])('%s no organiza el equipo: 403', async (role) => {
    persona = { id: 'u', role, name: 'X' };
    expect((await equipo.GET(req('GET'))).status).toBe(403);
    expect((await equipo.POST(req('POST', { supervisorId: SUP, codigoTienda: '05LP' }))).status).toBe(403);
    expect(tocoLaBase).toBe(false);
  });

  it('un cuerpo inválido: 400 sin tocar la base', async () => {
    persona = { id: 'j', role: 'encargado-mantencion', name: 'Jesus' };
    expect((await equipo.POST(req('POST', { supervisorId: 'no-es-uuid', codigoTienda: '05LP' }))).status).toBe(400);
    expect((await equipo.DELETE(req('DELETE', { supervisorId: SUP }))).status).toBe(400);
    expect(tocoLaBase).toBe(false);
  });

  it.each([['encargado-mantencion'], ['admin']])('%s sí llega a la base', async (role) => {
    persona = { id: 'j', role, name: 'X' };
    await equipo.GET(req('GET'));
    expect(tocoLaBase).toBe(true);
  });
});

describe('/api/mantencion/equipo · PATCH (el teléfono de «☎ Jesús»)', () => {
  it('sin sesión: 401', async () => {
    persona = null;
    expect((await equipo.PATCH(req('PATCH', { telefono: '9 1234 5678' }))).status).toBe(401);
    expect(tocoLaBase).toBe(false);
  });

  it('un técnico o un supervisor no lo cambia: 403', async () => {
    for (const role of ['tecnico-mantencion', 'supervisor-tienda']) {
      persona = { id: 'u', role, name: 'X' };
      expect((await equipo.PATCH(req('PATCH', { telefono: '9 1234 5678' }))).status).toBe(403);
    }
    expect(tocoLaBase).toBe(false);
  });

  it('lo que no es un número: 400 sin tocar la base', async () => {
    persona = { id: 'j', role: 'encargado-mantencion', name: 'Jesus' };
    expect((await equipo.PATCH(req('PATCH', { telefono: 'llámame' }))).status).toBe(400);
    expect((await equipo.PATCH(req('PATCH', { telefono: 912345678 }))).status).toBe(400);
    expect(tocoLaBase).toBe(false);
  });

  it('un número válido, o vacío para borrarlo, sí llega a la base', async () => {
    persona = { id: 'j', role: 'encargado-mantencion', name: 'Jesus' };
    await equipo.PATCH(req('PATCH', { telefono: '9 1234 5678' }));
    expect(tocoLaBase).toBe(true);
    tocoLaBase = false;
    await equipo.PATCH(req('PATCH', { telefono: '' }));
    expect(tocoLaBase).toBe(true);
  });
});
