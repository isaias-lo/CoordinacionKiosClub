'use client';

// La pestaña «Como la hoja del bono» de Estadísticas (30/12/2026). Maqueta aprobada:
// https://claude.ai/artifact/66yD3BDDoJ1URo2kZut79u. Solo dibuja: los números salen de `bonoComoLaHoja.ts`, que es puro y
// tiene tests. Sin puntos ni monto (decisión del 30/12/2026): siguen en la hoja, para la jefatura.

import { Fragment } from 'react';
import { partirPorEquipo, TEXTO_DEL_AVISO, type Bloque, type FilaBono, type TablaBono } from './bonoComoLaHoja';
import { miles } from './estadisticas';
import { flechaDelBono } from './flechaBono';
import type { EstadoDelBono } from './estadoDelBono';

const dec = (n: number, d = 1) => n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (n: number) => `${Math.round(n * 100)} %`;
const fechaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const CHIP: Record<FilaBono['avisos'][number], { texto: string; clase: string }> = {
  'ritmo-al-piso': { texto: TEXTO_DEL_AVISO['ritmo-al-piso'], clase: 'piso' },
  'horas-bajas': { texto: TEXTO_DEL_AVISO['horas-bajas'], clase: 'horas' },
  'pocas-horas': { texto: TEXTO_DEL_AVISO['pocas-horas'], clase: 'pocas' },
};

export interface VistaBonoProps {
  tabla: TablaBono | null;
  /** Lo que se mira no es un mes calendario: la pestaña lo dice y ofrece verlo. */
  esMes: boolean;
  mesTexto: string;
  onVerMes: () => void;
  desde: string;
  hasta: string;
  periodoHoja: { desde: string; hasta: string } | null;
  /** «el respaldo no se pudo leer»: sin marcas de la jefatura. */
  sinHoja: boolean;
  cargandoHoja: boolean;
  /** El período anterior, para el título de la flecha; `null` sin período anterior. */
  anterior: { desde: string; hasta: string } | null;
  /** Lo que pasa cuando no hay tabla: cargando, falló, sin trabajo… Ver `estadoDelBono.ts`. */
  estado: EstadoDelBono;
  /** Hay una carga en curso: «Ver diciembre» espera. */
  cargando: boolean;
  /** Vuelve a leer el respaldo. */
  onReintentar: () => void;
  /** Las horas de cada persona en el período anterior, por clave. Con menos de 5 no hay flecha: ver `flechaBono.ts`. */
  horasAnteriores: ReadonlyMap<string, number>;
  /** Por qué no se compara con el período anterior; `null` si se puede. */
  impedimento: string | null;

  telefono: boolean;
}

function Chips({ f }: { f: FilaBono }) {
  if (f.avisos.length === 0) return <span className="pk-bchip ok">—</span>;
  return <>{f.avisos.map(a => <span key={a} className={`pk-bchip ${CHIP[a].clase}`}>{CHIP[a].texto}</span>)}</>;
}

/** La regla está en `flechaBono.ts`. El motivo del guion va a la vista: en el teléfono y en una tablet no hay hover. */
function Flecha({ f, horasAnterior, impedimento }: { f: FilaBono; horasAnterior: number | undefined; impedimento: string | null }) {
  const x = flechaDelBono({ cph: f.cph, horas: f.horas, cphAnterior: f.cphAnterior, horasAnterior, impedimento });
  return (
    <>
      <span className={`pk-bflecha ${x.direccion}`}>{x.texto}</span>
      {x.motivo && <span className="pk-bsub">{x.motivo}</span>}
    </>
  );
}

function Horas({ f, conBarra = true }: { f: FilaBono; conBarra?: boolean }) {
  const bajo = f.aLaFecha < 0.8;
  return (
    <>
      {pct(f.cumplimiento)}
      <span className={`pk-bsub${bajo ? ' bajo' : ''}`}>a la fecha {pct(f.aLaFecha)}</span>
      {conBarra && <span className={`pk-bbarra${bajo ? ' bajo' : ''}`}><i style={{ width: `${Math.min(100, Math.round(f.aLaFecha * 100))}%` }} /></span>}
      <span className="pk-bsub">factor {dec(f.factorHoras, 2)}</span>
    </>
  );
}

export default function VistaBono(p: VistaBonoProps) {
  if (!p.esMes) {
    return (
      <div className="pk-alert warn" role="status">
        <span><b>Esta pestaña usa el mes calendario, como el bono.</b> Lo que se mira ahora es del {fechaCorta(p.desde)} al{' '}
          {fechaCorta(p.hasta)}: con un período más corto, la meta y el mínimo no serían los del bono.</span>
        <button type="button" className="pk-btn pri" disabled={p.cargando} onClick={p.onVerMes}>Ver {p.mesTexto}</button>
      </div>
    );
  }
  if (p.estado.clase !== 'listo') {
    return <div className="pk-vacio" role="status"><b>{p.estado.titulo}</b><span>{p.estado.detalle}</span></div>;
  }
  if (!p.tabla) return <div className="pk-vacio" role="status"><span>Leyendo las marcas de la jefatura en el respaldo…</span></div>;
  const t = p.tabla;
  // Solo el equipo en los bloques; los demás, aparte al final (30/12/2026). Ver `partirPorEquipo`.
  const { equipo, fuera } = partirPorEquipo(t);
  const seco = equipo.filter(f => f.bloque === 'Seco');
  const cong = equipo.filter(f => f.bloque === 'Congelados- Chocolate');
  const flecha = (f: FilaBono) => <Flecha f={f} horasAnterior={p.horasAnteriores.get(f.clave)} impedimento={p.impedimento} />;
  const tot = (xs: FilaBono[]) => xs.reduce((s, f) => ({ u: s.u + f.unidades, h: s.h + f.horas }), { u: 0, h: 0 });
  const TS = tot(seco), TC = tot(cong);
  const otroPeriodo = p.periodoHoja && (p.periodoHoja.desde !== p.desde || p.periodoHoja.hasta !== p.hasta);
  const anterior = p.anterior ? `VS ${fechaCorta(p.anterior.desde)} → ${fechaCorta(p.anterior.hasta)}` : 'VS ANTERIOR';

  const avisos = (
    <>
      {p.sinHoja && (
        <div className="pk-alert warn" role="status"><span><b>No se pudo leer el respaldo.</b> Sin las marcas de la jefatura nadie
          aparece como indefinido ni como que termina el mes, y los días especiales valen enteros. Por eso se ven todos los que
          pickearon, también los de otras áreas.</span>
          <button type="button" className="pk-btn" onClick={p.onReintentar}>Reintentar</button></div>
      )}
      {p.cargandoHoja && <div className="pk-alert" role="status"><span>Volviendo a leer las marcas de la jefatura en el respaldo…</span></div>}
      {!p.sinHoja && !p.cargandoHoja && !t.conEquipo && t.filas.length > 0 && (
        <div className="pk-alert" role="status"><span><b>Se ven todos.</b> Nadie tiene todavía «Sí» en «Indefinido» ni en «Termina mes».
          Al marcarlos en «Bono» del respaldo (columnas Q y R), aquí y al imprimir sale solo el equipo.</span></div>
      )}
    </>
  );

  const reglas = (
    <div className="pk-reglas">
      <span><b>Reglas:</b> bono nuevo (desde enero)</span>
      <span><b>Período:</b> {fechaCorta(p.desde)} → {fechaCorta(p.hasta)}, el mes calendario
        {otroPeriodo && p.periodoHoja && <> · <b className="ambar">la hoja tiene {fechaCorta(p.periodoHoja.desde)} → {fechaCorta(p.periodoHoja.hasta)}</b></>}</span>
      <span><b>Meta:</b> 6 h 30 × {dec(t.diasHabiles, 2)} días hábiles = {dec(t.meta)} h</span>
      <span><b>Objetivo CPH:</b> {dec(t.objetivo)}, el promedio de Seco</span>
      <span><b>Mínimo:</b> percentil 20 de Seco que termina el mes</span>
    </div>
  );

  const kpis = (
    <div className="pk-kpis seis">
      <div className="pk-kpi"><span className="l">{t.conEquipo ? 'Personas del equipo' : 'Personas'}</span><span className="v">{equipo.length}</span>
        <span className="pk-plan">{seco.length} Seco · {cong.length} Congelados- Chocolate{fuera.length > 0 && <> · {fuera.length} fuera</>}</span></div>
      <div className="pk-kpi"><span className="l">Unidades hoja</span><span className="v">{miles(TS.u + TC.u)}</span>
        <span className="pk-plan">cada pack cerrado vale 1</span></div>
      <div className="pk-kpi"><span className="l">Horas reales</span><span className="v">{dec(TS.h + TC.h)} <small>h</small></span>
        <span className="pk-plan">cada minuto una vez</span></div>
      <div className="pk-kpi"><span className="l">CPH de Seco</span><span className="v">{TS.h > 0 ? dec(TS.u / TS.h) : '—'}</span>
        <span className="pk-plan">objetivo {dec(t.objetivo)}</span></div>
      <div className="pk-kpi"><span className="l">Meta de horas</span><span className="v">{dec(t.meta)} <small>h</small></span>
        <span className="pk-plan">a la fecha {dec(t.metaALaFecha)} h</span></div>
      <div className={`pk-kpi${t.sinTerminaMes ? ' aviso' : ''}`}><span className="l">Mínimo de unidades</span>
        <span className="v">{miles(t.minimo)}</span>
        <span className="pk-plan">{t.sinTerminaMes ? 'nadie con «Termina mes»: ver Revisión' : 'percentil 20 de Seco'}</span></div>
    </div>
  );

  const lee = (
    <div className="pk-blee">
      <div><b>Cumplimiento de horas.</b> Arriba, el del período, como la hoja: horas ÷ meta, con tope 100 %. Abajo, «a la fecha»:
        contra 6 h 30 por cada día hábil que ya pasó, hoy entero. Debajo, el factor de horas: 0,4 + 0,6 × cumplimiento.</div>
      <div><b>CPH.</b> Unidades hoja ÷ horas reales. Debajo, el factor de ritmo: CPH ÷ objetivo, entre 0,75 y 10. «Ritmo al piso» es 0,75.</div>
      <div><b>Contra el período anterior.</b> El CPH de cada persona contra el suyo del período anterior. Menos de 5 % de
        diferencia se considera igual, y con menos de 5 h en alguno de los dos no se compara.</div>
      <div><b>Lo que no muestra:</b> los puntos y el monto. Siguen en la hoja, para la jefatura.</div>
    </div>
  );

  // Los de fuera del equipo: sus números, aparte y cerrados. No salen al imprimir.
  const deFuera = fuera.length > 0 && (
    <details className="pk-card pk-bfuera">
      <summary className="pk-card-t">Fuera del equipo <span className="pk-bsubt">{fuera.length} {fuera.length === 1 ? 'persona' : 'personas'} sin
        «Sí» en «Indefinido» ni en «Termina mes»: otras áreas, practicantes o apoyos. No salen al imprimir; sus números
        también están en «Todo» del respaldo.</span></summary>
      <div className="pk-bscroll">
        <table className="pk-tabla pk-btabla">
          <thead><tr><th>PERSONA</th><th>BLOQUE</th><th className="n">UNIDADES HOJA</th><th className="n">HORAS REALES</th><th className="n">CPH</th></tr></thead>
          <tbody>
            {fuera.map(f => (
              <tr key={f.clave}>
                <td className="nom">{f.persona}</td><td>{f.bloque}</td><td className="n">{miles(f.unidades)}</td>
                <td className="n">{dec(f.horas, 2)}</td><td className="n">{miles(f.cph)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );

  if (p.telefono) {
    const tarjeta = (f: FilaBono, i: number, total: number, conHoras: boolean) => (
      <div key={f.clave} className="pk-btarjeta">
        <div className="t1"><span className="pu">{i + 1}</span><b>{f.persona}</b></div>
        <div className="g"><b>{miles(f.unidades)}</b><span>unidades hoja · {total > 0 ? dec((f.unidades / total) * 100) : '0'} % del bloque</span></div>
        {conHoras && <span className={`pk-bbarra ancho${f.aLaFecha < 0.8 ? ' bajo' : ''}`}><i style={{ width: `${Math.min(100, Math.round(f.aLaFecha * 100))}%` }} /></span>}
        <div className="tres">
          <span>Horas<b>{dec(f.horas, 2)}</b>{conHoras && <span className={`s${f.aLaFecha < 0.8 ? ' bajo' : ''}`}>a la fecha {pct(f.aLaFecha)}</span>}</span>
          <span>CPH<b>{miles(f.cph)}</b>{conHoras && <span className="s">×{dec(f.factorRitmo, 2)}</span>}</span>
          <span>{conHoras ? <>Mínimo<b>{f.cumpleMinimo ? 'Sí' : 'No'}</b></> : <>Vs anterior<b>{flecha(f)}</b></>}</span>
        </div>
        {f.avisos.length > 0 && <div><Chips f={f} /></div>}
      </div>
    );
    return (
      <div className="pk-bono">
        {avisos}{reglas}{kpis}
        <h3 className="pk-btitulo">Bloque principal · Seco <span>{seco.length}</span></h3>
        <div className="pk-btarjetas">{seco.map((f, i) => tarjeta(f, i, TS.u, true))}</div>
        <h3 className="pk-btitulo">Congelados- Chocolate <span>{cong.length}</span></h3>
        <div className="pk-btarjetas">{cong.map((f, i) => tarjeta(f, i, TC.u, false))}</div>
        {deFuera}
        {lee}
      </div>
    );
  }

  const bloque = (titulo: string, sub: string, xs: FilaBono[], T: { u: number; h: number }, b: Bloque) => (
    <div className="pk-card">
      <div className="pk-card-t">{titulo} <span className="pk-bsubt">{sub}</span></div>
      <div className="pk-bscroll">
        <table className="pk-tabla pk-btabla">
          <thead>
            <tr>
              <th>#</th><th>PERSONA</th><th className="n">UNIDADES HOJA</th><th className="n">APORTE</th><th className="n">HORAS REALES</th>
              {b === 'Seco' && <th className="n">CUMPL. HORAS</th>}
              <th className="n">CPH</th>
              {b === 'Seco' && <th className="n">MÍNIMO</th>}
              <th className="n">{anterior}</th><th>QUÉ MIRAR</th>
            </tr>
          </thead>
          <tbody>
            {xs.map((f, i) => (
              <Fragment key={f.clave}>
                <tr>
                  <td className="pu">{i + 1}</td>
                  <td className="nom">{f.persona}</td>
                  <td className="n">{miles(f.unidades)}</td>
                  <td className="n">{T.u > 0 ? dec((f.unidades / T.u) * 100) : '0'} %</td>
                  <td className="n">{dec(f.horas, 2)}</td>
                  {b === 'Seco' && <td className="n"><Horas f={f} /></td>}
                  <td className="n">{miles(f.cph)}{b === 'Seco' && <span className="pk-bsub">×{dec(f.factorRitmo, 2)}</span>}</td>
                  {b === 'Seco' && <td className="n">{f.cumpleMinimo ? 'Sí' : <span className="pk-bno">No</span>}</td>}
                  <td className="n">{flecha(f)}</td>
                  <td><Chips f={f} /></td>
                </tr>
              </Fragment>
            ))}
            <tr className="tot">
              <td /><td>TOTAL</td><td className="n">{miles(T.u)}</td><td className="n">100 %</td><td className="n">{dec(T.h, 2)}</td>
              {b === 'Seco' && <td />}
              <td className="n">{T.h > 0 ? dec(T.u / T.h) : '—'}{b === 'Seco' && <span className="pk-bsub">objetivo {dec(t.objetivo)}</span>}</td>
              {b === 'Seco' && <td />}
              <td /><td />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="pk-bono">
      {avisos}{reglas}{kpis}
      {bloque('Bloque principal · Seco', `${seco.length} personas, ordenadas como la hoja: por unidades`, seco, TS, 'Seco')}
      {bloque('Congelados- Chocolate', `${cong.length} personas · se paga por unidades, sin factores: la meta de horas no le cambia nada`,
        cong, TC, 'Congelados- Chocolate')}
      {deFuera}
      {lee}
    </div>
  );
}
