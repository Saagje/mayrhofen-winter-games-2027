import { useEffect, useState } from 'react'
import { Sunrise, Check, Users, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive, useNow } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { MorningQuestion } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, Tabs, toast } from '../components/ui'
import { ParticipantPicker } from '../components/ParticipantPicker'
import { addDays, formatDay } from '../lib/time'

type Pred = { question_id: string; participant_id: string; answer_id: string }
type Correct = { question_id: string; correct_ids: string[] }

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

export default function Morning() {
  const { settings, today, days, participants, byId, meId } = useApp()
  const now = useNow(30_000)
  const predDays = days.slice(0, -1)
  const pastDays = predDays.filter((d) => d <= today)
  const deadline = settings?.morning_deadline?.slice(0, 5) ?? '10:00'
  const points = settings?.morning_points ?? 2
  const [day, setDay] = useState(pastDays.includes(today) ? today : pastDays[pastDays.length - 1] ?? predDays[0])
  const predictOpen = !!settings && day === today && morningOpen(today, settings.trip_start, settings.trip_end, deadline, now)

  const qs = useLive(['morning_questions', 'morning_correct'], async () => {
    const [list, cs] = await Promise.all([
      q(supabase.from('morning_questions').select('*').eq('active', true).order('sort')),
      q(supabase.from('morning_correct').select('question_id,correct_ids').eq('day', day || '1900-01-01')),
    ])
    return { list: list as MorningQuestion[], cs: cs as Correct[] }
  }, [day])

  const [mine, setMine] = useState<Map<string, string>>(new Map())
  const [preds, setPreds] = useState<Pred[]>([])
  const [predCount, setPredCount] = useState(0)
  const [picking, setPicking] = useState<MorningQuestion | null>(null)
  const [choice, setChoice] = useState<string | null>(null)

  async function load() {
    if (!day) return
    const [m, p, c] = await Promise.all([
      rpc<{ question_id: string; answer_id: string }[]>('my_morning_answers', { p_day: day }),
      rpc<Pred[]>('morning_predictions', { p_day: day }),
      rpc<number>('morning_participation', { p_day: day }),
    ])
    setMine(new Map(m.map((x) => [x.question_id, x.answer_id])))
    setPreds(p)
    setPredCount(c)
  }
  const correctKey = (qs.data?.cs ?? []).map((c) => c.question_id + c.correct_ids.join()).join('|')
  useEffect(() => {
    load().catch(() => {})
    const t = window.setInterval(() => load().catch(() => {}), 30_000)
    return () => window.clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, predictOpen, correctKey])

  async function save() {
    if (!picking || !choice) return
    try {
      await rpc('save_morning_answer', { p_day: day, p_question: picking.id, p_answer: choice })
      setPicking(null)
      await load()
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }

  const active = participants.filter((p) => p.active).length
  const list = settings ? (qs.data?.list ?? []).filter((qq) => questionOnDay(qq, day, settings.trip_end)) : qs.data?.list ?? []
  const beforeTrip = !settings || today < settings.trip_start
  const yesterday = addDays(today, -1)

  return (
    <div>
      <PageHeader title="Ochtendvragen" subtitle={`Voorspel de dag · ${points} pt per goede voorspelling`} icon={<Sunrise className="text-orange-400" />} />
      <div className="card mb-4 p-4 text-sm text-white/70">
        <p className="mb-1 font-semibold text-white">Hoe werkt het? 🔮</p>
        <p>Elke ochtend voorspel je tot <b>{deadline}</b> uur wie het vandaag wordt. Daarna vult de beheerder in wie het écht was. Klopt jouw voorspelling, dan krijg je <b className="text-orange-400">{points} punten</b>.</p>
        <p className="mt-1 text-xs text-white/50">Op de laatste dag vallen de vragen over de volgende ochtend weg, zodat alles vóór de finale bekend is.</p>
        {beforeTrip && <p className="mt-1">Het begint op {settings ? formatDay(settings.trip_start) : 'de eerste dag'}.</p>}
      </div>
      {pastDays.length > 0 && <Tabs value={day} onChange={setDay} options={pastDays.map((d) => ({ value: d, label: d === today ? 'Vandaag' : d === yesterday ? 'Gisteren' : formatDay(d) }))} />}
      {!qs.data ? (
        <Spinner />
      ) : list.length === 0 ? (
        <Empty icon="☕" text="Er zijn geen ochtendvragen actief." />
      ) : (
        <>
          {pastDays.length > 0 && (
            <div className="card mb-3 flex flex-wrap items-center gap-3 p-4 text-sm">
              {predictOpen ? <span className="chip bg-emerald-500/20 text-emerald-300">Voorspellen tot {deadline}</span> : <span className="chip bg-white/10">Voorspellen gesloten</span>}
              <span className="flex items-center gap-1.5 text-white/70"><Users size={15} /> {predCount}/{active} voorspeld</span>
            </div>
          )}
          <div className="grid gap-2">
            {list.map((qq) => {
              const my = mine.get(qq.id)
              const correct = qs.data!.cs.find((c) => c.question_id === qq.id)?.correct_ids ?? []
              const right = preds.filter((p) => p.question_id === qq.id && correct.includes(p.answer_id))
              return (
                <div key={qq.id} className="card p-4">
                  <p className="mb-2 font-bold">{qq.question}</p>
                  {predictOpen ? (
                    <button onClick={() => { setPicking(qq); setChoice(my ?? null) }} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left ${my ? 'bg-white/5' : 'bg-orange-500'}`}>
                      {my ? (
                        <>
                          <Avatar p={byId.get(my)} size={30} />
                          <span className="flex-1 font-semibold">{byId.get(my)?.name}</span>
                          <span className="flex items-center gap-1 text-xs text-emerald-300"><Check size={14} /> wijzigen</span>
                        </>
                      ) : (
                        <span className="w-full text-center font-semibold">Voorspel</span>
                      )}
                    </button>
                  ) : correct.length ? (
                    <div>
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        {correct.map((w) => (
                          <span key={w} className="flex items-center gap-2 rounded-full bg-gold/20 py-1 pl-1 pr-3 font-bold text-gold">
                            <Avatar p={byId.get(w)} size={28} ring="gold" /> {byId.get(w)?.name}
                          </span>
                        ))}
                      </div>
                      {my && (
                        <p className={`mb-1 flex items-center gap-1 text-sm font-semibold ${correct.includes(my) ? 'text-emerald-300' : 'text-white/60'}`}>
                          {correct.includes(my) ? <Check size={15} /> : <X size={15} />} Jij voorspelde {byId.get(my)?.name}{correct.includes(my) ? ` · +${points} pt` : ''}
                        </p>
                      )}
                      <p className="text-xs text-white/50">{right.length ? `Goed voorspeld: ${right.map((p) => (p.participant_id === meId ? 'jij' : byId.get(p.participant_id)?.name)).join(', ')}` : 'Niemand had het goed.'}</p>
                    </div>
                  ) : (
                    <p className="text-sm text-white/60">
                      {beforeTrip ? 'Nog niet begonnen.' : (
                        <>
                          {my ? <>Jij voorspelde: <b className="text-white">{byId.get(my)?.name}</b></> : 'Je hebt niets voorspeld.'}
                          <span className="mt-1 block text-xs text-white/40">Wacht op het antwoord van de beheerder.</span>
                        </>
                      )}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
          <p className="mt-4 px-1 text-center text-xs text-white/40">Je mag ook jezelf kiezen. Wat iemand voorspelde blijft geheim tot het antwoord is ingevuld.</p>
        </>
      )}
      <Modal open={!!picking} onClose={() => setPicking(null)} title={picking?.question ?? ''}>
        <ParticipantPicker participants={participants} selected={choice ? [choice] : []} onToggle={setChoice} />
        <button className="btn-primary mt-4 w-full" disabled={!choice} onClick={save}>Opslaan</button>
      </Modal>
    </div>
  )
}
