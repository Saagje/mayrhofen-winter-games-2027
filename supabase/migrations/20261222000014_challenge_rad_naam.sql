-- Naam: Challenge rad (met spatie)
CREATE OR REPLACE FUNCTION private.activity_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.send_push(
    case new.kind
      when 'stemronde' then '🗳️ Stemronde geopend'
      when 'uitslag' then '🏆 Uitslag bekend'
      when 'mededeling' then '📣 Mededeling'
      when 'ochtend' then '☀️ Ochtendvragen'
      when 'opdracht' then '🎯 Opdracht van de dag'
      when 'duel' then '⚔️ Duel'
      when 'boete' then '💸 Boetepot'
      when 'bingo' then '🎱 Bingo'
      when 'dom' then '🤦 Domme dingen'
      when 'rad' then '🎡 Challenge rad'
      when 'duo' then '👯 Duo-opdracht'
      else 'Winter Games' end,
    new.message, new.link, new.participant_id);
  return new;
end $function$
;
