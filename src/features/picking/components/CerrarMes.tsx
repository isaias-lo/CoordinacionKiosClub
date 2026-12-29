'use client';

// «Cerrar el mes» en el respaldo, en el cuadro de «Registrar en olas», al lado de «Copiar el día al respaldo».
// Dibujo aprobado por el coordinador el 29/12/2026: un botón, y al tocarlo la confirmación con el mes, la pestaña de
// los históricos y a quién se saca de la P. Las reglas viven en el servidor (`/api/respaldo-productividad/cerrar-mes`).

import { useState } from 'react';

interface Vista { puede: boolean; motivo?: string; pestana: string; mes: string; desde: string; hasta: string; sacar: string[] }
type Estado =
  | { paso: 'inicio' }
  | { paso: 'cargando' }
  | { paso: 'vista'; vista: Vista }
  | { paso: 'cerrando'; vista: Vista }
  | { paso: 'listo'; pestana: string; sacados: string[]; url: string }
  | { paso: 'error'; error: string };

const BOTON = { font: 'inherit', fontSize: 12.5, fontWeight: 700, borderRadius: 8, padding: '6px 12px', cursor: 'pointer' } as const;
const SEC = { ...BOTON, background: '#fff', color: '#334155', border: '1px solid #CBD5E1' } as const;
const PRI = { ...BOTON, background: '#1E293B', color: '#fff', border: '1px solid #1E293B' } as const;
const CAJA = { margin: '0 0 14px', padding: '11px 13px', borderRadius: 10, fontSize: 12.5, lineHeight: 1.6 } as const;
const dmy = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

export function CerrarMes() {
  const [e, setE] = useState<Estado>({ paso: 'inicio' });

  const abrir = async () => {
    setE({ paso: 'cargando' });
    try {
      const r = await fetch('/api/respaldo-productividad/cerrar-mes');
      const j = await r.json().catch(() => ({})) as { ok?: boolean; vista?: Vista; error?: string };
      if (!r.ok || !j.ok || !j.vista) throw new Error(j.error ?? `No se pudo leer el respaldo (error ${r.status})`);
      setE({ paso: 'vista', vista: j.vista });
    } catch (err) { setE({ paso: 'error', error: err instanceof Error ? err.message : 'No se pudo leer el respaldo' }); }
  };

  const cerrar = async (vista: Vista) => {
    setE({ paso: 'cerrando', vista });
    try {
      const r = await fetch('/api/respaldo-productividad/cerrar-mes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pestana: vista.pestana }),
      });
      const j = await r.json().catch(() => ({})) as { ok?: boolean; pestana?: string; sacados?: string[]; url?: string; error?: string };
      if (!r.ok || !j.ok) throw new Error(j.error ?? `No se pudo cerrar el mes (error ${r.status})`);
      setE({ paso: 'listo', pestana: j.pestana ?? vista.pestana, sacados: j.sacados ?? [], url: j.url ?? '' });
    } catch (err) { setE({ paso: 'error', error: err instanceof Error ? err.message : 'No se pudo cerrar el mes' }); }
  };

  if (e.paso === 'inicio' || e.paso === 'cargando') {
    return (
      <div style={{ margin: '0 0 14px', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, color: '#475569' }}>
        <span>Al terminar un mes, guarda «Bono» en «Bono Picking · históricos».</span>
        <button type="button" onClick={abrir} disabled={e.paso === 'cargando'} style={SEC}>
          {e.paso === 'cargando' ? 'Revisando…' : 'Cerrar el mes'}
        </button>
      </div>
    );
  }
  if (e.paso === 'error') {
    return (
      <div role="alert" style={{ ...CAJA, background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B' }}>
        {e.error}
        <div style={{ marginTop: 8 }}><button type="button" onClick={() => setE({ paso: 'inicio' })} style={SEC}>Entendido</button></div>
      </div>
    );
  }
  if (e.paso === 'listo') {
    return (
      <div role="status" style={{ ...CAJA, background: '#F0FDF4', border: '1px solid #BBF7D0', color: '#14532D' }}>
        <strong>Mes cerrado.</strong> «Bono» quedó guardado en «Bono Picking · históricos», pestaña «{e.pestana}».
        {e.sacados.length > 0 ? <> Salieron de la P: {e.sacados.join(', ')}.</> : <> Nadie estaba en «No»: la P quedó igual.</>}
        {e.url && <> <a href={e.url} target="_blank" rel="noreferrer" style={{ color: '#166534', fontWeight: 700 }}>Abrir los históricos</a></>}
      </div>
    );
  }
  const v = e.vista;
  if (!v.puede) {
    return (
      <div role="status" style={{ ...CAJA, background: '#F8FAFC', border: '1px solid #E2E8F0', color: '#334155' }}>
        <strong>Todavía no se puede cerrar.</strong> {v.motivo}
        <div style={{ marginTop: 8 }}><button type="button" onClick={() => setE({ paso: 'inicio' })} style={SEC}>Entendido</button></div>
      </div>
    );
  }
  return (
    <div role="group" aria-label={`Cerrar ${v.mes}`} style={{ ...CAJA, background: '#FFFBEB', border: '1px solid #FDE68A', color: '#78350F' }}>
      <div style={{ fontWeight: 800, color: '#0F172A', marginBottom: 4 }}>Cerrar {v.mes} ({dmy(v.desde)} → {dmy(v.hasta)})</div>
      <ul style={{ margin: 0, paddingLeft: 17, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <li>Se copia «Bono» tal como está, solo valores, a «Bono Picking · históricos», pestaña «{v.pestana}».</li>
        <li>{v.sacar.length > 0
          ? <>Después se sacan de la columna P {v.sacar.length === 1 ? 'la persona marcada' : `las ${v.sacar.length} personas marcadas`} «No» en Termina mes: {v.sacar.join(', ')}.</>
          : <>Nadie está marcado «No» en Termina mes: la P queda igual.</>}</li>
        <li>Se puede hacer una sola vez por mes.</li>
      </ul>
      <div style={{ marginTop: 10, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" onClick={() => setE({ paso: 'inicio' })} disabled={e.paso === 'cerrando'} style={SEC}>Cancelar</button>
        <button type="button" onClick={() => void cerrar(v)} disabled={e.paso === 'cerrando'} style={{ ...PRI, opacity: e.paso === 'cerrando' ? 0.6 : 1 }}>
          {e.paso === 'cerrando' ? 'Cerrando…' : 'Cerrar el mes'}
        </button>
      </div>
    </div>
  );
}
