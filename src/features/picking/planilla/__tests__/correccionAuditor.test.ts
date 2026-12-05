import { describe, it, expect } from 'vitest';
import {
  auditaronEnElDia, celdasDeLaCuenta, claveCorreccion, conAuditoresCorregidos, correccionPara,
  indiceCorrecciones, validarCambioAuditor, type CorreccionAuditor,
} from '../correccionAuditor';
import type { AuditorCelda } from '../auditores';

const aud = (nombre: string, cuenta: string, hora = '13:48'): AuditorCelda => ({ nombre, cuenta, hora });
const mapa = new Map<string, AuditorCelda[]>([
  ['43CUR|Aseo', [aud('Camilo Sanchez', 'Pickers 17')]],
  ['43CUR|Hogar', [aud('Camilo Sanchez', 'Pickers 17')]],
  ['41ANA|Comida', [aud('Camilo Sanchez', 'Pickers 17'), aud('Josue Suazo', 'Movimiento interno')]],
  ['39PSB|Comida', [aud('Karla Solar', 'Bodega Web')]],
]);
const corr = (p: Partial<CorreccionAuditor>): CorreccionAuditor => ({
  fecha: '2026-12-02', cod: '43CUR', seccion: 'Aseo', cuenta: 'Pickers 17', persona: 'Karla Solar', ...p,
});
const hoy = () => '2026-12-02';

describe('claveCorreccion', () => {
  it('iguala las grafías de los dos lados', () => {
    expect(claveCorreccion('2026-12-02', '23PEÑ', 'Comida', 'control interno'))
      .toBe(claveCorreccion('2026-12-02', '23PEN', 'COMIDA', 'Control Interno'));
  });
  it('distingue el día, la sección y la cuenta', () => {
    const k = claveCorreccion('2026-12-02', '43CUR', 'Aseo', 'Pickers 17');
    expect(k).not.toBe(claveCorreccion('2026-12-03', '43CUR', 'Aseo', 'Pickers 17'));
    expect(k).not.toBe(claveCorreccion('2026-12-02', '43CUR', 'Hogar', 'Pickers 17'));
    expect(k).not.toBe(claveCorreccion('2026-12-02', '43CUR', 'Aseo', 'Pickers 5'));
  });
});

describe('conAuditoresCorregidos', () => {
  it('cambia el nombre solo en la celda corregida y guarda el de Odoo', () => {
    const m = conAuditoresCorregidos(mapa, [corr({})], hoy);
    expect(m.get('43CUR|Aseo')).toEqual([{ ...aud('Karla Solar', 'Pickers 17'), corregido: true, nombreOdoo: 'Camilo Sanchez' }]);
    expect(m.get('43CUR|Hogar')).toEqual([aud('Camilo Sanchez', 'Pickers 17')]);
  });
  it('en una celda con dos cuentas, solo toca la cuenta corregida', () => {
    const m = conAuditoresCorregidos(mapa, [corr({ cod: '41ANA', seccion: 'Comida' })], hoy);
    expect(m.get('41ANA|Comida')!.map(a => [a.nombre, !!a.corregido])).toEqual([['Karla Solar', true], ['Josue Suazo', false]]);
  });
  it('usa el día de la tienda, no otro', () => {
    const m = conAuditoresCorregidos(mapa, [corr({ fecha: '2026-12-01' })], hoy);
    expect(m.get('43CUR|Aseo')![0].corregido).toBeUndefined();
  });
  it('corregir al mismo dueño no marca nada', () => {
    const m = conAuditoresCorregidos(mapa, [corr({ persona: 'camilo  sanchez' })], hoy);
    expect(m.get('43CUR|Aseo')![0].corregido).toBeUndefined();
  });
  it('sin correcciones devuelve lo mismo', () => {
    expect(conAuditoresCorregidos(mapa, [], hoy)).toEqual(mapa);
  });
});

describe('celdasDeLaCuenta y auditaronEnElDia', () => {
  it('lista las celdas que auditó una cuenta', () => {
    expect(celdasDeLaCuenta(mapa, 'pickers 17')).toEqual([
      { cod: '43CUR', seccion: 'Aseo' }, { cod: '43CUR', seccion: 'Hogar' }, { cod: '41ANA', seccion: 'Comida' },
    ]);
  });
  it('lista quiénes auditaron, sin repetir y en orden', () => {
    expect(auditaronEnElDia(mapa).map(p => p.nombre)).toEqual(['Camilo Sanchez', 'Josue Suazo', 'Karla Solar']);
  });
});

describe('correccionPara', () => {
  it('encuentra la corrección con la llave normalizada', () => {
    const ix = indiceCorrecciones([corr({})]);
    expect(correccionPara(ix, '2026-12-02', '43CUR', 'ASEO', 'pickers 17')).toBe('Karla Solar');
    expect(correccionPara(ix, '2026-12-02', '43CUR', 'HOGAR', 'pickers 17')).toBeNull();
  });
});

describe('validarCambioAuditor', () => {
  const ok = { fecha: '2026-12-02', cuenta: 'Pickers 17', persona: ' Karla   Solar ', celdas: [{ cod: '43CUR', seccion: 'Aseo' }] };
  it('acepta un cambio bien armado y limpia el nombre', () => {
    const v = validarCambioAuditor(ok);
    expect(v.ok && v.cambio.persona).toBe('Karla Solar');
  });
  it('persona null es volver a lo de Odoo', () => {
    const v = validarCambioAuditor({ ...ok, persona: null });
    expect(v.ok && v.cambio.persona).toBeNull();
  });
  it('no repite celdas', () => {
    const v = validarCambioAuditor({ ...ok, celdas: [ok.celdas[0], ok.celdas[0]] });
    expect(v.ok && v.cambio.celdas).toHaveLength(1);
  });
  it.each([
    [{ ...ok, fecha: '02/12/2026' }, /Fecha/],
    [{ ...ok, cuenta: ' ' }, /cuenta/],
    [{ ...ok, persona: '' }, /nombre/],
    [{ ...ok, celdas: [] }, /celda/],
    [{ ...ok, celdas: [{ cod: '43CUR', seccion: 'Congelados' }] }, /Celda inválida/],
  ])('rechaza lo mal armado (%#)', (body, motivo) => {
    const v = validarCambioAuditor(body);
    expect(v.ok).toBe(false);
    expect(!v.ok && v.motivo).toMatch(motivo);
  });
});
