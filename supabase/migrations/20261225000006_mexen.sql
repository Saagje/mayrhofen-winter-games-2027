-- Mexen: dobbelspel met 2 stenen. Laagste worp verliest en draait aan het Challenge rad.
create table if not exists public.dice_games (
  id uuid primary key default gen_random_uuid(),
  players uuid[] not null check (cardinality(players) between 2 and 30),
  max_throws int not null check (max_throws between 1 and 3),
  rolls jsonb not null default '[]',
  mexico_count int not null default 0 check (mexico_count >= 0),
  loser_id uuid not null references public.participants(id) on delete cascade,
  loser_score text,
  created_by uuid references public.participants(id) on delete set null default public.current_participant_id(),
  spin_text text,
  created_at timestamptz not null default now()
);
alter table public.dice_games enable row level security;
create policy "leden lezen" on public.dice_games for select to authenticated using ((select public.is_member()));
create policy "leden spelen" on public.dice_games for insert to authenticated
  with check ((select public.is_member()) and created_by = (select public.current_participant_id()) and loser_id = any(players));
create policy "maker of beheer verwijdert" on public.dice_games for delete to authenticated
  using (created_by = (select public.current_participant_id()) or (select public.is_admin()));
grant select, insert, delete on public.dice_games to authenticated;

create or replace function private.dice_game_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.dice_games where created_by = new.created_by and created_at > now() - interval '20 seconds') then
    raise exception 'Even wachten, je hebt net een potje opgeslagen.';
  end if;
  if exists (select 1 from unnest(new.players) x where not exists (select 1 from public.participants p where p.id = x and p.active)) then
    raise exception 'Onbekende speler.';
  end if;
  new.spin_text := private.penalty_spin(new.loser_id);
  return new;
end $$;
drop trigger if exists dice_game_before on public.dice_games;
create trigger dice_game_before before insert on public.dice_games for each row execute function private.dice_game_before();

create or replace function private.dice_game_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select name into v_name from public.participants where id = new.loser_id;
  perform private.log_activity(new.loser_id, 'rad',
    format('🎲 %s verloor met Mexen%s (%s spelers) en moet draaien: %s', v_name,
      case when new.loser_score is not null then ' met ' || new.loser_score else '' end,
      cardinality(new.players), coalesce(new.spin_text, 'het rad is leeg')), '/mexen');
  return new;
end $$;
drop trigger if exists dice_game_after on public.dice_games;
create trigger dice_game_after after insert on public.dice_games for each row execute function private.dice_game_after();

alter publication supabase_realtime add table public.dice_games;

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
  delete from public.dice_games where true;
  delete from public.fines where true;
  delete from public.wheel_spins where true;
  delete from public.live_locations where true;
  delete from public.activity where true;
  update public.settings set finale_active = false, dumb_voting = 'dicht' where id = 1;
  perform private.audit('alle_speldata_gewist', null, null, null);
end $function$;
