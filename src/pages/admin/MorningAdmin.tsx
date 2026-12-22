import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, q, rpc, errMsg } from '../../lib/supabase'
import { formatDay } from '../../lib/time'
import type { MorningQuestion } from '../../lib/types'
import { Section, toast, useConfirm } from '../../components/ui'

export function MorningAdmin() {
  const { settings, days, today } = useApp()
  const [pts, setPts] = useState<number | null>(null)
  const pointsValue = pts ?? settings?.morning_points ?? 2
  async function savePoints(n: number) {
    setPts(n)
    const r = await supabase.from('settings').update({ morning_points: n }).eq('id', 1)
    if (r.error) toast(errMsg(r.error), 'err')
    else toast(`${n} punt${n === 1 ? '' : 'en'} per goede voorspelling`)
  }
  async function closeDay(d: string) {
    if (!(await confirm.ask(`De uitslag van ${formatDay(d)} nu vastzetten? Daarna kan er niet meer over gestemd worden en tellen de punten.`))) return
    try {
      await rpc('admin_close_morning_day', { p_day: d })
      toast('Uitslag vastgezet')
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }
  const confirm = useConfirm()
  const data = useLive(['morning_questions'], async () => (await q(supabase.from('morning_questions').select('*').order('sort'))) as MorningQuestion[])
  const [text, setText] = useState('')
  const [deadline, setDeadline] = useState(settings?.morning_deadline?.slice(0, 5) ?? '10:00')
  const [resDeadline, setResDeadline] = useState(settings?.morning_result_deadline?.slice(0, 5) ?? '12:00')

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
    const r = await supabase.from('settings').update({ morning_deadline: deadline, morning_result_deadline: resDeadline }).eq('id', 1)
    if (r.error) toast(errMsg(r.error), 'err')
    else toast('Tijden opgeslagen')
  }

  return (
    <div>
      {confirm.node}
      <Section title="Ochtendvragen (voorspellingen voor de dag)">
        <div className="card divide-y divide-white/5">
          {(data.data ?? []).map((m) => (
            <div key={m.id} className={`flex items-center gap-2 px-3 py-2 ${m.active ? '' : 'opacity-50'}`}>
              <input className="input flex-1 py-2" defaultValue={m.question} onBlur={(e) => e.target.value.trim() !== m.question && update(m, { question: e.target.value.trim() })} />
              <button title="Gaat over de volgende ochtend: stemmen pas vanaf 07:00 de dag erna, valt weg op de laatste dag" className={`btn btn-sm ${m.about_tomorrow ? 'bg-ice-400/20 text-ice-200' : 'bg-white/10 text-white/50'}`} onClick={() => update(m, { about_tomorrow: !m.about_tomorrow })}>Morgen</button>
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
      <Section title="Uitslag eerder vastzetten">
        <div className="card p-4 text-sm">
          <p className="mb-2 text-white/70">Normaal staat de uitslag van een dag vast om de sluitingstijd de ochtend erna. Wil je hem eerder vastzetten, bijvoorbeeld tijdens de finaleavond? Tik dan op de dag.</p>
          <div className="flex flex-wrap gap-2">
            {days.slice(0, -1).filter((d) => d <= today).map((d) => <button key={d} className="btn-ghost btn-sm" onClick={() => closeDay(d)}>{formatDay(d)}</button>)}
            {days.slice(0, -1).filter((d) => d <= today).length === 0 && <span className="text-white/50">Kan vanaf de eerste vakantiedag.</span>}
          </div>
        </div>
      </Section>
      <Section title="Tijden (Oostenrijkse tijd)">
        <div className="card space-y-3 p-4 text-sm">
          <label className="block"><span className="label">Voorspellen kan tot</span><input type="time" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
          <label className="block"><span className="label">Stemmen over de uitslag van gisteren kan tot</span><input type="time" className="input" value={resDeadline} onChange={(e) => setResDeadline(e.target.value)} /></label>
          <button className="btn-ghost w-full" onClick={saveDeadline}>Opslaan</button>
        </div>
      </Section>
    </div>
  )
}
