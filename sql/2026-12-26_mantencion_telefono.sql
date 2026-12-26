-- [MANTENCIÓN · tablero 15] El teléfono de Mantención que ven los técnicos en su ruta («☎ Jesús»).
--
-- Lo edita Jesús en Ajustes › Equipo y se guarda ya normalizado («+56» y 9 dígitos, ver
-- `utils/telefono.ts`). Nulo = el botón no aparece. Va en la fila única de `mant_config` (id = 1),
-- junto a los demás ajustes de Mantención.
--
-- Idempotente.

alter table mant_config add column if not exists telefono_mantencion text;
