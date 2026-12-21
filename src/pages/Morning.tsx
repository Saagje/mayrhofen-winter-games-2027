import { useEffect, useState } from 'react'
import { Sunrise, Check, Users, Lock } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive, useNow } from '../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../lib/supabase'
import type { MorningQuestion } from '../lib/types'
import { Avatar, Empty, Modal, PageHeader, Spinner, Tabs, toast } from '../components/ui'
import { ParticipantPicker } from '../components/ParticipantPicker'
import { formatDay } from '../lib/time'

type Result = { question_id: string; answer_id: string; votes: number }

/** Is de ochtendronde van vandaag nog open? (zelfde regel als in de database) */
export function morningOpen(today: string, start: string, end: string, deadline: string, now: number) {
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Vienna', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(now))
  return today > start && today <= end && hm < deadline.slice(0, 5)
}

export default function Morning() {
  const { settings, today, days, participants, byId } = useApp()
  const now = useNow(30_000)
  const morningDays = days.slice(1)
  const pastDays = morningDays.filter((d) => d <= today)
  const [day, setDay] = useState(pastDays.includes(today) ? today : pastDays[pastDays.length - 1] ?? morningDays[0])
  const deadline = settings?.morning_deadline?.slice(0, 5) ?? '12:00'
  const open = !!settings && day === today && morningOpen(today, settings.trip_start, settings.trip_end, deadline, now)

  const qs = useLive(['morning_questions'], async () => (await q(supabase.from('morning_questions').select('*').eq('active', true).order('sort'))) as MorningQuestion[])
  const [mine, setMine] = useState<Map<string, string>>(new Map())
  const [results, setResults] = useState<Result[] | null>(null)
  const [count, setCount] = useState(0)
  const [picking, setPicking] = useState<MorningQuestion | null>(null)
  const [choice, setChoice] = useState<string | null>(null)

  async function load() {
    if (!day) return
    const [m, r, c] = await Promise.all([
      rpc<{ question_id: string; answer_id: string }[]>('my_morning_answers', { p_day: day }),
      rpc<Result[]>('morning_results', { p_day: day }),
      rpc<number>('morning_participation', { p_day: day }),
    ])
    setMine(new Map(m.map((x) => [x.question_id, x.answer_id])))
    setResults(r)
    setCount(c)
  }
  useEffect(() => {
    load().catch(() => {})
    const t = window.setInterval(() => load().catch(() => {}), 20_000)
    return () => window.clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, open])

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
  const list = qs.data ?? []
  const done = list.filter((x) => mine.has(x.id)).length
  const beforeTrip = !settings || today <= settings.trip_start

  return (
    <div>
      <PageHeader title="Ochtendvragen" subtitle="Elke ochtend invullen" icon={<Sunrise className="text-orange-400" />} />
      {beforeTrip && (
        <div className="card mb-4 p-4 text-sm text-white/70">
          ☀️ Vanaf <b>{morningDays[0] ? formatDay(morningDays[0]) : 'dag 2'}</b> staan hier elke ochtend de vragen over de avond ervoor klaar. Invullen kan tot <b>{deadline}</b> uur; daarna verschijnt de uitslag.
        </div>
      )}
      {pastDays.length > 0 && <Tabs value={day} onChange={setDay} options={pastDays.map((d) => ({ value: d, label: d === today ? 'Vandaag' : formatDay(d) }))} />}
      {!qs.data ? (
        <Spinner />
      ) : list.length === 0 ? (
        <Empty icon="☕" text="Er zijn geen ochtendvragen actief." />
      ) : (
        <>
          {pastDays.length > 0 && (
            <div className="card mb-3 flex items-center gap-3 p-4 text-sm">
              {open ? <span className="chip bg-emerald-500/20 text-emerald-300">Open tot {deadline}</span> : <span className="chip bg-white/10"><Lock size={12} /> Gesloten</span>}
              <span className="flex items-center gap-1.5 text-white/70"><Users size={15} /> {count}/{active} ingevuld</span>
              {open && <span className="ml-auto font-semibold text-ice-200">Jij: {done}/{list.length}</span>}
            </div>
          )}
          <div className="grid gap-2">
            {list.map((qq) => {
              const my = mine.get(qq.id)
              const res = (results ?? []).filter((r) => r.question_id === qq.id).sort((a, b) => b.votes - a.votes)
              const top = res[0]?.votes ?? 0
              const winners = res.filter((r) => r.votes === top && top > 0)
              return (
                <div key={qq.id} className="card p-4">
                  <p className="mb-2 font-bold">{qq.question}</p>
                  {open ? (
                    <button onClick={() => { setPicking(qq); setChoice(my ?? null) }} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left ${my ? 'bg-white/5' : 'bg-orange-500'}`}>
                      {my ? (
                        <>
                          <Avatar p={byId.get(my)} size={30} />
                          <span className="flex-1 font-semibold">{byId.get(my)?.name}</span>
                          <span className="flex items-center gap-1 text-xs text-emerald-300"><Check size={14} /> wijzigen</span>
                        </>
                      ) : (
                        <span className="w-full text-center font-semibold">Kies iemand</span>
                      )}
                    </button>
                  ) : winners.length ? (
                    <div>
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        {winners.map((w) => (
                          <span key={w.answer_id} className="flex items-center gap-2 rounded-full bg-gold/20 py-1 pl-1 pr-3 font-bold text-gold">
                            <Avatar p={byId.get(w.answer_id)} size={28} ring="gold" /> {byId.get(w.answer_id)?.name}
                          </span>
                        ))}
                        <span className="text-xs text-white/50">{top} stem{top === 1 ? '' : 'men'}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-xs text-white/60">
                        {res.slice(winners.length, winners.length + 4).map((r) => <span key={r.answer_id} className="rounded-full bg-white/5 px-2 py-0.5">{byId.get(r.answer_id)?.name} ({r.votes})</span>)}
                        {my && <span className="rounded-full bg-white/5 px-2 py-0.5">Jij koos: {byId.get(my)?.name}</span>}
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-white/50">{beforeTrip ? 'Nog niet begonnen.' : 'Geen antwoorden.'}</p>
                  )}
                </div>
              )
            })}
          </div>
          <p className="mt-4 px-1 text-center text-xs text-white/40">Je mag ook jezelf kiezen. Wie wat koos blijft geheim; na {deadline} uur ziet iedereen de uitslag. Puur voor de lol: hier zijn geen punten mee te verdienen.</p>
        </>
      )}
      <Modal open={!!picking} onClose={() => setPicking(null)} title={picking?.question}>
        <ParticipantPicker participants={participants} selected={choice ? [choice] : []} onToggle={setChoice} />
        <button className="btn-primary mt-4 w-full" disabled={!choice} onClick={save}>Opslaan</button>
      </Modal>
    </div>
  )
}

