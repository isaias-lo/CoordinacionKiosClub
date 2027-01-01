import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Qué se escribe y qué no al copiar un día. La hoja y Estadísticas se reemplazan: acá solo importa si se llega a
// escribir.
const m = vi.hoisted(() => ({
  dia: {} as Record<string, unknown>,
  corregidos: new Map<string, number>(),
  falloAlRevisar: false,
  escribir: vi.fn(async () => ({})),
}));
vi.mock('@/lib/apiAuth', () => ({ verifyRuta: async () => true }));
vi.mock('@/lib/respaldoSheet', () => ({
  SinPermisoEnRespaldo: class extends Error {}, URL_RESPALDO: 'https://ejemplo.cl/hoja',
  completarPlanilla: async () => ({}), escribirRespaldo: m.escribir,
  diasCorregidosAMano: async () => { if (m.falloAlRevisar) throw new Error('Sheets no respondió'); return m.corregidos; },
}));
vi.mock('../datosDeControl', () => ({ leerDatosDeControl: async () => ({ nombresBono: null, nombreOlas: (p: string) => p }) }));
vi.mock('../estadisticasDelDia', () => ({ estadisticasDelDia: async () => m.dia }));

import { POST } from '../route';

const copiar = async (cuerpo: Record<string, unknown> = {}) => {
  const r = await POST(new NextRequest('https://ejemplo.cl/api/respaldo-productividad', {
    method: 'POST', body: JSON.stringify({ fecha: '2026-12-21', ...cuerpo }),
  }));
  return { status: r.status, j: await r.json() as { ok: boolean; error?: string; motivo?: string } };
};

beforeEach(() => {
  m.escribir.mockClear();
  m.corregidos = new Map();
  m.falloAlRevisar = false;
  m.dia = { pedidos: [{ id: 1, origin: '', partes: [] }], porEspecialidad: {} };
});

describe('copiar un día al respaldo', () => {
  it('si a Estadísticas le faltó una lectura, no escribe nada y dice cuál', async () => {
    m.dia = { error: 'no se pudo leer el registro de olas' };
    const { status, j } = await copiar();
    expect(status).toBe(502);
    expect(j.error).toContain('no se pudo leer el registro de olas. No se escribió nada');
    expect(m.escribir).not.toHaveBeenCalled();
  });

  it('un día con filas corregidas a mano avisa y espera un sí', async () => {
    m.corregidos = new Map([['2026-12-21', 10]]);
    const { status, j } = await copiar();
    expect(status).toBe(409);
    expect(j).toMatchObject({ ok: false, motivo: 'corregido-a-mano' });
    expect(j.error).toContain('10 filas corregidas');
    expect(m.escribir).not.toHaveBeenCalled();
  });

  it('si no se pudo revisar, tampoco escribe', async () => {
    m.falloAlRevisar = true;
    expect((await copiar()).status).toBe(502);
    expect(m.escribir).not.toHaveBeenCalled();
  });

  it('con el sí de quien mira, lo copia', async () => {
    m.corregidos = new Map([['2026-12-21', 10]]);
    expect((await copiar({ pisarCorregidas: true })).status).toBe(200);
    expect(m.escribir).toHaveBeenCalledTimes(1);
  });
});
