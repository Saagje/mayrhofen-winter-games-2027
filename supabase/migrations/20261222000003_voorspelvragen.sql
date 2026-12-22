-- Voorspellingen: de 14 vragen die Faissal koos (22 dec) vervangen de standaardvragen.
delete from public.prediction_questions;
insert into public.prediction_questions (question, sort, deadline) values
  ('Wie wint de Winter Games?', 1, '2027-01-09 08:00:00+01'),
  ('Wie wordt laatste?', 2, '2027-01-09 08:00:00+01'),
  ('Wie valt als eerste?', 3, '2027-01-09 08:00:00+01'),
  ('Wie valt het vaakst?', 4, '2027-01-09 08:00:00+01'),
  ('Wie haalt de hoogste topsnelheid?', 5, '2027-01-09 08:00:00+01'),
  ('Wie verslaapt zich als eerste?', 6, '2027-01-09 08:00:00+01'),
  ('Wie raakt als eerste iets kwijt?', 7, '2027-01-09 08:00:00+01'),
  ('Wie wint de meeste duels?', 8, '2027-01-09 08:00:00+01'),
  ('Wie heeft als eerste bingo?', 9, '2027-01-09 08:00:00+01'),
  ('Wie komt het vaakst op de domme-dingenlijst?', 10, '2027-01-09 08:00:00+01'),
  ('Wie doet de Quote van de Piste?', 11, '2027-01-09 08:00:00+01'),
  ('Wie slaat als eerste een skidag over?', 12, '2027-01-09 08:00:00+01'),
  ('Wie gaat het vaakst als laatste naar bed?', 13, '2027-01-09 08:00:00+01'),
  ('Wie klaagt het meest over spierpijn?', 14, '2027-01-09 08:00:00+01');
