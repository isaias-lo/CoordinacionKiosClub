// El historial que usa el orden sugerido del calendario, del lado del servidor: «CONTROL DESPACHO» de
// la planilla del sistema y el catálogo de tiendas. Acá no se decide nada: el cálculo es de
// `features/control-interno/ordenSugerido.ts` (puro, con tests).
//
// ── UNA LECTURA POR DÍA ───────────────────────────────────────────────────────────────────────
//
// La hoja cambia una vez al día, cuando se registra el despacho. Por eso se lee la primera vez que
// alguien abre la sugerencia cada día y se guarda en memoria hasta el día siguiente (de Chile): abrir
// el panel varias veces no vuelve a leer la planilla, y no hay nada corriendo de fondo. Lo pidió el
// coordinador el 27/12/2026, «sin saturar el sistema». En Vercel cada instancia tiene su memoria, así
// que en el peor caso son unas pocas lecturas al día.

import { google, type sheets_v4 } from 'googleapis';
import { supabaseServer } from '@/lib/supabaseServer';
import { fechaChile } from '@/lib/fechaChile';
import { leerFilasControl, normalizarCod, type TiendaGps } from '@/features/despacho/registros/utils/informeKm';
import type { SalidaDespacho } from '@/features/control-interno/ordenSugerido';

const ID_BASE = process.env.GOOGLE_SPREADSHEET_ID || '16UHW1UoeX1egZ5WK2CzbaVYy6_INyIqTY3cxdkySuHU';

function cliente(): sheets_v4.Sheets {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no configurado');
  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(raw) as { client_email: string; private_key: string },
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  return google.sheets({ version: 'v4', auth });
}

export interface HistorialDespachos {
  salidas: SalidaDespacho[];
  /** Código → nombre, del catálogo. */
  nombres: Record<string, string>;
  /** El día (de Chile) en que se leyó. */
  leidoEl: string;
}

let guardado: { dia: string; datos: HistorialDespachos } | null = null;

export async function historialDespachos(): Promise<HistorialDespachos> {
  const hoy = fechaChile();
  if (guardado?.dia === hoy) return guardado.datos;

  const [control, tiendas] = await Promise.all([
    cliente().spreadsheets.values.get({
      spreadsheetId: ID_BASE,
      range: 'CONTROL DESPACHO!A:H',
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    }),
    supabaseServer().from('tiendas').select('codigo, nombre'),
  ]);
  if (tiendas.error) throw new Error(`tiendas: ${tiendas.error.message}`);

  const catalogo = new Map<string, TiendaGps>((tiendas.data ?? []).map(t => [
    String(t.codigo ?? '').trim().toUpperCase(), { nombre: String(t.nombre ?? ''), lat: null, lon: null },
  ]));
  // La columna H es el código que la hoja ya normalizó («34SMB»); las filas viejas de junio y julio
  // traen en C solo el sufijo («SMB»). Si H viene vacía, se normaliza con el catálogo.
  const crudas = (control.data.values ?? []) as unknown[][];
  const filas = leerFilasControl(crudas.map(r => [r[0], r[1], String(r[7] ?? '').trim() || r[2], r[3], r[4], r[5], r[6]]));
  const datos: HistorialDespachos = {
    salidas: filas.map(f => ({ fecha: f.fecha, cod: normalizarCod(f.cod, catalogo), v1: f.v1, v2: f.v2 })),
    nombres: Object.fromEntries([...catalogo].map(([c, t]) => [c, t.nombre])),
    leidoEl: hoy,
  };
  guardado = { dia: hoy, datos };
  return datos;
}
