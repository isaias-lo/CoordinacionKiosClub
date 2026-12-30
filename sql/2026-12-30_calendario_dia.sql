-- [Planilla] La foto del calendario de cada día, de Seco y de Congelados.
-- Pedido del coordinador el 30/12/2026 («Sí, guardar la foto diaria», con la tabla nueva aprobada).
--
-- ── POR QUÉ HACE FALTA ────────────────────────────────────────────────────────────────────────
--
-- `calendario_central` y `calendario_congelados` son plantillas por día de la semana y guardan solo
-- la vigente: no tienen historia. La Planilla de un día pasado usaba la plantilla de HOY, y el
-- viernes 18 y el sábado 19/12 salían vacíos porque desde el 27/12 el viernes y el sábado están en
-- cero (#973 lo arregló sumando las tiendas que trabajaron). Y el calendario de Congelados cambia
-- seguido: para un día pasado no había cómo decir qué tienda quedó «sin movimiento».
--
-- Cada fila es la lista del día `fecha` como la armó Picking: el calendario de ese día de la semana
-- más las tiendas de adelanto, en ese orden. La guarda el servidor (`/api/calendario-dia`), que la
-- arma con lo que dice la base; Picking solo le avisa cuando algo cambia. Se reescribe durante el
-- día y queda la última. Las reglas están en `planilla/fotoDelCalendario.ts`.
--
-- ── RLS SIN POLÍTICAS, A PROPÓSITO ────────────────────────────────────────────────────────────
--
-- Igual que `cuenta_duenos`: se lee y se escribe solo desde `/api/calendario-dia`, con la clave de
-- servicio. Desde el navegador devuelve cero filas sin error (CLAUDE.md, regla 5).
--
-- ── IDEMPOTENTE ───────────────────────────────────────────────────────────────────────────────
--
-- Se puede correr dos veces. Sin la tabla la app funciona como antes: un día pasado usa la
-- plantilla vigente más las tiendas que trabajaron. Correr de a UNA sentencia (CLAUDE.md, regla 1).

create table if not exists public.calendario_dia (
  fecha       date        not null,
  tipo        text        not null check (tipo in ('seco', 'congelados')),
  tiendas     text[]      not null,
  guardado_en timestamptz not null default now(),
  primary key (fecha, tipo)
);

alter table public.calendario_dia enable row level security;
