import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// La tienda corrige o retira un pedido suyo solo mientras está «Recibido». Mantención y el técnico
// no entran por acá; un pedido de otra tienda, tampoco. Ver `utils/pedidoTienda.ts`.

let persona: { id: string; role: string; name: string } | null = null;
let misTiendas: Array<{ codigo: string; nombre: string; zona: string }> = [];
let fila: Record<string, unknown> | null = null;
let filasActualizadas: Array<{ id: string }> = [];
let tocoLaBase = false;
const updates: Array<{ cambios: Record<string, unknown>; filtros: Array<[string, string, unknown]> }> = [];
const eventos: unknown[] = [];

function consulta() {
  const filtros: Array<[string, string, unknown]> = [];
  let cambios: Record<string, unknown> | null = null;
  const b = {
    select: () => b,
    update: (c: Record<string, unknown>) => { cambios = c; return b; },
    eq: (k: string, v: unknown) => { filtros.push(['eq', k, v]); return b; },
    is: (k: string, v: unknown) => { filtros.push(['is', k, v]); return b; },
    maybeSingle: async () => ({ data: fila, error: null }),
    then: (ok: (v: unknown) => unknown) => {
      if (cambios) updates.push({ cambios, filtros });
      return Promise.resolve({ data: filasActualizadas, error: null }).then(ok);
    },
  };
  return b;
}

vi.mock('@/lib/apiAuth', () => ({ verifyPersona: async () => persona }));
vi.mock('@/lib/supabaseServer', () => ({
  supabaseServer: () => { tocoLaBase = true; return { from: () => consulta() }; },
}));
vi.mock('@/lib/mantencionServer', () => ({
  tiendasDe: async () => misTiendas,
  anotarEventos: async (_sb: unknown, _p: unknown, _id: string, ev: unknown) => { eventos.push(ev); },
}));
vi.mock('@/lib/mantencionHoja', () => ({ copiarAHojaDespues: () => {} }));

const { PATCH } = await import('../solicitudes/[id]/tienda/route');
const ID = '11111111-1111-4111-8111-111111111111';
const pedir = (id: string, cuerpo: unknown) => PATCH(
  new NextRequest(`http://x/api/mantencion/solicitudes/${id}/tienda`, { method: 'PATCH', body: JSON.stringify(cuerpo) }),
  { params: Promise.resolve({ id }) },
);
const filaDe = (p: Record<string, unknown> = {}) => ({
  id: ID, codigo_tienda: '05LP', categoria: null, descripcion: 'Foco apagado', urgencia: null, estado: 'pendiente',
  origen: 'app', duplicada_de: null, espera_motivo: null, espera_desde: null, espera_nota: null,
  creada_por_nombre: 'Ingrid', created_at: '2026-12-20T13:00:00Z', retirada_en: null, ...p,
});
const SUPERVISORA = { id: 'u', role: 'supervisor-tienda', name: 'Ingrid' };

beforeEach(() => {
  tocoLaBase = false;
  persona = SUPERVISORA;
  misTiendas = [{ codigo: '05LP', nombre: 'Luis Pasteur', zona: 'RM' }];
  fila = filaDe();
  filasActualizadas = [{ id: ID }];
  updates.length = 0;
  eventos.length = 0;
});

describe('PATCH /api/mantencion/solicitudes/:id/tienda', () => {
  it('sin sesión: 401 sin tocar la base', async () => {
    persona = null;
    expect((await pedir(ID, { accion: 'retirar' })).status).toBe(401);
    expect(tocoLaBase).toBe(false);
  });

  it.each([['encargado-mantencion'], ['admin'], ['tecnico-mantencion']])('%s no corrige por la tienda: 403', async (role) => {
    persona = { id: 'j', role, name: 'X' };
    expect((await pedir(ID, { accion: 'corregir', descripcion: 'otro texto' })).status).toBe(403);
    expect(tocoLaBase).toBe(false);
  });

  it('un cuerpo inválido es 400 y un id que no es uuid es 404, sin consultar', async () => {
    expect((await pedir(ID, { accion: 'descartar' })).status).toBe(400);
    const vacio = await pedir(ID, { accion: 'corregir', descripcion: '   ' });
    expect(vacio.status).toBe(400);
    expect((await vacio.json()).error).toBe('Escribe qué pasa');
    expect((await pedir('abc', { accion: 'retirar' })).status).toBe(404);
    expect(tocoLaBase).toBe(false);
  });

  it('un pedido de otra tienda: 403 y no se actualiza nada', async () => {
    fila = filaDe({ codigo_tienda: '26ALC' });
    expect((await pedir(ID, { accion: 'retirar' })).status).toBe(403);
    expect(updates).toHaveLength(0);
  });

  it('en ruta: 409 con el aviso de agregar una aclaración', async () => {
    fila = filaDe({ estado: 'programada' });
    const r = await pedir(ID, { accion: 'corregir', descripcion: 'Es la puerta del patio' });
    expect(r.status).toBe(409);
    expect((await r.json()).error).toMatch(/aclaración/);
    expect(updates).toHaveLength(0);
  });

  it('Recibido: corrige con el filtro de estado en el UPDATE y deja el texto anterior en la bitácora', async () => {
    const r = await pedir(ID, { accion: 'corregir', descripcion: 'Foco de la entrada apagado' });
    expect(r.status).toBe(200);
    expect(updates).toHaveLength(1);
    expect(updates[0].cambios).toMatchObject({ descripcion: 'Foco de la entrada apagado' });
    expect(updates[0].filtros).toEqual(expect.arrayContaining([['eq', 'estado', 'pendiente'], ['is', 'retirada_en', null]]));
    expect(eventos).toEqual([[{ campo: 'descripcion', anterior: 'Foco apagado', nuevo: 'Foco de la entrada apagado' }]]);
    expect((await r.json()).editadaEn).toEqual(expect.any(String));
  });

  it('si Mantención lo puso en una ruta entre la lectura y el UPDATE: 409 y sin bitácora', async () => {
    filasActualizadas = [];
    expect((await pedir(ID, { accion: 'retirar' })).status).toBe(409);
    expect(eventos).toHaveLength(0);
  });

  it('retirar deja la solicitud descartada con la marca de la tienda', async () => {
    const r = await pedir(ID, { accion: 'retirar' });
    expect(r.status).toBe(200);
    expect(updates[0].cambios).toMatchObject({ estado: 'descartada', retirada_en: expect.any(String) });
    expect(eventos).toEqual([[{ campo: 'estado', anterior: 'pendiente', nuevo: 'descartada' }]]);
  });
});
