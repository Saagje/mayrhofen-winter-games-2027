import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, q, errMsg } from '../../lib/supabase'
import type { MorningQuestion } from '../../lib/types'
import { Section, toast, useConfirm } from '../../components/ui'

export function MorningAdmin() {
  const { settings } = useApp()
  const confirm = useConfirm()
  const data = useLive(['morning_questions'], async () => (await q(supabase.from('morning_questions').select('*').order('sort'))) as MorningQuestion[])
  const [text, setText] = useState('')
  const [deadline, setDeadline] = useState(settings?.morning_deadline?.slice(0, 5) ?? '12:00')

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
    else toast('Sluitingstijd opgeslagen')
  }

  return (
    <div>
      {confirm.node}
      <Section title="Ochtendvragen (elke dag vanaf dag 2)">
        <div className="card divide-y divide-white/5">
          {(data.data ?? []).map((m) => (
            <div key={m.id} className={`flex items-center gap-2 px-3 py-2 ${m.active ? '' : 'opacity-50'}`}>
              <input className="input flex-1 py-2" defaultValue={m.question} onBlur={(e) => e.target.value.trim() !== m.question && update(m, { question: e.target.value.trim() })} />
              <button className={`btn btn-sm ${m.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10'}`} onClick={() => update(m, { active: !m.active })}>{m.active ? 'Aan' : 'Uit'}</button>
              <button className="p-1.5 text-red-300" onClick={() => remove(m)} aria-label="Verwijderen"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
        <form onSubmit={add} className="mt-3 flex gap-2">
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Nieuwe vraag, bv. Wie…?" maxLength={200} />
          <button className="btn-primary">+</button>
        </form>
        <p className="mt-2 px-1 text-xs text-white/40">Tekst aanpassen: klik in het veld, typ en tik ernaast. Alle actieve vragen verschijnen elke ochtend.</p>
      </Section>
      <Section title="Sluitingstijd (Oostenrijkse tijd)">
        <div className="card flex gap-2 p-4">
          <input type="time" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          <button className="btn-ghost" onClick={saveDeadline}>Opslaan</button>
        </div>
      </Section>
    </div>
  )
}
