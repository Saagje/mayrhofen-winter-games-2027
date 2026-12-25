-- Valmeter: je kunt ook een val van iemand anders invullen.
alter table public.falls add column if not exists reported_by uuid references public.participants(id) on delete set null default public.current_participant_id();
update public.falls set reported_by = participant_id where reported_by is null;

drop policy if exists "eigen val" on public.falls;
drop policy if exists "eigen val weg" on public.falls;
create policy "val melden" on public.falls for insert to authenticated
  with check ((select public.is_member()) and reported_by = (select public.current_participant_id())
              and exists (select 1 from public.participants p where p.id = participant_id and p.active));
create policy "val weghalen" on public.falls for delete to authenticated
  using (reported_by = (select public.current_participant_id()) or participant_id = (select public.current_participant_id()) or (select public.is_admin()));

-- 30 seconden per gevallen persoon, zodat twee mensen niet dezelfde val dubbel melden.
create or replace function private.fall_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.falls where participant_id = new.participant_id and created_at > now() - interval '30 seconds') then
    raise exception 'Deze val is net al gemeld. 😅';
  end if;
  return new;
end $$;

create or replace function private.fall_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_by text; v_n int;
begin
  select name into v_name from public.participants where id = new.participant_id;
  select name into v_by from public.participants where id = new.reported_by;
  select count(*) into v_n from public.falls where participant_id = new.participant_id and day = new.day;
  if new.kind = 'spectaculair' then
    perform private.log_activity(new.reported_by, 'val', format('💥 %s ging spectaculair onderuit! (val %s vandaag%s)', v_name, v_n,
      case when new.reported_by is distinct from new.participant_id then ', gezien door ' || v_by else '' end), '/valmeter');
  elsif v_n in (5, 10, 15, 20) then
    perform private.log_activity(new.participant_id, 'val', format('🤸 %s is vandaag al %s keer gevallen!', v_name, v_n), '/valmeter');
  end if;
  return new;
end $$;
