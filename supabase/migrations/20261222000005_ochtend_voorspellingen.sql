-- =====================================================================
-- Ochtendvragen worden dagvoorspellingen (wens Faissal, 22 dec):
-- * elke ochtend voorspelt iedereen wie het vandaag wordt (tot de sluitingstijd);
-- * vanaf 17:00 tot de sluitingstijd van de volgende ochtend stemt de groep wie het echt was;
-- * elke goede voorspelling levert settings.morning_points op (standaard 2);
-- * de beheerder kan een dag eerder vastzetten (bv. tijdens de finaleavond).
-- Voorspellen kan van de eerste dag t/m de dag vóór vertrek.
-- =====================================================================
alter table public.settings add column if not exists morning_points int not null default 2 check (morning_points between 0 and 10);
grant update (morning_points) on public.settings to authenticated;
update public.settings set morning_deadline = '10:00' where id = 1;

create table if not exists public.morning_result_votes (
  day date not null,
  question_id uuid not null references public.morning_questions(id) on delete cascade,
  voter_id uuid not null references public.participants(id) on delete cascade,
  pick_id uuid not null references public.participants(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (day, question_id, voter_id)
);
create table if not exists public.morning_closed_days (
  day date primary key,
  closed_at timestamptz not null default now()
);
alter table public.morning_result_votes enable row level security;
alter table public.morning_closed_days enable row level security;
create policy "leden lezen" on public.morning_closed_days for select to authenticated using ((select public.is_member()));
grant select on public.morning_closed_days to authenticated;
revoke all on public.morning_result_votes, public.morning_closed_days from anon;

-- Voorspellen: vandaag, eerste dag t/m dag vóór vertrek, tot de sluitingstijd.
create or replace function public.morning_is_open(p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_day = public.vienna_today()
     and p_day >= s.trip_start and p_day < s.trip_end
     and (now() at time zone 'Europe/Vienna')::time < s.morning_deadline
  from public.settings s where s.id = 1
$$;

-- Uitslag stemmen: van 17:00 op de dag zelf tot de sluitingstijd de ochtend erna.
create or replace function public.morning_result_open(p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_day >= s.trip_start and p_day < s.trip_end
     and not exists (select 1 from public.morning_closed_days c where c.day = p_day)
     and now() >= ((p_day + time '17:00') at time zone 'Europe/Vienna')
     and now() <  (((p_day + 1) + s.morning_deadline) at time zone 'Europe/Vienna')
  from public.settings s where s.id = 1
$$;

create or replace function public.morning_result_final(p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.morning_closed_days c where c.day = p_day)
      or now() >= (((p_day + 1) + s.morning_deadline) at time zone 'Europe/Vienna')
  from public.settings s where s.id = 1
$$;

-- Wie het "echt" was: de deelnemer(s) met de meeste stemmen (bij gelijkspel tellen ze allemaal).
create or replace function public.morning_result_winners(p_day date, p_question uuid)
returns table (pick_id uuid)
language sql stable security definer set search_path = '' as $$
  with t as (select v.pick_id, count(*) n from public.morning_result_votes v
             where v.day = p_day and v.question_id = p_question group by v.pick_id)
  select t.pick_id from t where t.n = (select max(n) from t)
$$;

create or replace function public.save_morning_result_vote(p_day date, p_question uuid, p_pick uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id();
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if not public.morning_result_open(p_day) then
    return jsonb_build_object('ok', false, 'error', 'Stemmen over de uitslag kan nu niet.');
  end if;
  if not exists (select 1 from public.morning_questions where id = p_question) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende vraag.');
  end if;
  if not exists (select 1 from public.participants where id = p_pick and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende deelnemer.');
  end if;
  insert into public.morning_result_votes(day, question_id, voter_id, pick_id) values (p_day, p_question, v_me, p_pick)
  on conflict (day, question_id, voter_id) do update set pick_id = excluded.pick_id, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.my_morning_result_votes(p_day date)
returns table (question_id uuid, pick_id uuid)
language sql stable security definer set search_path = '' as $$
  select v.question_id, v.pick_id from public.morning_result_votes v
  where v.day = p_day and v.voter_id = public.current_participant_id()
$$;

-- Stand van de uitslagstemming: tijdens het stemmen alleen het aantal stemmers, daarna alles.
create or replace function public.morning_result_totals(p_day date)
returns table (question_id uuid, pick_id uuid, votes int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then return; end if;
  if not (public.morning_result_final(p_day) or public.is_admin()) then return; end if;
  return query select v.question_id, v.pick_id, count(*)::int from public.morning_result_votes v
    where v.day = p_day group by v.question_id, v.pick_id;
end $$;

create or replace function public.morning_result_voters(p_day date) returns int
language sql stable security definer set search_path = '' as $$
  select case when public.is_member()
    then (select count(distinct voter_id)::int from public.morning_result_votes where day = p_day) else 0 end
$$;

-- Wie voorspelde wat: pas zichtbaar als de uitslag vaststaat.
create or replace function public.morning_predictions(p_day date)
returns table (question_id uuid, participant_id uuid, answer_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then return; end if;
  if not public.morning_result_final(p_day) then return; end if;
  return query select a.question_id, a.participant_id, a.answer_id from public.morning_answers a where a.day = p_day;
end $$;

create or replace function public.admin_close_morning_day(p_day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'Alleen de beheerder.'); end if;
  insert into public.morning_closed_days(day) values (p_day) on conflict do nothing;
  perform private.log_activity(null, 'ochtend', format('☀️ De uitslag van de ochtendvragen van %s staat vast!', to_char(p_day, 'DD-MM')), '/ochtend');
  return jsonb_build_object('ok', true);
end $$;

-- Voor Wrapped en de finale: hoe vaak iemand door de groep als "het was echt …" is gekozen.
create or replace function public.morning_totals()
returns table (question_id uuid, answer_id uuid, votes int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then return; end if;
  return query
    select v.question_id, v.pick_id, count(*)::int from public.morning_result_votes v
    where public.morning_result_final(v.day)
    group by v.question_id, v.pick_id;
end $$;

revoke execute on function public.morning_result_open(date), public.morning_result_final(date), public.morning_result_winners(date, uuid),
  public.save_morning_result_vote(date, uuid, uuid), public.my_morning_result_votes(date), public.morning_result_totals(date),
  public.morning_result_voters(date), public.morning_predictions(date), public.admin_close_morning_day(date) from public, anon;
grant execute on function public.morning_result_open(date), public.morning_result_final(date), public.morning_result_winners(date, uuid),
  public.save_morning_result_vote(date, uuid, uuid), public.my_morning_result_votes(date), public.morning_result_totals(date),
  public.morning_result_voters(date), public.morning_predictions(date), public.admin_close_morning_day(date) to authenticated;

-- Goede voorspellingen (security definer: de antwoorden zelf blijven privé).
create or replace function public.morning_ledger()
returns table (participant_id uuid, points int, day date, label text)
language sql stable security definer set search_path = '' as $$
  select a.participant_id, s.morning_points, a.day, format('☀️ Goed voorspeld: %s', mq.question)
  from public.morning_answers a
  join public.morning_questions mq on mq.id = a.question_id
  cross join public.settings s
  where s.id = 1 and s.morning_points > 0 and public.is_member()
    and public.morning_result_final(a.day)
    and a.answer_id in (select w.pick_id from public.morning_result_winners(a.day, a.question_id) w)
$$;
revoke execute on function public.morning_ledger() from public, anon;
grant execute on function public.morning_ledger() to authenticated;

-- Puntenoverzicht: bron 'ochtend'.
create or replace view public.points_ledger with (security_invoker = true) as
 SELECT rr.participant_id,
    'stemmen'::text AS source,
    rr.points,
    r.day,
    format('%s %s — %se plaats'::text, c.emoji, c.name, rr.place) AS label
   FROM round_results rr
     JOIN vote_rounds r ON r.id = rr.round_id AND r.status = 'gepubliceerd'::text
     JOIN vote_categories c ON c.id = rr.category_id
  WHERE rr.points > 0
UNION ALL
 SELECT p.participant_id,
    'voorspellingen'::text AS source,
    q.points,
    (COALESCE(q.graded_at, now()) AT TIME ZONE 'Europe/Vienna'::text)::date AS day,
    format('Juiste voorspelling: %s'::text, q.question) AS label
   FROM predictions p
     JOIN prediction_questions q ON q.id = p.question_id AND q.status = 'beoordeeld'::text
  WHERE (p.answer_id = ANY (q.correct_ids)) AND q.points > 0
UNION ALL
 SELECT x.participant_id,
    'ski'::text AS source,
    4 - x.place AS points,
    x.day,
    format('%s — %se plaats (dag)'::text, x.metric, x.place) AS label
   FROM ( SELECT s.participant_id,
            s.day,
            m.metric,
            rank() OVER (PARTITION BY s.day, m.metric ORDER BY m.val DESC) AS place
           FROM ski_stats s
             CROSS JOIN LATERAL ( VALUES ('Kilometers'::text,s.km::numeric), ('Hoogtemeters'::text,s.vertical_m::numeric), ('Afdalingen'::text,s.runs::numeric)) m(metric, val)
          WHERE m.val > 0::numeric) x
  WHERE x.place <= 3
UNION ALL
 SELECT b.participant_id,
    'bonus'::text AS source,
    b.points,
    b.day,
    b.reason AS label
   FROM bonus_points b
UNION ALL
 SELECT a.participant_id,
    'award'::text AS source,
    a.points,
    a.day,
    (a.emoji || ' '::text) || a.title AS label
   FROM awards a
  WHERE a.points > 0
UNION ALL
 SELECT w.participant_id,
    'bingo'::text AS source,
        CASE
            WHEN w.kind = 'rij'::text THEN (ARRAY[5, 3, 1])[w.place]
            ELSE (ARRAY[10, 6, 3])[w.place]
        END AS points,
    (w.achieved_at AT TIME ZONE 'Europe/Vienna'::text)::date AS day,
        CASE
            WHEN w.kind = 'rij'::text THEN format('🎱 Bingo: %se met een volle rij'::text, w.place)
            ELSE format('🎉 Bingo: %se met een volle kaart'::text, w.place)
        END AS label
   FROM ( SELECT bw.participant_id,
            bw.kind,
            bw.achieved_at,
            row_number() OVER (PARTITION BY bw.kind ORDER BY bw.achieved_at)::integer AS place
           FROM bingo_wins bw) w
  WHERE w.place <= 3
UNION ALL
 SELECT s.participant_id,
    'opdrachten'::text AS source,
    c.points,
    c.day,
    format('🎯 Opdracht: %s'::text, c.title) AS label
   FROM challenge_submissions s
     JOIN daily_challenges c ON c.id = s.challenge_id
  WHERE s.status = 'goedgekeurd'::text AND c.points > 0
UNION ALL
 SELECT
        CASE
            WHEN g.side = 'w'::text THEN d.winner_id
            ELSE
            CASE
                WHEN d.winner_id = d.challenger_id THEN d.opponent_id
                ELSE d.challenger_id
            END
        END AS participant_id,
    'duels'::text AS source,
        CASE
            WHEN g.side = 'w'::text THEN d.stake
            ELSE - d.stake
        END AS points,
    (d.resolved_at AT TIME ZONE 'Europe/Vienna'::text)::date AS day,
    format('⚔️ Duel %s: %s'::text,
        CASE
            WHEN g.side = 'w'::text THEN 'gewonnen'::text
            ELSE 'verloren'::text
        END, d.title) AS label
   FROM duels d
     CROSS JOIN ( VALUES ('w'::text), ('l'::text)) g(side)
  WHERE d.status = 'afgerond'::text AND d.winner_id IS NOT NULL
UNION ALL
 SELECT m.pid AS participant_id,
    'duos'::text AS source,
    dp.points,
    dp.day,
    format('👯 Duo-opdracht: %s'::text, dp.task) AS label
   FROM duo_pairs dp
     CROSS JOIN LATERAL ( VALUES (dp.a_id), (dp.b_id), (dp.c_id)) m(pid)
  WHERE dp.status = 'goedgekeurd'::text AND m.pid IS NOT NULL AND dp.points > 0
UNION ALL
 SELECT m.participant_id,
    'ochtend'::text AS source,
    m.points,
    m.day,
    m.label
   FROM public.morning_ledger() m(participant_id, points, day, label);

-- Ochtendmelding: voorspellen + stemmen over gisteren.
create or replace function private.morning_job() returns void
language plpgsql security definer set search_path = '' as $$
declare s public.settings; t date := public.vienna_today();
begin
  select * into s from public.settings where id = 1;
  if not exists (select 1 from public.morning_questions where active) then return; end if;
  if t >= s.trip_start and t < s.trip_end then
    perform private.log_activity(null, 'ochtend',
      format('Goedemorgen! Voorspel wie het vandaag wordt%s. Invullen tot %s uur.',
        case when t > s.trip_start then ' en stem wie het gisteren echt was' else '' end,
        to_char(s.morning_deadline, 'HH24:MI')), '/ochtend');
  elsif t = s.trip_end then
    perform private.log_activity(null, 'ochtend',
      format('Laatste ochtend! Stem wie het gisteren echt was, tot %s uur.', to_char(s.morning_deadline, 'HH24:MI')), '/ochtend');
  end if;
end $$;

-- Nieuwe vragen (Faissal koos 1, 2, 30 en twee eigen vragen); oude vragen uit, niet verwijderd.
update public.morning_questions set active = false where active;
insert into public.morning_questions (question, sort) values
  ('Wie valt er vandaag als eerste?', 1),
  ('Wie valt er vandaag het vaakst?', 2),
  ('Wie heeft morgen de ergste kater?', 3),
  ('Wie zit er morgenochtend als eerste aan het ontbijt?', 4),
  ('Wie zit er morgenochtend als laatste aan het ontbijt?', 5);
