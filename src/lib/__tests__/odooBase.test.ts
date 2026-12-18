import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  baseDeSessionInfo, baseOdoo, conBaseVigente, esBaseInexistente, olvidarBaseDescubierta, type ParametrosOdoo,
} from '../odooBase';

// Lo que respondió Odoo el 18/12/2026, cuando la base cambió de nombre.
const INEXISTENTE = 'connection to server at "192.168.1.1", port 5432 failed: FATAL:  database ' +
  '"portizm-kiosclub-produccion-10346630" does not exist\n';
const VIEJA = 'portizm-kiosclub-produccion-10346630';
const NUEVA = 'informatica-kios-odoo-kiosclub-pr-44336781';

const login = (db: string): ParametrosOdoo => ({ service: 'common', method: 'login', args: [db, 'usuario', 'clave'] });
const consulta = (db: string): ParametrosOdoo =>
  ({ service: 'object', method: 'execute_kw', args: [db, 729, 'clave', 'stock.picking', 'search_count', [[]]] });

/** Un Odoo de mentira: solo existe la base NUEVA. */
function odooConBase(existe: string) {
  return vi.fn(async (p: ParametrosOdoo) => {
    if (p.args[0] !== existe) throw new Error(INEXISTENTE);
    return p.method === 'login' ? 729 : 1092;
  });
}

beforeEach(() => { olvidarBaseDescubierta(); vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('esBaseInexistente', () => {
  it('reconoce el error del 18/12/2026', () => {
    expect(esBaseInexistente(INEXISTENTE)).toBe(true);
    expect(esBaseInexistente(`Odoo: ${INEXISTENTE}`)).toBe(true);
  });

  it('no confunde otros errores con eso', () => {
    expect(esBaseInexistente('Access Denied')).toBe(false);
    expect(esBaseInexistente('Tiempo de espera agotado.')).toBe(false);
    expect(esBaseInexistente('')).toBe(false);
  });
});

describe('baseDeSessionInfo', () => {
  it('saca el nombre de la base de la respuesta de ir.http/session_info', () => {
    expect(baseDeSessionInfo({ uid: 729, db: NUEVA })).toBe(NUEVA);
    expect(baseDeSessionInfo({ result: { db: NUEVA } })).toBe(NUEVA);
  });

  it('sin nombre, ninguno', () => {
    expect(baseDeSessionInfo({ uid: 729 })).toBeNull();
    expect(baseDeSessionInfo({ db: '  ' })).toBeNull();
    expect(baseDeSessionInfo(null)).toBeNull();
  });
});

describe('conBaseVigente', () => {
  it('con la base configurada sana no pregunta nada', async () => {
    const llamar = odooConBase(VIEJA);
    const descubrir = vi.fn(async () => NUEVA);
    expect(await conBaseVigente(login(VIEJA), llamar, descubrir)).toBe(729);
    expect(descubrir).not.toHaveBeenCalled();
  });

  it('si la base ya no existe, descubre la de hoy y repite el llamado con ella', async () => {
    const llamar = odooConBase(NUEVA);
    const descubrir = vi.fn(async () => NUEVA);
    expect(await conBaseVigente(login(VIEJA), llamar, descubrir)).toBe(729);
    expect(llamar).toHaveBeenLastCalledWith({ service: 'common', method: 'login', args: [NUEVA, 'usuario', 'clave'] });
    expect(baseOdoo(VIEJA)).toBe(NUEVA);
  });

  it('desde ahí, cada llamado va directo a la base nueva, sin volver a preguntar', async () => {
    const llamar = odooConBase(NUEVA);
    const descubrir = vi.fn(async () => NUEVA);
    await conBaseVigente(login(VIEJA), llamar, descubrir);
    llamar.mockClear();
    expect(await conBaseVigente(consulta(VIEJA), llamar, descubrir)).toBe(1092);
    expect(llamar).toHaveBeenCalledTimes(1);
    expect(descubrir).toHaveBeenCalledTimes(1);
  });

  it('si no se puede descubrir, o dice la misma base, sigue el error de antes', async () => {
    const llamar = odooConBase(NUEVA);
    await expect(conBaseVigente(login(VIEJA), llamar, async () => null)).rejects.toThrow('does not exist');
    await expect(conBaseVigente(login(VIEJA), llamar, async () => VIEJA)).rejects.toThrow('does not exist');
    await expect(conBaseVigente(login(VIEJA), llamar, async () => { throw new Error('sin red'); })).rejects.toThrow('does not exist');
  });

  it('cualquier otro error sigue de largo, sin preguntar', async () => {
    const descubrir = vi.fn(async () => NUEVA);
    const llamar = vi.fn(async () => { throw new Error('Access Denied'); });
    await expect(conBaseVigente(login(VIEJA), llamar, descubrir)).rejects.toThrow('Access Denied');
    expect(descubrir).not.toHaveBeenCalled();
  });

  it('lo que no lleva base —la lista de bases— pasa tal cual', async () => {
    const llamar = vi.fn(async () => ['x']);
    const p = { service: 'db', method: 'list', args: [] };
    expect(await conBaseVigente(p, llamar, async () => NUEVA)).toEqual(['x']);
    expect(llamar).toHaveBeenCalledWith(p);
  });
});
