-- Fotoalbum "Heenweg" (los van de dagen).
alter table public.photos add column if not exists album text check (album in ('heenweg'));
