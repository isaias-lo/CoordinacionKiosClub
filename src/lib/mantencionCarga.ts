import type { SupabaseClient } from '@supabase/supabase-js';
import { fechaChile } from '@/lib/fechaChile';
import { BUCKET_MANT, SEGUNDOS_URL_FIRMADA, enTandas, todasLasFilas } from '@/lib/mantencionServer';
import { leerFotos, rutaFoto } from '@/features/mantencion/utils/fotos';
import {
  COLUMNAS_PIEZA, comentarioDeFila, piezaDeFila, type FilaComentario, type FilaPieza,
} from '@/features/mantencion/utils/filas';
import type { ComentarioMant, FotoMant, PiezaMant } from '@/features/mantencion/tipos';

// Lo que cargan y suben varias rutas de Mantención: las solicitudes (Fase 1) y las rutas de los
// técnicos (Fase 2). Salió de `api/mantencion/solicitudes/route.ts` sin cambios, para que las dos
// lean las fotos, piezas y comentarios del mismo modo.

/** Las fotos de cada solicitud, con su URL firmada. */
export async function fotosDe(sb: SupabaseClient, ids: string[]): Promise<Map<string, FotoMant[]>> {
  const out = new Map<string, FotoMant[]>();
  for (const tanda of enTandas(ids)) {
    const filas = await todasLasFilas<{ id: number; solicitud_id: string; tipo: string; ruta: string }>(
      (desde, hasta) => sb.from('mant_fotos').select('id, solicitud_id, tipo, ruta')
        .in('solicitud_id', tanda).order('id').range(desde, hasta),
    );
    if (filas.length === 0) continue;
    const { data: firmadas, error } = await sb.storage.from(BUCKET_MANT)
      .createSignedUrls(filas.map(f => f.ruta), SEGUNDOS_URL_FIRMADA);
    if (error) console.error('[mantencion] firmar fotos:', error.message);
    const url = new Map((firmadas ?? []).map(x => [x.path, x.error ? null : x.signedUrl]));
    for (const f of filas) {
      const lista = out.get(f.solicitud_id) ?? [];
      lista.push({ id: f.id, tipo: f.tipo === 'despues' ? 'despues' : 'antes', url: url.get(f.ruta) ?? null });
      out.set(f.solicitud_id, lista);
    }
  }
  return out;
}

export async function piezasDe(sb: SupabaseClient, ids: string[]): Promise<Map<string, PiezaMant[]>> {
  const out = new Map<string, PiezaMant[]>();
  for (const tanda of enTandas(ids)) {
    const filas = await todasLasFilas<FilaPieza>(
      (desde, hasta) => sb.from('mant_piezas').select(COLUMNAS_PIEZA)
        .in('solicitud_id', tanda).order('id').range(desde, hasta),
    );
    for (const f of filas) {
      const lista = out.get(f.solicitud_id) ?? [];
      lista.push(piezaDeFila(f));
      out.set(f.solicitud_id, lista);
    }
  }
  return out;
}

export async function comentariosDe(sb: SupabaseClient, ids: string[]): Promise<Map<string, ComentarioMant[]>> {
  const out = new Map<string, ComentarioMant[]>();
  for (const tanda of enTandas(ids)) {
    const filas = await todasLasFilas<FilaComentario>(
      (desde, hasta) => sb.from('mant_comentarios')
        .select('id, solicitud_id, tipo, texto, autor_nombre, created_at')
        .in('solicitud_id', tanda).order('created_at').range(desde, hasta),
    );
    for (const f of filas) {
      const c = comentarioDeFila(f);
      if (!c) continue;
      const lista = out.get(c.solicitudId) ?? [];
      lista.push(c);
      out.set(c.solicitudId, lista);
    }
  }
  return out;
}

/**
 * Cuándo la tienda corrigió cada solicitud por última vez. Sale de la bitácora y no de una columna:
 * corregir ya deja ahí el texto anterior (ver `utils/pedidoTienda.ts`), y el evento trae la hora.
 */
export async function editadasDe(sb: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const tanda of enTandas(ids)) {
    const filas = await todasLasFilas<{ solicitud_id: string; created_at: string }>(
      (desde, hasta) => sb.from('mant_eventos').select('solicitud_id, created_at')
        .eq('campo', 'descripcion').in('solicitud_id', tanda).order('id').range(desde, hasta),
    );
    for (const f of filas) {
      const ya = out.get(f.solicitud_id);
      if (!ya || f.created_at > ya) out.set(f.solicitud_id, f.created_at);
    }
  }
  return out;
}

export type FotosLeidas = Extract<ReturnType<typeof leerFotos>, { ok: true }>['fotos'];

export async function subirFotos(
  sb: SupabaseClient,
  sol: { id: string; codigo: string },
  fotos: FotosLeidas,
): Promise<{ ok: true; rutas: string[] } | { ok: false }> {
  const fecha = fechaChile();
  const rutas: string[] = [];
  for (const f of fotos) {
    const ruta = rutaFoto({
      fecha, codigoTienda: sol.codigo, solicitudId: sol.id, nombre: crypto.randomUUID(), extension: f.extension,
    });
    const { error } = await sb.storage.from(BUCKET_MANT)
      .upload(ruta, Buffer.from(f.base64, 'base64'), { contentType: f.mime, upsert: false });
    if (error) {
      console.error('[mantencion] subir foto', ruta, error.message);
      if (rutas.length) await sb.storage.from(BUCKET_MANT).remove(rutas);
      return { ok: false };
    }
    rutas.push(ruta);
  }
  return { ok: true, rutas };
}
