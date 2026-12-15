-- [MANTENCIÓN · FASE 2] Rutas, paradas, trabajos y materiales.
--
-- Mockup aprobado el 11/12/2026 (tableros 10 y 11). Jesús arma una ruta (quién va, qué día, qué
-- tiendas y qué trabajos), el técnico la sigue en el celular y marca cada trabajo «Listo» o «No se
-- pudo», y Jesús da el cierre. Nada de lo de la Fase 1 cambia: solo se AGREGA (cuatro tablas y una
-- columna nullable en `mant_fotos`).
--
-- ══ LA SOLICITUD SIGUE SIENDO LA VERDAD DEL ESTADO ══════════════════════════════════════════
--
-- `mant_solicitudes.estado` ya traía los siete estados desde la Fase 1 (ver su cabecera). Estas
-- tablas no los reemplazan: guardan QUIÉN, CUÁNDO y QUÉ DIJO. Publicar pasa la solicitud a
-- `programada`; «Llegué», a `en_ejecucion`; «Listo», a `por_cerrar`; «No se pudo», a `no_resuelta`
-- (vuelve al Tablero); el cierre de Jesús, a `cerrada`. Las reglas viven en
-- `src/features/mantencion/utils/rutas.ts`, con tests, y las aplica la API con service role.
--
-- ══ UN TRABAJO ES UNA VISITA, NO LA SOLICITUD ═══════════════════════════════════════════════
--
-- Una solicitud que «no se pudo» o que Jesús devuelve vuelve a otra ruta otro día: es OTRO trabajo,
-- y el primero queda como historia. Lo que no puede pasar es que esté en dos rutas a la vez: por
-- eso el índice único parcial `mant_trabajos_uno_vivo` (un solo trabajo sin resultado por
-- solicitud). Lo corta la base, no solo la pantalla.
--
-- ══ ESCRITURA, SOLO POR LA API ══════════════════════════════════════════════════════════════
--
-- Igual que en la Fase 1: ninguna política de insert/update/delete para `authenticated`. Las de
-- lectura existen por el Realtime de «Rutas de hoy» (una tabla con RLS y sin política devuelve
-- cero filas SIN error; ver la cabecera de la Fase 1).
--
-- Idempotente: correrlo dos veces no cambia nada la segunda vez.

begin;

-- ── 1 · RUTAS ────────────────────────────────────────────────────────────────────────────────
--
-- Los técnicos van en un arreglo y no en una tabla aparte porque la pregunta de Jesús («¿salen
-- juntos o cada uno con su ruta?») todavía no tiene respuesta y el mockup permite las dos. Los
-- nombres se guardan junto al id: si mañana se borra la cuenta, la ruta de ayer sigue diciendo
-- quién fue.
create table if not exists mant_rutas (
  id                uuid primary key default gen_random_uuid(),
  fecha             date not null,
  tecnico_ids       uuid[] not null check (cardinality(tecnico_ids) between 1 and 5),
  tecnico_nombres   text[] not null,
  creada_por        uuid references auth.users (id) on delete set null,
  creada_por_nombre text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (cardinality(tecnico_nombres) = cardinality(tecnico_ids))
);

create index if not exists mant_rutas_por_fecha on mant_rutas (fecha);
create index if not exists mant_rutas_por_tecnico on mant_rutas using gin (tecnico_ids);

-- ── 2 · PARADAS ──────────────────────────────────────────────────────────────────────────────
--
-- Sin unique en `orden`: reordenar intercambia dos valores y un unique obligaría a pasar por un
-- número temporal. Lo que sí es único es la tienda dentro de la ruta.
create table if not exists mant_paradas (
  id                 bigint generated always as identity primary key,
  ruta_id            uuid not null references mant_rutas (id) on delete cascade,
  orden              smallint not null check (orden between 1 and 50),
  codigo_tienda      text not null,
  llegada_en         timestamptz,
  llegada_por_nombre text,
  unique (ruta_id, codigo_tienda)
);

create index if not exists mant_paradas_por_ruta on mant_paradas (ruta_id, orden);

-- ── 3 · TRABAJOS ─────────────────────────────────────────────────────────────────────────────
create table if not exists mant_trabajos (
  id                   bigint generated always as identity primary key,
  parada_id            bigint not null references mant_paradas (id) on delete cascade,
  solicitud_id         uuid not null references mant_solicitudes (id) on delete cascade,
  resultado            text check (resultado in ('listo', 'no_se_pudo')),
  motivo               text check (motivo in ('material', 'sin_acceso', 'tiempo', 'especialista', 'otro')),
  texto                text,
  resultado_en         timestamptz,
  resultado_por        uuid references auth.users (id) on delete set null,
  resultado_por_nombre text,
  cierre               text check (cierre in ('cerrada', 'devuelta')),
  cierre_nota          text,
  cierre_en            timestamptz,
  cierre_por_nombre    text,
  -- Idempotencia del celular sin señal: el mismo envío reintentado no se anota dos veces.
  client_op_id         text unique,
  created_at           timestamptz not null default now(),
  check ((resultado is null) = (resultado_en is null)),
  check (motivo is null or resultado = 'no_se_pudo'),
  check (resultado is distinct from 'no_se_pudo' or motivo is not null),
  check (cierre is null or resultado = 'listo'),
  check ((cierre is null) = (cierre_en is null))
);

create index if not exists mant_trabajos_por_parada on mant_trabajos (parada_id);
create index if not exists mant_trabajos_por_solicitud on mant_trabajos (solicitud_id, created_at);
-- Ver la cabecera: una solicitud no puede estar en dos rutas a la vez.
create unique index if not exists mant_trabajos_uno_vivo on mant_trabajos (solicitud_id) where resultado is null;
-- «Por cerrar»: lo que el técnico dio por listo y Jesús todavía no revisó.
create index if not exists mant_trabajos_por_cerrar on mant_trabajos (resultado_en)
  where resultado = 'listo' and cierre is null;

-- ── 4 · MATERIALES ───────────────────────────────────────────────────────────────────────────
--
-- `falta` lleva estado (por pedir → pedido → llegó); `usado` es solo registro de lo que se gastó.
create table if not exists mant_materiales (
  id                     bigint generated always as identity primary key,
  solicitud_id           uuid not null references mant_solicitudes (id) on delete cascade,
  trabajo_id             bigint references mant_trabajos (id) on delete set null,
  tipo                   text not null check (tipo in ('falta', 'usado')),
  material               text not null check (length(btrim(material)) between 1 and 120),
  cantidad               integer not null default 1 check (cantidad between 1 and 999),
  estado                 text check (estado in ('por_pedir', 'pedido', 'llego')),
  reportado_por          uuid references auth.users (id) on delete set null,
  reportado_por_nombre   text,
  actualizado_por_nombre text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  check ((tipo = 'falta') = (estado is not null))
);

create index if not exists mant_materiales_por_solicitud on mant_materiales (solicitud_id);
create index if not exists mant_materiales_pendientes on mant_materiales (created_at)
  where tipo = 'falta' and estado <> 'llego';

-- ── 5 · LA FOTO DEL DESPUÉS, LIGADA A SU VISITA ──────────────────────────────────────────────
alter table mant_fotos add column if not exists trabajo_id bigint references mant_trabajos (id) on delete set null;

-- ── 6 · updated_at ───────────────────────────────────────────────────────────────────────────
drop trigger if exists trg_mant_rutas_updated_at on mant_rutas;
create trigger trg_mant_rutas_updated_at
  before update on mant_rutas
  for each row execute function mant_touch_updated_at();

drop trigger if exists trg_mant_materiales_updated_at on mant_materiales;
create trigger trg_mant_materiales_updated_at
  before update on mant_materiales
  for each row execute function mant_touch_updated_at();

-- ── 7 · LECTURA (RLS) ────────────────────────────────────────────────────────────────────────
--
-- Jesús ve todo; el técnico, sus rutas. Las paradas y trabajos cuelgan de la ruta: el `exists`
-- corre con el RLS de quien consulta, así que hereda exactamente lo que ve de `mant_rutas`.
alter table mant_rutas      enable row level security;
alter table mant_paradas    enable row level security;
alter table mant_trabajos   enable row level security;
alter table mant_materiales enable row level security;

drop policy if exists mant_rutas_select on mant_rutas;
create policy mant_rutas_select on mant_rutas
  for select to authenticated
  using (mant_ve_todo() or auth.uid() = any (tecnico_ids));

drop policy if exists mant_paradas_select on mant_paradas;
create policy mant_paradas_select on mant_paradas
  for select to authenticated
  using (exists (select 1 from mant_rutas r where r.id = ruta_id));

drop policy if exists mant_trabajos_select on mant_trabajos;
create policy mant_trabajos_select on mant_trabajos
  for select to authenticated
  using (exists (select 1 from mant_paradas p where p.id = parada_id));

drop policy if exists mant_materiales_select on mant_materiales;
create policy mant_materiales_select on mant_materiales
  for select to authenticated
  using (mant_ve_todo() or reportado_por = auth.uid());

-- ── 8 · REALTIME («Rutas de hoy» se mueve sola) ──────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['mant_rutas', 'mant_paradas', 'mant_trabajos', 'mant_materiales'] loop
    if not exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;

commit;
