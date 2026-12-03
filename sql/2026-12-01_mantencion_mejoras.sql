-- [MANTENCIÓN · MEJORAS] Lo que pide la planilla de Jesús y la app no tenía.
--
-- APLICADA en el proyecto vivo, en dos pasos, el 02/12/2026 (hora de Chile). Va con el mockup
-- «4 · Nueva solicitud con medidas» y «5 · Panel: visita, en espera y taller», aprobado por el
-- coordinador el 01/12/2026, y con el PR #843.
--
-- CÓMO SE APLICÓ (el orden importaba):
--   1. Todo MENOS el `drop column espera_material`, antes de mergear el #843: el código nuevo pide
--      `mant_lugares`, `mant_piezas` y las columnas `espera_*`, y sin ellas la API daba 500.
--      Verificado: el trigger rechaza un código inexistente y acepta `CD` y `05LP` (probado en un
--      bloque que se deshace solo, sin dejar filas).
--   2. Merge del #843 y despliegue de Vercel (21:52).
--   3. El `drop column espera_material`, después: el código anterior la pedía en su SELECT.
--      Verificado: las listas `COLUMNAS_SOLICITUD` y `COLUMNAS_PIEZA` de `filas.ts` corren contra
--      la base sin error.
--
-- De dónde sale cada cambio (planilla «PENDIENTES MANTENCIÓN», 1.568 tareas, medida el 30/11/2026):
--
--   1. Bodega (CD): 48 tareas, 8 abiertas, y no existe en `tiendas`.
--   2. Piezas de taller: ≈ 1 de cada 4 tareas es un ranurado o pallet con medidas; 117 las traen
--      escritas dentro del texto, y varias dicen «FALTA MEDIDA».
--   3. En espera: 12 «Bloqueada», 1 «Pendiente por aprobación» y 1 «Pendiente por material».
--      Las notas dan el motivo: compra de Adquisiciones, aprobación, proveedor, patente.
--   4. Origen: el 27% de sus tareas llega en grupos de 3 o más (una visita a la tienda).
--
-- `mant_solicitudes` tiene 0 filas el 30/11/2026: cambiar columnas hoy no obliga a migrar nada.
-- Una sentencia por llamada al aplicarla (CLAUDE.md).

-- ══ 1 · LUGARES QUE NO SON TIENDA ════════════════════════════════════════════════════════════
--
-- Bodega NO va en `tiendas`. Esa tabla alimenta el Enrutador, los formularios de Bodega, la hoja
-- TIENDAS y Config Tiendas: una fila «CD» aparecería como destino de despacho en todas partes.
-- Mantención guarda sus lugares aparte, y la FK de `codigo_tienda` pasa a ser un trigger que
-- acepta una tienda o un lugar.

create table if not exists mant_lugares (
  codigo  text primary key check (codigo ~ '^[A-Z0-9]{2,10}$'),
  nombre  text not null check (length(btrim(nombre)) > 0),
  zona    text not null default 'santiago' check (zona in ('santiago', 'costa', 'sur', 'norte')),
  activo  boolean not null default true
);

insert into mant_lugares (codigo, nombre) values ('CD', 'Bodega (CD)') on conflict (codigo) do nothing;

alter table mant_lugares enable row level security;

create policy mant_lugares_select on mant_lugares for select to authenticated using (true);

create or replace function mant_codigo_lugar_valido() returns trigger
language plpgsql as $$
begin
  if exists (select 1 from tiendas where codigo = new.codigo_tienda)
     or exists (select 1 from mant_lugares where codigo = new.codigo_tienda) then
    return new;
  end if;
  raise exception 'codigo_tienda % no es una tienda ni un lugar de Mantención', new.codigo_tienda;
end $$;

-- Se pierde el ON UPDATE CASCADE de la FK. Los códigos de tienda no se renombran en la práctica;
-- si alguna vez se hace, hay que actualizar estas dos tablas a mano.
alter table mant_solicitudes drop constraint mant_solicitudes_codigo_tienda_fkey;

create trigger mant_solicitudes_codigo_valido
  before insert or update of codigo_tienda on mant_solicitudes
  for each row execute function mant_codigo_lugar_valido();

alter table mant_supervisor_tiendas drop constraint mant_supervisor_tiendas_codigo_tienda_fkey;

create trigger mant_supervisor_tiendas_codigo_valido
  before insert or update of codigo_tienda on mant_supervisor_tiendas
  for each row execute function mant_codigo_lugar_valido();

-- ══ 2 · PIEZAS DE TALLER ═════════════════════════════════════════════════════════════════════
--
-- Tabla hija y no columnas: una misma solicitud trae a veces varias medidas («ranurado 56 × 188,
-- 60 × 180 y 63 × 69», en la columna Notas de la planilla). `fabricada_en` es lo que la lista del
-- taller marca; la solicitud sigue su propio estado.

create table if not exists mant_piezas (
  id             bigint generated always as identity primary key,
  solicitud_id   uuid not null references mant_solicitudes (id) on delete cascade,
  alto_cm        integer check (alto_cm between 1 and 1000),
  ancho_cm       integer check (ancho_cm between 1 and 1000),
  cantidad       integer not null default 1 check (cantidad between 1 and 50),
  ganchos        integer not null default 0 check (ganchos between 0 and 1000),
  sin_medida     boolean not null default false,
  fabricada_en   timestamptz,
  fabricada_por  uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  check (sin_medida or (alto_cm is not null and ancho_cm is not null))
);

create index if not exists mant_piezas_solicitud on mant_piezas (solicitud_id);

alter table mant_piezas enable row level security;

-- Igual que `mant_fotos`: se ve si se ve la solicitud. Escribe solo la API (service role).
create policy mant_piezas_select on mant_piezas
  for select to authenticated
  using (exists (select 1 from mant_solicitudes s where s.id = solicitud_id));

alter publication supabase_realtime add table mant_piezas;

-- ══ 3 · EN ESPERA, CON MOTIVO ════════════════════════════════════════════════════════════════
--
-- Reemplaza `espera_material` (booleano): material es uno de cinco motivos. Lo que está en espera
-- no cuenta para la alerta de días (`alertas.ts`); sin eso, el patio de Luis Pasteur (586 días
-- esperando aprobación) dejaría la tienda en ámbar para siempre.

alter table mant_solicitudes add column espera_motivo text
  check (espera_motivo in ('material', 'compra', 'aprobacion', 'proveedor', 'permiso'));

alter table mant_solicitudes add column espera_desde timestamptz;

alter table mant_solicitudes add column espera_nota text;

alter table mant_solicitudes add constraint mant_solicitudes_espera_coherente
  check ((espera_motivo is null) = (espera_desde is null));

-- ORDEN: este DROP va al FINAL, después de que el código nuevo esté desplegado. Las rutas de
-- producción hoy piden `espera_material` en su SELECT (solicitudes/route.ts:31 y [id]/route.ts:19):
-- borrarla antes las rompe con un 500. Las columnas nuevas, en cambio, se agregan ANTES del
-- despliegue, porque el código nuevo ya las pide.
alter table mant_solicitudes drop column espera_material;

-- ══ 4 · ORIGEN ═══════════════════════════════════════════════════════════════════════════════
--
-- `visita`: lo que Jesús ingresa en lote al recorrer una tienda. `planilla`: las abiertas que se
-- traigan de su planilla, para distinguirlas siempre de lo nacido en la app.

alter table mant_solicitudes drop constraint mant_solicitudes_origen_check;

alter table mant_solicitudes add constraint mant_solicitudes_origen_check
  check (origen in ('app', 'whatsapp', 'visita', 'planilla'));
