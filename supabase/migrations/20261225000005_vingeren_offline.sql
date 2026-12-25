-- 1. Vingeren / Vijfen
create table if not exists public.finger_games (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('vingeren','vijfen')),
  players uuid[] not null check (cardinality(players) between 2 and 30),
  out_order uuid[] not null default '{}',
  loser_id uuid not null references public.participants(id) on delete cascade,
  created_by uuid references public.participants(id) on delete set null default public.current_participant_id(),
  spin_text text,
  created_at timestamptz not null default now()
);
alter table public.finger_games enable row level security;
create policy "leden lezen" on public.finger_games for select to authenticated using ((select public.is_member()));
create policy "leden spelen" on public.finger_games for insert to authenticated
  with check ((select public.is_member()) and created_by = (select public.current_participant_id()) and loser_id = any(players));
create policy "maker of beheer verwijdert" on public.finger_games for delete to authenticated
  using (created_by = (select public.current_participant_id()) or (select public.is_admin()));
grant select, insert, delete on public.finger_games to authenticated;

-- Strafdraai aan het rad (gedeeld door duels en vingeren).
create or replace function private.penalty_spin(p_who uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare it public.wheel_items;
begin
  select * into it from public.wheel_items w where w.active
    and w.id not in (select s.item_id from (select item_id from public.wheel_spins order by created_at desc limit 10) s where s.item_id is not null)
    order by random() limit 1;
  if not found then select * into it from public.wheel_items where active order by random() limit 1; end if;
  if not found then return null; end if;
  insert into public.wheel_spins(spinner_id, target_id, item_id, text) values (p_who, p_who, it.id, it.text);
  return it.text;
end $$;

create or replace function private.finger_game_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.finger_games where created_by = new.created_by and created_at > now() - interval '20 seconds') then
    raise exception 'Even wachten, je hebt net een potje opgeslagen.';
  end if;
  if exists (select 1 from unnest(new.players) x where not exists (select 1 from public.participants p where p.id = x and p.active)) then
    raise exception 'Onbekende speler.';
  end if;
  new.spin_text := private.penalty_spin(new.loser_id);
  return new;
end $$;
drop trigger if exists finger_game_before on public.finger_games;
create trigger finger_game_before before insert on public.finger_games for each row execute function private.finger_game_before();

create or replace function private.finger_game_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select name into v_name from public.participants where id = new.loser_id;
  perform private.log_activity(new.loser_id, 'rad',
    format('%s %s verloor met %s (%s spelers) en moet draaien: %s', case new.kind when 'vingeren' then '☝️' else '🖐️' end,
      v_name, new.kind, cardinality(new.players), coalesce(new.spin_text, 'het rad is leeg')), '/vingeren');
  return new;
end $$;
drop trigger if exists finger_game_after on public.finger_games;
create trigger finger_game_after after insert on public.finger_games for each row execute function private.finger_game_after();

alter publication supabase_realtime add table public.finger_games;

-- 2. Werken zonder bereik: wat later wordt verstuurd, houdt het tijdstip van invullen.
create or replace function private.clamp_created_at(t timestamptz) returns timestamptz
language sql stable as $$
  select case when t is null or t > now() or t < now() - interval '48 hours' then now() else t end
$$;

create or replace function private.drink_rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_wait int; v_near timestamptz;
begin
  new.created_at := private.clamp_created_at(new.created_at);
  new.night := ((new.created_at at time zone 'Europe/Vienna') - interval '6 hours')::date;
  select max(created_at) into v_near from public.drinks
  where participant_id = new.participant_id and created_at > new.created_at - interval '2 minutes' and created_at < new.created_at + interval '2 minutes';
  if v_near is not null then
    v_wait := greatest(1, ceil(extract(epoch from (v_near + interval '2 minutes' - new.created_at)))::int);
    raise exception 'Rustig aan! 🍻 Je kunt over % seconden weer een drankje invullen.', v_wait;
  end if;
  return new;
end $$;

create or replace function private.fall_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_at := private.clamp_created_at(new.created_at);
  new.day := (new.created_at at time zone 'Europe/Vienna')::date;
  if exists (select 1 from public.falls where participant_id = new.participant_id
             and created_at > new.created_at - interval '30 seconds' and created_at < new.created_at + interval '30 seconds') then
    raise exception 'Deze val is net al gemeld. 😅';
  end if;
  return new;
end $$;

-- Wissen haalt ook de potjes weg.
CREATE OR REPLACE FUNCTION public.admin_clear_game_data()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  delete from public.falls where true;
  delete from public.finger_games where true;
  delete from public.fines where true;
  delete from public.wheel_spins where true;
  delete from public.live_locations where true;
  delete from public.activity where true;
  update public.settings set finale_active = false, dumb_voting = 'dicht' where id = 1;
  perform private.audit('alle_speldata_gewist', null, null, null);
end $function$
;

-- 3. Back-ups: privé-opslagmap, alleen beheerders mogen ze downloaden.
insert into storage.buckets (id, name, public) values ('backups', 'backups', false) on conflict (id) do nothing;
drop policy if exists "beheer leest back-ups" on storage.objects;
create policy "beheer leest back-ups" on storage.objects for select to authenticated
  using (bucket_id = 'backups' and (select public.is_admin()));
