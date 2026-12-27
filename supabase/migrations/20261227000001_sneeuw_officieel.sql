-- Officiële sneeuwhoogte zoals het skigebied die meldt (beheer vult in), naast de modelschatting.
alter table public.settings
  add column if not exists snow_mountain_cm int check (snow_mountain_cm between 0 and 1000),
  add column if not exists snow_valley_cm int check (snow_valley_cm between 0 and 1000),
  add column if not exists snow_reported_at timestamptz,
  add column if not exists snow_source text;
grant update (snow_mountain_cm, snow_valley_cm, snow_reported_at, snow_source) on public.settings to authenticated;
