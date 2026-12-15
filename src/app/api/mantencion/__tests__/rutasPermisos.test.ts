import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// Fase 2: quién entra a cada ruta de la API, y que un cuerpo inválido se corte ANTES de tocar la
// base. `supabaseServer` revienta si alguien lo llama: un test que pasa por la base falla fuerte.

let persona: { id: string; role: string; name: string } | null = null;
let tocoLaBase = false;

vi.mock('@/lib/apiAuth', () => ({ verifyPersona: async () => persona }));
vi.mock('@/lib/supabaseServer', () => ({
  supabaseServer: () => { tocoLaBase = true; throw new Error('este caso no debía tocar la base'); },
}));
vi.mock('@/lib/mantencionHoja', () => ({ copiarAHojaDespues: () => {} }));

const tecnicos = await import('../tecnicos/route');
const rutas = await import('../rutas/route');
const rutaId = await import('../rutas/[id]/route');
const accion = await import('../rutas/accion/route');
const cierres = await import('../cierres/route');
const materiales = await import('../materiales/route');

const JESUS = { id: 'j', role: 'encargado-mantencion', name: 'Jesus' };
const TECNICO = { id: 't', role: 'tecnico-mantencion', name: 'Pedro' };
const SUPERVISOR = { id: 's', role: 'supervisor-tienda', name: 'Ingri' };

const req = (url: string, method = 'GET', cuerpo?: unknown) =>
  new NextRequest(`http://x${url}`, cuerpo === undefined ? { method } : {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
  });
const conId = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => { tocoLaBase = false; });

describe('sin sesión: 401 en todas', () => {
  it.each([
    ['tecnicos GET', () => tecnicos.GET(req('/api/mantencion/tecnicos'))],
    ['rutas GET', () => rutas.GET(req('/api/mantencion/rutas'))],
    ['rutas POST', () => rutas.POST(req('/api/mantencion/rutas', 'POST', {}))],
    ['rutas DELETE', () => rutaId.DELETE(req('/api/mantencion/rutas/x', 'DELETE'), conId('x'))],
    ['accion POST', () => accion.POST(req('/api/mantencion/rutas/accion', 'POST', {}))],
    ['cierres GET', () => cierres.GET(req('/api/mantencion/cierres'))],
    ['cierres POST', () => cierres.POST(req('/api/mantencion/cierres', 'POST', {}))],
    ['materiales GET', () => materiales.GET(req('/api/mantencion/materiales'))],
    ['materiales PATCH', () => materiales.PATCH(req('/api/mantencion/materiales', 'PATCH', {}))],
  ])('%s', async (_n, llamar) => {
    persona = null;
    expect((await llamar()).status).toBe(401);
    expect(tocoLaBase).toBe(false);
  });
});

describe('el supervisor de tienda no entra a nada de rutas: 403', () => {
  it.each([
    ['tecnicos GET', () => tecnicos.GET(req('/api/mantencion/tecnicos'))],
    ['rutas GET', () => rutas.GET(req('/api/mantencion/rutas'))],
    ['rutas POST', () => rutas.POST(req('/api/mantencion/rutas', 'POST', {}))],
    ['accion POST', () => accion.POST(req('/api/mantencion/rutas/accion', 'POST', { accion: 'llegue', paradaId: 1 }))],
    ['cierres POST', () => cierres.POST(req('/api/mantencion/cierres', 'POST', { accion: 'cerrar', trabajoId: 1 }))],
  ])('%s', async (_n, llamar) => {
    persona = SUPERVISOR;
    expect((await llamar()).status).toBe(403);
    expect(tocoLaBase).toBe(false);
  });
});

describe('el técnico marca su ruta, pero no arma, no borra, no cierra ni pide materiales: 403', () => {
  it.each([
    ['tecnicos GET', () => tecnicos.GET(req('/api/mantencion/tecnicos'))],
    ['rutas POST', () => rutas.POST(req('/api/mantencion/rutas', 'POST', {}))],
    ['rutas DELETE', () => rutaId.DELETE(req('/api/mantencion/rutas/x', 'DELETE'), conId('x'))],
    ['cierres GET', () => cierres.GET(req('/api/mantencion/cierres'))],
    ['cierres POST', () => cierres.POST(req('/api/mantencion/cierres', 'POST', { accion: 'cerrar', trabajoId: 1 }))],
    ['materiales GET', () => materiales.GET(req('/api/mantencion/materiales'))],
    ['materiales PATCH', () => materiales.PATCH(req('/api/mantencion/materiales', 'PATCH', { id: 1, estado: 'llego' }))],
  ])('%s', async (_n, llamar) => {
    persona = TECNICO;
    expect((await llamar()).status).toBe(403);
    expect(tocoLaBase).toBe(false);
  });
});

describe('cuerpos inválidos: 400 sin tocar la base', () => {
  it('publicar una ruta sin paradas', async () => {
    persona = JESUS;
    const r = await rutas.POST(req('/api/mantencion/rutas', 'POST', {
      fecha: '2026-12-12', tecnicoIds: ['22222222-2222-4222-8222-222222222222'], paradas: [],
    }));
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/paradas/);
    expect(tocoLaBase).toBe(false);
  });

  it('publicar sin quién va', async () => {
    persona = JESUS;
    const r = await rutas.POST(req('/api/mantencion/rutas', 'POST', {
      fecha: '2026-12-12', tecnicoIds: [], paradas: [{ codigoTienda: '11ILC', solicitudIds: ['11111111-1111-4111-8111-111111111111'] }],
    }));
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/quién va/);
  });

  it('«Listo» sin la foto del después', async () => {
    persona = TECNICO;
    const r = await accion.POST(req('/api/mantencion/rutas/accion', 'POST', {
      accion: 'listo', trabajoId: 1, texto: 'Cambié el sifón', fotos: [], clientOpId: 'op',
    }));
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/foto/);
    expect(tocoLaBase).toBe(false);
  });

  it('«No se pudo» por material sin decir qué falta', async () => {
    persona = TECNICO;
    const r = await accion.POST(req('/api/mantencion/rutas/accion', 'POST', {
      accion: 'no_se_pudo', trabajoId: 1, motivo: 'material', texto: 'No traía el foco', clientOpId: 'op',
    }));
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/material/);
  });

  it('devolver sin nota', async () => {
    persona = JESUS;
    const r = await cierres.POST(req('/api/mantencion/cierres', 'POST', { accion: 'devolver', trabajoId: 1 }));
    expect(r.status).toBe(400);
    expect(tocoLaBase).toBe(false);
  });

  it('un estado de material que no existe', async () => {
    persona = JESUS;
    const r = await materiales.PATCH(req('/api/mantencion/materiales', 'PATCH', { id: 1, estado: 'perdido' }));
    expect(r.status).toBe(400);
    expect(tocoLaBase).toBe(false);
  });

  it('borrar una ruta con un id que no es uuid: 404, no un 500', async () => {
    persona = JESUS;
    expect((await rutaId.DELETE(req('/api/mantencion/rutas/abc', 'DELETE'), conId('abc'))).status).toBe(404);
    expect(tocoLaBase).toBe(false);
  });
});

describe('con permiso y cuerpo válido, sí llega a la base', () => {
  it('Jesús consulta las rutas', async () => {
    persona = JESUS;
    const r = await rutas.GET(req('/api/mantencion/rutas'));
    expect(tocoLaBase).toBe(true);
    expect(r.status).toBe(500); // la base de mentira revienta: lo que importa es que llegó
  });

  it('el técnico marca «Llegué»', async () => {
    persona = TECNICO;
    await accion.POST(req('/api/mantencion/rutas/accion', 'POST', { accion: 'llegue', paradaId: 3 }));
    expect(tocoLaBase).toBe(true);
  });
});
