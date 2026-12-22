-- Dagopdrachten en duo-opdrachten verborgen (keuze Faissal, 22 dec): geen meldingen of duo's meer via de ochtendjob.
-- Gegevens blijven staan, zodat het terug te zetten is.
create or replace function private.morning_job() returns void
language plpgsql security definer set search_path = '' as $$
declare s public.settings; t date := public.vienna_today();
begin
  select * into s from public.settings where id = 1;
  if t > s.trip_start and t <= s.trip_end and exists (select 1 from public.morning_questions where active) then
    perform private.log_activity(null, 'ochtend',
      format('Goedemorgen! De ochtendvragen staan klaar, invullen tot %s uur.', to_char(s.morning_deadline, 'HH24:MI')), '/ochtend');
  end if;
end $$;
