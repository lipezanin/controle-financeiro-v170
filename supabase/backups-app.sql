-- Cole no SQL Editor do projeto hikgutvdbtckxggblpab e clique em Run.
-- Tabela só de cópias. O sync do dia a dia não lê nem escreve aqui.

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
