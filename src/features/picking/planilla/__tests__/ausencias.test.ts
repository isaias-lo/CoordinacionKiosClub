import { describe, it, expect } from 'vitest';
import {
  MOTIVOS_FIJOS, aplicarAusencias, ausenciaDeFila, horaDeChile, lineaDeControl, motivosParaElegir,
  opcionesDeVuelta, textoAusencia, validarAusencia, type Ausencia,
} from '../ausencias';
import type { AlertasDePicking, SinTanda } from '../alertasDePicking';

// El caso real del lunes 28/12/2026 (Chile en UTC-3): Cristian Flores, cuenta Pickers 16, Chocolates. Validó su
// último abastecimiento a las 10:36 y salió a una cita médica; el coordinador lo marcó a las 11:54.
const ms = (iso: string) => Date.parse(iso);
const ultima = ms('2026-12-28T13:36:14Z');      // 10:36
const marcadoEn = ms('2026-12-28T14:54:00Z');   // 11:54
const flores: SinTanda = { cuenta: 'Pickers 16', especialidad: 'chocolates', ultimaTienda: '62PLD', validadaEn: ultima, minutos: 78, colacion: false };
const otro: SinTanda = { cuenta: 'Pickers 4', especialidad: 'seco', ultimaTienda: '50PTM', validadaEn: ms('2026-12-28T14:20:00Z'), minutos: 34, colacion: false };
const alertas: AlertasDePicking = { tandasLargas: [], sinTanda: [flores, otro] };
const marca = (o: Partial<Ausencia> = {}): Ausencia => ({
  id: 1, fecha: '2026-12-28', cuenta: 'Pickers 16', persona: 'Cristian Flores', vuelveA: null, motivo: 'Cita médica',
  desde: ultima, marcadoPor: 'Coordinación', marcadoEn, ...o,
});

describe('aplicarAusencias', () => {
  it('sin marcas, el aviso sale como siempre', () => {
    const r = aplicarAusencias(alertas, [], marcadoEn);
    expect(r.alertas.sinTanda.map(s => s.cuenta)).toEqual(['Pickers 16', 'Pickers 4']);
    expect(r.fuera).toEqual([]);
  });

  it('«No vuelve hoy» lo saca del aviso y lo deja en «Fuera del aviso»; a los demás no los toca', () => {
    const r = aplicarAusencias(alertas, [marca()], ms('2026-12-28T17:00:00Z'));
    expect(r.alertas.sinTanda.map(s => s.cuenta)).toEqual(['Pickers 4']);
    expect(r.fuera.map(f => f.sinTanda.cuenta)).toEqual(['Pickers 16']);
  });

  it('si la cuenta valida algo después de la marca, volvió: la marca ya no apaga el aviso nuevo', () => {
    const volvio = { ...flores, validadaEn: ms('2026-12-28T16:40:00Z'), minutos: 20 };
    const r = aplicarAusencias({ tandasLargas: [], sinTanda: [volvio] }, [marca()], ms('2026-12-28T17:00:00Z'));
    expect(r.alertas.sinTanda).toHaveLength(1);
    expect(r.fuera).toEqual([]);
  });

  it('«Vuelve a las 13:00»: fuera del aviso hasta esa hora; después vuelve y dice «volvía a las 13:00»', () => {
    const trece = ms('2026-12-28T16:00:00Z');
    const m = marca({ vuelveA: trece });
    expect(aplicarAusencias(alertas, [m], ms('2026-12-28T15:30:00Z')).fuera).toHaveLength(1);
    const despues = aplicarAusencias(alertas, [m], ms('2026-12-28T16:10:00Z'));
    expect(despues.fuera).toEqual([]);
    expect(despues.alertas.sinTanda.find(s => s.cuenta === 'Pickers 16')?.volviaA).toBe(trece);
  });

  it('con dos marcas de la misma cuenta manda la última', () => {
    const antes = marca({ id: 1, vuelveA: ms('2026-12-28T15:30:00Z'), marcadoEn });
    const ahora = marca({ id: 2, vuelveA: null, motivo: 'Salió temprano', marcadoEn: marcadoEn + 600_000 });
    const r = aplicarAusencias(alertas, [antes, ahora], ms('2026-12-28T17:00:00Z'));
    expect(r.fuera.map(f => f.ausencia.id)).toEqual([2]);
  });

  it('las tandas de más de 2 h 30 no cambian', () => {
    const larga = { tanda: 'BATCH/DT/1', cuentas: ['Pickers 16'], especialidad: 'chocolates' as const, tiendas: ['62PLD'], sku: 40, desde: ultima, minutos: 160 };
    expect(aplicarAusencias({ tandasLargas: [larga], sinTanda: [] }, [marca()], marcadoEn).alertas.tandasLargas).toEqual([larga]);
  });
});

describe('los motivos', () => {
  it('los fijos primero, y después los escritos a mano más recientes, sin repetir ni volver a ofrecer un fijo', () => {
    expect(motivosParaElegir([' Apoyo en Congelados ', 'cita médica', 'apoyo en congelados', '', 'Trámite']))
      .toEqual([...MOTIVOS_FIJOS, 'Apoyo en Congelados', 'Trámite']);
  });
  it('a lo más seis de los escritos a mano', () => {
    expect(motivosParaElegir(['a', 'b', 'c', 'd', 'e', 'f', 'g']).length).toBe(MOTIVOS_FIJOS.length + 6);
  });
});

describe('«Vuelve a las…»', () => {
  it('a las 11:54 ofrece 12:30, 13:00, 14:00 y 15:00', () => {
    expect(opcionesDeVuelta(marcadoEn).map(horaDeChile)).toEqual(['12:30', '13:00', '14:00', '15:00']);
  });
  it('siempre al menos media hora adelante', () => {
    // A las 12:01, media hora adelante son las 12:31: la primera es 13:00. A las 12:00 justo, 12:30.
    expect(horaDeChile(opcionesDeVuelta(ms('2026-12-28T15:01:00Z'))[0])).toBe('13:00');
    expect(horaDeChile(opcionesDeVuelta(ms('2026-12-28T15:00:00Z'))[0])).toBe('12:30');
  });
});

describe('validarAusencia', () => {
  const pedido = { fecha: '2026-12-28', cuenta: 'Pickers 16', persona: 'Cristian Flores', vuelveA: null, motivo: 'Cita médica', desde: ultima };
  it('una marca completa pasa', () => {
    expect(validarAusencia(pedido, marcadoEn)).toEqual({ ok: true, pedido });
  });
  it('sin motivo, o con uno muy largo, no', () => {
    expect(validarAusencia({ ...pedido, motivo: '  ' }, marcadoEn)).toMatchObject({ ok: false });
    expect(validarAusencia({ ...pedido, motivo: 'x'.repeat(61) }, marcadoEn)).toMatchObject({ ok: false });
  });
  it('la hora de vuelta tiene que ser más tarde y de hoy', () => {
    expect(validarAusencia({ ...pedido, vuelveA: marcadoEn - 60_000 }, marcadoEn)).toMatchObject({ ok: false });
    expect(validarAusencia({ ...pedido, vuelveA: marcadoEn + 17 * 3_600_000 }, marcadoEn)).toMatchObject({ ok: false });
    expect(validarAusencia({ ...pedido, vuelveA: marcadoEn + 3_600_000 }, marcadoEn)).toMatchObject({ ok: true });
  });
  it('sin día, sin cuenta o con un «desde» que no existe, no', () => {
    expect(validarAusencia({ ...pedido, fecha: '28/12' }, marcadoEn)).toMatchObject({ ok: false });
    expect(validarAusencia({ ...pedido, cuenta: '' }, marcadoEn)).toMatchObject({ ok: false });
    expect(validarAusencia({ ...pedido, desde: marcadoEn + 3_600_000 }, marcadoEn)).toMatchObject({ ok: false });
  });
  it('sin el nombre, queda la cuenta', () => {
    expect(validarAusencia({ ...pedido, persona: '' }, marcadoEn)).toMatchObject({ ok: true, pedido: { persona: 'Pickers 16' } });
  });
});

describe('lo que se lee', () => {
  it('la línea gris: motivo, qué pasa y quién lo marcó', () => {
    expect(textoAusencia(marca())).toBe('cita médica · no vuelve hoy · marcado a las 11:54 por Coordinación');
    expect(textoAusencia(marca({ vuelveA: ms('2026-12-28T16:00:00Z') }))).toBe('cita médica · vuelve a las 13:00 · marcado a las 11:54 por Coordinación');
  });
  it('«Control» del respaldo, como lo decidió el coordinador', () => {
    expect(lineaDeControl(marca())).toBe('Cristian Flores · no vuelve desde las 11:54 · cita médica');
  });
  it('un motivo escrito a mano conserva sus mayúsculas, menos la primera', () => {
    expect(textoAusencia(marca({ motivo: 'Apoyo en Congelados' }))).toMatch(/^apoyo en Congelados · /);
  });
});

describe('ausenciaDeFila', () => {
  it('una fila de la tabla queda en milisegundos', () => {
    expect(ausenciaDeFila({
      id: 7, fecha: '2026-12-28', cuenta: 'Pickers 16', persona: 'Cristian Flores', vuelve_a: null, motivo: 'Cita médica',
      desde: '2026-12-28T13:36:14+00:00', marcado_por: 'Coordinación', marcado_en: '2026-12-28T14:54:00+00:00',
    })).toEqual(marca({ id: 7 }));
  });
  it('una fila incompleta no sirve', () => {
    expect(ausenciaDeFila({ id: 7, desde: null, marcado_en: '2026-12-28T14:54:00+00:00' })).toBeNull();
  });
});
