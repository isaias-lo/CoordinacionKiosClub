import { guardar, listar, eliminar } from '@/lib/offline/almacen';
import { drenar } from '@/lib/offline/drenar';
import type { ItemCola } from '@/lib/offline/tipos';
import { veredictoMantencion } from './colaMantencion';
import type { AccionTecnico } from './utils/rutas';

/**
 * [Mantención · Fase 2] Lo que el técnico marcó sin señal: «Llegué», «Listo» (con su foto) y
 * «No se pudo». Misma cola única que la tienda (`lib/offline`), en su propio módulo.
 *
 * La clave es el `clientOpId` de la acción: el servidor no anota dos veces el mismo envío (ver
 * `/api/mantencion/rutas/accion`). «Llegué» no lleva `clientOpId` —el servidor ya lo ignora si la
 * parada tenía llegada—, así que su clave es fija por parada: tocarlo dos veces no encola dos.
 */
export type AccionEnCola = AccionTecnico;
export type AccionPendiente = ItemCola<AccionEnCola>;

/** Sin respaldo en localStorage: la foto en base64 pasa su cuota (ver `colaMantencion.ts`). */
const OPCIONES = { permiteRespaldo: false } as const;
const MODULO = 'mantencion-tecnico' as const;

export function claveDeAccion(a: AccionTecnico): string {
  return a.accion === 'llegue' ? `llegue-${a.paradaId}` : a.clientOpId;
}

export async function encolarAccion(a: AccionTecnico): Promise<boolean> {
  const id = claveDeAccion(a);
  return guardar<AccionEnCola>({ id, modulo: MODULO, clientOpId: id, payload: a, intentos: 0, createdAt: Date.now() }, OPCIONES);
}

export async function accionesEnCola(): Promise<AccionPendiente[]> {
  return listar<AccionEnCola>(MODULO);
}

export async function descartarAccion(id: string): Promise<void> {
  await eliminar(id);
}

/** Manda lo que haya pendiente, en el orden en que se marcó. */
export async function drenarAcciones(): Promise<{ enviadas: number; bloqueadas: number }> {
  const items = (await accionesEnCola()).sort((a, b) => a.createdAt - b.createdAt);
  if (items.length === 0) return { enviadas: 0, bloqueadas: 0 };
  const { enviados, bloqueados } = await drenar<AccionEnCola>(
    items,
    async item => {
      const res = await fetch('/api/mantencion/rutas/accion', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item.payload),
      });
      let mensaje = `HTTP ${res.status}`;
      try { const j = await res.json(); if (j?.error) mensaje = String(j.error); } catch { /* sin cuerpo */ }
      return { veredicto: veredictoMantencion(res.status), mensaje };
    },
    { guardar: item => guardar(item, OPCIONES), eliminar },
  );
  return { enviadas: enviados, bloqueadas: bloqueados };
}
