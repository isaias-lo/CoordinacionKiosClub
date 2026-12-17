// Qué se escribe en la planilla del bono. Puro y testeable: recibe lo que ya calculó
// `rankingBono.ts` y devuelve las pestañas como filas. Quién escribe es `lib/rankingBonoSheet.ts`.
//
// ── PARA QUÉ ES ────────────────────────────────────────────────────────────────────────────────
//
// Pedido de Isaias (17 dic 2026): la jefatura ajusta los bonos desde una planilla, así que tiene
// que estar el DETALLE (cada registro, filtrable) y los resúmenes que salen de él, con foco en el
// peso y las cantidades. Por eso:
//
//   · «Registros» lleva TODO, también lo de quien no participa y lo que no sumó, con una columna
//     que dice por qué. Si un número del resumen se discute, se tiene que poder rastrear acá.
//   · Los resúmenes (diario, semanal, mensual) cuentan SOLO a quienes participan: Isaias y su
//     jefa a veces pesan y lo suyo no debe contar.
//   · Cada pestaña se reescribe entera en cada copia. Nada se acumula a mano, así que la planilla
//     siempre dice lo mismo que la pantalla.
//
// Las fechas van como texto ISO (`2026-12-10`) y la planilla las toma como fecha; los números van
// como número para que se puedan sumar, filtrar y graficar.

import type { ClaseBono, MotivoRegistro, RegistroBono, UnidadBono } from './rankingBono';
import { lunesDe } from './rankingBono';
import { nombreContenido } from '@/features/despacho/shared/contenidoCarga';
import { fmtHoraChile } from '@/lib/fechaChile';

export type Celda = string | number | null;

export interface PestanaBono {
  titulo: string;
  encabezados: string[];
  filas: Celda[][];
  /** Índices de columnas con fecha (se les da formato de fecha). */
  columnasFecha: number[];
  /** Índices de columnas con un mes `AAAA-MM` (la planilla lo toma como fecha: se muestra como mes). */
  columnasMes?: number[];
}

const CLASE: Record<ClaseBono, string> = { pallet: 'Pallet', bulto: 'Bulto hogar', chocolate: 'Chocolate', web: 'Web / retiro' };
const ESTADO: Record<MotivoRegistro, string> = {
  cuenta: 'Suma', repetido: 'Repetido', sin_peso: 'Sin peso', eliminado: 'Eliminado', no_aplica: 'No aplica',
};
const DETALLE: Record<MotivoRegistro, string> = {
  cuenta: '',
  repetido: 'La unidad ya la había registrado alguien antes',
  sin_peso: 'Guardado sin peso (pallet web o sin pesar)',
  eliminado: 'La unidad se eliminó después',
  no_aplica: 'Contenedor, adquisición o sin unidad de Picking',
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Mes como `2026-12`. */
const mesDe = (dia: string) => dia.slice(0, 7);

function tipoDeRegistro(r: RegistroBono): string {
  if (r.accion === 'unificar') return 'Unión';
  if (r.accion === 'sumar') return 'Suma a pallet';
  return r.clase ? CLASE[r.clase] : 'Otro';
}

/** Pestaña «Registros»: una fila por guardado, unión o suma. La más reciente arriba. */
export function pestanaRegistros(registros: RegistroBono[], participantes: Set<string> | null): PestanaBono {
  const encabezados = [
    'Fecha', 'Hora', 'Semana (lunes)', 'Mes', 'Asistente', 'Participa del bono', 'Cuenta para el bono',
    'Estado', 'Por qué', 'Tipo', 'Ítem', 'Contenido', 'Peso (kg)', 'Tienda', 'Nombre tienda', 'Bodega',
    'Unidad (slot)', 'ID registro',
  ];
  const filas = [...registros].reverse().map((r): Celda[] => {
    const participa = participantes ? !!(r.actorId && participantes.has(r.actorId)) : true;
    const cuenta = r.motivo === 'cuenta' && participa;
    const porQue = r.motivo
      ? (r.motivo === 'repetido' && r.primero ? `Ya lo había registrado ${r.primero}` : DETALLE[r.motivo])
      : 'Se registra, no suma: la unidad ya contó al pesarse';
    const item = r.accion !== 'registrar_item' && r.sourceLabel ? `${r.sourceLabel} → ${r.label ?? '?'}` : (r.label ?? '');
    return [
      r.dia, fmtHoraChile(r.createdAt), lunesDe(r.dia), mesDe(r.dia), r.actorName,
      participa ? 'Sí' : 'No', cuenta ? 'Sí' : 'No',
      r.motivo ? ESTADO[r.motivo] : 'Solo registro', porQue,
      tipoDeRegistro(r), item, r.contenido ? nombreContenido(r.contenido) : '',
      r.peso ?? null, r.tiendaCod ?? '', r.tiendaNombre ?? '', r.fuente === 'nacional' ? 'Nacional' : 'RM/Costa',
      r.slotId, r.id,
    ];
  });
  return { titulo: 'Registros', encabezados, filas, columnasFecha: [0, 2], columnasMes: [3] };
}

// ── Agregados ──────────────────────────────────────────────────────────────────────────────────

interface Acumulado {
  clave: string;
  actorId: string;
  nombre: string;
  pallets: number; kgPallets: number;
  bultos: number; chocolates: number; web: number; kgBultos: number;
  dias: Set<string>;
  porDia: Map<string, { kg: number; pallets: number }>;
  primera: string | null; ultima: string | null;
  uniones: number; sumas: number; repetidos: number;
}

function nuevo(clave: string, actorId: string, nombre: string): Acumulado {
  return {
    clave, actorId, nombre, pallets: 0, kgPallets: 0, bultos: 0, chocolates: 0, web: 0, kgBultos: 0,
    dias: new Set(), porDia: new Map(), primera: null, ultima: null, uniones: 0, sumas: 0, repetidos: 0,
  };
}

/**
 * Suma por (período, persona). `periodo` convierte un día en la clave del período: el mismo día,
 * su lunes o su mes. Solo participantes; sin lista, todos.
 */
function acumular(
  unidades: UnidadBono[], registros: RegistroBono[], participantes: Set<string> | null,
  periodo: (dia: string) => string,
): Map<string, Acumulado> {
  const out = new Map<string, Acumulado>();
  const de = (per: string, actorId: string, nombre: string) => {
    const k = `${per}\u0000${actorId}`;
    let a = out.get(k);
    if (!a) { a = nuevo(per, actorId, nombre); out.set(k, a); }
    a.nombre = nombre;
    return a;
  };
  const entra = (id: string | null): id is string => !!id && (!participantes || participantes.has(id));

  for (const u of unidades) {
    if (!entra(u.actorId)) continue;
    const a = de(periodo(u.dia), u.actorId, u.actorName);
    if (u.clase === 'pallet') { a.pallets++; a.kgPallets += u.peso; }
    else {
      if (u.clase === 'bulto') a.bultos++;
      else if (u.clase === 'chocolate') a.chocolates++;
      else a.web++;
      a.kgBultos += u.peso;
    }
    a.dias.add(u.dia);
    const d = a.porDia.get(u.dia) ?? { kg: 0, pallets: 0 };
    d.kg += u.peso; if (u.clase === 'pallet') d.pallets++;
    a.porDia.set(u.dia, d);
    if (!a.primera || u.createdAt < a.primera) a.primera = u.createdAt;
    if (!a.ultima || u.createdAt > a.ultima) a.ultima = u.createdAt;
  }
  // Uniones, sumas y repetidos: no suman, pero dicen cómo trabajó cada uno. Solo se anotan en
  // períodos donde la persona ya tiene una fila o la crean (una unión sin pesajes igual cuenta).
  for (const r of registros) {
    if (!entra(r.actorId)) continue;
    if (r.accion === 'registrar_item' && r.motivo !== 'repetido') continue;
    const a = de(periodo(r.dia), r.actorId, r.actorName);
    if (r.accion === 'unificar') a.uniones++;
    else if (r.accion === 'sumar') a.sumas++;
    else a.repetidos++;
  }
  return out;
}

const totalBultos = (a: Acumulado) => a.bultos + a.chocolates + a.web;
const kgTotal = (a: Acumulado) => a.kgPallets + a.kgBultos;

/** Horas entre el primer y el último pesaje del día. Menos de 15 minutos no da para un ritmo. */
function horasDeJornada(a: Acumulado): number | null {
  if (!a.primera || !a.ultima) return null;
  const h = (Date.parse(a.ultima) - Date.parse(a.primera)) / 3_600_000;
  return h >= 0.25 ? r2(h) : null;
}

/** Puesto con empates compartidos (1, 1, 3) dentro de cada período. */
function puestosPorPeriodo(filas: Acumulado[], valor: (a: Acumulado) => number): Map<Acumulado, number> {
  const out = new Map<Acumulado, number>();
  const porPeriodo = new Map<string, Acumulado[]>();
  for (const a of filas) porPeriodo.set(a.clave, [...(porPeriodo.get(a.clave) ?? []), a]);
  for (const grupo of porPeriodo.values()) {
    const orden = [...grupo].sort((x, y) => valor(y) - valor(x));
    orden.forEach((a, i) => {
      const prev = i > 0 ? orden[i - 1] : null;
      out.set(a, prev && valor(prev) === valor(a) ? out.get(prev)! : i + 1);
    });
  }
  return out;
}

function ordenar(filas: Acumulado[]): Acumulado[] {
  // Período más reciente arriba; dentro, por pallets y luego kg.
  return filas.sort((a, b) => (a.clave < b.clave ? 1 : a.clave > b.clave ? -1 : 0)
    || b.pallets - a.pallets || kgTotal(b) - kgTotal(a) || a.nombre.localeCompare(b.nombre));
}

/** Pestaña «Resumen diario»: una fila por día y persona, con su ritmo. */
export function pestanaDiaria(unidades: UnidadBono[], registros: RegistroBono[], participantes: Set<string> | null): PestanaBono {
  const filas = ordenar([...acumular(unidades, registros, participantes, d => d).values()]);
  const encabezados = [
    'Fecha', 'Semana (lunes)', 'Mes', 'Asistente', 'Pallets', 'Kg pallets', 'Kg promedio por pallet',
    'Bultos hogar', 'Chocolates', 'Web / retiro', 'Total bultos', 'Kg bultos', 'Kg total',
    'Primer pesaje', 'Último pesaje', 'Horas (primer a último)', 'Unidades por hora', 'Kg por hora',
    'Uniones', 'Sumas a pallet', 'Repetidos',
  ];
  return {
    titulo: 'Resumen diario', encabezados, columnasFecha: [0, 1], columnasMes: [2],
    filas: filas.map(a => {
      const h = horasDeJornada(a);
      const unidades = a.pallets + totalBultos(a);
      return [
        a.clave, lunesDe(a.clave), mesDe(a.clave), a.nombre,
        a.pallets, r1(a.kgPallets), a.pallets ? r1(a.kgPallets / a.pallets) : null,
        a.bultos, a.chocolates, a.web, totalBultos(a), r1(a.kgBultos), r1(kgTotal(a)),
        a.primera ? fmtHoraChile(a.primera) : '', a.ultima ? fmtHoraChile(a.ultima) : '',
        h, h ? r1(unidades / h) : null, h ? r1(kgTotal(a) / h) : null,
        a.uniones, a.sumas, a.repetidos,
      ];
    }),
  };
}

/** Columnas comunes de semana y mes: totales, promedios por día, mejor día y puestos. */
function pestanaPeriodo(
  titulo: string, etiqueta: string, unidades: UnidadBono[], registros: RegistroBono[],
  participantes: Set<string> | null, periodo: (dia: string) => string, esFecha: boolean,
): PestanaBono {
  const filas = ordenar([...acumular(unidades, registros, participantes, periodo).values()]);
  const puestoP = puestosPorPeriodo(filas, a => a.pallets);
  const puestoB = puestosPorPeriodo(filas, totalBultos);
  const puestoKg = puestosPorPeriodo(filas, kgTotal);
  const kgEquipo = new Map<string, number>();
  for (const a of filas) kgEquipo.set(a.clave, (kgEquipo.get(a.clave) ?? 0) + kgTotal(a));
  const encabezados = [
    etiqueta, 'Asistente', 'Puesto pallets', 'Puesto bultos', 'Puesto kg',
    'Pallets', 'Kg pallets', 'Kg promedio por pallet',
    'Bultos hogar', 'Chocolates', 'Web / retiro', 'Total bultos', 'Kg bultos',
    'Kg total', '% del kg del equipo', 'Días trabajados', 'Pallets por día', 'Kg por día',
    'Mejor día (kg)', 'Fecha mejor día', 'Máx. pallets en un día',
    'Uniones', 'Sumas a pallet', 'Repetidos',
  ];
  return {
    titulo, encabezados, columnasFecha: esFecha ? [0, 19] : [19], columnasMes: esFecha ? [] : [0],
    filas: filas.map(a => {
      const dias = a.dias.size;
      let mejor: { dia: string; kg: number } | null = null;
      let maxPallets = 0;
      for (const [dia, d] of a.porDia) {
        if (!mejor || d.kg > mejor.kg) mejor = { dia, kg: d.kg };
        maxPallets = Math.max(maxPallets, d.pallets);
      }
      const equipo = kgEquipo.get(a.clave) ?? 0;
      return [
        a.clave, a.nombre, puestoP.get(a)!, puestoB.get(a)!, puestoKg.get(a)!,
        a.pallets, r1(a.kgPallets), a.pallets ? r1(a.kgPallets / a.pallets) : null,
        a.bultos, a.chocolates, a.web, totalBultos(a), r1(a.kgBultos),
        r1(kgTotal(a)), equipo > 0 ? r1((kgTotal(a) / equipo) * 100) : null,
        dias, dias ? r1(a.pallets / dias) : null, dias ? r1(kgTotal(a) / dias) : null,
        mejor ? r1(mejor.kg) : null, mejor?.dia ?? '', maxPallets,
        a.uniones, a.sumas, a.repetidos,
      ];
    }),
  };
}

export function pestanaSemanal(u: UnidadBono[], r: RegistroBono[], p: Set<string> | null): PestanaBono {
  return pestanaPeriodo('Resumen semanal', 'Semana (lunes)', u, r, p, lunesDe, true);
}

export function pestanaMensual(u: UnidadBono[], r: RegistroBono[], p: Set<string> | null): PestanaBono {
  return pestanaPeriodo('Resumen mensual', 'Mes', u, r, p, mesDe, false);
}

/** Pestaña «Participantes»: quién cuenta y quién no, con su total histórico. */
export function pestanaParticipantes(
  candidatos: { id: string; nombre: string; unidades: number }[], participantes: Set<string> | null,
): PestanaBono {
  return {
    titulo: 'Participantes', encabezados: ['Asistente', 'Cuenta para el bono', 'Unidades registradas (histórico)'],
    columnasFecha: [],
    filas: [...candidatos]
      .sort((a, b) => Number(!!participantes?.has(b.id)) - Number(!!participantes?.has(a.id)) || b.unidades - a.unidades)
      .map(c => [c.nombre, !participantes || participantes.has(c.id) ? 'Sí' : 'No', c.unidades]),
  };
}

/** Pestaña «Cómo se cuenta»: las reglas y cuándo se copió. Va primera para quien abra la planilla. */
export function pestanaInfo(copiadoEl: string, desde: string, hasta: string): PestanaBono {
  const filas: Celda[][] = [
    ['Última copia', copiadoEl],
    ['Datos desde', desde],
    ['Datos hasta', hasta],
    ['', ''],
    ['Regla', 'Detalle'],
    ['Quién', 'El usuario con la sesión abierta al guardar en Bodega.'],
    ['Una unidad, una persona', 'Si dos guardan el mismo pallet o bulto, cuenta para quien lo pesó primero. Repesar o editar no suma.'],
    ['Pallets', 'Todo pallet con peso, de cualquier contenido. Un pallet web sin pesar no cuenta.'],
    ['Bultos', 'Hogar (B), chocolate (CH) y web / retiro (W). Web cuenta al agregarlo (no se pesa); se registra quién lo agrega desde el 10 dic 2026.'],
    ['Uniones y sumas', 'Se registran con quién las hizo, pero no suman: lo unido o sumado ya contó al pesarse.'],
    ['Eliminados', 'No cuentan para nadie, salvo que el borrado se haya revertido.'],
    ['Participantes', 'Los resúmenes cuentan solo a quienes participan (pestaña Participantes). «Registros» trae a todos, con la columna «Participa del bono».'],
    ['Fechas', 'Hora de Chile en que se guardó. Semana de lunes a domingo; mes calendario.'],
    ['Horas y ritmo', 'Del primer al último pesaje del día: aproxima la jornada, no la reemplaza. Bajo 15 minutos no se calcula ritmo.'],
    ['Esta planilla', 'La app la reescribe entera en cada copia. Para análisis propios, usar otra pestaña o una copia: lo escrito a mano en estas pestañas se pierde.'],
  ];
  // Sin encabezado: es una ficha, no una tabla.
  return { titulo: 'Cómo se cuenta', encabezados: [], filas, columnasFecha: [] };
}

/** Las seis pestañas, en el orden en que aparecen. */
export function pestanasBono(args: {
  unidades: UnidadBono[]; registros: RegistroBono[]; participantes: string[] | null;
  candidatos: { id: string; nombre: string; unidades: number }[];
  copiadoEl: string; desde: string; hasta: string;
}): PestanaBono[] {
  const p = args.participantes ? new Set(args.participantes) : null;
  return [
    pestanaInfo(args.copiadoEl, args.desde, args.hasta),
    pestanaMensual(args.unidades, args.registros, p),
    pestanaSemanal(args.unidades, args.registros, p),
    pestanaDiaria(args.unidades, args.registros, p),
    pestanaRegistros(args.registros, p),
    pestanaParticipantes(args.candidatos, p),
  ];
}

/**
 * El id de una planilla a partir de lo que se pegue: el link entero o el id solo.
 * `https://docs.google.com/spreadsheets/d/<id>/edit#gid=0` → `<id>`.
 */
export function idDePlanilla(texto: string | null | undefined): string | null {
  const t = (texto ?? '').trim();
  const m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(t);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(t) ? t : null;
}
