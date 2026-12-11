-- [MANTENCIÓN · FASE 2] El técnico entra a su ruta: /mantencion/tecnico.
--
-- El rol `tecnico-mantencion` existía desde la Fase 1 sin pantallas (inicio y permiso: solo
-- /perfil). Ahora tiene la suya (tablero 11, mockup aprobado el 11/12/2026).
--
-- OJO, el orden importa: el permiso de cada persona se COPIA del rol a su `app_metadata` cuando
-- se le asigna (ver `permisoDelRol`, PR #826). Por eso esto va ANTES de crear las cuentas de los
-- técnicos: una cuenta creada antes quedaría con el permiso viejo hasta que alguien le vuelva a
-- guardar el rol en Usuarios. Al 11/12/2026 no hay ninguna cuenta con este rol.
--
-- Idempotente.

update roles
   set home_path = '/mantencion/tecnico',
       allowed_paths = array['/mantencion/tecnico', '/perfil']
 where id = 'tecnico-mantencion';
