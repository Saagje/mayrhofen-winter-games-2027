-- Bingo: afstrepen kan alleen met een foto als bewijs.
alter table public.bingo_marks add column if not exists photo_id uuid references public.photos(id) on delete set null;
drop function if exists public.toggle_bingo(uuid);
CREATE OR REPLACE FUNCTION public.toggle_bingo(p_item uuid, p_photo uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := public.current_participant_id();
  v_items uuid[]; v_marked boolean[]; v_line boolean := false; v_full boolean;
  v_name text; v_text text; i int;
  lines int[][] := array[
    [1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],
    [1,5,9,13],[2,6,10,14],[3,7,11,15],[4,8,12,16],
    [1,6,11,16],[4,7,10,13]];
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if not public.trip_running() and not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'Afstrepen kan pas tijdens de vakantie.');
  end if;
  select items into v_items from public.bingo_cards where participant_id = v_me;
  if v_items is null or not (p_item = any(v_items)) then
    return jsonb_build_object('ok', false, 'error', 'Dit vakje staat niet op jouw kaart.');
  end if;
  if exists (select 1 from public.bingo_marks where participant_id = v_me and item_id = p_item) then
    delete from public.bingo_marks where participant_id = v_me and item_id = p_item;
    return jsonb_build_object('ok', true, 'marked', false);
  end if;
  if p_photo is null or not exists (select 1 from public.photos where id = p_photo and participant_id = v_me) then
    return jsonb_build_object('ok', false, 'error', 'Maak eerst een foto als bewijs 📸');
  end if;
  insert into public.bingo_marks(participant_id, item_id, photo_id) values (v_me, p_item, p_photo);

  select array_agg(exists (select 1 from public.bingo_marks m where m.participant_id = v_me and m.item_id = it) order by ord)
    into v_marked from unnest(v_items) with ordinality as u(it, ord);
  for i in 1..10 loop
    if v_marked[lines[i][1]] and v_marked[lines[i][2]] and v_marked[lines[i][3]] and v_marked[lines[i][4]] then
      v_line := true;
    end if;
  end loop;
  v_full := not (false = any(v_marked));
  select name into v_name from public.participants where id = v_me;
  if v_line then
    insert into public.bingo_wins(participant_id, kind) values (v_me, 'rij') on conflict do nothing;
    if found then perform private.log_activity(v_me, 'bingo', format('🎱 BINGO! %s heeft een volle rij', v_name), '/bingo'); end if;
  end if;
  if v_full then
    insert into public.bingo_wins(participant_id, kind) values (v_me, 'kaart') on conflict do nothing;
    if found then perform private.log_activity(v_me, 'bingo', format('🎉 VOLLE KAART! %s heeft de hele bingokaart vol', v_name), '/bingo'); end if;
  end if;
  return jsonb_build_object('ok', true, 'marked', true, 'line', v_line, 'full', v_full);
end $function$;
grant execute on function public.toggle_bingo(uuid, uuid) to authenticated;

-- Drankjes: geen wachttijd meer tussen twee drankjes (op verzoek). Alleen tijd en nacht vastleggen.
create or replace function private.drink_rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_at := private.clamp_created_at(new.created_at);
  new.night := ((new.created_at at time zone 'Europe/Vienna') - interval '6 hours')::date;
  return new;
end $$;
