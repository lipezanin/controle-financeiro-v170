-- Espelho do prejuízo informado, da foto de bens e dos veículos.
-- SQL Editor do Supabase → colar → Run. Idempotente.

create table if not exists public.irpf_prejuizo_informe (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ano integer not null,
  cesta text not null,
  valor double precision not null,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, ano, cesta)
);

create table if not exists public.irpf_foto_bem (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ano integer not null,
  grupo text not null,
  codigo text not null,
  discriminacao text,
  quantidade double precision,
  custo_anterior double precision,
  custo_atual double precision,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, ano, grupo, codigo)
);

create table if not exists public.veiculos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  nome text,
  descricao text,
  data_aquisicao text,
  status text,
  divida double precision,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create table if not exists public.veiculos_lancamentos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  veiculo_id bigint,
  data text,
  tipo text,
  valor double precision,
  ganho double precision,
  isento integer,
  classif_irpfm text,
  descricao text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

do $$
declare
  t text;
begin
  foreach t in array array['irpf_prejuizo_informe','irpf_foto_bem','veiculos','veiculos_lancamentos']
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
