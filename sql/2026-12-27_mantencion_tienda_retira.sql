-- Mantención · la tienda corrige o retira su pedido mientras está «Recibido» (tablero 17, aprobado
-- el 26/12/2026 a partir de las observaciones de Jesús del 24/12).
--
-- Hasta hoy, «lo que escribió la tienda no se edita ni se borra» (2026-11-19_mantencion_fase1.sql,
-- sección 4). La regla nueva lo acota: mientras la solicitud está `pendiente`, la tienda la
-- corrige o la retira; desde que entra en una ruta, solo suma aclaraciones. La explicación entera
-- está en src/features/mantencion/utils/pedidoTienda.ts.
--
-- Nada se pierde:
--   · Corregir no necesita columna: el texto anterior queda en `mant_eventos` (campo
--     'descripcion', valor_anterior), y de ese evento sale también «Editado …».
--   · `retirada_en`: cuándo la retiró. Va siempre con `estado = 'descartada'` —la fila no se
--     borra, el trigger `mant_prohibir_borrado` no deja—, pero todos la leen «Retirado por la
--     tienda»: no fue Mantención la que dijo que no.
--
-- Nace en NULL, que en las filas que ya existen es la verdad: ninguna se retiró.
--
-- ORDEN: aplicar ANTES de desplegar el código. `COLUMNAS_SOLICITUD` (utils/filas.ts) la pide en
-- cada SELECT de solicitudes; sin la columna, todas esas lecturas fallan.
--
-- Aplicado en el proyecto vivo (gprhhcihysjxwmtkltib) el 27/12/2026 y verificado en
-- information_schema.

alter table mant_solicitudes add column if not exists retirada_en timestamptz;

comment on column mant_solicitudes.retirada_en is
  'Cuándo la tienda la retiró. Va con estado = descartada: se lee «Retirado por la tienda».';
