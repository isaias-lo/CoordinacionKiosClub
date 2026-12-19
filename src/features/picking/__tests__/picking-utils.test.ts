import { describe, it, expect } from 'vitest';
import {
  stampFromISO,
  buildCanonicalId,
  sanitizeForBarcode,
  categoriesToContenido,
  fmtDuration,
  fmtSecs,
  cphColor,
  isAllowedPicker,
  relativeTime,
  isAbastecimientoOp,
  isPickeableState,
  parseOrigin,
  getStoreName,
  getStoreGroup,
  esOpCongelados,
  computeOdooProgress,
} from '../picking-utils';

describe('isPickeableState — qué cuenta para el semáforo de tienda', () => {
  it('pickeables (con stock reservado): assigned, partially_available, done', () => {
    expect(isPickeableState('assigned')).toBe(true);
    expect(isPickeableState('partially_available')).toBe(true);
    expect(isPickeableState('done')).toBe(true);
  });

  it('NO pickeables (sin stock reservado): confirmed, waiting', () => {
    // Caso 05LP: un 2º "Abastecimiento Aseo" en confirmed daba 5/6 (dejaba la tienda ámbar).
    expect(isPickeableState('confirmed')).toBe(false);
    expect(isPickeableState('waiting')).toBe(false);
  });

  it('estados desconocidos/vacíos no cuentan', () => {
    expect(isPickeableState('draft')).toBe(false);
    expect(isPickeableState('cancel')).toBe(false);
    expect(isPickeableState('')).toBe(false);
  });
});

// ─── stampFromISO ─────────────────────────────────────────────────────────────

describe('stampFromISO', () => {
  it('converts YYYY-MM-DD to DDMMYYYYformat', () => {
    expect(stampFromISO('2025-06-12')).toBe('12062025');
  });

  it('preserves leading zeros in day and month', () => {
    expect(stampFromISO('2024-01-05')).toBe('05012024');
  });
});

// ─── buildCanonicalId ─────────────────────────────────────────────────────────

describe('buildCanonicalId', () => {
  const date = '2025-06-12'; // stamp = "12062025"

  it('builds Pallet id: P{seq}{cod}{stamp}P', () => {
    expect(buildCanonicalId('P', 3, 'LAS', date)).toBe('P3LAS12062025P');
  });

  it('builds Bulto id: {seq}B{cod}{stamp}B', () => {
    expect(buildCanonicalId('B', 1, 'VIT', date)).toBe('1BVIT12062025B');
  });

  it('builds Chocolates id: CH{seq}{cod}{stamp}CH', () => {
    expect(buildCanonicalId('CH', 2, 'MAI', date)).toBe('CH2MAI12062025CH');
  });

  it('builds Contenedor id: C{seq}{cod}{stamp}C', () => {
    expect(buildCanonicalId('C', 5, 'PRO', date)).toBe('C5PRO12062025C');
  });

  it('uses fallback for unknown tipo', () => {
    expect(buildCanonicalId('otro', 1, 'TST', date)).toBe('1TST12062025');
  });

  it('builds Caja Cartón id: CC{seq}{cod}{stamp}CC', () => {
    expect(buildCanonicalId('CC', 4, 'LAS', date)).toBe('CC4LAS12062025CC');
  });

  it('builds Caja Negra id: CN{seq}{cod}{stamp}CN', () => {
    expect(buildCanonicalId('CN', 6, 'VIT', date)).toBe('CN6VIT12062025CN');
  });
});

// ─── sanitizeForBarcode ───────────────────────────────────────────────────────

describe('sanitizeForBarcode', () => {
  it('strips accent marks', () => {
    expect(sanitizeForBarcode('Área de café')).toBe('Area de cafe');
  });

  it('removes non-printable-ASCII characters', () => {
    expect(sanitizeForBarcode('Hello\x00World')).toBe('HelloWorld');
  });

  it('trims surrounding whitespace', () => {
    expect(sanitizeForBarcode('  hello  ')).toBe('hello');
  });

  it('leaves plain ASCII unchanged', () => {
    expect(sanitizeForBarcode('Picker 5')).toBe('Picker 5');
  });
});

// ─── categoriesToContenido ────────────────────────────────────────────────────

describe('categoriesToContenido', () => {
  it('returns "chocolate" when chocolates present (priority)', () => {
    expect(categoriesToContenido(['Chocolates', 'Comida'])).toBe('chocolate');
  });

  it('returns "completo" when comida + aseo + hogar', () => {
    expect(categoriesToContenido(['Comida', 'Aseo', 'Hogar'])).toBe('completo');
  });

  it('returns "comida-aseo" when comida + aseo', () => {
    expect(categoriesToContenido(['Comida', 'Limpieza'])).toBe('comida-aseo');
  });

  it('returns "aseo-hogar" when aseo + hogar', () => {
    expect(categoriesToContenido(['Aseo', 'Hogar'])).toBe('aseo-hogar');
  });

  it('returns "mixto" when comida + hogar', () => {
    expect(categoriesToContenido(['Comida', 'Hogar'])).toBe('mixto');
  });

  it('returns "comida" for comida alone', () => {
    expect(categoriesToContenido(['Alimentos frescos'])).toBe('comida');
  });

  it('returns "aseo" for aseo alone', () => {
    expect(categoriesToContenido(['Aseo personal'])).toBe('aseo');
  });

  it('returns "hogar" as fallback', () => {
    expect(categoriesToContenido(['Hogar'])).toBe('hogar');
  });

  it('returns "hogar" for empty array', () => {
    expect(categoriesToContenido([])).toBe('hogar');
  });

  it('returns "congelados" when Congelados present (priority over chocolate)', () => {
    expect(categoriesToContenido(['Congelados'])).toBe('congelados');
    expect(categoriesToContenido(['Congelados', 'Chocolates'])).toBe('congelados');
  });
});

// ─── fmtDuration ─────────────────────────────────────────────────────────────

describe('fmtDuration', () => {
  it('returns "—" for zero minutes', () => {
    expect(fmtDuration(0)).toBe('—');
  });

  it('returns "—" for negative', () => {
    expect(fmtDuration(-5)).toBe('—');
  });

  it('formats minutes only when < 60', () => {
    expect(fmtDuration(45)).toBe('45m');
  });

  it('formats hours and minutes', () => {
    expect(fmtDuration(90)).toBe('1h 30m');
  });

  it('formats exact hours with 0 minutes', () => {
    expect(fmtDuration(120)).toBe('2h 0m');
  });
});

// ─── fmtSecs ─────────────────────────────────────────────────────────────────

describe('fmtSecs', () => {
  it('returns "—" for zero', () => {
    expect(fmtSecs(0)).toBe('—');
  });

  it('returns seconds only when < 60', () => {
    expect(fmtSecs(45)).toBe('45s');
  });

  it('formats minutes and seconds', () => {
    expect(fmtSecs(90)).toBe('1m 30s');
  });

  it('omits seconds when exactly a whole minute', () => {
    expect(fmtSecs(120)).toBe('2m');
  });
});

// ─── cphColor ─────────────────────────────────────────────────────────────────

describe('cphColor', () => {
  it('returns grey for 0 (no activity)', () => {
    expect(cphColor(0)).toBe('#9CA3AF');
  });

  it('returns red for low performance (< 60)', () => {
    expect(cphColor(30)).toBe('#DC2626');
  });

  it('returns orange for mid performance (60–89)', () => {
    expect(cphColor(75)).toBe('#D97706');
  });

  it('returns green for high performance (>= 90)', () => {
    expect(cphColor(100)).toBe('#16A34A');
  });

  it('returns green at exactly 90', () => {
    expect(cphColor(90)).toBe('#16A34A');
  });

  it('returns orange at exactly 60', () => {
    expect(cphColor(60)).toBe('#D97706');
  });
});

// ─── isAllowedPicker ──────────────────────────────────────────────────────────

describe('isAllowedPicker', () => {
  it('allows Picker 1 through 18', () => {
    expect(isAllowedPicker('Picker 1')).toBe(true);
    expect(isAllowedPicker('Picker 18')).toBe(true);
    expect(isAllowedPicker('Pickers 5')).toBe(true);
  });

  it('rejects Picker 0 and Picker 19', () => {
    expect(isAllowedPicker('Picker 0')).toBe(false);
    expect(isAllowedPicker('Picker 19')).toBe(false);
  });

  it('allows Adquisiciones (with or without accent)', () => {
    expect(isAllowedPicker('Adquisiciones')).toBe(true);
    expect(isAllowedPicker('Adquisición')).toBe(true);
  });

  it('allows Calidad', () => {
    expect(isAllowedPicker('Calidad')).toBe(true);
  });

  it('rejects arbitrary names', () => {
    expect(isAllowedPicker('Juan Perez')).toBe(false);
    expect(isAllowedPicker('Bodega')).toBe(false);
  });

  it('is case-insensitive and trims whitespace', () => {
    expect(isAllowedPicker('  PICKER 3  ')).toBe(true);
    expect(isAllowedPicker('CALIDAD')).toBe(true);
  });
});

// ─── relativeTime ─────────────────────────────────────────────────────────────

describe('relativeTime', () => {
  const now = new Date('2025-06-12T10:00:00Z').getTime();

  it('returns "ahora mismo" when < 1 min ago', () => {
    const ts = new Date(now - 30_000).toISOString();
    expect(relativeTime(ts, now)).toBe('ahora mismo');
  });

  it('returns "hace N min" when < 60 min ago', () => {
    const ts = new Date(now - 5 * 60_000).toISOString();
    expect(relativeTime(ts, now)).toBe('hace 5 min');
  });

  it('returns "hace N h" when >= 60 min ago', () => {
    const ts = new Date(now - 2.5 * 60 * 60_000).toISOString();
    expect(relativeTime(ts, now)).toBe('hace 2 h');
  });

  it('returns "hace 1 min" exactly at 1 minute', () => {
    const ts = new Date(now - 60_000).toISOString();
    expect(relativeTime(ts, now)).toBe('hace 1 min');
  });
});

// ─── isAbastecimientoOp ───────────────────────────────────────────────────────

describe('isAbastecimientoOp', () => {
  it('returns true for Abastecimiento Comida', () => {
    expect(isAbastecimientoOp('Abastecimiento Comida 29CFL Fecha(12/06/2025)')).toBe(true);
  });

  it('returns true for Abastecimiento Aseo', () => {
    expect(isAbastecimientoOp('Abastecimiento Aseo 01VIT')).toBe(true);
  });

  it('returns true for Abastecimiento Chocolates', () => {
    expect(isAbastecimientoOp('Abastecimiento Chocolates LAS')).toBe(true);
  });

  it('returns true for Abastecimiento Chocolate (singular)', () => {
    expect(isAbastecimientoOp('Abastecimiento Chocolate LAS')).toBe(true);
  });

  it('returns false for unrelated origins', () => {
    expect(isAbastecimientoOp('Recepcion tienda LAS')).toBe(false);
  });

  it('returns true for Abastecimiento Congelados', () => {
    expect(isAbastecimientoOp('Abastecimiento Congelados 29CFL Fecha(12/06/2025)')).toBe(true);
  });
});

// ─── parseOrigin ─────────────────────────────────────────────────────────────

describe('parseOrigin', () => {
  it('extracts categories from Abastecimiento keywords', () => {
    const { categories } = parseOrigin('Abastecimiento Comida 29CFL Fecha(12/06/2025)');
    expect(categories).toContain('Comida');
  });

  it('extracts Chocolates category from singular origin text (Abastecimiento Chocolate)', () => {
    const { categories } = parseOrigin('Abastecimiento Chocolate 35BN2 Fecha(12/06/2025)');
    expect(categories).toContain('Chocolates');
  });

  it('extracts multiple categories', () => {
    const { categories } = parseOrigin('Abastecimiento Comida, Abastecimiento Aseo 01VIT');
    expect(categories).toContain('Comida');
    expect(categories).toContain('Aseo');
  });

  it('extracts store code from digit+letter pattern', () => {
    const { storeCode } = parseOrigin('Abastecimiento Comida 29CFL Fecha(12/06/2025)');
    expect(storeCode).toBe('29CFL');
  });

  it('extracts date from Fecha(DD/MM/YYYY) format', () => {
    const { originDate } = parseOrigin('Abastecimiento Comida 29CFL Fecha(12/06/2025)');
    expect(originDate).toBe('12/06/2025');
  });

  it('returns empty strings when nothing matches', () => {
    const { storeCode, originDate, categories } = parseOrigin('Operacion sin datos');
    expect(storeCode).toBe('');
    expect(originDate).toBe('');
    expect(categories).toHaveLength(0);
  });

  it('falls back to parenthetical categories', () => {
    const { categories } = parseOrigin('Transferencia (Frutas, Verduras)');
    expect(categories).toContain('Frutas');
    expect(categories).toContain('Verduras');
  });

  it('extracts Congelados category, store code and date', () => {
    const { categories, storeCode, originDate } = parseOrigin('Abastecimiento Congelados 29CFL Fecha(12/06/2025)');
    expect(categories).toContain('Congelados');
    expect(storeCode).toBe('29CFL');
    expect(originDate).toBe('12/06/2025');
  });
});

// ─── getStoreName ─────────────────────────────────────────────────────────────

describe('getStoreName', () => {
  it('returns the code itself for unknown stores', () => {
    expect(getStoreName('UNKNOWN')).toBe('UNKNOWN');
  });
});

// ─── getStoreGroup ────────────────────────────────────────────────────────────

describe('getStoreGroup', () => {
  it('returns "santiago" for unknown store code (default)', () => {
    const result = getStoreGroup({ cod: 'UNKNOWN', name: 'X', sources: [] });
    expect(result).toBe('santiago');
  });

  it('returns "region" when sources includes "regiones"', () => {
    const result = getStoreGroup({ cod: 'UNKNOWN', name: 'X', sources: ['regiones'] });
    expect(result).toBe('region');
  });
});

describe('las «Urgencia» en Picking y en el avance de Bodega (19/12/2026)', () => {
  it('Picking las muestra, con su sección, su tienda y su fecha', () => {
    const origin = 'Urgencia Comida - 20CTC 19/12/2026';
    expect(isAbastecimientoOp(origin)).toBe(true);
    expect(parseOrigin(origin)).toEqual({ categories: ['Comida'], storeCode: '20CTC', originDate: '19/12/2026' });
  });
  it('la de Congelados cuenta como congelados; las demás no', () => {
    expect(esOpCongelados('Urgencia Congelados - 58TAM 19/12/2026')).toBe(true);
    expect(esOpCongelados('Urgencia Comida - 20CTC 19/12/2026')).toBe(false);
    expect(esOpCongelados('Abastecimiento Congelados 58TAM 19/12/2026')).toBe(true);
  });
  it('el avance de la tienda las cuenta', () => {
    const avance = computeOdooProgress([
      { origin: 'Abastecimiento Comida 20CTC 19/12/2026', state: 'done', toLocation: '20CTC/Entrada' },
      { origin: 'Urgencia Hogar - 20CTC 19/12/2026', state: 'assigned', toLocation: '20CTC/Entrada' },
    ]);
    expect(avance['20CTC']).toEqual({ total: 2, done: 1, congTotal: 0, congDone: 0 });
  });
});
