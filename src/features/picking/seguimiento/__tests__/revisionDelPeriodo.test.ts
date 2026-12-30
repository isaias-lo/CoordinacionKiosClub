import { describe, it, expect } from 'vitest';
import { porRevisar, revisionDelPeriodo, type EntradaRevision } from '../revisionDelPeriodo';
import type { TablaBono } from '../bonoComoLaHoja';

const TABLA = (sinMarcar: string[], sinTerminaMes: boolean): TablaBono => ({
  filas: [], meta: 0, metaALaFecha: 0, diasHabiles: 0, diasHabilesALaFecha: 0, objetivo: 0, minimo: 0,
  sinTerminaMes, sinMarcar,
});
// Lo que la revisión del 28/12/2026 encontró en el respaldo (maqueta del 28/12).
const BASE: EntradaRevision = {
  desde: '2026-12-01', hasta: '2026-12-31', hoy: '2026-12-28',
  tabla: TABLA(['Ariana Nikol Velazco', 'Bryan Montecinos'], true),
  periodoHoja: { desde: '2026-12-24', hasta: '2026-12-31' },
  diasSinUnidadesHoja: ['2026-12-17', '2026-12-18'],
  control: [
    { fecha: '2026-12-24', movOdoo: 158, enRespaldo: 158, porDueno: 0, cuentaCon2: 10, estado: 'Revisar', detalle: '' },
    { fecha: '2026-12-28', movOdoo: 174, enRespaldo: 174, porDueno: 21, cuentaCon2: 1, estado: 'Revisar', detalle: '' },
  ],
  dias: [
    { fecha: '2026-12-25', feriado: true, especial: false, vale: 0, salida: '' },
    { fecha: '2026-12-24', feriado: false, especial: true, vale: 0.71, salida: '14:00' },
    { fecha: '2026-12-31', feriado: false, especial: true, vale: null, salida: '' },
  ],
  noValidadas: 0,
  packs: { conEfecto: 7, deMas: 76276 },
};

describe('revisionDelPeriodo', () => {
  const r = revisionDelPeriodo(BASE);
  const ids = (g: keyof typeof r) => r[g].map(i => i.id);

  it('para la jefatura: las marcas, el período de la hoja y los packs', () => {
    expect(ids('jefatura')).toEqual(['marcas', 'periodo', 'packs']);
    expect(r.jefatura[0].texto).toContain('el mínimo de unidades da 0');
    expect(r.jefatura[2].texto).toContain('76.276 unidades de más');
  });

  it('para ti: días sin unidades hoja, por dueño y cuentas compartidas', () => {
    expect(ids('tu')).toEqual(['sin-unidades-hoja', 'por-dueno', 'compartidas']);
    expect(r.tu[1].texto).toContain('28/12: 21');
  });

  it('el día especial sin hora de salida aparece recién cuando llega', () => {
    const el31 = revisionDelPeriodo({ ...BASE, hoy: '2026-12-31' });
    expect(el31.tu.map(i => i.id)).toContain('especial-2026-12-31');
    expect(ids('tu')).not.toContain('especial-2026-12-31');
  });

  it('bien: lo copiado calza, ninguna tanda de más de 7 h, feriados cargados', () => {
    expect(ids('bien')).toEqual(['copiado', 'no-validadas', 'feriados']);
  });

  it('lo copiado que no calza con Odoo pasa a «para ti» y sale de «bien»', () => {
    const d = revisionDelPeriodo({ ...BASE, control: [{ ...BASE.control[0], enRespaldo: 150 }] });
    expect(d.tu.map(i => i.id)).toContain('descuadre');
    expect(d.bien.map(i => i.id)).not.toContain('copiado');
  });

  it('sin nada pendiente, solo lo que está bien; el número de la pestaña cuenta jefatura y coordinador', () => {
    const limpio = revisionDelPeriodo({ ...BASE, tabla: TABLA([], false), periodoHoja: { desde: '2026-12-01', hasta: '2026-12-31' },
      diasSinUnidadesHoja: [], control: [], packs: { conEfecto: 0, deMas: 0 } });
    expect(porRevisar(limpio)).toBe(0);
    expect(porRevisar(r)).toBe(6);
  });
});
