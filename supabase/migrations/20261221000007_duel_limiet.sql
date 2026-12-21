-- Maximaal aantal keer dat iemand per dag uitgedaagd kan worden (0 = onbeperkt).
alter table public.settings add column if not exists duel_daily_limit int not null default 2
  check (duel_daily_limit between 0 and 20);
grant update (duel_daily_limit) on public.settings to authenticated;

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
    -- Telt uitdagingen van vandaag (Weense tijd); geweigerde en geannuleerde tellen niet mee.
    perform pg_advisory_xact_lock(hashtext('duel-limit-' || p_opponent::text));
    select count(*) into v_count from public.duels
      where opponent_id = p_opponent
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
