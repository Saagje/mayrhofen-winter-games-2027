-- =====================================================================
-- Mayrhofen Winter Games 2027 — databasestructuur, beveiliging en logica
-- Draai dit bestand één keer in de Supabase SQL Editor (of via supabase db push).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- Afgeschermd schema: wordt NIET via de API blootgesteld.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Hulpfuncties voor tijd (Europe/Vienna)
-- ---------------------------------------------------------------------
create or replace function public.vienna_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Vienna')::date
$$;

-- ---------------------------------------------------------------------
-- Instellingen
-- ---------------------------------------------------------------------
create table public.settings (
  id int primary key default 1 check (id = 1),
  trip_name text not null default 'Mayrhofen Winter Games 2027',
  trip_start date not null default '2027-01-09',
  trip_end date not null default '2027-01-16',
  finale_active boolean not null default false,
  announcement text,
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1);

-- ---------------------------------------------------------------------
-- Deelnemers (profielen) en geheime gegevens
-- ---------------------------------------------------------------------
create table public.participants (
  id uuid primary key default gen_random_uuid(),
  slot int not null unique check (slot between 1 and 99),
  name text not null check (char_length(name) between 1 and 40),
  nickname text check (char_length(nickname) <= 40),
  bio text check (char_length(bio) <= 300),
  avatar_path text,
  is_admin boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table private.participant_secrets (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  pin_hash text not null,
  failed_attempts int not null default 0,
  locked_until timestamptz
);

-- Koppeling tussen een ingelogd apparaat (Supabase auth-gebruiker) en een deelnemer.
-- Meerdere apparaten per deelnemer zijn toegestaan; stemmen blijven per deelnemer uniek.
create table private.device_links (
  auth_uid uuid primary key,
  participant_id uuid not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index on private.device_links(participant_id);

-- Uitdeellijst met nieuwe pincodes (alleen zichtbaar voor beheerders, kan worden gewist).
create table private.pin_handout (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  pin text not null,
  created_at timestamptz not null default now()
);

create or replace function public.current_participant_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select d.participant_id
  from private.device_links d
  join public.participants p on p.id = d.participant_id and p.active
  where d.auth_uid = auth.uid()
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_participant_id() is not null
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin from public.participants p
                   where p.id = public.current_participant_id()), false)
$$;

-- ---------------------------------------------------------------------
-- Activiteitenfeed en logboek
-- ---------------------------------------------------------------------
create table public.activity (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  participant_id uuid references public.participants(id) on delete set null,
  kind text not null,
  message text not null,
  link text
);
create index on public.activity(created_at desc);

create table public.audit_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  actor_id uuid references public.participants(id) on delete set null,
  action text not null,
  table_name text,
  record_id text,
  details jsonb
);
create index on public.audit_log(created_at desc);

create or replace function private.log_activity(p_participant uuid, p_kind text, p_message text, p_link text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.activity(participant_id, kind, message, link) values (p_participant, p_kind, p_message, p_link);
$$;

create or replace function private.audit(p_action text, p_table text, p_record text, p_details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log(actor_id, action, table_name, record_id, details)
  values (public.current_participant_id(), p_action, p_table, p_record, p_details);
$$;

-- Generieke trigger: registreert elke wijziging die een beheerder doet,
-- plus elke verwijdering (door wie dan ook).
create or replace function private.audit_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_id text;
begin
  if not (public.is_admin() or tg_op = 'DELETE') then
    return coalesce(new, old);
  end if;
  v_id := coalesce(to_jsonb(new)->>'id', to_jsonb(old)->>'id',
                   to_jsonb(new)->>'participant_id', to_jsonb(old)->>'participant_id');
  perform private.audit(lower(tg_op), tg_table_name, v_id,
    jsonb_build_object('oud', case when tg_op <> 'INSERT' then to_jsonb(old) end,
                       'nieuw', case when tg_op <> 'DELETE' then to_jsonb(new) end));
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- Skistatistieken
-- ---------------------------------------------------------------------
create table public.ski_stats (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  day date not null,
  km numeric(6,2) not null default 0 check (km between 0 and 250),
  runs int not null default 0 check (runs between 0 and 150),
  vertical_m int not null default 0 check (vertical_m between 0 and 40000),
  lifts int not null default 0 check (lifts between 0 and 150),
  ski_minutes int not null default 0 check (ski_minutes between 0 and 900),
  routes text check (char_length(routes) <= 500),
  max_speed numeric(5,1) check (max_speed between 0 and 200),
  source text not null default 'handmatig' check (source in ('handmatig','slopes','skiline','overig')),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.participants(id) on delete set null,
  unique (participant_id, day)
);

create or replace function private.ski_stats_before() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.settings;
begin
  select * into s from public.settings where id = 1;
  if new.day < s.trip_start - 1 or new.day > s.trip_end then
    raise exception 'Kies een dag binnen de vakantie (% t/m %).', s.trip_start, s.trip_end;
  end if;
  new.updated_at := now();
  new.updated_by := public.current_participant_id();
  return new;
end $$;
create trigger ski_stats_before before insert or update on public.ski_stats
  for each row execute function private.ski_stats_before();

create or replace function private.ski_stats_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select name into v_name from public.participants where id = new.participant_id;
  perform private.log_activity(new.participant_id, 'ski',
    format('%s registreerde %s km en %s hoogtemeters', v_name, replace(trim(to_char(new.km, 'FM999990.0')), '.', ','), new.vertical_m), '/ski');
  return new;
end $$;
create trigger ski_stats_after after insert on public.ski_stats
  for each row execute function private.ski_stats_after();

-- ---------------------------------------------------------------------
-- Stemmen
-- ---------------------------------------------------------------------
create table public.vote_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  emoji text not null default '🏆',
  description text,
  active boolean not null default true,
  sort int not null default 0
);

create table public.vote_rounds (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  title text not null,
  status text not null default 'concept' check (status in ('concept','open','gesloten','gepubliceerd')),
  opened_at timestamptz,
  closed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.vote_round_categories (
  round_id uuid not null references public.vote_rounds(id) on delete cascade,
  category_id uuid not null references public.vote_categories(id) on delete restrict,
  primary key (round_id, category_id)
);

-- Individuele stemmen: GEEN leesrechten voor wie dan ook via de API (anoniem).
create table public.votes (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.vote_rounds(id) on delete cascade,
  category_id uuid not null references public.vote_categories(id) on delete restrict,
  voter_id uuid not null references public.participants(id) on delete cascade,
  nominee_id uuid not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (round_id, category_id, voter_id),
  check (voter_id <> nominee_id)
);

-- Openbare teller: hoeveel deelnemers per categorie hebben gestemd.
create table public.vote_progress (
  round_id uuid not null references public.vote_rounds(id) on delete cascade,
  category_id uuid not null references public.vote_categories(id) on delete cascade,
  voters int not null default 0,
  primary key (round_id, category_id)
);

create table public.round_results (
  round_id uuid not null references public.vote_rounds(id) on delete cascade,
  category_id uuid not null references public.vote_categories(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  votes int not null,
  place int not null,
  points int not null,
  primary key (round_id, category_id, participant_id)
);

create or replace function private.votes_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.vote_progress(round_id, category_id, voters)
  values (new.round_id, new.category_id, 1)
  on conflict (round_id, category_id) do update set voters = public.vote_progress.voters + 1;
  return new;
end $$;
create trigger votes_after after insert on public.votes
  for each row execute function private.votes_after();

-- ---------------------------------------------------------------------
-- Voorspellingen
-- ---------------------------------------------------------------------
create table public.prediction_questions (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(question) between 3 and 200),
  sort int not null default 0,
  deadline timestamptz not null default '2027-01-09 08:00:00+01',
  status text not null default 'open' check (status in ('open','gesloten','beoordeeld')),
  correct_ids uuid[] not null default '{}',
  points int not null default 3 check (points between 0 and 20),
  graded_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.predictions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.prediction_questions(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  answer_id uuid not null references public.participants(id) on delete cascade,
  updated_at timestamptz not null default now(),
  unique (question_id, participant_id)
);

create or replace function private.question_is_open(p_question uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.prediction_questions q
                 where q.id = p_question and q.status = 'open' and now() < q.deadline)
$$;

-- ---------------------------------------------------------------------
-- Punten, awards
-- ---------------------------------------------------------------------
create table public.bonus_points (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  points int not null check (points between -100 and 100 and points <> 0),
  reason text not null check (char_length(reason) between 2 and 200),
  day date not null default public.vienna_today(),
  created_by uuid references public.participants(id) on delete set null default public.current_participant_id(),
  created_at timestamptz not null default now()
);

-- Extra (handmatige) awards en trofeeën van de beheerder.
create table public.awards (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 80),
  emoji text not null default '🏆',
  description text,
  points int not null default 0 check (points between 0 and 50),
  day date not null default public.vienna_today(),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Foto's
-- ---------------------------------------------------------------------
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  path text not null unique,
  thumb_path text not null,
  width int,
  height int,
  caption text check (char_length(caption) <= 200),
  day date not null default public.vienna_today(),
  created_at timestamptz not null default now()
);
create index on public.photos(day, created_at desc);

create table public.photo_likes (
  photo_id uuid not null references public.photos(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (photo_id, participant_id)
);

create table public.photo_comments (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.photos(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index on public.photo_comments(photo_id, created_at);

create table public.photo_of_day (
  day date primary key,
  photo_id uuid not null references public.photos(id) on delete cascade,
  chosen_at timestamptz not null default now()
);

create or replace function private.photos_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select name into v_name from public.participants where id = new.participant_id;
  perform private.log_activity(new.participant_id, 'foto', format('%s plaatste een nieuwe foto', v_name), '/fotos?foto=' || new.id);
  return new;
end $$;
create trigger photos_after after insert on public.photos
  for each row execute function private.photos_after();

create or replace function private.comments_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select name into v_name from public.participants where id = new.participant_id;
  perform private.log_activity(new.participant_id, 'reactie', format('%s reageerde: “%s”', v_name, left(new.body, 60)), '/fotos?foto=' || new.photo_id);
  return new;
end $$;
create trigger comments_after after insert on public.photo_comments
  for each row execute function private.comments_after();

-- ---------------------------------------------------------------------
-- Uitgaven
-- ---------------------------------------------------------------------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  description text not null check (char_length(description) between 1 and 120),
  amount_cents int not null check (amount_cents > 0 and amount_cents <= 10000000),
  paid_by uuid not null references public.participants(id) on delete restrict,
  created_by uuid references public.participants(id) on delete set null,
  day date not null default public.vienna_today(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.expense_shares (
  expense_id uuid not null references public.expenses(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete restrict,
  share_cents int not null check (share_cents >= 0),
  primary key (expense_id, participant_id)
);

-- ---------------------------------------------------------------------
-- Puntenoverzicht (berekend, dus niet te manipuleren)
-- ---------------------------------------------------------------------
create or replace view public.points_ledger with (security_invoker = true) as
  -- Stemrondes (alleen gepubliceerde uitslagen)
  select rr.participant_id, 'stemmen'::text as source, rr.points, r.day,
         format('%s %s — %se plaats', c.emoji, c.name, rr.place) as label
  from public.round_results rr
  join public.vote_rounds r on r.id = rr.round_id and r.status = 'gepubliceerd'
  join public.vote_categories c on c.id = rr.category_id
  where rr.points > 0
  union all
  -- Juiste voorspellingen
  select p.participant_id, 'voorspellingen', q.points,
         (coalesce(q.graded_at, now()) at time zone 'Europe/Vienna')::date,
         format('Juiste voorspelling: %s', q.question)
  from public.predictions p
  join public.prediction_questions q on q.id = p.question_id and q.status = 'beoordeeld'
  where p.answer_id = any(q.correct_ids) and q.points > 0
  union all
  -- Ski: dagtop 3 voor kilometers, hoogtemeters en afdalingen (géén snelheid)
  select x.participant_id, 'ski', (4 - x.place), x.day,
         format('%s — %se plaats (dag)', x.metric, x.place)
  from (
    select s.participant_id, s.day, m.metric,
           rank() over (partition by s.day, m.metric order by m.val desc) as place
    from public.ski_stats s
    cross join lateral (values ('Kilometers', s.km::numeric),
                               ('Hoogtemeters', s.vertical_m::numeric),
                               ('Afdalingen', s.runs::numeric)) as m(metric, val)
    where m.val > 0
  ) x
  where x.place <= 3
  union all
  select b.participant_id, 'bonus', b.points, b.day, b.reason from public.bonus_points b
  union all
  select a.participant_id, 'award', a.points, a.day, a.emoji || ' ' || a.title
  from public.awards a where a.points > 0;

-- ---------------------------------------------------------------------
-- Rechten en Row Level Security
-- ---------------------------------------------------------------------
alter table public.settings enable row level security;
alter table public.participants enable row level security;
alter table public.activity enable row level security;
alter table public.audit_log enable row level security;
alter table public.ski_stats enable row level security;
alter table public.vote_categories enable row level security;
alter table public.vote_rounds enable row level security;
alter table public.vote_round_categories enable row level security;
alter table public.votes enable row level security;
alter table public.vote_progress enable row level security;
alter table public.round_results enable row level security;
alter table public.prediction_questions enable row level security;
alter table public.predictions enable row level security;
alter table public.bonus_points enable row level security;
alter table public.awards enable row level security;
alter table public.photos enable row level security;
alter table public.photo_likes enable row level security;
alter table public.photo_comments enable row level security;
alter table public.photo_of_day enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;

-- Niet-ingelogde bezoekers krijgen niets uit de tabellen.
revoke all on all tables in schema public from anon;

-- settings
create policy "leden lezen" on public.settings for select to authenticated using ((select public.is_member()));
create policy "beheer wijzigt" on public.settings for update to authenticated using ((select public.is_admin())) with check (true);

-- participants
create policy "leden lezen" on public.participants for select to authenticated using ((select public.is_member()));
create policy "beheer voegt toe" on public.participants for insert to authenticated with check ((select public.is_admin()));
create policy "eigen profiel of beheer" on public.participants for update to authenticated
  using (id = (select public.current_participant_id()) or (select public.is_admin()))
  with check (id = (select public.current_participant_id()) or (select public.is_admin()));

create or replace function private.participants_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    if new.is_admin <> old.is_admin or new.active <> old.active or new.slot <> old.slot or new.name <> old.name then
      raise exception 'Alleen de beheerder mag naam, rol of status wijzigen.';
    end if;
  end if;
  if old.is_admin and not new.is_admin
     and not exists (select 1 from public.participants where is_admin and active and id <> old.id) then
    raise exception 'Er moet minimaal één beheerder overblijven.';
  end if;
  return new;
end $$;
create trigger participants_guard before update on public.participants
  for each row execute function private.participants_guard();

-- activity / audit
create policy "leden lezen" on public.activity for select to authenticated using ((select public.is_member()));
create policy "beheer verwijdert" on public.activity for delete to authenticated using ((select public.is_admin()));
create policy "beheer leest" on public.audit_log for select to authenticated using ((select public.is_admin()));

-- ski_stats
create policy "leden lezen" on public.ski_stats for select to authenticated using ((select public.is_member()));
create policy "eigen of beheer voegt toe" on public.ski_stats for insert to authenticated
  with check (participant_id = (select public.current_participant_id()) or (select public.is_admin()));
create policy "eigen of beheer wijzigt" on public.ski_stats for update to authenticated
  using (participant_id = (select public.current_participant_id()) or (select public.is_admin()))
  with check (participant_id = (select public.current_participant_id()) or (select public.is_admin()));
create policy "eigen of beheer verwijdert" on public.ski_stats for delete to authenticated
  using (participant_id = (select public.current_participant_id()) or (select public.is_admin()));

-- stemcategorieën en rondes
create policy "leden lezen" on public.vote_categories for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.vote_categories for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "leden lezen actieve rondes" on public.vote_rounds for select to authenticated
  using ((select public.is_admin()) or ((select public.is_member()) and status <> 'concept'));
create policy "beheer beheert" on public.vote_rounds for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "leden lezen" on public.vote_round_categories for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.vote_round_categories for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "leden lezen" on public.vote_progress for select to authenticated using ((select public.is_member()));
create policy "uitslag na publicatie" on public.round_results for select to authenticated
  using ((select public.is_admin()) or ((select public.is_member()) and exists (
    select 1 from public.vote_rounds r where r.id = round_id and r.status = 'gepubliceerd')));
-- votes: bewust GEEN policies → niemand kan stemmen lezen of rechtstreeks schrijven.

-- voorspellingen
create policy "leden lezen" on public.prediction_questions for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.prediction_questions for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "eigen altijd, anderen na deadline" on public.predictions for select to authenticated
  using (participant_id = (select public.current_participant_id())
         or ((select public.is_member()) and not private.question_is_open(question_id)));
create policy "eigen invullen voor deadline" on public.predictions for insert to authenticated
  with check (participant_id = (select public.current_participant_id()) and private.question_is_open(question_id));
create policy "eigen wijzigen voor deadline" on public.predictions for update to authenticated
  using (participant_id = (select public.current_participant_id()) and private.question_is_open(question_id))
  with check (participant_id = (select public.current_participant_id()) and private.question_is_open(question_id));
create policy "beheer verwijdert" on public.predictions for delete to authenticated using ((select public.is_admin()));

-- punten en awards
create policy "leden lezen" on public.bonus_points for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.bonus_points for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "leden lezen" on public.awards for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.awards for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- foto's
create policy "leden lezen" on public.photos for select to authenticated using ((select public.is_member()));
create policy "eigen upload" on public.photos for insert to authenticated
  with check (participant_id = (select public.current_participant_id()));
create policy "eigen of beheer wijzigt" on public.photos for update to authenticated
  using (participant_id = (select public.current_participant_id()) or (select public.is_admin()))
  with check (participant_id = (select public.current_participant_id()) or (select public.is_admin()));
create policy "eigen of beheer verwijdert" on public.photos for delete to authenticated
  using (participant_id = (select public.current_participant_id()) or (select public.is_admin()));
create policy "leden lezen" on public.photo_likes for select to authenticated using ((select public.is_member()));
create policy "eigen like" on public.photo_likes for insert to authenticated with check (participant_id = (select public.current_participant_id()));
create policy "eigen like weg" on public.photo_likes for delete to authenticated using (participant_id = (select public.current_participant_id()));
create policy "leden lezen" on public.photo_comments for select to authenticated using ((select public.is_member()));
create policy "eigen reactie" on public.photo_comments for insert to authenticated with check (participant_id = (select public.current_participant_id()));
create policy "eigen of beheer verwijdert" on public.photo_comments for delete to authenticated
  using (participant_id = (select public.current_participant_id()) or (select public.is_admin()));
create policy "leden lezen" on public.photo_of_day for select to authenticated using ((select public.is_member()));
create policy "beheer kiest" on public.photo_of_day for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- uitgaven (schrijven alleen via de functies save_expense / delete_expense)
create policy "leden lezen" on public.expenses for select to authenticated using ((select public.is_member()));
create policy "leden lezen" on public.expense_shares for select to authenticated using ((select public.is_member()));

-- Logboek-triggers
create trigger audit after insert or update or delete on public.participants for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.ski_stats for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.vote_categories for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.vote_rounds for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.prediction_questions for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.bonus_points for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.awards for each row execute function private.audit_trigger();
create trigger audit after delete on public.photos for each row execute function private.audit_trigger();
create trigger audit after delete on public.photo_comments for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.photo_of_day for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.expenses for each row execute function private.audit_trigger();
create trigger audit after update on public.settings for each row execute function private.audit_trigger();

-- =====================================================================
-- Functies (RPC)
-- =====================================================================

-- Inlogscherm: namen + foto's (geen gevoelige gegevens).
create or replace function public.login_roster()
returns table (id uuid, slot int, name text, nickname text, avatar_path text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.slot, p.name, p.nickname, p.avatar_path
  from public.participants p where p.active order by p.slot
$$;
grant execute on function public.login_roster() to anon, authenticated;

-- Inloggen met pincode. Koppelt het huidige (anonieme) apparaat aan de deelnemer.
create or replace function public.claim_participant(p_participant uuid, p_pin text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.participant_secrets;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'Geen sessie. Herlaad de app.');
  end if;
  select * into s from private.participant_secrets where participant_id = p_participant for update;
  if not found or not exists (select 1 from public.participants where id = p_participant and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende deelnemer.');
  end if;
  if s.locked_until is not null and s.locked_until > now() then
    return jsonb_build_object('ok', false, 'error',
      format('Te veel foute pogingen. Probeer het om %s opnieuw.',
             to_char(s.locked_until at time zone 'Europe/Vienna', 'HH24:MI')));
  end if;
  if p_pin is null or s.pin_hash <> extensions.crypt(p_pin, s.pin_hash) then
    -- Na 5 foute pogingen: 10 minuten geblokkeerd, daarna begint de teller opnieuw.
    update private.participant_secrets
      set failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end,
          locked_until = case when failed_attempts + 1 >= 5 then now() + interval '10 minutes' else null end
      where participant_id = p_participant;
    return jsonb_build_object('ok', false, 'error', 'Onjuiste pincode.');
  end if;
  update private.participant_secrets set failed_attempts = 0, locked_until = null where participant_id = p_participant;
  insert into private.device_links(auth_uid, participant_id) values (auth.uid(), p_participant)
  on conflict (auth_uid) do update set participant_id = excluded.participant_id, last_seen = now();
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.claim_participant(uuid, text) from public, anon;
grant execute on function public.claim_participant(uuid, text) to authenticated;

create or replace function public.logout_device() returns void
language sql security definer set search_path = '' as $$
  delete from private.device_links where auth_uid = auth.uid();
$$;

create or replace function public.change_my_pin(p_old text, p_new text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); s private.participant_secrets;
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if p_new !~ '^[0-9]{4,6}$' then
    return jsonb_build_object('ok', false, 'error', 'Een pincode bestaat uit 4 tot 6 cijfers.');
  end if;
  select * into s from private.participant_secrets where participant_id = v_me;
  if s.pin_hash <> extensions.crypt(p_old, s.pin_hash) then
    return jsonb_build_object('ok', false, 'error', 'Je huidige pincode klopt niet.');
  end if;
  update private.participant_secrets set pin_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 8))
    where participant_id = v_me;
  delete from private.pin_handout where participant_id = v_me;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Stemmen ----------
create or replace function public.cast_vote(p_round uuid, p_category uuid, p_nominee uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id();
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if not exists (select 1 from public.vote_rounds where id = p_round and status = 'open') then
    return jsonb_build_object('ok', false, 'error', 'Deze stemronde is niet geopend.');
  end if;
  if not exists (select 1 from public.vote_round_categories where round_id = p_round and category_id = p_category) then
    return jsonb_build_object('ok', false, 'error', 'Deze categorie hoort niet bij de stemronde.');
  end if;
  if p_nominee = v_me then
    return jsonb_build_object('ok', false, 'error', 'Stemmen op jezelf is niet toegestaan.');
  end if;
  if not exists (select 1 from public.participants where id = p_nominee and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende deelnemer.');
  end if;
  insert into public.votes(round_id, category_id, voter_id, nominee_id) values (p_round, p_category, v_me, p_nominee)
  on conflict (round_id, category_id, voter_id) do nothing;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Je hebt in deze categorie al gestemd.');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Welke categorieën heb ik al gestemd (en op wie) — alleen eigen stemmen.
create or replace function public.my_votes(p_round uuid)
returns table (category_id uuid, nominee_id uuid)
language sql stable security definer set search_path = '' as $$
  select v.category_id, v.nominee_id from public.votes v
  where v.round_id = p_round and v.voter_id = public.current_participant_id()
$$;

-- Winnaars berekenen. Gelijke stand: gedeelde plaats; iedereen op die plaats krijgt
-- de punten van die plaats en de volgende plaats(en) vervallen (telling 1,1,3).
-- Voorbeeld: A en B elk 4 stemmen, C 2 stemmen -> A en B 1e (5 pt), C 3e (1 pt).
create or replace function private.compute_round_results(p_round uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.round_results where round_id = p_round;
  insert into public.round_results(round_id, category_id, participant_id, votes, place, points)
  select round_id, category_id, nominee_id, cnt, place,
         case place when 1 then 5 when 2 then 3 when 3 then 1 else 0 end
  from (
    select v.round_id, v.category_id, v.nominee_id, count(*)::int as cnt,
           rank() over (partition by v.category_id order by count(*) desc)::int as place
    from public.votes v where v.round_id = p_round
    group by v.round_id, v.category_id, v.nominee_id
  ) t where place <= 3;
$$;

create or replace function public.admin_set_round_status(p_round uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.vote_rounds;
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  select * into r from public.vote_rounds where id = p_round for update;
  if not found then raise exception 'Stemronde niet gevonden.'; end if;

  if p_status = 'open' then
    if not exists (select 1 from public.vote_round_categories where round_id = p_round) then
      raise exception 'Kies eerst minimaal één categorie.';
    end if;
    delete from public.round_results where round_id = p_round;
    update public.vote_rounds set status = 'open', opened_at = coalesce(opened_at, now()), closed_at = null, published_at = null where id = p_round;
    perform private.log_activity(null, 'stemronde', format('Stemronde “%s” is geopend. Breng je stemmen uit!', r.title), '/stemmen');

  elsif p_status = 'gesloten' then
    if r.status not in ('open','gepubliceerd') then raise exception 'Alleen een open ronde kan gesloten worden.'; end if;
    perform private.compute_round_results(p_round);
    update public.vote_rounds set status = 'gesloten', closed_at = now(), published_at = null where id = p_round;

  elsif p_status = 'gepubliceerd' then
    if r.status <> 'gesloten' then raise exception 'Sluit de stemronde eerst.'; end if;
    update public.vote_rounds set status = 'gepubliceerd', published_at = now() where id = p_round;
    perform private.log_activity(null, 'uitslag', format('De uitslag van “%s” is bekend! 🏆', r.title), '/stemmen?ronde=' || p_round);

  elsif p_status = 'concept' then
    if exists (select 1 from public.votes where round_id = p_round) then
      raise exception 'Er is al gestemd; een ronde met stemmen kan niet terug naar concept.';
    end if;
    update public.vote_rounds set status = 'concept', opened_at = null where id = p_round;
  else
    raise exception 'Onbekende status.';
  end if;
end $$;

-- Rondevoortgang: hoeveel unieke deelnemers hebben (deels) gestemd.
create or replace function public.round_voter_count(p_round uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case when public.is_member()
    then (select count(distinct voter_id)::int from public.votes where round_id = p_round) else 0 end
$$;

-- ---------- Voorspellingen ----------
create or replace function public.admin_grade_question(p_question uuid, p_correct uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare q public.prediction_questions;
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  update public.prediction_questions
    set status = case when coalesce(array_length(p_correct, 1), 0) = 0 then 'gesloten' else 'beoordeeld' end,
        correct_ids = coalesce(p_correct, '{}'),
        graded_at = case when coalesce(array_length(p_correct, 1), 0) = 0 then null else now() end,
        deadline = least(deadline, now())
    where id = p_question returning * into q;
  if q.status = 'beoordeeld' then
    perform private.log_activity(null, 'voorspelling', format('Voorspelling beoordeeld: “%s”', q.question), '/voorspellingen');
  end if;
end $$;

-- ---------- Uitgaven ----------
create or replace function public.save_expense(
  p_id uuid, p_description text, p_amount_cents int, p_paid_by uuid, p_participants uuid[], p_day date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_participant_id();
  v_id uuid := p_id;
  v_n int;
  v_base int;
  v_rest int;
  v_owner uuid;
  v_name text;
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  select array_agg(distinct x) into p_participants from unnest(p_participants) x
    where exists (select 1 from public.participants p where p.id = x);
  v_n := coalesce(array_length(p_participants, 1), 0);
  if v_n = 0 then raise exception 'Kies minimaal één deelnemer.'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Vul een geldig bedrag in.'; end if;
  if not exists (select 1 from public.participants where id = p_paid_by) then raise exception 'Onbekende betaler.'; end if;

  if v_id is null then
    insert into public.expenses(description, amount_cents, paid_by, created_by, day)
    values (trim(p_description), p_amount_cents, p_paid_by, v_me, coalesce(p_day, public.vienna_today()))
    returning id into v_id;
    select name into v_name from public.participants where id = p_paid_by;
    perform private.log_activity(v_me, 'uitgave',
      format('%s betaalde € %s voor “%s”', v_name, replace(to_char(p_amount_cents / 100.0, 'FM999990.00'), '.', ','), trim(p_description)), '/uitgaven');
  else
    select created_by into v_owner from public.expenses where id = v_id for update;
    if not found then raise exception 'Uitgave niet gevonden.'; end if;
    if v_owner is distinct from v_me and not public.is_admin() then
      raise exception 'Alleen degene die de uitgave invoerde of de beheerder mag deze wijzigen.';
    end if;
    update public.expenses set description = trim(p_description), amount_cents = p_amount_cents,
      paid_by = p_paid_by, day = coalesce(p_day, day), updated_at = now() where id = v_id;
    delete from public.expense_shares where expense_id = v_id;
  end if;

  -- Eerlijk verdelen op centen: de restcenten gaan naar de eerste deelnemers.
  v_base := p_amount_cents / v_n;
  v_rest := p_amount_cents - v_base * v_n;
  insert into public.expense_shares(expense_id, participant_id, share_cents)
  select v_id, x.pid, v_base + case when x.rn <= v_rest then 1 else 0 end
  from (select pid, row_number() over (order by pid) as rn from unnest(p_participants) pid) x;
  return v_id;
end $$;

create or replace function public.delete_expense(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  select created_by into v_owner from public.expenses where id = p_id;
  if not found then return; end if;
  if v_owner is distinct from public.current_participant_id() and not public.is_admin() then
    raise exception 'Alleen degene die de uitgave invoerde of de beheerder mag deze verwijderen.';
  end if;
  delete from public.expenses where id = p_id;
end $$;

-- ---------- Beheer: pincodes ----------
create or replace function public.admin_set_pin(p_participant uuid, p_pin text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_pin text := p_pin;
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  if v_pin is null or v_pin = '' then
    v_pin := lpad((floor(random() * 10000))::int::text, 4, '0');
  end if;
  if v_pin !~ '^[0-9]{4,6}$' then raise exception 'Een pincode bestaat uit 4 tot 6 cijfers.'; end if;
  insert into private.participant_secrets(participant_id, pin_hash)
  values (p_participant, extensions.crypt(v_pin, extensions.gen_salt('bf', 8)))
  on conflict (participant_id) do update set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null;
  insert into private.pin_handout(participant_id, pin) values (p_participant, v_pin)
  on conflict (participant_id) do update set pin = excluded.pin, created_at = now();
  -- Alle apparaten van deze deelnemer uitloggen (behalve het eigen apparaat van de beheerder).
  delete from private.device_links where participant_id = p_participant and auth_uid is distinct from auth.uid();
  perform private.audit('pincode_reset', 'participants', p_participant::text, null);
  return v_pin;
end $$;

create or replace function public.admin_pin_overview()
returns table (participant_id uuid, name text, pin text, created_at timestamptz, devices int, locked_until timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  return query
  select p.id, p.name, h.pin, h.created_at,
         (select count(*)::int from private.device_links d where d.participant_id = p.id),
         s.locked_until
  from public.participants p
  left join private.pin_handout h on h.participant_id = p.id
  left join private.participant_secrets s on s.participant_id = p.id
  order by p.slot;
end $$;

create or replace function public.admin_clear_pin_overview() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  delete from private.pin_handout where true;
  perform private.audit('pincodelijst_gewist', null, null, null);
end $$;

create or replace function public.admin_add_participant(p_name text, p_admin boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_slot int; v_pin text;
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  select coalesce(max(slot), 0) + 1 into v_slot from public.participants;
  insert into public.participants(slot, name, is_admin) values (v_slot, trim(p_name), coalesce(p_admin, false)) returning id into v_id;
  v_pin := public.admin_set_pin(v_id, null);
  return jsonb_build_object('id', v_id, 'pin', v_pin);
end $$;

-- ---------- Beheer: overig ----------
create or replace function public.admin_log(p_action text, p_details jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  perform private.audit(p_action, null, null, p_details);
end $$;

create or replace function public.admin_announce(p_message text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  perform private.log_activity(public.current_participant_id(), 'mededeling', p_message, null);
end $$;

-- Wist alle spel- en testgegevens (deelnemers, categorieën en vragen blijven staan).
create or replace function public.admin_clear_game_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  delete from public.photo_of_day where true;
  delete from public.photo_comments where true;
  delete from public.photo_likes where true;
  delete from public.photos where true;
  delete from storage.objects where bucket_id = 'photos';
  delete from public.expenses where true;
  delete from public.ski_stats where true;
  delete from public.vote_rounds where true;
  delete from public.predictions where true;
  update public.prediction_questions set status = 'open', correct_ids = '{}', graded_at = null where true;
  delete from public.bonus_points where true;
  delete from public.awards where true;
  delete from public.activity where true;
  update public.settings set finale_active = false where id = 1;
  perform private.audit('alle_speldata_gewist', null, null, null);
end $$;

-- Functies standaard niet voor anonieme bezoekers.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.login_roster() to anon;

-- ---------------------------------------------------------------------
-- Opslag (foto's privé, profielfoto's openbaar leesbaar)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg','image/webp','image/png']),
       ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/webp','image/png'])
on conflict (id) do nothing;

create policy "mwg foto's lezen" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (select public.is_member()));
create policy "mwg foto's uploaden" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select public.current_participant_id())::text);
create policy "mwg foto's verwijderen" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and ((storage.foldername(name))[1] = (select public.current_participant_id())::text or (select public.is_admin())));
create policy "mwg avatar uploaden" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select public.current_participant_id())::text or (select public.is_admin())));
create policy "mwg avatar wijzigen" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select public.current_participant_id())::text or (select public.is_admin())));
create policy "mwg avatar verwijderen" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select public.current_participant_id())::text or (select public.is_admin())));

-- ---------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table
  public.settings, public.participants, public.activity, public.ski_stats,
  public.vote_categories, public.vote_rounds, public.vote_round_categories, public.vote_progress, public.round_results,
  public.prediction_questions, public.predictions, public.bonus_points, public.awards,
  public.photos, public.photo_likes, public.photo_comments, public.photo_of_day,
  public.expenses, public.expense_shares;
