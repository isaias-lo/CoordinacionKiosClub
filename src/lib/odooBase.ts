// La base de datos de Odoo a la que se le pregunta, y cómo descubrirla sola si cambió de nombre.
//
// ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
//
// En Odoo.sh el nombre de la base lleva el proyecto, la rama y el número del build. El 18/12/2026
// Odoo pasó a otro proyecto de Odoo.sh y la base cambió de nombre («…-produccion-10346630» →
// «informatica-kios-odoo-kiosclub-pr-44336781»). El dominio, el usuario y la clave de API siguieron
// iguales, pero `common.login` respondía «database "…" does not exist», y la app dejó de leer Odoo
// desde las 10:22 hasta que se cambió `ODOO_DB` en Vercel y se volvió a desplegar.
//
// ── CÓMO SE DESCUBRE ──────────────────────────────────────────────────────────────────────────
//
// La API JSON-2 de Odoo 19 no pide la base: la elige por el dominio, como la pantalla de login. Con
// la misma clave de API, `POST /json/2/ir.http/session_info` devuelve, entre otras cosas, `db`. Así
// que cuando Odoo dice que la base configurada no existe, se le pregunta la de hoy y se repite el
// llamado UNA vez. Desde ahí todos los llamados de esa instancia usan la base descubierta.
//
// La variable `ODOO_DB` igual hay que corregirla: esto evita que la app se caiga mientras tanto, y
// lo deja escrito en los logs.

/** Lo que se le manda a `/jsonrpc`. */
export interface ParametrosOdoo {
  service: string;
  method: string;
  args: unknown[];
}

let descubierta: string | null = null;

/** La base a usar: la descubierta, si la configurada ya no existía; si no, la configurada. */
export function baseOdoo(configurada: string): string {
  return descubierta ?? configurada;
}

/** Solo para los tests: vuelve a empezar sin base descubierta. */
export function olvidarBaseDescubierta(): void {
  descubierta = null;
}

/**
 * ¿El error de Odoo dice que la base no existe? Es lo que respondió el 18/12/2026:
 * `connection to server at "…", port 5432 failed: FATAL:  database "…" does not exist`.
 */
export function esBaseInexistente(mensaje: string): boolean {
  return /database\s+"[^"]*"\s+does not exist/i.test(String(mensaje ?? ''));
}

/** El `db` de la respuesta de `ir.http/session_info`, o `null` si no viene. */
export function baseDeSessionInfo(respuesta: unknown): string | null {
  const r = respuesta as { db?: unknown; result?: { db?: unknown } } | null;
  const db = r?.db ?? r?.result?.db;
  return typeof db === 'string' && db.trim() ? db.trim() : null;
}

/** Los llamados que llevan la base como primer argumento: el login y cada consulta. */
function llevaBase(p: ParametrosOdoo): boolean {
  return (p.service === 'common' && (p.method === 'login' || p.method === 'authenticate'))
    || (p.service === 'object' && p.method === 'execute_kw');
}

/**
 * Hace el llamado con la base vigente y, si Odoo dice que esa base no existe, descubre la de hoy y
 * lo repite una vez con ella. Cualquier otro error sigue de largo, igual que antes.
 */
export async function conBaseVigente(
  p: ParametrosOdoo,
  llamar: (p: ParametrosOdoo) => Promise<unknown>,
  descubrir: () => Promise<string | null>,
): Promise<unknown> {
  if (!llevaBase(p) || typeof p.args[0] !== 'string') return llamar(p);
  const usada = baseOdoo(p.args[0]);
  try {
    return await llamar({ ...p, args: [usada, ...p.args.slice(1)] });
  } catch (e) {
    if (!esBaseInexistente(e instanceof Error ? e.message : String(e))) throw e;
    const nueva = await descubrir().catch(() => null);
    if (!nueva || nueva === usada) throw e;
    descubierta = nueva;
    console.error(`[odoo] La base configurada ya no existe; se usa la de hoy, «${nueva}». ` +
      'Hay que corregir ODOO_DB y NEXT_PUBLIC_ODOO_DB en Vercel.');
    return llamar({ ...p, args: [nueva, ...p.args.slice(1)] });
  }
}

/** Pregunta a Odoo cómo se llama hoy la base, por la API JSON-2. `null` si no responde. */
export async function descubrirBaseOdoo(url: string, apiKey: string): Promise<string | null> {
  if (!url || !apiKey) return null;
  const r = await fetch(`${url.replace(/\/$/, '')}/json/2/ir.http/session_info`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `bearer ${apiKey}` },
    body: '{}',
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) return null;
  return baseDeSessionInfo(await r.json().catch(() => null));
}

/**
 * Un llamado a `/jsonrpc` de Odoo, con la base vigente. Para las libs que hablan con Odoo por su
 * cuenta (`crucePesosDia`, `registroAuditoria`). El error lleva el MENSAJE de Odoo y no el JSON
 * recortado: el recorte se quedaba con el comienzo del traceback y perdía el «does not exist».
 */
export async function llamarOdoo(url: string, apiKey: string, p: ParametrosOdoo): Promise<unknown> {
  const base = url.replace(/\/$/, '');
  return conBaseVigente(p, async q => {
    const r = await fetch(`${base}/jsonrpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: q, id: 1 }),
    });
    const j = await r.json() as { result?: unknown; error?: { message?: string; data?: { message?: string } } };
    if (j.error) throw new Error(`Odoo: ${j.error.data?.message ?? j.error.message ?? 'error'}`);
    return j.result;
  }, () => descubrirBaseOdoo(base, apiKey));
}
