import { useEffect, useState } from 'react'
import { Sunrise, Check, Users, Lock, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive, useNow } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { MorningQuestion } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, Tabs, toast } from '../components/ui'
import { ParticipantPicker } from '../components/ParticipantPicker'
import { addDays, formatDay } from '../lib/time'

type Total = { question_id: string; pick_id: string; votes: number }
type Pred = { question_id: string; participant_id: string; answer_id: string }

const viennaHM = (now: number) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Vienna', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(now))

/** Kan er vandaag voorspeld worden? (zelfde regel als in de database) */
export function morningOpen(today: string, start: string, end: string, deadline: string, now: number) {
  return today >= start && today < end && viennaHM(now) < deadline.slice(0, 5)
}
/** Mag deze vraag op deze dag? Vragen over "morgen" vallen af op de laatste voorspeldag (de finaledag). */
export function questionOnDay(qq: MorningQuestion, day: string, end: string) {
  return !(qq.about_tomorrow && day >= addDays(end, -1))
}
/** Is de uitslag van dag `day` nog niet definitief? Hij staat vast om de uitslagtijd de ochtend erna. */
function morningFinal(day: string, today: string, resultDeadline: string, now: number, closed: boolean) {
  const next = addDays(day, 1)
  return closed || today > next || (today === next && viennaHM(now) >= resultDeadline.slice(0, 5))
}
/** Stemmen over de uitslag: gewone vragen vanaf 17:00 die dag, vragen over "morgen" vanaf 07:00 de ochtend erna. */
export function morningResultOpen(qq: MorningQuestion, day: string, today: string, start: string, end: string, resultDeadline: string, now: number, closed: boolean) {
  if (day < start || day >= end || !questionOnDay(qq, day, end) || morningFinal(day, today, resultDeadline, now, closed)) return false
  const hm = viennaHM(now)
  if (qq.about_tomorrow) return today === addDays(day, 1) && hm >= '07:00'
  return (today === day && hm >= '17:00') || today === addDays(day, 1)
}

type Mode = 'voorspellen' | 'uitslag'

export default function Morning() {
  const { settings, today, days, participants, byId, meId } = useApp()
  const now = useNow(30_000)
  const predDays = days.slice(0, -1)
  const pastDays = predDays.filter((d) => d <= today)
  const deadline = settings?.morning_deadline?.slice(0, 5) ?? '10:00'
  const resultDeadline = settings?.morning_result_deadline?.slice(0, 5) ?? '12:00'
  const points = settings?.morning_points ?? 2
  const yesterday = addDays(today, -1)

  const qs = useLive(['morning_questions', 'morning_closed_days'], async () => {
    const [list, closed] = await Promise.all([
      q(supabase.from('morning_questions').select('*').eq('active', true).order('sort')),
      q(supabase.from('morning_closed_days').select('day')),
    ])
    return { list: list as MorningQuestion[], closed: new Set((closed as { day: string }[]).map((c) => c.day)) }
  })
  const closedSet = qs.data?.closed ?? new Set<string>()
  const allQs = qs.data?.list ?? []
  const resOpenQ = (qq: MorningQuestion, d: string) => !!settings && morningResultOpen(qq, d, today, settings.trip_start, settings.trip_end, resultDeadline, now, closedSet.has(d))
  const resOpenFor = (d: string) => allQs.some((qq) => resOpenQ(qq, d))
  const defaultDay = resOpenFor(yesterday) && !pastDays.includes(today) ? yesterday : pastDays.includes(today) ? today : pastDays[pastDays.length - 1] ?? predDays[0]
  const [day, setDay] = useState(defaultDay)

  const predictOpen = !!settings && day === today && morningOpen(today, settings.trip_start, settings.trip_end, deadline, now)
  const resultOpen = resOpenFor(day)
  const final = morningFinal(day, today, resultDeadline, now, closedSet.has(day))

  const [mine, setMine] = useState<Map<string, string>>(new Map())
  const [myVotes, setMyVotes] = useState<Map<string, string>>(new Map())
  const [totals, setTotals] = useState<Total[]>([])
  const [preds, setPreds] = useState<Pred[]>([])
  const [predCount, setPredCount] = useState(0)
  const [voters, setVoters] = useState(0)
  const [picking, setPicking] = useState<{ qq: MorningQuestion; mode: Mode } | null>(null)
  const [choice, setChoice] = useState<string | null>(null)

  async function load() {
    if (!day) return
    const [m, v, t, p, c, vc] = await Promise.all([
      rpc<{ question_id: string; answer_id: string }[]>('my_morning_answers', { p_day: day }),
      rpc<{ question_id: string; pick_id: string }[]>('my_morning_result_votes', { p_day: day }),
      rpc<Total[]>('morning_result_totals', { p_day: day }),
      rpc<Pred[]>('morning_predictions', { p_day: day }),
      rpc<number>('morning_participation', { p_day: day }),
      rpc<number>('morning_result_voters', { p_day: day }),
    ])
    setMine(new Map(m.map((x) => [x.question_id, x.answer_id])))
    setMyVotes(new Map(v.map((x) => [x.question_id, x.pick_id])))
    setTotals(t)
    setPreds(p)
    setPredCount(c)
    setVoters(vc)
  }
  useEffect(() => {
    load().catch(() => {})
    const t = window.setInterval(() => load().catch(() => {}), 20_000)
    return () => window.clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, predictOpen, resultOpen, final])

  async function save() {
    if (!picking || !choice) return
    try {
      if (picking.mode === 'voorspellen') await rpc('save_morning_answer', { p_day: day, p_question: picking.qq.id, p_answer: choice })
      else await rpc('save_morning_result_vote', { p_day: day, p_question: picking.qq.id, p_pick: choice })
      setPicking(null)
      await load()
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }

  const active = participants.filter((p) => p.active).length
  const list = settings ? allQs.filter((qq) => questionOnDay(qq, day, settings.trip_end)) : allQs
  const beforeTrip = !settings || today < settings.trip_start
  const showYesterdayBanner = day !== yesterday && resOpenFor(yesterday) && pastDays.includes(yesterday)

  const pickButton = (qq: MorningQuestion, mode: Mode, current: string | undefined) => (
    <button onClick={() => { setPicking({ qq, mode }); setChoice(current ?? null) }} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left ${current ? 'bg-white/5' : mode === 'voorspellen' ? 'bg-orange-500' : 'bg-ice-400 text-navy-900'}`}>
      {current ? (
        <>
          <Avatar p={byId.get(current)} size={30} />
          <span className="flex-1 font-semibold">{byId.get(current)?.name}</span>
          <span className="flex items-center gap-1 text-xs text-emerald-300"><Check size={14} /> wijzigen</span>
        </>
      ) : (
        <span className="w-full text-center font-semibold">{mode === 'voorspellen' ? 'Voorspel' : 'Wie was het echt?'}</span>
      )}
    </button>
  )

  return (
    <div>
      <PageHeader title="Ochtendvragen" subtitle={`Voorspel de dag · ${points} pt per goede voorspelling`} icon={<Sunrise className="text-orange-400" />} />
      <div className="card mb-4 p-4 text-sm text-white/70">
        <p className="mb-1 font-semibold text-white">Hoe werkt het? 🔮</p>
        <p>Elke ochtend voorspel je tot <b>{deadline}</b> uur wie het vandaag wordt. Daarna stemt de groep wie het écht was: vanaf <b>17:00</b>, of voor vragen over de volgende ochtend (kater, ontbijt) vanaf <b>07:00</b> de ochtend erna. Stemmen kan tot <b>{resultDeadline}</b> uur de volgende dag. Klopt jouw voorspelling, dan krijg je <b className="text-orange-400">{points} punten</b>.</p>
        <p className="mt-1 text-xs text-white/50">Op de laatste dag vallen de vragen over de volgende ochtend weg, zodat alles vóór de finale bekend is.</p>
        {beforeTrip && <p className="mt-1">Het begint op {settings ? formatDay(settings.trip_start) : 'de eerste dag'}.</p>}
      </div>
      {showYesterdayBanner && (
        <button onClick={() => setDay(yesterday)} className="mb-3 w-full rounded-2xl bg-ice-400 px-4 py-3 text-left font-bold text-navy-900">
          🗳️ Stem nog wie het gisteren écht was →
        </button>
      )}
      {pastDays.length > 0 && <Tabs value={day} onChange={setDay} options={pastDays.map((d) => ({ value: d, label: d === today ? 'Vandaag' : d === yesterday ? 'Gisteren' : formatDay(d) }))} />}
      {!qs.data ? (
        <Spinner />
      ) : list.length === 0 ? (
        <Empty icon="☕" text="Er zijn geen ochtendvragen actief." />
      ) : (
        <>
          {pastDays.length > 0 && (
            <div className="card mb-3 flex flex-wrap items-center gap-3 p-4 text-sm">
              {predictOpen ? (
                <span className="chip bg-emerald-500/20 text-emerald-300">Voorspellen tot {deadline}</span>
              ) : resultOpen ? (
                <span className="chip bg-ice-400/20 text-ice-200">Uitslag stemmen</span>
              ) : final ? (
                <span className="chip bg-gold/20 text-gold">Uitslag bekend</span>
              ) : (
                <span className="chip bg-white/10"><Lock size={12} /> Wacht op de uitslag</span>
              )}
              <span className="flex items-center gap-1.5 text-white/70"><Users size={15} /> {predCount}/{active} voorspeld</span>
              {(resultOpen || final) && <span className="text-white/70">{voters}/{active} stemden over de uitslag</span>}
            </div>
          )}
          <div className="grid gap-2">
            {list.map((qq) => {
              const my = mine.get(qq.id)
              const myVote = myVotes.get(qq.id)
              const res = totals.filter((r) => r.question_id === qq.id).sort((a, b) => b.votes - a.votes)
              const top = res[0]?.votes ?? 0
              const winners = res.filter((r) => r.votes === top && top > 0).map((r) => r.pick_id)
              const right = preds.filter((p) => p.question_id === qq.id && winners.includes(p.answer_id))
              return (
                <div key={qq.id} className="card p-4">
                  <p className="mb-2 font-bold">{qq.question}</p>
                  {predictOpen && pickButton(qq, 'voorspellen', my)}
                  {!predictOpen && resOpenQ(qq, day) && (
                    <>
                      {my && <p className="mb-2 text-xs text-white/60">Jij voorspelde: <b className="text-white">{byId.get(my)?.name}</b></p>}
                      {pickButton(qq, 'uitslag', myVote)}
                    </>
                  )}
                  {!predictOpen && !resOpenQ(qq, day) && final && (
                    winners.length ? (
                      <div>
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          {winners.map((w) => (
                            <span key={w} className="flex items-center gap-2 rounded-full bg-gold/20 py-1 pl-1 pr-3 font-bold text-gold">
                              <Avatar p={byId.get(w)} size={28} ring="gold" /> {byId.get(w)?.name}
                            </span>
                          ))}
                          <span className="text-xs text-white/50">{top} stem{top === 1 ? '' : 'men'}</span>
                        </div>
                        {my && (
                          <p className={`mb-1 flex items-center gap-1 text-sm font-semibold ${winners.includes(my) ? 'text-emerald-300' : 'text-white/60'}`}>
                            {winners.includes(my) ? <Check size={15} /> : <X size={15} />} Jij voorspelde {byId.get(my)?.name}{winners.includes(my) ? ` · +${points} pt` : ''}
                          </p>
                        )}
                        <p className="text-xs text-white/50">{right.length ? `Goed voorspeld: ${right.map((p) => (p.participant_id === meId ? 'jij' : byId.get(p.participant_id)?.name)).join(', ')}` : 'Niemand had het goed.'}</p>
                      </div>
                    ) : (
                      <p className="text-sm text-white/50">Er is niet over de uitslag gestemd.</p>
                    )
                  )}
                  {!predictOpen && !resOpenQ(qq, day) && !final && (
                    <p className="text-sm text-white/60">{!beforeTrip && <span className="mb-1 block text-xs text-white/40">Stemmen over de uitslag {qq.about_tomorrow ? 'vanaf 07:00 morgenochtend' : 'vanaf 17:00'}.</span>}{my ? <>Jij voorspelde: <b className="text-white">{byId.get(my)?.name}</b></> : beforeTrip ? 'Nog niet begonnen.' : 'Je hebt niets voorspeld.'}</p>
                  )}
                </div>
              )
            })}
          </div>
          <p className="mt-4 px-1 text-center text-xs text-white/40">Je mag ook jezelf kiezen. Wat iemand voorspelde blijft geheim tot de uitslag bekend is.</p>
        </>
      )}
      <Modal open={!!picking} onClose={() => setPicking(null)} title={picking ? (picking.mode === 'uitslag' ? `Wie was het echt? ${picking.qq.question}` : picking.qq.question) : ''}>
        <ParticipantPicker participants={participants} selected={choice ? [choice] : []} onToggle={setChoice} />
        <button className="btn-primary mt-4 w-full" disabled={!choice} onClick={save}>Opslaan</button>
      </Modal>
    </div>
  )
}
