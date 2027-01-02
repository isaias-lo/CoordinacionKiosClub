import { describe, it, expect, vi, beforeEach } from 'vitest';
import { COLUMNAS } from '@/features/picking/seguimiento/respaldoProductividad';
import { diasCorregidosAMano, escribirRespaldo } from '../respaldoSheet';

// La copia segura (28/12/2026): primero se escribe el día y después se borra su copia anterior. Se prueba con
// una planilla en memoria en lugar de Google Sheets (el cliente se reemplaza al nivel del import), que anota
// cada operación en orden para poder afirmar que nada se borra antes de escribir.
const hoja = vi.hoisted(() => ({
  pestanas: [] as { title: string; sheetId: number; filas: unknown[][] }[],
  log: [] as string[],
  fallarAppend: false,
  /** Otra copia que toca la hoja justo después de que escribimos (la primera relectura de la columna). */
  otraCopia: null as null | (() => void),
}));

vi.mock('googleapis', () => {
  const deRango = (rango: string) => {
    const m = /^'((?:[^']|'')+)'!(.+)$/.exec(rango);
    if (!m) throw new Error(`rango no esperado: ${rango}`);
    return { titulo: m[1].replace(/''/g, "'"), a1: m[2] };
  };
  const pestana = (titulo: string) => {
    const p = hoja.pestanas.find(x => x.title === titulo);
    if (!p) throw new Error(`no hay pestaña ${titulo}`);
    return p;
  };
  const porId = (id: number) => hoja.pestanas.find(x => x.sheetId === id)!;
  const columna = (letras: string) => letras.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  type Pedido = Record<string, unknown> & { requestBody?: { requests?: Record<string, never>[]; values?: unknown[][] } };
  const sheets = {
    spreadsheets: {
      get: async () => ({ data: { sheets: hoja.pestanas.map(p => ({
        properties: { sheetId: p.sheetId, title: p.title, gridProperties: { columnCount: 26 } },
      })) } }),
      batchUpdate: async ({ requestBody }: Pedido) => {
        for (const r of (requestBody?.requests ?? []) as Record<string, { range: Record<string, number>; sortSpecs: { dimensionIndex: number }[] }>[]) {
          if (r.deleteDimension) {
            hoja.log.push('borrar');
            const { sheetId, startIndex, endIndex } = r.deleteDimension.range;
            porId(sheetId).filas.splice(startIndex, endIndex - startIndex);
          } else if (r.sortRange) {
            hoja.log.push('ordenar');
            const p = porId(r.sortRange.range.sheetId);
            const i = r.sortRange.sortSpecs[0].dimensionIndex;
            const [enc, ...resto] = p.filas;
            resto.sort((a, b) => Number(a[i]) - Number(b[i]));
            p.filas = [enc, ...resto];
          } else if (r.repeatCell) {
            hoja.log.push('pintar');
          }
        }
        return { data: { replies: [] } };
      },
      values: {
        get: async ({ range }: { range: string }) => {
          const { titulo, a1 } = deRango(range);
          const p = pestana(titulo);
          if (a1 === '1:1') return { data: { values: [p.filas[0]] } };
          const m = /^([A-Z]+):\1$/.exec(a1);
          if (!m) throw new Error(`rango no esperado: ${range}`);
          if (hoja.otraCopia) { const f = hoja.otraCopia; hoja.otraCopia = null; f(); }
          return { data: { values: [p.filas.map(f => f[columna(m[1])])] } };
        },
        batchGet: async ({ ranges }: { ranges: string[] }) => ({ data: { valueRanges: ranges.map(range => {
          const { titulo, a1 } = deRango(range);
          const p = pestana(titulo);
          return { values: a1 === '1:1' ? [p.filas[0]] : [p.filas.map(f => f[columna(a1.split(':')[0])])] };
        }) } }),
        update: async ({ range, requestBody }: { range: string } & Pedido) => {
          hoja.log.push('encabezado');
          pestana(deRango(range).titulo).filas[0] = requestBody?.values?.[0] ?? [];
          return { data: {} };
        },
        append: async ({ range, requestBody }: { range: string } & Pedido) => {
          hoja.log.push('escribir');
          if (hoja.fallarAppend) throw new Error('Sheets no respondió');
          const { titulo } = deRango(range);
          const p = pestana(titulo);
          const inicio = p.filas.length + 1;
          p.filas.push(...(requestBody?.values ?? []));
          return { data: { updates: { updatedRange: `'${titulo}'!A${inicio}:P${p.filas.length}` } } };
        },
      },
    },
  };
  return { google: { auth: { GoogleAuth: class {} }, sheets: () => sheets } };
});

const SECO = [...COLUMNAS.Seco];
// 46372 es el 16/12/2026; 46373 el 17/12; 46374 el 18/12; 46378, 46379 y 46380, del 22 al 24/12.
const fila = (fecha: number, mov: string) => SECO.map((c, i) => (i === 0 ? fecha : c === 'Movimiento' ? mov : ''));
const nueva = (fecha: number, mov: string) => ({ 'Fecha': fecha, 'Movimiento': mov });
const movimientos = () => hoja.pestanas[0].filas.slice(1).map(f => f[1]);

beforeEach(() => {
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({ client_email: 'prueba@ejemplo.cl', private_key: 'solo-prueba' });
  hoja.pestanas = [{ title: 'Seco', sheetId: 1, filas: [
    SECO.slice(), fila(46372, 'A16'), fila(46373, 'VIEJA-1'), fila(46373, 'VIEJA-2'), fila(46374, 'A18'),
  ] }];
  hoja.log = [];
  hoja.fallarAppend = false;
  hoja.otraCopia = null;
});

describe('escribirRespaldo: primero escribe, después borra', () => {
  it('re-copiar el 17/12 escribe lo nuevo ANTES de borrar lo viejo, y queda solo lo nuevo', async () => {
    const r = await escribirRespaldo('2026-12-17', { Seco: [nueva(46373, 'N1'), nueva(46373, 'N2'), nueva(46373, 'N3')] });
    expect(movimientos()).toEqual(['A16', 'N1', 'N2', 'N3', 'A18']);
    expect(hoja.log.indexOf('escribir')).toBeLessThan(hoja.log.indexOf('borrar'));
    expect(r.Seco).toMatchObject({ escritas: 3, reemplazadas: 2 });
  });

  it('si la escritura falla, no se borra nada: la copia anterior del día queda entera', async () => {
    hoja.fallarAppend = true;
    await expect(escribirRespaldo('2026-12-17', { Seco: [nueva(46373, 'N1')] })).rejects.toThrow('Sheets no respondió');
    expect(movimientos()).toEqual(['A16', 'VIEJA-1', 'VIEJA-2', 'A18']);
    expect(hoja.log).not.toContain('borrar');
  });

  it('si otra copia movió las filas entre medio, no borra nada y lo dice: filas repetidas, nada perdido', async () => {
    hoja.otraCopia = () => { hoja.pestanas[0].filas.splice(1, 1); };
    await expect(escribirRespaldo('2026-12-17', { Seco: [nueva(46373, 'N1'), nueva(46373, 'N2')] }))
      .rejects.toThrow(/otra copia movió las filas/);
    expect(hoja.log).not.toContain('borrar');
    expect(movimientos()).toEqual(['VIEJA-1', 'VIEJA-2', 'A18', 'N1', 'N2']);
  });

  it('una pestaña sin filas nuevas ese día borra lo que tenía de ese día, como antes', async () => {
    const r = await escribirRespaldo('2026-12-17', { Seco: [] });
    expect(movimientos()).toEqual(['A16', 'A18']);
    expect(r.Seco).toMatchObject({ escritas: 0, reemplazadas: 2 });
  });

  it('el cierre de tres días deja lo nuevo de los tres, ordenado, y nada de lo viejo', async () => {
    hoja.pestanas[0].filas = [SECO.slice(), fila(46377, 'A21'), fila(46378, 'V22'), fila(46379, 'V23'), fila(46380, 'V24')];
    await escribirRespaldo(['2026-12-22', '2026-12-23', '2026-12-24'],
      { Seco: [nueva(46378, 'N22'), nueva(46379, 'N23'), nueva(46380, 'N24')] });
    expect(movimientos()).toEqual(['A21', 'N22', 'N23', 'N24']);
  });
});

describe('diasCorregidosAMano: volver a copiar un día borraría lo corregido', () => {
  const conAtribucion = (fecha: number, como: string) =>
    SECO.map((c, i) => (i === 0 ? fecha : c === 'Cómo se atribuyó' ? como : ''));
  it('dice qué días tienen filas corregidas y cuántas, sin escribir nada', async () => {
    hoja.pestanas[0].filas = [SECO.slice(), conAtribucion(46377, 'corrección del coordinador 30/12'),
      conAtribucion(46377, 'registro de olas'), conAtribucion(46378, 'registro de olas')];
    expect([...await diasCorregidosAMano(['2026-12-21', '2026-12-22'])]).toEqual([['2026-12-21', 1]]);
    expect(hoja.log).toEqual([]);
  });
});
