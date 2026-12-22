-- Vragen over "morgen" (kater, ontbijt): stemmen over de uitslag pas de ochtend erna vanaf 07:00,
-- en op de laatste voorspeldag (de finaledag) worden ze overgeslagen.
-- De uitslag van een dag staat voor alle vragen vast om settings.morning_result_deadline (standaard 12:00) de ochtend erna.
alter table public.morning_questions add column if not exists about_tomorrow boolean not null default false;
alter table public.settings add column if not exists morning_result_deadline time not null default '12:00';
grant update (morning_result_deadline) on public.settings to authenticated;
update public.morning_questions set about_tomorrow = true
where question in ('Wie heeft morgen de ergste kater?', 'Wie zit er morgenochtend als eerste aan het ontbijt?');

-- Mag deze vraag op deze dag gesteld worden? (morgen-vragen niet op de laatste voorspeldag)
create or replace function public.morning_question_on_day(p_day date, p_question uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.morning_questions q where q.id = p_question
    and not (q.about_tomorrow and p_day >= s.trip_end - 1))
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
  if not exists (select 1 from public.morning_questions where id = p_question and active)
     or not public.morning_question_on_day(p_day, p_question) then
    return jsonb_build_object('ok', false, 'error', 'Deze vraag staat vandaag niet open.');
  end if;
  if not exists (select 1 from public.participants where id = p_answer and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende deelnemer.');
  end if;
  insert into public.morning_answers(day, question_id, participant_id, answer_id)
  values (p_day, p_question, v_me, p_answer)
  on conflict (day, question_id, participant_id) do update set answer_id = excluded.answer_id, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.morning_result_final(p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.morning_closed_days c where c.day = p_day)
      or now() >= (((p_day + 1) + s.morning_result_deadline) at time zone 'Europe/Vienna')
  from public.settings s where s.id = 1
$$;

-- Dag-niveau: is er voor minstens één vraag stemmen mogelijk?
create or replace function public.morning_result_open(p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_day >= s.trip_start and p_day < s.trip_end
     and not public.morning_result_final(p_day)
     and now() >= ((p_day + time '17:00') at time zone 'Europe/Vienna')
  from public.settings s where s.id = 1
$$;

-- Vraag-niveau: gewone vragen vanaf 17:00 die dag, morgen-vragen vanaf 07:00 de ochtend erna.
create or replace function public.morning_result_open_q(p_day date, p_question uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.morning_result_open(p_day) and public.morning_question_on_day(p_day, p_question)
     and now() >= (case when q.about_tomorrow then ((p_day + 1) + time '07:00') else (p_day + time '17:00') end at time zone 'Europe/Vienna')
  from public.morning_questions q where q.id = p_question
$$;

create or replace function public.save_morning_result_vote(p_day date, p_question uuid, p_pick uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id();
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if not coalesce(public.morning_result_open_q(p_day, p_question), false) then
    return jsonb_build_object('ok', false, 'error', 'Stemmen over deze uitslag kan nu niet.');
  end if;
  if not exists (select 1 from public.participants where id = p_pick and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende deelnemer.');
  end if;
  insert into public.morning_result_votes(day, question_id, voter_id, pick_id) values (p_day, p_question, v_me, p_pick)
  on conflict (day, question_id, voter_id) do update set pick_id = excluded.pick_id, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function public.morning_question_on_day(date, uuid), public.morning_result_open_q(date, uuid) from public, anon;
grant execute on function public.morning_question_on_day(date, uuid), public.morning_result_open_q(date, uuid) to authenticated;

-- Ochtendmelding noemt ook de stemming over gisteren op de laatste ochtend tot de uitslagtijd.
create or replace function private.morning_job() returns void
language plpgsql security definer set search_path = '' as $$
declare s public.settings; t date := public.vienna_today();
begin
  select * into s from public.settings where id = 1;
  if not exists (select 1 from public.morning_questions where active) then return; end if;
  if t >= s.trip_start and t < s.trip_end then
    perform private.log_activity(null, 'ochtend',
      format('Goedemorgen! Voorspel tot %s uur wie het vandaag wordt%s.',
        to_char(s.morning_deadline, 'HH24:MI'),
        case when t > s.trip_start then format(' en stem tot %s uur wie het gisteren echt was', to_char(s.morning_result_deadline, 'HH24:MI')) else '' end), '/ochtend');
  elsif t = s.trip_end then
    perform private.log_activity(null, 'ochtend',
      format('Laatste ochtend! Stem tot %s uur wie het gisteren echt was.', to_char(s.morning_result_deadline, 'HH24:MI')), '/ochtend');
  end if;
end $$;
