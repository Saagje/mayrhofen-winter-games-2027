insert into public.prediction_questions (question, sort, deadline)
select 'Wie is elke ochtend als laatste klaar?', 15, '2027-01-09 08:00:00+01'
where not exists (select 1 from public.prediction_questions where question = 'Wie is elke ochtend als laatste klaar?');
