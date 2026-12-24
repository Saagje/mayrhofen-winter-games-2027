-- Drankjesteller: Steltz erbij, en maximaal 1 drankje per 2 minuten per persoon.
alter table public.drinks drop constraint if exists drinks_kind_check;
alter table public.drinks add constraint drinks_kind_check
  check (kind in ('bier','steltz','wijn','shot','cocktail','overig'));

create or replace function private.drink_rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_last timestamptz; v_wait int;
begin
  select max(created_at) into v_last from public.drinks where participant_id = new.participant_id;
  if v_last is not null and v_last > now() - interval '2 minutes' then
    v_wait := ceil(extract(epoch from (v_last + interval '2 minutes' - now())))::int;
    raise exception 'Rustig aan! 🍻 Je kunt over % seconden weer een drankje invullen.', v_wait;
  end if;
  return new;
end $$;
drop trigger if exists drink_rate_limit on public.drinks;
create trigger drink_rate_limit before insert on public.drinks
  for each row execute function private.drink_rate_limit();
