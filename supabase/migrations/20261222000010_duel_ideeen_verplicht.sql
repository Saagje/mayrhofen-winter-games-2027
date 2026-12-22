-- Duels: de titel komt altijd uit de ideeënlijst via "Verras me" (wens Faissal, 22 dec).
create table if not exists public.duel_ideas (
  id uuid primary key default gen_random_uuid(),
  text text not null unique check (char_length(text) between 3 and 150),
  category text not null,
  sort int not null default 0,
  active boolean not null default true
);
alter table public.duel_ideas enable row level security;
create policy "leden lezen" on public.duel_ideas for select to authenticated using ((select public.is_member()));
create policy "beheer beheert" on public.duel_ideas for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
grant select, insert, update, delete on public.duel_ideas to authenticated;
revoke all on public.duel_ideas from anon;

insert into public.duel_ideas (category, text, sort) values
  ('⛷️ Piste', 'Wie maakt de mooiste carvebocht (de groep beoordeelt)', 0),
  ('⛷️ Piste', 'Wie skiet een hele afdaling het strakst achter de ander aan', 1),
  ('⛷️ Piste', 'Wie maakt de meeste bochten op de laatste afdaling van de dag', 2),
  ('⛷️ Piste', 'Wie houdt een sneeuwploeg het langst vol op de oefenpiste', 3),
  ('⛷️ Piste', 'Wie maakt de beste sprong in het funpark (of op een heuveltje)', 4),
  ('⛷️ Piste', 'Wie skiet een stuk op één ski het verst', 5),
  ('⛷️ Piste', 'Wie haalt vandaag de meeste kilometers (volgens de app)', 6),
  ('⛷️ Piste', 'Wie komt het mooist tot stilstand met een sneeuwwolk', 7),
  ('⛷️ Piste', 'Wie maakt de beste piste-selfie met uitzicht', 8),
  ('⛷️ Piste', 'Wie raakt als eerste bij de lift zijn ski-stok kwijt (hopelijk niemand)', 9),
  ('⛷️ Piste', 'Wie klikt het snelst beide ski''s aan', 10),
  ('⛷️ Piste', 'Wie doet de langzaamste afdaling zonder stil te staan', 11),
  ('⛷️ Piste', 'Wie glijdt het verst uit op een vlak stuk zonder stokken', 12),
  ('⛷️ Piste', 'Wie stopt het dichtst bij een afgesproken punt', 13),
  ('⛷️ Piste', 'Wie stopt het dichtst na precies 30 seconden, zonder klok', 14),
  ('🚡 Lift & berg', 'Wie raadt het dichtst bij de hoogte van het bergstation', 15),
  ('🚡 Lift & berg', 'Wie raadt het dichtst bij de temperatuur bovenop', 16),
  ('🚡 Lift & berg', 'Wie bedenkt in de gondel het beste rijmpje over de ander', 17),
  ('🚡 Lift & berg', 'Steen-papier-schaar, best of 5, in de stoeltjeslift', 18),
  ('🚡 Lift & berg', 'Wie zegt in de lift het langst niets', 19),
  ('🚡 Lift & berg', 'Wie raadt het dichtst bij hoeveel mensen er in de gondel passen', 20),
  ('🚡 Lift & berg', 'Wie krijgt in de lift de meeste vreemden aan het zwaaien', 21),
  ('🚡 Lift & berg', 'Dierennamen noemen om de beurt: wie stilvalt, verliest', 22),
  ('🍻 Après-ski', 'Wie zingt het meeste mee bij de après-ski (de groep beoordeelt)', 23),
  ('🍻 Après-ski', 'Wie danst het gekst op het volgende nummer', 24),
  ('🍻 Après-ski', 'Wie krijgt als eerste een vreemde in een polonaise', 25),
  ('🍻 Après-ski', 'Wie raadt het dichtst bij de prijs van de rekening', 26),
  ('🍻 Après-ski', 'Wie houdt het langst een vol glas met gestrekte arm vast', 27),
  ('🍻 Après-ski', 'Limbo onder een skistok: wie komt het laagst', 28),
  ('🍻 Après-ski', 'Wie heeft het snelst een drankje aan een volle bar', 29),
  ('🍻 Après-ski', 'Wie houdt een jodel het langst vol', 30),
  ('🍻 Après-ski', 'Wie bestelt het overtuigendst in het Duits', 31),
  ('🍻 Après-ski', 'Wie laat het hardst een hele zaal klappen', 32),
  ('🏠 Huisje', 'Armpje drukken', 33),
  ('🏠 Huisje', 'Duimpje worstelen, best of 3', 34),
  ('🏠 Huisje', 'Wie bouwt de hoogste toren van bierviltjes', 35),
  ('🏠 Huisje', 'Wie gooit een bierviltje het verst', 36),
  ('🏠 Huisje', 'Wie maakt de lekkerste tosti (de groep proeft)', 37),
  ('🏠 Huisje', 'Wie wint een potje kaarten naar keuze', 38),
  ('🏠 Huisje', 'Plank-challenge: wie houdt het langst vol', 39),
  ('🏠 Huisje', 'Wie kan het langst op één been staan met de ogen dicht', 40),
  ('🏠 Huisje', 'Wie raadt de meeste liedjes op het intro', 41),
  ('🏠 Huisje', 'Staarwedstrijd: wie moet als eerste lachen of knipperen', 42),
  ('🏠 Huisje', 'Dobbelen: wie gooit het hoogst met drie dobbelstenen', 43),
  ('🏠 Huisje', 'Wie krijgt een koekje van het voorhoofd naar de mond zonder handen', 44),
  ('🏠 Huisje', 'Wie zegt het snelst het alfabet achterstevoren op', 45),
  ('❄️ Sneeuw & fun', 'Wie bouwt in 10 minuten de mooiste sneeuwpop', 46),
  ('❄️ Sneeuw & fun', 'Wie maakt de mooiste sneeuwengel', 47),
  ('❄️ Sneeuw & fun', 'Wie raakt met een sneeuwbal als eerste een paal op 10 meter', 48),
  ('❄️ Sneeuw & fun', 'Wie maakt de grappigste foto van de ander vandaag', 49),
  ('❄️ Sneeuw & fun', 'Wie verzint de beste bijnaam voor de ander', 50),
  ('❄️ Sneeuw & fun', 'Wie doet de beste imitatie van een groepsgenoot', 51),
  ('❄️ Sneeuw & fun', 'Wie maakt de beste TikTok-dans in skischoenen', 52),
  ('❄️ Sneeuw & fun', 'Wie wint de sprint in skischoenen', 53),
  ('❄️ Sneeuw & fun', 'Wie wint boter-kaas-en-eieren in de sneeuw', 54),
  ('❄️ Sneeuw & fun', 'Wie laat het snelst een sneeuwbal smelten in de hand', 55),
  ('❄️ Sneeuw & fun', 'Wie houdt het langst met blote handen een sneeuwbal vast', 56),
  ('❄️ Sneeuw & fun', 'Wie wint de hinkelwedstrijd in de sneeuw', 57),
  ('❄️ Sneeuw & fun', 'Kruiwagenrace: wie wint met een teamgenoot', 58),
  ('❄️ Sneeuw & fun', 'Wie maakt de mooiste koprol-landing in de sneeuw', 59),
  ('❄️ Sneeuw & fun', 'Wie gooit een sneeuwbal het verst met de zwakke hand', 60),
  ('❄️ Sneeuw & fun', 'Wie rolt als een boomstam het rechtst naar beneden', 61)
on conflict (text) do nothing;

-- Alleen titels uit de actieve ideeënlijst zijn toegestaan.
create or replace function private.duel_title_check() returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.duel_ideas where active and text = new.title) then
    raise exception 'Kies een duel met Verras me.';
  end if;
  return new;
end $$;
drop trigger if exists duel_title_check on public.duels;
create trigger duel_title_check before insert on public.duels for each row execute function private.duel_title_check();
