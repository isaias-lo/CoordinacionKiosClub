import { describe, it, expect } from 'vitest';
import {
  COLUMNAS_SOLICITUDES, COLUMNAS_TALLER, columnasDeLaApp, faltaEnGrilla, letraColumna, planHoja, rangosDeEscrituras,
  registroPieza, registroSolicitud, resumenHoja, textoEstado, textoPiezasHoja, titulosQueFaltan,
} from '../hojaRegistro';
import type { FilaPieza, FilaSolicitud } from '../filas';

const sol = (p: Partial<FilaSolicitud> = {}): FilaSolicitud => ({
  id: '5e814323-fdff-43fc-a363-f79ef3107927', codigo_tienda: '05LP', categoria: 'Ranurados y pallets',
  descripcion: 'Ranurado al lado de la caja', urgencia: null, estado: 'pendiente', origen: 'app',
  duplicada_de: null, espera_motivo: null, espera_desde: null, espera_nota: null,
  creada_por_nombre: 'Erick Arcila', created_at: '2026-12-09T14:05:00Z', ...p,
});
const pieza = (p: Partial<FilaPieza> = {}): FilaPieza => ({
  id: 1, solicitud_id: '5e814323-fdff-43fc-a363-f79ef3107927', alto_cm: 128, ancho_cm: 82, cantidad: 2,
  ganchos: 0, sin_medida: false, fabricada_en: null, ...p,
});
const LP = { nombre: 'Luis Pasteur', zona: 'RM' };

describe('registroSolicitud', () => {
  it('traduce cada campo a lo que se lee en la hoja', () => {
    const r = registroSolicitud(sol(), [pieza()], LP);
    expect(r['Fecha de ingreso']).toBe('09-12-2026 11:05');
    expect(r['Tienda']).toBe('Luis Pasteur');
    expect(r['Zona']).toBe('RM');
    expect(r['Urgencia']).toBe('Sin clasificar');
    expect(r['Estado']).toBe('Pendiente');
    expect(r['Origen']).toBe('App');
    expect(r['Piezas para el taller']).toBe('2 × 128 × 82 cm · por fabricar');
    expect(r['En espera por']).toBe('');
  });

  it('no trae «Actualizada»: la pone el plan solo si algo cambió', () => {
    expect(registroSolicitud(sol(), [], LP)).not.toHaveProperty('Actualizada');
  });

  it('con espera: motivo, fecha y nota', () => {
    const r = registroSolicitud(sol({
      espera_motivo: 'compra', espera_desde: '2026-12-09T15:00:00Z', espera_nota: ' esta semana ',
    }), [], LP);
    expect(r['En espera por']).toBe('Compra de Adquisiciones');
    expect(r['En espera desde']).toBe('09-12-2026');
    expect(r['Nota de la espera']).toBe('esta semana');
  });

  it('un motivo desconocido no deja la espera a medias', () => {
    const r = registroSolicitud(sol({ espera_motivo: 'otro', espera_desde: '2026-12-09T15:00:00Z', espera_nota: 'x' }), [], LP);
    expect([r['En espera por'], r['En espera desde'], r['Nota de la espera']]).toEqual(['', '', '']);
  });

  it('sin tienda conocida, el código hace de nombre y la zona queda vacía', () => {
    const r = registroSolicitud(sol({ codigo_tienda: 'ZZ' }), []);
    expect([r['Tienda'], r['Zona']]).toEqual(['ZZ', '']);
  });

  it('urgencia y origen con su texto', () => {
    const r = registroSolicitud(sol({ urgencia: 'urgente', origen: 'visita' }), [], LP);
    expect([r['Urgencia'], r['Origen']]).toEqual(['Urgente', 'Visita']);
  });
});

describe('textoEstado', () => {
  it('unida a otra no se lee como descartada', () => {
    expect(textoEstado({ estado: 'descartada', duplicada_de: 'x' })).toBe('Unida a otra');
    expect(textoEstado({ estado: 'descartada', duplicada_de: null })).toBe('Descartada');
    expect(textoEstado({ estado: 'en_ejecucion', duplicada_de: null })).toBe('En ejecución');
  });
});

describe('textoPiezasHoja', () => {
  it('fabricada en singular y plural; sin medida; ganchos', () => {
    expect(textoPiezasHoja([pieza({ cantidad: 1, fabricada_en: '2026-12-09T14:18:00Z' })])).toBe('1 × 128 × 82 cm · fabricada');
    expect(textoPiezasHoja([pieza({ fabricada_en: '2026-12-09T14:18:00Z' })])).toBe('2 × 128 × 82 cm · fabricadas');
    expect(textoPiezasHoja([pieza({ sin_medida: true, alto_cm: null, ancho_cm: null })])).toBe('2 × falta la medida · por fabricar');
    expect(textoPiezasHoja([pieza({ ganchos: 3 })])).toBe('2 × 128 × 82 cm, 3 ganchos · por fabricar');
  });

  it('varias, en orden de id, separadas por punto y coma', () => {
    expect(textoPiezasHoja([pieza({ id: 2, alto_cm: 60, ancho_cm: 40, cantidad: 1 }), pieza({ id: 1 })]))
      .toBe('2 × 128 × 82 cm · por fabricar; 1 × 60 × 40 cm · por fabricar');
  });

  it('sin piezas, vacío', () => {
    expect(textoPiezasHoja([])).toBe('');
  });
});

describe('registroPieza', () => {
  it('medidas como número, «Sí/No» y el estado de su solicitud', () => {
    const r = registroPieza(pieza(), sol({ estado: 'descartada' }), LP);
    expect(r['ID pieza']).toBe('1');
    expect(r['Alto (cm)']).toBe(128);
    expect(r['Sin medida']).toBe('No');
    expect(r['Fabricada el']).toBe('');
    expect(r['Estado de la solicitud']).toBe('Descartada');
  });

  it('sin medida: alto y ancho vacíos', () => {
    const r = registroPieza(pieza({ sin_medida: true, alto_cm: null, ancho_cm: null }), sol(), LP);
    expect([r['Alto (cm)'], r['Ancho (cm)'], r['Sin medida']]).toEqual(['', '', 'Sí']);
  });
});

describe('columnasDeLaApp / titulosQueFaltan', () => {
  const HOY = ['ID solicitud', 'Fecha de ingreso', 'Código de tienda', 'Tienda', 'Zona', 'Supervisor', 'Categoría',
    'Descripción', 'Urgencia', 'Estado', 'Origen', 'Fecha programada', 'Técnicos', 'Fecha de precierre',
    'Fecha de cierre', 'Espera material', 'Duplicada de', 'Fotos en Drive'];

  it('los títulos viejos valen por los nuevos', () => {
    const c = columnasDeLaApp(HOY, COLUMNAS_SOLICITUDES);
    expect(c.get('Ingresada por')).toBe(5);
    expect(c.get('En espera por')).toBe(15);
  });

  it('con los encabezados de hoy faltan exactamente las 4 nuevas, en orden', () => {
    expect(titulosQueFaltan(HOY, COLUMNAS_SOLICITUDES))
      .toEqual(['En espera desde', 'Nota de la espera', 'Piezas para el taller', 'Actualizada']);
  });

  it('da lo mismo mayúsculas y espacios de más', () => {
    expect(columnasDeLaApp(['  id   SOLICITUD '], ['ID solicitud']).get('ID solicitud')).toBe(0);
  });

  it('hoja vacía: faltan todas', () => {
    expect(titulosQueFaltan([], COLUMNAS_TALLER)).toEqual([...COLUMNAS_TALLER]);
  });
});

describe('planHoja', () => {
  const ENC = ['ID solicitud', 'Mi nota', 'Estado', 'Urgencia', 'Actualizada'];
  const CANON = ['ID solicitud', 'Estado', 'Urgencia', 'Actualizada'];
  const base = { encabezados: ENC, canonicas: CANON, clave: 'ID solicitud', ahora: '09-12-2026 12:00' };

  it('una nueva va debajo de la última fila con algo, con «Actualizada»', () => {
    const p = planHoja({ ...base, filas: [['a', 'nota', 'Pendiente', 'Leve', 'x']], registros: [{ 'ID solicitud': 'b', Estado: 'Pendiente', Urgencia: 'Media' }] });
    expect(p.agregadas).toBe(1);
    expect(p.escrituras.every(e => e.fila === 3)).toBe(true);
    expect(p.escrituras.find(e => e.columna === 4)?.valor).toBe('09-12-2026 12:00');
  });

  it('una que no cambió no se escribe, ni siquiera «Actualizada»', () => {
    const p = planHoja({ ...base, filas: [['a', 'nota', 'Pendiente', 'Leve', 'viejo']], registros: [{ 'ID solicitud': 'a', Estado: 'Pendiente', Urgencia: 'Leve' }] });
    expect(p).toEqual({ escrituras: [], agregadas: 0, actualizadas: 0 });
  });

  it('una que cambió: solo la celda distinta y «Actualizada», en su misma fila', () => {
    const p = planHoja({ ...base, filas: [['a', 'nota', 'Pendiente', 'Leve', 'viejo']], registros: [{ 'ID solicitud': 'a', Estado: 'Descartada', Urgencia: 'Leve' }] });
    expect(p.actualizadas).toBe(1);
    expect(p.escrituras).toEqual([
      { fila: 2, columna: 2, valor: 'Descartada' },
      { fila: 2, columna: 4, valor: '09-12-2026 12:00' },
    ]);
  });

  it('la columna propia («Mi nota») no se toca nunca', () => {
    const p = planHoja({ ...base, filas: [], registros: [{ 'ID solicitud': 'a', Estado: 'Pendiente', Urgencia: 'Leve', 'Mi nota': 'pisar' }] });
    expect(p.escrituras.some(e => e.columna === 1)).toBe(false);
  });

  it('cuenta como ocupada una fila con algo solo en una columna propia', () => {
    const p = planHoja({ ...base, filas: [['a'], ['', 'algo de Jesús']], registros: [{ 'ID solicitud': 'b', Estado: 'Pendiente', Urgencia: 'Leve' }] });
    expect(p.escrituras[0].fila).toBe(4);
  });

  it('un ID repetido en la hoja: se actualiza la primera fila', () => {
    const p = planHoja({ ...base, filas: [['a', '', 'Pendiente'], ['a', '', 'Pendiente']], registros: [{ 'ID solicitud': 'a', Estado: 'Cerrada', Urgencia: '' }] });
    expect(new Set(p.escrituras.map(e => e.fila))).toEqual(new Set([2]));
  });

  it('las nuevas van una debajo de otra, en el orden recibido', () => {
    const p = planHoja({ ...base, filas: [], registros: [{ 'ID solicitud': 'x', Estado: 'P' }, { 'ID solicitud': 'y', Estado: 'P' }] });
    expect(p.escrituras.filter(e => e.columna === 0).map(e => [e.fila, e.valor])).toEqual([[2, 'x'], [3, 'y']]);
  });

  it('compara números con lo que muestra la hoja', () => {
    const p = planHoja({ ...base, encabezados: ['ID pieza', 'Alto (cm)'], canonicas: ['ID pieza', 'Alto (cm)'], clave: 'ID pieza',
      filas: [['1', '128']], registros: [{ 'ID pieza': '1', 'Alto (cm)': 128 }] });
    expect(p.escrituras).toEqual([]);
  });

  it('sin la columna clave no escribe nada: lanza', () => {
    expect(() => planHoja({ ...base, encabezados: ['Estado'], filas: [], registros: [] })).toThrow(/ID solicitud/);
  });
});

describe('letraColumna / rangosDeEscrituras', () => {
  it('letras de columna', () => {
    expect([0, 25, 26, 27, 51, 52].map(letraColumna)).toEqual(['A', 'Z', 'AA', 'AB', 'AZ', 'BA']);
  });

  it('tramos seguidos en un rango; un salto (columna propia) parte el rango', () => {
    const r = rangosDeEscrituras('Solicitudes', [
      { fila: 2, columna: 0, valor: 'a' }, { fila: 2, columna: 2, valor: 'c' }, { fila: 2, columna: 3, valor: 'd' },
      { fila: 5, columna: 1, valor: 'b' },
    ]);
    expect(r).toEqual([
      { range: "'Solicitudes'!A2:A2", values: [['a']] },
      { range: "'Solicitudes'!C2:D2", values: [['c', 'd']] },
      { range: "'Solicitudes'!B5:B5", values: [['b']] },
    ]);
  });
});

describe('resumenHoja', () => {
  const vacia = { agregadas: 0, actualizadas: 0, titulosNuevos: [] as string[] };
  it('nada que cambiar', () => {
    expect(resumenHoja({ solicitudes: vacia, taller: vacia })).toBe('La hoja ya estaba al día: no hubo nada que cambiar.');
  });

  it('carga inicial: singular, plural y columnas agregadas', () => {
    expect(resumenHoja({
      solicitudes: { agregadas: 3, actualizadas: 0, titulosNuevos: ['En espera desde', 'Nota de la espera', 'Piezas para el taller', 'Actualizada'] },
      taller: { agregadas: 1, actualizadas: 1, titulosNuevos: [] },
    })).toBe('Listo: 3 solicitudes nuevas, 1 pieza nueva en Taller, 1 pieza al día en Taller, 4 columnas agregadas al final.');
  });
});

describe('faltaEnGrilla', () => {
  it('la grilla de Solicitudes (18 columnas) no alcanza para los 4 títulos nuevos', () => {
    expect(faltaEnGrilla({ filas: 1000, columnas: 18 }, { filas: 4, columnas: 22 })).toEqual({ filas: 0, columnas: 4 });
  });

  it('si cabe, no agrega nada; filas de más también', () => {
    expect(faltaEnGrilla({ filas: 1000, columnas: 26 }, { filas: 3, columnas: 22 })).toEqual({ filas: 0, columnas: 0 });
    expect(faltaEnGrilla({ filas: 1000, columnas: 26 }, { filas: 1003, columnas: 1 })).toEqual({ filas: 3, columnas: 0 });
  });
});
