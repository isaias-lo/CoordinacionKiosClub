'use client';

// La vista Congelados de la Planilla (30/12/2026). Maqueta aprobada: https://claude.ai/artifact/FNmc3PFVKNesfAF25xKxuf
// (propuesta 1, con «Por persona» de la 3). Solo muestra: lo que decide qué fila va y con qué número está en
// `planilla/congeladosDelDia.ts`, que es puro y tiene tests. Este archivo dibuja.
//
// Va aparte de `PlanillaTab` (más de 3.000 líneas) para que la vista de siempre no cambie: la Planilla y Detalle
// siguen igual, y esto aparece solo con el tercer botón.

import { Fragment, useMemo } from 'react';
import { carriles, resumenPorPersona, type FilaCongelados } from '../planilla/congeladosDelDia';
import { formatearDuracion, horaChile } from '../planilla/horasPlanilla';

export type ModoCongelados = 'tienda' | 'persona';

export interface VistaCongeladosProps {
  /** Ya filtradas por el buscador. */
  filas: FilaCongelados[];
  /** Las tiendas del calendario sin movimiento: hoy, o un día pasado con foto (`calendario_dia`). Sin calendario, vacío. */
  sinMovimiento: string[];
  /** Si hay calendario de ese día (hoy, o su foto): sin él no se dice nada de «fuera del calendario». */
  conCalendario: boolean;
  telefono: boolean;
  modo: ModoCongelados;
  onModo: (m: ModoCongelados) => void;
  /** Hay texto en el buscador. */
  filtrando: boolean;
  /** Cómo van las unidades como la hoja: se piden aparte, a Odoo. */
  unidades: 'cargando' | 'listas' | 'error';
  /** Tocar el nombre abre «¿Quién lo hizo?» para la tanda de esa fila (30/12/2026). Sin tanda no se puede. */
  onCambiarPersona?: (f: FilaCongelados) => void;
}

const TEAL = '#0B6170', TEAL_FONDO = '#E3F6F9', AZUL = '#1E40AF';
const num = (n: number) => Math.round(n).toLocaleString('es-CL');
/** `HH:MM` de Chile → minutos del día, para ubicar en la línea de tiempo. */
const minutosDelDia = (hhmm: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Un color por persona, fijo por su orden de inicio: azul la primera, verde azulado la segunda. */
const COLORES = [AZUL, TEAL, '#7C3AED', '#B45309'];

export default function VistaCongelados({ filas, sinMovimiento, conCalendario, telefono, modo, onModo, filtrando,
  unidades, onCambiarPersona }: VistaCongeladosProps) {
  // El nombre, tocable si hay tanda: así se elige quién lo hizo igual que en Seco. Al lado, en gris, si todavía es
  // la dueña de la cuenta y nadie lo eligió.
  const nombre = (f: FilaCongelados) => {
    const texto = <>{f.persona}{!f.elegido && <span style={{ color: '#94A3B8', fontSize: 11.5 }}> · dueño de la cuenta</span>}</>;
    return onCambiarPersona && f.tanda && f.cuenta
      ? <button type="button" onClick={() => onCambiarPersona(f)} title="Elegir quién lo hizo en esta tanda"
          style={{ border: 0, background: 'transparent', padding: 0, font: 'inherit', color: '#1E40AF', cursor: 'pointer',
                   textDecoration: 'underline dotted', textUnderlineOffset: 3, textAlign: 'left' }}>{texto}</button>
      : texto;
  };
  const personas = useMemo(() => resumenPorPersona(filas), [filas]);
  const colorDe = useMemo(() => new Map(personas.map((p, i) => [p.persona, COLORES[i % COLORES.length]])), [personas]);
  const totalLineas = filas.reduce((t, f) => t + f.registros, 0);
  const conUnidades = filas.filter(f => f.unidades !== null);
  const totalUnidades = conUnidades.reduce((t, f) => t + (f.unidades ?? 0), 0);
  const fuera = [...new Set(filas.filter(f => f.fueraDelCalendario).map(f => f.cod))];

  const unid = (u: number | null, f?: FilaCongelados) => {
    if (u !== null) return num(u);
    if (f && f.estado !== 'done') return 'en curso';
    return unidades === 'cargando' ? '…' : '—';
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div role="group" aria-label="Cómo ordenar Congelados" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {(['tienda', 'persona'] as ModoCongelados[]).map(m => (
          <button key={m} type="button" onClick={() => onModo(m)} aria-pressed={modo === m} style={{
            minHeight: 34, padding: '0 12px', borderRadius: 8, fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
            fontFamily: 'inherit', border: `1.5px solid ${modo === m ? TEAL : '#CBD5E1'}`,
            background: modo === m ? TEAL_FONDO : '#fff', color: modo === m ? TEAL : '#475569',
          }}>{m === 'tienda' ? 'Por tienda' : 'Por persona'}</button>
        ))}
        {unidades === 'error' && (
          <span style={{ fontSize: 12, color: '#B45309' }}>Las unidades no llegaron de Odoo; el resto está al día.</span>
        )}
      </div>

      {filas.length === 0 ? (
        <p style={{ margin: 0, padding: '18px 4px', color: '#64748B', fontSize: 13 }}>
          {filtrando ? 'Nada de Congelados con esa búsqueda.' : 'Este día no hay movimientos de Congelados asignados ni validados.'}
        </p>
      ) : modo === 'persona' ? (
        <LineaDeTiempo filas={filas} personas={personas.map(p => p.persona)} colorDe={colorDe} telefono={telefono}
                       resumen={p => `${p.tiendas} ${p.tiendas === 1 ? 'tienda' : 'tiendas'} · ${p.unidades === null ? `${num(p.lineas)} líneas` : `${num(p.unidades)} u`} · ${horaChile(p.desde) || '—'}–${horaChile(p.hasta) || '…'} · ${formatearDuracion(p.minutos)}`}
                       resumenes={personas} />
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 10 }}>
            {personas.map(p => (
              <div key={p.persona} style={{ border: '1px solid #CBD5E1', borderRadius: 10, padding: '9px 12px', background: '#F8FAFC',
                                           borderLeft: `4px solid ${colorDe.get(p.persona)}` }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#0F172A' }}>{p.persona}</div>
                <div style={{ fontSize: 11.5, color: '#64748B' }}>cuenta {p.cuentas.join(' y ') || '—'}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', marginTop: 6, fontSize: 12.5, color: '#334155',
                              fontVariantNumeric: 'tabular-nums' }}>
                  <span><b>{p.tiendas}</b> {p.tiendas === 1 ? 'tienda' : 'tiendas'}</span>
                  <span><b>{num(p.lineas)}</b> líneas</span>
                  <span><b>{unid(p.unidades)}</b> u</span>
                  <span>{horaChile(p.desde) || '—'}–{horaChile(p.hasta) || '…'}</span>
                  <span title="Sin sumar lo que se pisa: dos tandas abiertas a la vez cuentan una vez">
                    <b>{formatearDuracion(p.minutos)}</b> trabajando</span>
                  {p.enCurso > 0 && <span style={{ color: TEAL, fontWeight: 700 }}>{p.enCurso} en curso</span>}
                </div>
              </div>
            ))}
          </div>

          {telefono ? (
            <div style={{ display: 'grid', gap: 8 }}>
              {filas.map(f => (
                <div key={f.ref} data-cg-ref={f.ref} data-cg-cod={f.cod} data-cg-tanda={f.tanda ?? ''} style={{ border: '1px solid #E2E8F0', borderRadius: 10, padding: '8px 10px',
                                                             display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: '2px 10px',
                                                             alignItems: 'baseline', fontVariantNumeric: 'tabular-nums' }}>
                  <b style={{ fontSize: 14 }}>{f.cod}</b>
                  <span style={{ color: '#334155', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombre(f)}</span>
                  <span style={{ fontWeight: 600, textAlign: 'right' }}>{unid(f.unidades, f)}{f.unidades !== null ? ' u' : ''}</span>
                  <span style={{ gridColumn: '1 / -1', fontSize: 12, color: '#475569' }}>
                    {f.tipo && <Marca texto={f.tipo} tono="violeta" titulo={f.origen} primera />}
                    {horaChile(f.asignadoEn) || '—'} → {horaChile(f.validadoEn) || 'en curso'}
                    {f.minutos !== null && <> · {formatearDuracion(f.minutos)}</>}
                    {f.enParalelo && <Marca texto="en paralelo" />}
                    {' · '}{f.registros} líneas
                    {f.fueraDelCalendario && <Marca texto="fuera del calendario" tono="ambar" />}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ overflowX: 'auto', border: '1px solid #E2E8F0', borderRadius: 9 }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13, fontVariantNumeric: 'tabular-nums', minWidth: 680 }}>
                <thead>
                  <tr>
                    {['Tienda', 'Persona · cuenta', 'Tanda', 'Asignado', 'Validado', 'Min', 'Líneas', 'Unid. hoja'].map((h, i) => (
                      <th key={h} style={{ background: '#F1F5F9', color: '#475569', fontSize: 11.5, padding: '7px 9px',
                                           textAlign: i >= 5 ? 'right' : 'left', borderBottom: '1px solid #E2E8F0', whiteSpace: 'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filas.map(f => (
                    <tr key={f.ref} data-cg-ref={f.ref} data-cg-cod={f.cod} data-cg-tanda={f.tanda ?? ''} title={`${f.ref} · ${f.origen}`}>
                      <td style={TDC}>
                        <b>{f.cod}</b>
                        {f.tipo && <Marca texto={f.tipo} tono="violeta" titulo={f.origen} />}
                        {f.fueraDelCalendario && <Marca texto="fuera del calendario" tono="ambar" />}
                      </td>
                      <td style={TDC}>{nombre(f)} <span style={{ color: '#64748B', fontSize: 11.5 }}>· {f.cuenta || '—'}</span></td>
                      <td style={{ ...TDC, color: '#64748B' }}>{f.tanda?.replace(/^BATCH\/DT\//, '') ?? '—'}</td>
                      <td style={TDC}>{horaChile(f.asignadoEn) || '—'}</td>
                      <td style={TDC}>{horaChile(f.validadoEn) || <span style={{ color: TEAL, fontWeight: 700 }}>en curso</span>}</td>
                      <td style={{ ...TDC, textAlign: 'right' }}>{f.minutos ?? '—'}{f.enParalelo && <Marca texto="en paralelo" />}</td>
                      <td style={{ ...TDC, textAlign: 'right' }}>{f.registros}</td>
                      <td style={{ ...TDC, textAlign: 'right' }}>{unid(f.unidades, f)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {filas.length > 0 && (
        <div style={{ fontSize: 12, color: '#475569', lineHeight: 1.55 }}>
          {filas.length} {filas.length === 1 ? 'movimiento' : 'movimientos'} · {num(totalLineas)} líneas
          {conUnidades.length > 0 && <> · {num(totalUnidades)} u como la hoja{conUnidades.length < filas.length ? ' (lo validado)' : ''}</>}
          {conCalendario && !filtrando && (
            sinMovimiento.length === 0
              ? <> · todas las tiendas del calendario tienen movimiento</>
              : <> · <b>sin movimiento:</b> {sinMovimiento.join(', ')}</>
          )}
          {fuera.length > 0 && <> · fuera del calendario: {fuera.join(', ')}</>}
        </div>
      )}
    </div>
  );
}

const TDC = { padding: '6px 9px', borderBottom: '1px solid #EEF2F6', whiteSpace: 'nowrap', color: '#0F172A' } as const;

// Verde azulado: «en paralelo». Ámbar: «fuera del calendario». Violeta: lo que no es el abastecimiento de siempre
// («Agregado helado»), del color de los agregados de la Planilla.
const TONOS = {
  teal: { background: TEAL_FONDO, color: TEAL },
  ambar: { background: '#FEF3C7', color: '#92400E' },
  violeta: { background: '#F5F3FF', color: '#6D28D9' },
} as const;

function Marca({ texto, tono = 'teal', titulo, primera }: {
  texto: string; tono?: keyof typeof TONOS; titulo?: string;
  /** Va al principio de la línea: sin el margen de la izquierda y con uno a la derecha. */
  primera?: boolean;
}) {
  return (
    <span title={titulo} style={{ ...TONOS[tono], marginLeft: primera ? 0 : 6, marginRight: primera ? 6 : 0, fontSize: 10.5,
                                  fontWeight: 600, borderRadius: 4, padding: '1px 5px', whiteSpace: 'nowrap' }}>{texto}</span>
  );
}

/** «Por persona»: una franja del día por persona, con un bloque por tienda. */
function LineaDeTiempo({ filas, personas, colorDe, telefono, resumen, resumenes }: {
  filas: FilaCongelados[];
  personas: string[];
  colorDe: Map<string, string>;
  telefono: boolean;
  resumen: (p: ReturnType<typeof resumenPorPersona>[number]) => string;
  resumenes: ReturnType<typeof resumenPorPersona>;
}) {
  // La escala: de la hora en punto antes de la primera asignación a la hora en punto después de la última
  // validación del día (o de la última asignación, si hay algo en curso).
  const puntos = filas.flatMap(f => [minutosDelDia(horaChile(f.asignadoEn)), minutosDelDia(horaChile(f.validadoEn))])
    .filter((x): x is number => x !== null);
  // Sin ninguna hora (todo sin asignar todavía), la jornada de siempre: el `Math.min` de nada es Infinity.
  const t0 = puntos.length ? Math.floor(Math.min(...puntos) / 60) * 60 : 8 * 60;
  const t1 = puntos.length ? Math.max(t0 + 60, Math.ceil(Math.max(...puntos) / 60) * 60) : 18 * 60;
  const pct = (m: number) => ((m - t0) / (t1 - t0)) * 100;
  const horas = Array.from({ length: (t1 - t0) / 60 + 1 }, (_, i) => t0 + i * 60);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {personas.map(persona => {
        const xs = filas.filter(f => f.persona === persona);
        const c = carriles(xs);
        const nCarriles = Math.max(1, ...[...c.values()].map(v => v + 1));
        const color = colorDe.get(persona) ?? AZUL;
        const p = resumenes.find(r => r.persona === persona);
        return (
          <div key={persona}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '2px 12px', marginBottom: 4 }}>
              <b style={{ color: '#0F172A' }}>{persona}</b>
              {p && <span style={{ fontSize: 12, color: '#475569', fontVariantNumeric: 'tabular-nums' }}>{resumen(p)}</span>}
            </div>
            {telefono ? (
              <div style={{ display: 'grid', gap: 3 }}>
                {xs.map(f => {
                  const a = minutosDelDia(horaChile(f.asignadoEn));
                  const b = minutosDelDia(horaChile(f.validadoEn));
                  return (
                    <div key={f.ref} data-cg-ref={f.ref} data-cg-cod={f.cod} data-cg-tanda={f.tanda ?? ''} style={{ display: 'grid', gridTemplateColumns: '50px 1fr 42px', gap: 6,
                                                                 alignItems: 'center', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                      <b>{f.cod}</b>
                      <div style={{ height: 12, background: '#E2E8F0', borderRadius: 3, position: 'relative' }}>
                        {a !== null && (
                          <i style={{ position: 'absolute', top: 0, bottom: 0, borderRadius: 3, background: color,
                                      left: `${pct(a)}%`, width: `${Math.max(1.5, pct(b ?? a + 1) - pct(a))}%`,
                                      opacity: b === null ? 0.45 : 1 }} />
                        )}
                      </div>
                      <span style={{ color: '#475569' }}>{horaChile(f.asignadoEn) || '—'}</span>
                      {f.tipo && <span style={{ gridColumn: '2 / -1', marginTop: -1 }}><Marca texto={f.tipo} tono="violeta" titulo={f.origen} primera /></span>}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ position: 'relative', height: nCarriles * 22 + 4, background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 6 }}>
                {xs.map(f => {
                  const a = minutosDelDia(horaChile(f.asignadoEn));
                  const b = minutosDelDia(horaChile(f.validadoEn));
                  const carril = c.get(f.ref);
                  if (a === null || b === null || carril === undefined) return null;
                  return (
                    <div key={f.ref} data-cg-ref={f.ref} data-cg-cod={f.cod} data-cg-tanda={f.tanda ?? ''} title={`${f.cod}${f.tipo ? ` · ${f.tipo}` : ''} · ${horaChile(f.asignadoEn)}–${horaChile(f.validadoEn)} · ${f.registros} líneas`}
                         style={{ position: 'absolute', top: 2 + carril * 22, height: 20, left: `${pct(a)}%`, width: `${Math.max(0.6, pct(b) - pct(a))}%`,
                                  backgroundColor: color, color: '#fff', fontSize: 10.5, fontWeight: 600, lineHeight: '20px', padding: '0 3px',
                                  borderRadius: 4, overflow: 'hidden', whiteSpace: 'nowrap', border: '1px solid #fff', boxSizing: 'border-box',
                                  // El agregado, rayado: el bloque es angosto para el nombre, que va al lado del código si cabe.
                                  ...(f.tipo ? { backgroundImage: 'repeating-linear-gradient(135deg, rgba(255,255,255,.28) 0 4px, transparent 4px 8px)' } : {}) }}>
                      {f.cod}{f.tipo && <span style={{ fontWeight: 500 }}> · {f.tipo}</span>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      {!telefono && (
        <div style={{ position: 'relative', height: 16, fontSize: 10.5, color: '#64748B' }}>
          {horas.map(h => (
            <Fragment key={h}>
              <span style={{ position: 'absolute', left: `${pct(h)}%`, transform: 'translateX(-50%)' }}>{String(h / 60).padStart(2, '0')}</span>
            </Fragment>
          ))}
        </div>
      )}
      {!telefono && filas.some(f => f.estado !== 'done') && (
        <p style={{ margin: 0, fontSize: 12, color: '#64748B' }}>Lo que sigue en curso no tiene bloque: aparece al validarse.</p>
      )}
    </div>
  );
}
