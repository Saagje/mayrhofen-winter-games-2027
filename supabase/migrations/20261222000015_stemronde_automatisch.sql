-- Stemronde gaat elke avond vanzelf open en wordt vanzelf bekendgemaakt.
alter table public.settings
  add column if not exists vote_auto boolean not null default true,
  add column if not exists vote_open_time time not null default '17:00',
  add column if not exists vote_close_time time not null default '20:30';

alter table public.vote_rounds add column if not exists auto boolean not null default false;

-- Wisselmedailles: deze categorieën zitten altijd in de automatische ronde.
create or replace function private.medal_slugs() returns text[]
language sql immutable as $$ select array['mvp','pechvogel','clown'] $$;

create or replace function private.vote_auto_job() returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.settings;
  t date := public.vienna_today();
  nowt time := (now() at time zone 'Europe/Vienna')::time;
  r public.vote_rounds;
  v_id uuid;
  n int;
begin
  select * into s from public.settings where id = 1;
  if not found or not s.vote_auto then return; end if;
  if t < s.trip_start or t >= s.trip_end then return; end if;

  -- Openen: tussen openingstijd en sluittijd, als er vandaag nog geen ronde is.
  if nowt >= s.vote_open_time and nowt < s.vote_close_time
     and not exists (select 1 from public.vote_rounds where day = t) then
    n := (t - s.trip_start) + 1;
    insert into public.vote_rounds(day, title, status, opened_at, auto)
    values (t, format('Stemronde dag %s', n), 'open', now(), true)
    returning id into v_id;
    -- Medaillecategorieën altijd, plus 2 die het minst gebruikt zijn.
    insert into public.vote_round_categories(round_id, category_id)
    select v_id, c.id from public.vote_categories c
    where c.active and c.slug = any(private.medal_slugs());
    insert into public.vote_round_categories(round_id, category_id)
    select v_id, c.id from public.vote_categories c
    where c.active and not (c.slug = any(private.medal_slugs()))
    order by (select count(*) from public.vote_round_categories x where x.category_id = c.id), random()
    limit 2;
    perform private.log_activity(null, 'stemronde',
      format('🗳️ Stemronde dag %s is open! Stem vóór %s.', n, to_char(s.vote_close_time, 'HH24:MI')), '/stemmen');
  end if;

  -- Sluiten en bekendmaken: na de sluittijd.
  if nowt >= s.vote_close_time then
    for r in select * from public.vote_rounds where day = t and auto and status in ('open','gesloten') loop
      perform private.publish_round(r.id);
    end loop;
  end if;
end $$;

-- Sluiten (als nodig) en uitslag bekendmaken.
create or replace function private.publish_round(p_round uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.vote_rounds;
begin
  select * into r from public.vote_rounds where id = p_round for update;
  if not found or r.status not in ('open','gesloten') then return; end if;
  if r.status = 'open' then
    perform private.compute_round_results(p_round);
    update public.vote_rounds set closed_at = now() where id = p_round;
  end if;
  update public.vote_rounds set status = 'gepubliceerd', published_at = now() where id = p_round;
  perform private.log_activity(null, 'uitslag', format('De uitslag van “%s” is bekend! 🏆', r.title), '/stemmen?ronde=' || p_round);
end $$;

-- Finale gestart? Dan eerst de lopende rondes afronden, zodat de finale klopt.
create or replace function private.finale_publish_rounds() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.finale_active and not coalesce(old.finale_active, false) then
    for r in select id from public.vote_rounds where status in ('open','gesloten') loop
      perform private.publish_round(r.id);
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists finale_publish_rounds on public.settings;
create trigger finale_publish_rounds after update of finale_active on public.settings
  for each row execute function private.finale_publish_rounds();

-- Elke 5 minuten kijken.
do $$ begin
  perform cron.unschedule('mwg-stemronde') where exists (select 1 from cron.job where jobname = 'mwg-stemronde');
  perform cron.schedule('mwg-stemronde', '*/5 * * * *', 'select private.vote_auto_job()');
end $$;
