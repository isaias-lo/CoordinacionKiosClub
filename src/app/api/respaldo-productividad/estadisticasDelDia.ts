// Los datos de un día para el respaldo, pedidos a Estadísticas (`/api/odoo`, `picking_stats_range`) con lo
// mismo que pide la pantalla: `detalle`, `conPacks` y `registroFresco` (el registro de olas fresco: el día se
// acaba de escribir y la caché de 5 minutos puede no tenerlo).
//
// Lo usan la copia del botón de la Planilla y el cierre nocturno. Así ninguno de los dos puede escribir algo
// distinto de lo que muestra Seguimiento › Estadísticas, y ninguno escribe lo que le manden de afuera: hasta
// el 28/12/2026 la copia del botón escribía los números que mandaba el navegador, sin recalcularlos.
//
// `credenciales` es lo que autoriza la llamada a `/api/odoo`: la cookie o el `authorization` de quien copia,
// reenviados como en `picking-store-progress`, o el secreto del cron en el cierre.

import { leerDatosDelDia, type DatosDelDia } from '@/features/picking/seguimiento/respaldoProductividad';

export type DiaCalculado = DatosDelDia | { error: string };

export async function estadisticasDelDia(
  base: string,
  dia: string,
  credenciales: Readonly<Record<string, string>>,
): Promise<DiaCalculado> {
  try {
    const r = await fetch(new URL('/api/odoo', base), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...credenciales },
      body: JSON.stringify({ action: 'picking_stats_range', dateFrom: dia, dateTo: dia,
                             detalle: true, conPacks: true, registroFresco: true }),
      signal: AbortSignal.timeout(45_000),
    });
    const j = await r.json().catch(() => null);
    return leerDatosDelDia(r.ok, r.status, j);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
