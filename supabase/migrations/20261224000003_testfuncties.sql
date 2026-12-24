-- Testfuncties voor de reis: feedback, gebruik, fouten, enquête, dagprogramma en paklijst.

-- 1. Feedback
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid references public.participants(id) on delete set null default public.current_participant_id(),
  kind text not null default 'idee' check (kind in ('fout','idee','overig')),
  page text,
  message text not null check (char_length(message) between 2 and 2000),
  status text not null default 'nieuw' check (status in ('nieuw','gedaan')),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
create policy "leden sturen feedback" on public.feedback for insert to authenticated
  with check ((select public.is_member()) and participant_id = (select public.current_participant_id()));
create policy "eigen of beheer leest" on public.feedback for select to authenticated
  using (participant_id = (select public.current_participant_id()) or (select public.is_admin()));
create policy "beheer wijzigt" on public.feedback for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "beheer verwijdert" on public.feedback for delete to authenticated using ((select public.is_admin()));

-- 2. Gebruik (paginabezoeken per dag). Alleen via functies; beheer ziet alleen totalen.
create table if not exists public.page_views (
  day date not null,
  page text not null,
  participant_id uuid not null references public.participants(id) on delete cascade,
  n int not null default 1,
  primary key (day, page, participant_id)
);
alter table public.page_views enable row level security;

create or replace function public.log_page_view(p_page text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id();
begin
  if v_me is null or p_page is null or char_length(p_page) > 60 then return; end if;
  insert into public.page_views(day, page, participant_id) values (public.vienna_today(), p_page, v_me)
  on conflict (day, page, participant_id) do update set n = public.page_views.n + 1;
end $$;

create or replace function public.admin_usage() returns table(page text, views bigint, users bigint, days bigint)
language sql security definer set search_path = '' as $$
  select page, sum(n)::bigint, count(distinct participant_id)::bigint, count(distinct day)::bigint
  from public.page_views where public.is_admin()
  group by page order by 3 desc, 2 desc;
$$;

-- 3. Foutmeldingen uit de app
create table if not exists public.client_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  participant_id uuid references public.participants(id) on delete set null,
  page text, message text, detail text, agent text
);
alter table public.client_errors enable row level security;
create policy "beheer leest" on public.client_errors for select to authenticated using ((select public.is_admin()));
create policy "beheer verwijdert" on public.client_errors for delete to authenticated using ((select public.is_admin()));

create or replace function public.log_client_error(p_page text, p_message text, p_detail text, p_agent text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id();
begin
  -- Maximaal 20 meldingen per persoon per uur, tegen een vastlopende lus.
  if (select count(*) from public.client_errors where participant_id is not distinct from v_me and created_at > now() - interval '1 hour') >= 20 then return; end if;
  insert into public.client_errors(participant_id, page, message, detail, agent)
  values (v_me, left(p_page, 100), left(p_message, 500), left(p_detail, 3000), left(p_agent, 300));
end $$;
grant execute on function public.log_client_error(text, text, text, text) to anon;

-- 4. Enquête
alter table public.settings add column if not exists survey_open boolean not null default false;
create table if not exists public.survey_responses (
  participant_id uuid primary key references public.participants(id) on delete cascade default public.current_participant_id(),
  recommend int not null check (recommend between 0 and 10),
  favorite text, improve text, missing text, pay text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.survey_responses enable row level security;
create policy "eigen invullen" on public.survey_responses for insert to authenticated
  with check ((select public.is_member()) and participant_id = (select public.current_participant_id()));
create policy "eigen wijzigen" on public.survey_responses for update to authenticated
  using (participant_id = (select public.current_participant_id())) with check (participant_id = (select public.current_participant_id()));
create policy "eigen of beheer leest" on public.survey_responses for select to authenticated
  using (participant_id = (select public.current_participant_id()) or (select public.is_admin()));

-- 5. Dagprogramma
create table if not exists public.schedule_items (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  at time not null,
  title text not null check (char_length(title) between 2 and 120),
  location text,
  emoji text not null default '📌',
  notify boolean not null default true,
  notified_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.schedule_items enable row level security;
create policy "leden lezen" on public.schedule_items for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.schedule_items for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Tijd gewijzigd? Dan mag er opnieuw een melding uit.
create or replace function private.schedule_reset_notify() returns trigger
language plpgsql as $$
begin
  if new.day is distinct from old.day or new.at is distinct from old.at then new.notified_at := null; end if;
  return new;
end $$;
drop trigger if exists schedule_reset_notify on public.schedule_items;
create trigger schedule_reset_notify before update on public.schedule_items for each row execute function private.schedule_reset_notify();

create or replace function private.schedule_job() returns void
language plpgsql security definer set search_path = '' as $$
declare r public.schedule_items; v_now timestamp := (now() at time zone 'Europe/Vienna');
begin
  for r in select * from public.schedule_items
    where notify and notified_at is null
      and (day + at) - interval '30 minutes' <= v_now
      and (day + at) > v_now - interval '15 minutes'
    order by day, at for update skip locked
  loop
    perform private.log_activity(null, 'programma',
      format('%s Om %s: %s%s', r.emoji, to_char(r.at, 'HH24:MI'), r.title, coalesce(' · ' || nullif(r.location, ''), '')), '/programma');
    update public.schedule_items set notified_at = now() where id = r.id;
  end loop;
end $$;

do $$ begin
  perform cron.unschedule('mwg-programma') where exists (select 1 from cron.job where jobname = 'mwg-programma');
  perform cron.schedule('mwg-programma', '*/5 * * * *', 'select private.schedule_job()');
end $$;

-- Pushmelding ook voor het programma.
create or replace function private.activity_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.send_push(
    case new.kind
      when 'stemronde' then '🗳️ Stemronde geopend'
      when 'uitslag' then '🏆 Uitslag bekend'
      when 'mededeling' then '📣 Mededeling'
      when 'ochtend' then '☀️ Ochtendvragen'
      when 'opdracht' then '🎯 Opdracht van de dag'
      when 'duel' then '⚔️ Duel'
      when 'boete' then '💸 Boetepot'
      when 'bingo' then '🎱 Bingo'
      when 'dom' then '🤦 Domme dingen'
      when 'rad' then '🎡 Challenge rad'
      when 'duo' then '👯 Duo-opdracht'
      when 'programma' then '⏰ Zo meteen'
      else 'Winter Games' end,
    new.message, new.link, new.participant_id);
  return new;
end $$;
drop trigger if exists activity_push on public.activity;
create trigger activity_push after insert on public.activity for each row
  when (new.kind in ('stemronde','uitslag','mededeling','ochtend','opdracht','duel','boete','bingo','dom','rad','duo','programma'))
  execute function private.activity_push();

-- 6. Paklijst
create table if not exists public.packing_items (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 2 and 80),
  category text not null default 'Overig',
  sort int not null default 0,
  active boolean not null default true
);
alter table public.packing_items enable row level security;
create policy "leden lezen" on public.packing_items for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.packing_items for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create table if not exists public.packing_checks (
  participant_id uuid not null references public.participants(id) on delete cascade default public.current_participant_id(),
  item_id uuid not null references public.packing_items(id) on delete cascade,
  primary key (participant_id, item_id)
);
alter table public.packing_checks enable row level security;
create policy "eigen lezen" on public.packing_checks for select to authenticated using (participant_id = (select public.current_participant_id()));
create policy "eigen afvinken" on public.packing_checks for insert to authenticated with check (participant_id = (select public.current_participant_id()));
create policy "eigen weghalen" on public.packing_checks for delete to authenticated using (participant_id = (select public.current_participant_id()));

insert into public.packing_items(text, category, sort)
select t, c, s from (values
  ('Paspoort of ID-kaart', 'Papieren', 1), ('Zorgpas (EHIC) en reisverzekering', 'Papieren', 2), ('Rijbewijs (als je rijdt)', 'Papieren', 3), ('Pinpas en wat contant geld', 'Papieren', 4),
  ('Ski''s of snowboard (of huren)', 'Ski-spullen', 10), ('Skischoenen', 'Ski-spullen', 11), ('Helm', 'Ski-spullen', 12), ('Skibril', 'Ski-spullen', 13), ('Zonnebril', 'Ski-spullen', 14), ('Skihandschoenen', 'Ski-spullen', 15),
  ('Skijas en skibroek', 'Kleding', 20), ('Thermo-ondergoed', 'Kleding', 21), ('Skisokken (minstens 3 paar)', 'Kleding', 22), ('Fleece of midlayer', 'Kleding', 23), ('Buff of col', 'Kleding', 24), ('Muts', 'Kleding', 25), ('Après-ski-outfit 🕺', 'Kleding', 26), ('Warme schoenen of snowboots', 'Kleding', 27), ('Zwemkleding (sauna/wellness)', 'Kleding', 28),
  ('Zonnebrand (factor 30+) en lippenbalsem', 'Verzorging', 30), ('Pijnstillers en blarenpleisters', 'Verzorging', 31), ('Toilettas', 'Verzorging', 32),
  ('Telefoonoplader en powerbank', 'Elektronica', 40), ('Stekker-adapter is niet nodig (zelfde stopcontact)', 'Elektronica', 41), ('Oordopjes 😴', 'Elektronica', 42),
  ('De Winter Games-app op je beginscherm ✅', 'Winter Games', 50)
) v(t, c, s)
where not exists (select 1 from public.packing_items);

-- Realtime voor de nieuwe lijsten
alter publication supabase_realtime add table public.schedule_items, public.packing_items, public.feedback;

grant select, insert, update, delete on public.feedback, public.page_views, public.client_errors, public.survey_responses, public.schedule_items, public.packing_items, public.packing_checks to authenticated;
