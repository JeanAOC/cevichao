-- Auditoría: registro de quién marca pagos, aprueba comprobantes, borra pedidos o cambia el pagador.
-- Ejecutar UNA vez en Supabase → SQL Editor. Es seguro ejecutarlo más de una vez.
--
-- Quién puede ver la auditoría: solo quien tenga profiles.can_audit = true (NO basta ser admin).

alter table profiles add column if not exists can_audit boolean not null default false;
-- Los usuarios solo pueden editar su propio display_name (nunca is_admin, can_audit, etc.). Es lo mismo que hace
-- migrations/2026-11-12-pagos.sql; se repite aquí para que el permiso de auditoría quede cerrado aunque aquella no se haya corrido.
revoke update on profiles from authenticated, anon;
grant update (display_name) on profiles to authenticated;

-- Solo estas dos personas. Revisa el resultado: debe decir «2 rows»; si dice menos, el nombre no coincide exactamente.
update profiles set can_audit = true where display_name in ('Jean Admin', 'Jeremy Muñoz');
select display_name, can_audit from profiles where can_audit order by display_name;

create table if not exists audit_log (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  -- Quién hizo la acción (se guarda también el nombre por si la cuenta se borra)
  actor_id       uuid references profiles(id) on delete set null,
  actor_name     text not null,
  -- mark_paid, unmark_paid, mark_all_paid, approve_claim, reject_claim, claim_submit, claim_cancel, delete_order, set_payer
  action         text not null,
  module         text,
  -- A quién afecta
  target_user_id uuid references profiles(id) on delete set null,
  target_name    text,
  detail         text not null default '',
  amount         numeric(10,2),
  meta           jsonb not null default '{}'::jsonb
);

create index if not exists audit_log_created_idx on audit_log (created_at desc);
create index if not exists audit_log_actor_idx on audit_log (actor_id);

-- Sin políticas: nadie la lee ni escribe desde el navegador. Solo la app (service role), y solo muestra la pantalla a quien tiene can_audit.
alter table audit_log enable row level security;

-- El registro no se edita ni se borra (ni por error de la app): solo se agregan filas.
create or replace function audit_log_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'audit_log es solo de lectura: no se puede editar ni borrar';
end;
$$;
drop trigger if exists audit_log_no_change on audit_log;
create trigger audit_log_no_change before update or delete on audit_log
  for each row execute function audit_log_immutable();
