'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { processPhoto } from '@/features/auditoria/utils/photos';
import { crearSolicitud } from '../apiCliente';
import { encolarSolicitud, type CuerpoSolicitud } from '../colaMantencion';
import { aDataUrl, nuevoId } from '../navegador';
import { leerFotos } from '../utils/fotos';
import { MAX_FOTOS } from '../utils/validarSolicitud';
import { CAMPOS_PIEZA_VACIOS, esCategoriaTaller } from '../utils/piezas';
import { lineasParaEnviar, revisarLinea, type LineaVisita } from '../utils/visita';
import type { TiendaMant } from '../tipos';
import { Aviso, Tarjeta, estiloCampo } from '../ui';
import { CamposPiezaForm } from '../CamposPieza';

interface FotoLocal { id: string; file: File; previewUrl: string }
interface Linea extends LineaVisita { fotos: FotoLocal[]; error: string | null }

const lineaNueva = (): Linea => ({
  clave: nuevoId(), descripcion: '', categoria: '', medidas: CAMPOS_PIEZA_VACIOS, fotos: [], error: null,
});

/**
 * «Ingresar visita»: varias solicitudes de una vez para un lugar, con la foto opcional. Mockup
 * aprobado «5 · Panel: visita, en espera y taller». La lógica de cada línea vive en `utils/visita.ts`.
 *
 * Se mandan de a una, en orden. La que entra sale de la lista; la que el servidor rechaza se queda
 * con su motivo; la que no llega por falta de señal se guarda en la cola offline (con el mismo
 * `clientOpId`) y sale sola. Nunca un «listo» por algo que no se guardó.
 */
export function Visita({ tiendas, categorias, alCambiar }: { tiendas: TiendaMant[]; categorias: string[]; alCambiar: () => void }) {
  const [lugar, setLugar] = useState('');
  const [lineas, setLineas] = useState<Linea[]>(() => [lineaNueva()]);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ tono: 'ok' | 'aviso' | 'error'; texto: string } | null>(null);

  // Las vistas previas son URLs de objeto: se liberan al salir, o el celular se queda sin memoria.
  const lineasRef = useRef(lineas);
  lineasRef.current = lineas;
  useEffect(() => () => { lineasRef.current.forEach(l => l.fotos.forEach(f => URL.revokeObjectURL(f.previewUrl))); }, []);

  const cambiar = (clave: string, c: Partial<Linea>) =>
    setLineas(prev => prev.map(l => (l.clave === clave ? { ...l, ...c, error: null } : l)));
  const quitar = (clave: string) => setLineas(prev => {
    prev.find(l => l.clave === clave)?.fotos.forEach(f => URL.revokeObjectURL(f.previewUrl));
    const quedan = prev.filter(l => l.clave !== clave);
    return quedan.length ? quedan : [lineaNueva()];
  });

  const nombreLugar = tiendas.find(t => t.codigo === lugar)?.nombre ?? lugar;
  const aEnviar = lineasParaEnviar(lineas);

  const ingresar = async () => {
    if (!lugar || aEnviar.length === 0 || enviando) return;
    setEnviando(true);
    setResultado(null);
    let entraron = 0;
    let guardadas = 0;
    const conError = new Map<string, string>();
    const listas = new Set<string>();
    try {
      for (const l of aEnviar) {
        const r = revisarLinea(l);
        if (!r.ok) { conError.set(l.clave, `Falta ${r.falta}.`); continue; }
        const fotos = await Promise.all(l.fotos.map(f => aDataUrl(f.file)));
        const chequeo = leerFotos(fotos);
        if (!chequeo.ok) { conError.set(l.clave, chequeo.errores.join('. ')); continue; }
        const cuerpo: CuerpoSolicitud = {
          codigoTienda: lugar, categoria: r.categoria, descripcion: r.descripcion, fotos, clientOpId: l.clave,
          origen: 'visita', ...(r.piezas.length ? { piezas: r.piezas } : {}),
        };
        const res = typeof navigator !== 'undefined' && !navigator.onLine
          ? { ok: false as const, red: true, error: 'Sin conexión' }
          : await crearSolicitud(cuerpo);
        if (res.ok) { entraron++; listas.add(l.clave); continue; }
        if (res.red && await encolarSolicitud({ cuerpo, vista: { nombreTienda: nombreLugar, creadaEn: new Date().toISOString() } })) {
          guardadas++; listas.add(l.clave); continue;
        }
        conError.set(l.clave, res.red ? 'No se pudo enviar ni guardar en el celular.' : res.error);
      }
    } catch (e) {
      // Lo que ya entró queda fuera de la lista (ver `finally`); se avisa que el resto se cortó.
      setResultado({ tono: 'error', texto: `Se cortó el envío: ${e instanceof Error ? e.message : 'error'}. Revisa las líneas que quedan.` });
      return;
    } finally {
      setLineas(prev => {
        prev.filter(l => listas.has(l.clave)).forEach(l => l.fotos.forEach(f => URL.revokeObjectURL(f.previewUrl)));
        const quedan = prev.filter(l => !listas.has(l.clave)).map(l => ({ ...l, error: conError.get(l.clave) ?? l.error }));
        return quedan.length ? quedan : [lineaNueva()];
      });
      setEnviando(false);
    }
    const partes: string[] = [];
    if (entraron) partes.push(`${entraron} ${entraron === 1 ? 'solicitud ingresada' : 'solicitudes ingresadas'} en ${nombreLugar}`);
    if (guardadas) partes.push(`${guardadas} guardadas en el celular, salen solas al volver la señal`);
    if (conError.size) partes.push(`${conError.size} con un problema: está marcado en cada línea`);
    setResultado({
      tono: conError.size ? (entraron || guardadas ? 'aviso' : 'error') : guardadas ? 'aviso' : 'ok',
      texto: `${partes.join('. ')}.${entraron ? ' Aparecen en «Por revisar».' : ''}`,
    });
    if (entraron) alCambiar();
  };

  return (
    <div className="space-y-4">
      <p className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
        Para cuando recorres una tienda y anotas varias cosas: una línea por trabajo. Para ti la foto es opcional; la tienda
        sí la sube siempre. Quedan a tu nombre, marcadas «en visita».
      </p>
      {resultado && <Aviso tono={resultado.tono}>{resultado.texto}</Aviso>}

      <Tarjeta className="space-y-2">
        <label htmlFor="visita-lugar" className="block font-semibold">Lugar</label>
        <select id="visita-lugar" value={lugar} onChange={e => { setLugar(e.target.value); setResultado(null); }}
          className="w-full min-h-[48px] rounded-xl px-3 text-base sm:max-w-md" style={estiloCampo}>
          <option value="">Elige la tienda o el lugar</option>
          {tiendas.map(t => <option key={t.codigo} value={t.codigo}>{t.nombre} ({t.codigo})</option>)}
        </select>
      </Tarjeta>

      <ol className="space-y-3">
        {lineas.map((l, i) => (
          <li key={l.clave}>
            <LineaForm l={l} n={i + 1} categorias={categorias} cambiar={c => cambiar(l.clave, c)} quitar={() => quitar(l.clave)} />
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-3 pb-8">
        <button type="button" onClick={() => setLineas(prev => [...prev, lineaNueva()])}
          className="min-h-[44px] rounded-xl px-4 text-sm font-semibold"
          style={{ background: 'var(--color-bg-2)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}>
          + Agregar línea
        </button>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm" style={{ color: 'var(--color-text-sub)' }}>
            {lugar ? `${aEnviar.length} ${aEnviar.length === 1 ? 'solicitud' : 'solicitudes'} en ${nombreLugar}` : 'Elige el lugar'}
          </span>
          <button type="button" onClick={() => void ingresar()} disabled={!lugar || aEnviar.length === 0 || enviando}
            className="min-h-[48px] rounded-xl px-5 text-base font-bold disabled:opacity-40"
            style={{ background: 'var(--color-primary)', color: '#fff' }}>
            {enviando ? 'Ingresando…' : `Ingresar ${aEnviar.length} ${aEnviar.length === 1 ? 'solicitud' : 'solicitudes'}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function LineaForm(
  { l, n, categorias, cambiar, quitar }:
  { l: Linea; n: number; categorias: string[]; cambiar: (c: Partial<Linea>) => void; quitar: () => void },
) {
  const archivo = useRef<HTMLInputElement>(null);
  const [procesando, setProcesando] = useState(false);
  const [errorFoto, setErrorFoto] = useState<string | null>(null);
  const esTaller = esCategoriaTaller(l.categoria);

  const agregarFotos = async (lista: FileList | null) => {
    if (!lista?.length) return;
    setProcesando(true);
    setErrorFoto(null);
    try {
      const libres = MAX_FOTOS - l.fotos.length;
      const nuevas: FotoLocal[] = [];
      for (const file of Array.from(lista).slice(0, libres)) {
        const p = await processPhoto(file);
        nuevas.push({ id: nuevoId(), file: p.compressed, previewUrl: p.previewUrl });
      }
      cambiar({ fotos: [...l.fotos, ...nuevas] });
    } catch {
      setErrorFoto('No se pudo procesar la foto.');
    } finally {
      setProcesando(false);
      if (archivo.current) archivo.current.value = '';
    }
  };

  const quitarFoto = (id: string) => {
    const f = l.fotos.find(x => x.id === id);
    if (f) URL.revokeObjectURL(f.previewUrl);
    cambiar({ fotos: l.fotos.filter(x => x.id !== id) });
  };

  return (
    <Tarjeta className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <span className="pb-3 text-sm font-bold" style={{ color: 'var(--color-text-sub)' }} aria-hidden="true">{n}</span>
        <div className="min-w-[14rem] flex-[3]">
          <label htmlFor={`v-desc-${l.clave}`} className="text-sm font-semibold">Qué hay que hacer</label>
          <input id={`v-desc-${l.clave}`} value={l.descripcion} onChange={e => cambiar({ descripcion: e.target.value })}
            maxLength={2000} placeholder="Ej.: arreglar luz quemada"
            className="w-full min-h-[44px] rounded-xl px-3 text-base" style={estiloCampo} />
        </div>
        <div className="min-w-[11rem] flex-[2]">
          <label htmlFor={`v-cat-${l.clave}`} className="text-sm font-semibold">Categoría</label>
          <select id={`v-cat-${l.clave}`} value={l.categoria} onChange={e => cambiar({ categoria: e.target.value })}
            className="w-full min-h-[44px] rounded-xl px-3 text-base" style={estiloCampo}>
            <option value="">Sin categoría</option>
            {categorias.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <input ref={archivo} type="file" accept="image/*" multiple className="hidden" aria-hidden="true" tabIndex={-1}
          onChange={e => void agregarFotos(e.target.files)} />
        <button type="button" disabled={procesando || l.fotos.length >= MAX_FOTOS} onClick={() => archivo.current?.click()}
          className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50"
          style={{ background: 'var(--color-bg-2)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}>
          <Camera className="h-4 w-4" aria-hidden="true" />
          {procesando ? 'Preparando…' : l.fotos.length ? `${l.fotos.length} ${l.fotos.length === 1 ? 'foto' : 'fotos'}` : 'Foto (opcional)'}
        </button>
        <button type="button" onClick={quitar} aria-label={`Quitar la línea ${n}`}
          className="flex h-11 w-11 items-center justify-center rounded-xl" style={estiloCampo}>
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {l.fotos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {l.fotos.map((f, i) => (
            <div key={f.id} className="relative h-16 w-16 overflow-hidden rounded-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.previewUrl} alt={`Foto ${i + 1} de la línea ${n}`} className="h-full w-full object-cover" />
              <button type="button" onClick={() => quitarFoto(f.id)} aria-label={`Quitar foto ${i + 1} de la línea ${n}`}
                className="absolute right-0.5 top-0.5 flex h-6 w-6 items-center justify-center rounded-full"
                style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}>
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      {esTaller && (
        <CamposPiezaForm valor={l.medidas} cambiar={m => cambiar({ medidas: m })} idBase={`v-pieza-${l.clave}`} compacto />
      )}
      {(l.error || errorFoto) && (
        <p role="alert" className="text-sm" style={{ color: 'var(--est-error)' }}>{l.error ?? errorFoto}</p>
      )}
    </Tarjeta>
  );
}
