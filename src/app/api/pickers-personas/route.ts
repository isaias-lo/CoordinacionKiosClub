import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { verifyActor } from '@/lib/apiAuth';
import { claveDeCuenta } from '@/features/picking/seguimiento/nombreDeCuenta';
import {
  AREAS_SIN_TABLA, claveDeNombre, elegibles, esDuenoDe, etiquetaRenombrada, palabraParaBuscar, patronDePalabra,
  validarPersonaNueva, validarRenombre, type PersonaPicking,
} from '@/features/picking/ajustes/personasPicking';
import { ordenarAreas, siguienteOrden, validarAreaNueva, type FilaArea } from '@/features/picking/ajustes/areasApoyo';
import { validarCambioDueno, type SeccionDueno } from '@/features/picking/ajustes/duenosPorSeccion';
import { fechaChile } from '@/lib/fechaChile';
import { FALTA_SQL_DUENOS, guardarCambioDueno, historialDuenos, sincronizarNombres } from './duenos';

// Ajustes › Pickers y apoyos: las personas sin cuenta propia (apoyos de otras áreas) y quién más usa
// cada cuenta además de su dueño. Las reglas viven en `ajustes/personasPicking.ts`, que también usa
// la pantalla: así lo que el navegador deja agregar es lo mismo que el servidor acepta.
//
// Las dos tablas tienen RLS sin políticas: solo se tocan desde acá, con la clave de servicio. Ver
// `sql/2026-12-02_pickers_y_apoyos.sql`.

const UNAUTH = () => NextResponse.json({ error: 'No autorizado' }, { status: 401 });

type Sb = ReturnType<typeof supabaseServer>;

/** Postgres responde 42P01 cuando la tabla no existe: el SQL todavía no se corrió. */
const TABLA_NO_EXISTE = '42P01';
const FALTA_SQL = { faltaSql: true, archivo: 'sql/2026-12-02_pickers_y_apoyos.sql' };

/** El SQL de las áreas (19/12/2026). Sin él la lista es la de siempre y no se pueden crear áreas. */
const FALTA_SQL_AREAS = 'Falta correr sql/2026-12-19_areas_apoyo.sql para crear o quitar áreas.';

/**
 * Las áreas de la base, en orden. Sin la tabla `areas_apoyo` —el SQL de las áreas todavía no se
 * corrió— son las de siempre y no se pueden crear: la regla vieja de la base rechazaría cualquier otra.
 */
async function areasActuales(sb: Sb): Promise<{ lista: string[]; filas: FilaArea[]; tabla: boolean; error?: string }> {
  const r = await sb.from('areas_apoyo').select('nombre, orden');
  if (r.error?.code === TABLA_NO_EXISTE) return { lista: [...AREAS_SIN_TABLA], filas: [], tabla: false };
  if (r.error) return { lista: [], filas: [], tabla: true, error: r.error.message };
  const filas = (r.data ?? []) as FilaArea[];
  return { lista: ordenarAreas(filas), filas, tabla: true };
}

export async function GET(request: NextRequest) {
  if (!await verifyActor(request)) return UNAUTH();
  const sb = supabaseServer();
  const personas = await sb.from('personas_picking')
    .select('id, nombre, clave, apoyo, area, activo').eq('activo', true).order('nombre');
  if (personas.error?.code === TABLA_NO_EXISTE) return NextResponse.json(FALTA_SQL);
  if (personas.error) return NextResponse.json({ error: personas.error.message }, { status: 500 });

  const vinculos = await sb.from('cuenta_personas').select('cuenta, persona, origen, ultimo_uso');
  if (vinculos.error?.code === TABLA_NO_EXISTE) return NextResponse.json(FALTA_SQL);
  if (vinculos.error) return NextResponse.json({ error: vinculos.error.message }, { status: 500 });

  const areas = await areasActuales(sb);
  if (areas.error) return NextResponse.json({ error: areas.error }, { status: 500 });

  // El dueño por sección (24/12/2026). Sin su tabla la pantalla queda como antes, sin elegir por
  // sección: no es un error. Un cambio con «vale desde» que empezó a regir hoy se lleva acá a
  // `picker_canonical_names`, que es lo que siguen leyendo la auditoría y la pantalla del teléfono:
  // esta lista se pide al abrir Picking, así que el primero que lo abre ese día lo deja al día.
  const duenos = await historialDuenos(sb);
  if (duenos.error) return NextResponse.json({ error: duenos.error }, { status: 500 });
  if (duenos.filas?.length) {
    const fallo = await sincronizarNombres(sb, duenos.filas, fechaChile(), 'Ajustes · vale desde');
    if (fallo) console.error('[pickers-personas] sincronizar dueños', fallo);
  }

  return NextResponse.json({
    personas: personas.data ?? [],
    areas: areas.lista,
    areasEditables: areas.tabla,
    duenos: duenos.filas ?? [],
    duenosEditables: duenos.filas !== null,
    vinculos: (vinculos.data ?? []).map(v => ({
      cuenta: v.cuenta, persona: v.persona, origen: v.origen, ultimoUso: v.ultimo_uso })),
  });
}

type Pedido =
  | { accion: 'agregar'; nombre: string; area?: string | null; cuenta?: string; apoyo?: boolean }
  | { accion: 'area'; id: number; area: string | null }
  | { accion: 'quitar'; id: number }
  | { accion: 'vincular'; cuenta: string; persona: string }
  | { accion: 'desvincular'; cuenta: string; persona: string }
  | { accion: 'usar'; cuenta: string; persona: string; dia: string }
  | { accion: 'renombrar'; id: number; nombre?: string; simular?: boolean }
  | { accion: 'crear_area'; nombre: string }
  | { accion: 'quitar_area'; nombre: string }
  | { accion: 'dueno'; cuenta: string; seccion: SeccionDueno; persona: string; desde: string };

/**
 * Las etiquetas ya anotadas con el nombre de esta persona —en las tarjetas de Picking y en los
 * pallets—, cada una con cuántas filas la llevan. Se buscan por la palabra más larga del nombre (con
 * o sin tildes) y después se quedan solo las que son de ella con el nombre COMPLETO: ver
 * `etiquetaRenombrada`. De las tarjetas, solo las de nombre (tipo P y P:<tanda>): las de «tienda
 * terminada» guardan al usuario de la app, no al picker.
 */
async function etiquetasDe(sb: Sb, clave: string): Promise<{
  tarjetas: Map<string, number>; pallets: Map<string, number>; primero: string | null; ultimo: string | null;
} | { error: string }> {
  const patron = patronDePalabra(palabraParaBuscar(clave));
  const tarjetas = new Map<string, number>();
  const pallets = new Map<string, number>();
  let primero: string | null = null;
  let ultimo: string | null = null;
  const sumar = (m: Map<string, number>, etiqueta: string | null, dia: string | null) => {
    if (!etiqueta || etiquetaRenombrada(etiqueta, clave, '-') === null) return;
    m.set(etiqueta, (m.get(etiqueta) ?? 0) + 1);
    const d = String(dia ?? '').slice(0, 10);
    if (d) {
      if (!primero || d < primero) primero = d;
      if (!ultimo || d > ultimo) ultimo = d;
    }
  };
  for (let desde = 0; ; desde += 1000) {
    const r = await sb.from('picking_session_state').select('picker_label, date')
      .filter('picker_label', 'imatch', patron).or('tipo.is.null,tipo.like.P*')
      .order('date').order('state_key').range(desde, desde + 999);
    if (r.error) return { error: r.error.message };
    for (const f of r.data ?? []) sumar(tarjetas, f.picker_label as string | null, f.date as string | null);
    if ((r.data ?? []).length < 1000) break;
  }
  for (let desde = 0; ; desde += 1000) {
    const r = await sb.from('picking_pallets').select('picker_label, date')
      .filter('picker_label', 'imatch', patron).order('id').range(desde, desde + 999);
    if (r.error) return { error: r.error.message };
    for (const f of r.data ?? []) sumar(pallets, f.picker_label as string | null, f.date as string | null);
    if ((r.data ?? []).length < 1000) break;
  }
  return { tarjetas, pallets, primero, ultimo };
}

const total = (m: Map<string, number>) => [...m.values()].reduce((t, n) => t + n, 0);

/**
 * Una acción por pedido, dicha en `accion` y no deducida de los campos: es la regla que dejó el
 * borrado accidental de «control interno» en `picker-canonical-names` (09/11/2026).
 */
export async function POST(request: NextRequest) {
  const actor = await verifyActor(request);
  if (!actor) return UNAUTH();
  const body = await request.json().catch(() => null) as Pedido | null;
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Pedido vacío' }, { status: 400 });
  const sb = supabaseServer();
  const ahora = new Date().toISOString();

  if (body.accion === 'agregar') {
    // Desde Ajustes se agregan apoyos; desde el selector de Picking, también alguien del equipo.
    const apoyo = body.apoyo ?? true;
    const area = apoyo ? body.area ?? null : null;
    if (area !== null) {
      const areas = await areasActuales(sb);
      if (areas.error) return NextResponse.json({ error: areas.error }, { status: 500 });
      if (!areas.lista.includes(area)) return NextResponse.json({ error: 'Área desconocida' }, { status: 400 });
    }
    // La misma validación que la pantalla, contra los dueños y las personas ACTIVAS.
    const [duenos, todas] = await Promise.all([
      sb.from('picker_canonical_names').select('key, display_name'),
      sb.from('personas_picking').select('id, nombre, clave, apoyo, area, activo'),
    ]);
    if (todas.error?.code === TABLA_NO_EXISTE) return NextResponse.json(FALTA_SQL, { status: 409 });
    if (duenos.error || todas.error) {
      return NextResponse.json({ error: (duenos.error ?? todas.error)?.message }, { status: 500 });
    }
    const mapa = Object.fromEntries((duenos.data ?? []).map(d => [d.key, d.display_name ?? '']));
    const filas = (todas.data ?? []) as PersonaPicking[];
    const v = validarPersonaNueva(body.nombre ?? '', elegibles(mapa, filas));
    if (!v.ok) return NextResponse.json({ error: v.motivo }, { status: 409 });

    // Alguien dado de baja que vuelve: se reactiva en vez de chocar con el UNIQUE de `clave`.
    const deBaja = filas.find(p => p.clave === v.clave && !p.activo);
    const guardado = deBaja
      ? await sb.from('personas_picking')
          .update({ nombre: v.nombre, apoyo, area, activo: true, updated_at: ahora })
          .eq('id', deBaja.id).select('id, nombre, clave, apoyo, area, activo').single()
      : await sb.from('personas_picking')
          .insert({ nombre: v.nombre, clave: v.clave, apoyo, area, creado_por: actor.name })
          .select('id, nombre, clave, apoyo, area, activo').single();
    if (guardado.error) return NextResponse.json({ error: guardado.error.message }, { status: 500 });

    if (body.cuenta?.trim()) {
      const { error } = await sb.from('cuenta_personas').upsert(
        { cuenta: claveDeCuenta(body.cuenta), persona: v.clave, origen: 'manual', creado_por: actor.name },
        { onConflict: 'cuenta,persona' });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, persona: guardado.data });
  }

  if (body.accion === 'area') {
    if (body.area !== null) {
      const areas = await areasActuales(sb);
      if (areas.error) return NextResponse.json({ error: areas.error }, { status: 500 });
      if (!areas.lista.includes(body.area)) return NextResponse.json({ error: 'Área desconocida' }, { status: 400 });
    }
    const { error } = await sb.from('personas_picking')
      .update({ area: body.area, updated_at: ahora }).eq('id', body.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.accion === 'crear_area') {
    // Mockup aprobado el 19/12/2026: el área se crea desde el selector, y una casi igual a otra no.
    const areas = await areasActuales(sb);
    if (areas.error) return NextResponse.json({ error: areas.error }, { status: 500 });
    if (!areas.tabla) return NextResponse.json({ error: FALTA_SQL_AREAS }, { status: 409 });
    const v = validarAreaNueva(body.nombre ?? '', areas.lista);
    if (!v.ok) return NextResponse.json({ error: v.motivo }, { status: 409 });
    const { error } = await sb.from('areas_apoyo')
      .insert({ nombre: v.nombre, orden: siguienteOrden(areas.filas), creado_por: actor.name });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, area: v.nombre });
  }

  if (body.accion === 'quitar_area') {
    // Solo vacía: un área con gente se queda, y hay que moverla antes. A los dados de baja que la
    // tenían se les deja sin área, que es lo que la base exige para borrarla.
    const areas = await areasActuales(sb);
    if (areas.error) return NextResponse.json({ error: areas.error }, { status: 500 });
    if (!areas.tabla) return NextResponse.json({ error: FALTA_SQL_AREAS }, { status: 409 });
    if (!areas.lista.includes(body.nombre)) return NextResponse.json({ error: 'Área desconocida' }, { status: 400 });
    const usan = await sb.from('personas_picking').select('id', { count: 'exact', head: true })
      .eq('area', body.nombre).eq('activo', true);
    if (usan.error) return NextResponse.json({ error: usan.error.message }, { status: 500 });
    if ((usan.count ?? 0) > 0) {
      return NextResponse.json({ error: `Tiene ${usan.count} persona(s): muévelas a otra área antes de quitarla.` }, { status: 409 });
    }
    const soltar = await sb.from('personas_picking').update({ area: null, updated_at: ahora })
      .eq('area', body.nombre).eq('activo', false);
    if (soltar.error) return NextResponse.json({ error: soltar.error.message }, { status: 500 });
    const { error } = await sb.from('areas_apoyo').delete().eq('nombre', body.nombre);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.accion === 'quitar') {
    // De baja y no borrada: si vuelve a ayudar, se reactiva con su misma clave. Sus vínculos sí se
    // borran, para que deje de aparecer como alguien que usa esas cuentas.
    const { data, error } = await sb.from('personas_picking')
      .update({ activo: false, updated_at: ahora }).eq('id', body.id).select('clave').single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const borrar = await sb.from('cuenta_personas').delete().eq('persona', data.clave);
    if (borrar.error) return NextResponse.json({ error: borrar.error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.accion === 'renombrar') {
    // Corregir el nombre de una persona sin cuenta (sección 13 del mockup, 17/12/2026). Con `simular`
    // solo cuenta cuánto de lo ya anotado lleva ese nombre: es lo que la pantalla avisa antes de guardar.
    const [duenos, todas] = await Promise.all([
      sb.from('picker_canonical_names').select('key, display_name'),
      sb.from('personas_picking').select('id, nombre, clave, apoyo, area, activo'),
    ]);
    if (todas.error?.code === TABLA_NO_EXISTE) return NextResponse.json(FALTA_SQL, { status: 409 });
    if (duenos.error || todas.error) {
      return NextResponse.json({ error: (duenos.error ?? todas.error)?.message }, { status: 500 });
    }
    const filas = (todas.data ?? []) as PersonaPicking[];
    const persona = filas.find(p => p.id === body.id && p.activo);
    if (!persona) return NextResponse.json({ error: 'Esa persona ya no está en la lista.' }, { status: 404 });

    const encontradas = await etiquetasDe(sb, persona.clave);
    if ('error' in encontradas) return NextResponse.json({ error: encontradas.error }, { status: 500 });
    if (body.simular) {
      return NextResponse.json({ ok: true, tarjetas: total(encontradas.tarjetas), pallets: total(encontradas.pallets),
                                 desde: encontradas.primero, hasta: encontradas.ultimo });
    }

    const mapa = Object.fromEntries((duenos.data ?? []).map(d => [d.key, d.display_name ?? '']));
    const v = validarRenombre(body.nombre ?? '', persona, elegibles(mapa, filas));
    if (!v.ok) return NextResponse.json({ error: v.motivo }, { status: 409 });

    // 1. Lo ya anotado, buscado por el nombre VIEJO. Va primero: si algo falla a la mitad, la persona
    //    sigue con su nombre de antes y volver a guardar retoma desde acá.
    let tarjetas = 0;
    for (const vieja of encontradas.tarjetas.keys()) {
      const u = await sb.from('picking_session_state')
        .update({ picker_label: etiquetaRenombrada(vieja, persona.clave, v.nombre) }, { count: 'exact' })
        .eq('picker_label', vieja).or('tipo.is.null,tipo.like.P*');
      if (u.error) return NextResponse.json({ error: u.error.message }, { status: 500 });
      tarjetas += u.count ?? 0;
    }
    let pallets = 0;
    for (const vieja of encontradas.pallets.keys()) {
      const u = await sb.from('picking_pallets')
        .update({ picker_label: etiquetaRenombrada(vieja, persona.clave, v.nombre) }, { count: 'exact' })
        .eq('picker_label', vieja);
      if (u.error) return NextResponse.json({ error: u.error.message }, { status: 500 });
      pallets += u.count ?? 0;
    }

    if (v.clave !== persona.clave) {
      // Alguien dado de baja con ese mismo nombre es un resto de una corrección anterior hecha
      // borrando y agregando: libera la clave, que es UNIQUE.
      const deBaja = filas.find(p => p.clave === v.clave && !p.activo);
      if (deBaja) {
        const d = await sb.from('personas_picking').delete().eq('id', deBaja.id);
        if (d.error) return NextResponse.json({ error: d.error.message }, { status: 500 });
      }
      // 2. Las cuentas que usa: el vínculo va por la clave.
      const c = await sb.from('cuenta_personas').update({ persona: v.clave }).eq('persona', persona.clave);
      if (c.error) return NextResponse.json({ error: c.error.message }, { status: 500 });
    }

    // 2b. Las secciones que arma (`cuenta_duenos`), que guardan el nombre como se muestra. Sin la
    //     tabla no hay nada que corregir.
    const hist = await historialDuenos(sb);
    if (hist.error) return NextResponse.json({ error: hist.error }, { status: 500 });
    if (hist.filas?.some(h => claveDeNombre(h.persona) === persona.clave)) {
      const nombresViejos = [...new Set(hist.filas.filter(h => claveDeNombre(h.persona) === persona.clave).map(h => h.persona))];
      for (const viejo of nombresViejos) {
        const u = await sb.from('cuenta_duenos').update({ persona: v.nombre }).eq('persona', viejo);
        if (u.error) return NextResponse.json({ error: u.error.message }, { status: 500 });
      }
    }

    // 3. La persona.
    const g = await sb.from('personas_picking')
      .update({ nombre: v.nombre, clave: v.clave, updated_at: ahora }).eq('id', persona.id)
      .select('id, nombre, clave, apoyo, area, activo').single();
    if (g.error) return NextResponse.json({ error: g.error.message }, { status: 500 });
    return NextResponse.json({ ok: true, persona: g.data, tarjetas, pallets });
  }

  if (body.accion === 'dueno') {
    // Quién arma una sección de una cuenta, desde un día (maqueta v3 del 23/12/2026). La persona se
    // ELIGE de la lista y se guarda con el nombre de la lista: ver `validarCambioDueno`.
    const [duenos, nombres, todas] = await Promise.all([
      historialDuenos(sb),
      sb.from('picker_canonical_names').select('key, display_name'),
      sb.from('personas_picking').select('id, nombre, clave, apoyo, area, activo'),
    ]);
    if (duenos.error) return NextResponse.json({ error: duenos.error }, { status: 500 });
    if (duenos.filas === null) return NextResponse.json({ error: FALTA_SQL_DUENOS }, { status: 409 });
    if (nombres.error || todas.error) {
      return NextResponse.json({ error: (nombres.error ?? todas.error)?.message }, { status: 500 });
    }
    const canonicos = Object.fromEntries((nombres.data ?? []).map(d => [String(d.key), String(d.display_name ?? '')]));
    const activas = ((todas.data ?? []) as PersonaPicking[]).filter(p => p.activo);
    const hoy = fechaChile();
    const v = validarCambioDueno(body, { hoy, cuentas: Object.keys(canonicos), lista: elegibles(canonicos, activas) });
    if (!v.ok) return NextResponse.json({ error: v.motivo }, { status: 409 });

    const fallo = await guardarCambioDueno(sb, duenos.filas, canonicos, v, actor.name);
    if (fallo) return NextResponse.json({ error: fallo }, { status: fallo === FALTA_SQL_DUENOS ? 409 : 500 });

    // Si ya rige, el dueño de siempre se pone al día ahora y no recién al próximo GET.
    if (v.desde <= hoy) {
      const despues = await historialDuenos(sb);
      if (despues.filas) {
        const e = await sincronizarNombres(sb, despues.filas, hoy, actor.name);
        if (e) return NextResponse.json({ error: e }, { status: 500 });
      }
    }
    return NextResponse.json({ ok: true });
  }

  if (body.accion === 'vincular' || body.accion === 'desvincular') {
    const cuenta = claveDeCuenta(body.cuenta ?? '');
    const persona = claveDeNombre(body.persona ?? '');
    if (!cuenta || !persona) return NextResponse.json({ error: 'Falta la cuenta o la persona' }, { status: 400 });
    const { error } = body.accion === 'vincular'
      ? await sb.from('cuenta_personas').upsert(
          { cuenta, persona, origen: 'manual', creado_por: actor.name }, { onConflict: 'cuenta,persona' })
      : await sb.from('cuenta_personas').delete().eq('cuenta', cuenta).eq('persona', persona);
    if (error?.code === TABLA_NO_EXISTE) return NextResponse.json(FALTA_SQL, { status: 409 });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.accion === 'usar') {
    // Se eligió a esta persona para esta cuenta en Picking: el sistema lo recuerda, para ofrecerla
    // arriba la próxima vez. Al dueño no hace falta recordarlo. Un vínculo puesto a mano en Ajustes
    // sigue siendo 'manual': solo se le actualiza el último día.
    const cuenta = claveDeCuenta(body.cuenta ?? '');
    const persona = claveDeNombre(body.persona ?? '');
    const dia = /^\d{4}-\d{2}-\d{2}$/.test(body.dia ?? '') ? body.dia : null;
    if (!cuenta || !persona || !dia) return NextResponse.json({ error: 'Falta la cuenta, la persona o el día' }, { status: 400 });
    const duenos = await sb.from('picker_canonical_names').select('key, display_name');
    if (duenos.error) return NextResponse.json({ error: duenos.error.message }, { status: 500 });
    const mapa = Object.fromEntries((duenos.data ?? []).map(d => [d.key, d.display_name ?? '']));
    if (esDuenoDe(cuenta, persona, elegibles(mapa, []))) return NextResponse.json({ ok: true, aprendido: false });

    const previo = await sb.from('cuenta_personas').select('ultimo_uso')
      .eq('cuenta', cuenta).eq('persona', persona).maybeSingle();
    if (previo.error?.code === TABLA_NO_EXISTE) return NextResponse.json(FALTA_SQL, { status: 409 });
    if (previo.error) return NextResponse.json({ error: previo.error.message }, { status: 500 });
    const { error } = previo.data
      ? (previo.data.ultimo_uso && previo.data.ultimo_uso >= dia
          ? { error: null }
          : await sb.from('cuenta_personas').update({ ultimo_uso: dia }).eq('cuenta', cuenta).eq('persona', persona))
      : await sb.from('cuenta_personas').insert(
          { cuenta, persona, origen: 'aprendido', ultimo_uso: dia, creado_por: actor.name });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, aprendido: !previo.data });
  }

  return NextResponse.json({ error: 'Acción desconocida' }, { status: 400 });
}
