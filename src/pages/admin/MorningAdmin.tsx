import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../../lib/supabase'
import { formatDay } from '../../lib/time'
import type { MorningQuestion } from '../../lib/types'
import { Avatar, Modal, Section, Tabs, toast, useConfirm } from '../../components/ui'
import { ParticipantPicker } from '../../components/ParticipantPicker'
import { questionOnDay } from '../Morning'

export function MorningAdmin() {
  const { settings } = useApp()
  const [pts, setPts] = useState<number | null>(null)
  const pointsValue = pts ?? settings?.morning_points ?? 2
  async function savePoints(n: number) {
    setPts(n)
    const r = await supabase.from('settings').update({ morning_points: n }).eq('id', 1)
    if (r.error) toast(errMsg(r.error), 'err')
    else toast(`${n} punt${n === 1 ? '' : 'en'} per goede voorspelling`)
  }
  const confirm = useConfirm()
  const data = useLive(['morning_questions'], async () => (await q(supabase.from('morning_questions').select('*').order('sort'))) as MorningQuestion[])
  const [text, setText] = useState('')
  const [deadline, setDeadline] = useState(settings?.morning_deadline?.slice(0, 5) ?? '10:00')

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (text.trim().length < 3) return
    const r = await supabase.from('morning_questions').insert({ question: text.trim(), sort: (data.data?.length ?? 0) + 1 })
    if (r.error) return toast(errMsg(r.error), 'err')
    setText('')
    data.reload()
  }
  async function update(m: MorningQuestion, patch: Partial<MorningQuestion>) {
    const r = await supabase.from('morning_questions').update(patch).eq('id', m.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function remove(m: MorningQuestion) {
    if (!(await confirm.ask(`“${m.question}” verwijderen, inclusief alle antwoorden? Tip: je kunt hem ook gewoon uitzetten.`))) return
    const r = await supabase.from('morning_questions').delete().eq('id', m.id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }
  async function saveDeadline() {
    const r = await supabase.from('settings').update({ morning_deadline: deadline }).eq('id', 1)
    if (r.error) toast(errMsg(r.error), 'err')
    else toast('Tijden opgeslagen')
  }

  return (
    <div>
      {confirm.node}
      <MorningAnswers />
      <Section title="Ochtendvragen (voorspellingen voor de dag)">
        <div className="card divide-y divide-white/5">
          {(data.data ?? []).map((m) => (
            <div key={m.id} className={`flex items-center gap-2 px-3 py-2 ${m.active ? '' : 'opacity-50'}`}>
              <input className="input flex-1 py-2" defaultValue={m.question} onBlur={(e) => e.target.value.trim() !== m.question && update(m, { question: e.target.value.trim() })} />
              <button title="Gaat over de volgende ochtend: valt weg op de laatste dag, zodat alles vóór de finale bekend is" className={`btn btn-sm ${m.about_tomorrow ? 'bg-ice-400/20 text-ice-200' : 'bg-white/10 text-white/50'}`} onClick={() => update(m, { about_tomorrow: !m.about_tomorrow })}>Morgen</button>
              <button className={`btn btn-sm ${m.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10'}`} onClick={() => update(m, { active: !m.active })}>{m.active ? 'Aan' : 'Uit'}</button>
              <button className="p-1.5 text-red-300" onClick={() => remove(m)} aria-label="Verwijderen"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
        <form onSubmit={add} className="mt-3 flex gap-2">
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Nieuwe vraag, bv. Wie…?" maxLength={200} />
          <button className="btn-primary">+</button>
        </form>
        <p className="mt-2 px-1 text-xs text-white/40">Tekst aanpassen: klik in het veld, typ en tik ernaast. Alle actieve vragen verschijnen elke ochtend, van de eerste dag t/m de dag vóór vertrek. "Morgen" = de vraag gaat over de volgende ochtend.</p>
      </Section>
      <Section title="Punten per goede voorspelling">
        <div className="card flex gap-2 p-4">
          {[0, 1, 2, 3, 5].map((n) => (
            <button key={n} onClick={() => savePoints(n)} className={`btn btn-sm flex-1 ${pointsValue === n ? 'bg-orange-500' : 'bg-white/10'}`}>{n}</button>
          ))}
        </div>
      </Section>
      <Section title="Tijden (Oostenrijkse tijd)">
        <div className="card space-y-3 p-4 text-sm">
          <label className="block"><span className="label">Voorspellen kan tot</span><input type="time" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
          <button className="btn-ghost w-full" onClick={saveDeadline}>Opslaan</button>
        </div>
      </Section>
    </div>
  )
}

/** Per dag en per vraag het juiste antwoord invullen. Corrigeren kan altijd; leeg opslaan haalt het antwoord weg. */
function MorningAnswers() {
  const { settings, days, today, participants, byId } = useApp()
  const predDays = days.slice(0, -1).filter((d) => d <= today)
  const [day, setDay] = useState(predDays.includes(addDaysLocal(today, -1)) ? addDaysLocal(today, -1) : predDays[predDays.length - 1] ?? '')
  const data = useLive(['morning_questions', 'morning_correct'], async () => {
    const [qs, cs] = await Promise.all([
      q(supabase.from('morning_questions').select('*').eq('active', true).order('sort')),
      q(supabase.from('morning_correct').select('*').eq('day', day || '1900-01-01')),
    ])
    return { qs: qs as MorningQuestion[], cs: cs as { question_id: string; correct_ids: string[] }[] }
  }, [day])
  const [editing, setEditing] = useState<MorningQuestion | null>(null)
  const [sel, setSel] = useState<string[]>([])
  async function save(ids: string[]) {
    if (!editing) return
    try {
      await rpc('admin_set_morning_answer', { p_day: day, p_question: editing.id, p_ids: ids })
      toast(ids.length ? 'Antwoord opgeslagen, punten zijn bijgewerkt' : 'Antwoord weggehaald')
      setEditing(null)
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }
  const qs = (data.data?.qs ?? []).filter((x) => !settings || questionOnDay(x, day, settings.trip_end))
  return (
    <Section title="Juiste antwoorden invullen">
      {predDays.length === 0 ? (
        <div className="card p-4 text-sm text-white/60">Vanaf de eerste vakantiedag vul je hier per dag in wie het echt was.</div>
      ) : (
        <>
          <Tabs value={day} onChange={setDay} options={predDays.map((d) => ({ value: d, label: d === today ? 'Vandaag' : formatDay(d) }))} />
          <div className="card divide-y divide-white/5">
            {qs.map((qq) => {
              const c = data.data?.cs.find((x) => x.question_id === qq.id)
              return (
                <button key={qq.id} className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => { setEditing(qq); setSel(c?.correct_ids ?? []) }}>
                  <span className="flex-1 text-sm font-semibold">{qq.question}</span>
                  {c ? (
                    <span className="flex -space-x-2">{c.correct_ids.map((id) => <Avatar key={id} p={byId.get(id)} size={28} />)}</span>
                  ) : (
                    <span className="rounded-full bg-orange-500 px-3 py-1 text-xs font-bold">Invullen</span>
                  )}
                </button>
              )
            })}
          </div>
          <p className="mt-2 px-1 text-xs text-white/40">Tik op een vraag, kies wie het was (bij een gelijke stand meerdere namen) en sla op. Iedereen die dat voorspelde krijgt meteen de punten. Fout gemaakt? Tik er opnieuw op en pas het aan. Je ziet de voorspellingen pas nadat je het antwoord hebt ingevuld.</p>
        </>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `${formatDay(day)}: ${editing.question}` : ''}>
        <ParticipantPicker participants={participants} selected={sel} multi onToggle={(id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))} />
        <button className="btn-primary mt-4 w-full" disabled={sel.length === 0} onClick={() => save(sel)}>Opslaan</button>
        {data.data?.cs.some((x) => x.question_id === editing?.id) && <button className="btn-ghost mt-2 w-full" onClick={() => save([])}>Antwoord weghalen</button>}
      </Modal>
    </Section>
  )
}

function addDaysLocal(day: string, n: number) {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
