-- =====================================================================
-- Ochtendvragen, uitsprakenboek en domme-dingenlijst
-- =====================================================================

alter table public.settings
  add column if not exists morning_deadline time not null default '12:00',
  add column if not exists dumb_voting text not null default 'dicht'
    check (dumb_voting in ('dicht','open','gesloten','gepubliceerd'));

-- ---------- Ochtendvragen ----------
create table public.morning_questions (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(question) between 3 and 200),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Individuele antwoorden blijven privé; uitslag alleen geaggregeerd via morning_results().
create table public.morning_answers (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  question_id uuid not null references public.morning_questions(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  answer_id uuid not null references public.participants(id) on delete cascade,
  updated_at timestamptz not null default now(),
  unique (day, question_id, participant_id)
);

-- Ochtendvragen staan open op elke vakantiedag behalve de eerste (er was nog geen avond ervoor),
-- tot de deadline (standaard 12:00 Oostenrijkse tijd).
create or replace function public.morning_is_open(p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_day = public.vienna_today()
     and p_day > s.trip_start and p_day <= s.trip_end
     and (now() at time zone 'Europe/Vienna')::time < s.morning_deadline
  from public.settings s where s.id = 1
$$;

create or replace function public.save_morning_answer(p_day date, p_question uuid, p_answer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id();
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if not public.morning_is_open(p_day) then
    return jsonb_build_object('ok', false, 'error', 'De ochtendvragen zijn gesloten.');
  end if;
  if not exists (select 1 from public.morning_questions where id = p_question and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende vraag.');
  end if;
  if not exists (select 1 from public.participants where id = p_answer and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende deelnemer.');
  end if;
  insert into public.morning_answers(day, question_id, participant_id, answer_id)
  values (p_day, p_question, v_me, p_answer)
  on conflict (day, question_id, participant_id) do update set answer_id = excluded.answer_id, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.my_morning_answers(p_day date)
returns table (question_id uuid, answer_id uuid)
language sql stable security definer set search_path = '' as $$
  select a.question_id, a.answer_id from public.morning_answers a
  where a.day = p_day and a.participant_id = public.current_participant_id()
$$;

-- Aantal deelnemers dat (deels) heeft ingevuld.
create or replace function public.morning_participation(p_day date) returns int
language sql stable security definer set search_path = '' as $$
  select case when public.is_member()
    then (select count(distinct participant_id)::int from public.morning_answers where day = p_day) else 0 end
$$;

-- Uitslag: pas zichtbaar na de deadline (beheerders mogen altijd kijken).
create or replace function public.morning_results(p_day date)
returns table (question_id uuid, answer_id uuid, votes int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then return; end if;
  if public.morning_is_open(p_day) and not public.is_admin() then return; end if;
  if p_day > public.vienna_today() then return; end if;
  return query
    select a.question_id, a.answer_id, count(*)::int
    from public.morning_answers a where a.day = p_day
    group by a.question_id, a.answer_id;
end $$;

-- ---------- Uitspraken ----------
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  quote text not null check (char_length(quote) between 2 and 300),
  speaker_id uuid references public.participants(id) on delete set null,
  context text check (char_length(context) <= 150),
  added_by uuid not null references public.participants(id) on delete cascade,
  day date not null default public.vienna_today(),
  created_at timestamptz not null default now()
);
create table public.quote_likes (
  quote_id uuid not null references public.quotes(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  primary key (quote_id, participant_id)
);

-- ---------- Domme dingen ----------
create table public.dumb_things (
  id uuid primary key default gen_random_uuid(),
  description text not null check (char_length(description) between 3 and 300),
  participant_id uuid references public.participants(id) on delete set null,
  added_by uuid not null references public.participants(id) on delete cascade,
  day date not null default public.vienna_today(),
  created_at timestamptz not null default now()
);
-- Eén stem per deelnemer; stemmen blijven anoniem (geen leesrechten).
create table public.dumb_votes (
  voter_id uuid primary key references public.participants(id) on delete cascade,
  dumb_thing_id uuid not null references public.dumb_things(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.cast_dumb_vote(p_item uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); v_who uuid;
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if (select dumb_voting from public.settings where id = 1) <> 'open' then
    return jsonb_build_object('ok', false, 'error', 'De stemming is niet geopend.');
  end if;
  select participant_id into v_who from public.dumb_things where id = p_item;
  if not found then return jsonb_build_object('ok', false, 'error', 'Onbekend item.'); end if;
  if v_who = v_me then
    return jsonb_build_object('ok', false, 'error', 'Je kunt niet op je eigen domme actie stemmen.');
  end if;
  insert into public.dumb_votes(voter_id, dumb_thing_id) values (v_me, p_item) on conflict (voter_id) do nothing;
  if not found then return jsonb_build_object('ok', false, 'error', 'Je hebt al gestemd.'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.my_dumb_vote() returns uuid
language sql stable security definer set search_path = '' as $$
  select dumb_thing_id from public.dumb_votes where voter_id = public.current_participant_id()
$$;

create or replace function public.dumb_vote_count() returns int
language sql stable security definer set search_path = '' as $$
  select case when public.is_member() then (select count(*)::int from public.dumb_votes) else 0 end
$$;

-- Uitslag alleen na bekendmaking (beheerder ziet hem al na sluiten).
create or replace function public.dumb_results()
returns table (dumb_thing_id uuid, votes int)
language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  select dumb_voting into v from public.settings where id = 1;
  if not public.is_member() then return; end if;
  if not (v = 'gepubliceerd' or (v = 'gesloten' and public.is_admin())) then return; end if;
  return query select d.dumb_thing_id, count(*)::int from public.dumb_votes d group by d.dumb_thing_id;
end $$;

-- ---------- Activiteit ----------
create or replace function private.quotes_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select name into v_name from public.participants where id = new.speaker_id;
  perform private.log_activity(new.added_by, 'uitspraak',
    format('💬 “%s”%s', left(new.quote, 80), coalesce(' — ' || v_name, '')), '/uitspraken');
  return new;
end $$;
create trigger quotes_after after insert on public.quotes for each row execute function private.quotes_after();

create or replace function private.dumb_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.log_activity(new.added_by, 'dom', '🤦 Nieuw op de domme-dingenlijst!', '/domme-dingen');
  return new;
end $$;
create trigger dumb_after after insert on public.dumb_things for each row execute function private.dumb_after();

-- ---------- RLS ----------
alter table public.morning_questions enable row level security;
alter table public.morning_answers enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_likes enable row level security;
alter table public.dumb_things enable row level security;
alter table public.dumb_votes enable row level security;

create policy "leden lezen" on public.morning_questions for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.morning_questions for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
-- morning_answers en dumb_votes: bewust geen policies (alleen via functies).

create policy "leden lezen" on public.quotes for select to authenticated using ((select public.is_member()));
create policy "leden noteren" on public.quotes for insert to authenticated with check (added_by = (select public.current_participant_id()));
create policy "eigen of beheer wijzigt" on public.quotes for update to authenticated
  using (added_by = (select public.current_participant_id()) or (select public.is_admin()))
  with check (added_by = (select public.current_participant_id()) or (select public.is_admin()));
create policy "eigen of beheer verwijdert" on public.quotes for delete to authenticated
  using (added_by = (select public.current_participant_id()) or (select public.is_admin()));
create policy "leden lezen" on public.quote_likes for select to authenticated using ((select public.is_member()));
create policy "eigen like" on public.quote_likes for insert to authenticated with check (participant_id = (select public.current_participant_id()));
create policy "eigen like weg" on public.quote_likes for delete to authenticated using (participant_id = (select public.current_participant_id()));

create policy "leden lezen" on public.dumb_things for select to authenticated using ((select public.is_member()));
create policy "leden noteren" on public.dumb_things for insert to authenticated
  with check (added_by = (select public.current_participant_id())
              and (select dumb_voting from public.settings where id = 1) = 'dicht');
create policy "eigen of beheer wijzigt" on public.dumb_things for update to authenticated
  using (added_by = (select public.current_participant_id()) or (select public.is_admin()))
  with check (added_by = (select public.current_participant_id()) or (select public.is_admin()));
create policy "eigen of beheer verwijdert" on public.dumb_things for delete to authenticated
  using (added_by = (select public.current_participant_id()) or (select public.is_admin()));

create trigger audit after insert or update or delete on public.morning_questions for each row execute function private.audit_trigger();
create trigger audit after delete on public.quotes for each row execute function private.audit_trigger();
create trigger audit after delete on public.dumb_things for each row execute function private.audit_trigger();

grant select, insert, update, delete on public.morning_questions, public.morning_answers, public.quotes,
  public.quote_likes, public.dumb_things, public.dumb_votes to authenticated;
revoke all on public.morning_questions, public.morning_answers, public.quotes,
  public.quote_likes, public.dumb_things, public.dumb_votes from anon;
revoke execute on function public.morning_is_open(date), public.save_morning_answer(date, uuid, uuid),
  public.my_morning_answers(date), public.morning_participation(date), public.morning_results(date),
  public.cast_dumb_vote(uuid), public.my_dumb_vote(), public.dumb_vote_count(), public.dumb_results() from public, anon;
grant execute on function public.morning_is_open(date), public.save_morning_answer(date, uuid, uuid),
  public.my_morning_answers(date), public.morning_participation(date), public.morning_results(date),
  public.cast_dumb_vote(uuid), public.my_dumb_vote(), public.dumb_vote_count(), public.dumb_results() to authenticated;

alter publication supabase_realtime add table
  public.morning_questions, public.quotes, public.quote_likes, public.dumb_things;

-- Wissen van spelgegevens: ook de nieuwe onderdelen.
create or replace function public.admin_clear_game_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  delete from public.photo_of_day where true;
  delete from public.photo_comments where true;
  delete from public.photo_likes where true;
  delete from public.photos where true;
  delete from public.expenses where true;
  delete from public.ski_stats where true;
  delete from public.vote_rounds where true;
  delete from public.predictions where true;
  update public.prediction_questions set status = 'open', correct_ids = '{}', graded_at = null where true;
  delete from public.bonus_points where true;
  delete from public.awards where true;
  delete from public.morning_answers where true;
  delete from public.quotes where true;
  delete from public.dumb_votes where true;
  delete from public.dumb_things where true;
  delete from public.activity where true;
  update public.settings set finale_active = false, dumb_voting = 'dicht' where id = 1;
  perform private.audit('alle_speldata_gewist', null, null, null);
end $$;

-- De door Faissal gekozen ochtendvragen
insert into public.morning_questions (question, sort)
select q, n from (values
  ('Wie maakte het gisteravond het laatst?', 1),
  ('Wie ging als eerste naar de kamer?', 2),
  ('Wie was als laatste bij het ontbijt?', 3),
  ('Wie bestelde het rondje dat niemand had gevraagd?', 4),
  ('Wie had de meest onverstaanbare uitspraak van de avond?', 5),
  ('Wie zag er het meest gesloopt uit bij het ontbijt?', 6),
  ('Wie valt vandaag als eerste op de piste?', 7),
  ('Wie wordt vanavond het eerst dronken?', 8)
) v(q, n)
where not exists (select 1 from public.morning_questions);
