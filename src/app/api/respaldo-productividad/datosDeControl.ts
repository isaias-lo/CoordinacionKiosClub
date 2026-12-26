// Lo que la pestaña «Control» del respaldo necesita y la pantalla no manda: los nombres de las filas
// de «Bono Picking» y el nombre con que la hoja de olas escribe a cada persona. Se lee en el servidor,
// con la cuenta de servicio y la base. Lo usan el botón de la Planilla y el cierre nocturno.
//
// Si algo falla, el respaldo se escribe igual: «Fuera de la hoja del bono» dice «·» (no se supo) en
// vez de un cero que parezca medido. Ver `filaDeControl` en `seguimiento/respaldoProductividad.ts`.

import { leerNombresDelBono } from '@/lib/olasSheet';
import { supabaseServer } from '@/lib/supabaseServer';
import { nombreOlasDePersona } from '@/features/picking/ajustes/nombresDePicker';

export interface DatosDeControlLeidos {
  nombresBono: string[] | null;
  nombreOlas: (persona: string) => string;
}

export async function leerDatosDeControl(): Promise<DatosDeControlLeidos> {
  const [nombresBono, tabla] = await Promise.all([
    leerNombresDelBono().catch((e: unknown) => {
      console.error('[respaldo-productividad] nombres de «Bono Picking»', e);
      return null;
    }),
    Promise.resolve(supabaseServer().from('picker_canonical_names').select('display_name, nombre_olas'))
      .then(r => (r.error ? [] : r.data ?? []))
      .catch(() => []),
  ]);
  // Sin la tabla, cada persona se compara con su propio nombre: puede marcar de más, nunca de menos.
  return { nombresBono, nombreOlas: (persona: string) => nombreOlasDePersona(tabla, persona) ?? persona };
}
