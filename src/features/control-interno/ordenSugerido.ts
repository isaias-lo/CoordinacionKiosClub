// El orden sugerido de un día del Calendario de Abastecimiento, a partir del historial de despachos.
// PURO: recibe las salidas y la lista del día, devuelve grupos y orden. Lo usa Config. tiendas.
//
// ── QUÉ RESUELVE ──────────────────────────────────────────────────────────────────────────────
//
// El coordinador ordena cada día del calendario a mano, y ese orden manda en el picking y en la
// carga. En «CONTROL DESPACHO» está, desde junio de 2026, qué tiendas salieron en qué camión y en qué
// vuelta: las que suelen ir juntas conviene armarlas juntas. Medido el 27/12/2026 sobre 26 semanas,
// un viaje lleva típicamente 3 tiendas, y FLO y PEÑ van en el mismo camión el 94 % de las veces que
// salen el mismo día, pero el camión cambia (TDCV15 12 veces, PTFZ21 6, RGZJ70 1): lo que se repite
// es el GRUPO, no la patente. Por eso acá se agrupa por viaje compartido y la patente solo se informa.
//
// ── CÓMO ──────────────────────────────────────────────────────────────────────────────────────
//
// 1. Cada tienda del día D se mide en SU día de salida: el mismo D o el siguiente día con despacho.
//    Algunas salen al día siguiente de su día del calendario —CFL está el lunes y en seis meses salió
//    2 lunes y 24 martes—: medirla solo el lunes la dejaría sin historia.
// 2. Dos tiendas van «juntas» una semana si ese día comparten viaje: misma patente y misma vuelta.
//    Cuenta la parte de las semanas en que salen las dos. Con menos de `minimo` semanas en común no
//    se opina: la pareja no tiene historia suficiente.
// 3. Grupos por enlace PROMEDIO: dos grupos se juntan si sus tiendas van juntas, en promedio, al
//    menos `umbral` de las veces, y solo si todos los pares tienen historia. Con el par más fuerte en
//    vez del promedio, A–B y B–C armarían un grupo con A y C, que nunca coinciden.
// 4. El orden de cada zona (Regiones, Costa, RM): primero los grupos —los que salen el mismo día
//    antes que los del día siguiente; a igualdad, más 1.ª vuelta y más juntas antes—, después las que
//    rotan de camión y al final las que no tienen historia ese día, en el orden en que estaban.
//
// Nada de esto cambia el calendario: la pantalla muestra la sugerencia y la persona decide.

export type ZonaCalendario = 'fal' | 'costa' | 'rm';
export const ZONAS_CALENDARIO: readonly ZonaCalendario[] = ['fal', 'costa', 'rm'];

/** Una fila de «CONTROL DESPACHO»: el día, la tienda y las patentes de sus dos vueltas. */
export interface SalidaDespacho {
  /** YYYY-MM-DD. */
  fecha: string;
  /** Código canónico («34SMB», no «SMB»). */
  cod: string;
  /** Patente de la 1.ª vuelta, '' si no hay. */
  v1: string;
  /** Patente de la 2.ª vuelta, '' si no hay. */
  v2: string;
}

export type ListaDelDia = Readonly<Record<ZonaCalendario, readonly string[]>>;

export interface OpcionesSugerencia {
  /** El día (YYYY-MM-DD) hasta el que se mira la historia, sin incluirlo: hoy. */
  hasta: string;
  /** Cuántas semanas hacia atrás. */
  semanas?: number;
  /** Desde qué parte de las semanas juntas dos grupos se juntan. */
  umbral?: number;
  /** Semanas en común mínimas para opinar de una pareja, y salidas mínimas para tener historia. */
  minimo?: number;
}

export const SEMANAS_SUGERENCIA = 26;
export const UMBRAL_SUGERENCIA = 0.5;
export const MINIMO_SUGERENCIA = 3;

/** Un grupo que suele salir junto, una tienda que rota de camión o una sin historia ese día. */
export type TipoGrupo = 'juntas' | 'rotan' | 'sinHistorial';

export interface GrupoSugerido {
  tiendas: string[];
  tipo: TipoGrupo;
  /** Parte de las semanas en que van juntas (0 a 1). Null en una tienda sola. */
  juntas: number | null;
  /** 0: sale el mismo día del calendario. 1: al día siguiente. */
  salida: 0 | 1;
  /** Parte de sus salidas en 1.ª vuelta (0 a 1). Null sin historia. */
  primeraVuelta: number | null;
  /** Las patentes que más las llevaron, de más a menos (hasta 2). */
  camiones: string[];
  /** Semanas con salida de la tienda del grupo que más salió. */
  salidas: number;
}

export interface SugerenciaDia {
  desde: string;
  hasta: string;
  semanas: number;
  /** Cuántos de esos días de la semana hubo despacho en la ventana. */
  dias: number;
  grupos: Record<ZonaCalendario, GrupoSugerido[]>;
  /** El orden sugerido de cada zona: las mismas tiendas de la lista, ni una más ni una menos. */
  orden: Record<ZonaCalendario, string[]>;
}

const DIAS_SEMANA = ['DO', 'LU', 'MA', 'MI', 'JU', 'VI', 'SA'];

/** La clave del calendario (LU, MA…) de una fecha YYYY-MM-DD, sin pasar por la zona horaria. */
export function diaDeSemana(fecha: string): string {
  const [y, m, d] = fecha.split('-').map(Number);
  return DIAS_SEMANA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? '';
}

function restarDias(fecha: string, n: number): string {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}

interface Medida {
  salida: 0 | 1;
  /** Fecha del día D → fecha en que salió esa semana. */
  semanas: Map<string, string>;
  primeraVuelta: number | null;
  camiones: string[];
}

/** El orden sugerido de un día. Ver la cabecera. */
export function sugerirOrdenDelDia(
  salidas: readonly SalidaDespacho[], dia: string, lista: ListaDelDia, op: OpcionesSugerencia,
): SugerenciaDia {
  const semanas = op.semanas ?? SEMANAS_SUGERENCIA;
  const umbral = op.umbral ?? UMBRAL_SUGERENCIA;
  const minimo = op.minimo ?? MINIMO_SUGERENCIA;
  const hasta = op.hasta;
  const desde = restarDias(hasta, semanas * 7);

  // fecha → tienda → viajes («PATENTE|vuelta»). Solo la ventana: deja fuera las fechas imposibles.
  const porFecha = new Map<string, Map<string, Set<string>>>();
  for (const s of salidas) {
    const cod = String(s.cod ?? '').trim().toUpperCase();
    if (!cod || !(s.fecha >= desde && s.fecha < hasta)) continue;
    let delDia = porFecha.get(s.fecha);
    if (!delDia) { delDia = new Map(); porFecha.set(s.fecha, delDia); }
    let viajes = delDia.get(cod);
    if (!viajes) { viajes = new Set(); delDia.set(cod, viajes); }
    if (s.v1) viajes.add(`${s.v1}|1`);
    if (s.v2) viajes.add(`${s.v2}|2`);
  }
  const fechas = [...porFecha.keys()].sort();
  const siguiente = new Map(fechas.map((f, i) => [f, fechas[i + 1] ?? null]));
  const fechasDelDia = fechas.filter(f => diaDeSemana(f) === dia);
  const salio = (f: string | null | undefined, c: string) => !!f && !!porFecha.get(f)?.has(c);

  const posicion = new Map<string, number>();
  for (const z of ZONAS_CALENDARIO) (lista[z] ?? []).forEach((c, i) => { if (!posicion.has(c)) posicion.set(c, i); });

  const medida = new Map<string, Medida>();
  for (const c of posicion.keys()) {
    const enElDia = fechasDelDia.filter(f => salio(f, c)).length;
    const alOtroDia = fechasDelDia.filter(f => salio(siguiente.get(f), c)).length;
    const salida: 0 | 1 = alOtroDia > enElDia ? 1 : 0;
    const sem = new Map<string, string>();
    for (const f of fechasDelDia) {
      const s = salida ? siguiente.get(f) ?? null : f;
      if (s && salio(s, c)) sem.set(f, s);
    }
    let enPrimera = 0;
    const porPatente = new Map<string, number>();
    for (const s of sem.values()) {
      const viajes = porFecha.get(s)?.get(c) ?? new Set<string>();
      if ([...viajes].some(v => v.endsWith('|1'))) enPrimera++;
      for (const v of viajes) { const p = v.split('|')[0]; porPatente.set(p, (porPatente.get(p) ?? 0) + 1); }
    }
    medida.set(c, {
      salida, semanas: sem,
      primeraVuelta: sem.size ? enPrimera / sem.size : null,
      camiones: [...porPatente].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 2).map(([p]) => p),
    });
  }

  /** De las semanas en que salen las dos en el mismo día, la parte en que comparten viaje. */
  function juntas(a: string, b: string): number | null {
    const A = medida.get(a), B = medida.get(b);
    if (!A || !B || A.salida !== B.salida) return null;
    let ambas = 0, compartido = 0;
    for (const [f, s] of A.semanas) {
      if (B.semanas.get(f) !== s) continue;
      ambas++;
      const va = porFecha.get(s)?.get(a), vb = porFecha.get(s)?.get(b);
      if (va && vb && [...va].some(v => vb.has(v))) compartido++;
    }
    return ambas >= minimo ? compartido / ambas : null;
  }

  const porVuelta = (x: number | null) => (x === null ? -1 : x);
  const grupos = {} as Record<ZonaCalendario, GrupoSugerido[]>;
  const orden = {} as Record<ZonaCalendario, string[]>;
  for (const z of ZONAS_CALENDARIO) {
    const tiendas = [...new Set(lista[z] ?? [])];
    let cl = tiendas.map(c => [c]);
    for (;;) {
      let mejor: { i: number; j: number; m: number } | null = null;
      for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) {
        const pares = cl[i].flatMap(a => cl[j].map(b => juntas(a, b)));
        if (pares.some(v => v === null)) continue;
        const m = (pares as number[]).reduce((s, v) => s + v, 0) / pares.length;
        if (m >= umbral && (!mejor || m > mejor.m)) mejor = { i, j, m };
      }
      if (!mejor) break;
      cl[mejor.i] = [...cl[mejor.i], ...cl[mejor.j]];
      cl = cl.filter((_, k) => k !== mejor!.j);
    }

    const armado = cl.map((t): GrupoSugerido => {
      const dentro = [...t].sort((a, b) =>
        porVuelta(medida.get(b)!.primeraVuelta) - porVuelta(medida.get(a)!.primeraVuelta)
        || medida.get(b)!.semanas.size - medida.get(a)!.semanas.size
        || (posicion.get(a) ?? 0) - (posicion.get(b) ?? 0));
      const pares = dentro.flatMap((a, i) => dentro.slice(i + 1).map(b => juntas(a, b))).filter((v): v is number => v !== null);
      const vueltas = dentro.map(c => medida.get(c)!.primeraVuelta).filter((v): v is number => v !== null);
      const porPatente = new Map<string, number>();
      for (const c of dentro) medida.get(c)!.camiones.forEach((p, k) => porPatente.set(p, (porPatente.get(p) ?? 0) + (2 - k)));
      const salidasMax = Math.max(...dentro.map(c => medida.get(c)!.semanas.size));
      return {
        tiendas: dentro,
        tipo: dentro.length > 1 ? 'juntas' : salidasMax >= minimo ? 'rotan' : 'sinHistorial',
        juntas: pares.length ? pares.reduce((s, v) => s + v, 0) / pares.length : null,
        salida: medida.get(dentro[0])!.salida,
        primeraVuelta: vueltas.length ? vueltas.reduce((s, v) => s + v, 0) / vueltas.length : null,
        camiones: [...porPatente].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 2).map(([p]) => p),
        salidas: salidasMax,
      };
    });

    const primera = (g: GrupoSugerido) => Math.min(...g.tiendas.map(c => posicion.get(c) ?? 0));
    const deTipo = (tipo: TipoGrupo) => armado.filter(g => g.tipo === tipo);
    const juntasOrdenadas = deTipo('juntas').sort((a, b) => a.salida - b.salida
      || porVuelta(b.primeraVuelta) - porVuelta(a.primeraVuelta)
      || (b.juntas ?? 0) - (a.juntas ?? 0) || b.tiendas.length - a.tiendas.length || primera(a) - primera(b));
    const rotanOrdenadas = deTipo('rotan').sort((a, b) => a.salida - b.salida
      || porVuelta(b.primeraVuelta) - porVuelta(a.primeraVuelta) || b.salidas - a.salidas || primera(a) - primera(b));
    const sinHistoria = deTipo('sinHistorial').sort((a, b) => primera(a) - primera(b));
    grupos[z] = [...juntasOrdenadas, ...rotanOrdenadas, ...sinHistoria];
    orden[z] = grupos[z].flatMap(g => g.tiendas);
  }

  return { desde, hasta, semanas, dias: fechasDelDia.length, grupos, orden };
}

/** Cuántas tiendas quedan en otro lugar si se aplica el orden sugerido. */
export function cuantasCambian(actual: readonly string[], sugerido: readonly string[]): number {
  return actual.reduce((n, c, i) => n + (sugerido[i] === c ? 0 : 1), 0);
}

/**
 * Las listas del día con el orden sugerido, para «Aplicar». Null si alguna zona ya no tiene las mismas
 * tiendas que cuando se pidió la sugerencia —alguien la editó con el panel abierto—: aplicar igual
 * sacaría o agregaría tiendas sin que nadie lo pidiera. El orden nunca cambia QUÉ tiendas van.
 */
export function aplicarOrdenSugerido(
  lista: Readonly<Partial<Record<ZonaCalendario, readonly string[]>>>, orden: Readonly<Record<ZonaCalendario, readonly string[]>>,
): Record<ZonaCalendario, string[]> | null {
  const out = {} as Record<ZonaCalendario, string[]>;
  for (const z of ZONAS_CALENDARIO) {
    const actual = [...(lista[z] ?? [])], nuevo = [...(orden[z] ?? [])];
    if (actual.length !== nuevo.length || [...actual].sort().join('|') !== [...nuevo].sort().join('|')) return null;
    out[z] = nuevo;
  }
  return out;
}
