import { describe, it, expect } from 'vitest';
import {
  AccionTiendaSchema, cuandoCorto, efectoDeAccionTienda, estadoDelPedido, filasDeTiendas, filtrarFilas,
  lineaDeCerrado, motivoParaNoTienda, pedidosDeLaTienda, queSigue, quienLoIngreso, seCorrigeORetira, ultimoDeLaTienda,
} from '../pedidoTienda';
import type { VisitaMant } from '../visitaTienda';
import type { ComentarioMant, EstadoSolicitud, SolicitudMant, TiendaMant } from '../../tipos';

let n = 0;
const sol = (p: Partial<SolicitudMant> = {}): SolicitudMant => ({
  id: `s${++n}`, codigoTienda: '05LP', nombreTienda: 'Luis Pasteur', categoria: null, descripcion: 'Foco apagado',
  urgencia: null, estado: 'pendiente', origen: 'app', duplicadaDe: null, esperaMotivo: null, esperaDesde: null, esperaNota: null,
  creadaPorNombre: 'Ingrid Muñoz', creadaEn: '2026-12-20T13:00:00Z', editadaEn: null, retiradaEn: null,
  fotos: [], comentarios: [], piezas: [], ...p,
});
let c = 0;
const com = (solicitudId: string, tipo: ComentarioMant['tipo'], creadoEn: string, texto = 't'): ComentarioMant =>
  ({ id: ++c, solicitudId, tipo, texto, autorNombre: null, creadoEn });

describe('AccionTiendaSchema', () => {
  it('acepta corregir con texto y retirar', () => {
    expect(AccionTiendaSchema.safeParse({ accion: 'corregir', descripcion: ' Puerta del patio ' }).success).toBe(true);
    expect(AccionTiendaSchema.safeParse({ accion: 'retirar' }).success).toBe(true);
  });

  it('rechaza corregir sin texto, con solo espacios o demasiado largo', () => {
    expect(AccionTiendaSchema.safeParse({ accion: 'corregir' }).success).toBe(false);
    expect(AccionTiendaSchema.safeParse({ accion: 'corregir', descripcion: '   ' }).success).toBe(false);
    expect(AccionTiendaSchema.safeParse({ accion: 'corregir', descripcion: 'x'.repeat(2001) }).success).toBe(false);
  });

  it('rechaza una acción que la tienda no tiene', () => {
    expect(AccionTiendaSchema.safeParse({ accion: 'descartar' }).success).toBe(false);
    expect(AccionTiendaSchema.safeParse({ accion: 'clasificar', urgencia: 'urgente' }).success).toBe(false);
    expect(AccionTiendaSchema.safeParse(null).success).toBe(false);
  });
});

describe('seCorrigeORetira y motivoParaNoTienda', () => {
  const corregir = { accion: 'corregir' as const, descripcion: 'Foco de la entrada apagado' };
  const retirar = { accion: 'retirar' as const };

  it('Recibido (pendiente) se corrige y se retira, aunque esté clasificado o en espera', () => {
    for (const s of [sol(), sol({ urgencia: 'urgente' }), sol({ esperaMotivo: 'compra' })]) {
      expect(seCorrigeORetira(s)).toBe(true);
      expect(motivoParaNoTienda(corregir, s)).toBeNull();
      expect(motivoParaNoTienda(retirar, s)).toBeNull();
    }
  });

  it.each<EstadoSolicitud>(['programada', 'en_ejecucion', 'por_cerrar'])('%s: ya está en una ruta, solo aclaración', (estado) => {
    const s = sol({ estado });
    expect(seCorrigeORetira(s)).toBe(false);
    expect(motivoParaNoTienda(corregir, s)).toMatch(/en una ruta: agrega una aclaración/);
    expect(motivoParaNoTienda(retirar, s)).toMatch(/en una ruta/);
  });

  it('no resuelta ya pasó por una ruta: tampoco se corrige', () => {
    expect(motivoParaNoTienda(corregir, sol({ estado: 'no_resuelta' }))).toMatch(/pasó por una ruta/);
  });

  it('cerrada, descartada o unida a otra: ya está cerrado', () => {
    expect(motivoParaNoTienda(retirar, sol({ estado: 'cerrada' }))).toBe('Ese pedido ya está cerrado');
    expect(motivoParaNoTienda(retirar, sol({ estado: 'descartada' }))).toBe('Ese pedido ya está cerrado');
    expect(motivoParaNoTienda(corregir, sol({ estado: 'descartada', duplicadaDe: 'x' }))).toBe('Ese pedido ya está cerrado');
  });

  it('retirado no se vuelve a retirar ni se corrige', () => {
    const s = sol({ estado: 'descartada', retiradaEn: '2026-12-27T14:22:00Z' });
    expect(seCorrigeORetira(s)).toBe(false);
    expect(motivoParaNoTienda(retirar, s)).toBe('Ese pedido ya lo retiraste');
  });

  it('corregir con el mismo texto (salvo espacios) no es un cambio', () => {
    expect(motivoParaNoTienda({ accion: 'corregir', descripcion: '  Foco apagado ' }, sol())).toBe('No cambiaste nada');
  });
});

describe('efectoDeAccionTienda', () => {
  const ahora = new Date('2026-12-27T14:20:00Z');

  it('corregir cambia el texto y deja el anterior en la bitácora (de ahí sale «Editado»)', () => {
    expect(efectoDeAccionTienda({ accion: 'corregir', descripcion: ' Foco de la entrada ' }, sol(), ahora)).toEqual({
      cambios: { descripcion: 'Foco de la entrada' },
      eventos: [{ campo: 'descripcion', anterior: 'Foco apagado', nuevo: 'Foco de la entrada' }],
    });
  });

  it('retirar no borra: queda descartada con la marca de la tienda', () => {
    expect(efectoDeAccionTienda({ accion: 'retirar' }, sol(), ahora)).toEqual({
      cambios: { estado: 'descartada', retirada_en: '2026-12-27T14:20:00.000Z' },
      eventos: [{ campo: 'estado', anterior: 'pendiente', nuevo: 'descartada' }],
    });
  });
});

describe('cuandoCorto', () => {
  const ahora = new Date('2026-12-27T15:00:00Z'); // 12:00 en Chile

  it('hoy, con la hora de Chile', () => {
    expect(cuandoCorto('2026-12-27T14:20:00Z', ahora)).toBe('hoy a las 11:20');
  });

  it('otro día, con día y mes', () => {
    expect(cuandoCorto('2026-12-22T21:05:00Z', ahora)).toBe('el 22/12 a las 18:05');
  });

  it('pasada la medianoche de Chile ya es otro día aunque en UTC no', () => {
    expect(cuandoCorto('2026-12-27T02:30:00Z', ahora)).toBe('el 26/12 a las 23:30');
  });

  it('una fecha ilegible no inventa nada', () => {
    expect(cuandoCorto('no-es-fecha', ahora)).toBe('');
  });
});

describe('estadoDelPedido', () => {
  it('el nombre de cada estado para la tienda', () => {
    expect(estadoDelPedido(sol()).texto).toBe('Recibido');
    expect(estadoDelPedido(sol({ estado: 'programada' })).texto).toBe('En ruta');
    expect(estadoDelPedido(sol({ estado: 'en_ejecucion' })).texto).toBe('En tu tienda');
    expect(estadoDelPedido(sol({ estado: 'por_cerrar' })).texto).toBe('Terminado');
    expect(estadoDelPedido(sol({ estado: 'no_resuelta' })).texto).toBe('Se reprograma');
    expect(estadoDelPedido(sol({ estado: 'cerrada' }))).toEqual({ texto: 'Arreglado', tono: 'verde' });
    expect(estadoDelPedido(sol({ estado: 'descartada' })).texto).toBe('Descartado');
  });

  it('en espera sigue «Recibido»: se puede corregir igual', () => {
    expect(estadoDelPedido(sol({ esperaMotivo: 'material' })).texto).toBe('Recibido');
  });

  it('retirado y unido no se leen como descartados', () => {
    expect(estadoDelPedido(sol({ estado: 'descartada', retiradaEn: '2026-12-27T14:22:00Z' })).texto).toBe('Retirado por la tienda');
    expect(estadoDelPedido(sol({ estado: 'descartada', duplicadaDe: 'x' })).texto).toBe('Unido a otro');
  });
});

describe('queSigue', () => {
  it('Recibido: revisando, por poner en ruta, o en espera con su motivo', () => {
    expect(queSigue(sol())).toBe('Mantención lo está revisando.');
    expect(queSigue(sol({ urgencia: 'media' }))).toBe('Mantención lo va a poner en una ruta.');
    expect(queSigue(sol({ urgencia: 'media', esperaMotivo: 'compra' }))).toBe('En espera de una compra de Adquisiciones.');
  });

  it('una pregunta de Mantención va primero mientras el pedido esté abierto', () => {
    expect(queSigue(sol({ estado: 'programada' }), { tienePregunta: true })).toMatch(/pregunta: respóndela arriba/);
    expect(queSigue(sol({ estado: 'cerrada' }), { tienePregunta: true })).toBe('Mantención lo dio por arreglado.');
  });

  it('en ruta, en la tienda, terminado, reprogramado, cerrado, descartado', () => {
    expect(queSigue(sol({ estado: 'programada' }))).toBe('Está en una ruta de Mantención.');
    expect(queSigue(sol({ estado: 'en_ejecucion' }))).toBe('El técnico está trabajando en él.');
    expect(queSigue(sol({ estado: 'por_cerrar' }))).toMatch(/Mantención revisa el trabajo/);
    expect(queSigue(sol({ estado: 'no_resuelta' }))).toMatch(/vuelve a programar/);
    expect(queSigue(sol({ estado: 'descartada' }))).toBe('Mantención lo descartó.');
  });

  it('retirado y unido dicen lo suyo', () => {
    expect(queSigue(sol({ estado: 'descartada', retiradaEn: 'x' }))).toMatch(/^Lo retiraste/);
    expect(queSigue(sol({ estado: 'descartada', duplicadaDe: 'x' }))).toMatch(/unió a otro pedido/);
  });
});

describe('queSigue con la visita (tablero 14)', () => {
  const hoy = '2026-12-27';
  const visita = (p: Partial<VisitaMant> = {}): VisitaMant => ({
    fecha: '2026-12-28', tecnicos: ['Pedro Rojas'], llegadaEn: null, resultado: null, resultadoEn: null,
    resultadoPorNombre: null, cierreEn: null, ...p,
  });

  it('en ruta: el día y quién viene', () => {
    expect(queSigue(sol({ estado: 'programada', visita: visita() }), { hoy })).toBe('Vienen mañana · Pedro Rojas.');
    expect(queSigue(sol({ estado: 'programada', visita: visita({ fecha: '2026-12-30', tecnicos: ['Pedro Rojas', 'Luis Soto'] }) }), { hoy }))
      .toBe('Vienen el miércoles 30 · Pedro Rojas y Luis Soto.');
    expect(queSigue(sol({ estado: 'programada', visita: visita({ fecha: hoy, tecnicos: [] }) }), { hoy })).toBe('Vienen hoy.');
  });

  it('en ruta con el día ya pasado: no promete una visita que no ocurrió', () => {
    expect(queSigue(sol({ estado: 'programada', visita: visita({ fecha: '2026-12-21' }) }), { hoy }))
      .toBe('Estaba en la ruta del lunes 21; Mantención lo revisa.');
  });

  it('en la tienda, con el verbo en singular o plural', () => {
    expect(queSigue(sol({ estado: 'en_ejecucion', visita: visita() }), { hoy })).toBe('Pedro Rojas está en tu tienda.');
    expect(queSigue(sol({ estado: 'en_ejecucion', visita: visita({ tecnicos: ['Pedro Rojas', 'Luis Soto'] }) }), { hoy }))
      .toBe('Pedro Rojas y Luis Soto están en tu tienda.');
  });

  it('terminado: quién lo marcó', () => {
    expect(queSigue(sol({ estado: 'por_cerrar', visita: visita({ resultadoPorNombre: 'Luis Soto' }) }), { hoy }))
      .toBe('Luis Soto terminó; Mantención revisa el trabajo.');
  });

  it('no se pudo: en qué visita', () => {
    expect(queSigue(sol({ estado: 'no_resuelta', visita: visita({ fecha: '2026-12-26' }) }), { hoy }))
      .toBe('No se pudo en la visita de ayer; Mantención lo vuelve a programar.');
  });

  it('arreglado: el día del cierre, contado en Chile, y quién lo hizo', () => {
    const v = visita({ fecha: '2026-12-19', resultadoPorNombre: 'Pedro Rojas', resultadoEn: '2026-12-19T15:00:00Z', cierreEn: '2026-12-20T02:00:00Z' });
    expect(queSigue(sol({ estado: 'cerrada', visita: v }), { hoy })).toBe('Arreglado el 19/12 · lo hizo Pedro Rojas.');
  });

  it('sin `hoy` o sin visita, lo general de siempre', () => {
    expect(queSigue(sol({ estado: 'programada', visita: visita() }))).toBe('Está en una ruta de Mantención.');
    expect(queSigue(sol({ estado: 'cerrada' }), { hoy })).toBe('Mantención lo dio por arreglado.');
  });
});

describe('lineaDeCerrado', () => {
  const hoy = '2026-12-27';
  const ahora = new Date('2026-12-27T15:00:00Z');

  it('retirado, con la hora', () => {
    expect(lineaDeCerrado(sol({ estado: 'descartada', retiradaEn: '2026-12-27T14:22:00Z' }), hoy, ahora))
      .toBe('Retirado por la tienda hoy a las 11:22');
  });

  it('arreglado con visita: cuándo y quién; sin visita, solo «Arreglado»', () => {
    const visita: VisitaMant = {
      fecha: '2026-12-23', tecnicos: ['Pedro Rojas'], llegadaEn: null, resultado: 'listo',
      resultadoEn: '2026-12-23T15:00:00Z', resultadoPorNombre: null, cierreEn: null,
    };
    expect(lineaDeCerrado(sol({ estado: 'cerrada', visita }), hoy, ahora)).toBe('Arreglado el miércoles 23 · lo hizo Pedro Rojas');
    expect(lineaDeCerrado(sol({ estado: 'cerrada' }), hoy, ahora)).toBe('Arreglado');
  });

  it('unido y descartado', () => {
    expect(lineaDeCerrado(sol({ estado: 'descartada', duplicadaDe: 'x' }), hoy, ahora)).toBe('Unido a otro pedido igual');
    expect(lineaDeCerrado(sol({ estado: 'descartada' }), hoy, ahora)).toBe('Descartado por Mantención');
  });
});

describe('quienLoIngreso', () => {
  it('«lo ingresaste tú» cuando es el mismo nombre, sin mirar tildes ni mayúsculas', () => {
    expect(quienLoIngreso(sol(), 'ingrid munoz')).toBe('lo ingresaste tú');
  });

  it('otra persona de la tienda, por su nombre', () => {
    expect(quienLoIngreso(sol(), 'Pedro Soto')).toBe('lo ingresó Ingrid Muñoz');
    expect(quienLoIngreso(sol(), null)).toBe('lo ingresó Ingrid Muñoz');
  });

  it('lo que no vino de la app dice de dónde vino', () => {
    expect(quienLoIngreso(sol({ origen: 'whatsapp' }), 'Ingrid Muñoz')).toBe('Mantención lo cargó por WhatsApp');
    expect(quienLoIngreso(sol({ origen: 'visita' }))).toBe('se anotó en una visita');
    expect(quienLoIngreso(sol({ origen: 'planilla' }))).toMatch(/planilla/);
  });

  it('sin nombre guardado no dice nada', () => {
    expect(quienLoIngreso(sol({ creadaPorNombre: null }), 'Ingrid')).toBe('');
  });
});

describe('ultimoDeLaTienda', () => {
  it('sin comentarios de la tienda: nada', () => {
    expect(ultimoDeLaTienda([com('a', 'pregunta', '2026-12-21T10:00:00Z')])).toBeNull();
  });

  it('escrita por su cuenta es aclaración; después de una pregunta, respuesta', () => {
    expect(ultimoDeLaTienda([com('a', 'respuesta', '2026-12-21T10:00:00Z', 'Es la del patio')]))
      .toEqual({ etiqueta: 'Tu aclaración', texto: 'Es la del patio' });
    expect(ultimoDeLaTienda([
      com('a', 'pregunta', '2026-12-21T10:00:00Z'), com('a', 'respuesta', '2026-12-21T11:00:00Z', 'Siempre'),
    ])).toEqual({ etiqueta: 'Tu respuesta', texto: 'Siempre' });
  });

  it('la más nueva, aunque lleguen desordenadas; las notas para el técnico no cuentan', () => {
    expect(ultimoDeLaTienda([
      com('a', 'respuesta', '2026-12-22T10:00:00Z', 'nueva'), com('a', 'respuesta', '2026-12-21T10:00:00Z', 'vieja'),
      com('a', 'nota_mantencion', '2026-12-23T10:00:00Z', 'llevar escalera'),
    ])?.texto).toBe('nueva');
  });
});

describe('pedidosDeLaTienda', () => {
  it('solo los de esa tienda; abiertos y cerrados, del más nuevo al más viejo', () => {
    const a = sol({ creadaEn: '2026-12-20T10:00:00Z' });
    const b = sol({ creadaEn: '2026-12-22T10:00:00Z', estado: 'programada' });
    const cerrado = sol({ creadaEn: '2026-12-19T10:00:00Z', estado: 'cerrada' });
    const retirado = sol({ creadaEn: '2026-12-21T10:00:00Z', estado: 'descartada', retiradaEn: 'x' });
    const otra = sol({ codigoTienda: '26ALC' });
    const r = pedidosDeLaTienda([a, cerrado, b, otra, retirado], '05lp');
    expect(r.abiertos.map(s => s.id)).toEqual([b.id, a.id]);
    expect(r.cerrados.map(s => s.id)).toEqual([retirado.id, cerrado.id]);
  });
});

describe('filasDeTiendas', () => {
  const T: TiendaMant[] = [
    { codigo: '02SCL', nombre: 'San Carlos de Apoquindo', zona: 'RM' },
    { codigo: '05LP', nombre: 'Luis Pasteur', zona: 'RM' },
    { codigo: '26ALC', nombre: 'Alcántara', zona: 'RM' },
    { codigo: '67ACH', nombre: 'Achupallas', zona: 'Costa' },
    { codigo: '23PEÑ', nombre: 'Peñalolén', zona: 'RM' },
  ];

  it('primero la que tiene una pregunta, después por abiertas, a igual cantidad por nombre', () => {
    const conPregunta = sol({ codigoTienda: '23PEÑ' });
    const pedidos = [
      sol({ codigoTienda: '05LP' }), sol({ codigoTienda: '05LP', estado: 'programada' }),
      sol({ codigoTienda: '26ALC' }), conPregunta,
      sol({ codigoTienda: '02SCL', estado: 'cerrada' }),
    ];
    const filas = filasDeTiendas(T, pedidos, [{ solicitudId: conPregunta.id }]);
    expect(filas.map(f => f.codigo)).toEqual(['23PEÑ', '05LP', '26ALC', '67ACH', '02SCL']);
    expect(filas.map(f => f.nota)).toEqual([
      '1 abierta · Mantención te pregunta algo', '2 abiertas', '1 abierta', 'Sin pedidos', 'Sin pedidos abiertos',
    ]);
    expect(filas.map(f => f.tono)).toEqual(['pregunta', 'abiertas', 'abiertas', 'nada', 'nada']);
  });

  it('dos preguntas en el mismo pedido cuentan como un pedido que espera', () => {
    const p = sol({ codigoTienda: '05LP' });
    const [f] = filasDeTiendas(T, [p], [{ solicitudId: p.id }, { solicitudId: p.id }]);
    expect(f.preguntas).toBe(1);
  });

  it('retirados no cuentan como abiertos; los que están por enviar, sí', () => {
    const filas = filasDeTiendas(T, [sol({ codigoTienda: '05LP', estado: 'descartada', retiradaEn: 'x' })], [], ['26ALC']);
    expect(filas.find(f => f.codigo === '05LP')?.nota).toBe('Sin pedidos abiertos');
    expect(filas.find(f => f.codigo === '26ALC')?.abiertas).toBe(1);
  });
});

describe('filtrarFilas', () => {
  const filas = filasDeTiendas([
    { codigo: '05LP', nombre: 'Luis Pasteur', zona: 'RM' },
    { codigo: '23PEÑ', nombre: 'Peñalolén', zona: 'RM' },
    { codigo: '11ILC', nombre: 'Isabel la Católica', zona: 'RM' },
  ], [], []);

  it('sin texto, todas', () => {
    expect(filtrarFilas(filas, '  ')).toHaveLength(3);
  });

  it('por código, por nombre sin tildes y por iniciales', () => {
    expect(filtrarFilas(filas, 'lp').map(f => f.codigo)).toEqual(['05LP']);
    expect(filtrarFilas(filas, 'penalolen').map(f => f.codigo)).toEqual(['23PEÑ']);
    expect(filtrarFilas(filas, 'catolica').map(f => f.codigo)).toEqual(['11ILC']);
  });

  it('lo que no calza con ninguna: vacío', () => {
    expect(filtrarFilas(filas, 'zzz')).toEqual([]);
  });
});
