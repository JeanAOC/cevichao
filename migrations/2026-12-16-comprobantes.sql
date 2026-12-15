-- Comprobantes de pago («Ya pagué»). Ejecutar UNA vez en Supabase → SQL Editor. Es seguro ejecutarlo más de una vez.
-- La persona marca su deuda como pagada (transferencia con foto del comprobante, o efectivo) y un admin la revisa.
-- Al aprobarla o rechazarla se BORRA la foto: así el almacenamiento casi no crece.
-- debt_id: «c:<id del pedido>» (Cevichao), «h:<id>» (Cevichocho) o «e:<id>» (Cumpleaños).

create table if not exists payment_claims (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  debt_id     text not null unique,
  module      text not null check (module in ('cevichao', 'cevichocho', 'cumple')),
  method      text not null check (method in ('transfer', 'cash')),
  -- Ruta de la foto en el bucket «comprobantes» (null = efectivo, o foto ya borrada)
  proof_path  text,
  status      text not null default 'pending' check (status in ('pending', 'rejected')),
  -- Motivo, cuando el admin rechaza
  note        text not null default '',
  created_at  timestamptz not null default now()
);

create index if not exists payment_claims_user_idx on payment_claims (user_id);

-- Todos pueden VER que hay un comprobante por revisar; escribir solo desde la app (service role), con permisos validados.
alter table payment_claims enable row level security;
drop policy if exists "view_payment_claims" on payment_claims;
create policy "view_payment_claims" on payment_claims for select to authenticated using (true);

-- Bucket privado para las fotos. Se leen con enlaces firmados que solo genera la app para admins.
insert into storage.buckets (id, name, public) values ('comprobantes', 'comprobantes', false)
on conflict (id) do nothing;
