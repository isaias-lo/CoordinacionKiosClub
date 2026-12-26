import { describe, it, expect } from 'vitest';
import { AsignacionSchema, armarEquipo, estadoEquipo } from '../equipo';

const S1 = { id: '11111111-1111-4111-8111-111111111111', nombre: 'Ingrid Muñoz', correo: 'ingrid@x.cl' };
const S2 = { id: '22222222-2222-4222-8222-222222222222', nombre: 'Carlos Pérez', correo: null };
const TIENDAS = [
  { codigo: '05LP', nombre: 'Luis Pasteur' }, { codigo: '26ALC', nombre: 'Alto las Condes' },
  { codigo: '02SCL', nombre: 'San Carlos de Apoquindo' }, { codigo: '23PEÑ', nombre: 'Peñalolén' },
];

describe('armarEquipo', () => {
  it('cada supervisor con sus tiendas, por código', () => {
    const e = armarEquipo([S1], [{ supervisorId: S1.id, codigoTienda: '26ALC' }, { supervisorId: S1.id, codigoTienda: '05LP' }], TIENDAS);
    expect(e.supervisores[0].tiendas.map(t => t.codigo)).toEqual(['05LP', '26ALC']);
    expect(e.supervisores[0].tiendas[0].nombre).toBe('Luis Pasteur');
  });

  it('los que no tienen tiendas van primero: son los que hay que resolver', () => {
    const e = armarEquipo([S1, S2], [{ supervisorId: S1.id, codigoTienda: '05LP' }], TIENDAS);
    expect(e.supervisores.map(s => s.nombre)).toEqual(['Carlos Pérez', 'Ingrid Muñoz']);
    expect(e.sinTiendas).toBe(1);
  });

  it('tiendas sin supervisor: las activas que nadie tiene', () => {
    const e = armarEquipo([S1], [{ supervisorId: S1.id, codigoTienda: '05LP' }], TIENDAS);
    expect(e.sinSupervisor.map(t => t.codigo)).toEqual(['02SCL', '23PEÑ', '26ALC']);
  });

  it('el código se compara sin importar mayúsculas (23PEÑ / 23peñ)', () => {
    const e = armarEquipo([S1], [{ supervisorId: S1.id, codigoTienda: '23peñ' }], TIENDAS);
    expect(e.sinSupervisor.map(t => t.codigo)).not.toContain('23PEÑ');
    expect(e.supervisores[0].tiendas[0].nombre).toBe('Peñalolén');
  });

  it('una tienda que ya no está activa se sigue mostrando (si no, no se le podría quitar)', () => {
    const e = armarEquipo([S1], [{ supervisorId: S1.id, codigoTienda: '99OLD' }], TIENDAS);
    expect(e.supervisores[0].tiendas).toEqual([{ codigo: '99OLD', nombre: '99OLD' }]);
  });

  it('una asignación de alguien que ya no es supervisor no cuenta', () => {
    const e = armarEquipo([S1], [{ supervisorId: S2.id, codigoTienda: '05LP' }], TIENDAS);
    expect(e.sinSupervisor.map(t => t.codigo)).toContain('05LP');
  });
});

describe('estadoEquipo', () => {
  it('sin supervisores: dice cómo se crean', () => {
    const r = estadoEquipo(armarEquipo([], [], TIENDAS), 0);
    expect(r).toMatchObject({ tono: 'aviso' });
    expect(r.texto).toMatch(/Usuarios/);
  });

  it('alguien sin tiendas: aviso con cuántos, en singular o plural', () => {
    expect(estadoEquipo(armarEquipo([S1], [], TIENDAS), 1).titulo).toBe('1 supervisor no puede pedir arreglos todavía');
    expect(estadoEquipo(armarEquipo([S1, S2], [], TIENDAS), 1).titulo).toBe('2 supervisores no pueden pedir arreglos todavía');
  });

  it('todos con tiendas y hay técnicos: bien, y cuántas tiendas quedan sin supervisor', () => {
    const r = estadoEquipo(armarEquipo([S1], [{ supervisorId: S1.id, codigoTienda: '05LP' }], TIENDAS), 2);
    expect(r).toMatchObject({ tono: 'ok', titulo: 'Todos los supervisores tienen tiendas' });
    expect(r.texto).toMatch(/Quedan 3 tiendas sin supervisor/);
  });

  it('si queda una sola tienda sin supervisor, en singular', () => {
    const asignadas = ['05LP', '26ALC', '02SCL'].map(codigoTienda => ({ supervisorId: S1.id, codigoTienda }));
    expect(estadoEquipo(armarEquipo([S1], asignadas, TIENDAS), 2).texto).toMatch(/^Queda 1 tienda sin supervisor/);
  });

  it('todos con tiendas pero sin técnicos: avisa que no se pueden armar rutas', () => {
    const r = estadoEquipo(armarEquipo([S1], [{ supervisorId: S1.id, codigoTienda: '05LP' }], TIENDAS), 0);
    expect(r.tono).toBe('aviso');
    expect(r.texto).toMatch(/técnicos/);
  });
});

describe('AsignacionSchema', () => {
  it('pide un supervisor (uuid) y un código', () => {
    expect(AsignacionSchema.safeParse({ supervisorId: S1.id, codigoTienda: '05LP' }).success).toBe(true);
    expect(AsignacionSchema.safeParse({ supervisorId: 'x', codigoTienda: '05LP' }).success).toBe(false);
    expect(AsignacionSchema.safeParse({ supervisorId: S1.id, codigoTienda: '  ' }).success).toBe(false);
  });
});
