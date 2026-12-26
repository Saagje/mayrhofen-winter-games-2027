-- Logboek van de nachtelijke back-up, zodat te zien is of en waar hij mislukt.
create table if not exists public.backup_runs (
  id bigserial primary key,
  started_at timestamptz not null default now(),
  status text not null default 'bezig',
  detail text
);
alter table public.backup_runs enable row level security;
create policy "beheer leest" on public.backup_runs for select to authenticated using ((select public.is_admin()));
grant select on public.backup_runs to authenticated;
grant all on public.backup_runs to service_role;
grant usage on sequence public.backup_runs_id_seq to service_role;
