-- [MANTENCIÓN · FASE 2] Cuándo se pidió y cuándo llegó cada material.
--
-- La pestaña «Materiales» de la planilla «Mantención KiosClub — Registro» ya traía «Fecha de pedido»
-- y «Fecha de recepción» (diseño original de la hoja). `mant_materiales` solo guardaba el estado
-- actual: sin estas dos columnas esas fechas no se podían saber después. Las pone la API al pasar
-- a «Pedido» y a «Llegó» (ver api/mantencion/materiales/route.ts). Solo agrega; idempotente.

alter table mant_materiales add column if not exists pedido_en timestamptz;
alter table mant_materiales add column if not exists llego_en  timestamptz;
