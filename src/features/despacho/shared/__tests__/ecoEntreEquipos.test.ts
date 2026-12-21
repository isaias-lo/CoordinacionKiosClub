// @vitest-environment jsdom
// Varios equipos con Bodega abierta contra una base de mentira que se porta como la real: `jsonb`
// devuelve las claves en otro orden, cada escritura se reparte a todos, y gana la última.
//
// Lo que cuida: un cambio son pocas escrituras (no una tormenta), y nadie pierde un pallet.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Fila = { fecha: string; fuente: string; state: Record<string, unknown>; updated_at: string };
type Json = Record<string, unknown>;

/** El orden de claves de `jsonb`: primero las más cortas, después alfabético. */
function comoJsonb(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(comoJsonb);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v as Json)
    .sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1)).map(([k, x]) => [k, comoJsonb(x)]));
}
const espera = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

function crearBase() {
  const base = { fila: null as Fila | null, escrituras: 0, bajadas: 0, lecturas: 0, reloj: 0 };
  const oyentes: ((p: { new: Fila }) => void)[] = [];
  const cliente = (demora: { subir: number }) => ({
    from: () => ({
      upsert: (f: Fila) => ({ select: () => ({ maybeSingle: async () => {
        const cuerpo = JSON.parse(JSON.stringify(f)) as Fila;
        await espera(demora.subir);
        base.escrituras += 1;
        base.reloj = Math.max(base.reloj + 1, Date.now());
        const fila = { ...cuerpo, state: comoJsonb(cuerpo.state) as Json, updated_at: new Date(base.reloj).toISOString() };
        base.fila = fila;
        for (const o of oyentes) setTimeout(() => o({ new: JSON.parse(JSON.stringify(fila)) as Fila }), 80);
        return { data: { updated_at: fila.updated_at }, error: null };
      } }) }),
      select: () => {
        let desde = '';
        const q = {
          eq: () => q,
          gte: (_c: string, v: string) => { desde = v; return q; },
          maybeSingle: async () => {
            base.lecturas += 1;
            await espera(50);
            if (!base.fila || base.fila.updated_at < desde) return { data: null, error: null };
            base.bajadas += 1;
            return { data: JSON.parse(JSON.stringify(base.fila)) as Fila, error: null };
          },
        };
        return q;
      },
    }),
    channel: () => {
      const c = {
        on: (_e: string, _f: unknown, cb: (p: { new: Fila }) => void) => { oyentes.push(cb); return c; },
        subscribe: (cb?: (s: string) => void) => { setTimeout(() => cb?.('SUBSCRIBED'), 10); return c; },
      };
      return c;
    },
    removeChannel: () => {},
  });
  return { base, cliente };
}

type Ctx = { state: Json; dispatch: (a: unknown) => void };
interface Equipo { ctx: Ctx; demora: { subir: number }; raiz: Root }
const raices: Root[] = [];

const ESPEJOS = {
  nacional: {
    ruta: '@/context/AppContext', provider: 'AppProvider', hook: 'useApp',
    agregar: (slot: number, tienda = 'VIÑA') => ({ type: 'ADD_ITEM', tienda, item: { orden: 1, pkg: 'pallet', tipo: 'hogar', peso: 50 + slot, alto: 100, pickingSlotId: slot } }),
    items: (s: Json) => s.dispatch as Record<string, Json[]>,
  },
  santiago: {
    ruta: '@/features/despacho/santiago/context/SantiagoContext', provider: 'SantiagoProvider', hook: 'useSantiago',
    agregar: (slot: number, tienda = '18FLO') => ({ type: 'ADD_ITEM', item: { id: `x${slot}`, orden: 1, tiendaCod: tienda, tipo: 'Pallet', peso: 50 + slot, alto: 100, pickingSlotId: slot } }),
    items: (s: Json) => s.items as Record<string, Json[]>,
  },
} as const;
type Espejo = (typeof ESPEJOS)[keyof typeof ESPEJOS];

async function abrir(e: Espejo, cliente: (d: { subir: number }) => unknown): Promise<Equipo> {
  // Módulos propios por equipo: las lápidas viven en memoria de cada pestaña.
  vi.resetModules();
  localStorage.clear();
  const demora = { subir: 200 };
  vi.doMock('@/lib/supabase', () => ({ supabase: cliente(demora) }));
  vi.doMock('@/components/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'u' }, profile: {} }) }));
  vi.doMock('react', () => ({ ...React, default: React }));
  const m = (e.ruta === '@/context/AppContext'
    ? await import('@/context/AppContext')
    : await import('@/features/despacho/santiago/context/SantiagoContext')) as unknown as Record<string, unknown>;
  const eq = { demora } as Equipo;
  const usar = m[e.hook] as () => Ctx;
  const Ver = () => { eq.ctx = usar(); return null; };
  eq.raiz = createRoot(document.createElement('div'));
  raices.push(eq.raiz);
  await act(async () => { eq.raiz.render(React.createElement(m[e.provider] as React.FC<{ children: React.ReactNode }>, null, React.createElement(Ver))); });
  return eq;
}
/** De a poco: React corre los efectos al terminar cada `act`, y acá los efectos SON la sincronización. */
async function pasa(ms: number, paso = 250) {
  for (let t = 0; t < ms; t += paso) await act(async () => { await vi.advanceTimersByTimeAsync(paso); });
}
const slots = (e: Espejo, s: Json) => Object.values(e.items(s) ?? {}).flat().map(i => i.pickingSlotId as number).sort();

beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-12-21T15:00:00Z') }); });
afterEach(async () => {
  await act(async () => { for (const r of raices.splice(0)) r.unmount(); });
  vi.doUnmock('react');
  vi.useRealTimers();
});

describe.each(Object.entries(ESPEJOS))('%s: cuatro equipos abiertos', (_n, e) => {
  async function cuatro() {
    const b = crearBase();
    const eqs: Equipo[] = [];
    for (let i = 0; i < 4; i++) eqs.push(await abrir(e, b.cliente));
    await pasa(10_000);
    await act(async () => { eqs[0].ctx.dispatch(e.agregar(1)); });
    await pasa(30_000);
    b.base.escrituras = 0; b.base.bajadas = 0; b.base.lecturas = 0;
    return { ...b, eqs };
  }

  it('un pallet nuevo es UNA escritura y llega a todos', async () => {
    const { base, eqs } = await cuatro();
    await act(async () => { eqs[0].ctx.dispatch(e.agregar(2)); });
    await pasa(30_000);
    for (const q of eqs) expect(slots(e, q.ctx.state)).toEqual([1, 2]);
    expect(base.escrituras).toBe(1);
  });

  it('sin cambios, media hora de respaldo casi no baja el estado', async () => {
    const { base } = await cuatro();
    await pasa(30 * 60_000, 5_000);
    expect(base.escrituras).toBe(0);
    expect(base.lecturas).toBeGreaterThanOrEqual(4 * 28);
    expect(base.bajadas).toBeLessThanOrEqual(4 * 3);
  });

  it('un equipo lento pisa la fila con su copia vieja: no se pierde ningún pallet', async () => {
    const { base, eqs } = await cuatro();
    eqs[1].demora.subir = 1500;
    await act(async () => { eqs[1].ctx.dispatch(e.agregar(3, e === ESPEJOS.nacional ? 'ANTOFAGASTA' : '06MQH')); });
    await pasa(300);
    await act(async () => { eqs[0].ctx.dispatch(e.agregar(2)); });
    await pasa(60_000);
    expect(slots(e, base.fila!.state)).toEqual([1, 2, 3]);
    for (const q of eqs) expect(slots(e, q.ctx.state)).toEqual([1, 2, 3]);
    expect(base.escrituras).toBeLessThanOrEqual(6);
  });

  it('los cuatro agregan a la vez: están los cuatro', async () => {
    const { base, eqs } = await cuatro();
    await act(async () => { eqs.forEach((q, i) => q.ctx.dispatch(e.agregar(10 + i))); });
    await pasa(120_000);
    expect(slots(e, base.fila!.state)).toEqual([1, 10, 11, 12, 13]);
    for (const q of eqs) expect(slots(e, q.ctx.state)).toEqual([1, 10, 11, 12, 13]);
    const antes = base.escrituras;
    await pasa(120_000);
    expect(base.escrituras).toBe(antes);   // y se queda quieto
  });
});
