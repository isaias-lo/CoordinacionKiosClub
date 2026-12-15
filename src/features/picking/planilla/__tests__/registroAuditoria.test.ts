import { describe, it, expect } from 'vitest';
import {
  altasQueNoCalzan, armarPlan, auditorDe, AVISOS_QUE_QUEDAN_AL_ESCRIBIR, avisosSinValidar, clave, delRango,
  delRegistro, diaDeLaAuditoria, diasDeLectura, enLaLista, filasVista, porValidar,
  PRIMER_DIA_DEL_BOTON,
  entraEnLaPlanilla, grafiasDe, idMovimiento, indiceOlas, origenParaHoja, pickerDe, planAltas,
  planMovimientos, seccionDelOrigen, tiendaDelOrigen,
  type Alta, type AuditoriaOdoo, type ColaDocumentos, type CuentaConNombre, type FilaOlas,
  type Propuesta,
} from '../registroAuditoria';

const aud = (p: Partial<AuditoriaOdoo> = {}): AuditoriaOdoo => ({
  ref: '99REC/DT/157499',
  origin: 'AUDITORIA Abastecimiento Comida 43CUR 02/12/2026',
  estado: 'done',
  cuenta: 'Laura Roiatti Finato',
  creadaEl: '2026-12-02 12:39:44',
  ...p,
});

const cola = (p: Partial<ColaDocumentos> = {}): ColaDocumentos => ({
  ultimaFila: 4394, tieneFormulas: () => true, movimientosOcupada: () => false, ...p,
});

const olas = (fecha: string, filas: Array<[string, string, string, string]>, desde = 100): FilaOlas[] =>
  filas.map(([tienda, seccion, pistolero, usuario], i) =>
    ({ fecha, fila: desde + i, tienda, seccion, pistolero, usuario }));

const cuentas: CuentaConNombre[] = [
  { key: 'Pickers 5', display_name: 'Ariana Nikol Velazco', nombre_olas: 'Ariana Nikol Velazco ', nombre_auditoria: 'NIKOL VELAZCO' },
  { key: 'Movimiento interno', display_name: 'Josue Suazo', nombre_olas: 'Josué Suazo', nombre_auditoria: null },
  { key: 'Inventario', display_name: 'Bryan Montecinos', nombre_olas: 'Bryan montesino', nombre_auditoria: null },
  { key: 'Pickers 15', display_name: 'Cristobal Labra', nombre_olas: 'CRISTOBAL LABRA ', nombre_auditoria: 'CRISTOBAL' },
  { key: 'Isaac Henriquez', display_name: '', nombre_olas: null, nombre_auditoria: null },
];
const listaA = ['JOSUÉ SUAZO', 'JOSUE SUAZO', 'NIKOL VELAZCO', 'BRYAN MONTECINOS', 'CRISTOBAL LABRA '];
const listaB = ['JOSUÉ SUAZO', 'JOSUE SUAZO', 'NIKOL VELAZCO', 'BRYAN MONTECINOS', 'CRISTOBAL ', 'DIEGOM ECHEVARRIA'];
const delBono = ['JOSUE SUAZO', 'NIKOL VELAZCO', 'BRYAN MONTECINOS', 'DIEGOM ECHEVARRIA'];

describe('entraEnLaPlanilla', () => {
  it('entra una auditoría de despacho validada', () => {
    expect(entraEnLaPlanilla(aud())).toBe(true);
  });
  it.each(['auditoria Abastecimiento Hogar 13PIE 20/11/2026', 'AUDIOTORIA Abastecimiento Comida 53VAL 19/11/2026',
           'AUDITOARIA Abastecimiento Hogar 35BN2 16/10/2026'])('entra escrita como «%s»', origin => {
    expect(entraEnLaPlanilla(aud({ origin }))).toBe(true);
  });
  it.each(['Ajuste por Mala validación de Auditoria', 'PEGADOS AUDITORIA Abastecimiento Comida 43CUR 13/11/2026',
           'DEVOLUCION POR MERMA AL AUDITAR', 'Abastecimiento Comida 43CUR 02/12/2026'])(
    'no entra un origen que solo nombra la auditoría: «%s»', origin => {
      expect(entraEnLaPlanilla(aud({ origin }))).toBe(false);
    });
  it('no entra un traslado de tienda aunque diga AUDITORIA', () => {
    expect(entraEnLaPlanilla(aud({ ref: '43CUR/INT/01320' }))).toBe(false);
  });
  it.each(['cancel', 'confirmed', 'assigned'])('no entra en estado %s', estado => {
    expect(entraEnLaPlanilla(aud({ estado }))).toBe(false);
  });
});

describe('origen, tienda, sección e ID', () => {
  it('colapsa los espacios dobles del origen', () => {
    expect(origenParaHoja('AUDITORIA Abastecimiento Aseo  27MCH 11/06/2026 ')).toBe('AUDITORIA Abastecimiento Aseo 27MCH 11/06/2026');
  });
  it('arma el ID con la fecha del origen y el número de la referencia', () => {
    expect(idMovimiento('99REC/DT/153983', 'AUDITORIA Abastecimiento Aseo 13PIE 20/11/2026'))
      .toBe('MOV-20261120-13PIE-ASEO-153983');
  });
  it('escribe la Ñ como N, como el equipo', () => {
    expect(idMovimiento('99REC/DT/98972', 'AUDITORIA Abastecimiento Hogar 23PEÑ 15/06/2026'))
      .toBe('MOV-20260615-23PEN-HOGAR-98972');
  });
  it('usa la palabra después de «Abastecimiento», como la fórmula de G', () => {
    expect(idMovimiento('99REC/DT/150269', 'AUDITORIA Abastecimiento Apertura Chocolates 2 - 62PLD 30/10/2026'))
      .toBe('MOV-20261030-62PLD-APERTURA-150269');
    expect(idMovimiento('99REC/DT/132228', 'AUDITORIA Abastecimiento Chocolates 39PSB 30/09/2026'))
      .toBe('MOV-20260930-39PSB-CHOCOLATES-132228');
  });
  it('acepta puntos pegados a la fecha', () => {
    expect(idMovimiento('99REC/DT/155007', 'AUDITORIA Abastecimiento Comida 31TLC 24/11/2026..'))
      .toBe('MOV-20261124-31TLC-COMIDA-155007');
  });
  it.each([
    'AUDITORIA Abastecimiento Comida 09LEO/Entrada 17/08/2026',
    'Auditoria Comida 27MCH 11/08/2026',
    'AUDITORIA Abastecimiento Hogar 06MQH10/09/2026',
    'AUDITORIA Abastecimiento Aseo 60PBL 2/11/2026',
  ])('no inventa un ID para «%s»', origin => {
    expect(idMovimiento('99REC/DT/1', origin)).toBeNull();
  });
  it('tienda y sección salen igual que las fórmulas de F y G', () => {
    expect(tiendaDelOrigen('AUDITORIA Abastecimiento Comida 05LP 30/06/2026')).toBe('05LP');
    expect(seccionDelOrigen('AUDITORIA Abastecimiento Hogar 05LP 30/06/2026')).toBe('HOGAR');
    expect(seccionDelOrigen('auditoria abastecimiento hogar 05LP 30/06/2026')).toBeNull();
  });
});

describe('planAltas', () => {
  it('agrega al final, ordenadas por fecha del origen y número', () => {
    const { altas, avisos } = planAltas([
      aud({ ref: '99REC/DT/157530', origin: 'AUDITORIA Abastecimiento Hogar 43CUR 02/12/2026', cuenta: 'Pickers 17' }),
      aud({ ref: '99REC/DT/153130', origin: 'AUDITORIA Abastecimiento Comida 62PLD 17/11/2026' }),
      aud({ ref: '99REC/DT/157499' }),
    ], new Set(), cola(), '2026-12-03');
    expect(avisos).toEqual([]);
    expect(altas.map(a => [a.fila, a.C])).toEqual([
      [4395, '99REC/DT/153130'], [4396, '99REC/DT/157499'], [4397, '99REC/DT/157530'],
    ]);
    expect(altas[2]).toMatchObject({ A: 'MOV-20261202-43CUR-HOGAR-157530', E: 'Pickers 17' });
  });
  it('no repite lo que ya está en la hoja ni lo que viene dos veces', () => {
    const { altas } = planAltas([aud(), aud(), aud({ ref: '99REC/DT/2' })], new Set(['99REC/DT/2']), cola(), '2026-12-03');
    expect(altas.map(a => a.C)).toEqual(['99REC/DT/157499']);
  });
  it('deja fuera las que no son auditorías de despacho', () => {
    const { altas } = planAltas([aud({ estado: 'cancel' }), aud({ ref: '43CUR/INT/1' })], new Set(), cola(), '2026-12-03');
    expect(altas).toEqual([]);
  });
  it('avisa y no agrega un origen con fecha futura', () => {
    const { altas, avisos } = planAltas([aud({ origin: 'AUDITORIA Abastecimiento Aseo 24SPP 30/07/2028' })],
      new Set(), cola(), '2026-12-03');
    expect(altas).toEqual([]);
    expect(avisos[0].tipo).toBe('fecha-imposible');
  });
  it('avisa y no agrega un origen sin forma', () => {
    const { avisos } = planAltas([aud({ origin: 'AUDITORIA Abastecimiento Comida 09LEO/Entrada 17/08/2026' })],
      new Set(), cola(), '2026-12-03');
    expect(avisos.map(a => a.tipo)).toEqual(['origen-sin-forma']);
  });
  it('no agrega NADA si una fila de destino no tiene las fórmulas', () => {
    const { altas, avisos } = planAltas([aud(), aud({ ref: '99REC/DT/157500' })], new Set(),
      cola({ tieneFormulas: f => f !== 4396 }), '2026-12-03');
    expect(altas).toEqual([]);
    expect(avisos.map(a => a.tipo)).toEqual(['sin-filas-con-formula']);
  });
  it('no agrega NADA si MOVIMIENTOS tiene algo escrito donde caerían', () => {
    const { altas, avisos } = planAltas([aud()], new Set(), cola({ movimientosOcupada: f => f === 4395 }), '2026-12-03');
    expect(altas).toEqual([]);
    expect(avisos[0].tipo).toBe('filas-ocupadas');
  });
});

describe('indiceOlas', () => {
  const filas = [
    ...olas('2026-12-02', [
      ['43CUR', 'COMIDA', 'Josué Suazo', 'Movimiento interno'],
      ['', 'ASEO ', 'Ariana Nikol Velazco ', 'Pickers 5'],
      ['', 'HOGAR', 'Bryan montesino', 'Inventario'],
      ['', 'HOGAR', 'Josué Suazo', 'Movimiento interno'],
      ['', 'CHOCOLATES', 'Diego Farr', 'Pickers 11'],
    ]),
    ...olas('2026-12-03', [['', 'COMIDA', 'Camilo Sanchez', 'Pickers 17']], 200),
  ];
  const ix = indiceOlas(filas);
  it('arrastra la tienda dentro del día', () => {
    expect(ix.porCelda.get('2026-12-02|43CUR|ASEO')).toEqual(['Ariana Nikol Velazco ']);
  });
  it('junta a las personas de una misma celda', () => {
    expect(ix.porCelda.get('2026-12-02|43CUR|HOGAR')).toEqual(['Bryan montesino', 'Josué Suazo']);
  });
  it('no arrastra la tienda de un día al siguiente', () => {
    expect([...ix.porCelda.keys()].some(k => k.startsWith('2026-12-03'))).toBe(false);
  });
  it('los chocolates no son de una tienda', () => {
    expect([...ix.porCelda.keys()].some(k => k.endsWith('CHOCOLATES'))).toBe(false);
  });
  it('sabe quién usó cada cuenta cada día, sin repetir', () => {
    expect(ix.porCuenta.get('2026-12-02|MOVIMIENTO INTERNO')).toEqual(['Josué Suazo']);
    expect(ix.porCuenta.get('2026-12-02|PICKERS 11')).toEqual(['Diego Farr']);
  });
});

describe('nombres', () => {
  it('devuelve el texto EXACTO de la lista, con su espacio', () => {
    expect(enLaLista(['Cristobal'], listaB)).toBe('CRISTOBAL ');
  });
  it('entre dos grafías de la lista prefiere la del bono', () => {
    expect(enLaLista(['Josué Suazo'], listaB, delBono)).toBe('JOSUE SUAZO');
  });
  it('sin preferencia, la primera de la lista', () => {
    expect(enLaLista(['Josue Suazo'], listaA)).toBe('JOSUÉ SUAZO');
  });
  it('null si nadie calza', () => {
    expect(enLaLista(['Diego Echeverría'], listaB)).toBeNull();
  });
  it('nombre_auditoria va primero', () => {
    expect(grafiasDe('Ariana Nikol Velazco ', cuentas)[0]).toBe('NIKOL VELAZCO');
  });
  it('la clave ignora tildes, mayúsculas y espacios', () => {
    expect(clave(' Josué  suazo ')).toBe('JOSUE SUAZO');
  });
});

describe('pickerDe (J)', () => {
  const ix = indiceOlas(olas('2026-12-02', [
    ['43CUR', 'COMIDA', 'Josué Suazo', 'Movimiento interno'],
    ['', 'ASEO ', 'Ariana Nikol Velazco ', 'Pickers 5'],
    ['', 'HOGAR', 'Bryan montesino', 'Inventario'],
    ['', 'HOGAR', 'Josué Suazo', 'Movimiento interno'],
    ['41ANA', 'COMIDA', 'Marcela Ulloa', 'Pickers 12'],
  ]));
  it('es quien hizo esa tienda y sección según olas, escrito como en Operarios A', () => {
    expect(pickerDe(aud({ origin: 'AUDITORIA Abastecimiento Aseo 43CUR 02/12/2026' }), ix, cuentas, listaA))
      .toEqual({ nombre: 'NIKOL VELAZCO' });
  });
  it('no elige si la celda tuvo dos personas', () => {
    const r = pickerDe(aud({ origin: 'AUDITORIA Abastecimiento Hogar 43CUR 02/12/2026' }), ix, cuentas, listaA);
    expect('motivo' in r && r.motivo).toMatch(/varias personas/);
  });
  it('no inventa a alguien que no está en la lista', () => {
    const r = pickerDe(aud({ origin: 'AUDITORIA Abastecimiento Comida 41ANA 02/12/2026' }), ix, cuentas, listaA);
    expect('motivo' in r && r.motivo).toMatch(/Marcela Ulloa.*no está/);
  });
  it('avisa si el día no está registrado en olas', () => {
    const r = pickerDe(aud({ origin: 'AUDITORIA Abastecimiento Comida 43CUR 01/12/2026' }), ix, cuentas, listaA);
    expect('motivo' in r && r.motivo).toMatch(/no están registradas en olas/);
  });
});

describe('auditorDe (K)', () => {
  const ix = indiceOlas(olas('2026-12-02', [
    ['43CUR', 'COMIDA', 'Josué Suazo', 'Movimiento interno'],
    ['', 'ASEO ', 'Marcelo Vergara', 'Pickers 15'],
    ['', 'HOGAR', 'Gaston Canales', 'Pickers 15'],
  ]));
  it('es el dueño de la cuenta, con la grafía del bono, si olas lo muestra a él', () => {
    expect(auditorDe(aud({ cuenta: 'Movimiento interno' }), ix, cuentas, listaB, delBono))
      .toEqual({ nombre: 'JOSUE SUAZO' });
  });
  it('si nadie registró la cuenta ese día, el dueño de Ajustes', () => {
    expect(auditorDe(aud({ cuenta: 'Pickers 5' }), ix, cuentas, listaB, delBono)).toEqual({ nombre: 'NIKOL VELAZCO' });
  });
  it('no escribe a nadie si ese día olas muestra la cuenta en manos de otra persona', () => {
    const otro = indiceOlas(olas('2026-12-02', [['43CUR', 'COMIDA', 'Madeley Rivas', 'Inventario']]));
    const r = auditorDe(aud({ cuenta: 'Inventario' }), otro, cuentas, listaB, delBono);
    expect('motivo' in r && r.motivo).toMatch(/es de Bryan Montecinos, pero ese día en olas la usó Madeley Rivas/);
  });
  it('no elige si la cuenta la usaron dos personas ese día', () => {
    const r = auditorDe(aud({ cuenta: 'Pickers 15' }), ix, cuentas, listaB, delBono);
    expect('motivo' in r && r.motivo).toMatch(/varias personas/);
  });
  it('una cuenta sin dueño no se adivina', () => {
    const r = auditorDe(aud({ cuenta: 'Isaac Henriquez' }), ix, cuentas, listaB, delBono);
    expect('motivo' in r && r.motivo).toMatch(/no tiene dueño/);
  });
  it('sin responsable en Odoo no hay auditor', () => {
    expect('motivo' in auditorDe(aud({ cuenta: '' }), ix, cuentas, listaB, delBono)).toBe(true);
  });
  it('mira el día en que se CREÓ la auditoría, en hora de Chile', () => {
    // 02:00 UTC del 03/12 todavía es el 02/12 en Chile.
    expect(diaDeLaAuditoria({ creadaEl: '2026-12-03 02:00:00' })).toBe('2026-12-02');
  });
});

describe('planMovimientos', () => {
  const p = (J: string | null, K: string | null, cuenta = 'Inventario'): Propuesta => ({
    J: J ? { nombre: J } : { motivo: 'sin dato' }, K: K ? { nombre: K } : { motivo: 'sin dato' }, cuenta,
  });
  it('escribe J y K solo donde están vacías, por referencia', () => {
    const { escrituras } = planMovimientos(
      [{ fila: 10, ref: 'R1', J: '', K: '' }, { fila: 11, ref: 'R2', J: 'ALGUIEN', K: '' }],
      new Map([['R1', p('NIKOL VELAZCO', 'BRYAN MONTECINOS')], ['R2', p('X', 'BRYAN MONTECINOS')]]),
      new Map());
    expect(escrituras).toEqual([
      { fila: 10, columna: 'J', valor: 'NIKOL VELAZCO', ref: 'R1' },
      { fila: 10, columna: 'K', valor: 'BRYAN MONTECINOS', ref: 'R1' },
      { fila: 11, columna: 'K', valor: 'BRYAN MONTECINOS', ref: 'R2' },
    ]);
  });
  it('no toca filas fuera del rango pedido', () => {
    const { escrituras } = planMovimientos([{ fila: 10, ref: 'OTRA', J: '', K: '' }], new Map([['R1', p('A', 'B')]]), new Map());
    expect(escrituras).toEqual([]);
  });
  it('una referencia en dos filas no se escribe en ninguna', () => {
    const { escrituras, avisos } = planMovimientos(
      [{ fila: 10, ref: 'R1', J: '', K: '' }, { fila: 90, ref: 'R1', J: '', K: '' }],
      new Map([['R1', p('A', 'B')]]), new Map());
    expect(escrituras).toEqual([]);
    expect(avisos.every(a => a.tipo === 'referencia-duplicada')).toBe(true);
  });
  it('si la hoja tiene otra cuenta que Odoo, K no se escribe', () => {
    const { escrituras, avisos } = planMovimientos([{ fila: 10, ref: 'R1', J: 'YA', K: '' }],
      new Map([['R1', p(null, 'BRYAN MONTECINOS', 'Inventario')]]), new Map([['R1', 'Laura Roiatti Finato']]));
    expect(escrituras).toEqual([]);
    expect(avisos[0].tipo).toBe('cuenta-distinta');
  });
  it('lo que no se resolvió sale como aviso', () => {
    const { avisos } = planMovimientos([{ fila: 10, ref: 'R1', J: '', K: '' }], new Map([['R1', p(null, null)]]), new Map());
    expect(avisos.map(a => a.tipo)).toEqual(['sin-picker', 'sin-auditor']);
  });
});

describe('control entre los dos pasos', () => {
  const alta: Alta = { fila: 4395, A: 'MOV-…', C: 'R1', D: '…', E: 'Inventario', fecha: '2026-12-02' };
  it('calza si MOVIMIENTOS muestra la referencia en la fila', () => {
    expect(altasQueNoCalzan([alta], [{ fila: 4395, ref: 'R1', J: '', K: '' }])).toEqual([]);
  });
  it('no calza si muestra otra o nada', () => {
    expect(altasQueNoCalzan([alta], [{ fila: 4395, ref: 'R9', J: '', K: '' }])).toEqual([alta]);
    expect(altasQueNoCalzan([alta], [])).toEqual([alta]);
  });
});

describe('delRango y armarPlan', () => {
  it('filtra por la fecha del ORIGEN, no por la de creación', () => {
    const a = aud({ origin: 'AUDITORIA Abastecimiento Hogar 50PTM 26/11/2026', creadaEl: '2026-11-30 19:42:30' });
    expect(delRango([a], '2026-11-26', '2026-11-26')).toEqual([a]);
    expect(delRango([a], '2026-11-30', '2026-11-30')).toEqual([]);
  });
  it('la vista previa escribe J y K en las filas nuevas', () => {
    const plan = armarPlan({
      auditorias: [aud({ cuenta: 'Inventario', origin: 'AUDITORIA Abastecimiento Aseo 43CUR 02/12/2026' })],
      documentos: [], cola: cola(), movimientos: [],
      olas: olas('2026-12-02', [['43CUR', 'COMIDA', 'X', 'Pickers 1'], ['', 'ASEO ', 'Josué Suazo', 'Movimiento interno']]),
      cuentas, listaPickers: listaA, listaAuditores: listaB, delBono,
    }, '2026-12-03');
    expect(plan.altas.map(a => a.fila)).toEqual([4395]);
    expect(plan.escrituras).toEqual([
      { fila: 4395, columna: 'J', valor: 'JOSUÉ SUAZO', ref: '99REC/DT/157499' },
      { fila: 4395, columna: 'K', valor: 'BRYAN MONTECINOS', ref: '99REC/DT/157499' },
    ]);
  });
});

describe('delRegistro: la auditoría creada la tarde de la apertura y validada al día siguiente (65POF)', () => {
  // Comida 1 (159927): creada el jueves 10/12 a las 17:18 de Chile y validada el viernes a las 10:22.
  const comida1 = aud({ ref: '99REC/DT/159927', origin: 'AUDITORIA Abastecimiento Apertura Comida 1 - 65POF 10/12/2026',
    creadaEl: '2026-12-10 20:18:17', validadaEl: '2026-12-11 13:22:32' });

  it('entra al registrar el día en que se VALIDÓ', () => {
    expect(delRegistro([comida1], '2026-12-11', '2026-12-11').map(a => a.ref)).toEqual(['99REC/DT/159927']);
  });

  it('y sigue entrando en el día de su origen', () => {
    expect(delRegistro([comida1], '2026-12-10', '2026-12-10')).toHaveLength(1);
  });

  it('sin la fecha de validación queda como antes: solo por creación', () => {
    expect(delRegistro([{ ...comida1, validadaEl: undefined }], '2026-12-11', '2026-12-11')).toEqual([]);
  });

  it('validada otro día no entra', () => {
    expect(delRegistro([{ ...comida1, validadaEl: '2026-12-12 14:00:00' }], '2026-12-11', '2026-12-11')).toEqual([]);
  });
});

describe('porValidar: sin líneas no se espera', () => {
  it('la «Comida 2» repetida (160081): «En espera», con responsable y sin líneas', () => {
    expect(porValidar(aud({ ref: '99REC/DT/160081', estado: 'confirmed', cuenta: 'Mario Patiño', lineas: 0,
      origin: 'AUDITORIA Abastecimiento Apertura Comida 2 - 65POF 10/12/2026' }))).toBe(false);
  });

  it('la que se está haciendo, con líneas, sí (Hogar 4, 160099, antes de validarse)', () => {
    expect(porValidar(aud({ ref: '99REC/DT/160099', estado: 'assigned', cuenta: 'Mario Patiño', lineas: 112,
      origin: 'AUDITORIA Abastecimiento Apertura Hogar 4 - 65POF 10/12/2026' }))).toBe(true);
  });

  it('sin el dato de las líneas, como antes', () => {
    expect(porValidar(aud({ estado: 'assigned' }))).toBe(true);
  });
});

describe('delRegistro: la apertura auditada días después (66OSO, 09/12/2026)', () => {
  // Las 15 auditorías de la apertura de 66OSO se crearon el 09/12 entre las 12:10 y las 12:37 de Chile
  // (15:10 a 15:37 en Odoo, que guarda en UTC). Su origen dice el día de la apertura: 08/12.
  const apertura = aud({
    ref: '99REC/DT/159359', cuenta: 'Pickers 4', creadaEl: '2026-12-09 15:10:45',
    origin: 'AUDITORIA Abastecimiento Apertura Comida 1 - 66OSO 08/12/2026',
  });

  it('registrar el día en que se creó la encuentra, aunque el origen diga otro día', () => {
    expect(delRango([apertura], '2026-12-09', '2026-12-09')).toEqual([]);   // la regla de antes: nada
    expect(delRegistro([apertura], '2026-12-09', '2026-12-09')).toEqual([apertura]);
  });

  it('registrar el día del origen la sigue encontrando, como siempre', () => {
    expect(delRegistro([apertura], '2026-12-08', '2026-12-08')).toEqual([apertura]);
  });

  it('no entra si se creó fuera del rango', () => {
    expect(delRegistro([apertura], '2026-12-10', '2026-12-10')).toEqual([]);
    const delOcho = aud({ ...apertura, creadaEl: '2026-12-08 21:00:00' });
    expect(delRegistro([delOcho], '2026-12-09', '2026-12-09')).toEqual([]);
  });

  it('el día de creación es el de Chile: a las 23:30 del 09/12 todavía es el 09', () => {
    const tarde = aud({ ...apertura, creadaEl: '2026-12-10 02:30:00' });
    expect(delRegistro([tarde], '2026-12-09', '2026-12-09')).toEqual([tarde]);
    expect(delRegistro([tarde], '2026-12-10', '2026-12-10')).toEqual([]);
  });

  it('lo de antes del primer día del botón no entra aunque se cree después: va a mano', () => {
    const vieja = aud({ origin: 'AUDITORIA Abastecimiento Hogar 50PTM 26/11/2026', creadaEl: '2026-12-04 13:00:00' });
    expect(PRIMER_DIA_DEL_BOTON).toBe('2026-12-03');
    expect(delRegistro([vieja], '2026-12-04', '2026-12-04')).toEqual([]);
  });

  it('un origen sin fecha o con fecha posterior al rango no entra', () => {
    expect(delRegistro([aud({ origin: 'AUDITORIA Abastecimiento Comida 66OSO', creadaEl: '2026-12-09 15:00:00' })],
      '2026-12-09', '2026-12-09')).toEqual([]);
    expect(delRegistro([aud({ origin: 'AUDITORIA Abastecimiento Comida 66OSO 10/12/2026', creadaEl: '2026-12-09 15:00:00' })],
      '2026-12-09', '2026-12-09')).toEqual([]);
  });

  it('va a la planilla con el ID de siempre de una apertura', () => {
    const plan = armarPlan({
      auditorias: delRegistro([apertura], '2026-12-09', '2026-12-09'),
      documentos: [], cola: cola(), movimientos: [], olas: [],
      cuentas, listaPickers: listaA, listaAuditores: listaB, delBono,
    }, '2026-12-09');
    expect(plan.altas.map(a => a.A)).toEqual(['MOV-20261208-66OSO-APERTURA-159359']);
  });

  it('no la agrega dos veces: si ya está en la hoja, se salta', () => {
    const plan = armarPlan({
      auditorias: delRegistro([apertura], '2026-12-09', '2026-12-09'),
      documentos: [{ fila: 4745, ref: '99REC/DT/159359', cuenta: 'Pickers 4' }], cola: cola({ ultimaFila: 4745 }),
      movimientos: [], olas: [], cuentas, listaPickers: listaA, listaAuditores: listaB, delBono,
    }, '2026-12-09');
    expect(plan.altas).toEqual([]);
  });

  it('una sin validar todavía no entra en la planilla, igual que antes', () => {
    const plan = armarPlan({
      auditorias: delRegistro([aud({ ...apertura, estado: 'assigned' })], '2026-12-09', '2026-12-09'),
      documentos: [], cola: cola(), movimientos: [], olas: [],
      cuentas, listaPickers: listaA, listaAuditores: listaB, delBono,
    }, '2026-12-09');
    expect(plan.altas).toEqual([]);
  });
});

describe('aviso «sin validar todavía» (texto aprobado el 09/12/2026)', () => {
  const de66 = (ref: string, mov: string, estado: string) => aud({
    ref, estado, cuenta: 'Pickers 6', creadaEl: '2026-12-09 15:28:32',
    origin: `AUDITORIA Abastecimiento Apertura ${mov} - 66OSO 08/12/2026`,
  });
  const validada = de66('99REC/DT/159372', 'Hogar 1', 'done');
  const hogar2 = de66('99REC/DT/159374', 'Hogar 2', 'assigned');
  const choco1 = de66('99REC/DT/159441', 'Chocolates 1', 'confirmed');

  it('el caso de 66OSO, con el texto exacto', () => {
    const { altas, avisos } = planAltas([validada, hogar2, choco1], new Set(), cola(), '2026-12-09');
    expect(altas.map(a => a.C)).toEqual(['99REC/DT/159372']);
    expect(avisos).toEqual([{ tipo: 'sin-validar', detalle:
      '66OSO · apertura del 08/12: 2 auditorías todavía sin validar en Odoo (Hogar 2 y Chocolates 1). ' +
      'Se agregan cuando se validen: vuelve a registrar.' }]);
  });

  it('una sola, en un día normal, se nombra por su sección y en singular', () => {
    const a = aud({ ref: '99REC/DT/160001', estado: 'assigned', origin: 'AUDITORIA Abastecimiento Comida 11ILC 09/12/2026' });
    expect(avisosSinValidar([a])).toEqual([{ tipo: 'sin-validar', detalle:
      '11ILC · 09/12: 1 auditoría todavía sin validar en Odoo (Comida). Se agrega cuando se valide: vuelve a registrar.' }]);
  });

  it('tres se listan con comas y «y», en el orden en que se crearon', () => {
    const tres = [de66('99REC/DT/3', 'Aseo 1', 'assigned'), de66('99REC/DT/1', 'Comida 1', 'assigned'), de66('99REC/DT/2', 'Comida 2', 'assigned')];
    expect(avisosSinValidar(tres)[0].detalle).toContain('(Comida 1, Comida 2 y Aseo 1)');
  });

  it('una línea por tienda y día, ordenadas por día', () => {
    const otra = aud({ ref: '99REC/DT/160002', estado: 'assigned', origin: 'AUDITORIA Abastecimiento Hogar 02SCL 07/12/2026' });
    expect(avisosSinValidar([hogar2, otra]).map(a => a.detalle.slice(0, 5))).toEqual(['02SCL', '66OSO']);
  });

  it('las canceladas no se nombran: no van a entrar nunca', () => {
    expect(porValidar({ ...hogar2, estado: 'cancel' })).toBe(false);
    expect(planAltas([{ ...hogar2, estado: 'cancel' }], new Set(), cola(), '2026-12-09').avisos).toEqual([]);
  });

  it('lo que no es una auditoría del CD tampoco, aunque esté sin validar', () => {
    expect(porValidar(aud({ estado: 'assigned', origin: 'Ajuste por Mala validación de Auditoria 66OSO 08/12/2026' }))).toBe(false);
    expect(porValidar(aud({ ref: '43CUR/INT/00012', estado: 'assigned' }))).toBe(false);
  });

  it('el resto que Odoo crea al validar con diferencias no se espera: nace sin responsable (65POF, 11/12)', () => {
    const resto = aud({ ref: '99REC/DT/160151', estado: 'confirmed', cuenta: '',
      origin: 'AUDITORIA Abastecimiento Apertura Comida 6 - 65POF 10/12/2026' });
    expect(porValidar(resto)).toBe(false);
    expect(planAltas([resto], new Set(), cola(), '2026-12-11').avisos).toEqual([]);
  });

  it('una repetida con responsable sí se nombra: sigue abierta en Odoo hasta que se cancele', () => {
    const repetida = aud({ ref: '99REC/DT/160081', estado: 'confirmed', cuenta: 'Mario Patiño',
      origin: 'AUDITORIA Abastecimiento Apertura Comida 2 - 65POF 10/12/2026' });
    expect(porValidar(repetida)).toBe(true);
  });

  it('si ya está en la hoja no se avisa', () => {
    expect(planAltas([hogar2], new Set(['99REC/DT/159374']), cola(), '2026-12-09').avisos).toEqual([]);
  });

  it('sin pendientes no hay aviso', () => {
    expect(planAltas([validada], new Set(), cola(), '2026-12-09').avisos).toEqual([]);
  });

  it('se sigue mostrando después de escribir', () => {
    expect(AVISOS_QUE_QUEDAN_AL_ESCRIBIR).toContain('sin-validar');
  });
});

describe('diasDeLectura: de qué días se leen olas y correcciones', () => {
  it('sin auditorías, el rango pedido', () => {
    expect(diasDeLectura([], '2026-12-09', '2026-12-09')).toEqual({ desde: '2026-12-09', hasta: '2026-12-09' });
  });
  it('desde el origen más antiguo: la apertura del 08/12 registrada el 09/12', () => {
    const a = aud({ origin: 'AUDITORIA Abastecimiento Apertura Aseo 2 - 66OSO 08/12/2026', creadaEl: '2026-12-09 15:26:26' });
    expect(diasDeLectura([a], '2026-12-09', '2026-12-09')).toEqual({ desde: '2026-12-08', hasta: '2026-12-09' });
  });
  it('hasta la creación más reciente: una del 09/12 auditada el 11/12', () => {
    const a = aud({ origin: 'AUDITORIA Abastecimiento Comida 11ILC 09/12/2026', creadaEl: '2026-12-11 14:00:00' });
    expect(diasDeLectura([a], '2026-12-09', '2026-12-09')).toEqual({ desde: '2026-12-09', hasta: '2026-12-11' });
  });
});

describe('filasVista', () => {
  const datos = (p: Partial<Parameters<typeof armarPlan>[0]> = {}) => ({
    auditorias: [
      aud({ ref: '99REC/DT/1', cuenta: 'Inventario', origin: 'AUDITORIA Abastecimiento Aseo 43CUR 02/12/2026' }),
      aud({ ref: '99REC/DT/2', cuenta: 'Laura Roiatti Finato', origin: 'AUDITORIA Abastecimiento Hogar 43CUR 02/12/2026' }),
    ],
    documentos: [], cola: cola(), movimientos: [],
    olas: olas('2026-12-02', [['43CUR', 'COMIDA', 'X', 'Pickers 1'], ['', 'ASEO ', 'Josué Suazo', 'Movimiento interno']]),
    cuentas, listaPickers: listaA, listaAuditores: listaB, delBono, ...p,
  });
  it('muestra cada fila nueva con lo que se escribe y lo que queda pendiente', () => {
    const d = datos();
    const v = filasVista(armarPlan(d, '2026-12-03'), d);
    expect(v.map(f => [f.fila, f.tienda, f.seccion, f.nueva])).toEqual([[4395, '43CUR', 'Aseo', true], [4396, '43CUR', 'Hogar', true]]);
    expect(v[0].J).toEqual({ estado: 'nuevo', valor: 'JOSUÉ SUAZO' });
    expect(v[0].K).toEqual({ estado: 'nuevo', valor: 'BRYAN MONTECINOS' });
    expect(v[1].K.estado).toBe('pendiente');
    expect(v[1].K.estado === 'pendiente' && v[1].K.motivo).not.toMatch(/^Fila/);
  });
  it('de las ya cargadas muestra solo las incompletas, y lo que tenían no se toca', () => {
    const d = datos({
      documentos: [{ fila: 10, ref: '99REC/DT/1', cuenta: 'Inventario' }, { fila: 11, ref: '99REC/DT/2', cuenta: 'Laura Roiatti Finato' }],
      movimientos: [{ fila: 10, ref: '99REC/DT/1', J: 'YA', K: 'TAMBIÉN' }, { fila: 11, ref: '99REC/DT/2', J: 'ALGUIEN', K: '' }],
    });
    const v = filasVista(armarPlan(d, '2026-12-03'), d);
    expect(v.map(f => f.fila)).toEqual([11]);
    expect(v[0].J).toEqual({ estado: 'ya-estaba', valor: 'ALGUIEN' });
    expect(v[0].nueva).toBe(false);
  });
  it('el botón arranca el 03/12/2026', () => {
    expect(PRIMER_DIA_DEL_BOTON).toBe('2026-12-03');
  });
});

describe('auditor corregido en la Planilla', () => {
  const ix = indiceOlas(olas('2026-12-02', [['43CUR', 'COMIDA', 'Madeley Rivas', 'Inventario']]));
  it('la corrección le gana al dueño y a la pista de olas, con la grafía de la lista', () => {
    expect(auditorDe(aud({ cuenta: 'Inventario' }), ix, cuentas, listaB, delBono, 'Josué Suazo'))
      .toEqual({ nombre: 'JOSUE SUAZO', corregido: true });
  });
  it('si lo elegido no está en la lista, queda pendiente con el motivo', () => {
    const r = auditorDe(aud({ cuenta: 'Inventario' }), ix, cuentas, listaB, delBono, 'Madeley Rivas');
    expect('motivo' in r && r.motivo).toMatch(/elegido en la Planilla, no está en la lista/);
  });

  const datosCorr = (movK: string) => ({
    auditorias: [aud({ ref: '99REC/DT/1', cuenta: 'Inventario', origin: 'AUDITORIA Abastecimiento Aseo 43CUR 02/12/2026' })],
    documentos: [{ fila: 10, ref: '99REC/DT/1', cuenta: 'Inventario' }], cola: cola(),
    movimientos: [{ fila: 10, ref: '99REC/DT/1', J: 'YA', K: movK }],
    olas: [], cuentas, listaPickers: listaA, listaAuditores: listaB, delBono,
    correcciones: [{ fecha: '2026-12-02', cod: '43CUR', seccion: 'Aseo' as const, cuenta: 'Inventario', persona: 'Josué Suazo' }],
  });
  it('sobre una K vacía, escribe el corregido', () => {
    const plan = armarPlan(datosCorr(''), '2026-12-03');
    expect(plan.escrituras).toEqual([{ fila: 10, columna: 'K', valor: 'JOSUE SUAZO', ref: '99REC/DT/1' }]);
    expect(plan.reemplazos).toEqual([]);
    const v = filasVista(plan, datosCorr(''));
    expect(v[0].K).toEqual({ estado: 'nuevo', valor: 'JOSUE SUAZO', corregido: true });
  });
  it('sobre una K con otro nombre, NO lo cambia sin permiso: lo ofrece', () => {
    const d = datosCorr('BRYAN MONTECINOS');
    const plan = armarPlan(d, '2026-12-03');
    expect(plan.escrituras).toEqual([]);
    expect(plan.reemplazos).toEqual([{ fila: 10, ref: '99REC/DT/1', antes: 'BRYAN MONTECINOS', despues: 'JOSUE SUAZO' }]);
    expect(filasVista(plan, d)[0].K).toEqual({ estado: 'reemplazo', antes: 'BRYAN MONTECINOS', valor: 'JOSUE SUAZO', aplicado: false });
  });
  it('con «reemplazar», lo cambia', () => {
    const plan = armarPlan(datosCorr('BRYAN MONTECINOS'), '2026-12-03', { reemplazar: true });
    expect(plan.escrituras).toEqual([{ fila: 10, columna: 'K', valor: 'JOSUE SUAZO', ref: '99REC/DT/1' }]);
  });
  it('si la hoja ya dice lo mismo (con otra grafía), no hay nada que reemplazar', () => {
    const plan = armarPlan(datosCorr('JOSUÉ  SUAZO'), '2026-12-03', { reemplazar: true });
    expect(plan.reemplazos).toEqual([]);
    expect(plan.escrituras).toEqual([]);
  });
  it('sin corrección, una K escrita no se toca nunca, ni con «reemplazar»', () => {
    const d = { ...datosCorr('ALGUIEN'), correcciones: [] };
    const plan = armarPlan(d, '2026-12-03', { reemplazar: true });
    expect(plan.reemplazos).toEqual([]);
    expect(plan.escrituras).toEqual([]);
  });
});
