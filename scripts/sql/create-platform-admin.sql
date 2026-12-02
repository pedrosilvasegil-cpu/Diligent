-- =============================================================================
-- Otorga acceso de SUPERADMINISTRADOR a un usuario existente.
--
-- 1. Cree el usuario en Supabase → Authentication → Users → "Add user"
--    (marque "Auto Confirm User") o invítelo desde ese mismo panel.
-- 2. Reemplace el correo y ejecute este script en Supabase → SQL Editor.
--
-- Se ejecuta como rol postgres (fuera de RLS) a propósito: no existe ninguna
-- vía desde la aplicación para crear superadministradores.
-- =============================================================================
insert into public.platform_admins (user_id)
select id from public.profiles where email = 'admin@su-dominio.com'
on conflict do nothing
returning user_id;
