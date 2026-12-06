-- Espelho 2.0.018: fundos, cotas diárias, alvo de balanceamento e preço-alvo.
-- SQL Editor do Supabase → colar este arquivo → Run.
-- Idempotente. Recarrega o cache do PostgREST no fim.

create table if not exists public.fundos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  nome text,
  cnpj text,
  classe text,
  instituicao text,
  conta_id bigint,
  data_inicio text,
  cotas double precision,
  custo double precision,
  cota_media double precision,
  cota_atual double precision,
  valor_mercado double precision,
  status text,
  data_cota text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create table if not exists public.fundos_movimentos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  fundo_id bigint,
  data text,
  tipo text,
  valor_bruto double precision,
  cotas double precision,
  cota double precision,
  principal double precision,
  rendimento double precision,
  ir double precision,
  valor_liquido double precision,
  cotas_restantes double precision,
  custo_restante double precision,
  observacao text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create table if not exists public.fundos_cotas (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cnpj text not null,
  data text not null,
  cota double precision not null,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, cnpj, data)
);

create table if not exists public.alocacao_alvo (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  categoria text not null,
  alvo double precision not null,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, categoria)
);

create table if not exists public.alvos_preco (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ticker text not null,
  preco_venda double precision,
  preco_compra double precision,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, ticker)
);

do $$
declare
  t text;
begin
  foreach t in array array['fundos','fundos_movimentos','fundos_cotas','alocacao_alvo','alvos_preco']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, public', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists cf_select_own on public.%I', t);
    execute format('drop policy if exists cf_insert_own on public.%I', t);
    execute format('drop policy if exists cf_update_own on public.%I', t);
    execute format('drop policy if exists cf_delete_own on public.%I', t);
    execute format('create policy cf_select_own on public.%I for select to authenticated using (auth.uid() = user_id and deleted_at is null)', t);
    execute format('create policy cf_insert_own on public.%I for insert to authenticated with check (auth.uid() = user_id)', t);
    execute format('create policy cf_update_own on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('create policy cf_delete_own on public.%I for delete to authenticated using (auth.uid() = user_id)', t);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
