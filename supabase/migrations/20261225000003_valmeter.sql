-- Valmeter: tik als je bent gevallen. Puur voor de lol, telt niet voor het klassement.
create table if not exists public.falls (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade default public.current_participant_id(),
  kind text not null default 'gewoon' check (kind in ('gewoon','spectaculair','lift')),
  day date not null default public.vienna_today(),
  created_at timestamptz not null default now()
);
create index if not exists falls_day_idx on public.falls(day);
alter table public.falls enable row level security;
create policy "leden lezen" on public.falls for select to authenticated using ((select public.is_member()));
create policy "eigen val" on public.falls for insert to authenticated with check (participant_id = (select public.current_participant_id()));
create policy "eigen val weg" on public.falls for delete to authenticated using (participant_id = (select public.current_participant_id()));
grant select, insert, delete on public.falls to authenticated;

-- Maximaal 1 val per 30 seconden, en spectaculaire vallen komen in de feed.
create or replace function private.fall_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.falls where participant_id = new.participant_id and created_at > now() - interval '30 seconds') then
    raise exception 'Je bent net al gevallen. Even opkrabbelen! 😅';
  end if;
  return new;
end $$;
drop trigger if exists fall_before on public.falls;
create trigger fall_before before insert on public.falls for each row execute function private.fall_before();

create or replace function private.fall_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_n int;
begin
  select name into v_name from public.participants where id = new.participant_id;
  select count(*) into v_n from public.falls where participant_id = new.participant_id and day = new.day;
  if new.kind = 'spectaculair' then
    perform private.log_activity(new.participant_id, 'val', format('💥 %s ging spectaculair onderuit! (val %s vandaag)', v_name, v_n), '/valmeter');
  elsif v_n in (5, 10, 15, 20) then
    perform private.log_activity(new.participant_id, 'val', format('🤸 %s is vandaag al %s keer gevallen!', v_name, v_n), '/valmeter');
  end if;
  return new;
end $$;
drop trigger if exists fall_after on public.falls;
create trigger fall_after after insert on public.falls for each row execute function private.fall_after();

alter publication supabase_realtime add table public.falls;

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
  delete from public.fines where true;
  delete from public.wheel_spins where true;
  delete from public.live_locations where true;
  delete from public.activity where true;
  update public.settings set finale_active = false, dumb_voting = 'dicht' where id = 1;
  perform private.audit('alle_speldata_gewist', null, null, null);
end $function$
;
