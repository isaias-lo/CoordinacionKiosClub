import { supabase } from './supabase';
import { logActividad } from './actividad';
import { fechaChile } from '@/lib/fechaChile';
import { filasQueCambiaron } from './filasQueCambiaron';

export type CountMap = Record<string, { p: number; b: number; c: number; ch: number }>;

export interface SesionRow {
  fecha: string;
  fuente: string;
  tienda_cod: string;
  pallets: number;
  bultos: number;
  contenedores: number;
  chocolates: number;
}

function todayISO(): string {
  // Un solo "hoy" para toda la app: el día del CD (America/Santiago). Ver lib/fechaChile.ts.
  return fechaChile();
}

/**
 * Write counts for today to Supabase (upsert) and drop stale rows. Fire-and-forget.
 *
 * [P5] `conocidas` = códigos que ESTE cliente tiene en pantalla (con o sin carga). El borrado de
 * filas obsoletas se limita a ese universo. Antes se borraba TODO lo que no estuviera en `counts`,
 * así que un usuario recién entrado —cuyo estado todavía es parcial— borraba de `despacho_sesion`
 * las tiendas cargadas por sus compañeros, y el Enrutador/Manual las perdía. Sin `conocidas` no se
 * borra nada (solo se hace upsert): más vale una fila fantasma que perder carga ajena.
 */
export async function pushCounts(
  fuente: FuenteSesion,
  counts: CountMap,
  conocidas?: string[],
  /** Día al que pertenece la carga. Por defecto hoy. Congelados necesita poder registrar un día
   *  anterior: se arma el viernes y se rutea el fin de semana (ver CongeladosPage). */
  fechaCarga?: string,
): Promise<void> {
  // De a una y en orden: ahora cada publicación primero lee, y dos superpuestas podrían terminar
  // con la más vieja escribiendo al final.
  const turno = cola.then(() => publicarConteos(fuente, counts, conocidas, fechaCarga));
  // Con tope: una petición colgada por mala señal no puede dejar a las siguientes sin salir.
  cola = Promise.race([turno.catch(() => {}), new Promise<void>(r => setTimeout(r, TOPE_TURNO_MS))]);
  return turno;
}

type FuenteSesion = 'regiones' | 'santiago' | 'congelados-regiones' | 'congelados-santiago';
const TOPE_TURNO_MS = 10_000;
let cola: Promise<void> = Promise.resolve();

/**
 * Lo que la tabla tiene hoy de esta fuente, o `null` si no se pudo leer (ahí se escribe todo, como
 * antes). Leer primero sale mucho más barato que reescribir: esta lectura pesa 2-4 KB, y cada fila
 * reescrita con lo mismo se la manda Realtime a cada Enrutador abierto. Ver `filasQueCambiaron.ts`.
 */
async function filasGuardadas(fuente: FuenteSesion, fecha: string): Promise<Partial<SesionRow>[] | null> {
  try {
    const { data, error } = await supabase
      .from('despacho_sesion')
      .select('tienda_cod,pallets,bultos,contenedores,chocolates')
      .eq('fecha', fecha)
      .eq('fuente', fuente);
    return error ? null : (data ?? []) as Partial<SesionRow>[];
  } catch { return null; }
}

async function publicarConteos(
  fuente: FuenteSesion, counts: CountMap, conocidas?: string[], fechaCarga?: string,
): Promise<void> {
  const entries = Object.entries(counts);
  // Sin tiendas cargadas → no tocar nada. Evita borrar la data del día durante el arranque,
  // cuando dispatchData aún no se hidrató (guarda anti-wipe).
  if (entries.length === 0) return;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;

  const fecha = fechaCarga ?? todayISO();
  const rows = entries.map(([cod, vals]) => ({
    fecha,
    fuente,
    tienda_cod:   cod,
    pallets:      vals.p,
    bultos:       vals.b,
    contenedores: vals.c,
    chocolates:   vals.ch,
    updated_at:   new Date().toISOString(),
  }));

  const guardadas = await filasGuardadas(fuente, fecha);
  const cambiaron = guardadas
    ? filasQueCambiaron(rows, guardadas, 'tienda_cod', ['pallets', 'bultos', 'contenedores', 'chocolates'])
    : rows;
  if (cambiaron.length) {
    await supabase.from('despacho_sesion').upsert(cambiaron, {
      onConflict: 'fecha,fuente,tienda_cod',
    });
  }

  // Mantener despacho_sesion en sync con la pantalla: borrar las filas de HOY de esta fuente
  // cuyas tiendas ya NO tienen carga (se quitaron o vaciaron). Sin esto, una tienda cargada y
  // luego retirada quedaba como "fantasma" en el Manual/Enrutador (upsert nunca borra).
  // El borrado se limita a las tiendas que ESTE cliente conoce (ver `conocidas` arriba).
  if (!conocidas?.length) return;
  const conCarga = new Set(entries.map(([cod]) => cod));
  const enLaTabla = guardadas && new Set(guardadas.map(f => f.tienda_cod));
  const vaciadas = [...new Set(conocidas)]
    .filter(cod => cod && !conCarga.has(cod) && (!enLaTabla || enLaTabla.has(cod)));
  if (!vaciadas.length) return;

  // [Instrumentación, 15/10] Acá está la sospecha de «aparecen y desaparecen palets y bultos» en
  // el Enrutador. `conocidas` son TODAS las tiendas que este equipo tiene en pantalla, y una
  // tienda sin unidades no entra en `counts`: entonces este equipo borra su fila aunque OTRO
  // equipo la acabe de escribir con carga. Al siguiente push del otro, reaparece.
  //
  // No se cambia la conducta todavía: el borrado existe por un motivo real (una tienda retirada
  // quedaba como fantasma). Primero hay que saber si esto pasa y cuánto. Ver `actividad.ts`.
  logActividad({
    accion: 'conteo_borrado',
    fuente: fuente.includes('regiones') ? 'nacional' : 'rmcosta',
    fecha,
    tiendas: vaciadas.length,
    label: vaciadas.slice(0, 8).join(', '),
  });
  try {
    await supabase.from('despacho_sesion')
      .delete()
      .eq('fecha', fecha)
      .eq('fuente', fuente)
      .in('tienda_cod', vaciadas);
  } catch { /* fire-and-forget: un fallo al limpiar no debe romper el guardado */ }
}

/** Fetch all counts for a given date. */
export async function fetchCounts(fecha: string): Promise<SesionRow[]> {
  const { data } = await supabase
    .from('despacho_sesion')
    .select('fecha,fuente,tienda_cod,pallets,bultos,contenedores,chocolates')
    .eq('fecha', fecha);
  return (data ?? []) as SesionRow[];
}

/**
 * Subscribe to INSERT/UPDATE on despacho_sesion for a given date.
 * Returns a cleanup function to unsubscribe.
 */
export function subscribeToSesion(
  fecha: string,
  onRow: (row: SesionRow) => void,
): () => void {
  const channel = supabase
    .channel(`despacho-sesion-${fecha}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'despacho_sesion', filter: `fecha=eq.${fecha}` },
      (payload) => onRow(payload.new as SesionRow),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'despacho_sesion', filter: `fecha=eq.${fecha}` },
      (payload) => onRow(payload.new as SesionRow),
    )
    .subscribe();

  return () => { supabase.removeChannel(channel); };
}
