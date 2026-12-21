-- Challengerad: user hield 31 opdrachten over (21 dec); de rest uitgezet (niet verwijderd).
update public.wheel_items set active = false where active and id not in ('010bae29-854f-4eed-8cb1-43d76c465a9c','0ead8ad3-1e9d-4397-a50e-88fd19ca615c','153da935-f90a-4765-a01d-bb652742f8e9','26294647-31c5-4970-afe3-3f1a572df2a9','659960a2-be35-41bc-aea6-1123143a7298','85e6b748-135c-4324-926e-36e07bdd5efa','8f521709-de8c-4991-8bba-62fa617d47e6','b53e23f9-74e9-4ada-aa14-5a5139e13eb5','fc53b56a-0cbb-4c0f-aff3-1032149af765','fd0517e6-daf4-4bcb-86c5-1ec13272b640','d7fae5bd-2ebf-44c0-8b88-8882b2e6c076','65da6ebf-e6c7-4465-8e9c-be9fe8e1addf','422f0abb-1e9d-46c1-8ba1-62491a330c54','f845c99b-c2cd-48bf-afcc-6313346b3e15','921b02fb-de82-4d95-a904-3611b0cb720a','8393ac03-517f-4146-a31b-57ab93cca157','490b9e0a-c3ab-4fdf-826d-f615099f1158','308ff635-958a-4ed3-9add-7e413ed1b335','6df242f6-128b-44a6-95ec-0a7097dbbeb4','1b68b725-d1f0-4ccb-82f8-2103b405442f','e452b523-a8f5-4f1c-b582-5491c2a3e2b7','c6b88a1b-fcdc-4667-8e61-dfae0af49e3f','19bf4e8b-f7fb-41f5-bbac-dfe0a840c821','2bbb3b1c-b479-4ebc-9b2d-85b76b1e4a77','008e0bf4-c604-4023-a197-f2526ab4d1cb','23fe998f-5f0f-4d87-946c-0cadaa58ce34','1a30cf3c-584b-459b-8048-e87a73047acf','967a4fc4-eadc-405d-9b9e-3e2a8177a06b','da385dee-52e5-402c-8925-823cf5dacb2e','8343a186-efdd-43c6-b77d-d7c3219b6c04','8109c014-cf0e-4b32-94d7-1502b531e69b');

-- Herhaling voorkomen schaalt mee met de grootte van het rad: de laatste helft wordt overgeslagen.
create or replace function public.spin_wheel(p_target uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); it public.wheel_items; a text; b text; v_id uuid; v_skip int;
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if not exists (select 1 from public.participants where id = coalesce(p_target, v_me) and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende deelnemer.');
  end if;
  if (select count(*) from public.wheel_spins where spinner_id = v_me and created_at > now() - interval '1 minute') >= 3 then
    return jsonb_build_object('ok', false, 'error', 'Rustig aan! Wacht even voor je opnieuw draait.');
  end if;
  select least(40, count(*) / 2) into v_skip from public.wheel_items where active;
  select * into it from public.wheel_items w
    where w.active and w.id not in (
      select s.item_id from (select item_id from public.wheel_spins order by created_at desc limit v_skip) s where s.item_id is not null)
    order by random() limit 1;
  if not found then
    select * into it from public.wheel_items where active order by random() limit 1;
  end if;
  if not found then return jsonb_build_object('ok', false, 'error', 'Het rad is nog leeg.'); end if;
  insert into public.wheel_spins(spinner_id, target_id, item_id, text) values (v_me, coalesce(p_target, v_me), it.id, it.text)
  returning id into v_id;
  select name into a from public.participants where id = v_me;
  select name into b from public.participants where id = coalesce(p_target, v_me);
  perform private.log_activity(v_me, 'rad',
    case when coalesce(p_target, v_me) = v_me then format('🎡 %s draaide aan het rad: %s', a, it.text)
         else format('🎡 %s draaide voor %s: %s', a, b, it.text) end, '/rad');
  return jsonb_build_object('ok', true, 'id', v_id, 'item_id', it.id, 'text', it.text);
end $$;
