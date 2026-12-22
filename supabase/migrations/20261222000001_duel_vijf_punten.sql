-- Duels gaan voortaan altijd om 5 punten (wens Faissal, 22 dec). Lopende duels houden hun inzet.
alter table public.duels alter column stake set default 5;
create or replace function private.duel_fixed_stake() returns trigger language plpgsql set search_path = '' as $$
begin
  new.stake := 5;
  return new;
end $$;
drop trigger if exists duel_fixed_stake on public.duels;
create trigger duel_fixed_stake before insert on public.duels for each row execute function private.duel_fixed_stake();
