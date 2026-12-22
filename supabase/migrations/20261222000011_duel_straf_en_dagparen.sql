-- Duels (keuze Faissal, 22 dec):
-- A. De verliezer van een duel draait automatisch één keer aan het challengerad; de opdracht komt in de feed.
-- 3. Elke ochtend koppelt de app iedereen aan een tegenstander en loot er een duel bij (duel van de dag).

alter table public.duels add column if not exists daily_day date;
create unique index if not exists duels_daily_unique on public.duels (daily_day, challenger_id) where daily_day is not null;

-- A. Strafdraai voor de verliezer
create or replace function private.duel_penalty_spin() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_loser uuid; it public.wheel_items; v_name text;
begin
  if new.status = 'afgerond' and old.status is distinct from 'afgerond' and new.winner_id is not null then
    v_loser := case when new.winner_id = new.challenger_id then new.opponent_id else new.challenger_id end;
    select * into it from public.wheel_items w where w.active
      and w.id not in (select s.item_id from (select item_id from public.wheel_spins order by created_at desc limit 10) s where s.item_id is not null)
      order by random() limit 1;
    if not found then select * into it from public.wheel_items where active order by random() limit 1; end if;
    if found then
      insert into public.wheel_spins(spinner_id, target_id, item_id, text) values (v_loser, v_loser, it.id, it.text);
      select name into v_name from public.participants where id = v_loser;
      perform private.log_activity(v_loser, 'rad', format('🎡 Strafdraai voor %s na het verloren duel: %s', v_name, it.text), '/rad');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists duel_penalty_spin on public.duels;
create trigger duel_penalty_spin after update on public.duels for each row execute function private.duel_penalty_spin();

-- 3. Duelparen van de dag (bij een oneven aantal zit degene met de meeste dagduels een dag over)
create or replace function private.make_daily_duels(p_day date) returns int
language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; n int; i int := 1; made int := 0; t text; lines text := '';
begin
  if exists (select 1 from public.duels where daily_day = p_day) then return 0; end if;
  select array_agg(p.id order by (select count(*) from public.duels d where d.daily_day is not null and p.id in (d.challenger_id, d.opponent_id)), random())
    into ids from public.participants p where p.active;
  n := coalesce(cardinality(ids), 0);
  if n < 2 or not exists (select 1 from public.duel_ideas where active) then return 0; end if;
  -- willekeurige paren uit de (eerlijk gesorteerde) lijst, oneven: de laatste valt af
  ids := (select array_agg(x order by random()) from unnest(ids[1:(n / 2) * 2]) x);
  while i + 1 <= cardinality(ids) loop
    select text into t from public.duel_ideas where active order by random() limit 1;
    insert into public.duels(challenger_id, opponent_id, title, stake, status, daily_day)
    values (ids[i], ids[i + 1], t, 5, 'geaccepteerd', p_day);
    lines := lines || format(E'\n%s vs %s: %s',
      (select name from public.participants where id = ids[i]), (select name from public.participants where id = ids[i + 1]), t);
    made := made + 1;
    i := i + 2;
  end loop;
  perform private.log_activity(null, 'duel', '⚔️ De duels van vandaag zijn geloot!' || lines, '/duels');
  return made;
end $$;

create or replace function public.admin_make_daily_duels(p_day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'Alleen de beheerder.'); end if;
  if exists (select 1 from public.duels where daily_day = p_day) then
    return jsonb_build_object('ok', false, 'error', 'De duels van die dag zijn al geloot.');
  end if;
  n := private.make_daily_duels(p_day);
  return jsonb_build_object('ok', true, 'made', n);
end $$;
revoke execute on function public.admin_make_daily_duels(date) from public, anon;
grant execute on function public.admin_make_daily_duels(date) to authenticated;

-- Dagduels tellen niet mee voor de limiet van 2 uitdagingen per dag.
create or replace function public.create_duel(p_opponent uuid, p_title text, p_stake integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); v_id uuid; a text; b text; v_limit int; v_count int;
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if p_opponent = v_me then return jsonb_build_object('ok', false, 'error', 'Je kunt jezelf niet uitdagen.'); end if;
  if not exists (select 1 from public.participants where id = p_opponent and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende tegenstander.');
  end if;
  select duel_daily_limit into v_limit from public.settings where id = 1;
  select name into b from public.participants where id = p_opponent;
  if coalesce(v_limit, 0) > 0 then
    perform pg_advisory_xact_lock(hashtext('duel-limit-' || p_opponent::text));
    select count(*) into v_count from public.duels
      where opponent_id = p_opponent and daily_day is null
        and (created_at at time zone 'Europe/Vienna')::date = public.vienna_today()
        and status not in ('geweigerd', 'geannuleerd');
    if v_count >= v_limit then
      return jsonb_build_object('ok', false, 'error',
        format('%s is vandaag al %s keer uitgedaagd. Probeer het morgen weer!', b, v_count));
    end if;
  end if;
  insert into public.duels(challenger_id, opponent_id, title, stake) values (v_me, p_opponent, trim(p_title), p_stake)
  returning id into v_id;
  select name into a from public.participants where id = v_me;
  perform private.log_activity(v_me, 'duel', format('⚔️ %s daagt %s uit: %s (%s pt)', a, b, trim(p_title), p_stake), '/duels');
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Ochtendjob: ook de dagduels loten (tijdens de vakantie, niet op de vertrekdag).
create or replace function private.morning_job() returns void
language plpgsql security definer set search_path = '' as $$
declare s public.settings; t date := public.vienna_today();
begin
  select * into s from public.settings where id = 1;
  if t >= s.trip_start and t < s.trip_end then
    if exists (select 1 from public.morning_questions where active) then
      perform private.log_activity(null, 'ochtend',
        format('Goedemorgen! Voorspel tot %s uur wie het vandaag wordt.', to_char(s.morning_deadline, 'HH24:MI')), '/ochtend');
    end if;
    perform private.make_daily_duels(t);
  end if;
end $$;
