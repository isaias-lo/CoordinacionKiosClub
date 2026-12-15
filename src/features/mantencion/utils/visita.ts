// «Ingresar visita»: Jesús recorre una tienda y anota varias cosas de una vez. Módulo puro.
//
// En su planilla, el 27% de las tareas llegó así: grupos de 3 o más para la misma tienda el mismo
// día (el más grande, 11). El formulario de una solicitud a la vez, con foto obligatoria, no sirve
// para eso. Cada línea se manda como una solicitud normal con `origen = visita` y su propio
// `clientOpId`, así que un reintento no la duplica.

import { esCategoriaTaller, piezaDesdeCampos, type CamposPieza, type PiezaValida } from './piezas';

export interface LineaVisita {
  /** Id estable de la línea: también es su `clientOpId`. */
  clave: string;
  descripcion: string;
  categoria: string;
  medidas: CamposPieza;
}

/** Una línea lista para enviar, o qué le falta. */
export function revisarLinea(l: LineaVisita):
  { ok: true; descripcion: string; categoria: string; piezas: PiezaValida[] } | { ok: false; falta: string } {
  const descripcion = l.descripcion.trim();
  if (!descripcion) return { ok: false, falta: 'qué hay que hacer' };
  const categoria = l.categoria.trim();
  if (!esCategoriaTaller(categoria)) return { ok: true, descripcion, categoria, piezas: [] };
  const p = piezaDesdeCampos(l.medidas);
  if (!p.ok) return { ok: false, falta: p.falta };
  return { ok: true, descripcion, categoria, piezas: [p.pieza] };
}

/** Las líneas que se van a mandar: una línea en blanco es una que sobró, no un error. */
export function lineasParaEnviar<T extends LineaVisita>(lineas: readonly T[]): T[] {
  return lineas.filter(l => l.descripcion.trim() !== '');
}
