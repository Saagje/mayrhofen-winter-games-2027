-- Bingo is een "zien gebeuren"-bingo: vakjes duidelijk met "Iemand…" laten beginnen.
update public.bingo_items set text = v.new from (values
  ('Skibril vergeten', 'Iemand vergeet zijn skibril'),
  ('Skipas kwijt', 'Iemand is zijn skipas kwijt'),
  ('Jägerbomb vóór 16:00', 'Iemand drinkt een Jägerbomb vóór 16:00'),
  ('Wiener Schnitzel als lunch', 'Iemand eet Wiener Schnitzel als lunch'),
  ('Kaiserschmarrn gegeten', 'Iemand eet Kaiserschmarrn'),
  ('Rondje Obstler', 'Iemand geeft een rondje Obstler')
) v(old, new) where public.bingo_items.text = v.old;
