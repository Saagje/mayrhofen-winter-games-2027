create or replace function private.drink_rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_wait int; v_near timestamptz;
begin
  new.created_at := private.clamp_created_at(new.created_at);
  new.night := ((new.created_at at time zone 'Europe/Vienna') - interval '6 hours')::date;
  select max(created_at) into v_near from public.drinks
  where participant_id = new.participant_id and created_at > new.created_at - interval '30 seconds' and created_at < new.created_at + interval '30 seconds';
  if v_near is not null then
    v_wait := greatest(1, ceil(extract(epoch from (v_near + interval '30 seconds' - new.created_at)))::int);
    raise exception 'Rustig aan! 🍻 Je kunt over % seconden weer een drankje invullen.', v_wait;
  end if;
  return new;
end $$;
