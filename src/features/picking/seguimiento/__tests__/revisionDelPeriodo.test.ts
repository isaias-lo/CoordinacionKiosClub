import { describe, it, expect } from 'vitest';
import { diasEnPalabras, diasPorCopiar, firmasDe, porRevisar, revisionDelPeriodo, type EntradaRevision } from '../revisionDelPeriodo';
import { conRevisadas, leerRevisados, textoRevisados } from '../revisadosGuardados';
import type { TablaBono } from '../bonoComoLaHoja';

const TABLA = (sinMarcar: string[], sinTerminaMes: boolean): TablaBono => ({
  filas: [], meta: 0, metaALaFecha: 0, diasHabiles: 0, diasHabilesALaFecha: 0, objetivo: 0, minimo: 0,
  sinTerminaMes, sinMarcar, conEquipo: false,
});
// Del 1 al 23 de diciembre, los días hábiles ya copiados y sin nada que mirar. El 8 es feriado.
const HASTA_EL_23 = [1, 2, 3, 4, 7, 9, 10, 11, 14, 15, 16, 17, 18, 21, 22, 23].map(d => ({
  fecha: `2026-12-${String(d).padStart(2, '0')}`, movOdoo: 150, enRespaldo: 150, porDueno: 0, cuentaCon2: 0, estado: 'OK', detalle: '' }));
// Lo que la revisión del 28/12/2026 encontró en el respaldo (maqueta del 28/12).
const BASE: EntradaRevision = {
  desde: '2026-12-01', hasta: '2026-12-31', hoy: '2026-12-28', hojaLeida: true,
  tabla: TABLA(['Persona Dos', 'Persona Uno'], true),
  periodoHoja: { desde: '2026-12-24', hasta: '2026-12-31' },
  diasSinUnidadesHoja: ['2026-12-17', '2026-12-18'],
  control: [
    ...HASTA_EL_23,
    { fecha: '2026-12-24', movOdoo: 158, enRespaldo: 158, porDueno: 0, cuentaCon2: 10, estado: 'Revisar', detalle: '' },
    { fecha: '2026-12-28', movOdoo: 174, enRespaldo: 174, porDueno: 21, cuentaCon2: 1, estado: 'Revisar', detalle: '' },
  ],
  dias: [
    { fecha: '2026-12-08', feriado: true, especial: false, vale: 0, salida: '' },
    { fecha: '2026-12-25', feriado: true, especial: false, vale: 0, salida: '' },
    { fecha: '2026-12-24', feriado: false, especial: true, vale: 0.71, salida: '14:00' },
    { fecha: '2026-12-31', feriado: false, especial: true, vale: null, salida: '' },
  ],
  noValidadas: 0,
  packs: { conEfecto: 7, deMas: 76276 },
};

describe('revisionDelPeriodo', () => {
  const r = revisionDelPeriodo(BASE);
  const ids = (g: 'jefatura' | 'tu' | 'bien') => r[g].map(i => i.id);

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
    const d = revisionDelPeriodo({ ...BASE, control: BASE.control.map(c => (c.fecha === '2026-12-24' ? { ...c, enRespaldo: 150 } : c)) });
    expect(d.tu.map(i => i.id)).toContain('descuadre');
    // El cierre es a mano: nada lo vuelve a copiar solo.
    expect(d.tu.find(i => i.id === 'descuadre')?.donde).toContain('Se corrige volviendo a copiar el día desde Planilla');
    expect(d.tu.find(i => i.id === 'descuadre')?.donde).not.toContain('noche');
    expect(d.bien.map(i => i.id)).not.toContain('copiado');
  });

  it('sin nada pendiente, solo lo que está bien; el número de la pestaña cuenta jefatura y coordinador', () => {
    const limpio = revisionDelPeriodo({ ...BASE, tabla: TABLA([], false), periodoHoja: { desde: '2026-12-01', hasta: '2026-12-31' },
      diasSinUnidadesHoja: [], control: BASE.control.map(c => ({ ...c, porDueno: 0, cuentaCon2: 0 })), packs: { conEfecto: 0, deMas: 0 } });
    expect(porRevisar(limpio)).toBe(0);
    expect(porRevisar(r)).toBe(6);
  });
});

describe('días sin copiar al respaldo (31/12/2026)', () => {
  const sin = (...dias: string[]) => BASE.control.filter(c => !dias.includes(c.fecha));

  it('un día hábil sin fila en «Control» se dice, y con uno que falta no hay verde', () => {
    const r = revisionDelPeriodo({ ...BASE, control: sin('2026-12-03', '2026-12-04', '2026-12-07') });
    expect(r.tu[0]).toMatchObject({ id: 'sin-copiar', titulo: 'Faltan por copiar: 3, 4 y 7 de diciembre' });
    expect(r.bien.map(i => i.id)).not.toContain('copiado');
  });

  it('un día sin movimientos no se puede copiar nunca: con todos revisados vuelve el verde, y dice cuáles no están', () => {
    const con = (...revisados: string[]) => revisionDelPeriodo({ ...BASE, control: sin('2026-12-03', '2026-12-04'), revisados: new Set(revisados) });
    const uno = con('sin-copiar|2026-12-03|0'), todos = con('sin-copiar|2026-12-03|0', 'sin-copiar|2026-12-04|0');
    expect(uno.tu[0].titulo).toBe('Faltan por copiar: 4 de diciembre');
    expect(uno.bien.map(i => i.id)).not.toContain('copiado');
    expect(todos.tu.map(i => i.id)).not.toContain('sin-copiar');
    expect(todos.bien.find(i => i.id === 'copiado')?.texto).toContain('sin copiar quedan solo 3 y 4 de diciembre, ya revisados.');
  });

  it('antes de diciembre de 2026 no había respaldo: no se pide copiar nada', () => {
    const noviembre = { ...BASE, control: [], dias: [], desde: '2026-11-01', hasta: '2026-11-30' };
    expect(diasPorCopiar(noviembre)).toEqual([]);
    expect(revisionDelPeriodo(noviembre).tu.map(i => i.id)).not.toContain('sin-copiar');
    expect(diasPorCopiar({ ...noviembre, hasta: '2026-12-31', hoy: '2026-12-03' })).toEqual(['2026-12-01', '2026-12-02']);
  });

  it('cuenta desde el primer día del período hasta ayer, sin fines de semana ni feriados', () => {
    expect(diasPorCopiar({ ...BASE, control: [], hoy: '2026-12-10' }))
      .toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-09']);
    // El 1 no hay ningún día anterior que copiar.
    expect(diasPorCopiar({ ...BASE, control: [], hoy: '2026-12-01' })).toEqual([]);
    // Un mes ya cerrado se cuenta entero, con el 31, que es especial pero se trabaja.
    expect(diasPorCopiar({ ...BASE, hoy: '2027-01-15' })).toEqual(['2026-12-29', '2026-12-30', '2026-12-31']);
  });

  it('los días en palabras', () => {
    expect(diasEnPalabras(['2026-12-03'])).toBe('3 de diciembre');
    expect(diasEnPalabras(['2026-12-31', '2027-01-04'])).toBe('31 de diciembre y 4 de enero');
    expect(diasEnPalabras([])).toBe('');
  });
});

describe('el respaldo no se pudo leer (31/12/2026)', () => {
  it('no inventa gente sin marcar, ni días sin copiar, ni feriados cargados', () => {
    const r = revisionDelPeriodo({ ...BASE, hojaLeida: false, periodoHoja: null, diasSinUnidadesHoja: [], control: [], hoy: '2026-12-31' });
    expect(r.jefatura.map(i => i.id)).toEqual(['packs']);
    expect(r.tu).toEqual([]);
    expect(r.bien.map(i => i.id)).toEqual(['no-validadas']);
  });
});

describe('«Ya revisado» (30/12/2026)', () => {
  it('un día dado por revisado deja de salir, y el aviso sigue con los otros', () => {
    const r = revisionDelPeriodo({ ...BASE, revisados: new Set(['por-dueno|2026-12-21|35']) });
    // En BASE, por dueño hay 28/12 (21); se agrega el 21/12 con 35 y se da por revisado.
    const con21 = revisionDelPeriodo({ ...BASE, control: [...BASE.control,
      { fecha: '2026-12-21', movOdoo: 100, enRespaldo: 100, porDueno: 35, cuentaCon2: 0, estado: 'Revisar', detalle: '' }],
      revisados: new Set(['por-dueno|2026-12-21|35']) });
    const item = con21.tu.find(i => i.id === 'por-dueno')!;
    expect(item.titulo).toBe('1 día con movimientos puestos al dueño de la cuenta');
    expect(item.dias?.map(d => d.fecha)).toEqual(['2026-12-28']);
    expect(con21.revisados).toBe(1);
    expect(r.revisados).toBe(0);
  });

  it('si el número de ese día cambia, la firma es otra y el aviso vuelve', () => {
    const r = revisionDelPeriodo({ ...BASE, revisados: new Set(['por-dueno|2026-12-28|20']) });
    expect(r.tu.find(i => i.id === 'por-dueno')?.dias?.map(d => d.texto)).toEqual(['28/12: 21']);
  });

  it('con todos sus días revisados, el aviso desaparece y baja el número de la pestaña', () => {
    const r = revisionDelPeriodo({ ...BASE, revisados: new Set(['por-dueno|2026-12-28|21']) });
    expect(r.tu.map(i => i.id)).not.toContain('por-dueno');
    expect(porRevisar(r)).toBe(porRevisar(revisionDelPeriodo(BASE)) - 1);
  });

  it('las marcas se apagan hasta que cambie QUIÉNES faltan, aunque sean los mismos en número', () => {
    const ids = (sinMarcar: string[], revisados: Set<string>) =>
      revisionDelPeriodo({ ...BASE, tabla: TABLA(sinMarcar, true), revisados }).jefatura.map(i => i.id);
    const firma = new Set(firmasDe(revisionDelPeriodo(BASE).jefatura[0]));
    expect(ids(['Persona Dos', 'Persona Uno'], firma)).not.toContain('marcas');
    // El orden de la tabla es por unidades y cambia cada día; «(Apoyo)» y las tildes tampoco son otra persona.
    expect(ids(['persona uno (Apoyo)', 'Persona Dos'], firma)).not.toContain('marcas');
    expect(ids(['Persona Dos', 'Persona Tres'], firma)).toContain('marcas');
  });

  it('los packs no vuelven cada día por las unidades de más: la firma es cuántos packs', () => {
    const r = revisionDelPeriodo({ ...BASE, packs: { conEfecto: 7, deMas: 99999 }, revisados: new Set(['packs|7']) });
    expect(r.jefatura.map(i => i.id)).not.toContain('packs');
  });

  it('lo que está bien no se marca, y un descuadre revisado igual saca «lo copiado calza»', () => {
    const d = revisionDelPeriodo({ ...BASE, control: BASE.control.map(c => (c.fecha === '2026-12-24' ? { ...c, enRespaldo: 150 } : c)),
      revisados: new Set(['descuadre|2026-12-24|150/158']) });
    expect(d.tu.map(i => i.id)).not.toContain('descuadre');
    expect(d.bien.map(i => i.id)).not.toContain('copiado');
  });

  it('firmasDe: las de cada día, o la del aviso', () => {
    const r = revisionDelPeriodo(BASE);
    expect(firmasDe(r.tu.find(i => i.id === 'compartidas')!)).toEqual(['compartidas|2026-12-24|10', 'compartidas|2026-12-28|1']);
    expect(firmasDe(r.jefatura.find(i => i.id === 'packs')!)).toEqual(['packs|7']);
  });
});

describe('revisadosGuardados', () => {
  it('lee una lista de textos; lo demás es nada revisado', () => {
    expect([...leerRevisados('["a","b"]')]).toEqual(['a', 'b']);
    expect(leerRevisados('{"x":1}').size).toBe(0);
    expect(leerRevisados('no es json').size).toBe(0);
    expect(leerRevisados(null).size).toBe(0);
  });

  it('guarda las últimas con tope, y una re-marcada pasa al final', () => {
    expect(textoRevisados(['a', 'b', 'c'], 2)).toBe('["b","c"]');
    expect([...conRevisadas(new Set(['a', 'b']), ['a', 'c'])]).toEqual(['b', 'a', 'c']);
  });
});
