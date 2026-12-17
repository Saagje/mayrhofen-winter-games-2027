import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, q, errMsg } from '../../lib/supabase'
import type { Award, Bonus } from '../../lib/types'
import { Avatar, Section, toast, useConfirm } from '../../components/ui'
import { formatDay } from '../../lib/time'

export function PointsAdmin() {
  const { participants, byId, days, today } = useApp()
  const active = participants.filter((p) => p.active)
  const confirm = useConfirm()
  const data = useLive(['bonus_points', 'awards'], async () => {
    const [b, a] = await Promise.all([q(supabase.from('bonus_points').select('*').order('created_at', { ascending: false })), q(supabase.from('awards').select('*').order('created_at', { ascending: false }))])
    return { bonus: b as Bonus[], awards: a as Award[] }
  })
  const dayDefault = days.includes(today) ? today : days[0]
  const [bonus, setBonus] = useState({ pid: active[0]?.id ?? '', points: '5', reason: '', day: dayDefault })
  const [award, setAward] = useState({ pid: active[0]?.id ?? '', title: '', emoji: '🏆', points: '0', day: dayDefault })

  async function addBonus(e: React.FormEvent) {
    e.preventDefault()
    const points = parseInt(bonus.points, 10)
    if (!points) return toast('Vul een aantal punten in (mag negatief zijn)', 'err')
    const r = await supabase.from('bonus_points').insert({ participant_id: bonus.pid, points, reason: bonus.reason.trim(), day: bonus.day })
    if (r.error) return toast(errMsg(r.error), 'err')
    toast(`${points > 0 ? '+' : ''}${points} punten voor ${byId.get(bonus.pid)?.name}`)
    setBonus({ ...bonus, reason: '' })
    data.reload()
  }
  async function addAward(e: React.FormEvent) {
    e.preventDefault()
    const r = await supabase.from('awards').insert({ participant_id: award.pid, title: award.title.trim(), emoji: award.emoji || '🏆', points: parseInt(award.points, 10) || 0, day: award.day })
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Award uitgereikt 🏆')
    setAward({ ...award, title: '' })
    data.reload()
  }
  async function del(table: 'bonus_points' | 'awards', id: string, label: string) {
    if (!(await confirm.ask(`${label} verwijderen?`))) return
    const r = await supabase.from(table).delete().eq('id', id)
    if (r.error) toast(errMsg(r.error), 'err')
    data.reload()
  }

  const daySelect = (value: string, onChange: (v: string) => void) => (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      {[...new Set([...days, today])].sort().map((d) => <option key={d} value={d}>{formatDay(d)}</option>)}
    </select>
  )

  return (
    <div>
      {confirm.node}
      <Section title="Bonuspunten toekennen of aftrekken">
        <form onSubmit={addBonus} className="card space-y-3 p-4">
          <select className="input" value={bonus.pid} onChange={(e) => setBonus({ ...bonus, pid: e.target.value })}>
            {active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input className="input" inputMode="numeric" value={bonus.points} onChange={(e) => setBonus({ ...bonus, points: e.target.value.replace(/[^-\d]/g, '') })} placeholder="Punten (bv. 5 of -3)" />
            {daySelect(bonus.day, (v) => setBonus({ ...bonus, day: v }))}
          </div>
          <input className="input" value={bonus.reason} onChange={(e) => setBonus({ ...bonus, reason: e.target.value })} placeholder="Reden (verplicht)" required minLength={2} maxLength={200} />
          <button className="btn-primary w-full">Opslaan</button>
        </form>
        <div className="card mt-3 divide-y divide-white/5">
          {(data.data?.bonus ?? []).map((b) => (
            <div key={b.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <Avatar p={byId.get(b.participant_id)} size={28} />
              <span className="flex-1"><b>{byId.get(b.participant_id)?.name}</b> · {b.reason} <span className="text-white/40">({formatDay(b.day)})</span></span>
              <b className={b.points > 0 ? 'text-emerald-400' : 'text-red-400'}>{b.points > 0 ? '+' : ''}{b.points}</b>
              <button onClick={() => del('bonus_points', b.id, 'Deze bonus')} className="p-1 text-white/40" aria-label="Verwijderen"><Trash2 size={14} /></button>
            </div>
          ))}
          {data.data?.bonus.length === 0 && <p className="p-3 text-center text-sm text-white/50">Nog geen bonuspunten.</p>}
        </div>
      </Section>

      <Section title="Extra award / trofee uitreiken">
        <form onSubmit={addAward} className="card space-y-3 p-4">
          <select className="input" value={award.pid} onChange={(e) => setAward({ ...award, pid: e.target.value })}>
            {active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <div className="grid grid-cols-[5rem_1fr] gap-3">
            <input className="input text-center" value={award.emoji} onChange={(e) => setAward({ ...award, emoji: e.target.value })} maxLength={4} />
            <input className="input" value={award.title} onChange={(e) => setAward({ ...award, title: e.target.value })} placeholder="Bv. Eerste op de piste" required minLength={2} maxLength={80} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input className="input" inputMode="numeric" value={award.points} onChange={(e) => setAward({ ...award, points: e.target.value.replace(/\D/g, '') })} placeholder="Punten (0 = alleen eer)" />
            {daySelect(award.day, (v) => setAward({ ...award, day: v }))}
          </div>
          <button className="btn-primary w-full">Uitreiken</button>
        </form>
        <div className="card mt-3 divide-y divide-white/5">
          {(data.data?.awards ?? []).map((a) => (
            <div key={a.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="text-xl">{a.emoji}</span>
              <span className="flex-1"><b>{a.title}</b> — {byId.get(a.participant_id)?.name}</span>
              <b>{a.points ? `+${a.points}` : ''}</b>
              <button onClick={() => del('awards', a.id, 'Deze award')} className="p-1 text-white/40" aria-label="Verwijderen"><Trash2 size={14} /></button>
            </div>
          ))}
          {data.data?.awards.length === 0 && <p className="p-3 text-center text-sm text-white/50">Nog geen extra awards.</p>}
        </div>
      </Section>
    </div>
  )
}
