-- [Planilla ↔ Picking] Quién cambió el nombre de una tarjeta y desde dónde.
-- Paso 3c del plan de pickers compartidos y apoyos; mockup aprobado el 02/12/2026 (fila 4).
--
-- ── POR QUÉ HACE FALTA ────────────────────────────────────────────────────────────────────────
--
-- Desde el #847 el nombre de una tarjeta de Picking —tienda + cuenta + día, en
-- `picking_session_state`— es también el de la Planilla, y desde el paso 3c se puede cambiar de
-- los dos lados. La tabla guarda solo el último nombre y la hora, no quién lo cambió ni desde
-- dónde. Sin eso la tarjeta de Picking no puede decir «Cambiado en la Planilla a las 12:41», y
-- quien la mira ve un nombre que nadie escribió ahí sin saber de dónde salió.
--
-- ── LO QUE AGREGA ─────────────────────────────────────────────────────────────────────────────
--
--   cambiado_por ... quien guardó, como lo devuelve `verifyActor` (el nombre del perfil).
--   origen ......... 'picking' o 'planilla'. Nulo en lo anterior y en los otros usos de la
--                    tabla (batch, peso, progreso de Odoo, tienda terminada), que no son nombres.
--
-- ── ES ADITIVO: SE PUEDE CORRER ANTES DEL MERGE ───────────────────────────────────────────────
--
-- Dos columnas que aceptan nulo y sin default, así que no reescribe ninguna fila. El código de
-- hoy pide sus columnas por nombre y no le cambia nada. El del PR las usa si existen y, si no,
-- guarda y lee como antes (ver `faltaTrazaDelNombre`). Las políticas no cambian: la tabla ya tiene
-- `picking_session_state_auth` (ALL, authenticated), que cubre las columnas nuevas.
--
-- `if not exists` en las columnas y la restricción se borra antes de crearla: correrlo dos veces
-- no cambia nada la segunda vez.

alter table public.picking_session_state add column if not exists cambiado_por text;

alter table public.picking_session_state add column if not exists origen text;

alter table public.picking_session_state drop constraint if exists picking_session_state_origen_check;

alter table public.picking_session_state add constraint picking_session_state_origen_check
  check (origen is null or origen in ('picking', 'planilla'));
