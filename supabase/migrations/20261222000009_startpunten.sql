-- Iedereen start op 50 punten (wens Faissal, 22 dec). Startpunten tellen alleen mee in het totaalklassement,
-- niet in dagstanden, badges of Wrapped; daarom staan ze niet in points_ledger maar in de instellingen.
-- Ochtendvragen: 1 punt per goede voorspelling (was 2).
alter table public.settings add column if not exists start_points int not null default 50 check (start_points between 0 and 1000);
grant update (start_points) on public.settings to authenticated;
update public.settings set morning_points = 1 where id = 1;
alter table public.settings alter column morning_points set default 1;
