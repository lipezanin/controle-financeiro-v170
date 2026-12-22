-- Cadastro do bem (imóvel) vai para a nuvem mesmo sem lançamento.
-- SQL Editor do Supabase → colar → Run. Idempotente.

create table if not exists public.bens (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  tipo text,
  nome text,
  descricao text,
  status text,
  valor numeric,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

alter table public.bens enable row level security;
revoke all on public.bens from anon, public;
grant select, insert, update, delete on public.bens to authenticated;

drop policy if exists cf_select_own on public.bens;
drop policy if exists cf_insert_own on public.bens;
drop policy if exists cf_update_own on public.bens;
drop policy if exists cf_delete_own on public.bens;

create policy cf_select_own on public.bens for select to authenticated
  using (auth.uid() = user_id and deleted_at is null);
create policy cf_insert_own on public.bens for insert to authenticated
  with check (auth.uid() = user_id);
create policy cf_update_own on public.bens for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy cf_delete_own on public.bens for delete to authenticated
  using (auth.uid() = user_id);

alter table public.bens add column if not exists valor numeric;

notify pgrst, 'reload schema';
