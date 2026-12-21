-- Challengerad: 100 opdrachten (user koos 13 bestaande en wilde er 100 in totaal).
update public.wheel_items set active = false where text in (
  'Trakteer de groep op een rondje shots', 'Doe je beste skileraar-imitatie',
  'Bestel je volgende drankje met een Oostenrijks accent', 'Vertel je meest gênante skimoment',
  'Maak een selfie met een sneeuwpop (of bouw er een)');

insert into public.wheel_items (text, created_at)
select t, now() + make_interval(secs => n) from (values
  ('Doe 20 squats in je skischoenen', 0),
  ('Houd 30 seconden een plank vast', 1),
  ('Doe 10 jumping jacks in je skipak', 2),
  ('Ski de volgende afdaling met je stokken achter je rug', 3),
  ('Neem de volgende lift samen met een vreemde en maak een praatje', 4),
  ('Zwaai naar iedereen die je in de volgende lift tegenkomt', 5),
  ('Roep "Servus!" tegen de liftbediende', 6),
  ('Vraag een skileraar om één tip', 7),
  ('Maak een sneeuwengel op de piste (veilig aan de kant)', 8),
  ('Gooi een sneeuwbal naar iemand naar keuze uit de groep', 9),
  ('Laat iemand een sneeuwbal in je kraag stoppen', 10),
  ('Maak een groepsfoto bij het volgende bord met een hoogte erop', 11),
  ('Doe een jodel op het terras van de hut', 12),
  ('Vertel een mop aan tafel', 13),
  ('Geef iedereen aan tafel een bijnaam voor de rest van de dag', 14),
  ('Praat 10 minuten alsof je een sportverslaggever bent', 15),
  ('Doe 5 minuten alles in slow motion', 16),
  ('Praat de volgende ronde alleen in rijm', 17),
  ('Gebruik een uur lang het woord "Wunderbar" in elke zin', 18),
  ('Spreek iedereen 30 minuten aan met "meneer" of "mevrouw"', 19),
  ('Laat de groep je profielfoto in de app kiezen', 20),
  ('Laat iemand een foto van jou maken in een supermodel-pose', 21),
  ('Maak een slow-motion video van je beste val (of nep-val)', 22),
  ('Doe je beste imitatie van iemand uit de groep, de rest raadt wie', 23),
  ('Zeg 3 dingen die je waardeert aan degene links van je', 24),
  ('Vertel iets over jezelf wat niemand in de groep weet', 25),
  ('Vertel je beste reisverhaal ooit', 26),
  ('Vertel je slechtste date ooit in 1 minuut', 27),
  ('Beantwoord 3 vragen van de groep eerlijk', 28),
  ('Laat de groep een tekst kiezen die je als status zet', 29),
  ('Stuur een selfie met skibril naar je moeder of vader', 30),
  ('Bel iemand en zing "Lang zal ze leven", ook al is diegene niet jarig', 31),
  ('Doe een TikTok-dansje in skischoenen', 32),
  ('Leer de groep een dansje en doe het samen', 33),
  ('Speel 1 minuut luchtgitaar op het volgende nummer', 34),
  ('Zing een liedje naar keuze voor de hele groep', 35),
  ('Bedenk een yell voor de groep en laat iedereen meedoen', 36),
  ('Bestel een drankje dat je nog nooit hebt gedronken', 37),
  ('Bestel je volgende drankje volledig in het Duits', 38),
  ('Probeer een Oostenrijks gerecht dat je nog niet kent', 39),
  ('Eet je volgende maaltijd met je niet-dominante hand', 40),
  ('Drink je volgende drankje met je pink omhoog', 41),
  ('Laat iemand uit de groep je volgende bestelling doen', 42),
  ('Trakteer iemand naar keuze op een warme chocolademelk', 43),
  ('Doe de afwas vanavond', 44),
  ('Dek de tafel voor het avondeten', 45),
  ('Maak morgenochtend koffie of thee voor iedereen', 46),
  ('Maak iemands bed op naar keuze', 47),
  ('Ruim de woonkamer op in 5 minuten', 48),
  ('Wees een uur lang de persoonlijke assistent van iemand naar keuze', 49),
  ('Draag de skitas van iemand anders naar de lift', 50),
  ('Draag de rest van de dag een accessoire dat de groep kiest', 51),
  ('Draag je muts binnenstebuiten tot het avondeten', 52),
  ('Doe je skibril op tijdens het avondeten', 53),
  ('Trek je jas binnenstebuiten aan tot de volgende lift', 54),
  ('Wissel je muts met iemand voor de rest van de dag', 55),
  ('Loop als een pinguïn naar de volgende lift', 56),
  ('Doe een catwalk door de hut', 57),
  ('Geef een speech van 1 minuut over waarom jij de beste skiër bent', 58),
  ('Geef een toost op de groep', 59),
  ('Proost met iemand die je nog niet kent', 60),
  ('Vraag een vreemde om een groepsfoto met jullie te maken', 61),
  ('Vraag een vreemde naar zijn of haar favoriete piste', 62),
  ('Leer een Oostenrijker een Nederlands woord', 63),
  ('Leer een nieuw Duits woord van een vreemde en gebruik het vandaag', 64),
  ('Zoek iemand met dezelfde voornaam als iemand uit de groep', 65),
  ('Ga op de foto met iemand in een opvallend skipak', 66),
  ('Maak een foto met iets dat oranje is', 67),
  ('Maak de mooiste foto van de dag, de groep beoordeelt', 68),
  ('Laat iemand anders 5 berichten in je telefoon typen (niet versturen)', 69),
  ('Geef je telefoon 10 minuten af aan de groep', 70),
  ('Geen telefoon tot het avondeten', 71),
  ('Mag de volgende 30 minuten niet "ja" of "nee" zeggen', 72),
  ('Kies iemand die het volgende rondje moet doen', 73),
  ('Kies iemand die 10 push-ups moet doen', 74),
  ('Kies 2 mensen die een duel moeten doen', 75),
  ('Draai nog een keer, maar dan voor iemand anders', 76),
  ('Draai nog een keer en doe allebei de opdrachten', 77),
  ('Ruil je opdracht met de laatste die aan het rad draaide', 78),
  ('Iedereen aan tafel moet 1 minuut stil zijn, wie praat moet trakteren', 79),
  ('Doe een armpje drukken met iemand naar keuze', 80),
  ('Doe steen-papier-schaar met iemand: verliezer trakteert', 81),
  ('Speel 1 ronde "Wie ben ik?" met de groep', 82),
  ('Bedenk een nieuwe regel voor de rest van de dag', 83),
  ('Je mag 1 boete van iemand anders kwijtschelden', 84),
  ('Joker! Je mag deze opdracht later gebruiken om een opdracht over te slaan 🃏', 85),
  ('Pech! Je moet vanavond als laatste douchen 🚿', 86)
) v(t, n)
where not exists (select 1 from public.wheel_items w where w.text = v.t);

-- Niet snel dezelfde opdracht: de laatste 40 uitkomsten van de groep worden overgeslagen.
create or replace function public.spin_wheel(p_target uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.current_participant_id(); it public.wheel_items; a text; b text; v_id uuid;
begin
  if v_me is null then raise exception 'Niet ingelogd.'; end if;
  if not exists (select 1 from public.participants where id = coalesce(p_target, v_me) and active) then
    return jsonb_build_object('ok', false, 'error', 'Onbekende deelnemer.');
  end if;
  if (select count(*) from public.wheel_spins where spinner_id = v_me and created_at > now() - interval '1 minute') >= 3 then
    return jsonb_build_object('ok', false, 'error', 'Rustig aan! Wacht even voor je opnieuw draait.');
  end if;
  select * into it from public.wheel_items w
    where w.active and w.id not in (
      select s.item_id from (select item_id from public.wheel_spins order by created_at desc limit 40) s where s.item_id is not null)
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
