import { describe, it, expect } from 'vitest';
import {
  claveDeTanda, claveDeTarjeta, conNombresDePicking, etiquetasPorTarjeta, faltaTrazaDelNombre, horaDelCambio,
  frasesDeOtrasTandas, lineaDelNombre, notaDeTarjeta, origenDelNombre, otrasTandasPorPersona, otrasTiendasPorPersona,
  paraContarTandas, quienDiceLaEtiqueta, tandasPorTarjeta, textoElegido, textoOtrasTiendas, validarCambioDeNombre,
  type TarjetaDelDia,
} from '../nombreDePicking';
import { conCorrecciones, type FilaGuardada } from '../conCorrecciones';
import { movimientosDesdeOdoo } from '../desdeOdoo';
import type { MovimientoPlanilla } from '../armarPlanilla';
import type { ExtraPlanilla } from '../extrasPlanilla';
import { elegibles, type PersonaPicking } from '../../ajustes/personasPicking';

// Las cuentas y los nombres son los de la Planilla del 01/12/2026.
const DUENOS = {
  'Supervisor Web': 'Francisca Marivil',
  'Pickers 8': 'Gaston Canales',
  'Pickers 13': 'Valentina Conejera',
  'Pickers 6': 'Juliette Mendoza',
  'Isaac Henriquez': '',          // sin dueño desde el 02/12: la usan los apoyos
};
const persona = (id: number, nombre: string, apoyo = true, area: PersonaPicking['area'] = 'Web'): PersonaPicking =>
  ({ id, nombre, clave: nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(), apoyo, area, activo: true });
const LISTA = elegibles(DUENOS, [
  persona(1, 'Manuel Castillo', true, 'Control interno'),
  persona(2, 'Benjamín Leiva'),
  persona(3, 'Johan Cáceres', true, 'Etiquetado'),
]);

function mov(p: Partial<MovimientoPlanilla> = {}): MovimientoPlanilla & { ref: string } {
  return {
    ref: '99REC/DT/156918', cod: '59EGN', seccion: 'Comida', registros: 41,
    picker: 'Isaac Henriquez', cuenta: 'Isaac Henriquez',
    asignadoEn: '2026-12-01 13:20:00', validadoEn: '2026-12-01 13:39:00', estado: 'done', ...p,
  } as MovimientoPlanilla & { ref: string };
}
/** Las tarjetas del día como las arma `etiquetasPorTarjeta`: elegidas en Picking a las 12:41. */
const EN_PICKING = { en: 'picking', hora: '12:41', por: 'Supervisor CD' } as const;
const etiquetas = (pares: Record<string, string>) =>
  new Map<string, TarjetaDelDia>(Object.entries(pares).map(([k, etiqueta]) => [k, { etiqueta, eleccion: { ...EN_PICKING } }]));

describe('claveDeTarjeta', () => {
  it('arma la misma llave que la tarjeta de Picking: tienda y cuenta en minúscula', () => {
    expect(claveDeTarjeta('59EGN', 'Isaac Henriquez')).toBe('59EGN__isaac henriquez');
  });
  it('no depende de cómo venga escrita la cuenta ni la tienda', () => {
    expect(claveDeTarjeta(' 23peñ', '  Control Interno ')).toBe('23PEÑ__control interno');
  });
});

describe('etiquetasPorTarjeta', () => {
  it('toma el nombre de cada tarjeta', () => {
    const m = etiquetasPorTarjeta([
      { state_key: '59EGN__isaac henriquez', picker_label: 'MANUEL CASTILLO (APOYO)', tipo: 'P' },
    ]);
    expect([...m].map(([k, tarjeta]) => [k, tarjeta.etiqueta])).toEqual([['59EGN__isaac henriquez', 'MANUEL CASTILLO (APOYO)']]);
  });
  it('lo que no es un nombre no entra: batch, peso, progreso de Odoo, tienda terminada', () => {
    const m = etiquetasPorTarjeta([
      { state_key: '59EGN__pickers 13::batch', picker_label: '4417', tipo: 'batch' },
      { state_key: '59EGN__pickers 13', picker_label: '4415', tipo: 'batch' },   // fila vieja, sin sufijo
      { state_key: '59EGN__pickers 13::peso-total-CH', picker_label: '{"total":12}', tipo: 'peso-total-CH' },
      { state_key: '59EGN', picker_label: '12/30', tipo: 'odoo-progress' },
      { state_key: '59EGN::tienda-terminada', picker_label: 'si', tipo: 'tienda-terminada' },
    ]);
    expect(m.size).toBe(0);
  });
  it('una etiqueta vacía no es un nombre, y una clave sin tienda no es una tarjeta', () => {
    const m = etiquetasPorTarjeta([
      { state_key: '59EGN__pickers 13', picker_label: '   ', tipo: 'P' },
      { state_key: '__pickers 13', picker_label: 'Valentina Conejera', tipo: 'P' },
      { state_key: 'pickers 13', picker_label: 'Valentina Conejera', tipo: 'P' },
    ]);
    expect(m.size).toBe(0);
  });
  it('sin `tipo` cuenta como nombre, que es el uso original de la tabla', () => {
    const m = etiquetasPorTarjeta([{ state_key: '02SCL__supervisor web', picker_label: 'Benjamin Leiva' }]);
    expect(m.get('02SCL__supervisor web')?.etiqueta).toBe('Benjamin Leiva');
  });
});

describe('quienDiceLaEtiqueta', () => {
  it('lo escrito a mano y lo elegido en el selector dan la misma persona de la lista', () => {
    const esperado = { persona: 'Manuel Castillo', apoyo: true, enLista: true };
    expect(quienDiceLaEtiqueta('MANUEL CASTILLO (APOYO)', LISTA)).toEqual(esperado);
    expect(quienDiceLaEtiqueta('MANUEL CASTILLO APOYO)', LISTA)).toEqual(esperado);
    expect(quienDiceLaEtiqueta('Manuel Castillo (Apoyo)', LISTA)).toEqual(esperado);
  });
  it('el nombre sale como está en la lista, con sus tildes', () => {
    expect(quienDiceLaEtiqueta('BENJAMIN LEIVA (APOYO)', LISTA)?.persona).toBe('Benjamín Leiva');
  });
  it('un dueño de cuenta también es de la lista, y no es apoyo', () => {
    expect(quienDiceLaEtiqueta('GASTON CANALES', LISTA)).toEqual({ persona: 'Gaston Canales', apoyo: false, enLista: true });
  });
  it('alguien que no está en la lista sale igual, limpio', () => {
    expect(quienDiceLaEtiqueta('VALERIA VERGARA', LISTA)).toEqual({ persona: 'Valeria Vergara', apoyo: false, enLista: false });
    expect(quienDiceLaEtiqueta(' valeria vergara', LISTA)?.persona).toBe('Valeria Vergara');
  });
  it('si lo escrito dice «apoyo», es apoyo aunque todavía no esté cargado', () => {
    expect(quienDiceLaEtiqueta('JOSHUA ORTIZ (APOYO)', LISTA)).toEqual({ persona: 'Joshua Ortiz', apoyo: true, enLista: false });
  });
  it('«apoyo» dentro de otra palabra no lo marca', () => {
    expect(quienDiceLaEtiqueta('APOYOLA PEREZ', LISTA)?.apoyo).toBe(false);
  });
  it('dos personas en una etiqueta no se parten ni se adivinan: sale lo escrito', () => {
    expect(quienDiceLaEtiqueta('Marjorie Arriagada y Steven', LISTA))
      .toEqual({ persona: 'Marjorie Arriagada y Steven', apoyo: false, enLista: false });
  });
  it('una etiqueta que solo dice «(APOYO)» no dice quién', () => {
    expect(quienDiceLaEtiqueta('(APOYO)', LISTA)).toBeNull();
    expect(quienDiceLaEtiqueta('  ', LISTA)).toBeNull();
  });
  it('sin lista cargada, lo escrito igual se muestra', () => {
    expect(quienDiceLaEtiqueta('MANUEL CASTILLO (APOYO)', [])).toEqual({ persona: 'Manuel Castillo', apoyo: true, enLista: false });
  });
});

describe('conNombresDePicking', () => {
  it('pone en la Planilla a quien eligieron en la tarjeta de esa tienda y cuenta', () => {
    const [m] = conNombresDePicking([mov()], etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(m).toMatchObject({ picker: 'Manuel Castillo', apoyo: true, elegido: EN_PICKING, cuenta: 'Isaac Henriquez' });
  });
  it('reemplaza al dueño de la cuenta cuando la tarjeta dice otra persona', () => {
    const [m] = conNombresDePicking(
      [mov({ cod: '02SCL', picker: 'Francisca Marivil', cuenta: 'Supervisor Web' })],
      etiquetas({ '02SCL__supervisor web': 'BENJAMIN LEIVA (APOYO)' }), LISTA);
    expect(m).toMatchObject({ picker: 'Benjamín Leiva', apoyo: true, elegido: EN_PICKING });
  });
  it('si la tarjeta dice el mismo dueño, no marca nada', () => {
    const [m] = conNombresDePicking(
      [mov({ cod: '22LGN', picker: 'Gaston Canales', cuenta: 'Pickers 8' })],
      etiquetas({ '22LGN__pickers 8': 'GASTON CANALES' }), LISTA);
    expect(m.elegido).toBeUndefined();
    expect(m.picker).toBe('Gaston Canales');
  });
  it('alguien que no está en la lista también entra: es quien usó la pistola', () => {
    const [m] = conNombresDePicking(
      [mov({ cod: '06MQH', picker: 'Francisca Marivil', cuenta: 'Supervisor Web' })],
      etiquetas({ '06MQH__supervisor web': 'CONSTANZA HUINCA' }), LISTA);
    expect(m).toMatchObject({ picker: 'Constanza Huinca', apoyo: false, elegido: EN_PICKING });
  });
  it('la tarjeta de OTRA tienda con la misma cuenta no se mezcla', () => {
    const [m] = conNombresDePicking([mov({ cod: '13PIE' })], etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(m.picker).toBe('Isaac Henriquez');
    expect(m.elegido).toBeUndefined();
  });
  it('la cuenta se cruza sin importar las mayúsculas de Odoo', () => {
    const [m] = conNombresDePicking(
      [mov({ cod: '11ILC', picker: 'Control Interno', cuenta: 'Control Interno' })],
      etiquetas({ '11ILC__control interno': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(m.picker).toBe('Manuel Castillo');
  });
  it('una línea agregada a mano no tiene cuenta ni tarjeta: queda igual', () => {
    const aMano = { ...mov({ picker: 'Juliette Mendoza' }), cuenta: undefined, ref: undefined };
    const [m] = conNombresDePicking([aMano], etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(m.picker).toBe('Juliette Mendoza');
  });
  it('no modifica lo que recibe', () => {
    const entrada = [mov()];
    conNombresDePicking(entrada, etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(entrada[0].picker).toBe('Isaac Henriquez');
  });
});

describe('conNombresDePicking: la corrección de la Planilla manda', () => {
  const guardada = (p: Partial<FilaGuardada>): FilaGuardada => ({
    id: 7, ref: '99REC/DT/156918', cod: '59EGN', seccion: 'Comida', registrosOdoo: 41, pickerOdoo: 'Isaac Henriquez',
    asignadoEn: null, registros: null, picker: null, ...p,
  });
  const tarjeta = etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' });

  it('si el coordinador corrigió el nombre, Picking no lo pisa', () => {
    const corregidos = conCorrecciones([mov()], [guardada({ picker: 'Juliette Mendoza' })]);
    const [m] = conNombresDePicking(corregidos, tarjeta, LISTA);
    expect(m.picker).toBe('Juliette Mendoza');
    expect(m.elegido).toBeUndefined();
  });
  it('si corrigió solo el número, el nombre sí sale de Picking', () => {
    const corregidos = conCorrecciones([mov()], [guardada({ registros: 40 })]);
    const [m] = conNombresDePicking(corregidos, tarjeta, LISTA);
    expect(m).toMatchObject({ registros: 40, picker: 'Manuel Castillo', elegido: EN_PICKING });
  });
  it('un nombre corregido que es de apoyo lleva su marca igual', () => {
    const corregidos = conCorrecciones([mov()], [guardada({ picker: 'Johan Cáceres' })]);
    const [m] = conNombresDePicking(corregidos, new Map(), LISTA);
    expect(m).toMatchObject({ picker: 'Johan Cáceres', apoyo: true });
    expect(m.elegido).toBeUndefined();
  });
});

describe('conNombresDePicking: los extras', () => {
  it('un Agregado de esa tienda y cuenta toma el mismo nombre que las secciones', () => {
    const x: ExtraPlanilla = {
      ref: '99REC/DT/157001', cod: '59EGN', tipo: 'Agregado', etiqueta: 'Cheaf', seccion: null,
      especialidad: 'Seco', origin: 'Agregado Cheaf 59EGN 01/12/2026', registros: 3,
      picker: 'Isaac Henriquez', cuenta: 'Isaac Henriquez', estado: 'done', asignadoEn: null, validadoEn: null,
    };
    const [y] = conNombresDePicking([x], etiquetas({ '59EGN__isaac henriquez': 'MANUEL CASTILLO (APOYO)' }), LISTA);
    expect(y).toMatchObject({ picker: 'Manuel Castillo', apoyo: true, elegido: EN_PICKING, tipo: 'Agregado' });
  });
});

describe('de Odoo a la Planilla, con la tarjeta de Picking', () => {
  it('una tienda con Ñ calza aunque Odoo la escriba sin ella', () => {
    // Picking arma la llave con el código del catálogo («23PEÑ») y Odoo a veces escribe «23PEN»:
    // `resolveStoreCode` canoniza, y sin eso el nombre de la tarjeta no llegaría nunca a la celda.
    const vivos = movimientosDesdeOdoo([{
      ref: '99REC/DT/156950', origin: 'Abastecimiento Comida 23PEN 01/12/2026', estado: 'done', registros: 52,
      responsable: 'Isaac Henriquez', asignadoEn: null, validadoEn: null, dia: '2026-12-01',
      toLocation: '', partner: '',
    }], DUENOS, new Map([['23PEÑ', '2026-12-01']]));
    const filas = [{ state_key: '23PEÑ__isaac henriquez', picker_label: 'JOSHUA ORTIZ (APOYO)', tipo: 'P' }];
    const [m] = conNombresDePicking(vivos, etiquetasPorTarjeta(filas), LISTA);
    expect(m).toMatchObject({ cod: '23PEÑ', picker: 'Joshua Ortiz', apoyo: true, elegido: { en: 'picking', hora: null, por: null } });
  });
});

describe('la traza del nombre: desde dónde, a qué hora y quién', () => {
  it('cada tarjeta lleva desde dónde se eligió, la hora de Chile y quién', () => {
    const m = etiquetasPorTarjeta([{ state_key: '13PIE__isaac henriquez', picker_label: 'Manuel Castillo (Apoyo)', tipo: 'P',
      updated_at: '2026-12-02T15:41:07.123+00:00', origen: 'planilla', cambiado_por: 'Erick Arcila' }]);
    expect(m.get('13PIE__isaac henriquez')?.eleccion).toEqual({ en: 'planilla', hora: '12:41', por: 'Erick Arcila' });
  });
  it('una fila sin origen es de Picking: hasta el paso 3c era el único que escribía el nombre', () => {
    const m = etiquetasPorTarjeta([{ state_key: '13PIE__isaac henriquez', picker_label: 'Manuel Castillo', tipo: 'P' }]);
    expect(m.get('13PIE__isaac henriquez')?.eleccion).toEqual({ en: 'picking', hora: null, por: null });
  });
  it('el origen solo puede ser Picking o la Planilla', () => {
    expect(origenDelNombre('planilla')).toBe('planilla');
    expect(origenDelNombre('picking')).toBe('picking');
    expect(origenDelNombre('bodega')).toBeNull();
    expect(origenDelNombre(null)).toBeNull();
  });
  it('la hora es la de Chile, no la de UTC', () => {
    expect(horaDelCambio('2026-12-02T15:41:07Z')).toBe('12:41');
    expect(horaDelCambio(null)).toBeNull();
    expect(horaDelCambio('no es fecha')).toBeNull();
  });
  it('la Planilla dice dónde y cuándo se eligió', () => {
    expect(textoElegido({ en: 'picking', hora: '12:41', por: null })).toBe('elegido en Picking a las 12:41');
    expect(textoElegido({ en: 'planilla', hora: null, por: null })).toBe('elegido en la Planilla');
  });
  it('la tarjeta de Picking avisa SOLO si el nombre lo cambió la Planilla', () => {
    expect(notaDeTarjeta({ origen: 'planilla', updated_at: '2026-12-02T15:41:07Z' })).toBe('Cambiado en la Planilla a las 12:41');
    expect(notaDeTarjeta({ origen: 'planilla', updated_at: null })).toBe('Cambiado en la Planilla');
    expect(notaDeTarjeta({ origen: 'picking', updated_at: '2026-12-02T15:41:07Z' })).toBeNull();
    expect(notaDeTarjeta({ origen: null, updated_at: '2026-12-02T15:41:07Z' })).toBeNull();
    expect(notaDeTarjeta(undefined)).toBeNull();
  });
});

describe('faltaTrazaDelNombre: el código puede llegar antes que el SQL', () => {
  it('reconoce la columna que falta, al escribir y al leer', () => {
    expect(faltaTrazaDelNombre("Could not find the 'cambiado_por' column of 'picking_session_state' in the schema cache")).toBe(true);
    expect(faltaTrazaDelNombre('column picking_session_state.origen does not exist')).toBe(true);
  });
  it('cualquier otro error no se toma por eso: se informa', () => {
    expect(faltaTrazaDelNombre('duplicate key value violates unique constraint')).toBe(false);
    expect(faltaTrazaDelNombre('column picking_session_state.otra does not exist')).toBe(false);
    expect(faltaTrazaDelNombre(null)).toBe(false);
  });
});

describe('validarCambioDeNombre', () => {
  const bien = { fecha: '2026-12-02', cod: '13pie', cuenta: 'Isaac Henriquez', etiqueta: 'Manuel Castillo (Apoyo)' };
  it('un pedido completo pasa, con la tienda en mayúsculas', () => {
    expect(validarCambioDeNombre(bien)).toEqual({ ok: true, cambio: { ...bien, cod: '13PIE' } });
  });
  it('sin fecha válida, tienda, cuenta o persona, no', () => {
    expect(validarCambioDeNombre({ ...bien, fecha: '02/12/2026' }).ok).toBe(false);
    expect(validarCambioDeNombre({ ...bien, cod: ' ' }).ok).toBe(false);
    expect(validarCambioDeNombre({ ...bien, cuenta: '' }).ok).toBe(false);
    expect(validarCambioDeNombre({ ...bien, etiqueta: '' }).ok).toBe(false);
  });
  it('«(Apoyo)» solo no dice quién', () => {
    expect(validarCambioDeNombre({ ...bien, etiqueta: '(Apoyo)' }))
      .toEqual({ ok: false, motivo: 'Hay que elegir quién lo hizo.' });
  });
  it('un nombre de más de 80 caracteres no es un nombre', () => {
    expect(validarCambioDeNombre({ ...bien, etiqueta: 'x'.repeat(81) }).ok).toBe(false);
  });
  it('lo que no es un objeto no rompe: se rechaza', () => {
    expect(validarCambioDeNombre(null).ok).toBe(false);
    expect(validarCambioDeNombre('hola').ok).toBe(false);
  });
});

describe('la pista: en qué otras tiendas usó la cuenta cada persona', () => {
  // La Planilla del 01/12/2026: Isaac Henriquez la usaron Manuel Castillo y Joshua Ortiz.
  const movs = [
    { cod: '13PIE', cuenta: 'Isaac Henriquez', picker: 'Manuel Castillo' },
    { cod: '59EGN', cuenta: 'Isaac Henriquez', picker: 'Manuel Castillo' },
    { cod: '76PAN', cuenta: 'Isaac Henriquez', picker: 'Manuel Castillo' },
    { cod: '76PAN', cuenta: 'Isaac Henriquez', picker: 'Manuel Castillo' },     // otra sección, misma tienda
    { cod: '23PEÑ', cuenta: 'Isaac Henriquez', picker: 'Joshua Ortiz' },
    { cod: '16PQA', cuenta: 'isaac henriquez', picker: 'Joshua Ortiz' },        // mayúsculas de Odoo
    { cod: '02SCL', cuenta: 'Supervisor Web', picker: 'Manuel Castillo' },      // otra cuenta: no cuenta
    { cod: '20CTC', cuenta: 'Isaac Henriquez', picker: '' },                    // sin nombre: no cuenta
  ];
  const otras = otrasTiendasPorPersona(movs, 'Isaac Henriquez', '13PIE');

  it('cada persona con sus otras tiendas de ESTA cuenta, sin repetir y sin la tienda de la celda', () => {
    expect(otras.get('manuel castillo')).toEqual(['59EGN', '76PAN']);
    expect(otras.get('joshua ortiz')).toEqual(['16PQA', '23PEÑ']);
    expect(otras.size).toBe(2);
  });
  it('el texto dice «también» para quien ya está en la celda, y «ese día» en un día pasado', () => {
    expect(textoOtrasTiendas(['59EGN', '76PAN'], true, true)).toBe('hoy con esta cuenta también en 59EGN y 76PAN');
    expect(textoOtrasTiendas(['16PQA', '23PEÑ'], false, true)).toBe('hoy con esta cuenta en 16PQA y 23PEÑ');
    expect(textoOtrasTiendas(['16PQA'], false, false)).toBe('ese día con esta cuenta en 16PQA');
    expect(textoOtrasTiendas(['01TPS', '16PQA', '23PEÑ'], false, true)).toBe('hoy con esta cuenta en 01TPS, 16PQA y 23PEÑ');
  });
  it('sin otras tiendas no hay pista', () => {
    expect(textoOtrasTiendas([], true, true)).toBeNull();
  });
});

// ── POR TANDA (11/12/2026) ────────────────────────────────────────────────────────────────────
// 65POF, 10/12/2026: con la cuenta de Jefferson Negrete, Demian Sierra hizo Aseo 2 (tanda 73961) y
// Javiera Gonzalez, la dueña, Hogar 1 (tanda 73940).

const ASEO = 'BATCH/DT/73961';
const HOGAR = 'BATCH/DT/73940';
const LISTA_65POF = elegibles({ 'Jefferson Negrete': 'Javiera Gonzalez' }, [persona(9, 'Demian Sierra', false, 'Web')]);
const de65POF = (p: Partial<MovimientoPlanilla>) => mov({ cod: '65POF', cuenta: 'Jefferson Negrete', picker: 'Javiera Gonzalez', ...p });

describe('etiquetasPorTarjeta: el nombre de una tanda', () => {
  it('entra con su propia llave, sin pisar el de la tarjeta', () => {
    const m = etiquetasPorTarjeta([
      { state_key: '65POF__jefferson negrete', picker_label: 'Javiera Gonzalez', tipo: 'P' },
      { state_key: '65POF__jefferson negrete::P:BATCH/DT/73961', picker_label: 'Demian Sierra', tipo: 'P:BATCH/DT/73961',
        origen: 'planilla', updated_at: '2026-12-10T15:41:00Z', cambiado_por: 'Erick' },
    ]);
    expect(m.get(claveDeTarjeta('65POF', 'Jefferson Negrete'))?.etiqueta).toBe('Javiera Gonzalez');
    expect(m.get(claveDeTanda('65POF', 'Jefferson Negrete', ASEO))?.etiqueta).toBe('Demian Sierra');
    expect(m.get(claveDeTanda('65POF', 'Jefferson Negrete', ASEO))?.eleccion.en).toBe('planilla');
  });

  it('el batch y el peso de la misma tarjeta siguen sin ser nombres', () => {
    const m = etiquetasPorTarjeta([
      { state_key: '65POF__jefferson negrete::batch', picker_label: '73961', tipo: 'batch' },
    ]);
    expect(m.size).toBe(0);
  });
});

describe('conNombresDePicking: el nombre va por tanda', () => {
  const tarjetas = etiquetasPorTarjeta([
    { state_key: '65POF__jefferson negrete::P:BATCH/DT/73961', picker_label: 'Demian Sierra', tipo: 'P:BATCH/DT/73961' },
  ]);
  const movs = [
    de65POF({ ref: '99REC/DT/1', seccion: 'Aseo', registros: 126, tanda: ASEO }),
    de65POF({ ref: '99REC/DT/2', seccion: 'Hogar', registros: 112, tanda: HOGAR }),
  ];
  const tandas = tandasPorTarjeta(movs.map(m => ({ ...m, parte: m.seccion })));

  it('cada movimiento toma el nombre de SU tanda: elegir a Demian en Aseo no cambia Hogar', () => {
    const [aseo, hogar] = conNombresDePicking(movs, tarjetas, LISTA_65POF, tandas);
    expect(aseo.picker).toBe('Demian Sierra');
    expect(hogar.picker).toBe('Javiera Gonzalez');
    expect(hogar.elegido).toBeUndefined();
  });

  it('marca que la cuenta tuvo varias tandas en la tienda', () => {
    const [aseo, hogar] = conNombresDePicking(movs, tarjetas, LISTA_65POF, tandas);
    expect(aseo.variasTandas).toBe(true);
    expect(hogar.variasTandas).toBe(true);
  });

  it('con una sola tanda no marca nada', () => {
    const una = [movs[0]];
    const [aseo] = conNombresDePicking(una, tarjetas, LISTA_65POF, tandasPorTarjeta(una.map(m => ({ ...m, parte: m.seccion }))));
    expect(aseo.variasTandas).toBeUndefined();
    expect(aseo.picker).toBe('Demian Sierra');
  });

  it('una tanda sin nombre propio toma el de la tarjeta', () => {
    const conTarjeta = etiquetasPorTarjeta([
      { state_key: '65POF__jefferson negrete', picker_label: 'Manuel Castillo (Apoyo)', tipo: 'P' },
      { state_key: '65POF__jefferson negrete::P:BATCH/DT/73961', picker_label: 'Demian Sierra', tipo: 'P:BATCH/DT/73961' },
    ]);
    const [aseo, hogar] = conNombresDePicking(movs, conTarjeta, [...LISTA_65POF, ...LISTA], tandas);
    expect(aseo.picker).toBe('Demian Sierra');
    expect(hogar.picker).toBe('Manuel Castillo');
  });

  it('la corrección de un movimiento sigue mandando sobre la tanda', () => {
    const corregido = { ...movs[0], picker: 'Benjamín Leiva', pickerOdoo: 'Javiera Gonzalez' };
    const [aseo] = conNombresDePicking([corregido], tarjetas, LISTA_65POF, tandas);
    expect(aseo.picker).toBe('Benjamín Leiva');
  });
});

describe('tandasPorTarjeta', () => {
  it('junta las tandas de cada tienda + cuenta, con lo que lleva y quién figura', () => {
    const t = tandasPorTarjeta([
      { cod: '65POF', cuenta: 'Jefferson Negrete', tanda: ASEO, picker: 'Demian Sierra', registros: 126, parte: 'Aseo 2' },
      { cod: '65POF', cuenta: 'Jefferson Negrete', tanda: HOGAR, picker: 'Javiera Gonzalez', registros: 112, parte: 'Hogar 1' },
      { cod: '65POF', cuenta: 'jefferson negrete', tanda: HOGAR, picker: 'Javiera Gonzalez', registros: 8, parte: 'Cheaf' },
    ]);
    expect(t.get(claveDeTarjeta('65POF', 'Jefferson Negrete'))).toEqual([
      { tanda: ASEO, titulo: 'Aseo 2', registros: 126, personas: ['Demian Sierra'] },
      { tanda: HOGAR, titulo: 'Hogar 1 + Cheaf', registros: 120, personas: ['Javiera Gonzalez'] },
    ]);
  });

  it('no cuenta lo anulado, lo que no tiene tanda ni lo que no tiene cuenta', () => {
    const t = tandasPorTarjeta([
      { cod: '65POF', cuenta: 'Jefferson Negrete', tanda: ASEO, picker: 'Demian Sierra', registros: 1, parte: 'Aseo', estado: 'cancel' },
      { cod: '65POF', cuenta: 'Jefferson Negrete', tanda: '', picker: 'Demian Sierra', registros: 1, parte: 'Aseo' },
      { cod: '65POF', tanda: HOGAR, picker: '', registros: 1, parte: 'Hogar' },
    ]);
    expect(t.size).toBe(0);
  });
});

describe('validarCambioDeNombre: la tanda', () => {
  const base = { fecha: '2026-12-10', cod: '65POF', cuenta: 'Jefferson Negrete', etiqueta: 'Demian Sierra' };

  it('sin tanda queda como antes', () => {
    expect(validarCambioDeNombre(base)).toEqual({ ok: true, cambio: base });
  });

  it('con tanda y solo para ella', () => {
    expect(validarCambioDeNombre({ ...base, tanda: ASEO, soloTanda: true }))
      .toEqual({ ok: true, cambio: { ...base, tanda: ASEO, soloTanda: true } });
  });

  it('con tanda para toda la tarjeta', () => {
    expect(validarCambioDeNombre({ ...base, tanda: ASEO }))
      .toEqual({ ok: true, cambio: { ...base, tanda: ASEO } });
  });

  it('rechaza una tanda que rompería la llave', () => {
    expect(validarCambioDeNombre({ ...base, tanda: `${ASEO}+${HOGAR}` }).ok).toBe(false);
  });

  it('solo para la tanda sin decir cuál no se puede', () => {
    expect(validarCambioDeNombre({ ...base, soloTanda: true }).ok).toBe(false);
  });
});

describe('la Planilla con varias tandas: lo que se muestra', () => {
  const TANDAS = [
    { tanda: ASEO, titulo: 'Aseo 2', registros: 126, personas: ['Demian Sierra'] },
    { tanda: HOGAR, titulo: 'Hogar 1', registros: 112, personas: ['Javiera Gonzalez'] },
  ];

  it('la línea bajo el nombre dice la tanda cuando la cuenta tuvo otra en la tienda', () => {
    expect(lineaDelNombre({ tanda: ASEO, variasTandas: true, cuenta: 'Jefferson Negrete',
      elegido: { en: 'planilla', hora: '12:41', por: 'Erick' } }))
      .toBe('tanda 73961 · elegido en la Planilla a las 12:41 · cuenta Jefferson Negrete');
  });

  it('con varias tandas la línea va aunque nadie haya elegido el nombre', () => {
    expect(lineaDelNombre({ tanda: HOGAR, variasTandas: true, cuenta: 'Jefferson Negrete' }))
      .toBe('tanda 73940 · cuenta Jefferson Negrete');
  });

  it('con una sola tanda la línea queda como antes', () => {
    expect(lineaDelNombre({ tanda: ASEO, cuenta: 'Pickers 8', elegido: { en: 'picking', hora: '09:10', por: null } }))
      .toBe('elegido en Picking a las 09:10 · cuenta Pickers 8');
    expect(lineaDelNombre({ tanda: ASEO, cuenta: 'Pickers 8' })).toBeNull();
  });

  it('la pista dice en qué otra tanda de la tienda figura cada persona', () => {
    const pistas = otrasTandasPorPersona(TANDAS, ASEO);
    expect(pistas.get('javiera gonzalez')).toEqual(['Hogar 1']);
    expect(pistas.has('demian sierra')).toBe(false);
  });

  it('el pie dice qué pasa con las otras tandas', () => {
    expect(frasesDeOtrasTandas(TANDAS, ASEO)).toEqual(['Hogar 1 va en otra tanda y sigue con Javiera Gonzalez.']);
  });

  it('una tanda sin nombre de sección ni persona igual se nombra', () => {
    expect(frasesDeOtrasTandas([{ tanda: HOGAR, titulo: '', registros: 0, personas: [] }], ASEO))
      .toEqual(['La tanda 73940 no cambia.']);
  });

  it('cuenta las tandas de movimientos y extras, nombrando cada parte', () => {
    const items = paraContarTandas(
      [de65POF({ seccion: 'Aseo', tanda: ASEO, aperturaTexto: 'Aseo 2', registros: 126 })],
      [{ cod: '65POF', cuenta: 'Jefferson Negrete', tanda: HOGAR, picker: 'Javiera Gonzalez', registros: 8,
         estado: 'done', etiqueta: 'Cheaf', origin: 'Agregado Cheaf 65POF 10/12/2026' }],
    );
    expect(items.map(i => [i.tanda, i.parte])).toEqual([[ASEO, 'Aseo 2'], [HOGAR, 'Cheaf']]);
  });
});
