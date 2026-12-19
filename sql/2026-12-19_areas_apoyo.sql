-- [Ajustes › Pickers y apoyos] Las áreas de los apoyos pasan a una tabla, para poder crearlas.
-- Pedido del coordinador el 19/12/2026; mockup «Apoyos por área» aprobado ese día.
--
-- ── POR QUÉ ───────────────────────────────────────────────────────────────────────────────────
--
-- `personas_picking.area` tenía una regla fija (`personas_picking_area_check`) que solo aceptaba
-- Web, Etiquetado, Inventario, Control interno y Otra. Faltaba «Movimiento interno» y no había cómo
-- agregar otra sin cambiar la base. Ahora la lista es la tabla `areas_apoyo`, y la columna apunta a
-- ella: un área que no existe sigue sin poder asignarse, pero las áreas se crean desde la pantalla.
--
-- ON UPDATE CASCADE: si un día se renombra un área, la gente que la tiene se renombra con ella.
-- Sin ON DELETE: un área con gente no se puede borrar (la ruta solo quita áreas vacías).
--
-- ── RLS SIN POLÍTICAS, A PROPÓSITO ────────────────────────────────────────────────────────────
--
-- Igual que `personas_picking`: se lee y se escribe solo desde `/api/pickers-personas`, con la clave
-- de servicio.
--
-- ── IDEMPOTENTE Y SIN APURO ───────────────────────────────────────────────────────────────────
--
-- Se puede correr dos veces. La app funciona antes y después: sin la tabla ofrece las áreas de
-- siempre y no deja crear ninguna. Correr de a UNA sentencia (CLAUDE.md, regla 1).

create table if not exists public.areas_apoyo (
  nombre      text        primary key check (length(btrim(nombre)) between 2 and 40),
  orden       integer     not null default 500,
  creado_por  text,
  created_at  timestamptz not null default now()
);

insert into public.areas_apoyo (nombre, orden) values
  ('Web', 10), ('Etiquetado', 20), ('Inventario', 30), ('Control interno', 40),
  ('Movimiento interno', 50), ('Otra', 999)
on conflict (nombre) do nothing;

alter table public.areas_apoyo enable row level security;

alter table public.personas_picking drop constraint if exists personas_picking_area_check;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'personas_picking_area_fkey') then
    alter table public.personas_picking
      add constraint personas_picking_area_fkey foreign key (area)
      references public.areas_apoyo (nombre) on update cascade;
  end if;
end $$;

-- Comprobación: seis áreas, y ninguna persona con un área fuera de la lista.
select (select count(*) from public.areas_apoyo) as areas,
       (select count(*) from public.personas_picking p
          where p.area is not null and not exists (select 1 from public.areas_apoyo a where a.nombre = p.area)) as fuera;
