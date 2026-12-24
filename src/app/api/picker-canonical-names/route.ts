import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { verifyAuth } from '@/lib/apiAuth';
import { fechaChile } from '@/lib/fechaChile';
import { claveDeCuenta } from '@/features/picking/seguimiento/nombreDeCuenta';
import { cambioDeLaPantallaDeSiempre } from '@/features/picking/ajustes/duenosPorSeccion';
import { nombreOlasDePersona } from '@/features/picking/ajustes/nombresDePicker';
import { guardarCambioDueno, historialDuenos } from '../pickers-personas/duenos';

const UNAUTH = () => NextResponse.json({ error: 'No autorizado' }, { status: 401 });

export async function GET(request: NextRequest) {
  if (!await verifyAuth(request)) return UNAUTH();
  const { data, error } = await supabaseServer()
    .from('picker_canonical_names')
    .select('key, display_name, nombre_olas, updated_by_name, updated_at')
    .order('key');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

/**
 * Guardar el nombre de una pistola, o quitarla de la lista. **Son dos cosas distintas.**
 *
 * Antes se deducían del nombre: vacío = borrar la fila. Pero la pantalla ofrece las dos por
 * separado y confirma cada una con su propio texto —«→ (sin nombre)» contra «¿Eliminar…?
 * Desaparece para todos»—, así que borrarle el nombre a una pistola la eliminaba entera. Pasó el
 * 09/11/2026 con «control interno» y «Sofia Sanchez».
 *
 * Ahora la intención viene en `accion` y no se adivina. Sin `accion` se asume `'nombre'`: una
 * pestaña vieja que todavía mande el formato anterior deja de borrar nada, que es el lado seguro.
 */
export async function POST(request: NextRequest) {
  if (!await verifyAuth(request)) return UNAUTH();
  const body = await request.json() as {
    key: string; display_name: string; updated_by_name?: string;
    accion?: 'nombre' | 'quitar' | 'olas' | 'auditoria';
  };
  const sb = supabaseServer();

  const newName = body.display_name?.trim() ?? '';
  const byName  = body.updated_by_name?.trim() ?? '';

  // `olas` escribe el nombre con el que la planilla del bono busca a la persona, y SOLO ese: no
  // toca `display_name`. Hasta el 19/11/2026 esta columna solo se podía cargar por SQL, así que
  // un picker agregado desde Configuración nunca quedaba registrado en la hoja — se veía
  // completo en la aplicación y sus filas salían en blanco. Ver `ajustes/nombresDePicker.ts`.
  if (body.accion === 'olas') {
    const { error } = await sb
      .from('picker_canonical_names')
      .update({ nombre_olas: newName || null, updated_by_name: byName,
                updated_at: new Date().toISOString() })
      .eq('key', body.key);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  // `auditoria` es lo mismo para la planilla «Auditorias_KIOSCLUB»: el nombre de esa persona en
  // sus listas (Operarios A y B), cuando difiere del nuestro. Ver `planilla/registroAuditoria.ts`.
  if (body.accion === 'auditoria') {
    const { error } = await sb
      .from('picker_canonical_names')
      .update({ nombre_auditoria: newName || null, updated_by_name: byName,
                updated_at: new Date().toISOString() })
      .eq('key', body.key);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.accion === 'quitar') {
    const { error } = await sb.from('picker_canonical_names').delete().eq('key', body.key);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  // `nombre_olas` es el nombre TAL COMO lo escribe la planilla del bono, y es de la PERSONA, no
  // de la pistola. Si la pistola cambia de manos, el de antes no puede sobrevivir al cambio:
  // escribiría el nombre del que se fue sobre el trabajo del que llegó, y eso no da error —el
  // XLOOKUP encuentra el nombre, el SUMIFS no, y el bono queda en cero sin que nadie se entere.
  // Sin `nombre_olas` el registro de olas SALTA esa fila y lo dice, que es lo correcto.
  const { data: todas } = await sb
    .from('picker_canonical_names').select('key, display_name, nombre_olas, nombre_auditoria');
  const previo = (todas ?? []).find(f => f.key === body.key);
  const cambioDePersona = (previo?.display_name ?? '') !== newName;

  const fila: Record<string, unknown> = {
    key: body.key, display_name: newName, updated_by_name: byName,
    updated_at: new Date().toISOString(),
  };
  // `nombre_auditoria` también es de la persona: mismo razonamiento, y en esa planilla además
  // decide el bono de auditores.
  // Desde el 24/12/2026 la cuenta hereda los de la persona que LLEGA, si ya los tiene en otra de sus
  // cuentas: son el mismo texto que el bono ya cruza. Los del que se fue nunca. Ver
  // `ajustes/nombresDePicker.ts`.
  if (cambioDePersona) {
    const otras = (todas ?? []).filter(f => f.key !== body.key);
    fila.nombre_olas = nombreOlasDePersona(otras, newName);
    fila.nombre_auditoria = nombreOlasDePersona(otras.map(f => ({ display_name: f.display_name, nombre_olas: f.nombre_auditoria })), newName);
  }

  const { error } = await sb
    .from('picker_canonical_names')
    .upsert(fila, { onConflict: 'key' });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Una cuenta configurada por sección (`cuenta_duenos`) se rige por su historial y no por este
  // nombre. Esta pantalla conoce UN dueño por cuenta, así que el cambio vale para las dos secciones
  // desde hoy: si no, se aceptaba y no se aplicaba. Una cuenta sin configurar sigue como siempre.
  if (cambioDePersona) {
    const hist = await historialDuenos(sb);
    if (hist.filas?.some(h => claveDeCuenta(h.cuenta) === claveDeCuenta(body.key))) {
      for (const c of cambioDeLaPantallaDeSiempre(body.key, newName, fechaChile())) {
        const fallo = await guardarCambioDueno(sb, hist.filas, {}, c, byName || 'Configuración');
        if (fallo) return NextResponse.json({ error: fallo }, { status: 500 });
      }
    }
  }

  // Audit logging handled atomically by Postgres trigger trg_picker_name_change
  return NextResponse.json({ ok: true });
}
