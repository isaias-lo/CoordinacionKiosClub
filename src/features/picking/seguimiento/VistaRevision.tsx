'use client';

// La pestaña «Revisión» de Estadísticas (30/12/2026): lo que hay que mirar en el período, con quién lo arregla y dónde,
// y la tarjeta de los packs que la hoja del bono no reconoce, con «Copiar lista» para mandársela a quien corrige los
// productos en Odoo. Maquetas aprobadas: https://claude.ai/artifact/66yD3BDDoJ1URo2kZut79u y
// https://claude.ai/artifact/TVZJA2R2Kg25N3RuGoohmZ. Solo dibuja: la lista sale de `revisionDelPeriodo.ts` y los packs
// de `packsSinReconocer.ts`, los dos puros y con tests.

import { useMemo, useRef, useState } from 'react';
import { firmasDe, type GrupoRevision, type ItemRevision } from './revisionDelPeriodo';
import {
  estadoDelPack, ordenarPacks, textoParaCopiar, type EstadoDelPack, type PackSinReconocer, type UsoDelPack,
} from './packsSinReconocer';
import { miles } from './estadisticas';

const GRUPOS: Array<{ k: GrupoRevision; titulo: string }> = [
  { k: 'jefatura', titulo: 'Para la jefatura' }, { k: 'tu', titulo: 'Para ti' }, { k: 'bien', titulo: 'Bien' },
];
const ESTADO: Record<EstadoDelPack, { texto: string; clase: string }> = {
  uno: { texto: 'Cuenta de a uno', clase: 'uno' }, ok: { texto: 'Sin efecto', clase: 'ok' },
  quieto: { texto: 'Sin movimiento', clase: 'quieto' },
};
const fecha = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : 'nunca');

export interface VistaRevisionProps {
  grupos: Record<GrupoRevision, ItemRevision[]> | null;
  cargando: boolean;
  /** El respaldo no se pudo leer: la lista queda corta y se dice. */
  sinHoja: boolean;
  packs: PackSinReconocer[] | null;
  packsError: boolean;
  /** Lo del período, por suelto. `null` sin las unidades como la hoja. */
  uso: Record<string, UsoDelPack> | null;
  /** «diciembre 2026». */
  periodoTexto: string;
  hoy: string;
  telefono: boolean;
  /** «Ya revisado» (30/12/2026): da por revisadas esas firmas en este equipo. Ver `revisadosGuardados.ts`. */
  onRevisar?: (firmas: string[]) => void;
  /** Cuántos avisos o días no salen porque se dieron por revisados. */
  revisados?: number;
  onVolverAMostrar?: () => void;
  /** Vuelve a leer el respaldo. */
  onReintentar?: () => void;
}

function TarjetaPacks({ packs, uso, periodoTexto, hoy, telefono }: {
  packs: PackSinReconocer[]; uso: Record<string, UsoDelPack> | null; periodoTexto: string; hoy: string; telefono: boolean;
}) {
  const [verQuietos, setVerQuietos] = useState(false);
  const [aviso, setAviso] = useState('');
  const textoRef = useRef<HTMLPreElement>(null);
  const detallesRef = useRef<HTMLDetailsElement>(null);
  const usoDe = useMemo(() => new Map(Object.entries(uso ?? {}).map(([k, v]) => [Number(k), v])), [uso]);
  const ordenados = useMemo(() => ordenarPacks(packs, usoDe), [packs, usoDe]);
  const estado = (p: PackSinReconocer) => estadoDelPack(p, usoDe.get(p.productoId));
  const quietos = ordenados.filter(p => estado(p) === 'quieto');
  const visibles = verQuietos ? ordenados : ordenados.filter(p => estado(p) !== 'quieto');
  const conEfecto = ordenados.filter(p => estado(p) === 'uno' && (usoDe.get(p.productoId)?.deMas ?? 0) > 0);
  const deMas = conEfecto.reduce((s, p) => s + (usoDe.get(p.productoId)?.deMas ?? 0), 0);
  const texto = useMemo(() => textoParaCopiar(packs, usoDe, periodoTexto, hoy), [packs, usoDe, periodoTexto, hoy]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setAviso('Lista copiada');
    } catch {
      // Sin permiso para el portapapeles: se abre el texto y se deja seleccionado para Ctrl+C.
      if (detallesRef.current) detallesRef.current.open = true;
      const sel = window.getSelection();
      if (sel && textoRef.current) { const r = document.createRange(); r.selectNodeContents(textoRef.current); sel.removeAllRanges(); sel.addRange(r); }
      setAviso('Texto seleccionado: cópialo con Ctrl+C');
    }
    window.setTimeout(() => setAviso(''), 3000);
  };

  const codigo = (p: PackSinReconocer) => (p.codigoPack ? <code>{p.codigoPack}</code> : <span className="pk-rsin">sin código</span>);
  const chip = (p: PackSinReconocer) => {
    const e = ESTADO[estado(p)];
    return <span className={`pk-rchip ${e.clase}`} title={p.motivo}>{e.texto}</span>;
  };

  return (
    <section className="pk-card pk-rpacks" aria-labelledby="pk-rpacks-t">
      <div className="pk-card-t" id="pk-rpacks-t">Packs que la hoja del bono no reconoce</div>
      <div className="pk-rpacks-cuerpo">
        <p className="pk-rres">
          {uso === null
            ? <>Lo del período sale con las unidades como la hoja, que no llegaron: la lista va sin movimientos.</>
            : <>En {periodoTexto} se movieron <b>{ordenados.length - quietos.length}</b> de estos packs. En <b>{conEfecto.length}</b> la
              hoja contó de a una: <b>{miles(deMas)} unidades de más</b>. Otros {quietos.length} tienen el código mal pero no se mueven.</>}
        </p>
        <div className="pk-racciones">
          <button type="button" className="pk-btn pri" onClick={() => void copiar()}>Copiar lista</button>
          <button type="button" className="pk-btn" aria-pressed={verQuietos} onClick={() => setVerQuietos(v => !v)}>
            {verQuietos ? 'Ocultar los que no se mueven' : `Mostrar también los ${quietos.length} sin movimiento`}
          </button>
          <span role="status" aria-live="polite" className="pk-raviso">{aviso}</span>
        </div>
        {telefono ? (
          <div className="pk-rtarjetas">
            {visibles.map(p => {
              const u = usoDe.get(p.productoId);
              return (
                <div key={`${p.productoId}-${p.n}-${p.codigoPack ?? ''}`} className="pk-rtarjeta">
                  <div className="f">{codigo(p)}{chip(p)}</div>
                  <div className="nom">{p.nombrePack}</div>
                  <div className="d">Pack de {p.n} · suelto {p.codigoSuelto ? <code>{p.codigoSuelto}</code> : '—'} · {p.motivo}</div>
                  <div className="f d"><span>{u ? `${u.movs} mov · ${miles(u.unidades)} u` : 'sin movimiento'}</span>
                    <span className={u && u.deMas > 0 ? 'mas' : 'cero'}>{u && u.deMas > 0 ? `+${miles(u.deMas)} de más` : 'nada de más'}</span></div>
                  <div className="d">Última vez: {fecha(p.ultimaVez)}</div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="pk-bscroll">
            <table className="pk-tabla pk-rtabla">
              <thead><tr>
                <th>CÓDIGO DEL PACK</th><th>PRODUCTO</th><th className="n">U/PACK</th><th>SUELTO</th><th className="n">MOV.</th>
                <th className="n">UNIDADES</th><th className="n">DE MÁS</th><th>ÚLTIMA VEZ</th><th>ESTADO</th>
              </tr></thead>
              <tbody>
                {visibles.map(p => {
                  const u = usoDe.get(p.productoId);
                  return (
                    <tr key={`${p.productoId}-${p.n}-${p.codigoPack ?? ''}`}>
                      <td>{codigo(p)}</td><td className="nom">{p.nombrePack}</td><td className="n">{p.n}</td>
                      <td>{p.codigoSuelto ? <code>{p.codigoSuelto}</code> : '—'}</td>
                      <td className="n">{u?.movs ?? 0}</td><td className="n">{miles(u?.unidades ?? 0)}</td>
                      <td className={`n ${u && u.deMas > 0 ? 'mas' : 'cero'}`}>{u && u.deMas > 0 ? `+${miles(u.deMas)}` : '0'}</td>
                      <td>{fecha(p.ultimaVez)}</td><td>{chip(p)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <details ref={detallesRef} className="pk-rdet">
          <summary>Ver el texto que se copia</summary>
          <pre ref={textoRef}>{texto}</pre>
        </details>
        <details className="pk-rdet">
          <summary>Cómo se arma esta lista</summary>
          <ol>
            <li>Sola, desde la lista de materiales de Odoo: las listas de un solo componente que juntan más de una unidad son packs.</li>
            <li>El código interno del producto pack no termina en P (pack) ni en M (master), o no tiene: la hoja no lo reconoce y cuenta de a uno.</li>
            <li>Se dejan fuera las porciones de Skoop (el código del suelto lleva «SKP»): no son cajas.</li>
            <li>Si el suelto ya tiene otro pack bien codificado del mismo tamaño, el error no cambia el conteo («Sin efecto»).</li>
            <li>Los movimientos son los de Picking validados en el período que se está mirando.</li>
          </ol>
        </details>
      </div>
    </section>
  );
}

export default function VistaRevision(p: VistaRevisionProps) {
  return (
    <div className="pk-revision">
      {p.sinHoja && (
        <div className="pk-alert warn" role="status"><span><b>No se pudo leer el respaldo.</b> La lista sale sin lo que dice la hoja:
          no se sabe quién falta por marcar, qué días faltan por copiar ni los días especiales.</span>
          {p.onReintentar && <button type="button" className="pk-btn" onClick={p.onReintentar}>Reintentar</button>}</div>
      )}
      {p.cargando && !p.grupos && <div className="pk-vacio"><span>Revisando el período…</span></div>}
      {p.grupos && GRUPOS.map(({ k, titulo }) => (
        p.grupos![k].length === 0 ? null : (
          <div key={k} className="pk-rgrupo">
            <h3>{titulo} · {p.grupos![k].length}</h3>
            {p.grupos![k].map(i => (
              <div key={i.id} className={`pk-ritem ${k}`}>
                <div className="cab">
                  <b>{i.titulo}</b>
                  {/* Lo que está bien no se marca: no hay nada que resolver. */}
                  {k !== 'bien' && p.onRevisar && firmasDe(i).length > 0 && (
                    <button type="button" className="pk-btn pk-rrev" onClick={() => p.onRevisar!(firmasDe(i))}
                      title="Deja de mostrar este aviso en este equipo. Vuelve solo si sus números cambian.">
                      {i.dias && i.dias.length > 1 ? 'Ya revisados todos' : 'Ya revisado'}
                    </button>
                  )}
                </div>
                <span className="tx">{i.texto}</span>
                {/* Con varios días, cada uno se da por revisado aparte: el 21/12 corregido a mano, el 22 todavía no. */}
                {k !== 'bien' && p.onRevisar && i.dias && i.dias.length > 1 && (
                  <div className="pk-rdias" role="group" aria-label="Dar un día por revisado">
                    {i.dias.map(d => (
                      <button key={d.firma} type="button" className="pk-rdia" onClick={() => p.onRevisar!([d.firma])}
                        title={`Dar el ${d.texto} por revisado`}>
                        {d.texto} <span aria-hidden="true">✓</span>
                      </button>
                    ))}
                  </div>
                )}
                {i.donde && <span className="donde"><b>Dónde:</b> {i.donde}</span>}
              </div>
            ))}
          </div>
        )
      ))}
      {!!p.revisados && p.revisados > 0 && (
        <p className="pk-rrevisados">
          {p.revisados === 1 ? 'Un aviso o día no sale' : `${p.revisados} avisos o días no salen`} porque se
          {p.revisados === 1 ? ' dio' : ' dieron'} por revisados en este equipo.{' '}
          {p.onVolverAMostrar && <button type="button" className="pk-btn" onClick={p.onVolverAMostrar}>Volver a mostrarlos</button>}
        </p>
      )}
      {p.packs && p.packs.length > 0 && (
        <TarjetaPacks packs={p.packs} uso={p.uso} periodoTexto={p.periodoTexto} hoy={p.hoy} telefono={p.telefono} />
      )}
      {p.packsError && (
        <div className="pk-alert warn" role="status"><span>La lista de packs no llegó de Odoo. El resto de la revisión está al día.</span></div>
      )}
    </div>
  );
}
