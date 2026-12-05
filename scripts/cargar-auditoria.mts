// Carga en la planilla «Auditorias_KIOSCLUB» las auditorías de un rango de días YA PASADO.
//
//   npx tsx scripts/cargar-auditoria.mts 2026-10-15 2026-12-02                  (paso en seco)
//   npx tsx scripts/cargar-auditoria.mts 2026-10-15 2026-12-02 --salida plan.json
//   npx tsx scripts/cargar-auditoria.mts 2026-10-15 2026-12-02 --escribir
//
// Usa EXACTAMENTE el mismo camino que el botón de la app —`leerDatos`, `armarPlan`, `escribirPlan`—
// para que lo cargado así sea idéntico a lo registrado desde la pantalla. Sin `--escribir` no toca
// nada: muestra cuántas filas agregaría, cuántos nombres escribiría y qué queda para hacer a mano.
//
// Volver a correrlo no duplica: lo que ya está en la hoja se salta, y J y K solo se escriben en
// celdas vacías.

import fs from 'node:fs';

const env = Object.fromEntries(
  fs.readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n').map(l => {
    const m = l.match(/^([A-Z_0-9]+)=(.*)$/);
    return m ? [m[1], m[2].replace(/[\r\n]/g, '').trim().replace(/^["']|["']$/g, '')] : null;
  }).filter(Boolean) as [string, string][],
);
for (const [k, v] of Object.entries(env)) if (process.env[k] === undefined) process.env[k] = v;

const [desde, hasta] = process.argv.slice(2);
const escribir = process.argv.includes('--escribir');
const iSalida = process.argv.indexOf('--salida');
const salida = iSalida > 0 ? process.argv[iSalida + 1] : null;
if (!/^\d{4}-\d{2}-\d{2}$/.test(desde ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(hasta ?? '') || hasta < desde) {
  console.error('Uso: npx tsx scripts/cargar-auditoria.mts DESDE HASTA [--salida plan.json] [--escribir]');
  process.exit(1);
}

// Se importa DESPUÉS de cargar el entorno: los módulos leen las variables al cargarse.
const { leerDatos, escribirPlan } = await import('../src/lib/registroAuditoria');
const { armarPlan } = await import('../src/features/picking/planilla/registroAuditoria');
const { fechaChile } = await import('../src/lib/fechaChile');
const { createClient } = await import('@supabase/supabase-js');

const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const { data: filas, error } = await sb.from('picker_canonical_names').select('*');
if (error) { console.error('No se pudieron leer los nombres:', error.message); process.exit(1); }
const cuentas = (filas ?? []).map(f => ({
  key: String(f.key ?? ''), display_name: f.display_name ?? null,
  nombre_olas: f.nombre_olas ?? null, nombre_auditoria: f.nombre_auditoria ?? null,
}));

// Los auditores corregidos en la Planilla, igual que la ruta: un solo camino.
const { data: corr, error: eCorr } = await sb.from('auditoria_correcciones')
  .select('fecha, cod, seccion, cuenta, persona').gte('fecha', desde).lte('fecha', hasta);
if (eCorr) console.error('No se pudieron leer las correcciones (sigo sin ellas):', eCorr.message);
const correcciones = (eCorr ? [] : corr ?? []).map(c => ({
  fecha: String(c.fecha), cod: String(c.cod), seccion: c.seccion, cuenta: String(c.cuenta), persona: String(c.persona),
}));

const datos = await leerDatos(desde, hasta, cuentas, correcciones);
const plan = armarPlan(datos, fechaChile());

const porTipo = (t: string) => plan.avisos.filter(a => a.tipo === t).length;
console.log(`Auditorías en Odoo con origen ${desde} → ${hasta}: ${datos.auditorias.length}`);
console.log(`Filas nuevas en DOCUMENTOS_ODOO: ${plan.altas.length}` +
  (plan.altas.length ? ` (filas ${plan.altas[0].fila} a ${plan.altas[plan.altas.length - 1].fila})` : ''));
console.log(`Pickers (J) a escribir: ${plan.escrituras.filter(e => e.columna === 'J').length}`);
console.log(`Auditores (K) a escribir: ${plan.escrituras.filter(e => e.columna === 'K').length}`);
console.log('Avisos:', JSON.stringify(Object.fromEntries(
  [...new Set(plan.avisos.map(a => a.tipo))].map(t => [t, porTipo(t)]))));

if (salida) {
  fs.writeFileSync(salida, JSON.stringify({
    desde, hasta, generado: new Date().toISOString(),
    auditorias: datos.auditorias, altas: plan.altas, escrituras: plan.escrituras, avisos: plan.avisos,
    propuestas: Object.fromEntries(plan.propuestas),
  }, null, 1));
  console.log(`Plan completo en ${salida}`);
}

if (!escribir) {
  console.log('\nPaso en seco: no se escribió nada. Para escribir, agregar --escribir.');
  process.exit(0);
}

const r = await escribirPlan(datos, plan);
console.log(`\nEscrito: ${r.celdasDocumentos} celdas en DOCUMENTOS_ODOO, ${r.celdasMovimientos} en MOVIMIENTOS.`);
if (r.noCalzan.length) {
  console.error(`MOVIMIENTOS no muestra la referencia esperada en las filas ${r.noCalzan.join(', ')}. ` +
                'No se escribieron pickers ni auditores.');
  process.exit(2);
}
