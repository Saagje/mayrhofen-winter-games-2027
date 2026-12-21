-- =====================================================================
-- Vakantiebingo, dagopdrachten, duels, drankjesteller, boetepot,
-- pushmeldingen en het Wrapped-weekoverzicht.
-- =====================================================================

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Hulpfunctie: is de vakantie bezig (vandaag tussen begin- en einddatum)?
create or replace function public.trip_running() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.vienna_today() between s.trip_start and s.trip_end from public.settings s where s.id = 1
$$;

-- ======================= Vakantiebingo ===============================
create table public.bingo_items (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 2 and 80),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
-- Elke deelnemer krijgt een eigen, willekeurige 4x4-kaart (16 vakjes).
create table public.bingo_cards (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  items uuid[] not null check (cardinality(items) = 16),
  created_at timestamptz not null default now()
);
create table public.bingo_marks (
  participant_id uuid not null references public.participants(id) on delete cascade,
  item_id uuid not null references public.bingo_items(id) on delete cascade,
  marked_at timestamptz not null default now(),
  primary key (participant_id, item_id)
);
-- 'rij' = eerste volle rij/kolom/diagonaal, 'kaart' = volle kaart.
create table public.bingo_wins (
  participant_id uuid not null references public.participants(id) on delete cascade,
  kind text not null check (kind in ('rij','kaart')),
  achieved_at timestamptz not null default now(),
  primary key (participant_id, kind)
);

create or replace function public.my_bingo_card() returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); v_items uuid[];
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  select items into v_items from public.bingo_cards where participant_id = v_me;
  if v_items is not null then return v_items; end if;
  select array_agg(id) into v_items from (select id from public.bingo_items where active order by random() limit 16) x;
  if coalesce(cardinality(v_items), 0) < 16 then
    raise exception 'Er zijn nog te weinig bingovakjes (minimaal 16 nodig).';
  end if;
  insert into public.bingo_cards(participant_id, items) values (v_me, v_items)
  on conflict (participant_id) do nothing;
  select items into v_items from public.bingo_cards where participant_id = v_me;
  return v_items;
end $$;

create or replace function public.toggle_bingo(p_item uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.current_participant_id();
  v_items uuid[]; v_marked boolean[]; v_line boolean := false; v_full boolean;
  v_name text; v_text text; i int;
  lines int[][] := array[
    [1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],
    [1,5,9,13],[2,6,10,14],[3,7,11,15],[4,8,12,16],
    [1,6,11,16],[4,7,10,13]];
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if not public.trip_running() and not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'Afstrepen kan pas tijdens de vakantie.');
  end if;
  select items into v_items from public.bingo_cards where participant_id = v_me;
  if v_items is null or not (p_item = any(v_items)) then
    return jsonb_build_object('ok', false, 'error', 'Dit vakje staat niet op jouw kaart.');
  end if;
  if exists (select 1 from public.bingo_marks where participant_id = v_me and item_id = p_item) then
    delete from public.bingo_marks where participant_id = v_me and item_id = p_item;
    return jsonb_build_object('ok', true, 'marked', false);
  end if;
  insert into public.bingo_marks(participant_id, item_id) values (v_me, p_item);

  select array_agg(exists (select 1 from public.bingo_marks m where m.participant_id = v_me and m.item_id = it) order by ord)
    into v_marked from unnest(v_items) with ordinality as u(it, ord);
  for i in 1..10 loop
    if v_marked[lines[i][1]] and v_marked[lines[i][2]] and v_marked[lines[i][3]] and v_marked[lines[i][4]] then
      v_line := true;
    end if;
  end loop;
  v_full := not (false = any(v_marked));
  select name into v_name from public.participants where id = v_me;
  if v_line then
    insert into public.bingo_wins(participant_id, kind) values (v_me, 'rij') on conflict do nothing;
    if found then perform private.log_activity(v_me, 'bingo', format('🎱 BINGO! %s heeft een volle rij', v_name), '/bingo'); end if;
  end if;
  if v_full then
    insert into public.bingo_wins(participant_id, kind) values (v_me, 'kaart') on conflict do nothing;
    if found then perform private.log_activity(v_me, 'bingo', format('🎉 VOLLE KAART! %s heeft de hele bingokaart vol', v_name), '/bingo'); end if;
  end if;
  return jsonb_build_object('ok', true, 'marked', true, 'line', v_line, 'full', v_full);
end $$;

-- Beheer: alle kaarten opnieuw schudden (alleen zinvol vóór de vakantie).
create or replace function public.admin_reset_bingo() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  delete from public.bingo_wins where true;
  delete from public.bingo_marks where true;
  delete from public.bingo_cards where true;
  perform private.audit('bingo_reset', null, null, null);
end $$;

-- ======================= Dagopdrachten ===============================
create table public.daily_challenges (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  title text not null check (char_length(title) between 3 and 120),
  description text check (char_length(description) <= 400),
  points int not null default 3 check (points between 0 and 20),
  created_at timestamptz not null default now()
);
create table public.challenge_submissions (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.daily_challenges(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  photo_id uuid references public.photos(id) on delete set null,
  note text check (char_length(note) <= 300),
  status text not null default 'ingediend' check (status in ('ingediend','goedgekeurd','afgekeurd')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (challenge_id, participant_id)
);

create or replace function private.challenge_sub_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_title text;
begin
  select name into v_name from public.participants where id = new.participant_id;
  select title into v_title from public.daily_challenges where id = new.challenge_id;
  if tg_op = 'INSERT' then
    perform private.log_activity(new.participant_id, 'opdracht_in', format('🎯 %s leverde de opdracht “%s” in', v_name, v_title), '/opdrachten');
  elsif new.status = 'goedgekeurd' and old.status <> 'goedgekeurd' then
    perform private.log_activity(new.participant_id, 'opdracht_ok', format('✅ %s heeft de opdracht “%s” gehaald!', v_name, v_title), '/opdrachten');
  end if;
  return new;
end $$;
create trigger challenge_sub_after after insert or update on public.challenge_submissions
  for each row execute function private.challenge_sub_after();

-- ======================= Duels =======================================
create table public.duels (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references public.participants(id) on delete cascade,
  opponent_id uuid not null references public.participants(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 150),
  stake int not null default 2 check (stake between 1 and 5),
  status text not null default 'voorgesteld'
    check (status in ('voorgesteld','geaccepteerd','geweigerd','afgerond','geannuleerd')),
  winner_id uuid references public.participants(id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (challenger_id <> opponent_id)
);
create table public.duel_votes (
  duel_id uuid not null references public.duels(id) on delete cascade,
  voter_id uuid not null references public.participants(id) on delete cascade,
  pick_id uuid not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (duel_id, voter_id)
);

create or replace function public.create_duel(p_opponent uuid, p_title text, p_stake int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); v_id uuid; a text; b text;
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if p_opponent = v_me then return jsonb_build_object('ok', false, 'error', 'Je kunt jezelf niet uitdagen.'); end if;
  if not exists (select 1 from public.participants where id = p_opponent and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende tegenstander.');
  end if;
  insert into public.duels(challenger_id, opponent_id, title, stake) values (v_me, p_opponent, trim(p_title), p_stake)
  returning id into v_id;
  select name into a from public.participants where id = v_me;
  select name into b from public.participants where id = p_opponent;
  perform private.log_activity(v_me, 'duel', format('⚔️ %s daagt %s uit: %s (%s pt)', a, b, trim(p_title), p_stake), '/duels');
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.respond_duel(p_duel uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); d public.duels; a text; b text;
begin
  select * into d from public.duels where id = p_duel for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'Onbekend duel.'); end if;
  if d.opponent_id <> v_me then return jsonb_build_object('ok', false, 'error', 'Alleen de uitgedaagde kan reageren.'); end if;
  if d.status <> 'voorgesteld' then return jsonb_build_object('ok', false, 'error', 'Dit duel staat niet meer open.'); end if;
  update public.duels set status = case when p_accept then 'geaccepteerd' else 'geweigerd' end,
    resolved_at = case when p_accept then null else now() end where id = p_duel;
  select name into a from public.participants where id = d.challenger_id;
  select name into b from public.participants where id = d.opponent_id;
  perform private.log_activity(v_me, 'duel',
    case when p_accept then format('🔥 %s accepteert het duel van %s! Wie wint: %s', b, a, d.title)
         else format('🐔 %s durft het duel van %s niet aan', b, a) end, '/duels');
  return jsonb_build_object('ok', true);
end $$;

-- De groep (iedereen behalve de twee duellisten) kiest de winnaar.
create or replace function public.vote_duel(p_duel uuid, p_pick uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); d public.duels;
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  select * into d from public.duels where id = p_duel;
  if not found or d.status <> 'geaccepteerd' then return jsonb_build_object('ok', false, 'error', 'Op dit duel kun je niet stemmen.'); end if;
  if v_me in (d.challenger_id, d.opponent_id) then return jsonb_build_object('ok', false, 'error', 'Duellisten stemmen niet mee.'); end if;
  if p_pick not in (d.challenger_id, d.opponent_id) then return jsonb_build_object('ok', false, 'error', 'Kies een van de twee duellisten.'); end if;
  insert into public.duel_votes(duel_id, voter_id, pick_id) values (p_duel, v_me, p_pick)
  on conflict (duel_id, voter_id) do update set pick_id = excluded.pick_id, created_at = now();
  return jsonb_build_object('ok', true);
end $$;

-- Afronden door een van de duellisten of de beheerder: meeste stemmen wint, gelijk = geen punten.
create or replace function public.close_duel(p_duel uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); d public.duels; va int; vb int; w uuid; a text; b text;
begin
  select * into d from public.duels where id = p_duel for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'Onbekend duel.'); end if;
  if not (v_me in (d.challenger_id, d.opponent_id) or public.is_admin()) then
    return jsonb_build_object('ok', false, 'error', 'Alleen de duellisten of de beheerder kunnen afronden.');
  end if;
  if d.status <> 'geaccepteerd' then return jsonb_build_object('ok', false, 'error', 'Dit duel loopt niet.'); end if;
  select count(*) filter (where pick_id = d.challenger_id), count(*) filter (where pick_id = d.opponent_id)
    into va, vb from public.duel_votes where duel_id = p_duel;
  if va + vb = 0 then return jsonb_build_object('ok', false, 'error', 'Er heeft nog niemand gestemd.'); end if;
  w := case when va > vb then d.challenger_id when vb > va then d.opponent_id else null end;
  update public.duels set status = 'afgerond', winner_id = w, resolved_at = now() where id = p_duel;
  select name into a from public.participants where id = d.challenger_id;
  select name into b from public.participants where id = d.opponent_id;
  perform private.log_activity(w, 'duel',
    case when w is null then format('🤝 Het duel %s – %s eindigt gelijk (%s–%s)', a, b, va, vb)
         else format('🏆 %s wint het duel van %s (%s–%s) en pakt %s punten', case when w = d.challenger_id then a else b end,
                     case when w = d.challenger_id then b else a end, greatest(va, vb), least(va, vb), d.stake) end, '/duels');
  return jsonb_build_object('ok', true, 'winner', w);
end $$;

create or replace function public.cancel_duel(p_duel uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); d public.duels;
begin
  select * into d from public.duels where id = p_duel for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'Onbekend duel.'); end if;
  if public.is_admin() or (d.challenger_id = v_me and d.status = 'voorgesteld') then
    update public.duels set status = 'geannuleerd', resolved_at = now() where id = p_duel;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'Je kunt dit duel niet annuleren.');
end $$;

-- ======================= Drankjesteller ==============================
-- Een "avond" loopt tot 06:00 de volgende ochtend.
create or replace function public.vienna_night() returns date
language sql stable set search_path = '' as $$
  select ((now() at time zone 'Europe/Vienna') - interval '6 hours')::date
$$;
create table public.drinks (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  kind text not null check (kind in ('bier','wijn','shot','cocktail','overig')),
  night date not null default public.vienna_night(),
  created_at timestamptz not null default now()
);
create index drinks_night_idx on public.drinks(night);

-- ======================= Boetepot ====================================
create table public.fine_types (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  emoji text not null default '💸',
  amount_cents int not null check (amount_cents between 0 and 10000),
  active boolean not null default true,
  sort int not null default 0
);
create table public.fines (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  reason text not null check (char_length(reason) between 2 and 150),
  amount_cents int not null check (amount_cents between 0 and 10000),
  created_by uuid references public.participants(id) on delete set null,
  paid boolean not null default false,
  day date not null default public.vienna_today(),
  created_at timestamptz not null default now()
);
create or replace function private.fines_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select name into v_name from public.participants where id = new.participant_id;
  perform private.log_activity(new.created_by, 'boete',
    format('💸 %s krijgt een boete van €%s: %s', v_name, replace(to_char(new.amount_cents / 100.0, 'FM9990.00'), '.', ','), new.reason), '/boetepot');
  return new;
end $$;
create trigger fines_after after insert on public.fines for each row execute function private.fines_after();

-- Alleen de beheerder mag "betaald" aanpassen; uitdelers mogen niets anders wijzigen.
create or replace function private.fines_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen de beheerder kan boetes aanpassen.'; end if;
  return new;
end $$;
create trigger fines_guard before update on public.fines for each row execute function private.fines_guard();

-- ======================= Ochtendvragen: totalen ======================
-- Opgetelde uitslag van alle afgesloten dagen (voor Wrapped en de finale).
create or replace function public.morning_totals()
returns table (question_id uuid, answer_id uuid, votes int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then return; end if;
  return query
    select a.question_id, a.answer_id, count(*)::int from public.morning_answers a
    where a.day < public.vienna_today() or (a.day = public.vienna_today() and not public.morning_is_open(a.day))
    group by a.question_id, a.answer_id;
end $$;

-- ======================= Pushmeldingen ===============================
create table private.push_config (
  id int primary key default 1 check (id = 1),
  url text,
  secret text
);
insert into private.push_config (id) values (1) on conflict do nothing;

create table private.push_subscriptions (
  endpoint text primary key,
  participant_id uuid not null references public.participants(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id();
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if p_endpoint !~ '^https://' then return jsonb_build_object('ok', false, 'error', 'Ongeldig adres.'); end if;
  insert into private.push_subscriptions(endpoint, participant_id, p256dh, auth) values (p_endpoint, v_me, p_p256dh, p_auth)
  on conflict (endpoint) do update set participant_id = v_me, p256dh = excluded.p256dh, auth = excluded.auth;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.delete_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from private.push_subscriptions where endpoint = p_endpoint and participant_id = public.current_participant_id()
$$;

create or replace function public.push_subscriber_count() returns int
language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then (select count(distinct participant_id)::int from private.push_subscriptions) else 0 end
$$;

-- Aangeroepen door de pushserver om verlopen abonnementen op te ruimen.
create or replace function public.push_remove_endpoints(p_secret text, p_endpoints text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  select secret into v from private.push_config where id = 1;
  if v is null or p_secret is distinct from v then return; end if;
  delete from private.push_subscriptions where endpoint = any(p_endpoints);
end $$;

-- Verstuurt een melding naar alle abonnees (behalve de veroorzaker).
create or replace function private.send_push(p_title text, p_body text, p_link text, p_exclude uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c private.push_config; subs jsonb;
begin
  select * into c from private.push_config where id = 1;
  if c.url is null or c.secret is null then return; end if;
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'keys', jsonb_build_object('p256dh', p256dh, 'auth', auth)))
    into subs from private.push_subscriptions where p_exclude is null or participant_id <> p_exclude;
  if subs is null then return; end if;
  perform net.http_post(
    url := c.url,
    body := jsonb_build_object('title', p_title, 'body', p_body, 'url', coalesce(p_link, '/'), 'subscriptions', subs),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', c.secret),
    timeout_milliseconds := 10000);
exception when others then
  -- Een pushfout mag nooit de oorspronkelijke actie blokkeren.
  raise warning 'push mislukt: %', sqlerrm;
end $$;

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
      else 'Winter Games' end,
    new.message, new.link, new.participant_id);
  return new;
end $$;
create trigger activity_push after insert on public.activity for each row
  when (new.kind in ('stemronde','uitslag','mededeling','ochtend','opdracht','duel','boete','bingo','dom'))
  execute function private.activity_push();

-- Elke ochtend om 08:00 (Oostenrijkse wintertijd = 07:00 UTC): herinnering + opdracht van de dag.
create or replace function private.morning_job() returns void
language plpgsql security definer set search_path = '' as $$
declare s public.settings; t date := public.vienna_today(); ch public.daily_challenges;
begin
  select * into s from public.settings where id = 1;
  if t > s.trip_start and t <= s.trip_end and exists (select 1 from public.morning_questions where active) then
    perform private.log_activity(null, 'ochtend',
      format('Goedemorgen! De ochtendvragen staan klaar, invullen tot %s uur.', to_char(s.morning_deadline, 'HH24:MI')), '/ochtend');
  end if;
  for ch in select * from public.daily_challenges where day = t order by created_at loop
    perform private.log_activity(null, 'opdracht', format('%s (%s pt)', ch.title, ch.points), '/opdrachten');
  end loop;
end $$;

do $$ begin
  perform cron.unschedule('mwg-ochtend') where exists (select 1 from cron.job where jobname = 'mwg-ochtend');
  perform cron.schedule('mwg-ochtend', '0 7 * * *', 'select private.morning_job()');
end $$;

create or replace function public.admin_test_push() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  perform private.send_push('🔔 Testmelding', 'Pushmeldingen werken! 🏔️', '/', null);
  return jsonb_build_object('ok', true);
end $$;

-- ======================= Puntentelling ===============================
create or replace view public.points_ledger with (security_invoker = true) as
  select rr.participant_id, 'stemmen'::text as source, rr.points, r.day,
         format('%s %s — %se plaats', c.emoji, c.name, rr.place) as label
  from public.round_results rr
  join public.vote_rounds r on r.id = rr.round_id and r.status = 'gepubliceerd'
  join public.vote_categories c on c.id = rr.category_id
  where rr.points > 0
  union all
  select p.participant_id, 'voorspellingen', q.points,
         (coalesce(q.graded_at, now()) at time zone 'Europe/Vienna')::date,
         format('Juiste voorspelling: %s', q.question)
  from public.predictions p
  join public.prediction_questions q on q.id = p.question_id and q.status = 'beoordeeld'
  where p.answer_id = any(q.correct_ids) and q.points > 0
  union all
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
  from public.awards a where a.points > 0
  union all
  -- Bingo: eerste drie met een volle rij 5/3/1, eerste drie met een volle kaart 10/6/3
  select w.participant_id, 'bingo',
         case when w.kind = 'rij' then (array[5,3,1])[w.place] else (array[10,6,3])[w.place] end,
         (w.achieved_at at time zone 'Europe/Vienna')::date,
         case when w.kind = 'rij' then format('🎱 Bingo: %se met een volle rij', w.place)
              else format('🎉 Bingo: %se met een volle kaart', w.place) end
  from (select bw.*, row_number() over (partition by bw.kind order by bw.achieved_at)::int as place from public.bingo_wins bw) w
  where w.place <= 3
  union all
  select s.participant_id, 'opdrachten', c.points, c.day, format('🎯 Opdracht: %s', c.title)
  from public.challenge_submissions s
  join public.daily_challenges c on c.id = s.challenge_id
  where s.status = 'goedgekeurd' and c.points > 0
  union all
  select case when g.side = 'w' then d.winner_id
              else case when d.winner_id = d.challenger_id then d.opponent_id else d.challenger_id end end,
         'duels', case when g.side = 'w' then d.stake else -d.stake end,
         (d.resolved_at at time zone 'Europe/Vienna')::date,
         format('⚔️ Duel %s: %s', case when g.side = 'w' then 'gewonnen' else 'verloren' end, d.title)
  from public.duels d cross join (values ('w'), ('l')) g(side)
  where d.status = 'afgerond' and d.winner_id is not null;

-- ======================= RLS en rechten ==============================
alter table public.bingo_items enable row level security;
alter table public.bingo_cards enable row level security;
alter table public.bingo_marks enable row level security;
alter table public.bingo_wins enable row level security;
alter table public.daily_challenges enable row level security;
alter table public.challenge_submissions enable row level security;
alter table public.duels enable row level security;
alter table public.duel_votes enable row level security;
alter table public.drinks enable row level security;
alter table public.fine_types enable row level security;
alter table public.fines enable row level security;

create policy "leden lezen" on public.bingo_items for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.bingo_items for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "leden lezen" on public.bingo_cards for select to authenticated using ((select public.is_member()));
create policy "leden lezen" on public.bingo_marks for select to authenticated using ((select public.is_member()));
create policy "leden lezen" on public.bingo_wins for select to authenticated using ((select public.is_member()));
create policy "beheer verwijdert" on public.bingo_wins for delete to authenticated using ((select public.is_admin()));

-- Opdrachten pas zichtbaar op hun dag (geen spoilers); beheer ziet alles.
create policy "leden lezen" on public.daily_challenges for select to authenticated
  using ((select public.is_admin()) or ((select public.is_member()) and day <= (select public.vienna_today())));
create policy "beheer beheert" on public.daily_challenges for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "leden lezen" on public.challenge_submissions for select to authenticated using ((select public.is_member()));
create policy "eigen inzending" on public.challenge_submissions for insert to authenticated
  with check (participant_id = (select public.current_participant_id()) and status = 'ingediend'
              and exists (select 1 from public.daily_challenges c where c.id = challenge_id and c.day <= public.vienna_today()));
create policy "beheer beoordeelt" on public.challenge_submissions for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "eigen of beheer verwijdert" on public.challenge_submissions for delete to authenticated
  using ((participant_id = (select public.current_participant_id()) and status <> 'goedgekeurd') or (select public.is_admin()));

create policy "leden lezen" on public.duels for select to authenticated using ((select public.is_member()));
create policy "beheer verwijdert" on public.duels for delete to authenticated using ((select public.is_admin()));
create policy "leden lezen" on public.duel_votes for select to authenticated using ((select public.is_member()));

create policy "leden lezen" on public.drinks for select to authenticated using ((select public.is_member()));
create policy "eigen drankje" on public.drinks for insert to authenticated with check (participant_id = (select public.current_participant_id()));
create policy "eigen drankje weg" on public.drinks for delete to authenticated
  using (participant_id = (select public.current_participant_id()) or (select public.is_admin()));

create policy "leden lezen" on public.fine_types for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.fine_types for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "leden lezen" on public.fines for select to authenticated using ((select public.is_member()));
create policy "leden delen uit" on public.fines for insert to authenticated
  with check (created_by = (select public.current_participant_id()) and paid = false
              and exists (select 1 from public.participants p where p.id = participant_id and p.active));
create policy "beheer wijzigt" on public.fines for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "uitdeler of beheer verwijdert" on public.fines for delete to authenticated
  using (created_by = (select public.current_participant_id()) or (select public.is_admin()));

create trigger audit after insert or update or delete on public.bingo_items for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.daily_challenges for each row execute function private.audit_trigger();
create trigger audit after update or delete on public.challenge_submissions for each row execute function private.audit_trigger();
create trigger audit after delete on public.duels for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.fine_types for each row execute function private.audit_trigger();
create trigger audit after update or delete on public.fines for each row execute function private.audit_trigger();

grant select, insert, update, delete on public.bingo_items, public.bingo_cards, public.bingo_marks, public.bingo_wins,
  public.daily_challenges, public.challenge_submissions, public.duels, public.duel_votes, public.drinks,
  public.fine_types, public.fines to authenticated;
revoke all on public.bingo_items, public.bingo_cards, public.bingo_marks, public.bingo_wins,
  public.daily_challenges, public.challenge_submissions, public.duels, public.duel_votes, public.drinks,
  public.fine_types, public.fines from anon;

revoke execute on function public.trip_running(), public.my_bingo_card(), public.toggle_bingo(uuid), public.admin_reset_bingo(),
  public.create_duel(uuid, text, int), public.respond_duel(uuid, boolean), public.vote_duel(uuid, uuid), public.close_duel(uuid),
  public.cancel_duel(uuid), public.morning_totals(), public.save_push_subscription(text, text, text),
  public.delete_push_subscription(text), public.push_subscriber_count(), public.admin_test_push() from public, anon;
grant execute on function public.trip_running(), public.my_bingo_card(), public.toggle_bingo(uuid), public.admin_reset_bingo(),
  public.create_duel(uuid, text, int), public.respond_duel(uuid, boolean), public.vote_duel(uuid, uuid), public.close_duel(uuid),
  public.cancel_duel(uuid), public.morning_totals(), public.save_push_subscription(text, text, text),
  public.delete_push_subscription(text), public.push_subscriber_count(), public.admin_test_push() to authenticated;
-- De pushserver ruimt verlopen abonnementen op met het gedeelde geheim.
revoke execute on function public.push_remove_endpoints(text, text[]) from public;
grant execute on function public.push_remove_endpoints(text, text[]) to anon, authenticated;
grant execute on function public.vienna_night() to authenticated;

alter publication supabase_realtime add table
  public.bingo_items, public.bingo_cards, public.bingo_marks, public.bingo_wins, public.daily_challenges,
  public.challenge_submissions, public.duels, public.duel_votes, public.drinks, public.fine_types, public.fines;

-- ======================= Wissen =====================================
create or replace function public.admin_clear_game_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  delete from public.challenge_submissions where true;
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
  delete from public.bingo_wins where true;
  delete from public.bingo_marks where true;
  delete from public.bingo_cards where true;
  delete from public.duels where true;
  delete from public.drinks where true;
  delete from public.fines where true;
  delete from public.activity where true;
  update public.settings set finale_active = false, dumb_voting = 'dicht' where id = 1;
  perform private.audit('alle_speldata_gewist', null, null, null);
end $$;

-- ======================= Startinhoud ================================
insert into public.bingo_items (text)
select t from (values
  ('Iemand valt uit de stoeltjeslift'), ('Skibril vergeten'), ('Iemand verliest een handschoen'),
  ('Iemand gaat de verkeerde piste af'), ('Jägerbomb vóór 16:00'), ('Iemand slaapt door de wekker heen'),
  ('Iemand danst op tafel bij de après-ski'), ('Iemand zegt "nog één afdaling"'), ('Skipas kwijt'),
  ('Iemand valt bij het uitstappen van de lift'), ('Wiener Schnitzel als lunch'), ('Iemand zingt "Layla" mee'),
  ('Iemand komt in een sneeuwhoop terecht'), ('Telefoon valt in de sneeuw'), ('Iemand vergeet zijn skischoenen'),
  ('Kaiserschmarrn gegeten'), ('Iemand loopt in skischoenen de trap af en valt bijna'), ('Rondje Obstler'),
  ('Iemand heeft een kater op de piste'), ('Iemand verdwaalt in het skigebied'), ('Iemand maakt een sneeuwbalgevecht'),
  ('Iemand gaat op de foto met een Oostenrijker'), ('Iemand skiet de Harakiri'), ('Iemand slaapt tijdens het ontbijt'),
  ('Iemand bestelt in het Duits en krijgt antwoord in het Engels'), ('Iemand mist de laatste lift naar beneden'),
  ('Iemand doet de schuifdeur van de gondel bijna dicht op zijn ski''s'), ('Iemand draagt een gek skipak'),
  ('Iemand verliest een skistok'), ('Iemand belt naar huis vanaf de piste')
) v(t)
where not exists (select 1 from public.bingo_items);

insert into public.fine_types (name, emoji, amount_cents, sort)
select n, e, a, s from (values
  ('Te laat bij de lift / het verzamelpunt', '⏰', 200, 1),
  ('Skispullen vergeten', '🧤', 100, 2),
  ('Telefoon op tafel tijdens het eten', '📱', 100, 3),
  ('Nederlands praten tegen de ober', '🇳🇱', 50, 4),
  ('Ontbijt gemist', '🥐', 200, 5),
  ('Weigeren mee te zingen bij de après-ski', '🎤', 100, 6)
) v(n, e, a, s)
where not exists (select 1 from public.fine_types);

insert into public.daily_challenges (day, title, description, points)
select s.trip_start + v.n, v.t, v.d, 3
from public.settings s, (values
  (0, 'Groepsfoto bij aankomst', 'Een foto met de hele groep bij een bord met "Mayrhofen" erop.'),
  (1, 'Bestel in het Duits', 'Bestel iets aan de bar of in een hut zonder één woord Nederlands of Engels. Foto of filmpje als bewijs.'),
  (2, 'Op de foto met een skileraar', 'Een selfie met een echte skileraar (of een pistenbully-chauffeur).'),
  (3, 'Sneeuwengel', 'Maak een sneeuwengel naast de piste en laat er een foto van maken.'),
  (4, 'Hoogste punt', 'Selfie op het hoogste punt waar je vandaag kwam, met de hoogte op een bord erbij.'),
  (5, 'Proost in het Nederlands', 'Laat een vreemde "Proost!" in het Nederlands zeggen. Filmpje of foto als bewijs.'),
  (6, 'Gekste après-ski-outfit', 'Kom naar de après-ski in je gekste outfit. Hoe gekker, hoe beter.'),
  (7, 'Typisch Oostenrijks', 'Een groepsfoto met het meest Oostenrijkse wat je kunt vinden.')
) v(n, t, d)
where s.id = 1 and not exists (select 1 from public.daily_challenges);
