-- Snelle route bij duels: de verliezer geeft zelf toe, dan is het duel meteen klaar.
create or replace function public.concede_duel(p_duel uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); d public.duels; w uuid; a text; b text;
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  select * into d from public.duels where id = p_duel for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'Onbekend duel.'); end if;
  if v_me not in (d.challenger_id, d.opponent_id) then
    return jsonb_build_object('ok', false, 'error', 'Alleen een duellist kan opgeven.');
  end if;
  if d.status <> 'geaccepteerd' then return jsonb_build_object('ok', false, 'error', 'Dit duel loopt niet.'); end if;
  w := case when v_me = d.challenger_id then d.opponent_id else d.challenger_id end;
  update public.duels set status = 'afgerond', winner_id = w, resolved_at = now() where id = p_duel;
  select name into a from public.participants where id = w;
  select name into b from public.participants where id = v_me;
  perform private.log_activity(w, 'duel',
    format('🏳️ %s geeft toe: %s wint het duel "%s" en pakt %s punten', b, a, d.title, d.stake), '/duels');
  return jsonb_build_object('ok', true, 'winner', w);
end $$;

revoke execute on function public.concede_duel(uuid) from public, anon;
grant execute on function public.concede_duel(uuid) to authenticated;
