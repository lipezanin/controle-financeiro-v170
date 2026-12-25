-- Espelho completo das tabelas que ainda ficavam só no aparelho.
-- Idempotente. Projeto hikgutvdbtckxggblpab.

do $$
begin
  if to_regclass('public.transacoes') is not null then
    alter table public.transacoes add column if not exists iof_brl double precision;
    alter table public.transacoes add column if not exists spread_brl double precision;
    alter table public.transacoes add column if not exists valor_usd double precision;
    alter table public.transacoes add column if not exists cotacao_efetiva double precision;
    alter table public.transacoes add column if not exists cotacao_ptax double precision;
    alter table public.transacoes add column if not exists custo_acum_usd double precision;
    alter table public.transacoes add column if not exists preco_medio_usd double precision;
    alter table public.transacoes add column if not exists conta_id bigint;
    alter table public.transacoes add column if not exists conta_destino_id bigint;
    alter table public.transacoes add column if not exists bem_id bigint;
  end if;
  if to_regclass('public.renda_fixa') is not null then
    alter table public.renda_fixa add column if not exists moeda text;
    alter table public.renda_fixa add column if not exists origem text;
    alter table public.renda_fixa add column if not exists valor_usd double precision;
    alter table public.renda_fixa add column if not exists cotacao_efetiva double precision;
    alter table public.renda_fixa add column if not exists iof_brl double precision;
    alter table public.renda_fixa add column if not exists spread_brl double precision;
    alter table public.renda_fixa add column if not exists conta_id bigint;
  end if;
  if to_regclass('public.rendimentos') is not null then
    alter table public.rendimentos add column if not exists conta_id bigint;
  end if;
  if to_regclass('public.despesas') is not null then
    alter table public.despesas add column if not exists conta_id bigint;
  end if;
  if to_regclass('public.caixa_fisico') is not null then
    alter table public.caixa_fisico add column if not exists cambio_id bigint;
  end if;
  if to_regclass('public.cotacoes_ativos') is not null then
    alter table public.cotacoes_ativos add column if not exists dividend_yield double precision;
  end if;
  if to_regclass('public.alvos_preco') is not null then
    alter table public.alvos_preco add column if not exists monitorar integer;
    alter table public.alvos_preco add column if not exists categoria text;
  end if;
  if to_regclass('public.veiculos_lancamentos') is not null then
    alter table public.veiculos_lancamentos add column if not exists conta_id bigint;
  end if;
  if to_regclass('public.bens') is not null then
    alter table public.bens add column if not exists valor numeric;
  end if;
end $$;

create table if not exists public.contas (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  apelido text,
  instituicao text,
  tipo text,
  praca text,
  moeda text,
  saldo_inicial_centavos bigint,
  data_saldo_inicial text,
  status text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create table if not exists public.caixa_cambio (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  data text,
  moeda text,
  tipo text,
  quantidade double precision,
  custo_brl double precision,
  iof_brl double precision,
  spread_brl double precision,
  cotacao double precision,
  descricao text,
  conta_origem_id bigint,
  conta_destino_id bigint,
  moeda_origem text,
  valor_origem double precision,
  moeda_destino text,
  valor_destino double precision,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create table if not exists public.metas (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  nome text,
  metrica text,
  alvo double precision,
  ate text,
  created_at text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create table if not exists public.caixa_conferencias (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  data text,
  saldo_sistema double precision,
  saldo_contado double precision,
  diferenca double precision,
  observacao text,
  ajustou_livro integer,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create table if not exists public.historico_cotacoes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ticker text not null,
  data text not null,
  preco double precision,
  moeda text,
  fonte text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, ticker, data)
);

create table if not exists public.historico_indices (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  indice text not null,
  data text not null,
  valor double precision,
  fator double precision,
  unidade text,
  fonte text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, indice, data)
);

create table if not exists public.historico_renda_fixa (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  titulo_id bigint not null,
  data text not null,
  valor_aplicado double precision,
  valor_mercado double precision,
  rentabilidade double precision,
  indexador text,
  fonte text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, titulo_id, data)
);

create table if not exists public.tickers_catalogo (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  simbolo text not null,
  nome text,
  categoria text,
  atualizado_em text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, simbolo)
);

create table if not exists public.cadastros_ocultos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sessao text not null,
  nome text not null,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, sessao, nome)
);

do $$
declare
  t text;
begin
  foreach t in array array[
    'cad_categoria_rendimento','cad_tributacao','cad_forma_recolhimento','cad_classificacao_irpfm',
    'cad_categoria_despesa','cad_situacao_pagamento','cad_instituicao','cad_tipo_movimentacao',
    'cad_moeda','cad_origem','cad_categoria_investimento','cad_liquidez','cad_indexador','cad_amortizacao'
  ]
  loop
    execute format($f$
      create table if not exists public.%I (
        user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
        nome text not null,
        codigo text,
        ativo integer,
        ordem integer,
        observacao text,
        updated_at timestamptz not null default now(),
        device_id text,
        sync_status text not null default 'synced',
        deleted_at timestamptz,
        primary key (user_id, nome)
      )
    $f$, t);
  end loop;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'contas','caixa_cambio','metas','caixa_conferencias','historico_cotacoes','historico_indices',
    'historico_renda_fixa','tickers_catalogo','cadastros_ocultos',
    'cad_categoria_rendimento','cad_tributacao','cad_forma_recolhimento','cad_classificacao_irpfm',
    'cad_categoria_despesa','cad_situacao_pagamento','cad_instituicao','cad_tipo_movimentacao',
    'cad_moeda','cad_origem','cad_categoria_investimento','cad_liquidez','cad_indexador','cad_amortizacao'
  ]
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
