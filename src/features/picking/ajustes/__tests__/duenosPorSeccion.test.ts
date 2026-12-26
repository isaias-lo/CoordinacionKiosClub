import { describe, it, expect } from 'vitest';
import {
  DESDE_SIEMPRE, cambioDeLaPantallaDeSiempre, cambioVigente, celdaDueno, correrDia, cuentaDivididaEn, duenoEn, esDiaValido,
  filasParaGuardar, nombresPorSincronizar, resolvedorDeDuenos, seccionDeLado, tramosDe, validarCambioDueno,
  valeDesdePorDefecto, type CambioDueno,
} from '../duenosPorSeccion';
import { elegibles, type PersonaPicking } from '../personasPicking';

// Los dueños de la base el 23/12/2026 a las 23:20 (un extracto).
const CANONICOS: Record<string, string> = {
  'Movimiento interno': 'Joe Idrovo',
  'Mario Patiño': 'Haisemberg Garmendia',
  'Pickers 8': 'Josué Suazo',
  'Pickers 5': 'Ariana Nikol Velazco',
  'control interno': 'Martin Villarroel',
};

const PERSONAS: PersonaPicking[] = [
  { id: 1, nombre: 'Manuel Castillo', clave: 'manuel castillo', apoyo: true, area: 'Etiquetado', activo: true },
];

const LISTA = elegibles(CANONICOS, PERSONAS);
const CUENTAS = Object.keys(CANONICOS);

/** El historial que quedaría para «Movimiento interno»: Josué hasta el 23/12, Joe en Congelados desde el 24. */
const MOVIMIENTO: CambioDueno[] = [
  { cuenta: 'movimiento interno', seccion: 'seco', persona: 'Josué Suazo', desde: DESDE_SIEMPRE },
  { cuenta: 'movimiento interno', seccion: 'congelados', persona: 'Josué Suazo', desde: DESDE_SIEMPRE },
  { cuenta: 'movimiento interno', seccion: 'congelados', persona: 'Joe Idrovo', desde: '2026-12-24' },
  { cuenta: 'movimiento interno', seccion: 'seco', persona: '', desde: '2026-12-24' },
];

describe('duenoEn: quién arma cada sección en un día', () => {
  it('sin filas, rige el dueño de siempre, sin importar las mayúsculas de Odoo', () => {
    expect(duenoEn([], CANONICOS, 'Control Interno', 'seco', '2026-12-24'))
      .toEqual({ persona: 'Martin Villarroel', via: 'cuenta' });
    expect(duenoEn([], CANONICOS, 'Pickers 8', 'congelados', '2026-12-24'))
      .toEqual({ persona: 'Josué Suazo', via: 'cuenta' });
  });

  it('una cuenta que no está en ninguna tabla no tiene a nadie', () => {
    expect(duenoEn([], CANONICOS, 'Pickers 99', 'seco', '2026-12-24')).toEqual({ persona: '', via: 'cuenta' });
  });

  it('el cambio rige desde su día, no antes', () => {
    expect(duenoEn(MOVIMIENTO, CANONICOS, 'Movimiento interno', 'congelados', '2026-12-23').persona).toBe('Josué Suazo');
    expect(duenoEn(MOVIMIENTO, CANONICOS, 'Movimiento interno', 'congelados', '2026-12-24').persona).toBe('Joe Idrovo');
    expect(duenoEn(MOVIMIENTO, CANONICOS, 'Movimiento interno', 'congelados', '2027-01-15').persona).toBe('Joe Idrovo');
  });

  it('una sección vacía usa a la persona de la otra', () => {
    expect(duenoEn(MOVIMIENTO, CANONICOS, 'Movimiento interno', 'seco', '2026-12-24'))
      .toEqual({ persona: 'Joe Idrovo', via: 'otra' });
  });

  it('lo de antes del cambio queda con quien lo armaba, aunque el dueño de siempre ya sea otro', () => {
    // `picker_canonical_names` ya dice Joe (se cambió el 23/12 a las 22:57): el 22/12 sigue siendo Josué.
    expect(duenoEn(MOVIMIENTO, CANONICOS, 'Movimiento interno', 'seco', '2026-12-22'))
      .toEqual({ persona: 'Josué Suazo', via: 'seccion' });
  });

  it('una cuenta configurada con las dos secciones vacías no tiene a nadie, aunque tenga dueño de siempre', () => {
    const vacias: CambioDueno[] = [
      { cuenta: 'pickers 5', seccion: 'seco', persona: '', desde: '2026-12-01' },
      { cuenta: 'pickers 5', seccion: 'congelados', persona: '', desde: '2026-12-01' },
    ];
    expect(duenoEn(vacias, CANONICOS, 'Pickers 5', 'seco', '2026-12-24')).toEqual({ persona: '', via: 'seccion' });
  });

  it('«antes no tenía a nadie» se respeta aunque el dueño de siempre ya sea la persona nueva (Mario Patiño)', () => {
    // Primer cambio sobre una cuenta sin dueño: las filas «desde siempre» quedan vacías.
    const filas = filasParaGuardar([], { 'Mario Patiño': '' },
      { cuenta: 'Mario Patiño', seccion: 'congelados', persona: 'Haisemberg Garmendia', desde: '2026-12-21' });
    const ya = { 'Mario Patiño': 'Haisemberg Garmendia' };   // ya sincronizado
    expect(duenoEn(filas, ya, 'Mario Patiño', 'congelados', '2026-12-20').persona).toBe('');
    expect(duenoEn(filas, ya, 'Mario Patiño', 'congelados', '2026-12-21').persona).toBe('Haisemberg Garmendia');
    expect(duenoEn(filas, ya, 'Mario Patiño', 'seco', '2026-12-21')).toEqual({ persona: 'Haisemberg Garmendia', via: 'otra' });
  });

  it('el resolvedor dice lo mismo que duenoEn en cada caso', () => {
    const r = resolvedorDeDuenos(MOVIMIENTO, CANONICOS);
    for (const dia of ['2026-12-22', '2026-12-24']) {
      for (const s of ['seco', 'congelados'] as const) {
        expect(r('Movimiento interno', s, dia)).toEqual(duenoEn(MOVIMIENTO, CANONICOS, 'Movimiento interno', s, dia));
      }
    }
  });

  it('ignora filas con fecha o sección inválidas', () => {
    const malas = [
      { cuenta: 'pickers 5', seccion: 'seco', persona: 'Manuel Castillo', desde: '2026-02-30' },
      { cuenta: 'pickers 5', seccion: 'hogar', persona: 'Manuel Castillo', desde: '2026-12-01' },
    ] as unknown as CambioDueno[];
    expect(duenoEn(malas, CANONICOS, 'Pickers 5', 'seco', '2026-12-24').persona).toBe('Ariana Nikol Velazco');
  });
});

describe('cambioVigente', () => {
  it('devuelve el de fecha más reciente que no pasa el día', () => {
    expect(cambioVigente(MOVIMIENTO, 'Movimiento interno', 'congelados', '2026-12-30')?.persona).toBe('Joe Idrovo');
    expect(cambioVigente(MOVIMIENTO, 'Movimiento interno', 'congelados', '2026-12-01')?.desde).toBe(DESDE_SIEMPRE);
    expect(cambioVigente(MOVIMIENTO, 'Pickers 8', 'seco', '2026-12-30')).toBeNull();
  });
});

describe('filasParaGuardar', () => {
  it('el primer cambio de una cuenta fija las dos secciones «desde siempre» con su dueño de hasta ahora', () => {
    expect(filasParaGuardar([], CANONICOS, { cuenta: 'Pickers 5', seccion: 'congelados', persona: 'Joe Idrovo', desde: '2027-01-10' }))
      .toEqual([
        { cuenta: 'pickers 5', seccion: 'seco', persona: 'Ariana Nikol Velazco', desde: DESDE_SIEMPRE },
        { cuenta: 'pickers 5', seccion: 'congelados', persona: 'Ariana Nikol Velazco', desde: DESDE_SIEMPRE },
        { cuenta: 'pickers 5', seccion: 'congelados', persona: 'Joe Idrovo', desde: '2027-01-10' },
      ]);
  });

  it('desde el segundo cambio solo se guarda el cambio', () => {
    expect(filasParaGuardar(MOVIMIENTO, CANONICOS, { cuenta: 'Movimiento interno', seccion: 'seco', persona: 'Manuel Castillo', desde: '2026-12-26' }))
      .toEqual([{ cuenta: 'movimiento interno', seccion: 'seco', persona: 'Manuel Castillo', desde: '2026-12-26' }]);
  });

  it('elegir a alguien para Congelados en una cuenta de Seco no se lleva el lado de Seco', () => {
    const filas = filasParaGuardar([], CANONICOS, { cuenta: 'Pickers 5', seccion: 'congelados', persona: 'Joe Idrovo', desde: '2027-01-10' });
    // Ya rige el cambio y `picker_canonical_names` se sincronizó: Seco sigue con Ariana.
    expect(duenoEn(filas, { 'Pickers 5': 'Ariana Nikol Velazco' }, 'Pickers 5', 'seco', '2027-01-11').persona).toBe('Ariana Nikol Velazco');
    expect(duenoEn(filas, { 'Pickers 5': 'Ariana Nikol Velazco' }, 'Pickers 5', 'congelados', '2027-01-11').persona).toBe('Joe Idrovo');
  });

  it('sin las filas «desde siempre», el pasado perdería a quien la armaba', () => {
    // Lo que «vale desde» tiene que impedir: guardar solo el cambio y que el dueño de siempre se sincronice.
    const soloElCambio: CambioDueno[] = [{ cuenta: 'pickers 5', seccion: 'seco', persona: 'Manuel Castillo', desde: '2027-01-10' }];
    expect(duenoEn(soloElCambio, { 'Pickers 5': 'Manuel Castillo' }, 'Pickers 5', 'seco', '2027-01-05').persona).toBe('');
    const conFilas = filasParaGuardar([], CANONICOS, { cuenta: 'Pickers 5', seccion: 'seco', persona: 'Manuel Castillo', desde: '2027-01-10' });
    expect(duenoEn(conFilas, { 'Pickers 5': 'Manuel Castillo' }, 'Pickers 5', 'seco', '2027-01-05').persona).toBe('Ariana Nikol Velazco');
  });
});

describe('validarCambioDueno', () => {
  const ctx = { hoy: '2026-12-23', cuentas: CUENTAS, lista: LISTA };

  it('acepta a alguien de la lista y lo guarda con el nombre de la lista', () => {
    expect(validarCambioDueno({ cuenta: 'MOVIMIENTO INTERNO', seccion: 'seco', persona: 'manuel   CASTILLO', desde: '2026-12-24' }, ctx))
      .toEqual({ ok: true, cuenta: 'movimiento interno', seccion: 'seco', persona: 'Manuel Castillo', desde: '2026-12-24' });
  });

  it('acepta dejar la sección vacía', () => {
    expect(validarCambioDueno({ cuenta: 'Movimiento interno', seccion: 'seco', persona: '  ', desde: '2026-12-24' }, ctx))
      .toMatchObject({ ok: true, persona: '' });
  });

  it('rechaza a alguien que no está en la lista', () => {
    expect(validarCambioDueno({ cuenta: 'Movimiento interno', seccion: 'seco', persona: 'Estrella', desde: '2026-12-24' }, ctx))
      .toEqual({ ok: false, motivo: '«Estrella» no está en la lista: agrégala primero.' });
  });

  it('rechaza una cuenta desconocida, una sección desconocida y un día que no existe', () => {
    expect(validarCambioDueno({ cuenta: 'Pickers 99', seccion: 'seco', persona: '', desde: '2026-12-24' }, ctx).ok).toBe(false);
    expect(validarCambioDueno({ cuenta: 'Pickers 8', seccion: 'hogar' as never, persona: '', desde: '2026-12-24' }, ctx).ok).toBe(false);
    expect(validarCambioDueno({ cuenta: 'Pickers 8', seccion: 'seco', persona: '', desde: '2026-02-30' }, ctx).ok).toBe(false);
  });

  it('rechaza un día a más de dos meses de hoy, hacia atrás o hacia adelante', () => {
    expect(validarCambioDueno({ cuenta: 'Pickers 8', seccion: 'seco', persona: '', desde: '2026-10-01' }, ctx).ok).toBe(false);
    expect(validarCambioDueno({ cuenta: 'Pickers 8', seccion: 'seco', persona: '', desde: '2027-03-01' }, ctx).ok).toBe(false);
    expect(validarCambioDueno({ cuenta: 'Pickers 8', seccion: 'seco', persona: '', desde: '2026-11-01' }, ctx).ok).toBe(true);
  });
});

describe('celdaDueno y tramosDe: lo que muestra Ajustes', () => {
  it('antes del 24/12 avisa el cambio que viene', () => {
    const c = celdaDueno(MOVIMIENTO, CANONICOS, 'Movimiento interno', 'congelados', '2026-12-23');
    expect(c.actual.persona).toBe('Josué Suazo');
    expect(c.proximo).toMatchObject({ persona: 'Joe Idrovo', desde: '2026-12-24' });
    expect(c.antes).toBeNull();
  });

  it('desde el 24/12 dice desde cuándo y quién estaba antes', () => {
    const c = celdaDueno(MOVIMIENTO, CANONICOS, 'Movimiento interno', 'congelados', '2026-12-24');
    expect(c.actual).toEqual({ persona: 'Joe Idrovo', via: 'seccion' });
    expect(c.vigente?.desde).toBe('2026-12-24');
    expect(c.antes).toBe('Josué Suazo');
    expect(c.proximo).toBeNull();
  });

  it('una sección vacía muestra a quién usa', () => {
    const c = celdaDueno(MOVIMIENTO, CANONICOS, 'Movimiento interno', 'seco', '2026-12-24');
    expect(c.actual).toEqual({ persona: 'Joe Idrovo', via: 'otra' });
    expect(c.vigente?.persona).toBe('');
  });

  it('una cuenta sin configurar no tiene cambio vigente', () => {
    const c = celdaDueno([], CANONICOS, 'Pickers 8', 'seco', '2026-12-24');
    expect(c).toEqual({ actual: { persona: 'Josué Suazo', via: 'cuenta' }, vigente: null, antes: null, proximo: null });
  });

  it('el historial va del más nuevo al más viejo, con su último día', () => {
    expect(tramosDe(MOVIMIENTO, 'Movimiento interno', 'congelados').map(t => [t.desde, t.hasta, t.persona]))
      .toEqual([['2026-12-24', null, 'Joe Idrovo'], [null, '2026-12-23', 'Josué Suazo']]);
    expect(tramosDe(MOVIMIENTO, 'Movimiento interno', 'seco')[0]).toMatchObject({ vacia: true, desde: '2026-12-24' });
    expect(tramosDe([], 'Pickers 8', 'seco')).toEqual([]);
  });
});

describe('nombresPorSincronizar', () => {
  it('cambia el dueño de siempre recién el día en que el cambio empieza a regir', () => {
    const antes = { ...CANONICOS, 'Movimiento interno': 'Josué Suazo' };
    expect(nombresPorSincronizar(MOVIMIENTO, antes, '2026-12-23')).toEqual([]);
    expect(nombresPorSincronizar(MOVIMIENTO, antes, '2026-12-24'))
      .toEqual([{ key: 'Movimiento interno', antes: 'Josué Suazo', ahora: 'Joe Idrovo' }]);
  });

  it('una cuenta configurada que queda sin nadie pasa a «sin asignar»', () => {
    const libre: CambioDueno[] = [
      ...MOVIMIENTO,
      { cuenta: 'movimiento interno', seccion: 'congelados', persona: '', desde: '2027-01-05' },
    ];
    expect(nombresPorSincronizar(libre, CANONICOS, '2027-01-05'))
      .toEqual([{ key: 'Movimiento interno', antes: 'Joe Idrovo', ahora: '' }]);
  });

  it('no toca las cuentas que no se configuraron por sección', () => {
    expect(nombresPorSincronizar(MOVIMIENTO, { ...CANONICOS, 'Pickers 8': 'Otra Persona' }, '2026-12-24')
      .map(c => c.key)).toEqual([]);
  });
});

describe('la pantalla de siempre y «vale desde»', () => {
  it('un nombre cambiado en la pantalla del teléfono rige para las dos secciones desde hoy', () => {
    expect(cambioDeLaPantallaDeSiempre('Pickers 8', ' Josué Suazo ', '2026-12-24')).toEqual([
      { cuenta: 'pickers 8', seccion: 'seco', persona: 'Josué Suazo', desde: '2026-12-24' },
      { cuenta: 'pickers 8', seccion: 'congelados', persona: 'Josué Suazo', desde: '2026-12-24' },
    ]);
  });

  it('marca «Hoy» antes de las 14:00 y «Mañana» desde las 14:00', () => {
    expect(valeDesdePorDefecto('2026-12-23', 13)).toBe('2026-12-23');
    expect(valeDesdePorDefecto('2026-12-23', 14)).toBe('2026-12-24');
    expect(valeDesdePorDefecto('2026-12-31', 22)).toBe('2027-01-01');
  });

  it('seccionDeLado: Congelados o todo lo demás', () => {
    expect(seccionDeLado(true)).toBe('congelados');
    expect(seccionDeLado(false)).toBe('seco');
  });

  it('las fechas cruzan meses y años sin horas de por medio', () => {
    expect(correrDia('2026-12-31', 1)).toBe('2027-01-01');
    expect(correrDia('2027-03-01', -1)).toBe('2027-02-28');
    expect(esDiaValido('2028-02-29')).toBe(true);
    expect(esDiaValido('2027-02-29')).toBe(false);
    expect(esDiaValido('24/12/2026')).toBe(false);
  });
});

describe('cuentaDivididaEn: una persona en cada lado', () => {
  // Lo guardado el 26/12/2026: Congelados de Joe desde el 21/12 y Seco de Joe desde el 25/12.
  const GUARDADO: CambioDueno[] = [
    { cuenta: 'movimiento interno', seccion: 'seco', persona: 'Josué Suazo', desde: DESDE_SIEMPRE },
    { cuenta: 'movimiento interno', seccion: 'congelados', persona: 'Josué Suazo', desde: DESDE_SIEMPRE },
    { cuenta: 'movimiento interno', seccion: 'congelados', persona: 'Joe Idrovo', desde: '2026-12-21' },
    { cuenta: 'movimiento interno', seccion: 'seco', persona: 'Joe Idrovo', desde: '2026-12-25' },
  ];
  const dividida = cuentaDivididaEn(resolvedorDeDuenos(GUARDADO, CANONICOS));

  it('del 21 al 24/12 la cuenta tiene una persona en cada lado', () => {
    expect(dividida('Movimiento interno', '2026-12-21')).toBe(true);
    expect(dividida('Movimiento interno', '2026-12-24')).toBe(true);
  });

  it('antes y después, con la misma persona en los dos lados, no', () => {
    expect(dividida('Movimiento interno', '2026-12-20')).toBe(false);
    expect(dividida('Movimiento interno', '2026-12-28')).toBe(false);
  });

  it('una cuenta sin elegir por sección nunca lo está', () => {
    expect(dividida('Mario Patiño', '2026-12-22')).toBe(false);
  });

  it('un lado vacío usa a la persona del otro: no la divide', () => {
    expect(cuentaDivididaEn(resolvedorDeDuenos(MOVIMIENTO, CANONICOS))('Movimiento interno', '2026-12-26')).toBe(false);
  });

  it('la misma persona escrita con y sin tilde no la divide', () => {
    const h: CambioDueno[] = [
      { cuenta: 'pickers 8', seccion: 'seco', persona: 'Josué Suazo', desde: DESDE_SIEMPRE },
      { cuenta: 'pickers 8', seccion: 'congelados', persona: 'Josue Suazo', desde: DESDE_SIEMPRE },
    ];
    expect(cuentaDivididaEn(resolvedorDeDuenos(h, CANONICOS))('Pickers 8', '2026-12-26')).toBe(false);
  });
});
