-- Laatst actief: ook acties in de app tellen mee (drankjes, foto's, likes, enz.),
-- niet alleen inloggen en paginabezoeken.
create or replace function public.admin_pin_overview()
returns table (participant_id uuid, name text, pin text, created_at timestamptz, devices int, locked_until timestamptz, last_active timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  return query
  select p.id, p.name, h.pin, h.created_at,
         (select count(*)::int from private.device_links d where d.participant_id = p.id and d.last_seen > now() - interval '7 days'),
         s.locked_until,
         nullif(greatest(
           coalesce((select max(d.last_seen) from private.device_links d where d.participant_id = p.id), '-infinity'),
           coalesce((select max(a.created_at) from public.activity a where a.participant_id = p.id), '-infinity'),
           coalesce((select max(x.created_at) from public.drinks x where x.participant_id = p.id), '-infinity'),
           coalesce((select max(x.created_at) from public.photos x where x.participant_id = p.id), '-infinity'),
           coalesce((select max(x.created_at) from public.photo_likes x where x.participant_id = p.id), '-infinity'),
           coalesce((select max(x.created_at) from public.photo_comments x where x.participant_id = p.id), '-infinity'),
           coalesce((select max(x.created_at) from public.wheel_spins x where x.spinner_id = p.id), '-infinity'),
           coalesce((select max(x.created_at) from public.feedback x where x.participant_id = p.id), '-infinity')
         ), '-infinity'::timestamptz)
  from public.participants p
  left join private.pin_handout h on h.participant_id = p.id
  left join private.participant_secrets s on s.participant_id = p.id
  order by p.slot;
end $$;
