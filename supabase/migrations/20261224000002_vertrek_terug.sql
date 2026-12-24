-- Moment van vertrek naar huis (voor het aftellen tijdens de reis).
alter table public.settings add column if not exists return_at timestamptz not null default '2027-01-16 08:00:00 Europe/Vienna';
