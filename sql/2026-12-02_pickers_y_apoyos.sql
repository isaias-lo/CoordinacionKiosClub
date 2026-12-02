-- [Ajustes › Pickers y apoyos] Quién más usa cada pistola, y la gente de apoyo de otras áreas.
-- Pedido del coordinador el 01/12/2026; mockup aprobado el 02/12/2026 (fila 2).
--
-- ── POR QUÉ HACE FALTA ────────────────────────────────────────────────────────────────────────
--
-- `picker_canonical_names` guarda UNA persona por cuenta: el dueño. Pero una pistola se presta. El
-- 01/12/2026 la cuenta Isaac Henriquez la usaron tres personas —Matías Pereira, Manuel Castillo y
-- Joshua Ortiz, los dos últimos de apoyo—, y como el nombre de la etiqueta se escribe a mano, la
-- misma persona quedó escrita de tres formas: «MANUEL CASTILLO (APOYO)», «MANUEL CASTILLO APOYO)» y
-- «MANUEL CASTILLO». Ese día, 17 de 135 movimientos decían un nombre en la etiqueta y otro en la
-- Planilla.
--
-- Estas dos tablas son la lista de la que se va a elegir el nombre, en vez de escribirlo:
--
--   personas_picking ..... la gente que no es dueña de una cuenta: los apoyos de Web, Etiquetado,
--                          Inventario… Los dueños siguen en `picker_canonical_names`.
--   cuenta_personas ...... qué personas usan cada cuenta además de su dueño.
--
-- ── LAS CLAVES SON TEXTO NORMALIZADO, NO IDs ──────────────────────────────────────────────────
--
-- `clave` es el nombre sin tildes, en minúsculas y con espacios simples («manuel castillo»): la hace
-- `claveDeNombre` en `ajustes/personasPicking.ts`, y el UNIQUE impide la misma persona dos veces
-- con otra grafía. `cuenta_personas.persona` guarda esa clave y no un id porque también se vinculan
-- DUEÑOS de otra cuenta, que viven en `picker_canonical_names` y no tienen id acá. `cuenta` va en
-- minúsculas, como `claveDeCuenta`: Odoo devuelve «Control Interno» y la tabla dice «control
-- interno».
--
-- ── RLS SIN POLÍTICAS, A PROPÓSITO ────────────────────────────────────────────────────────────
--
-- Se leen y se escriben solo desde `/api/pickers-personas`, con la clave de servicio. Desde el
-- navegador devuelven cero filas sin error (CLAUDE.md, regla 5): nadie debe consultarlas por ahí.
--
-- ── IDEMPOTENTE ───────────────────────────────────────────────────────────────────────────────
--
-- `if not exists` en todo. Correrlo dos veces no cambia nada la segunda vez. Mientras no se corra,
-- la pestaña muestra un aviso que pide correr este archivo; el resto de la aplicación sigue igual.

create table if not exists public.personas_picking (
  id          bigint generated always as identity primary key,
  nombre      text        not null check (length(btrim(nombre)) >= 3),
  clave       text        not null unique,
  apoyo       boolean     not null default true,
  area        text        check (area in ('Web', 'Etiquetado', 'Inventario', 'Control interno', 'Otra')),
  activo      boolean     not null default true,
  creado_por  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.cuenta_personas (
  cuenta      text        not null,
  persona     text        not null,
  -- 'manual': se agregó en Ajustes. 'aprendido': se eligió a esa persona para esa cuenta en Picking
  -- o en la Planilla (paso 3 del plan) y el sistema la recuerda.
  origen      text        not null default 'manual' check (origen in ('manual', 'aprendido')),
  ultimo_uso  date,
  creado_por  text,
  created_at  timestamptz not null default now(),
  primary key (cuenta, persona)
);

alter table public.personas_picking enable row level security;
alter table public.cuenta_personas  enable row level security;
