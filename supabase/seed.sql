-- =====================================================================
-- Startgegevens: 18 deelnemers, stemcategorieën en voorspellingsvragen.
-- Draai dit NA de migratie. Onderaan verschijnt een lijst met de
-- (willekeurige) pincodes. Deelnemer 1 is de beheerder.
-- De namen zijn fictief: pas ze daarna aan in de app (Beheer → Deelnemers).
-- =====================================================================

insert into public.participants (slot, name, is_admin) values
  (1, 'Daan', true), (2, 'Sanne', false), (3, 'Thijs', false), (4, 'Lotte', false),
  (5, 'Bram', false), (6, 'Fleur', false), (7, 'Joris', false), (8, 'Iris', false),
  (9, 'Ruben', false), (10, 'Noor', false), (11, 'Sem', false), (12, 'Eva', false),
  (13, 'Milan', false), (14, 'Julia', false), (15, 'Lars', false), (16, 'Anouk', false),
  (17, 'Thomas', false), (18, 'Femke', false)
on conflict (slot) do nothing;

-- Willekeurige 4-cijferige pincodes; zichtbaar voor de beheerder via Beheer → Pincodes.
with pins as (
  select id, lpad((floor(random() * 10000))::int::text, 4, '0') as pin from public.participants
)
, ins as (
  insert into private.participant_secrets (participant_id, pin_hash)
  select id, extensions.crypt(pin, extensions.gen_salt('bf', 8)) from pins
  on conflict (participant_id) do nothing
  returning participant_id
)
insert into private.pin_handout (participant_id, pin)
select p.id, p.pin from pins p join ins on ins.participant_id = p.id
on conflict (participant_id) do nothing;

insert into public.vote_categories (slug, name, emoji, description, sort) values
  ('pistenkoning', 'Pistenkoning(in)', '👑', 'Wie heerste vandaag op de piste?', 1),
  ('apres', 'Après-skikoning(in)', '🍻', 'De ster van de après-ski.', 2),
  ('clown', 'Clown van de dag', '🤡', 'Wie zorgde voor de meeste lachbuien?', 3),
  ('pechvogel', 'Pechvogel van de dag', '🍀', 'Alles zat tegen…', 4),
  ('schildpad', 'Schildpad van de dag', '🐢', 'Rustig aan is ook een tempo.', 5),
  ('outfit', 'Beste ski-outfit', '🕶️', 'Wie zag er het beste (of opvallendst) uit?', 6),
  ('vooruitgang', 'Grootste vooruitgang', '📈', 'Wie is het meest gegroeid?', 7),
  ('navigator', 'Slechtste navigator', '🧭', 'Wie stuurde de groep de verkeerde kant op?', 8),
  ('held', 'Held van de dag', '🦸', 'Wie hielp de groep uit de brand?', 9),
  ('uitspraak', 'Uitspraak van de dag', '💬', 'Wie deed de beste uitspraak?', 10),
  ('mvp', 'MVP van de dag', '⭐', 'De meest waardevolle deelnemer van vandaag.', 11)
on conflict (slug) do nothing;

insert into public.prediction_questions (question, sort, deadline)
select q, n, '2027-01-09 08:00:00 Europe/Vienna'::timestamptz from (values
  ('Wie wordt de pistenkoning(in)?', 1),
  ('Wie wordt de après-skikoning(in)?', 2),
  ('Wie verdwaalt als eerste?', 3),
  ('Wie maakt de meeste skikilometers?', 4),
  ('Wie wordt de grootste pechvogel?', 5),
  ('Wie wordt de clown van de vakantie?', 6),
  ('Wie wordt de MVP van de vakantie?', 7)
) v(q, n)
where not exists (select 1 from public.prediction_questions);

-- Overzicht van de pincodes om uit te delen.
select p.slot as nr, p.name as naam, h.pin as pincode, p.is_admin as beheerder
from public.participants p join private.pin_handout h on h.participant_id = p.id
order by p.slot;
