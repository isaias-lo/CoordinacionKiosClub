'use client';

// El aviso de lo pesado que no llegó al registro, y el botón que lo registra. Mockup aprobado el
// 08/12/2026: https://claude.ai/artifact/6GJqkckUej7n6T8VLpoC3R. La lógica es pura y vive en
// `pesadoSinRegistrar.ts`; acá solo se pide, se pregunta y se escribe.
//
// Se escribe por el MISMO camino que «Registrar» —`escribirPlanilla` contra `/api/sheets-write`,
// con la hoja y la `fuente` de Bodega— y después se rehace el cruce del día. No se reabre el día ni
// se toca su tablero: las filas salen de lo pesado (`picking_pallets`), que es lo que Bodega guarda
// al pesar, así que sirve también para un día cuyo tablero ya no existe.

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { fechaChile } from '@/lib/fechaChile';
import { pestanaALaVista } from '@/lib/ritmoDePoll';
import { inicioDeVentana } from './diasConPendientes';
import { diaEnPalabras } from './diaDeTrabajo';
import { confirmar } from './confirmar';
import { escribirPlanilla } from './escribirPlanilla';
import { logActividad } from '@/lib/actividad';
import { sincronizarYCruzar } from './avisarCruce';
import { avisosDeBodega, desdeParaReponer, textoDeTiendas, textoKg, type FaltanteDelDia } from './pesadoSinRegistrar';

/** Cada cuánto se vuelve a mirar: alguien pudo pesar o registrar en otro equipo. */
const REFRESCO_MS = 5 * 60_000;

export type BodegaRegistro = 'rm' | 'nacional';

/** Lo pesado sin registrar de la ventana de días que Bodega puede trabajar, de ESTA bodega. */
export function usePesadoSinRegistrar(bodega: BodegaRegistro) {
  const [dias, setDias] = useState<FaltanteDelDia[]>([]);
  const cargar = useCallback(async () => {
    const hoy = fechaChile();
    // La ventana de siempre, o la que pide `?reponerDesde=` para reponer días viejos.
    const desde = desdeParaReponer(typeof window === 'undefined' ? null : window.location.search, hoy) ?? inicioDeVentana(hoy);
    try {
      const r = await fetch(`/api/despacho-sin-registrar?desde=${desde}&hasta=${hoy}&bodega=${bodega}`);
      if (!r.ok) return;   // es una ayuda: si falla, no hay aviso, nada más
      const j = await r.json() as { dias?: (FaltanteDelDia & { bodega?: string })[] };
      setDias((j.dias ?? []).filter(d => d.bodega === bodega));
    } catch {
      // Sin red: se vuelve a intentar en el próximo refresco.
    }
  }, [bodega]);
  useEffect(() => {
    void cargar();
    // Con la pantalla oculta no se consulta; al volver, solo si ya tocaba.
    let ultima = Date.now();
    const siToca = () => {
      if (!pestanaALaVista() || Date.now() - ultima < REFRESCO_MS) return;
      ultima = Date.now();
      void cargar();
    };
    const t = setInterval(siToca, 60_000);
    document.addEventListener('visibilitychange', siToca);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', siToca); };
  }, [cargar]);
  return { dias, recargar: cargar };
}

const unidades = (n: number) => `${n} ${n === 1 ? 'unidad' : 'unidades'}`;

/** Las líneas ámbar: lo pesado después de registrar el día, y lo que quedó de un día anterior. */
export function AvisoPesadoSinRegistrar({ armado, registrado, bodega, dias, onRegistrado }: {
  armado: string;
  registrado: boolean;
  bodega: BodegaRegistro;
  dias: readonly FaltanteDelDia[];
  onRegistrado: () => void;
}) {
  const [trabajando, setTrabajando] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ texto: string; mal: boolean } | null>(null);
  const { delDia, anterior, otrosAnteriores } = avisosDeBodega(dias, armado, registrado);

  const registrar = async (d: FaltanteDelDia) => {
    const ok = await confirmar({
      titulo: `¿Registrar ${unidades(d.unidades)} del ${diaEnPalabras(d.dia)}?`,
      detalle: `Están pesadas y no llegaron al registro: ${textoKg(d.kg)}. Se escriben en la planilla y `
        + `en la base con su peso, y se rehace el cruce de ese día. Lo ya registrado no se toca.\n\n${textoDeTiendas(d)}`,
      aceptar: 'Registrar',
    });
    if (!ok) return;
    setTrabajando(d.dia);
    setResultado(null);
    try {
      const r = await fetch(`/api/despacho-sin-registrar?dia=${d.dia}&bodega=${bodega}&filas=1`);
      const j = await r.json().catch(() => null) as
        { error?: string; filas?: (string | number)[][]; hoja?: string; fuente?: string } | null;
      if (!r.ok || !j) throw new Error(j?.error || `error ${r.status}`);
      if (!j.filas?.length) {
        setResultado({ texto: 'Ya estaba todo registrado.', mal: false });
      } else {
        const { mirrorErrores } = await escribirPlanilla({ sheet: j.hoja, rows: j.filas, fuente: j.fuente });
        await sincronizarYCruzar(d.dia).catch(() => null);
        // Rastro en Actividad: quién registró lo que faltaba, de qué día y cuánto. Ver `ActividadCtx.via`.
        logActividad({ accion: 'registrar_dia', fuente: bodega === 'rm' ? 'rmcosta' : 'nacional',
          fecha: d.dia, via: 'pesado_sin_registrar', unidades: j.filas.length, tiendas: d.tiendas.length });
        setResultado(mirrorErrores.length
          ? { texto: `Quedó en la planilla, pero la base avisó: ${mirrorErrores[0]}`, mal: true }
          : { texto: `✓ Registradas ${unidades(j.filas.length)} del ${diaEnPalabras(d.dia)}`, mal: false });
      }
      onRegistrado();
    } catch (e) {
      setResultado({ texto: `No se registró (${e instanceof Error ? e.message : String(e)}). Reintenta.`, mal: true });
    } finally {
      setTrabajando(null);
    }
  };

  if (!delDia && !anterior && !resultado) return null;
  return (
    <>
      {delDia && (
        <Linea onClick={() => void registrar(delDia)} ocupado={trabajando === delDia.dia} boton="Registrar">
          Después de registrar se pesaron <strong>{unidades(delDia.unidades)}</strong>
          <span className="text-text-sub"> · {delDia.tiendas.length} {delDia.tiendas.length === 1 ? 'tienda' : 'tiendas'} · {textoKg(delDia.kg)}</span>
        </Linea>
      )}
      {anterior && (
        <Linea onClick={() => void registrar(anterior)} ocupado={trabajando === anterior.dia} boton="Registrarlas">
          El <strong>{diaEnPalabras(anterior.dia)}</strong> quedaron <strong>{unidades(anterior.unidades)}</strong> pesadas sin registrar
          <span className="text-text-sub"> · {anterior.tiendas.length} {anterior.tiendas.length === 1 ? 'tienda' : 'tiendas'} · {textoKg(anterior.kg)}
            {otrosAnteriores > 0 && <> · y {otrosAnteriores} {otrosAnteriores === 1 ? 'día más' : 'días más'}</>}</span>
        </Linea>
      )}
      {resultado && (
        <div role="status" className={`px-3 py-1.5 border-b border-border text-apoyo flex-shrink-0 ${resultado.mal ? 'text-est-aviso' : 'text-est-ok'}`}>
          {resultado.texto}
        </div>
      )}
    </>
  );
}

function Linea({ children, onClick, ocupado, boton }: {
  children: ReactNode; onClick: () => void; ocupado: boolean; boton: string;
}) {
  return (
    <div role="status" className="flex items-center gap-2 px-3 py-1.5 bg-est-aviso-suave border-b border-border flex-shrink-0">
      <AlertCircle size={16} aria-hidden="true" className="flex-shrink-0 text-est-aviso" />
      <span className="flex-1 min-w-0 text-apoyo leading-tight text-text">{children}</span>
      <button type="button" onClick={onClick} disabled={ocupado}
        className="flex-shrink-0 min-h-[40px] px-3 rounded-btn bg-navy text-white text-apoyo font-bold cursor-pointer active:scale-95 disabled:opacity-60">
        {ocupado ? 'Registrando…' : boton}
      </button>
    </div>
  );
}

/** El ✓ del encabezado pasa a ámbar con la cantidad cuando el día registrado tiene pesos sin registrar. */
export function PildoraRegistro({ registrado, falta, alinear }: {
  registrado: boolean; falta: FaltanteDelDia | undefined; alinear: boolean;
}) {
  if (!registrado) return null;
  if (falta) {
    return (
      <span title={`${unidades(falta.unidades)} pesadas sin registrar`}
        className={`${alinear ? 'ml-auto' : ''} inline-flex items-center gap-1 rounded-full border border-est-aviso bg-est-aviso-suave text-est-aviso text-rotulo font-bold px-1.5 py-0.5`}>
        <AlertCircle size={12} aria-hidden="true" />{falta.unidades}
        <span className="sr-only"> unidades pesadas sin registrar</span>
      </span>
    );
  }
  return (
    <span title="Registrado" className={`${alinear ? 'ml-auto' : ''} inline-flex items-center gap-1 rounded-full border border-est-ok bg-est-ok-suave text-est-ok text-rotulo font-bold px-1.5 py-0.5`}>
      ✓<span className="max-sm:sr-only">Registrado</span>
    </span>
  );
}
