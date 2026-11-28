-- Colunas que o aplicativo passou a gravar depois do espelho original.
-- Roda depois de 20260926 e 20261025. Projeto: hikgutvdbtckxggblpab.

alter table if exists public.transacoes add column if not exists conta_id bigint;
alter table if exists public.transacoes add column if not exists conta_destino_id bigint;
alter table if exists public.rendimentos add column if not exists conta_id bigint;
alter table if exists public.despesas add column if not exists conta_id bigint;
alter table if exists public.renda_fixa add column if not exists conta_id bigint;
alter table if exists public.caixa_fisico add column if not exists cambio_id bigint;

notify pgrst, 'reload schema';
