-- [PLANILLA → AUDITORÍA] El nombre con que cada persona aparece en la planilla «Auditorias_KIOSCLUB»
-- (dueño: analistadeoperaciones), cuando difiere del nuestro.
--
-- ── POR QUÉ OTRA COLUMNA, SI YA EXISTE nombre_olas ────────────────────────────────────────────
--
-- Son dos planillas de dos equipos, y cada una escribe a la misma persona a su manera:
--
--     cuenta                 display_name           olas                   auditoría (Operarios B)
--     Pickers 5              Ariana Nikol Velazco   'Ariana Nikol Velazco '  'NIKOL VELAZCO'
--     Pickers 15             Cristobal Labra        'CRISTOBAL LABRA '       'CRISTOBAL ' ‹esp›
--     Laura Roiatti Finato   Diego Echeverria       'Diego Echeverría'       'DIEGOM ECHEVARRIA'
--
-- En la de auditoría, la columna K (Auditor) alimenta el BONO DE AUDITORES:
--
--     BD_B!D = XLOOKUP(referencia; MOVIMIENTOS!B:B; MOVIMIENTOS!K:K)
--     B      = SUMIFS(BD_B!F:F; BD_B!D:D; nombre; …)                → $1,5 por unidad
--
-- y un nombre que no calza exacto deja esas unidades fuera sin ningún error.
--
-- ── NULL ES LO NORMAL ─────────────────────────────────────────────────────────────────────────
--
-- Solo hace falta cuando la persona NO se encuentra en la lista comparando sin tildes, mayúsculas
-- ni espacios: «Bryan Montecinos» ya calza con 'BRYAN MONTECINOS' y no necesita nada. El registro
-- igual copia el texto EXACTO de la lista —con su espacio final, si lo tiene—, así que acá basta
-- con escribirlo de forma reconocible.
--
-- Laura Roiatti Finato (Diego) queda en NULL a propósito: el coordinador dijo el 03/12/2026 que el
-- nombre correcto es «Diego Echevarria» y la planilla dice 'DIEGOM ECHEVARRIA' en la lista y en la
-- hoja del bono. Hasta decidir cuál se usa, sus auditorías salen como «falta auditor», que es un
-- aviso visible, y no con un nombre que alguien va a tener que cambiar después.
--
-- Igual que nombre_olas: es de la PERSONA, así que cuando una cuenta cambia de manos la ruta
-- `api/picker-canonical-names` lo borra junto con el nombre.

alter table public.picker_canonical_names
  add column if not exists nombre_auditoria text;

update public.picker_canonical_names set nombre_auditoria = 'NIKOL VELAZCO'
 where key = 'Pickers 5' and nombre_auditoria is null;

update public.picker_canonical_names set nombre_auditoria = 'CRISTOBAL'
 where key = 'Pickers 15' and nombre_auditoria is null;
