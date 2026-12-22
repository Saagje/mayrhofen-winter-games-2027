-- Ochtendvragen: de beheerder vult per dag en per vraag het juiste antwoord in (wens Faissal, 22 dec).
-- Het stemmen door de groep vervalt. Meerdere namen mag (gelijke stand). Corrigeren kan altijd.
-- Voorspellingen blijven voor iedereen (ook de beheerder) geheim tot het antwoord van die vraag is ingevuld.
create table if not exists public.morning_correct (
  day date not null,
  question_id uuid not null references public.morning_questions(id) on delete cascade,
  correct_ids uuid[] not null check (cardinality(correct_ids) >= 1),
  set_at timestamptz not null default now(),
  primary key (day, question_id)
);
alter table public.morning_correct enable row level security;
create policy "leden lezen" on public.morning_correct for select to authenticated using ((select public.is_member()));
grant select on public.morning_correct to authenticated;
revoke all on public.morning_correct from anon;

create or replace function public.admin_set_morning_answer(p_day date, p_question uuid, p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_new boolean; s public.settings;
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'Alleen de beheerder.'); end if;
  select * into s from public.settings where id = 1;
  if p_day < s.trip_start or p_day >= s.trip_end then return jsonb_build_object('ok', false, 'error', 'Deze dag heeft geen ochtendvragen.'); end if;
  if public.morning_is_open(p_day) or p_day > public.vienna_today() then
    return jsonb_build_object('ok', false, 'error', 'Eerst moet het voorspellen voor deze dag gesloten zijn.');
  end if;
  if not public.morning_question_on_day(p_day, p_question) then return jsonb_build_object('ok', false, 'error', 'Deze vraag hoort niet bij die dag.'); end if;
  -- leeg = antwoord weghalen (corrigeren)
  if p_ids is null or cardinality(p_ids) = 0 then
    delete from public.morning_correct where day = p_day and question_id = p_question;
    return jsonb_build_object('ok', true);
  end if;
  if exists (select 1 from unnest(p_ids) x where not exists (select 1 from public.participants p where p.id = x)) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende deelnemer.');
  end if;
  v_new := not exists (select 1 from public.morning_correct where day = p_day and question_id = p_question);
  insert into public.morning_correct(day, question_id, correct_ids) values (p_day, p_question, p_ids)
  on conflict (day, question_id) do update set correct_ids = excluded.correct_ids, set_at = now();
  -- Eén melding per dag, zodra alle vragen van die dag een antwoord hebben.
  if v_new and not exists (
      select 1 from public.morning_questions q where q.active and public.morning_question_on_day(p_day, q.id)
        and not exists (select 1 from public.morning_correct c where c.day = p_day and c.question_id = q.id)) then
    perform private.log_activity(null, 'ochtend', format('☀️ De uitslag van de ochtendvragen van %s is bekend! Had jij het goed?', to_char(p_day, 'DD-MM')), '/ochtend');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Punten: elke voorspelling die bij de juiste antwoorden hoort.
create or replace function public.morning_ledger()
returns table (participant_id uuid, points int, day date, label text)
language sql stable security definer set search_path = '' as $$
  select a.participant_id, s.morning_points, a.day, format('☀️ Goed voorspeld: %s', mq.question)
  from public.morning_answers a
  join public.morning_correct c on c.day = a.day and c.question_id = a.question_id
  join public.morning_questions mq on mq.id = a.question_id
  cross join public.settings s
  where s.id = 1 and s.morning_points > 0 and public.is_member() and a.answer_id = any (c.correct_ids)
$$;

-- Wie voorspelde wat: alleen voor vragen waarvan het antwoord is ingevuld.
create or replace function public.morning_predictions(p_day date)
returns table (question_id uuid, participant_id uuid, answer_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then return; end if;
  return query select a.question_id, a.participant_id, a.answer_id from public.morning_answers a
    where a.day = p_day and exists (select 1 from public.morning_correct c where c.day = a.day and c.question_id = a.question_id);
end $$;

-- Voor Wrapped en de finale: hoe vaak iemand het juiste antwoord was, per vraag.
create or replace function public.morning_totals()
returns table (question_id uuid, answer_id uuid, votes int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then return; end if;
  return query select c.question_id, x.pid, count(*)::int
    from public.morning_correct c cross join lateral unnest(c.correct_ids) x(pid)
    group by c.question_id, x.pid;
end $$;

-- Stemmen door de groep vervalt.
create or replace function public.save_morning_result_vote(p_day date, p_question uuid, p_pick uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('ok', false, 'error', 'De beheerder vult het juiste antwoord in.')
$$;

revoke execute on function public.admin_set_morning_answer(date, uuid, uuid[]) from public, anon;
grant execute on function public.admin_set_morning_answer(date, uuid, uuid[]) to authenticated;

create or replace function private.morning_job() returns void
language plpgsql security definer set search_path = '' as $$
declare s public.settings; t date := public.vienna_today();
begin
  select * into s from public.settings where id = 1;
  if not exists (select 1 from public.morning_questions where active) then return; end if;
  if t >= s.trip_start and t < s.trip_end then
    perform private.log_activity(null, 'ochtend',
      format('Goedemorgen! Voorspel tot %s uur wie het vandaag wordt.', to_char(s.morning_deadline, 'HH24:MI')), '/ochtend');
  end if;
end $$;
