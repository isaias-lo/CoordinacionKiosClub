'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { fmtFechaHoraChile, fmtHoraChile } from '@/lib/fechaChile';
import { nombreContenido } from '@/features/despacho/shared/contenidoCarga';
import {
  CLAVE_PARTICIPANTES, nombreCorto,
  type FilaRanking, type MotivoRegistro, type Periodo, type RegistroBono,
} from './utils/rankingBono';
import { idDePlanilla } from './utils/rankingBonoSheet';

/** Clave de la planilla en `config_despacho` (la misma que `lib/rankingBonoSheet.ts`). */
const CLAVE_SHEET_BONO = 'bono_sheet_id';

// Ranking de bono de los asistentes de bodega. Las reglas de qué cuenta están en
// `utils/rankingBono.ts`; esta pantalla solo muestra lo que calcula `/api/actividad/ranking`.

interface Resumen { periodo: Periodo; desde: string; hasta: string; filas: FilaRanking[] }
interface Respuesta {
  hoy: string; mes: string; meses: string[]; esMesActual: boolean; periodo: Periodo; inicioDatos: string;
  rango: { desde: string; hasta: string };
  participantes: string[] | null;
  candidatos: { id: string; nombre: string; unidades: number }[];
  resumen: Resumen[];
  historico: { mes: string; filas: FilaRanking[] }[];
  registros: RegistroBono[];
  totalRegistros: number;
  planilla: { id: string | null; ultima: string | null; correoServicio: string | null };
  error?: string;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = (m: string) => { const [y, mm] = m.split('-').map(Number); return `${MESES[mm - 1]} ${y}`; };
const mesCorto = (m: string) => { const [y, mm] = m.split('-').map(Number); return `${MESES[mm - 1].slice(0, 3)} ${y}`; };
const diaCorto = (f: string) => { const [, m, d] = f.split('-').map(Number); return `${d} ${MESES[m - 1].slice(0, 3)}`; };
const kg = (n: number) => n.toLocaleString('es-CL');
const PERIODO_LABEL: Record<Periodo, string> = { hoy: 'Hoy', semana: 'Semana', mes: 'Mes' };
const CLASE_LABEL: Record<string, string> = { pallet: 'Pallet', bulto: 'Bulto', chocolate: 'Chocolate', web: 'Web / retiro' };
const MOTIVO: Record<MotivoRegistro, { txt: string; cls: string }> = {
  cuenta:    { txt: 'Suma',       cls: 'text-[#15803D] bg-[rgba(22,163,74,0.12)]' },
  repetido:  { txt: 'Repetido',   cls: 'text-[#B45309] bg-[rgba(217,119,6,0.12)]' },
  sin_peso:  { txt: 'Sin peso',   cls: 'text-text-3 bg-bg-2' },
  eliminado: { txt: 'Eliminado',  cls: 'text-red bg-[rgba(211,47,47,0.10)]' },
  no_aplica: { txt: 'No aplica',  cls: 'text-text-3 bg-bg-2' },
};
const SELECT = 'bg-white border border-border rounded-md px-2.5 py-2 text-[13px] text-text outline-none focus:border-[#1E40AF] min-h-[40px]';
const BOTON = 'bg-white border border-border rounded-md px-3 py-2 text-[13px] font-semibold text-navy hover:border-[#1E40AF] min-h-[40px] cursor-pointer disabled:opacity-50 disabled:cursor-default';

function tipoDe(r: RegistroBono): string {
  if (r.accion === 'unificar') return 'Unión';
  if (r.accion === 'sumar') return 'Suma a pallet';
  const clase = r.clase ? CLASE_LABEL[r.clase] : (r.label ?? '—');
  const cont = r.clase === 'pallet' || r.clase === 'bulto' ? (r.contenido ? nombreContenido(r.contenido) : null) : null;
  return cont ? `${clase} · ${cont}` : clase;
}
function itemDe(r: RegistroBono): string {
  if (r.accion !== 'registrar_item' && r.sourceLabel) return `${r.sourceLabel} → ${r.label ?? '?'}`;
  return r.label ?? '—';
}
function estadoDe(r: RegistroBono): { txt: string; cls: string; title?: string } {
  if (!r.motivo) return { txt: 'Solo registro', cls: 'text-[#6B21A8] bg-[rgba(107,33,168,0.10)]', title: 'Las uniones y sumas se registran, pero no suman: la unidad ya contó al pesarse.' };
  const m = MOTIVO[r.motivo];
  return r.motivo === 'repetido' && r.primero ? { ...m, title: `Ya lo había registrado ${r.primero}` } : m;
}

export function RankingBono() {
  const { profile } = useAuth();
  const esAdmin = profile?.role === 'admin';
  const [mes, setMes] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [actor, setActor] = useState('');
  const [tipo, setTipo] = useState('');
  const [datos, setDatos] = useState<Respuesta | null>(null);
  const [masRegistros, setMasRegistros] = useState<RegistroBono[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [editandoPlanilla, setEditandoPlanilla] = useState(false);
  const [copia, setCopia] = useState<{ estado: 'copiando' | 'ok' | 'error'; texto?: string; url?: string } | null>(null);

  const copiarASheets = async () => {
    setCopia({ estado: 'copiando' });
    try {
      const res = await fetch('/api/actividad/ranking/sheets', { method: 'POST' });
      const json = await res.json() as { ok: boolean; error?: string; url?: string; motivo?: string; correo?: string };
      if (!json.ok) {
        const texto = json.motivo === 'sin-permiso' && json.correo
          ? `La app no puede escribir la planilla: compártela como Editor con ${json.correo}.`
          : json.error ?? `Error ${res.status}`;
        setCopia({ estado: 'error', texto });
        return;
      }
      setCopia({ estado: 'ok', url: json.url });
      setDatos(d => d ? { ...d, planilla: { ...d.planilla, ultima: new Date().toISOString() } } : d);
    } catch (e) {
      setCopia({ estado: 'error', texto: e instanceof Error ? e.message : String(e) });
    }
  };

  const query = useCallback((extra: Record<string, string> = {}) => {
    const qs = new URLSearchParams({ periodo, ...extra });
    if (mes) qs.set('mes', mes);
    if (actor) qs.set('actor', actor);
    if (tipo) qs.set('tipo', tipo);
    return `/api/actividad/ranking?${qs.toString()}`;
  }, [mes, periodo, actor, tipo]);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch(query());
      const json = await res.json() as Respuesta;
      if (!res.ok) throw new Error(json.error ?? `Error ${res.status}`);
      setDatos(json);
      setMasRegistros([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargando(false);
    }
  }, [query]);

  useEffect(() => { void cargar(); }, [cargar]);

  const verMas = async () => {
    if (!datos) return;
    const res = await fetch(query({ offset: String(datos.registros.length + masRegistros.length) }));
    const json = await res.json() as Respuesta;
    if (res.ok) setMasRegistros(prev => [...prev, ...json.registros]);
  };

  const resumenActual = datos?.resumen.find(r => r.periodo === datos.periodo) ?? null;
  const filas = resumenActual?.filas ?? [];
  const maxPallets = Math.max(1, ...filas.map(f => f.pallets));
  const registros = useMemo(() => [...(datos?.registros ?? []), ...masRegistros], [datos, masRegistros]);
  const personas = useMemo(() => {
    const ids = datos?.participantes ?? datos?.candidatos.map(c => c.id) ?? [];
    const nombre = (id: string) => datos?.candidatos.find(c => c.id === id)?.nombre ?? id;
    return ids.map(id => ({ id, nombre: nombre(id) }));
  }, [datos]);
  // Los meses del histórico, del más reciente al más antiguo (el orden que trae la API).
  const historico = datos?.historico ?? [];
  const columnas = historico[0]?.filas.map(f => ({ id: f.actorId, nombre: f.nombre })) ?? [];

  const exportar = async () => {
    if (!datos) return;
    setExportando(true);
    try {
      // Todos los registros del período, no solo la página que se ve.
      const todos: RegistroBono[] = [];
      for (let off = 0; off < datos.totalRegistros; off += 1000) {
        const res = await fetch(query({ offset: String(off), limit: '1000' }));
        const json = await res.json() as Respuesta;
        if (!res.ok) throw new Error(json.error ?? 'No se pudo leer');
        todos.push(...json.registros);
        if (json.registros.length === 0) break;
      }
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas.map(f => ({
        'Puesto pallets': f.puestoPallets, 'Puesto bultos': f.puestoBultos, Asistente: f.nombre,
        Pallets: f.pallets, 'Bultos hogar': f.bultos, Chocolates: f.chocolates, 'Web / retiro': f.web,
        'Total bultos': f.totalBultos, Kg: f.kg,
      }))), 'Ranking');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(todos.map(r => ({
        Fecha: r.dia, Hora: fmtHoraChile(r.createdAt), Asistente: r.actorName, Ítem: itemDe(r), Tipo: tipoDe(r),
        Peso: r.peso ?? '', Tienda: [r.tiendaCod, r.tiendaNombre].filter(Boolean).join(' '),
        Bodega: r.fuente === 'nacional' ? 'Nacional' : 'RM/Costa', Estado: estadoDe(r).txt,
        Detalle: r.motivo === 'repetido' && r.primero ? `Ya lo había registrado ${r.primero}` : '',
      }))), 'Registros');
      XLSX.writeFile(wb, `ranking-bono-${datos.rango.desde}_${datos.rango.hasta}.xlsx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className="flex-1 overflow-auto min-h-0 bg-bg">
      <div className="max-w-[1280px] mx-auto px-3 sm:px-5 py-4 flex flex-col gap-4">

        {/* Controles */}
        <div className="flex flex-wrap items-center gap-2">
          {datos?.esMesActual !== false && (
            <div role="group" aria-label="Período" className="flex bg-white border border-border rounded-lg p-[3px]">
              {(['hoy', 'semana', 'mes'] as Periodo[]).map(p => (
                <button key={p} type="button" onClick={() => setPeriodo(p)} aria-pressed={periodo === p}
                  className={`px-4 py-2 rounded-md text-[14px] font-semibold min-h-[38px] cursor-pointer border-none ${
                    periodo === p ? 'bg-[#1E40AF] text-white' : 'bg-transparent text-text-2 hover:text-navy'}`}>
                  {PERIODO_LABEL[p]}
                </button>
              ))}
            </div>
          )}
          <label className="flex items-center gap-2 text-[13px] text-text-3">
            Mes
            <select className={SELECT} value={mes ?? datos?.mes ?? ''} onChange={e => { setMes(e.target.value); setPeriodo('mes'); }}>
              {[...(datos?.meses ?? [])].reverse().map(m => (
                <option key={m} value={m}>{nombreMes(m)}{m === datos?.hoy.slice(0, 7) ? ' (en curso)' : m === datos?.inicioDatos.slice(0, 7) ? ` (desde el ${diaCorto(datos.inicioDatos)})` : ''}</option>
              ))}
            </select>
          </label>
          {datos && (
            <span className="text-[13px] text-text-3">
              {datos.rango.desde === datos.rango.hasta ? diaCorto(datos.rango.desde) : `${diaCorto(datos.rango.desde)} – ${diaCorto(datos.rango.hasta)}`}
            </span>
          )}
          <div className="ml-auto flex gap-2 flex-wrap">
            {datos?.planilla.id ? (
              <button type="button" onClick={() => void copiarASheets()} disabled={copia?.estado === 'copiando'}
                className="bg-est-ok text-white border-none rounded-md px-3 py-2 text-sm font-bold min-h-[40px] cursor-pointer disabled:opacity-60">
                {copia?.estado === 'copiando' ? 'Copiando a Sheets…' : 'Copiar a Sheets'}
              </button>
            ) : esAdmin && datos && (
              <button type="button" className={BOTON} onClick={() => setEditandoPlanilla(true)}>Conectar Google Sheets</button>
            )}
            <button type="button" className={BOTON} onClick={() => void exportar()} disabled={!datos || exportando}>
              {exportando ? 'Exportando…' : 'Exportar Excel'}
            </button>
            {esAdmin && (
              <button type="button" className={BOTON} onClick={() => setEditando(true)} disabled={!datos}>Participantes</button>
            )}
          </div>
        </div>

        {datos?.planilla.id && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-3 -mt-2">
            <a href={`https://docs.google.com/spreadsheets/d/${datos.planilla.id}/edit`} target="_blank" rel="noreferrer"
              className="font-semibold text-info">Abrir planilla</a>
            <span>
              {datos.planilla.ultima ? `Última copia: ${fmtFechaHoraChile(datos.planilla.ultima)}` : 'Todavía no se ha copiado'}
              {' · se copia sola cada noche'}
            </span>
            {esAdmin && (
              <button type="button" onClick={() => setEditandoPlanilla(true)}
                className="bg-transparent border-none p-0 text-xs text-text-3 underline cursor-pointer">cambiar planilla</button>
            )}
          </div>
        )}
        {copia?.estado === 'ok' && (
          <div role="status" className="px-3 py-2 rounded-md text-sm bg-[rgba(22,163,74,0.10)] border border-[rgba(22,163,74,0.25)] text-est-ok">
            Copiado a la planilla. {copia.url && <a href={copia.url} target="_blank" rel="noreferrer" className="font-semibold underline text-est-ok">Abrirla</a>}
          </div>
        )}
        {copia?.estado === 'error' && (
          <div role="alert" className="px-3 py-2 rounded-md text-sm bg-[rgba(211,47,47,0.08)] border border-[rgba(211,47,47,0.25)] text-red">
            No se pudo copiar a Sheets: {copia.texto}
          </div>
        )}

        {error && (
          <div role="alert" className="px-3 py-2 rounded-md text-sm bg-[rgba(211,47,47,0.08)] border border-[rgba(211,47,47,0.25)] text-red">
            No se pudo cargar el ranking: {error}
          </div>
        )}
        {datos && !datos.participantes && (
          <div className="px-3 py-2 rounded-md text-[13px] bg-[rgba(217,119,6,0.10)] border border-[rgba(217,119,6,0.25)] text-[#B45309]">
            Todavía no se eligió quién cuenta para el bono: se muestra a todos los que registraron algo.
            {esAdmin ? ' Elígelo en «Participantes».' : ' Un administrador puede elegirlo.'}
          </div>
        )}

        {cargando && !datos ? (
          <div className="text-center text-text-3 text-[13px] py-16">Calculando ranking…</div>
        ) : datos && (
          <>
            {/* Tarjetas */}
            {filas.length === 0 ? (
              <div className="text-center text-text-3 text-[13px] py-10 bg-white border border-border rounded-xl">Sin registros en este período.</div>
            ) : (
              <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
                {filas.map((f, i) => (
                  <article key={f.actorId} className="bg-white border border-border rounded-xl p-4 flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                      <div aria-hidden="true" className={`w-10 h-10 rounded-full text-white flex items-center justify-center font-barlow-condensed text-[20px] font-bold flex-shrink-0 ${
                        i === 0 ? 'bg-navy' : i === 1 ? 'bg-[#5B6584]' : 'bg-[#8A93AB]'}`}>{i + 1}</div>
                      <div className="min-w-0">
                        <h3 className="m-0 text-[16px] font-bold text-text truncate" title={f.nombre}>{nombreCorto(f.nombre)}</h3>
                        <p className="m-0 text-[12px] text-text-3">{f.puestoPallets}º en pallets · {f.puestoBultos}º en bultos</p>
                      </div>
                    </div>
                    <div className="flex gap-6">
                      <div>
                        <div className="font-barlow-condensed text-[40px] leading-none font-bold text-navy tabular-nums">{f.pallets}</div>
                        <div className="text-[12px] text-text-3 mt-1">pallets pesados</div>
                      </div>
                      <div>
                        <div className="font-barlow-condensed text-[40px] leading-none font-bold text-[#B45309] tabular-nums">{f.totalBultos}</div>
                        <div className="text-[12px] text-text-3 mt-1">bultos registrados</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                      <span className="bg-bg-2 px-2 py-1 rounded">Hogar {f.bultos}</span>
                      <span className="bg-[#F6EDE4] text-[#7A3E0C] px-2 py-1 rounded">Chocolate {f.chocolates}</span>
                      <span className="bg-bg-2 px-2 py-1 rounded">Web {f.web}</span>
                      <span className="ml-auto text-text-3 tabular-nums">{kg(f.kg)} kg</span>
                    </div>
                    <div className="h-2 bg-bg-2 rounded overflow-hidden" aria-hidden="true">
                      <div className="h-full bg-navy" style={{ width: `${Math.round((f.pallets / maxPallets) * 100)}%` }} />
                    </div>
                  </article>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-4">
              {/* Resumen por período */}
              <section className="flex-[3_1_560px] min-w-0 bg-white border border-border rounded-xl overflow-hidden">
                <header className="px-4 py-3 flex items-baseline gap-2 flex-wrap">
                  <h2 className="m-0 text-[15px] font-bold text-text">Resumen por período</h2>
                  <span className="text-[12px] text-text-3">P = pallets · B = bultos (hogar + chocolate + web)</span>
                </header>
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] border-collapse min-w-[480px]">
                    <thead>
                      <tr className="bg-bg-2 text-left text-text-3 text-[10px] uppercase tracking-widest">
                        <th scope="col" className="px-3 py-2 font-bold">Asistente</th>
                        {datos.resumen.map(r => (
                          <th key={r.periodo} scope="col" className="px-3 py-2 font-bold text-right">
                            {PERIODO_LABEL[r.periodo]}{r.periodo === 'semana' ? ` (${diaCorto(r.desde)})` : ''}
                          </th>
                        ))}
                        <th scope="col" className="px-3 py-2 font-bold text-right">Kg del mes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(datos.resumen.find(r => r.periodo === 'mes')?.filas ?? []).map(f => (
                        <tr key={f.actorId} className="border-b border-bg-2 last:border-b-0">
                          <th scope="row" className="px-3 py-2 text-left font-semibold text-navy whitespace-nowrap">{nombreCorto(f.nombre)}</th>
                          {datos.resumen.map(r => {
                            const x = r.filas.find(y => y.actorId === f.actorId);
                            return (
                              <td key={r.periodo} className={`px-3 py-2 text-right tabular-nums whitespace-nowrap ${r.periodo === 'mes' ? 'font-bold' : ''}`}>
                                {x ? `${x.pallets} P · ${x.totalBultos} B` : '0 P · 0 B'}
                              </td>
                            );
                          })}
                          <td className="px-3 py-2 text-right tabular-nums">{kg(f.kg)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Histórico mes a mes */}
              <section className="flex-[2_1_380px] min-w-0 bg-white border border-border rounded-xl overflow-hidden">
                <header className="px-4 py-3 flex items-baseline gap-2 flex-wrap">
                  <h2 className="m-0 text-[15px] font-bold text-text">Histórico mes a mes</h2>
                  <span className="text-[12px] text-text-3">en negrita, quien ganó cada ranking</span>
                </header>
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] border-collapse">
                    <thead>
                      <tr className="bg-bg-2 text-left text-text-3 text-[10px] uppercase tracking-widest">
                        <th scope="col" className="px-3 py-2 font-bold">Mes</th>
                        {columnas.map(c => <th key={c.id} scope="col" className="px-3 py-2 font-bold text-right whitespace-nowrap">{nombreCorto(c.nombre).split(' ')[0]}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {historico.map(h => (
                        <tr key={h.mes} className="border-b border-bg-2 last:border-b-0">
                          <th scope="row" className="px-3 py-2 text-left font-semibold whitespace-nowrap">
                            {mesCorto(h.mes)}{h.mes === datos.hoy.slice(0, 7) ? <span className="font-normal text-text-3"> (en curso)</span>
                              : h.mes === datos.inicioDatos.slice(0, 7) && !datos.inicioDatos.endsWith('-01')
                                ? <span className="font-normal text-text-3"> (desde el {Number(datos.inicioDatos.slice(8))})</span> : null}
                          </th>
                          {columnas.map(c => {
                            const x = h.filas.find(y => y.actorId === c.id);
                            const ganaP = x && x.pallets > 0 && x.puestoPallets === 1;
                            const ganaB = x && x.totalBultos > 0 && x.puestoBultos === 1;
                            return (
                              <td key={c.id} className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                                <span className={ganaP ? 'font-bold text-navy' : ''}>{x?.pallets ?? 0} P</span>
                                {' · '}
                                <span className={ganaB ? 'font-bold text-[#B45309]' : ''}>{x?.totalBultos ?? 0} B</span>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="m-0 px-4 py-2 text-[12px] text-text-3 border-t border-bg-2">Hay datos desde el {diaCorto(datos.inicioDatos)} 2026.</p>
              </section>
            </div>

            {/* Registros */}
            <section className="bg-white border border-border rounded-xl overflow-hidden">
              <header className="px-4 py-3 flex items-center gap-2 flex-wrap">
                <h2 className="m-0 text-[15px] font-bold text-text">Registros</h2>
                <span className="text-[12px] text-text-3 tabular-nums">{registros.length} de {datos.totalRegistros}</span>
                <div className="ml-auto flex gap-2 flex-wrap">
                  <select aria-label="Asistente" className={SELECT} value={actor} onChange={e => setActor(e.target.value)}>
                    <option value="">Todos los asistentes</option>
                    {personas.map(p => <option key={p.id} value={p.id}>{nombreCorto(p.nombre)}</option>)}
                  </select>
                  <select aria-label="Tipo" className={SELECT} value={tipo} onChange={e => setTipo(e.target.value)}>
                    <option value="">Todo</option>
                    <option value="pallet">Pallets</option>
                    <option value="bulto">Bultos hogar</option>
                    <option value="chocolate">Chocolates</option>
                    <option value="web">Web / retiro</option>
                    <option value="union">Uniones y sumas</option>
                  </select>
                </div>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] border-collapse min-w-[860px]">
                  <thead>
                    <tr className="bg-bg-2 text-left text-text-3 text-[10px] uppercase tracking-widest">
                      <th scope="col" className="px-3 py-2 font-bold">Fecha</th>
                      <th scope="col" className="px-3 py-2 font-bold">Asistente</th>
                      <th scope="col" className="px-3 py-2 font-bold">Ítem</th>
                      <th scope="col" className="px-3 py-2 font-bold">Tipo</th>
                      <th scope="col" className="px-3 py-2 font-bold text-right">Peso</th>
                      <th scope="col" className="px-3 py-2 font-bold">Tienda</th>
                      <th scope="col" className="px-3 py-2 font-bold">Bodega</th>
                      <th scope="col" className="px-3 py-2 font-bold">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {registros.length === 0 ? (
                      <tr><td colSpan={8} className="px-3 py-8 text-center text-text-3">Sin registros para estos filtros.</td></tr>
                    ) : registros.map(r => {
                      const e = estadoDe(r);
                      return (
                        <tr key={r.id} className="border-b border-bg-2 hover:bg-bg/40">
                          <td className="px-3 py-2 font-mono text-text-3 tabular-nums whitespace-nowrap">{diaCorto(r.dia)} {fmtHoraChile(r.createdAt)}</td>
                          <td className="px-3 py-2 font-bold text-navy whitespace-nowrap">{nombreCorto(r.actorName)}</td>
                          <td className="px-3 py-2 font-semibold whitespace-nowrap">{itemDe(r)}</td>
                          <td className="px-3 py-2 text-text-2 whitespace-nowrap">{tipoDe(r)}</td>
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{r.peso ? `${r.peso.toLocaleString('es-CL')} kg` : '—'}</td>
                          <td className="px-3 py-2 text-text-2 whitespace-nowrap">
                            {r.tiendaCod ?? '—'}{r.tiendaNombre ? <span className="text-text-3"> · {r.tiendaNombre}</span> : null}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">{r.fuente === 'nacional' ? 'Nacional' : 'RM/Costa'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span title={e.title} className={`text-[11px] font-bold px-2 py-0.5 rounded leading-none ${e.cls}`}>{e.txt}</span>
                            {r.motivo === 'repetido' && r.primero && <span className="text-[11px] text-text-3 ml-1.5">de {nombreCorto(r.primero)}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {registros.length < datos.totalRegistros && (
                <div className="px-4 py-3 border-t border-bg-2 text-center">
                  <button type="button" className={BOTON} onClick={() => void verMas()}>Ver más registros</button>
                </div>
              )}
            </section>

            {/* Reglas */}
            <details className="bg-white border border-border rounded-xl px-4 py-3 text-[13px] leading-relaxed text-text-2">
              <summary className="cursor-pointer font-bold text-text text-[14px]">Cómo se cuenta</summary>
              <ul className="mt-2 mb-0 pl-5 flex flex-col gap-1.5">
                <li><b>Quién:</b> el usuario con la sesión abierta al guardar en Bodega. Si dos personas usan una handheld con una sola cuenta, todo suma a esa cuenta.</li>
                <li><b>Una unidad, una persona:</b> si dos guardan el mismo pallet, cuenta para quien lo pesó primero. Repesar o editar no suma de nuevo.</li>
                <li><b>Pallets:</b> todo pallet con peso, de cualquier contenido. Un pallet web que sale sin pesar no cuenta.</li>
                <li><b>Bultos:</b> hogar (B), chocolate (CH) y web / retiro (W). Los web cuentan al agregarlos, porque no se pesan; antes del 10 dic no se guardaba quién los agregaba.</li>
                <li><b>Uniones y sumas:</b> aparecen en Registros con quién las hizo, pero no suman: lo unido o sumado ya contó al pesarse, y sigue contando.</li>
                <li><b>Eliminados:</b> lo que se borró no cuenta para nadie, salvo que el borrado se haya revertido.</li>
                <li><b>Fechas:</b> por la hora de Chile en que se guardó. Semana de lunes a domingo; mes calendario.</li>
              </ul>
            </details>
          </>
        )}
      </div>

      {editandoPlanilla && datos && (
        <Planilla
          actual={datos.planilla.id}
          correo={datos.planilla.correoServicio}
          onCerrar={() => setEditandoPlanilla(false)}
          onGuardado={() => { setEditandoPlanilla(false); void cargar(); }}
        />
      )}

      {editando && datos && (
        <Participantes
          candidatos={datos.candidatos}
          actuales={datos.participantes}
          onCerrar={() => setEditando(false)}
          onGuardado={() => { setEditando(false); void cargar(); }}
        />
      )}
    </div>
  );
}

/** Interruptor accesible: un botón con role="switch". */
function Interruptor({ encendido, onCambiar, etiqueta }: { encendido: boolean; onCambiar: () => void; etiqueta: string }) {
  return (
    <button type="button" role="switch" aria-checked={encendido} aria-label={etiqueta} onClick={onCambiar}
      className={`relative w-11 h-6 rounded-full border-none cursor-pointer flex-shrink-0 transition-colors ${encendido ? 'bg-est-ok' : 'bg-border'}`}>
      <span aria-hidden="true" className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${encendido ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

/**
 * Quién cuenta para el bono. Cada persona que alguna vez pesó tiene su interruptor: encendido
 * cuenta, apagado no (Isaias y su jefa pesan a veces y lo suyo no debe contar). Lo que registra
 * alguien apagado sigue en «Registros» con «Participa del bono: No», pero no entra a los
 * resúmenes ni al ranking.
 */
function Participantes({ candidatos, actuales, onCerrar, onGuardado }: {
  candidatos: { id: string; nombre: string; unidades: number }[];
  actuales: string[] | null;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  // Sin lista guardada cuentan todos: así se ve, y así se guarda si no se toca nada.
  const [sel, setSel] = useState<Set<string>>(new Set(actuales ?? candidatos.map(c => c.id)));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onCerrar]);
  const alternar = (id: string) => setSel(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const activos = candidatos.filter(c => sel.has(c.id));
  const inactivos = candidatos.filter(c => !sel.has(c.id));

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch('/api/parametros-sistema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clave: CLAVE_PARTICIPANTES, valor: JSON.stringify([...sel]) }),
      });
      if (res.status === 403) throw new Error('Solo un administrador puede cambiar los participantes.');
      if (!res.ok) throw new Error(`Error ${res.status}`);
      onGuardado();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setGuardando(false);
    }
  };

  const fila = (c: { id: string; nombre: string; unidades: number }) => (
    <li key={c.id} className="flex items-center gap-3 px-2 py-2 min-h-[48px] border-b border-bg-2 last:border-b-0">
      <div className="flex-1 min-w-0">
        <div className="text-apoyo font-semibold text-text truncate">{c.nombre}</div>
        <div className="text-xs text-text-3 tabular-nums">{c.unidades.toLocaleString('es-CL')} unidades pesadas desde el 29 sep</div>
      </div>
      <span className={`text-xs font-bold w-[74px] text-right ${sel.has(c.id) ? 'text-est-ok' : 'text-text-3'}`}>
        {sel.has(c.id) ? 'Cuenta' : 'No cuenta'}
      </span>
      <Interruptor encendido={sel.has(c.id)} onCambiar={() => alternar(c.id)} etiqueta={`${c.nombre} cuenta para el bono`} />
    </li>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" aria-label="Cerrar" onClick={onCerrar} className="absolute inset-0 bg-black/40 border-none cursor-default" />
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-participantes"
        className="relative bg-white rounded-xl w-full max-w-[480px] max-h-[85vh] flex flex-col">
        <div className="px-5 pt-4 pb-2">
          <h2 id="titulo-participantes" className="m-0 text-titulo font-bold text-text">Quién cuenta para el bono</h2>
          <p className="m-0 mt-1 text-sm text-text-3">
            Apaga a quien pesa pero no participa (por ejemplo, jefaturas). Lo suyo sigue en Registros, pero no entra al ranking ni a los resúmenes de la planilla.
          </p>
        </div>
        <div className="overflow-auto flex-1 px-3">
          <h3 className="m-0 mt-2 mb-1 px-2 text-xs uppercase tracking-widest text-est-ok font-bold">Cuentan ({activos.length})</h3>
          <ul className="list-none m-0 p-0">{activos.map(fila)}</ul>
          {inactivos.length > 0 && (
            <>
              <h3 className="m-0 mt-4 mb-1 px-2 text-xs uppercase tracking-widest text-text-3 font-bold">No cuentan ({inactivos.length})</h3>
              <ul className="list-none m-0 p-0">{inactivos.map(fila)}</ul>
            </>
          )}
        </div>
        {error && <p role="alert" className="m-0 px-5 py-2 text-[13px] text-red">{error}</p>}
        <div className="px-5 py-3 border-t border-bg-2 flex justify-end gap-2">
          <button type="button" className={BOTON} onClick={onCerrar}>Cancelar</button>
          <button type="button" onClick={() => void guardar()} disabled={guardando}
            className="bg-navy text-white border-none rounded-md px-4 py-2 text-sm font-bold min-h-[40px] cursor-pointer disabled:opacity-60">
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * La planilla de Google donde se copia todo. Una persona la crea (la cuenta de servicio no puede
 * crear archivos propios) y la comparte como Editor con la cuenta de la app; acá se pega el link.
 */
function Planilla({ actual, correo, onCerrar, onGuardado }: {
  actual: string | null; correo: string | null; onCerrar: () => void; onGuardado: () => void;
}) {
  const [texto, setTexto] = useState(actual ? `https://docs.google.com/spreadsheets/d/${actual}/edit` : '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = idDePlanilla(texto);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onCerrar]);

  const guardar = async () => {
    if (!id) return;
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch('/api/parametros-sistema', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clave: CLAVE_SHEET_BONO, valor: id }),
      });
      if (res.status === 403) throw new Error('Solo un administrador puede elegir la planilla.');
      if (!res.ok) throw new Error(`Error ${res.status}`);
      onGuardado();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" aria-label="Cerrar" onClick={onCerrar} className="absolute inset-0 bg-black/40 border-none cursor-default" />
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-planilla" className="relative bg-white rounded-xl w-full max-w-[520px] flex flex-col">
        <div className="px-5 pt-4 pb-3 flex flex-col gap-3">
          <h2 id="titulo-planilla" className="m-0 text-titulo font-bold text-text">Planilla de Google Sheets</h2>
          <ol className="m-0 pl-5 text-sm text-text-2 flex flex-col gap-1.5">
            <li>Crea una planilla vacía en Google Sheets (o usa una que ya tengas).</li>
            <li>
              Compártela como <b>Editor</b> con{' '}
              {correo ? <code className="bg-bg-2 px-1 rounded text-xs break-all select-all">{correo}</code> : <i>la cuenta de servicio de la app (no está configurada en este entorno)</i>}.
            </li>
            <li>Pega aquí el link de la planilla.</li>
          </ol>
          <label className="flex flex-col gap-1 text-sm text-text-3">
            Link de la planilla
            <input type="url" value={texto} onChange={e => setTexto(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…"
              className="border border-border rounded-md px-3 py-2 text-apoyo text-text outline-none focus:border-info min-h-[40px]" />
          </label>
          {texto && !id && <p className="m-0 text-xs text-red">Ese link no parece de una planilla de Google.</p>}
          <p className="m-0 text-xs text-text-3">La app crea sus pestañas y las reescribe en cada copia. Las pestañas que agregues tú no se tocan.</p>
        </div>
        {error && <p role="alert" className="m-0 px-5 pb-2 text-sm text-red">{error}</p>}
        <div className="px-5 py-3 border-t border-bg-2 flex justify-end gap-2">
          <button type="button" className={BOTON} onClick={onCerrar}>Cancelar</button>
          <button type="button" onClick={() => void guardar()} disabled={!id || guardando}
            className="bg-navy text-white border-none rounded-md px-4 py-2 text-sm font-bold min-h-[40px] cursor-pointer disabled:opacity-60">
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  );
}
