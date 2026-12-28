'use client';

// Estadísticas en el teléfono: una tarjeta por persona, en el orden y con los puestos de la tabla de escritorio
// (28/12/2026). Qué dice cada tarjeta y por qué tarjetas: `tarjetaEstadisticas.ts`. La vista que las muestra es
// `VistaEstadisticas` con `telefono`.

import type { ReactNode } from 'react';
import type { PickerStatRow } from '../picking-types';
import type { TablaOrdenada } from './puestosTabla';
import { datosDeTarjeta } from './tarjetaEstadisticas';
import type { NotaDeCelda } from './notasDeCelda';

interface Props {
  tabla: TablaOrdenada<PickerStatRow>;
  /** El SKU por hora más alto entre los que tienen puesto: el largo completo de la barra. */
  maxSku: number;
  nombre: (r: PickerStatRow) => string;
  /** La flecha contra el período anterior. `null` = no hay período anterior con qué comparar. */
  flecha: ((r: PickerStatRow) => ReactNode) | null;
  /** Abre sus pedidos, como tocar el nombre en la tabla. Sin esto la tarjeta no se puede tocar. */
  onAbrir?: (r: PickerStatRow) => void;
}

const notas = (ns: NotaDeCelda[]) =>
  ns.map(n => <span key={n.texto} className="pk-plan" title={n.titulo}>{n.texto}</span>);

export function TarjetasEstadisticas({ tabla, maxSku, nombre, flecha, onAbrir }: Props) {
  const tarjeta = (r: PickerStatRow, puesto: number | null) => {
    const d = datosDeTarjeta(r, puesto !== null, maxSku);
    // Los tres primeros se marcan por su NÚMERO, como en la tabla: con un empate en el segundo, la cuarta
    // tarjeta también es un segundo puesto.
    const marca = puesto === null ? ' vacio' : puesto === 1 ? ' p1' : puesto <= 3 ? ' p3' : '';
    const nv = r.noValidadasATiempo ?? 0;
    const contenido = (
      <>
        <span className="t1">
          <span className={`pk-puesto${marca}`} aria-hidden="true">{puesto ?? ''}</span>
          <b className="nom">{nombre(r)}{r.apoyo && <span className="pk-apoyo-tag">APOYO</span>}</b>
          {flecha && <span className="vs">{flecha(r)}</span>}
        </span>
        {nv > 0 && (
          <span className="pk-novalidada" title="Tandas abiertas más de 7 h: sus SKU y unidades suman, su tiempo no. El detalle está más abajo.">
            {nv} {nv === 1 ? 'no validada' : 'no validadas'} a tiempo
          </span>
        )}
        <span className="grande"><b>{d.skuPorHora}</b><span>SKU por hora · {d.porSku} por SKU</span></span>
        {d.barra !== null && <span className="barra" aria-hidden="true"><i style={{ width: `${d.barra}%` }} /></span>}
        <span className="tres">
          <span>U/h<b>{d.uh}</b>{notas(d.notasUh)}</span>
          <span>Operaciones<b>{d.ops}</b></span>
          <span>Horas<b>{d.horas}</b>{notas(d.notasHoras)}</span>
        </span>
      </>
    );
    const clase = `pk-tarjeta${puesto === null ? ' sin-puesto' : ''}`;
    return onAbrir
      ? <button key={r.name} type="button" className={clase} title="Ver sus pedidos y cómo se supo quién los hizo"
                onClick={() => onAbrir(r)}>{contenido}</button>
      : <div key={r.name} className={clase}>{contenido}</div>;
  };

  return (
    <div className="pk-tarjetas" aria-label="Estadísticas por picker">
      {tabla.conPuesto.map(({ fila, puesto }) => tarjeta(fila, puesto))}
      {tabla.sinPuesto.length > 0 && (
        // Siguen a la vista, como en la tabla: escondidas, los totales de arriba no calzarían con las tarjetas.
        <p className="pk-tarjetas-sep">
          Con pocas operaciones · menos de {tabla.minOps} con hora de asignación, sin puesto
        </p>
      )}
      {tabla.sinPuesto.map(r => tarjeta(r, null))}
    </div>
  );
}
