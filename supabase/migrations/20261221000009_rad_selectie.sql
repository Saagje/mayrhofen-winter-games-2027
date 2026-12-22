-- Challengerad: user hield 31 opdrachten over (21 dec); de rest uitgezet (niet verwijderd).
update public.wheel_items set active = false where active and text not in (
  'Je bent vrijgesteld! 🍀',
  'Doe een dansje bij de après-ski',
  'Vraag een vreemde om een high five',
  'Ga op de foto met de lelijkste muts die je kunt vinden',
  'Geef iemand een compliment in het Duits',
  'Ruil je jas 1 uur met iemand anders',
  'Kies iemand die een shot moet nemen',
  'Proost met iedereen aan tafel',
  'Doe 10 push-ups in de sneeuw',
  'Laat de groep je volgende drankje kiezen',
  'Doe 20 squats in je skischoenen',
  'Houd 30 seconden een plank vast',
  'Doe 10 jumping jacks in je skipak',
  'Ski de volgende afdaling met je stokken achter je rug',
  'Neem de volgende lift samen met een vreemde en maak een praatje',
  'Zwaai naar iedereen die je in de volgende lift tegenkomt',
  'Maak een sneeuwengel op de piste (veilig aan de kant)',
  'Doe een jodel op het terras van de hut',
  'Vertel een mop aan tafel',
  'Geef iedereen aan tafel een bijnaam voor de rest van de dag',
  'Gebruik een uur lang het woord "Wunderbar" in elke zin',
  'Laat de groep je profielfoto in de app kiezen',
  'Laat iemand een foto van jou maken in een supermodel-pose',
  'Doe je beste imitatie van iemand uit de groep, de rest raadt wie',
  'Bestel je volgende drankje volledig in het Duits',
  'Geef een toost op de groep',
  'Mag de volgende 30 minuten niet "ja" of "nee" zeggen',
  'Kies iemand die 10 push-ups moet doen',
  'Kies 2 mensen die een duel moeten doen',
  'Speel 1 ronde "Wie ben ik?" met de groep',
  'Joker! Je mag deze opdracht later gebruiken om een opdracht over te slaan 🃏');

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
