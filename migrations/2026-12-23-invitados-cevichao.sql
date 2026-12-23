-- Pedidos de Cevichao para invitados SIN cuenta (los pone un administrador desde Administrar → Pedidos).
-- Ejecutar en Supabase → SQL Editor ANTES de usar «Invitado sin cuenta». Es seguro ejecutarlo más de una vez.
--
-- Un pedido de invitado queda con user_id = null y el nombre en guest_name. La restricción
-- unique (user_id, order_date) sigue valiendo para las cuentas (los null no chocan entre sí).

alter table public.orders alter column user_id drop not null;
alter table public.orders add column if not exists guest_name text;

-- Un pedido tiene dueño: una cuenta o un nombre de invitado (nunca ninguno de los dos).
alter table public.orders drop constraint if exists orders_owner_check;
alter table public.orders add constraint orders_owner_check
  check (user_id is not null or nullif(trim(guest_name), '') is not null);
