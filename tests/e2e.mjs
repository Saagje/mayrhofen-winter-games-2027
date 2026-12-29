// Integratietest tegen een lokale Supabase (npx supabase start + db reset).
// Gebruik: SUPABASE_URL=... SUPABASE_ANON_KEY=... DB_URL=... node tests/e2e.mjs
import { createClient } from '@supabase/supabase-js'
import { execSync } from 'node:child_process'

const URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const KEY = process.env.SUPABASE_ANON_KEY
const DB = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const sql = (s) => execSync(`psql "${DB}" -Atc "${s.replace(/"/g, '\\"')}"`).toString().trim()

let fails = 0
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fails++ }

const pins = Object.fromEntries(sql("select p.slot||':'||p.id||':'||h.pin from public.participants p join private.pin_handout h on h.participant_id=p.id order by slot").split('\n').map((l) => { const [slot, id, pin] = l.split(':'); return [slot, { id, pin }] }))

async function user(slot, pin = pins[slot].pin) {
  const c = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: s, error } = await c.auth.signInAnonymously()
  if (error) throw error
  c.realtime.setAuth(s.session.access_token)
  const { data } = await c.rpc('claim_participant', { p_participant: pins[slot].id, p_pin: pin })
  return { c, id: pins[slot].id, res: data }
}

// 1. Inloggen
const anon = createClient(URL, KEY, { auth: { persistSession: false } })
const roster = await anon.rpc('login_roster')
ok(roster.data?.length === 18, `Roster zonder login: ${roster.data?.length} deelnemers`)
ok(!JSON.stringify(roster.data).includes('pin'), 'Roster bevat geen pincodes')
const anonRead = await anon.from('participants').select('*')
ok((anonRead.data ?? []).length === 0, 'Niet-ingelogd: tabel participants niet leesbaar')

const bad = await user('5', '0000x')
ok(bad.res?.ok === false, `Foute pincode geweigerd: ${bad.res?.error}`)
const badRead = await bad.c.from('ski_stats').select('*')
ok((badRead.data ?? []).length === 0, 'Anonieme sessie zonder geldige pincode ziet geen data')

const admin = await user('1')
ok(admin.res?.ok === true, 'Beheerder logt in met pincode')
const u2 = await user('2'), u3 = await user('3'), u4 = await user('4')
ok(u2.res?.ok && u3.res?.ok && u4.res?.ok, 'Drie deelnemers ingelogd')
const me = await u2.c.rpc('current_participant_id')
ok(me.data === u2.id, 'current_participant_id klopt')

// 2. Rechten
const esc = await u2.c.from('participants').update({ is_admin: true }).eq('id', u2.id)
ok(!!esc.error, `Deelnemer kan zichzelf geen beheerder maken (${esc.error?.message})`)
const other = await u2.c.from('participants').update({ nickname: 'gehackt' }).eq('id', u3.id).select()
ok((other.data ?? []).length === 0, 'Deelnemer kan profiel van ander niet wijzigen')
const nick = await u2.c.from('participants').update({ nickname: 'Pistenbeul' }).eq('id', u2.id).select()
ok(nick.data?.[0]?.nickname === 'Pistenbeul', 'Eigen bijnaam wijzigen werkt')
const audit = await u2.c.from('audit_log').select('*')
ok((audit.data ?? []).length === 0, 'Deelnemer ziet logboek niet')
const adm = await u2.c.rpc('admin_set_pin', { p_participant: u3.id, p_pin: '1234' })
ok(!!adm.error, 'Deelnemer kan geen beheerfunctie aanroepen')
const pinsOv = await u2.c.rpc('admin_pin_overview')
ok(!!pinsOv.error, 'Deelnemer kan pincodelijst niet zien')

// 3. Skistatistieken
const s1 = await u2.c.from('ski_stats').upsert({ participant_id: u2.id, day: '2027-01-10', km: 42.5, runs: 18, vertical_m: 6200, lifts: 17, ski_minutes: 330 }, { onConflict: 'participant_id,day' }).select()
ok(!s1.error, `Eigen skidag opslaan ${s1.error?.message ?? ''}`)
const s2 = await u2.c.from('ski_stats').insert({ participant_id: u3.id, day: '2027-01-10', km: 999 })
ok(!!s2.error, 'Skidag namens een ander opslaan geweigerd')
const s3 = await u3.c.from('ski_stats').upsert({ participant_id: u3.id, day: '2027-01-10', km: 30, runs: 22, vertical_m: 5000 }, { onConflict: 'participant_id,day' })
ok(!s3.error, 'Tweede deelnemer slaat skidag op')
const s4 = await u3.c.from('ski_stats').upsert({ participant_id: u3.id, day: '2030-01-01', km: 1 }, { onConflict: 'participant_id,day' })
ok(!!s4.error, 'Dag buiten de vakantie geweigerd')
const s5 = await admin.c.from('ski_stats').update({ km: 31 }).eq('participant_id', u3.id).eq('day', '2027-01-10').select()
ok(s5.data?.length === 1, 'Beheerder kan statistiek corrigeren')
ok(Number(sql(`select count(*) from public.audit_log where table_name='ski_stats' and action='update'`)) >= 1, 'Correctie staat in logboek')

// 4. Realtime
const events = []
const ch = u4.c.channel('t').on('postgres_changes', { event: '*', schema: 'public', table: 'ski_stats' }, (p) => events.push(p))
await new Promise((res) => ch.subscribe((st) => st === 'SUBSCRIBED' && res()))
await new Promise((r) => setTimeout(r, 2500)) // server heeft even nodig om de wijzigingsstroom te starten
await u2.c.from('ski_stats').update({ km: 43 }).eq('participant_id', u2.id).eq('day', '2027-01-10')
await new Promise((r) => setTimeout(r, 2500))
ok(events.length >= 1, `Realtime: deelnemer 4 ontvangt wijziging van deelnemer 2 (${events.length} events)`)
await u4.c.removeChannel(ch)

// 5. Stemmen
const cats = (await admin.c.from('vote_categories').select('*').order('sort')).data
const round = (await admin.c.from('vote_rounds').insert({ day: '2027-01-10', title: 'Test dag 2' }).select().single()).data
await admin.c.from('vote_round_categories').insert(cats.slice(0, 5).map((c) => ({ round_id: round.id, category_id: c.id })))
const early = await u2.c.rpc('cast_vote', { p_round: round.id, p_category: cats[0].id, p_nominee: u3.id })
ok(early.data?.ok === false, 'Stemmen in concept-ronde geweigerd')
const conceptVisible = await u2.c.from('vote_rounds').select('*').eq('id', round.id)
ok((conceptVisible.data ?? []).length === 0, 'Concept-ronde onzichtbaar voor deelnemers')
const op = await admin.c.rpc('admin_set_round_status', { p_round: round.id, p_status: 'open' })
ok(!op.error, 'Beheerder opent ronde')
const self = await u2.c.rpc('cast_vote', { p_round: round.id, p_category: cats[0].id, p_nominee: u2.id })
ok(self.data?.ok === false, `Op jezelf stemmen geweigerd: ${self.data?.error}`)
const v1 = await u2.c.rpc('cast_vote', { p_round: round.id, p_category: cats[0].id, p_nominee: u3.id })
ok(v1.data?.ok === true, 'Stem uitgebracht')
const v1b = await u2.c.rpc('cast_vote', { p_round: round.id, p_category: cats[0].id, p_nominee: u4.id })
ok(v1b.data?.ok === false, `Dubbel stemmen geweigerd: ${v1b.data?.error}`)
// tweede apparaat van dezelfde deelnemer
const u2b = await user('2')
const v1c = await u2b.c.rpc('cast_vote', { p_round: round.id, p_category: cats[0].id, p_nominee: u4.id })
ok(v1c.data?.ok === false, 'Dubbel stemmen via tweede apparaat geweigerd')
const direct = await u2.c.from('votes').insert({ round_id: round.id, category_id: cats[1].id, voter_id: u2.id, nominee_id: u3.id })
ok(!!direct.error, 'Rechtstreeks in votes schrijven geweigerd')
const readVotes = await admin.c.from('votes').select('*')
ok((readVotes.data ?? []).length === 0, 'Zelfs beheerder kan individuele stemmen niet lezen')
// Gelijke stand in categorie 0: u3 1 stem (u2), u4 1 stem (u3), u2 1 stem? maak: u3:2, u4:2, u2:1
await u4.c.rpc('cast_vote', { p_round: round.id, p_category: cats[0].id, p_nominee: u3.id })
await u3.c.rpc('cast_vote', { p_round: round.id, p_category: cats[0].id, p_nominee: u4.id })
await admin.c.rpc('cast_vote', { p_round: round.id, p_category: cats[0].id, p_nominee: u4.id })
const extra = await user('6')
await extra.c.rpc('cast_vote', { p_round: round.id, p_category: cats[0].id, p_nominee: u2.id })
const prog = await u2.c.from('vote_progress').select('*').eq('round_id', round.id).eq('category_id', cats[0].id).single()
ok(prog.data?.voters === 5, `Voortgang zichtbaar: ${prog.data?.voters} stemmers`)
const cnt = await u2.c.rpc('round_voter_count', { p_round: round.id })
ok(cnt.data === 5, 'Aantal deelnemers dat stemde = 5')
const resEarly = await u2.c.from('round_results').select('*').eq('round_id', round.id)
ok((resEarly.data ?? []).length === 0, 'Geen uitslag zichtbaar tijdens open ronde')
await admin.c.rpc('admin_set_round_status', { p_round: round.id, p_status: 'gesloten' })
const late = await u2.c.rpc('cast_vote', { p_round: round.id, p_category: cats[1].id, p_nominee: u3.id })
ok(late.data?.ok === false, 'Stemmen na sluiten geweigerd')
const resClosed = await u2.c.from('round_results').select('*').eq('round_id', round.id)
ok((resClosed.data ?? []).length === 0, 'Uitslag nog verborgen na sluiten (vóór bekendmaking)')
await admin.c.rpc('admin_set_round_status', { p_round: round.id, p_status: 'gepubliceerd' })
const res = (await u2.c.from('round_results').select('*').eq('round_id', round.id).eq('category_id', cats[0].id)).data
const r3 = res.find((r) => r.participant_id === u3.id), r4 = res.find((r) => r.participant_id === u4.id), r2 = res.find((r) => r.participant_id === u2.id)
ok(r3?.place === 1 && r4?.place === 1 && r3.points === 5 && r4.points === 5, 'Gelijke stand: beide op plaats 1 met 5 punten')
ok(r2?.place === 3 && r2.points === 1, 'Volgende krijgt plaats 3 (1 punt)')

// 6. Voorspellingen
const qs = (await u2.c.from('prediction_questions').select('*').order('sort')).data
const p1 = await u2.c.from('predictions').insert({ question_id: qs[0].id, participant_id: u2.id, answer_id: u3.id })
ok(!p1.error, 'Voorspelling invullen voor deadline')
const p1x = await u3.c.from('predictions').select('*').eq('question_id', qs[0].id)
ok((p1x.data ?? []).filter((p) => p.participant_id === u2.id).length === 0, 'Voorspellingen van anderen verborgen vóór deadline')
const p2 = await u2.c.from('predictions').insert({ question_id: qs[0].id, participant_id: u3.id, answer_id: u3.id })
ok(!!p2.error, 'Voorspelling namens ander geweigerd')
await admin.c.from('prediction_questions').update({ deadline: new Date(Date.now() - 1000).toISOString() }).eq('id', qs[0].id)
const p3 = await u2.c.from('predictions').update({ answer_id: u4.id }).eq('question_id', qs[0].id).eq('participant_id', u2.id).select()
ok((p3.data ?? []).length === 0, 'Na deadline wijzigen geweigerd')
const p4 = await u3.c.from('predictions').select('*').eq('question_id', qs[0].id)
ok((p4.data ?? []).length === 1, 'Na deadline zijn voorspellingen van anderen zichtbaar')
await admin.c.rpc('admin_grade_question', { p_question: qs[0].id, p_correct: [u3.id] })
const ledger = (await u2.c.from('points_ledger').select('*').eq('participant_id', u2.id)).data
ok(ledger.some((l) => l.source === 'voorspellingen' && l.points === 3), 'Juiste voorspelling = 3 punten')
ok(ledger.some((l) => l.source === 'stemmen' && l.points === 1), 'Stempunten in puntenoverzicht')
ok(ledger.some((l) => l.source === 'ski' && l.points === 3), 'Ski-dagwinnaar krijgt 3 punten (km)')

// 7. Bonus
const b1 = await u2.c.from('bonus_points').insert({ participant_id: u2.id, points: 50, reason: 'vals' })
ok(!!b1.error, 'Deelnemer kan zichzelf geen bonuspunten geven')
const b2 = await admin.c.from('bonus_points').insert({ participant_id: u2.id, points: -2, reason: 'Te laat bij de lift' })
ok(!b2.error, 'Beheerder kent strafpunten toe')

// 8. Uitgaven
const e1 = await u2.c.rpc('save_expense', { p_id: null, p_description: 'Boodschappen', p_amount_cents: 1000, p_paid_by: u2.id, p_participants: [u2.id, u3.id, u4.id], p_day: '2027-01-10' })
ok(!e1.error, 'Uitgave toevoegen')
const sh = (await u3.c.from('expense_shares').select('*').eq('expense_id', e1.data)).data
ok(sh.reduce((a, s) => a + s.share_cents, 0) === 1000 && sh.map((s) => s.share_cents).sort().join() === '333,333,334', 'Kosten eerlijk verdeeld op centen (333/333/334)')
const e2 = await u3.c.rpc('delete_expense', { p_id: e1.data })
ok(!!e2.error, 'Ander kan uitgave niet verwijderen')
const e3 = await u3.c.from('expenses').update({ amount_cents: 1 }).eq('id', e1.data).select()
ok((e3.data ?? []).length === 0, 'Rechtstreeks uitgave wijzigen geweigerd')
const e4 = await admin.c.rpc('delete_expense', { p_id: e1.data })
ok(!e4.error, 'Beheerder kan uitgave verwijderen')

// 9. Opslag
const img = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })
const up1 = await u2.c.storage.from('photos').upload(`${u2.id}/test.jpg`, img, { contentType: 'image/jpeg' })
ok(!up1.error, `Foto uploaden in eigen map ${up1.error?.message ?? ''}`)
const up2 = await u2.c.storage.from('photos').upload(`${u3.id}/hack.jpg`, img, { contentType: 'image/jpeg' })
ok(!!up2.error, 'Uploaden in map van ander geweigerd')
const ph = await u2.c.from('photos').insert({ participant_id: u2.id, path: `${u2.id}/test.jpg`, thumb_path: `${u2.id}/test.jpg`, day: '2027-01-10' }).select().single()
ok(!ph.error, 'Fotorecord opgeslagen')
const sign = await u3.c.storage.from('photos').createSignedUrl(`${u2.id}/test.jpg`, 60)
ok(!!sign.data?.signedUrl, 'Andere deelnemer kan foto bekijken (signed URL)')
const signAnon = await bad.c.storage.from('photos').createSignedUrl(`${u2.id}/test.jpg`, 60)
ok(!signAnon.data?.signedUrl, 'Niet-ingelogde sessie kan foto niet bekijken')
const like = await u3.c.from('photo_likes').insert({ photo_id: ph.data.id, participant_id: u3.id })
ok(!like.error, 'Foto liken')
const like2 = await u3.c.from('photo_likes').insert({ photo_id: ph.data.id, participant_id: u3.id })
ok(!!like2.error, 'Dubbel liken geweigerd')
const com = await u3.c.from('photo_comments').insert({ photo_id: ph.data.id, participant_id: u3.id, body: 'Mooi!' }).select().single()
const delCom = await u2.c.from('photo_comments').delete().eq('id', com.data.id).select()
ok((delCom.data ?? []).length === 0, 'Reactie van ander niet te verwijderen door deelnemer')
const delCom2 = await admin.c.from('photo_comments').delete().eq('id', com.data.id).select()
ok(delCom2.data?.length === 1, 'Beheerder modereert reactie')
const potd = await u2.c.from('photo_of_day').insert({ day: '2027-01-10', photo_id: ph.data.id })
ok(!!potd.error, 'Alleen beheerder kiest foto van de dag')

// 10. Pincode-blokkade
const victim = '10'
for (let i = 0; i < 5; i++) await user(victim, '9999' === pins[victim].pin ? '8888' : '9999')
const locked = await user(victim)
ok(locked.res?.ok === false && /Te veel/.test(locked.res.error), `Na 5 foute pogingen geblokkeerd (${locked.res?.error})`)
await admin.c.rpc('admin_set_pin', { p_participant: pins[victim].id, p_pin: '4321' })
const unlocked = await user(victim, '4321')
ok(unlocked.res?.ok === true, 'Beheerder reset pincode → weer toegang')

// 11. Pincode wijzigen + uitloggen
const cp = await u4.c.rpc('change_my_pin', { p_old: pins['4'].pin, p_new: '2468' })
ok(cp.data?.ok === true, 'Eigen pincode wijzigen')
await u4.c.rpc('logout_device')
const afterLogout = await u4.c.from('participants').select('id')
ok((afterLogout.data ?? []).length === 0, 'Na uitloggen geen toegang meer')

// Deactiveren
await admin.c.from('participants').update({ active: false }).eq('id', u3.id)
const deact = await u3.c.from('participants').select('id')
ok((deact.data ?? []).length === 0, 'Gedeactiveerde deelnemer verliest toegang')
await admin.c.from('participants').update({ active: true }).eq('id', u3.id)


// 12. Ochtendvragen (vakantie tijdelijk rond vandaag zetten)
const todayV = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' }).format(new Date())
sql(`update public.settings set trip_start = current_date - 1, trip_end = current_date + 3, morning_deadline = '23:59' where id = 1`)
// Ochtendvragen zijn in de app verborgen, maar de logica blijft getest.
sql(`update public.morning_questions set active = true where question in ('Wie valt er vandaag als eerste?', 'Wie valt er vandaag het vaakst?', 'Wie heeft morgen de ergste kater?', 'Wie zit er morgenochtend als eerste aan het ontbijt?', 'Wie maakt vandaag de domste beslissing van de dag?')`)
// Automatische stemronde
sql(`update public.settings set vote_open_time = '00:00', vote_close_time = '23:59' where id = 1`)
sql(`select private.vote_auto_job()`); sql(`select private.vote_auto_job()`)
ok(sql(`select count(*) from public.vote_rounds where auto and status = 'open' and day = public.vienna_today()`) === '1', 'Stemronde gaat vanzelf open (één keer)')
ok(sql(`select count(*) from public.vote_round_categories rc join public.vote_rounds r on r.id = rc.round_id where r.auto`) === '5', 'Automatische ronde heeft 5 categorieën')
sql(`update public.settings set vote_close_time = '00:01' where id = 1`); sql(`select private.vote_auto_job()`)
ok(sql(`select status from public.vote_rounds where auto`) === 'gepubliceerd', 'Uitslag wordt vanzelf bekendgemaakt')
sql(`insert into public.vote_rounds(day, title, status) values (public.vienna_today(), 'Finaletest', 'open')`)
sql(`update public.settings set finale_active = true where id = 1`); sql(`update public.settings set finale_active = false where id = 1`)
ok(sql(`select status from public.vote_rounds where title = 'Finaletest'`) === 'gepubliceerd', 'Finale start maakt lopende ronde bekend')
sql(`delete from public.vote_rounds where auto or title = 'Finaletest'`)
sql(`update public.settings set vote_open_time = '17:00', vote_close_time = '20:30' where id = 1`)
const mq = (await u2.c.from('morning_questions').select('*').eq('active', true).order('sort')).data
ok(mq.length === 5, `5 ochtendvragen aanwezig (${mq.length})`)
const ma1 = await u2.c.rpc('save_morning_answer', { p_day: todayV, p_question: mq[0].id, p_answer: u2.id })
ok(ma1.data?.ok === true, 'Ochtendvraag beantwoorden (ook op jezelf)')
const ma2 = await u2.c.rpc('save_morning_answer', { p_day: todayV, p_question: mq[0].id, p_answer: u3.id })
ok(ma2.data?.ok === true, 'Antwoord wijzigen vóór de deadline')
await u3.c.rpc('save_morning_answer', { p_day: todayV, p_question: mq[0].id, p_answer: u3.id })
const direct2 = await u2.c.from('morning_answers').select('*')
ok((direct2.data ?? []).length === 0, 'Antwoorden van anderen niet rechtstreeks leesbaar')
const early2 = await u2.c.rpc('morning_results', { p_day: todayV })
ok((early2.data ?? []).length === 0, 'Uitslag verborgen vóór de deadline')
const part = await u2.c.rpc('morning_participation', { p_day: todayV })
ok(part.data === 2, 'Deelname-teller = 2')
sql(`update public.settings set morning_deadline = '00:00' where id = 1`)
const late2 = await u2.c.rpc('save_morning_answer', { p_day: todayV, p_question: mq[1].id, p_answer: u3.id })
ok(late2.data?.ok === false, 'Na de deadline niet meer invullen')
const res2 = (await u2.c.rpc('morning_results', { p_day: todayV })).data
ok(res2.length === 1 && res2[0].votes === 2 && res2[0].answer_id === u3.id, 'Uitslag na deadline: 2 stemmen op deelnemer 3')

// 13. Uitspraken
const qu = await u2.c.from('quotes').insert({ quote: 'Dit is een blauwe piste hoor', speaker_id: u3.id, added_by: u2.id }).select().single()
ok(!qu.error, 'Uitspraak noteren')
const qu2 = await u2.c.from('quotes').insert({ quote: 'nep', added_by: u3.id })
ok(!!qu2.error, 'Uitspraak namens ander noteren geweigerd')
const qdel = await u3.c.from('quotes').delete().eq('id', qu.data.id).select()
ok((qdel.data ?? []).length === 0, 'Ander kan uitspraak niet verwijderen')
const ql = await u3.c.from('quote_likes').insert({ quote_id: qu.data.id, participant_id: u3.id })
ok(!ql.error, 'Uitspraak liken')

// 14. Domme dingen
const dt1 = (await u2.c.from('dumb_things').insert({ description: 'Skischoenen aan de verkeerde voet', participant_id: u3.id, added_by: u2.id }).select().single()).data
const dt2 = (await u3.c.from('dumb_things').insert({ description: 'Lift de verkeerde kant op', participant_id: u2.id, added_by: u3.id }).select().single()).data
ok(dt1 && dt2, 'Domme dingen toevoegen')
const dv0 = await u2.c.rpc('cast_dumb_vote', { p_item: dt1.id })
ok(dv0.data?.ok === false, 'Stemmen kan pas als de stemming open is')
const dset = await u2.c.from('settings').update({ dumb_voting: 'open' }).eq('id', 1).select()
ok((dset.data ?? []).length === 0, 'Deelnemer kan stemming niet openen')
await admin.c.from('settings').update({ dumb_voting: 'open' }).eq('id', 1)
const dadd = await u2.c.from('dumb_things').insert({ description: 'te laat', added_by: u2.id })
ok(!!dadd.error, 'Tijdens stemming niets meer toevoegen')
const dvOwn = await u2.c.rpc('cast_dumb_vote', { p_item: dt2.id })
ok(dvOwn.data?.ok === false, 'Niet op je eigen domme actie stemmen')
const dv1 = await u2.c.rpc('cast_dumb_vote', { p_item: dt1.id })
ok(dv1.data?.ok === true, 'Stem op domme actie')
const dv2 = await u2.c.rpc('cast_dumb_vote', { p_item: dt1.id })
ok(dv2.data?.ok === false, 'Maar één stem per persoon')
await admin.c.rpc('cast_dumb_vote', { p_item: dt1.id })
const dr0 = (await u2.c.rpc('dumb_results')).data
ok(dr0.length === 0, 'Uitslag domme dingen verborgen tijdens stemming')
await admin.c.from('settings').update({ dumb_voting: 'gepubliceerd' }).eq('id', 1)
const dr1 = (await u2.c.rpc('dumb_results')).data
ok(dr1.length === 1 && dr1[0].votes === 2, 'Uitslag na bekendmaking: 2 stemmen')

// 15. Bingo
const card2 = await u2.c.rpc('my_bingo_card')
ok(card2.data?.length === 16, `Bingokaart met 16 vakjes (${card2.data?.length})`)
const card2b = await u2.c.rpc('my_bingo_card')
ok(JSON.stringify(card2b.data) === JSON.stringify(card2.data), 'Kaart blijft hetzelfde')
const card3 = (await u3.c.rpc('my_bingo_card')).data
const foreign = card3.find((x) => !card2.data.includes(x)) ?? null
if (foreign) ok((await u2.c.rpc('toggle_bingo', { p_item: foreign })).data?.ok === false, 'Vakje van andermans kaart afstrepen geweigerd')
const bph = (await u2.c.from('photos').insert({ participant_id: u2.id, path: `${u2.id}/bingo.jpg`, thumb_path: `${u2.id}/bingo_t.jpg`, day: '2027-01-10' }).select().single()).data
ok((await u2.c.rpc('toggle_bingo', { p_item: card2.data[0] })).data?.ok === false, 'Afstrepen zonder foto geweigerd')
const oph = (await u3.c.from('photos').insert({ participant_id: u3.id, path: `${u3.id}/b.jpg`, thumb_path: `${u3.id}/b_t.jpg`, day: '2027-01-10' }).select().single()).data
ok((await u2.c.rpc('toggle_bingo', { p_item: card2.data[0], p_photo: oph?.id })).data?.ok === false, 'Afstrepen met andermans foto geweigerd')
let lastB
for (const i of [0, 1, 2]) lastB = (await u2.c.rpc('toggle_bingo', { p_item: card2.data[i], p_photo: bph?.id })).data
ok(lastB?.ok && lastB.line === false, 'Drie vakjes: nog geen bingo')
lastB = (await u2.c.rpc('toggle_bingo', { p_item: card2.data[3], p_photo: bph?.id })).data
ok(lastB?.line === true, 'Volle rij = bingo')
const bl = (await u2.c.from('points_ledger').select('*').eq('source', 'bingo').eq('participant_id', u2.id)).data
ok(bl.length === 1 && bl[0].points === 5, `Bingo levert 5 punten op (${bl[0]?.points})`)
const unm = (await u2.c.rpc('toggle_bingo', { p_item: card2.data[0] })).data
ok(unm?.marked === false, 'Vakje weer uitzetten')
const bwDel = await u2.c.from('bingo_wins').delete().eq('participant_id', u2.id).select()
ok((bwDel.data ?? []).length === 0, 'Deelnemer kan bingo-winst niet wissen')

// 16. Dagopdrachten
const chAll = (await admin.c.from('daily_challenges').select('*')).data
ok(chAll.length === 8, `8 dagopdrachten klaargezet (${chAll.length})`)
ok(!!(await u2.c.from('daily_challenges').insert({ day: todayV, title: 'zelf bedacht' })).error, 'Deelnemer kan geen opdracht toevoegen')
const chToday = (await admin.c.from('daily_challenges').insert({ day: todayV, title: 'Sneeuwengel', points: 4 }).select().single()).data
const chs = (await u2.c.from('daily_challenges').select('*')).data
ok(chs.length === 1 && chs[0].id === chToday.id, `Alleen opdrachten t/m vandaag zichtbaar (${chs.length})`)
const chFut = chAll.find((c) => c.day > todayV)
const subF = await u2.c.from('challenge_submissions').insert({ challenge_id: chFut.id, participant_id: u2.id, note: 'vals' })
ok(!!subF.error, 'Toekomstige opdracht inleveren geweigerd')
const sub1 = await u2.c.from('challenge_submissions').insert({ challenge_id: chToday.id, participant_id: u2.id, note: 'gedaan' }).select().single()
ok(!sub1.error, 'Opdracht inleveren')
const selfOk = await u2.c.from('challenge_submissions').update({ status: 'goedgekeurd' }).eq('id', sub1.data.id).select()
ok((selfOk.data ?? []).length === 0, 'Eigen inzending goedkeuren geweigerd')
await admin.c.from('challenge_submissions').update({ status: 'goedgekeurd' }).eq('id', sub1.data.id)
const cl = (await u2.c.from('points_ledger').select('*').eq('source', 'opdrachten').eq('participant_id', u2.id)).data
ok(cl.length === 1 && cl[0].points === chToday.points, 'Goedgekeurde opdracht levert punten op')

// 17. Duels
ok(!!(await u2.c.rpc('create_duel', { p_opponent: u4.id, p_title: 'Zelf verzonnen duel', p_stake: 3 })).error, 'Zelf verzonnen duel geweigerd')
const du = (await u2.c.rpc('create_duel', { p_opponent: u4.id, p_title: 'Armpje drukken', p_stake: 3 })).data
ok(du?.ok === true, 'Duel aanmaken')
ok((await u2.c.rpc('create_duel', { p_opponent: u2.id, p_title: 'tegen mezelf', p_stake: 1 })).data?.ok === false, 'Jezelf uitdagen geweigerd')
ok((await u3.c.rpc('respond_duel', { p_duel: du.id, p_accept: true })).data?.ok === false, 'Alleen de uitgedaagde kan accepteren')
ok((await u3.c.rpc('vote_duel', { p_duel: du.id, p_pick: u2.id })).data?.ok === false, 'Nog niet stemmen vóór acceptatie')
ok((await u4.c.rpc('respond_duel', { p_duel: du.id, p_accept: true })).data?.ok === true, 'Duel accepteren')
ok((await u2.c.rpc('vote_duel', { p_duel: du.id, p_pick: u2.id })).data?.ok === false, 'Duellist stemt niet mee')
ok((await u3.c.rpc('vote_duel', { p_duel: du.id, p_pick: u4.id })).data?.ok === true, 'Groep stemt op winnaar')
await admin.c.rpc('vote_duel', { p_duel: du.id, p_pick: u4.id })
ok((await u3.c.rpc('close_duel', { p_duel: du.id })).data?.ok === false, 'Buitenstaander kan duel niet afronden')
const dc = (await u2.c.rpc('close_duel', { p_duel: du.id })).data
ok(dc?.winner === u4.id, 'Duel afgerond: meeste stemmen wint')
const dl = (await u2.c.from('points_ledger').select('*').eq('source', 'duels')).data
ok(dl.some((r) => r.participant_id === u4.id && r.points === 5) && dl.some((r) => r.participant_id === u2.id && r.points === -5), 'Winnaar +5, verliezer -5 (vaste inzet)')
ok(sql(`select count(*) from public.wheel_spins where target_id = '${u2.id}'`) === '1', 'Verliezer draait automatisch aan het rad')
const dd = await admin.c.rpc('admin_make_daily_duels', { p_day: todayV })
const nAct = Number(sql(`select count(*) from public.participants where active`))
ok(dd.data?.ok === true && dd.data.made === Math.floor(nAct / 2), `Dagduels geloot (${dd.data?.made})`)
ok((await admin.c.rpc('admin_make_daily_duels', { p_day: todayV })).data?.ok === false, 'Dagduels niet dubbel')
ok((await u2.c.rpc('admin_make_daily_duels', { p_day: todayV })).data?.ok === false, 'Alleen beheerder loot dagduels')

// 18. Drankjes en boetes
ok(!(await u2.c.from('drinks').insert({ participant_id: u2.id, kind: 'bier' })).error, 'Drankje tellen')
ok(!!(await u2.c.from('drinks').insert({ participant_id: u3.id, kind: 'bier' })).error, 'Drankje voor ander tellen geweigerd')
ok(!(await u2.c.from('drinks').insert({ participant_id: u2.id, kind: 'bier' })).error, 'Direct nog een drankje kan (geen wachttijd)')
const fn = await u2.c.from('fines').insert({ participant_id: u3.id, reason: 'Te laat bij de lift', amount_cents: 200, created_by: u2.id }).select().single()
ok(!fn.error, 'Boete uitdelen')
const fnPaid = await u3.c.from('fines').update({ paid: true }).eq('id', fn.data.id).select()
ok((fnPaid.data ?? []).length === 0 || !!fnPaid.error, 'Deelnemer kan boete niet zelf op betaald zetten')
const fnDel = await u3.c.from('fines').delete().eq('id', fn.data.id).select()
ok((fnDel.data ?? []).length === 0, 'Beboete kan boete niet wissen')
ok(!(await admin.c.from('fines').update({ paid: true }).eq('id', fn.data.id)).error, 'Beheerder zet boete op betaald')
const act = (await u2.c.from('activity').select('kind').in('kind', ['boete', 'duel', 'bingo'])).data
ok(act.length >= 4, `Activiteit voor boete/duel/bingo (${act.length})`)

// 19. Push
const ps = await u2.c.rpc('save_push_subscription', { p_endpoint: 'https://push.example.com/abc', p_p256dh: 'x', p_auth: 'y' })
ok(ps.data?.ok === true, 'Push-abonnement opslaan')
ok((await u2.c.rpc('push_subscriber_count')).data === 0 && (await admin.c.rpc('push_subscriber_count')).data === 1, 'Alleen beheerder ziet aantal abonnees')
ok((await anon.rpc('push_remove_endpoints', { p_secret: 'fout', p_endpoints: ['https://push.example.com/abc'] })).error == null && sql("select count(*) from private.push_subscriptions") === '1', 'Opruimen met fout geheim doet niets')
ok(!!(await u2.c.rpc('admin_test_push')).error, 'Testmelding alleen voor beheerder')
// Ochtendvragen als dagvoorspelling: gisteren voorspeld, beheerder vult het juiste antwoord in.
sql(`update public.settings set morning_deadline = '23:59' where id = 1`)
const yV = sql(`select (public.vienna_today() - 1)::text`)
sql(`insert into public.morning_answers(day, question_id, participant_id, answer_id) values ('${yV}', '${mq[0].id}', '${u2.id}', '${u3.id}'), ('${yV}', '${mq[0].id}', '${u3.id}', '${u2.id}')`)
ok((await u2.c.rpc('morning_predictions', { p_day: yV })).data.length === 0, 'Voorspellingen geheim tot het antwoord er is')
ok((await admin.c.rpc('morning_predictions', { p_day: yV })).data.length === 0, 'Ook voor de beheerder geheim')
ok((await u2.c.rpc('admin_set_morning_answer', { p_day: yV, p_question: mq[0].id, p_ids: [u3.id] })).data?.ok === false, 'Alleen beheerder vult antwoord in')
ok((await admin.c.rpc('admin_set_morning_answer', { p_day: todayV, p_question: mq[0].id, p_ids: [u3.id] })).data?.ok === false, 'Niet invullen zolang voorspellen open is')
ok((await admin.c.rpc('admin_set_morning_answer', { p_day: yV, p_question: mq[0].id, p_ids: [u2.id] })).data?.ok === true, 'Beheerder vult antwoord in')
let ol = (await u2.c.from('points_ledger').select('*').eq('source', 'ochtend')).data
ok(ol.length === 1 && ol[0].participant_id === u3.id && ol[0].points === 1, 'Goede voorspelling levert 1 punt op')
ok((await admin.c.rpc('admin_set_morning_answer', { p_day: yV, p_question: mq[0].id, p_ids: [u3.id] })).data?.ok === true, 'Antwoord corrigeren')
ol = (await u2.c.from('points_ledger').select('*').eq('source', 'ochtend')).data
ok(ol.length === 1 && ol[0].participant_id === u2.id, 'Punten volgen de correctie')
ok((await u2.c.rpc('morning_predictions', { p_day: yV })).data.length === 2, 'Na het antwoord zie je wie wat voorspelde')
ok((await u2.c.rpc('save_morning_result_vote', { p_day: yV, p_question: mq[0].id, p_pick: u3.id })).data?.ok === false, 'Groep stemt niet meer')
const tq = mq.find((x) => x.about_tomorrow)
sql(`update public.settings set trip_end = current_date + 1 where id = 1`)
ok((await u2.c.rpc('save_morning_answer', { p_day: todayV, p_question: tq.id, p_answer: u3.id })).data?.ok === false, 'Morgen-vraag overgeslagen op de laatste dag')
ok((await u2.c.rpc('save_morning_answer', { p_day: todayV, p_question: mq[1].id, p_answer: u3.id })).data?.ok === true, 'Gewone vraag op de laatste dag kan wel')
sql(`update public.settings set trip_end = current_date + 3 where id = 1`)
const mt = (await u2.c.rpc('morning_totals')).data
ok(mt.length === 1 && mt[0].votes === 1 && mt[0].answer_id === u3.id, 'Ochtendvragen-totalen')

// 20. Reisinfo, kaart, rad, duo's
ok((await u2.c.from('trip_info').select('*')).data.length === 6, 'Reisinfo zichtbaar')
ok((await u2.c.from('trip_info').update({ title: 'gehackt' }).neq('id', '00000000-0000-0000-0000-000000000000').select()).data?.length === 0, 'Deelnemer kan reisinfo niet wijzigen')
ok((await u2.c.rpc('share_location', { p_lat: 47.17, p_lng: 11.86, p_accuracy: 10, p_minutes: 30 })).data?.ok === true, 'Locatie delen')
ok((await u3.c.from('live_locations').select('*')).data.length === 1, 'Ander ziet gedeelde locatie')
ok(!!(await u2.c.from('live_locations').insert({ participant_id: u3.id, lat: 1, lng: 1, expires_at: new Date(Date.now() + 1e6).toISOString() })).error, 'Locatie voor ander invullen geweigerd')
sql("update public.live_locations set expires_at = now() - interval '1 minute'")
ok((await u3.c.from('live_locations').select('*')).data.length === 0, 'Verlopen locatie onzichtbaar')
await u2.c.rpc('stop_location')
const spot = await u2.c.from('map_spots').insert({ kind: 'hut', name: 'Schneekarhütte', lat: 47.16, lng: 11.83, added_by: u2.id }).select().single()
ok(!spot.error, 'Favoriete plek toevoegen')
ok((await u3.c.from('map_spots').delete().eq('id', spot.data.id).select()).data.length === 0, 'Ander kan plek niet verwijderen')
const sp = (await u2.c.rpc('spin_wheel', { p_target: u3.id })).data
ok(sp?.ok === true && sp.text, `Rad draaien: ${sp?.text}`)
ok(!!(await u2.c.from('wheel_spins').insert({ spinner_id: u2.id, target_id: u2.id, text: 'vals' })).error, 'Zelf uitkomst invoegen geweigerd')
await u2.c.rpc('spin_wheel', { p_target: null }); await u2.c.rpc('spin_wheel', { p_target: null })
ok((await u2.c.rpc('spin_wheel', { p_target: null })).data?.ok === false, 'Max. 3 draaien per minuut')
ok(!!(await u2.c.rpc('admin_make_duos', { p_day: todayV })).error, "Deelnemer kan geen duo's maken")
const md = (await admin.c.rpc('admin_make_duos', { p_day: todayV })).data
const pairs = (await u2.c.from('duo_pairs').select('*').eq('day', todayV)).data
const activeCount = Number(sql('select count(*) from public.participants where active'))
const covered = new Set(pairs.flatMap((p) => [p.a_id, p.b_id, p.c_id].filter(Boolean)))
ok(md?.ok && covered.size === activeCount, `Duo's: iedereen ingedeeld (${covered.size}/${activeCount}, ${pairs.length} koppels)`)
const myPair = pairs.find((p) => [p.a_id, p.b_id, p.c_id].includes(u2.id))
const otherPair = pairs.find((p) => ![p.a_id, p.b_id, p.c_id].includes(u2.id))
ok((await u2.c.rpc('submit_duo', { p_pair: otherPair.id, p_photo: null, p_note: 'x' })).data?.ok === false, 'Niet inleveren voor ander duo')
ok((await u2.c.rpc('submit_duo', { p_pair: myPair.id, p_photo: null, p_note: 'gedaan' })).data?.ok === true, 'Duo-opdracht inleveren')
ok((await u2.c.from('duo_pairs').update({ status: 'goedgekeurd' }).eq('id', myPair.id).select()).data.length === 0, 'Eigen duo goedkeuren geweigerd')
await admin.c.from('duo_pairs').update({ status: 'goedgekeurd' }).eq('id', myPair.id)
const dlg = (await u2.c.from('points_ledger').select('*').eq('source', 'duos')).data
ok(dlg.length === [myPair.a_id, myPair.b_id, myPair.c_id].filter(Boolean).length && dlg.every((r) => r.points === 2), 'Duo-punten voor beide leden')
ok((await admin.c.rpc('admin_make_duos', { p_day: todayV, p_replace: true })).data?.ok === false, 'Opnieuw indelen geblokkeerd na inleveren')
ok(!(await u2.c.from('ski_stats').upsert({ participant_id: u2.id, day: todayV, km: 10, runs: 3, vertical_m: 900, lifts: 3, ski_minutes: 60, source: 'gpx' }, { onConflict: 'participant_id,day' })).error, 'Skidag met bron GPX')

// Testfuncties: feedback, gebruik, fouten, enquête, programma, paklijst
ok(!(await u2.c.from('feedback').insert({ participant_id: u2.id, kind: 'idee', page: '/', message: 'Leuke app' })).error, 'Feedback versturen')
ok((await u3.c.from('feedback').select('*')).data.length === 0, 'Ander ziet feedback niet')
ok((await admin.c.from('feedback').select('*')).data.length === 1, 'Beheer ziet feedback')
await u2.c.rpc('log_page_view', { p_page: '/duels' }); await u2.c.rpc('log_page_view', { p_page: '/duels' }); await u3.c.rpc('log_page_view', { p_page: '/duels' })
const us = (await admin.c.rpc('admin_usage')).data?.find((x) => x.page === '/duels')
ok(us && Number(us.users) === 2 && Number(us.views) === 3, 'Gebruik geteld per onderdeel')
ok(((await u2.c.rpc('admin_usage')).data ?? []).length === 0, 'Gebruik alleen voor beheer')
ok((await u2.c.from('page_views').select('*')).data?.length === 0, 'Losse bezoeken niet leesbaar')
await u2.c.rpc('log_client_error', { p_page: '/x', p_message: 'boem', p_detail: 'stack', p_agent: 'test' })
ok((await admin.c.from('client_errors').select('*')).data.length === 1 && (await u2.c.from('client_errors').select('*')).data.length === 0, 'Foutmelding opgeslagen, alleen beheer leest')
ok(!(await u2.c.from('survey_responses').upsert({ participant_id: u2.id, recommend: 9, favorite: 'duels', pay: '€3–5 per persoon' })).error, 'Enquête invullen')
ok(!(await u2.c.from('survey_responses').upsert({ participant_id: u2.id, recommend: 10 })).error, 'Enquête aanpassen')
ok(!!(await u2.c.from('survey_responses').insert({ participant_id: u3.id, recommend: 0 })).error, 'Niet voor een ander invullen')
ok((await u3.c.from('survey_responses').select('*')).data.length === 0, 'Ander ziet antwoorden niet')
ok(!!(await u2.c.from('schedule_items').insert({ day: todayV, at: '20:00', title: 'Hack' })).error, 'Alleen beheer plant programma')
sql(`insert into public.schedule_items(day, at, title, emoji) values (public.vienna_today(), ((now() at time zone 'Europe/Vienna') + interval '10 minutes')::time, 'Diner', '🍽️')`)
sql(`select private.schedule_job()`); sql(`select private.schedule_job()`)
ok(sql(`select count(*) from public.activity where kind = 'programma'`) === '1', 'Programma-melding 30 min vooraf, één keer')
const pk = (await u2.c.from('packing_items').select('*')).data
ok(pk.length >= 20, `Paklijst gevuld (${pk.length})`)
ok(!(await u2.c.from('packing_checks').insert({ participant_id: u2.id, item_id: pk[0].id })).error, 'Paklijst afvinken')
ok((await u3.c.from('packing_checks').select('*')).data.length === 0, 'Vinkjes zijn privé')
ok(!!(await u2.c.from('packing_items').insert({ text: 'Hack' })).error, 'Alleen beheer wijzigt paklijst')

// Valmeter
ok(!(await u2.c.from('falls').insert({ participant_id: u2.id, reported_by: u2.id, kind: 'spectaculair' })).error, 'Val invullen')
ok(!!(await u3.c.from('falls').insert({ participant_id: u2.id, reported_by: u3.id })).error, 'Zelfde val niet dubbel (30 sec)')
ok(!(await u2.c.from('falls').insert({ participant_id: u3.id, reported_by: u2.id })).error, 'Val van een ander melden')
ok(!!(await u2.c.from('falls').insert({ participant_id: u4.id, reported_by: u3.id })).error, 'Niet namens een ander melden')
ok(sql(`select count(*) from public.activity where kind = 'val'`) === '1', 'Spectaculaire val in de feed')

// Vingeren / Vijfen
const spinsBefore = Number(sql(`select count(*) from public.wheel_spins where target_id = '${u3.id}'`))
const fg = await u2.c.from('finger_games').insert({ kind: 'vingeren', players: [u2.id, u3.id, u4.id], out_order: [u2.id, u4.id], loser_id: u3.id, created_by: u2.id }).select().single()
ok(!fg.error && !!fg.data?.spin_text, `Potje vingeren opgeslagen met strafdraai ${fg.error?.message ?? ''}`)
ok(Number(sql(`select count(*) from public.wheel_spins where target_id = '${u3.id}'`)) === spinsBefore + 1, 'Verliezer draait aan het rad')
ok(!!(await u2.c.from('finger_games').insert({ kind: 'vijfen', players: [u2.id, u3.id], loser_id: u4.id, created_by: u2.id })).error, 'Verliezer moet meespelen')
ok(!!(await u3.c.from('finger_games').insert({ kind: 'vijfen', players: [u2.id, u3.id], loser_id: u2.id, created_by: u2.id })).error, 'Niet namens een ander opslaan')
// Bingo-testdata wissen
ok(!!(await u2.c.rpc('admin_reset_bingo', { p_photos: [] })).error, 'Bingo wissen alleen door beheer')
const rb = await admin.c.rpc('admin_reset_bingo', { p_photos: [] })
ok(!rb.error && sql(`select count(*) from public.bingo_marks`) === '0' && sql(`select bingo_open::text from public.settings`) === 'false', `Beheer wist bingo en zet hem dicht ${rb.error?.message ?? ''}`)
// Mexen
const dg = await u3.c.from('dice_games').insert({ players: [u2.id, u3.id], max_throws: 2, rolls: [{ p: u2.id, throws: [[2, 1]], score: 1000 }, { p: u3.id, throws: [[3, 1], [4, 2]], score: 42 }], mexico_count: 1, loser_id: u3.id, loser_score: '42', created_by: u3.id }).select().single()
ok(!dg.error && !!dg.data?.spin_text, `Potje Mexen opgeslagen met strafdraai ${dg.error?.message ?? ''}`)
ok(Number(sql(`select count(*) from public.activity where message like '%Mexen met 42%'`)) === 1, 'Mexen in de feed')
ok(!!(await u3.c.from('dice_games').insert({ players: [u2.id, u3.id], max_throws: 3, loser_id: u4.id, created_by: u3.id })).error, 'Mexen: verliezer moet meespelen')
// Werken zonder bereik: later versturen houdt het tijdstip van invullen
const t1 = new Date(Date.now() - 20 * 60_000).toISOString(), t2 = new Date(Date.now() - 10 * 60_000).toISOString()
const od1 = await u3.c.from('drinks').insert({ participant_id: u3.id, kind: 'bier', created_at: t1 }), od2 = await u3.c.from('drinks').insert({ participant_id: u3.id, kind: 'bier', created_at: t2 })
ok(!od1.error && !od2.error, `Bewaarde drankjes later versturen (tijd van invullen) ${od1.error?.message ?? ''} ${od2.error?.message ?? ''}`)
const dupId = crypto.randomUUID()
const fb1 = await u2.c.from('feedback').insert({ id: dupId, participant_id: u2.id, kind: 'idee', message: 'offline' })
ok((await u2.c.from('feedback').insert({ id: dupId, participant_id: u2.id, kind: 'idee', message: 'offline' })).error?.code === '23505', 'Dubbel versturen telt niet dubbel')

const wipe = await admin.c.rpc('admin_clear_game_data')
ok(!wipe.error, `Alle spelgegevens wissen werkt ${wipe.error?.message ?? ''}`)
ok(sql(`select count(*) from public.falls`) === '0', 'Wissen haalt ook vallen weg')
ok(sql(`select count(*) from public.dice_games`) === '0' && sql(`select count(*) from public.finger_games`) === '0', 'Wissen haalt ook spelletjes weg')

console.log(fails ? `\n${fails} test(s) mislukt` : '\nAlle tests geslaagd')
process.exit(fails ? 1 : 0)
