-- [Ajustes › Pickers y apoyos] Un dueño por SECCIÓN en cada cuenta, con la fecha desde la que vale.
-- Pedido del coordinador el 23/12/2026; maqueta aprobada ese día (v2) y actualizada (v3).
--
-- ── POR QUÉ HACE FALTA ────────────────────────────────────────────────────────────────────────
--
-- `picker_canonical_names` guarda UN dueño por cuenta, el mismo para Seco y Congelados, y sin
-- fecha. Del 21 al 23/12/2026 la cuenta «Movimiento interno» se usó en los dos lados, y las 144
-- cajas de Congelados que se armaron con ella salieron con «Josue Suazo» en la etiqueta: era el
-- dueño de la cuenta y nadie escribió otro nombre. Y cambiar el dueño regía también hacia atrás,
-- en todo lo que todavía no se registraba.
--
-- Cada fila de esta tabla dice: desde `desde`, la sección `seccion` de la cuenta `cuenta` la arma
-- `persona`. La vigente en un día es la de `desde` más reciente que no pase ese día. Una `persona`
-- vacía es «sin persona propia: usa a la de la otra sección». Sin ninguna fila para una cuenta
-- rige el dueño de siempre, `picker_canonical_names`. Las reglas están en
-- `ajustes/duenosPorSeccion.ts`.
--
-- `cuenta` va en minúsculas, como `claveDeCuenta`: Odoo devuelve «Control Interno» y la tabla de
-- nombres dice «control interno». `persona` es el nombre como se muestra, igual que `display_name`.
--
-- ── RLS SIN POLÍTICAS, A PROPÓSITO ────────────────────────────────────────────────────────────
--
-- Igual que `personas_picking`: se lee y se escribe solo desde `/api/pickers-personas`, con la clave
-- de servicio, y Estadísticas la lee desde el servidor. Desde el navegador devuelve cero filas sin
-- error (CLAUDE.md, regla 5).
--
-- ── IDEMPOTENTE Y SIN APURO ───────────────────────────────────────────────────────────────────
--
-- Se puede correr dos veces. La app funciona igual antes y después: sin la tabla, cada cuenta
-- sigue con su dueño de siempre y la pantalla no ofrece elegir por sección. Correr de a UNA
-- sentencia (CLAUDE.md, regla 1).

create table if not exists public.cuenta_duenos (
  id          bigint generated always as identity primary key,
  cuenta      text        not null check (cuenta = lower(btrim(cuenta)) and length(cuenta) > 0),
  seccion     text        not null check (seccion in ('seco', 'congelados')),
  persona     text        not null default '' check (persona = btrim(persona)),
  desde       date        not null,
  creado_por  text,
  created_at  timestamptz not null default now()
);

-- Un cambio por cuenta, sección y día: guardar otra vez el mismo día lo reemplaza.
create unique index if not exists cuenta_duenos_unico on public.cuenta_duenos (cuenta, seccion, desde);

alter table public.cuenta_duenos enable row level security;

-- Comprobación: la tabla existe y está vacía la primera vez.
select count(*) as filas from public.cuenta_duenos;
