-- Nieuwere Supabase-projecten geven tabellen niet meer automatisch vrij aan de API-rollen.
-- Ingelogde gebruikers krijgen expliciet tabelrechten; wat ze écht mogen bepaalt RLS.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on all tables in schema public from anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.login_roster() to anon;
