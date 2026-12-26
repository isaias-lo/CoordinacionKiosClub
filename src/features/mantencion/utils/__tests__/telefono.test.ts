import { describe, it, expect } from 'vitest';
import { leerTelefonoMantencion, telefonoDeTienda, telefonoLegible, telefonoParaLlamar } from '../telefono';

describe('telefonoParaLlamar', () => {
  it('la forma de tel_encargado: 56 y 9 dígitos', () => {
    expect(telefonoParaLlamar('56971234567')).toBe('+56971234567');
  });

  it('la forma de tel_supervisor: con «+» y espacios', () => {
    expect(telefonoParaLlamar('+56 9 7123 4567')).toBe('+56971234567');
  });

  it('sin el 56 delante', () => {
    expect(telefonoParaLlamar('971234567')).toBe('+56971234567');
    expect(telefonoParaLlamar('9 7123 4567')).toBe('+56971234567');
  });

  it('un fijo de Santiago también', () => {
    expect(telefonoParaLlamar('+56 2 2345 6789')).toBe('+56223456789');
  });

  it('lo que no es un número chileno no se ofrece', () => {
    expect(telefonoParaLlamar('')).toBeNull();
    expect(telefonoParaLlamar('   ')).toBeNull();
    expect(telefonoParaLlamar('12345')).toBeNull();
    expect(telefonoParaLlamar('5697123456789')).toBeNull();
    expect(telefonoParaLlamar('sin teléfono')).toBeNull();
    expect(telefonoParaLlamar(null)).toBeNull();
    expect(telefonoParaLlamar(undefined)).toBeNull();
  });
});

describe('telefonoDeTienda', () => {
  it('primero el encargado, que está en el local', () => {
    expect(telefonoDeTienda('56971234567', '+56 9 8888 7777')).toBe('+56971234567');
  });

  it('sin encargado (o mal escrito), el supervisor', () => {
    expect(telefonoDeTienda(null, '+56 9 8888 7777')).toBe('+56988887777');
    expect(telefonoDeTienda('123', '+56 9 8888 7777')).toBe('+56988887777');
  });

  it('sin ninguno, null', () => {
    expect(telefonoDeTienda('', null)).toBeNull();
  });
});

describe('telefonoLegible', () => {
  it('con espacios, para leerlo', () => {
    expect(telefonoLegible('+56971234567')).toBe('+56 9 7123 4567');
  });

  it('lo que no se puede normalizar vuelve tal cual', () => {
    expect(telefonoLegible('anexo 12')).toBe('anexo 12');
  });
});

describe('leerTelefonoMantencion', () => {
  it('un número chileno se guarda normalizado', () => {
    expect(leerTelefonoMantencion('9 7123 4567')).toEqual({ ok: true, telefono: '+56971234567' });
  });

  it('vacío borra el teléfono: el botón deja de aparecer', () => {
    expect(leerTelefonoMantencion('')).toEqual({ ok: true, telefono: null });
    expect(leerTelefonoMantencion('   ')).toEqual({ ok: true, telefono: null });
    expect(leerTelefonoMantencion(null)).toEqual({ ok: true, telefono: null });
  });

  it('lo que no es un número se rechaza, no se guarda a medias', () => {
    expect(leerTelefonoMantencion('llamar a Jesús')).toEqual({ ok: false });
    expect(leerTelefonoMantencion('123')).toEqual({ ok: false });
    expect(leerTelefonoMantencion(971234567)).toEqual({ ok: false });
    expect(leerTelefonoMantencion('9'.repeat(40))).toEqual({ ok: false });
  });
});
