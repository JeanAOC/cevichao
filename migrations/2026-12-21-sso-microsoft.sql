-- Inicio de sesión con Microsoft Entra ID (SSO).
-- Ejecutar en Supabase → SQL Editor ANTES de publicar el login nuevo. Es seguro ejecutarlo más de una vez.

-- 1. Las cuentas nuevas toman el nombre que entrega Microsoft (antes quedaba el inicio del correo).
--    Las cuentas que ya existen no se tocan.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
      nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(new.raw_user_meta_data->>'name'), ''),
      nullif(split_part(new.email, '@', 1), ''),
      'Usuario'
    )
  );
  return new;
end;
$$;

-- 2. REVISAR antes del cambio: cuentas actuales con sus permisos.
--    Quien tenga un correo que NO sea el de su cuenta Microsoft entraría como una persona nueva
--    (sin historial, deudas ni permisos).
select p.display_name, u.email, u.last_sign_in_at,
       p.is_admin, to_jsonb(p)->>'can_collect' as can_collect,
       to_jsonb(p)->>'can_organize' as can_organize, to_jsonb(p)->>'can_audit' as can_audit
from auth.users u
join public.profiles p on p.id = u.id
order by u.email;

-- 3. Para corregir un correo (uno por uno, quitando los guiones). Hacerlo antes de que esa persona
--    entre con Microsoft por primera vez.
-- update auth.users
--   set email = 'nombre@empresa.com'
--   where email = 'correo.anterior@ejemplo.com';
-- update auth.identities
--   set identity_data = jsonb_set(identity_data, '{email}', '"nombre@empresa.com"')
--   where provider = 'email' and identity_data->>'email' = 'correo.anterior@ejemplo.com';

-- 4. Solo Microsoft puede crear cuentas nuevas. Las cuentas que ya existen siguen entrando.
--    Después de ejecutar, ACTIVARLO en Authentication → Hooks → Before User Created.
--    Para dar de alta a otra persona externa habrá que desactivarlo un momento.
create or replace function public.only_microsoft_signups(event jsonb)
returns jsonb language plpgsql as $$
begin
  if event->'user'->'app_metadata'->>'provider' is distinct from 'azure' then
    return jsonb_build_object('error', jsonb_build_object(
      'message', 'Las cuentas nuevas se crean entrando con Microsoft.',
      'http_code', 403
    ));
  end if;
  return '{}'::jsonb;
end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.only_microsoft_signups(jsonb) to supabase_auth_admin;
revoke execute on function public.only_microsoft_signups(jsonb) from authenticated, anon, public;
