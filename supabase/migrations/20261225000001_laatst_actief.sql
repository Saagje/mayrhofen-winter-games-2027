-- "Laatst actief" in plaats van het aantal ingelogde apparaten.
-- Bij elk paginabezoek wordt de laatste activiteit van dit toestel bijgewerkt (hooguit 1× per minuut).
create or replace function public.log_page_view(p_page text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id();
begin
  if v_me is null then return; end if;
  update private.device_links set last_seen = now()
  where auth_uid = auth.uid() and last_seen < now() - interval '1 minute';
  if p_page is null or char_length(p_page) > 60 then return; end if;
  insert into public.page_views(day, page, participant_id) values (public.vienna_today(), p_page, v_me)
  on conflict (day, page, participant_id) do update set n = public.page_views.n + 1;
end $$;

drop function if exists public.admin_pin_overview();
create function public.admin_pin_overview()
returns table (participant_id uuid, name text, pin text, created_at timestamptz, devices int, locked_until timestamptz, last_active timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  return query
  select p.id, p.name, h.pin, h.created_at,
         (select count(*)::int from private.device_links d where d.participant_id = p.id and d.last_seen > now() - interval '7 days'),
         s.locked_until,
         (select max(d.last_seen) from private.device_links d where d.participant_id = p.id)
  from public.participants p
  left join private.pin_handout h on h.participant_id = p.id
  left join private.participant_secrets s on s.participant_id = p.id
  order by p.slot;
end $$;
grant execute on function public.admin_pin_overview() to authenticated;
