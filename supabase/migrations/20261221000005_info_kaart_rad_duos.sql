-- =====================================================================
-- Reisinfo, kaart (locatie delen + favoriete plekken), challengerad,
-- duo-opdrachten en GPX-import.
-- =====================================================================

alter table public.ski_stats drop constraint if exists ski_stats_source_check;
alter table public.ski_stats add constraint ski_stats_source_check
  check (source in ('handmatig','slopes','skiline','gpx','overig'));

-- ======================= Reisinfo ====================================
create table public.trip_info (
  id uuid primary key default gen_random_uuid(),
  emoji text not null default 'ℹ️',
  title text not null check (char_length(title) between 2 and 80),
  body text check (char_length(body) <= 2000),
  link text check (link is null or link ~ '^(https?://|tel:|mailto:)'),
  sort int not null default 0,
  updated_at timestamptz not null default now()
);

-- ======================= Kaart =======================================
create table public.live_locations (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy int,
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create or replace function public.share_location(p_lat double precision, p_lng double precision, p_accuracy int, p_minutes int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id();
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  insert into public.live_locations(participant_id, lat, lng, accuracy, updated_at, expires_at)
  values (v_me, p_lat, p_lng, p_accuracy, now(), now() + make_interval(mins => least(greatest(p_minutes, 5), 480)))
  on conflict (participant_id) do update set lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy,
    updated_at = now(), expires_at = greatest(public.live_locations.expires_at, excluded.expires_at);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.stop_location() returns void
language sql security definer set search_path = '' as $$
  delete from public.live_locations where participant_id = public.current_participant_id()
$$;

create table public.map_spots (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'overig' check (kind in ('hut','piste','bar','verzamelpunt','overig')),
  name text not null check (char_length(name) between 2 and 80),
  note text check (char_length(note) <= 300),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  added_by uuid not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.spot_likes (
  spot_id uuid not null references public.map_spots(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  primary key (spot_id, participant_id)
);

-- ======================= Challengerad ================================
create table public.wheel_items (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 2 and 120),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.wheel_spins (
  id uuid primary key default gen_random_uuid(),
  spinner_id uuid not null references public.participants(id) on delete cascade,
  target_id uuid not null references public.participants(id) on delete cascade,
  item_id uuid references public.wheel_items(id) on delete set null,
  text text not null,
  created_at timestamptz not null default now()
);

-- De server kiest de uitkomst (geen valsspelen via de browser).
create or replace function public.spin_wheel(p_target uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); it public.wheel_items; a text; b text; v_id uuid;
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if not exists (select 1 from public.participants where id = coalesce(p_target, v_me) and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende deelnemer.');
  end if;
  if (select count(*) from public.wheel_spins where spinner_id = v_me and created_at > now() - interval '1 minute') >= 3 then
    return jsonb_build_object('ok', false, 'error', 'Rustig aan! Wacht even voor je opnieuw draait.');
  end if;
  select * into it from public.wheel_items where active order by random() limit 1;
  if not found then return jsonb_build_object('ok', false, 'error', 'Het rad is nog leeg.'); end if;
  insert into public.wheel_spins(spinner_id, target_id, item_id, text) values (v_me, coalesce(p_target, v_me), it.id, it.text)
  returning id into v_id;
  select name into a from public.participants where id = v_me;
  select name into b from public.participants where id = coalesce(p_target, v_me);
  perform private.log_activity(v_me, 'rad',
    case when coalesce(p_target, v_me) = v_me then format('🎡 %s draaide aan het rad: %s', a, it.text)
         else format('🎡 %s draaide voor %s: %s', a, b, it.text) end, '/rad');
  return jsonb_build_object('ok', true, 'id', v_id, 'item_id', it.id, 'text', it.text);
end $$;

-- ======================= Duo-opdrachten ==============================
create table public.duo_tasks (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 3 and 200),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.duo_pairs (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  a_id uuid not null references public.participants(id) on delete cascade,
  b_id uuid not null references public.participants(id) on delete cascade,
  c_id uuid references public.participants(id) on delete cascade,
  task text not null,
  points int not null default 2 check (points between 0 and 20),
  status text not null default 'open' check (status in ('open','ingediend','goedgekeurd','afgekeurd')),
  photo_id uuid references public.photos(id) on delete set null,
  note text check (char_length(note) <= 300),
  submitted_at timestamptz,
  created_at timestamptz not null default now()
);
create index duo_pairs_day_idx on public.duo_pairs(day);

-- Maakt willekeurige duo's (bij een oneven aantal één trio) met elk een eigen opdracht.
create or replace function private.make_duos(p_day date) returns int
language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; n int; i int := 1; made int := 0; t text;
begin
  if exists (select 1 from public.duo_pairs where day = p_day) then return 0; end if;
  select array_agg(id order by random()) into ids from public.participants where active;
  n := coalesce(cardinality(ids), 0);
  if n < 2 or not exists (select 1 from public.duo_tasks where active) then return 0; end if;
  while i + 1 <= n loop
    select text into t from public.duo_tasks where active order by random() limit 1;
    insert into public.duo_pairs(day, a_id, b_id, c_id, task)
    values (p_day, ids[i], ids[i + 1], case when n - (i + 1) = 1 then ids[n] else null end, t);
    made := made + 1;
    i := i + 2;
    if n - i = 0 then exit; end if;
  end loop;
  perform private.log_activity(null, 'duo', '👯 De duo''s van vandaag zijn bekend! Bekijk met wie je een opdracht doet.', '/duos');
  return made;
end $$;

create or replace function public.admin_make_duos(p_day date, p_replace boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare made int;
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  if p_replace then
    if exists (select 1 from public.duo_pairs where day = p_day and status <> 'open') then
      return jsonb_build_object('ok', false, 'error', 'Er zijn al duo''s die iets hebben ingeleverd; die kun je niet opnieuw indelen.');
    end if;
    delete from public.duo_pairs where day = p_day;
  end if;
  made := private.make_duos(p_day);
  return jsonb_build_object('ok', true, 'made', made);
end $$;

create or replace function public.submit_duo(p_pair uuid, p_photo uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); d public.duo_pairs; a text; b text;
begin
  select * into d from public.duo_pairs where id = p_pair for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'Onbekend duo.'); end if;
  if v_me not in (d.a_id, d.b_id) and v_me is distinct from d.c_id then
    return jsonb_build_object('ok', false, 'error', 'Je zit niet in dit duo.');
  end if;
  if d.status = 'goedgekeurd' then return jsonb_build_object('ok', false, 'error', 'Al goedgekeurd.'); end if;
  if p_photo is not null and not exists (select 1 from public.photos where id = p_photo and participant_id = v_me) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende foto.');
  end if;
  update public.duo_pairs set status = 'ingediend', photo_id = coalesce(p_photo, photo_id),
    note = nullif(trim(coalesce(p_note, '')), ''), submitted_at = now() where id = p_pair;
  select name into a from public.participants where id = d.a_id;
  select name into b from public.participants where id = d.b_id;
  perform private.log_activity(v_me, 'duo_in', format('👯 %s & %s leverden hun duo-opdracht in', a, b), '/duos');
  return jsonb_build_object('ok', true);
end $$;

-- ======================= Ochtendjob uitbreiden =======================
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
  if t between s.trip_start and s.trip_end then
    perform private.make_duos(t);
  end if;
end $$;

-- Pushmeldingen: ook voor het rad en de duo's.
drop trigger if exists activity_push on public.activity;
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
      when 'rad' then '🎡 Challengerad'
      when 'duo' then '👯 Duo-opdracht'
      else 'Winter Games' end,
    new.message, new.link, new.participant_id);
  return new;
end $$;
create trigger activity_push after insert on public.activity for each row
  when (new.kind in ('stemronde','uitslag','mededeling','ochtend','opdracht','duel','boete','bingo','dom','rad','duo'))
  execute function private.activity_push();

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
  where d.status = 'afgerond' and d.winner_id is not null
  union all
  select m.pid, 'duos', dp.points, dp.day, format('👯 Duo-opdracht: %s', dp.task)
  from public.duo_pairs dp
  cross join lateral (values (dp.a_id), (dp.b_id), (dp.c_id)) m(pid)
  where dp.status = 'goedgekeurd' and m.pid is not null and dp.points > 0;

-- ======================= RLS en rechten ==============================
alter table public.trip_info enable row level security;
alter table public.live_locations enable row level security;
alter table public.map_spots enable row level security;
alter table public.spot_likes enable row level security;
alter table public.wheel_items enable row level security;
alter table public.wheel_spins enable row level security;
alter table public.duo_tasks enable row level security;
alter table public.duo_pairs enable row level security;

create policy "leden lezen" on public.trip_info for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.trip_info for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Locaties alleen zichtbaar zolang het delen actief is.
create policy "leden lezen actief" on public.live_locations for select to authenticated
  using ((select public.is_member()) and expires_at > now());

create policy "leden lezen" on public.map_spots for select to authenticated using ((select public.is_member()));
create policy "leden voegen toe" on public.map_spots for insert to authenticated with check (added_by = (select public.current_participant_id()));
create policy "eigen of beheer wijzigt" on public.map_spots for update to authenticated
  using (added_by = (select public.current_participant_id()) or (select public.is_admin()))
  with check (added_by = (select public.current_participant_id()) or (select public.is_admin()));
create policy "eigen of beheer verwijdert" on public.map_spots for delete to authenticated
  using (added_by = (select public.current_participant_id()) or (select public.is_admin()));
create policy "leden lezen" on public.spot_likes for select to authenticated using ((select public.is_member()));
create policy "eigen like" on public.spot_likes for insert to authenticated with check (participant_id = (select public.current_participant_id()));
create policy "eigen like weg" on public.spot_likes for delete to authenticated using (participant_id = (select public.current_participant_id()));

create policy "leden lezen" on public.wheel_items for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.wheel_items for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "leden lezen" on public.wheel_spins for select to authenticated using ((select public.is_member()));
create policy "beheer verwijdert" on public.wheel_spins for delete to authenticated using ((select public.is_admin()));

create policy "leden lezen" on public.duo_tasks for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.duo_tasks for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "leden lezen" on public.duo_pairs for select to authenticated using ((select public.is_member()));
create policy "beheer beoordeelt" on public.duo_pairs for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "beheer verwijdert" on public.duo_pairs for delete to authenticated using ((select public.is_admin()));

create trigger audit after insert or update or delete on public.trip_info for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.wheel_items for each row execute function private.audit_trigger();
create trigger audit after insert or update or delete on public.duo_tasks for each row execute function private.audit_trigger();
create trigger audit after update or delete on public.duo_pairs for each row execute function private.audit_trigger();
create trigger audit after delete on public.map_spots for each row execute function private.audit_trigger();

grant select, insert, update, delete on public.trip_info, public.live_locations, public.map_spots, public.spot_likes,
  public.wheel_items, public.wheel_spins, public.duo_tasks, public.duo_pairs to authenticated;
revoke all on public.trip_info, public.live_locations, public.map_spots, public.spot_likes,
  public.wheel_items, public.wheel_spins, public.duo_tasks, public.duo_pairs from anon;

revoke execute on function public.share_location(double precision, double precision, int, int), public.stop_location(),
  public.spin_wheel(uuid), public.admin_make_duos(date, boolean), public.submit_duo(uuid, uuid, text) from public, anon;
grant execute on function public.share_location(double precision, double precision, int, int), public.stop_location(),
  public.spin_wheel(uuid), public.admin_make_duos(date, boolean), public.submit_duo(uuid, uuid, text) to authenticated;

alter publication supabase_realtime add table
  public.trip_info, public.live_locations, public.map_spots, public.spot_likes, public.wheel_items, public.wheel_spins,
  public.duo_tasks, public.duo_pairs;

-- ======================= Wissen =====================================
create or replace function public.admin_clear_game_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  delete from public.challenge_submissions where true;
  delete from public.duo_pairs where true;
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
  delete from public.wheel_spins where true;
  delete from public.live_locations where true;
  delete from public.activity where true;
  update public.settings set finale_active = false, dumb_voting = 'dicht' where id = 1;
  perform private.audit('alle_speldata_gewist', null, null, null);
end $$;

-- ======================= Startinhoud ================================
insert into public.trip_info (emoji, title, body, link, sort)
select e, t, b, l, s from (values
  ('🏠', 'Ons verblijf', 'Adres, check-in/check-out en wifi-wachtwoord: vul dit in via Beheer → Reisinfo.', null, 1),
  ('🎿', 'Skipas', 'Ski-gebied Mayrhofen (Penken, Ahorn, Horberg, Rastkogel). Met de Zillertal Superskipass kun je in het hele dal skiën, inclusief de Hintertuxer Gletscher.', 'https://www.mayrhofner-bergbahnen.com', 2),
  ('🚡', 'Liften', 'Penkenbahn en Ahornbahn vertrekken vanuit het centrum van Mayrhofen. Live status van liften en pistes vind je onder Pistes.', null, 3),
  ('🆘', 'Noodnummers', 'Europees alarmnummer: 112 · Bergredding Oostenrijk: 140 · Ambulance: 144 · Politie: 133. Zet het nummer van het verblijf en elkaar in je telefoon.', 'tel:112', 4),
  ('🏥', 'Dokter en apotheek', 'In Mayrhofen zitten huisartsen met ervaring in skiblessures. Neem je EHIC-pas (blauwe zorgpas) en reisverzekering mee.', null, 5),
  ('🚌', 'Skibus', 'De Zillertal-skibus is gratis met een geldige skipas.', null, 6)
) v(e, t, b, l, s)
where not exists (select 1 from public.trip_info);

insert into public.wheel_items (text)
select t from (values
  ('Trakteer de groep op een rondje shots'), ('Zing het refrein van een après-ski-hit'), ('Doe 10 push-ups in de sneeuw'),
  ('Vraag een vreemde om een high five'), ('Spreek de rest van het uur alleen Duits'), ('Ga op de foto met de lelijkste muts die je kunt vinden'),
  ('Doe je beste skileraar-imitatie'), ('Bestel je volgende drankje met een Oostenrijks accent'), ('Draag je skibril de rest van de avond'),
  ('Geef iemand een compliment in het Duits'), ('Laat de groep je volgende drankje kiezen'), ('Doe een dansje bij de après-ski'),
  ('Vertel je meest gênante skimoment'), ('Ruil je jas 1 uur met iemand anders'), ('Je bent vrijgesteld! 🍀'),
  ('Kies iemand die een shot moet nemen'), ('Maak een selfie met een sneeuwpop (of bouw er een)'), ('Proost met iedereen aan tafel')
) v(t)
where not exists (select 1 from public.wheel_items);

insert into public.duo_tasks (text)
select t from (values
  ('Maak samen een duo-selfie op een top boven de 2000 meter'),
  ('Ski samen een hele afdaling hand in hand (of zo dicht mogelijk bij elkaar)'),
  ('Bestel samen in een hut iets wat je nog nooit gegeten hebt'),
  ('Maak een synchroon-ski-filmpje'),
  ('Ga samen op de foto met een Oostenrijker in klederdracht (of iemand met een gekke muts)'),
  ('Bouw samen een sneeuwpop van minstens 50 cm'),
  ('Verzin samen een groepslied en zing het vanavond'),
  ('Maak een foto waarop jullie samen springen'),
  ('Doe samen de Gerent of een andere rode piste zonder te stoppen'),
  ('Kies samen de outfit van een ander voor de après-ski')
) v(t)
where not exists (select 1 from public.duo_tasks);
