-- Espelho do Controle Financeiro no projeto NOVO (hikgutvdbtckxggblpab).
-- Cole este arquivo inteiro no SQL Editor e clique em Run. Pode rodar uma segunda vez.

-- Espelho PostgreSQL do SQLite local (controle financeiro).
-- Projeto: wnhytbojvaiamlofkaoe
-- Aplicar no SQL Editor do Supabase (MCP/service_role). A chave anon NÃO executa DDL.
-- RLS: cada linha pertence a auth.uid(). Anon não lê nada.

create extension if not exists pgcrypto;

create or replace function public.cf_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Colunas de sync repetidas em toda tabela de dados:
--   user_id      uuid  dono (auth.users)
--   local_id     bigint id do SQLite neste dispositivo
--   updated_at   timestamptz
--   device_id    text
--   sync_status  synced | pending | conflict
--   deleted_at   timestamptz  (soft delete)

create table if not exists public.perfis (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  device_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.cf_cria_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfis (user_id, email)
  values (new.id, new.email)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists cf_cria_perfil on auth.users;
create trigger cf_cria_perfil
  after insert on auth.users
  for each row execute function public.cf_cria_perfil();

create table if not exists public.configuracoes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chave text not null,
  valor text not null,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, chave)
);

create table if not exists public.indicadores (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chave text not null,
  valor double precision,
  unidade text,
  atualizado_em text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, chave)
);

create table if not exists public.cadastros (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  grupo text not null,
  valor text not null,
  ordem integer not null default 0,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, local_id),
  unique (user_id, grupo, valor)
);

create table if not exists public.tipos_rendimento (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  nome text not null,
  origem text not null,
  categoria text not null,
  tributacao text not null,
  forma_recolhimento text not null,
  classificacao_irpfm text not null,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, local_id),
  unique (user_id, nome)
);

create table if not exists public.mapeamento_fiscal (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  categoria text not null,
  grupo_fiscal text not null,
  classif_irpfm_gc text not null,
  forma_recolhimento_gc text not null,
  aliquota_padrao double precision not null default 0,
  isencao_20k integer not null default 0,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, categoria)
);

create table if not exists public.ativos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  ticker text not null,
  nome text,
  categoria text not null,
  emissor text,
  liquidez text,
  moeda text not null default 'BRL',
  observacao text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, local_id),
  unique (user_id, ticker, categoria)
);

create table if not exists public.transacoes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  nota text,
  data text not null,
  tipo_operacao text not null,
  categoria text,
  ticker text,
  liquidez text,
  emissor text,
  instituicao text,
  instituicao_destino text,
  moeda text not null default 'BRL',
  origem text,
  quantidade double precision,
  proporcao_desdob double precision,
  fator_desdob double precision,
  valor_orig double precision,
  taxas_orig double precision default 0,
  valor_liq_orig double precision,
  cotacao double precision,
  valor_brl double precision,
  classif_irpfm text,
  forma_recolhimento text,
  qtd_anterior double precision,
  custo_ant_brl double precision,
  qtd_acumulada double precision,
  custo_acum_brl double precision,
  preco_medio_brl double precision,
  ganho_capital_brl double precision,
  ganho_capital_orig double precision,
  ganho_cambial double precision,
  observacao text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create index if not exists idx_cf_tx_data on public.transacoes (user_id, data);
create index if not exists idx_cf_tx_ticker on public.transacoes (user_id, ticker);

create table if not exists public.renda_fixa (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  nome text,
  ticker text,
  tipo_movimento text,
  tipo_rf text,
  emissor text,
  instituicao text,
  indexador text,
  taxa double precision,
  data_aplicacao text,
  valor_aplicado double precision,
  prazo_dias integer,
  data_vencimento text,
  liquidez text,
  amortizacao text,
  isencao_ir integer not null default 0,
  irpfm text,
  status text not null default 'Ativo',
  data_resgate text,
  tipo_resgate text,
  valor_resgatado double precision,
  ir_pago double precision,
  valor_liq_recebido double precision,
  lancado_rendimentos integer not null default 0,
  valor_mercado double precision,
  atualizado_em text,
  fonte_atualizacao text,
  qtd_tesouro double precision,
  pu_atual double precision,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create table if not exists public.rendimentos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  data text not null,
  tipo text,
  origem text,
  categoria text,
  tributacao text,
  forma_recolhimento text,
  classificacao_irpfm text,
  instituicao text,
  ticker text,
  descricao text,
  moeda text not null default 'BRL',
  valor_bruto_orig double precision,
  cotacao double precision,
  valor_bruto_brl double precision,
  ir_retido double precision not null default 0,
  valor_liquido double precision,
  valor_computavel_irpfm double precision,
  observacao text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create index if not exists idx_cf_rend_data on public.rendimentos (user_id, data);

create table if not exists public.despesas (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  data_vencimento text not null,
  categoria text,
  descricao text,
  instituicao text,
  valor double precision not null,
  data_pagamento text,
  situacao text,
  observacao text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create table if not exists public.caixa_fisico (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  data text not null,
  tipo text not null check (tipo in ('Depósito', 'Saque')),
  valor double precision not null,
  descricao text,
  observacao text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, local_id)
);

create table if not exists public.posicoes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  ticker text not null,
  categoria text not null,
  emissor text,
  liquidez text,
  quantidade double precision not null default 0,
  preco_medio double precision,
  preco_atual double precision,
  valor_investido double precision,
  valor_atual double precision,
  lucro_prejuizo double precision,
  lucro_pct double precision,
  proventos_liq double precision default 0,
  lucro_proventos double precision,
  ativa integer not null default 1,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, local_id),
  unique (user_id, ticker, categoria)
);

create table if not exists public.impostos_mensais (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  ano integer not null,
  mes integer not null check (mes between 1 and 12),
  dist_lucros double precision not null default 0,
  demais_computaveis double precision not null default 0,
  gc_obrigatorio double precision not null default 0,
  base_mensal double precision not null default 0,
  base_acumulada double precision not null default 0,
  credito_rendimentos double precision not null default 0,
  credito_darf_gc double precision not null default 0,
  credito_mensal double precision not null default 0,
  credito_acumulado double precision not null default 0,
  aliquota_efetiva double precision not null default 0,
  imposto_teorico double precision not null default 0,
  escudo_fiscal double precision not null default 0,
  teto_adicional double precision not null default 0,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, local_id),
  unique (user_id, ano, mes)
);

create table if not exists public.darf_gc (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id bigint not null,
  ano integer not null,
  mes integer not null check (mes between 1 and 12),
  codigo text not null default '6015',
  vendas_rv double precision not null default 0,
  gc_apurado double precision not null default 0,
  isento integer not null default 0,
  imposto double precision not null default 0,
  pago integer not null default 0,
  data_pagamento text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, local_id),
  unique (user_id, ano, mes)
);

create table if not exists public.cotacoes_ativos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ticker text not null,
  preco double precision not null,
  moeda text not null default 'BRL',
  fonte text,
  data_preco text,
  atualizado_em text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, ticker)
);

create table if not exists public.cotacoes_cambio (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data text not null,
  moeda text not null,
  cotacao_compra double precision,
  cotacao_venda double precision not null,
  fonte text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, data, moeda)
);

create table if not exists public.snapshots_patrimonio (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data text not null,
  custo double precision,
  mercado double precision,
  caixa double precision,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'pending' check (sync_status in ('synced', 'pending', 'conflict')),
  deleted_at timestamptz,
  primary key (user_id, data)
);

-- RLS: dono só vê as próprias linhas. Anon zerado.
do $$
declare
  t text;
begin
  foreach t in array array[
    'perfis','configuracoes','indicadores','cadastros','tipos_rendimento','mapeamento_fiscal',
    'ativos','transacoes','renda_fixa','rendimentos','despesas','caixa_fisico','posicoes',
    'impostos_mensais','darf_gc','cotacoes_ativos','cotacoes_cambio','snapshots_patrimonio'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, public', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists cf_select_own on public.%I', t);
    execute format('drop policy if exists cf_insert_own on public.%I', t);
    execute format('drop policy if exists cf_update_own on public.%I', t);
    execute format('drop policy if exists cf_delete_own on public.%I', t);
    if t = 'perfis' then
      execute 'create policy cf_select_own on public.perfis for select to authenticated using (auth.uid() = user_id)';
      execute 'create policy cf_insert_own on public.perfis for insert to authenticated with check (auth.uid() = user_id)';
      execute 'create policy cf_update_own on public.perfis for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)';
    else
      execute format('create policy cf_select_own on public.%I for select to authenticated using (auth.uid() = user_id and deleted_at is null)', t);
      execute format('create policy cf_insert_own on public.%I for insert to authenticated with check (auth.uid() = user_id)', t);
      execute format('create policy cf_update_own on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
      execute format('create policy cf_delete_own on public.%I for delete to authenticated using (auth.uid() = user_id)', t);
    end if;
  end loop;
end;
$$;

grant usage on schema public to authenticated;

-- Alinha o Supabase com o SQLite do aplicativo.
-- Idempotente: pode rodar de novo. A chave anon NÃO executa isto.
-- SQL Editor do projeto wnhytbojvaiamlofkaoe → Run.
-- No fim recarrega o cache do PostgREST (senão o app continua vendo o schema velho).

create sequence if not exists public.cf_local_id_seq;

-- Tabelas que o app espelha e que podem nem existir na nuvem.
create table if not exists public.mapeamento_fiscal (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  categoria text not null,
  grupo_fiscal text not null,
  classif_irpfm_gc text not null,
  forma_recolhimento_gc text not null,
  aliquota_padrao double precision not null default 0,
  isencao_20k integer not null default 0,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, categoria)
);

create table if not exists public.cotacoes_ativos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ticker text not null,
  preco double precision not null,
  moeda text not null default 'BRL',
  fonte text,
  data_preco text,
  atualizado_em text,
  dividend_yield double precision,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, ticker)
);

create table if not exists public.cotacoes_cambio (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data text not null,
  moeda text not null,
  cotacao_compra double precision,
  cotacao_venda double precision not null,
  fonte text,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, data, moeda)
);

create table if not exists public.snapshots_patrimonio (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data text not null,
  custo double precision,
  mercado double precision,
  caixa double precision,
  updated_at timestamptz not null default now(),
  device_id text,
  sync_status text not null default 'synced',
  deleted_at timestamptz,
  primary key (user_id, data)
);

-- Colunas de controle em toda tabela já criada (versões antigas não tinham).
do $$
declare
  t text;
begin
  foreach t in array array[
    'configuracoes','indicadores','cadastros','tipos_rendimento','mapeamento_fiscal',
    'ativos','transacoes','renda_fixa','rendimentos','despesas','caixa_fisico','posicoes',
    'impostos_mensais','darf_gc','cotacoes_ativos','cotacoes_cambio','snapshots_patrimonio'
  ]
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('alter table public.%I add column if not exists user_id uuid', t);
    execute format('alter table public.%I add column if not exists updated_at timestamptz default now()', t);
    execute format('alter table public.%I add column if not exists device_id text', t);
    execute format('alter table public.%I add column if not exists sync_status text default ''synced''', t);
    execute format('alter table public.%I add column if not exists deleted_at timestamptz', t);
  end loop;
end $$;

-- local_id = id do SQLite. Sem ele o upsert não acha a mesma linha.
do $$
declare
  t text;
begin
  foreach t in array array[
    'cadastros','tipos_rendimento','ativos','transacoes','renda_fixa',
    'rendimentos','despesas','caixa_fisico','posicoes','impostos_mensais','darf_gc'
  ]
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('alter table public.%I add column if not exists local_id bigint', t);
    execute format(
      'update public.%I set local_id = nextval(''public.cf_local_id_seq'') where local_id is null',
      t
    );
  end loop;
end $$;

-- cadastros
alter table if exists public.cadastros add column if not exists grupo text;
alter table if exists public.cadastros add column if not exists valor text;
alter table if exists public.cadastros add column if not exists ordem integer default 0;

-- tipos de rendimento
alter table if exists public.tipos_rendimento add column if not exists nome text;
alter table if exists public.tipos_rendimento add column if not exists origem text;
alter table if exists public.tipos_rendimento add column if not exists categoria text;
alter table if exists public.tipos_rendimento add column if not exists tributacao text;
alter table if exists public.tipos_rendimento add column if not exists forma_recolhimento text;
alter table if exists public.tipos_rendimento add column if not exists classificacao_irpfm text;

-- mapeamento fiscal
alter table if exists public.mapeamento_fiscal add column if not exists categoria text;
alter table if exists public.mapeamento_fiscal add column if not exists grupo_fiscal text;
alter table if exists public.mapeamento_fiscal add column if not exists classif_irpfm_gc text;
alter table if exists public.mapeamento_fiscal add column if not exists forma_recolhimento_gc text;
alter table if exists public.mapeamento_fiscal add column if not exists aliquota_padrao double precision default 0;
alter table if exists public.mapeamento_fiscal add column if not exists isencao_20k integer default 0;

-- ativos
alter table if exists public.ativos add column if not exists ticker text;
alter table if exists public.ativos add column if not exists nome text;
alter table if exists public.ativos add column if not exists categoria text;
alter table if exists public.ativos add column if not exists emissor text;
alter table if exists public.ativos add column if not exists liquidez text;
alter table if exists public.ativos add column if not exists moeda text default 'BRL';
alter table if exists public.ativos add column if not exists observacao text;

-- transacoes (livro-razão, inclusive campos internacionais e de custo)
alter table if exists public.transacoes add column if not exists nota text;
alter table if exists public.transacoes add column if not exists data text;
alter table if exists public.transacoes add column if not exists tipo_operacao text;
alter table if exists public.transacoes add column if not exists categoria text;
alter table if exists public.transacoes add column if not exists ticker text;
alter table if exists public.transacoes add column if not exists liquidez text;
alter table if exists public.transacoes add column if not exists emissor text;
alter table if exists public.transacoes add column if not exists instituicao text;
alter table if exists public.transacoes add column if not exists instituicao_destino text;
alter table if exists public.transacoes add column if not exists moeda text default 'BRL';
alter table if exists public.transacoes add column if not exists origem text;
alter table if exists public.transacoes add column if not exists quantidade double precision;
alter table if exists public.transacoes add column if not exists proporcao_desdob double precision;
alter table if exists public.transacoes add column if not exists fator_desdob double precision;
alter table if exists public.transacoes add column if not exists valor_orig double precision;
alter table if exists public.transacoes add column if not exists taxas_orig double precision default 0;
alter table if exists public.transacoes add column if not exists valor_liq_orig double precision;
alter table if exists public.transacoes add column if not exists cotacao double precision;
alter table if exists public.transacoes add column if not exists valor_brl double precision;
alter table if exists public.transacoes add column if not exists classif_irpfm text;
alter table if exists public.transacoes add column if not exists forma_recolhimento text;
alter table if exists public.transacoes add column if not exists qtd_anterior double precision;
alter table if exists public.transacoes add column if not exists custo_ant_brl double precision;
alter table if exists public.transacoes add column if not exists qtd_acumulada double precision;
alter table if exists public.transacoes add column if not exists custo_acum_brl double precision;
alter table if exists public.transacoes add column if not exists preco_medio_brl double precision;
alter table if exists public.transacoes add column if not exists ganho_capital_brl double precision;
alter table if exists public.transacoes add column if not exists ganho_capital_orig double precision;
alter table if exists public.transacoes add column if not exists ganho_cambial double precision;
alter table if exists public.transacoes add column if not exists iof_brl double precision default 0;
alter table if exists public.transacoes add column if not exists spread_brl double precision default 0;
alter table if exists public.transacoes add column if not exists valor_usd double precision;
alter table if exists public.transacoes add column if not exists cotacao_efetiva double precision;
alter table if exists public.transacoes add column if not exists cotacao_ptax double precision;
alter table if exists public.transacoes add column if not exists custo_acum_usd double precision;
alter table if exists public.transacoes add column if not exists preco_medio_usd double precision;
alter table if exists public.transacoes add column if not exists observacao text;

-- renda fixa
alter table if exists public.renda_fixa add column if not exists nome text;
alter table if exists public.renda_fixa add column if not exists ticker text;
alter table if exists public.renda_fixa add column if not exists tipo_movimento text;
alter table if exists public.renda_fixa add column if not exists tipo_rf text;
alter table if exists public.renda_fixa add column if not exists emissor text;
alter table if exists public.renda_fixa add column if not exists instituicao text;
alter table if exists public.renda_fixa add column if not exists indexador text;
alter table if exists public.renda_fixa add column if not exists taxa double precision;
alter table if exists public.renda_fixa add column if not exists data_aplicacao text;
alter table if exists public.renda_fixa add column if not exists valor_aplicado double precision;
alter table if exists public.renda_fixa add column if not exists prazo_dias integer;
alter table if exists public.renda_fixa add column if not exists data_vencimento text;
alter table if exists public.renda_fixa add column if not exists liquidez text;
alter table if exists public.renda_fixa add column if not exists amortizacao text;
alter table if exists public.renda_fixa add column if not exists isencao_ir integer default 0;
alter table if exists public.renda_fixa add column if not exists irpfm text;
alter table if exists public.renda_fixa add column if not exists status text default 'Ativo';
alter table if exists public.renda_fixa add column if not exists data_resgate text;
alter table if exists public.renda_fixa add column if not exists tipo_resgate text;
alter table if exists public.renda_fixa add column if not exists valor_resgatado double precision;
alter table if exists public.renda_fixa add column if not exists ir_pago double precision;
alter table if exists public.renda_fixa add column if not exists valor_liq_recebido double precision;
alter table if exists public.renda_fixa add column if not exists lancado_rendimentos integer default 0;
alter table if exists public.renda_fixa add column if not exists valor_mercado double precision;
alter table if exists public.renda_fixa add column if not exists atualizado_em text;
alter table if exists public.renda_fixa add column if not exists fonte_atualizacao text;
alter table if exists public.renda_fixa add column if not exists qtd_tesouro double precision;
alter table if exists public.renda_fixa add column if not exists pu_atual double precision;
alter table if exists public.renda_fixa add column if not exists moeda text default 'BRL';
alter table if exists public.renda_fixa add column if not exists origem text default 'Nacional';
alter table if exists public.renda_fixa add column if not exists valor_usd double precision;
alter table if exists public.renda_fixa add column if not exists cotacao_efetiva double precision;
alter table if exists public.renda_fixa add column if not exists iof_brl double precision default 0;
alter table if exists public.renda_fixa add column if not exists spread_brl double precision default 0;

-- rendimentos
alter table if exists public.rendimentos add column if not exists data text;
alter table if exists public.rendimentos add column if not exists tipo text;
alter table if exists public.rendimentos add column if not exists origem text;
alter table if exists public.rendimentos add column if not exists categoria text;
alter table if exists public.rendimentos add column if not exists tributacao text;
alter table if exists public.rendimentos add column if not exists forma_recolhimento text;
alter table if exists public.rendimentos add column if not exists classificacao_irpfm text;
alter table if exists public.rendimentos add column if not exists instituicao text;
alter table if exists public.rendimentos add column if not exists ticker text;
alter table if exists public.rendimentos add column if not exists descricao text;
alter table if exists public.rendimentos add column if not exists moeda text default 'BRL';
alter table if exists public.rendimentos add column if not exists valor_bruto_orig double precision;
alter table if exists public.rendimentos add column if not exists cotacao double precision;
alter table if exists public.rendimentos add column if not exists valor_bruto_brl double precision;
alter table if exists public.rendimentos add column if not exists ir_retido double precision default 0;
alter table if exists public.rendimentos add column if not exists valor_liquido double precision;
alter table if exists public.rendimentos add column if not exists valor_computavel_irpfm double precision;
alter table if exists public.rendimentos add column if not exists observacao text;

-- despesas, caixa, posicoes, impostos, darf
alter table if exists public.despesas add column if not exists data_vencimento text;
alter table if exists public.despesas add column if not exists categoria text;
alter table if exists public.despesas add column if not exists descricao text;
alter table if exists public.despesas add column if not exists instituicao text;
alter table if exists public.despesas add column if not exists valor double precision;
alter table if exists public.despesas add column if not exists data_pagamento text;
alter table if exists public.despesas add column if not exists situacao text;
alter table if exists public.despesas add column if not exists observacao text;

alter table if exists public.caixa_fisico add column if not exists data text;
alter table if exists public.caixa_fisico add column if not exists tipo text;
alter table if exists public.caixa_fisico add column if not exists valor double precision;
alter table if exists public.caixa_fisico add column if not exists descricao text;
alter table if exists public.caixa_fisico add column if not exists observacao text;

alter table if exists public.posicoes add column if not exists ticker text;
alter table if exists public.posicoes add column if not exists categoria text;
alter table if exists public.posicoes add column if not exists emissor text;
alter table if exists public.posicoes add column if not exists liquidez text;
alter table if exists public.posicoes add column if not exists quantidade double precision default 0;
alter table if exists public.posicoes add column if not exists preco_medio double precision;
alter table if exists public.posicoes add column if not exists preco_atual double precision;
alter table if exists public.posicoes add column if not exists valor_investido double precision;
alter table if exists public.posicoes add column if not exists valor_atual double precision;
alter table if exists public.posicoes add column if not exists lucro_prejuizo double precision;
alter table if exists public.posicoes add column if not exists lucro_pct double precision;
alter table if exists public.posicoes add column if not exists proventos_liq double precision default 0;
alter table if exists public.posicoes add column if not exists lucro_proventos double precision;
alter table if exists public.posicoes add column if not exists ativa integer default 1;

alter table if exists public.impostos_mensais add column if not exists ano integer;
alter table if exists public.impostos_mensais add column if not exists mes integer;
alter table if exists public.impostos_mensais add column if not exists dist_lucros double precision default 0;
alter table if exists public.impostos_mensais add column if not exists demais_computaveis double precision default 0;
alter table if exists public.impostos_mensais add column if not exists gc_obrigatorio double precision default 0;
alter table if exists public.impostos_mensais add column if not exists base_mensal double precision default 0;
alter table if exists public.impostos_mensais add column if not exists base_acumulada double precision default 0;
alter table if exists public.impostos_mensais add column if not exists credito_rendimentos double precision default 0;
alter table if exists public.impostos_mensais add column if not exists credito_darf_gc double precision default 0;
alter table if exists public.impostos_mensais add column if not exists credito_mensal double precision default 0;
alter table if exists public.impostos_mensais add column if not exists credito_acumulado double precision default 0;
alter table if exists public.impostos_mensais add column if not exists aliquota_efetiva double precision default 0;
alter table if exists public.impostos_mensais add column if not exists imposto_teorico double precision default 0;
alter table if exists public.impostos_mensais add column if not exists escudo_fiscal double precision default 0;
alter table if exists public.impostos_mensais add column if not exists teto_adicional double precision default 0;

alter table if exists public.darf_gc add column if not exists ano integer;
alter table if exists public.darf_gc add column if not exists mes integer;
alter table if exists public.darf_gc add column if not exists codigo text default '6015';
alter table if exists public.darf_gc add column if not exists vendas_rv double precision default 0;
alter table if exists public.darf_gc add column if not exists gc_apurado double precision default 0;
alter table if exists public.darf_gc add column if not exists isento integer default 0;
alter table if exists public.darf_gc add column if not exists imposto double precision default 0;
alter table if exists public.darf_gc add column if not exists pago integer default 0;
alter table if exists public.darf_gc add column if not exists data_pagamento text;

alter table if exists public.cotacoes_ativos add column if not exists dividend_yield double precision;
alter table if exists public.cotacoes_ativos add column if not exists preco double precision;
alter table if exists public.cotacoes_ativos add column if not exists moeda text;
alter table if exists public.cotacoes_ativos add column if not exists fonte text;
alter table if exists public.cotacoes_ativos add column if not exists data_preco text;
alter table if exists public.cotacoes_ativos add column if not exists atualizado_em text;

alter table if exists public.configuracoes add column if not exists chave text;
alter table if exists public.configuracoes add column if not exists valor text;
alter table if exists public.indicadores add column if not exists chave text;
alter table if exists public.indicadores add column if not exists valor double precision;
alter table if exists public.indicadores add column if not exists unidade text;
alter table if exists public.indicadores add column if not exists atualizado_em text;

-- Remove cópias da mesma linha (o espelho antigo gravou duas vezes).
-- Fica a mais recente. O aplicativo local continua sendo a origem e reenvia o dado certo.
do $$
declare
  t text;
  cols text;
begin
  for t, cols in
    select * from (values
      ('cadastros', 'user_id, local_id'),
      ('tipos_rendimento', 'user_id, local_id'),
      ('ativos', 'user_id, local_id'),
      ('transacoes', 'user_id, local_id'),
      ('renda_fixa', 'user_id, local_id'),
      ('rendimentos', 'user_id, local_id'),
      ('despesas', 'user_id, local_id'),
      ('caixa_fisico', 'user_id, local_id'),
      ('posicoes', 'user_id, local_id'),
      ('impostos_mensais', 'user_id, local_id'),
      ('darf_gc', 'user_id, local_id'),
      ('cadastros', 'user_id, grupo, valor'),
      ('tipos_rendimento', 'user_id, nome'),
      ('configuracoes', 'user_id, chave'),
      ('indicadores', 'user_id, chave'),
      ('mapeamento_fiscal', 'user_id, categoria'),
      ('cotacoes_ativos', 'user_id, ticker'),
      ('cotacoes_cambio', 'user_id, data, moeda'),
      ('snapshots_patrimonio', 'user_id, data')
    ) as v(tabela, chave)
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format($f$
      delete from public.%1$I
      where ctid in (
        select ctid from (
          select ctid,
                 row_number() over (
                   partition by %2$s
                   order by updated_at desc nulls last, ctid desc
                 ) as n
          from public.%1$I
        ) d
        where d.n > 1
      )
    $f$, t, cols);
  end loop;
end $$;

-- Chaves que o app usa no upsert (ON CONFLICT).
create unique index if not exists cadastros_user_local_uidx on public.cadastros (user_id, local_id);
create unique index if not exists cadastros_user_grupo_valor_uidx on public.cadastros (user_id, grupo, valor);
create unique index if not exists tipos_rendimento_user_local_uidx on public.tipos_rendimento (user_id, local_id);
create unique index if not exists tipos_rendimento_user_nome_uidx on public.tipos_rendimento (user_id, nome);
create unique index if not exists ativos_user_local_uidx on public.ativos (user_id, local_id);
create unique index if not exists transacoes_user_local_uidx on public.transacoes (user_id, local_id);
create unique index if not exists renda_fixa_user_local_uidx on public.renda_fixa (user_id, local_id);
create unique index if not exists rendimentos_user_local_uidx on public.rendimentos (user_id, local_id);
create unique index if not exists despesas_user_local_uidx on public.despesas (user_id, local_id);
create unique index if not exists caixa_user_local_uidx on public.caixa_fisico (user_id, local_id);
create unique index if not exists posicoes_user_local_uidx on public.posicoes (user_id, local_id);
create unique index if not exists impostos_user_local_uidx on public.impostos_mensais (user_id, local_id);
create unique index if not exists darf_user_local_uidx on public.darf_gc (user_id, local_id);
create unique index if not exists configuracoes_user_chave_uidx on public.configuracoes (user_id, chave);
create unique index if not exists indicadores_user_chave_uidx on public.indicadores (user_id, chave);
create unique index if not exists map_fiscal_user_cat_uidx on public.mapeamento_fiscal (user_id, categoria);
create unique index if not exists cotacoes_ativos_user_ticker_uidx on public.cotacoes_ativos (user_id, ticker);
create unique index if not exists cambio_user_data_moeda_uidx on public.cotacoes_cambio (user_id, data, moeda);
create unique index if not exists snap_user_data_uidx on public.snapshots_patrimonio (user_id, data);

do $$
declare
  t text;
begin
  foreach t in array array[
    'configuracoes','indicadores','cadastros','tipos_rendimento','mapeamento_fiscal',
    'ativos','transacoes','renda_fixa','rendimentos','despesas','caixa_fisico','posicoes',
    'impostos_mensais','darf_gc','cotacoes_ativos','cotacoes_cambio','snapshots_patrimonio'
  ]
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists cf_select_own on public.%I', t);
    execute format('drop policy if exists cf_insert_own on public.%I', t);
    execute format('drop policy if exists cf_update_own on public.%I', t);
    execute format('drop policy if exists cf_delete_own on public.%I', t);
    execute format('create policy cf_select_own on public.%I for select to authenticated using (auth.uid() = user_id)', t);
    execute format('create policy cf_insert_own on public.%I for insert to authenticated with check (auth.uid() = user_id)', t);
    execute format('create policy cf_update_own on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('create policy cf_delete_own on public.%I for delete to authenticated using (auth.uid() = user_id)', t);
  end loop;
end $$;

notify pgrst, 'reload schema';

-- Colunas que o aplicativo passou a gravar depois do espelho original.
-- Roda depois de 20260926 e 20261025. Projeto: hikgutvdbtckxggblpab.

alter table if exists public.transacoes add column if not exists conta_id bigint;
alter table if exists public.transacoes add column if not exists conta_destino_id bigint;
alter table if exists public.rendimentos add column if not exists conta_id bigint;
alter table if exists public.despesas add column if not exists conta_id bigint;
alter table if exists public.renda_fixa add column if not exists conta_id bigint;
alter table if exists public.caixa_fisico add column if not exists cambio_id bigint;

notify pgrst, 'reload schema';

-- Cópias manuais. Não entra no sync do motor: o app só lê esta tabela na tela Restaurar backup.
create table if not exists public.backups_app (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null,
  gerado_em timestamptz not null default now(),
  bytes bigint not null default 0,
  conteudo text not null,
  primary key (user_id, nome)
);

alter table public.backups_app enable row level security;
revoke all on public.backups_app from anon, public;
grant select, insert, update, delete on public.backups_app to authenticated;
drop policy if exists cf_select_own on public.backups_app;
drop policy if exists cf_insert_own on public.backups_app;
drop policy if exists cf_update_own on public.backups_app;
drop policy if exists cf_delete_own on public.backups_app;
create policy cf_select_own on public.backups_app for select to authenticated using (auth.uid() = user_id);
create policy cf_insert_own on public.backups_app for insert to authenticated with check (auth.uid() = user_id);
create policy cf_update_own on public.backups_app for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy cf_delete_own on public.backups_app for delete to authenticated using (auth.uid() = user_id);

notify pgrst, 'reload schema';
