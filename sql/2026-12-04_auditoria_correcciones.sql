-- [PLANILLA → ¿QUIÉN AUDITÓ?] Quién auditó de verdad una celda, cuando no es el dueño de la cuenta.
--
-- Odoo guarda la CUENTA con que se auditó, no la persona. Si dos personas comparten una cuenta —se
-- daña una pistola y Camilo Sanchez y Karla Solar auditan con Pickers 17—, la Planilla y la columna
-- K de «Auditorias_KIOSCLUB» (que paga el bono de auditores) dicen el dueño en todas. Esta tabla
-- guarda lo que se corrige en la Planilla durante el día; «Registrar auditoría» lo escribe.
-- Mockup aprobado el 04/12/2026. Ver `src/features/picking/planilla/correccionAuditor.ts`.
--
-- La llave es día + tienda + sección + cuenta: medido sobre 01/09 → 02/12/2026, 23 de 1.629 celdas
-- las auditaron DOS cuentas, y corregir una no puede cambiar la otra. El día es el de la tienda en
-- la Planilla (el del origen de la auditoría).
--
-- RLS activo y SIN políticas a propósito: se lee y se escribe solo desde el servidor
-- (`/api/planilla-auditor`, `/api/planilla-auditoria`) con la clave de servicio.

create table if not exists public.auditoria_correcciones (
  fecha        date        not null,
  cod          text        not null,
  seccion      text        not null check (seccion in ('Comida', 'Aseo', 'Hogar', 'Chocolates')),
  cuenta       text        not null,
  persona      text        not null check (length(trim(persona)) between 1 and 80),
  cambiado_por text,
  updated_at   timestamptz not null default now(),
  primary key (fecha, cod, seccion, cuenta)
);

alter table public.auditoria_correcciones enable row level security;
