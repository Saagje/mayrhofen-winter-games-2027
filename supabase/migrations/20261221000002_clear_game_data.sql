-- Supabase staat direct verwijderen uit storage.objects niet meer toe; de app verwijdert
-- fotobestanden via de Storage-API (Beheer → Alle spelgegevens wissen).
-- Wist alle spel- en testgegevens (deelnemers, categorieën en vragen blijven staan).
create or replace function public.admin_clear_game_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor beheerders.'; end if;
  delete from public.photo_of_day where true;
  delete from public.photo_comments where true;
  delete from public.photo_likes where true;
  delete from public.photos where true;
  delete from public.expenses where true;
  delete from public.ski_stats where true;
  delete from public.vote_rounds where true;
  delete from public.predictions where true;
  update public.prediction_questions set status = 'open', correct_ids = '{}', graded_at = null where true;
  delete from public.bonus_points where true;
  delete from public.awards where true;
  delete from public.activity where true;
  update public.settings set finale_active = false where id = 1;
  perform private.audit('alle_speldata_gewist', null, null, null);
end $$;

