-- =====================================================================
-- OPTIONELE testgegevens om de app uit te proberen.
-- Draai dit na seed.sql. Verwijder alles weer via de app:
-- Beheer → Finale & instellingen → "Alle spelgegevens wissen" (typ WISSEN).
-- =====================================================================

-- Skistatistieken voor de eerste drie dagen
insert into public.ski_stats (participant_id, day, km, runs, vertical_m, lifts, ski_minutes, routes, max_speed, source)
select p.id, d.day,
       round((18 + (p.slot * 7 + d.n * 13) % 30 + random() * 5)::numeric, 1),
       8 + (p.slot * 3 + d.n * 5) % 15,
       2500 + ((p.slot * 431 + d.n * 977) % 4500),
       8 + (p.slot * 3 + d.n * 5) % 15,
       180 + (p.slot * 17 + d.n * 23) % 180,
       (array['Penken – Harakiri', 'Ahorn familieafdaling', 'Rastkogel 150er Tux', 'Horberg – Gerent', 'Penkenbahn dalafdaling'])[1 + (p.slot + d.n) % 5],
       45 + (p.slot * 5) % 40,
       (array['handmatig','slopes','skiline'])[1 + p.slot % 3]
from public.participants p
cross join (values ('2027-01-09'::date, 1), ('2027-01-10'::date, 2), ('2027-01-11'::date, 3)) d(day, n)
where p.slot <= 16 or d.n < 3;

-- Stemronde dag 1 (gepubliceerd) en dag 2 (open)
with r as (
  insert into public.vote_rounds (day, title, status, opened_at, closed_at, published_at)
  values ('2027-01-09', 'Stemronde dag 1', 'open', now(), null, null) returning id
)
insert into public.vote_round_categories (round_id, category_id)
select r.id, c.id from r, public.vote_categories c where c.slug in ('pistenkoning','apres','clown','pechvogel','mvp');

insert into public.votes (round_id, category_id, voter_id, nominee_id)
select r.id, rc.category_id, v.id,
       (select n.id from public.participants n
        where n.id <> v.id
        order by (abs(hashtext(n.id::text || rc.category_id::text)) % 7) + (abs(hashtext(v.id::text || n.id::text)) % 4), n.slot limit 1)
from public.vote_rounds r
join public.vote_round_categories rc on rc.round_id = r.id
cross join public.participants v
where r.title = 'Stemronde dag 1' and v.slot <= 17;

select private.compute_round_results(id) from public.vote_rounds where title = 'Stemronde dag 1';
update public.vote_rounds set status = 'gepubliceerd', closed_at = now(), published_at = now() where title = 'Stemronde dag 1';

with r as (
  insert into public.vote_rounds (day, title, status, opened_at)
  values ('2027-01-10', 'Stemronde dag 2', 'open', now()) returning id
)
insert into public.vote_round_categories (round_id, category_id)
select r.id, c.id from r, public.vote_categories c where c.slug in ('schildpad','outfit','navigator','held','uitspraak');

-- Voorspellingen van iedereen
insert into public.predictions (question_id, participant_id, answer_id)
select q.id, p.id, (select n.id from public.participants n order by abs(hashtext(n.id::text || q.id::text || p.slot::text)) % 9, n.slot limit 1)
from public.prediction_questions q cross join public.participants p
on conflict do nothing;

-- Uitgaven (gelijk verdeeld over iedereen)
insert into public.expenses (id, description, amount_cents, paid_by, created_by, day)
select gen_random_uuid(), e.descr, e.amount, p.id, p.id, e.day
from (values ('Boodschappen Spar', 18640, 2, '2027-01-09'::date), ('Après-ski rondje Ice Bar', 9450, 5, '2027-01-09'::date),
             ('Taxi naar Hintertux', 12000, 9, '2027-01-10'::date), ('Fondue-avond', 41400, 1, '2027-01-10'::date)) e(descr, amount, slot, day)
join public.participants p on p.slot = e.slot;

insert into public.expense_shares (expense_id, participant_id, share_cents)
select e.id, p.id, e.amount_cents / 18 + case when p.slot <= e.amount_cents % 18 then 1 else 0 end
from public.expenses e cross join public.participants p;

insert into public.bonus_points (participant_id, points, reason, day)
select id, 3, 'Als eerste in de gondel', '2027-01-10' from public.participants where slot = 7;

insert into public.activity (participant_id, kind, message, link)
values (null, 'mededeling', '📣 Welkom bij de Mayrhofen Winter Games 2027! (testgegevens)', null);
