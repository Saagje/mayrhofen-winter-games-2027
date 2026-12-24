import { useState } from 'react'
import { CalendarClock, Pencil, Plus, Trash2, Bell, BellOff } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q, errMsg } from '../lib/supabase'
import { addDays, formatDay, tripDays } from '../lib/time'
import { Empty, Modal, PageHeader, Spinner, toast, useConfirm } from '../components/ui'

export type ScheduleItem = { id: string; day: string; at: string; title: string; location: string | null; emoji: string; notify: boolean; notified_at: string | null }

export function useSchedule() {
  return useLive(['schedule_items'], async () => (await q(supabase.from('schedule_items').select('*').order('day').order('at'))) as ScheduleItem[])
}

/** Huidige tijd in Oostenrijk als "HH:MM". */
export function viennaTime() {
  return new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Vienna', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
}

export default function Schedule() {
  const { me, settings, today } = useApp()
  const data = useSchedule()
  const confirm = useConfirm()
  const [edit, setEdit] = useState<Partial<ScheduleItem> | null>(null)
  if (!data.data || !settings) return <Spinner />
  const admin = !!me?.is_admin
  const days = tripDays(addDays(settings.trip_start, -1), settings.trip_end)
  const items = data.data
  const now = viennaTime()

  async function remove(x: ScheduleItem) {
    if (!(await confirm.ask(`“${x.title}” verwijderen?`))) return
    const r = await supabase.from('schedule_items').delete().eq('id', x.id)
    if (r.error) toast(errMsg(r.error), 'err')
  }

  return (
    <div>
      {confirm.node}
      <PageHeader title="Dagprogramma" subtitle="Wat staat er wanneer gepland" icon={<CalendarClock className="text-ice-300" />} right={admin && <button className="btn-primary btn-sm" onClick={() => setEdit({ day: days.includes(today) ? today : days[0], at: '19:00', emoji: '📌', notify: true })}><Plus size={18} /> Nieuw</button>} />
      {items.length === 0 && <Empty icon="🗓️" text={admin ? 'Nog niets gepland. Tik op "Nieuw" om bijvoorbeeld vertrek, skiles of het diner toe te voegen.' : 'De beheerder heeft nog niets gepland.'} />}
      {days.map((d) => {
        const list = items.filter((x) => x.day === d)
        if (!list.length) return null
        return (
          <div key={d} className="mb-4">
            <h2 className={`mb-2 px-1 text-sm font-bold uppercase tracking-wider ${d === today ? 'text-orange-400' : 'text-ice-200'}`}>{d === today ? 'Vandaag · ' : ''}{formatDay(d)}</h2>
            <div className="card divide-y divide-white/5">
              {list.map((x) => {
                const past = d < today || (d === today && x.at.slice(0, 5) < now)
                return (
                  <div key={x.id} className={`flex items-center gap-3 px-4 py-3 ${past ? 'opacity-45' : ''}`}>
                    <span className="w-12 shrink-0 font-mono text-sm font-bold text-ice-200">{x.at.slice(0, 5)}</span>
                    <span className="text-2xl">{x.emoji}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{x.title}</p>
                      {x.location && <p className="truncate text-xs text-white/50">📍 {x.location}</p>}
                    </div>
                    {admin && (
                      <div className="flex gap-1">
                        <button className="rounded-lg bg-white/10 p-1.5" onClick={() => setEdit(x)} aria-label="Bewerken"><Pencil size={14} /></button>
                        <button className="rounded-lg bg-white/10 p-1.5 text-red-300" onClick={() => remove(x)} aria-label="Verwijderen"><Trash2 size={14} /></button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
      <p className="mt-2 px-1 text-xs text-white/40">Iedereen krijgt 30 minuten van tevoren een melding (als meldingen aan staan).</p>
      {edit && <ItemForm x={edit} days={days} onClose={() => setEdit(null)} />}
    </div>
  )
}

function ItemForm({ x, days, onClose }: { x: Partial<ScheduleItem>; days: string[]; onClose: () => void }) {
  const [f, setF] = useState({ day: x.day ?? days[0], at: (x.at ?? '19:00').slice(0, 5), emoji: x.emoji ?? '📌', title: x.title ?? '', location: x.location ?? '', notify: x.notify ?? true })
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const row = { day: f.day, at: f.at, emoji: f.emoji || '📌', title: f.title.trim(), location: f.location.trim() || null, notify: f.notify }
    const r = x.id ? await supabase.from('schedule_items').update(row).eq('id', x.id) : await supabase.from('schedule_items').insert(row)
    if (r.error) return toast(errMsg(r.error), 'err')
    toast('Opgeslagen')
    onClose()
  }
  return (
    <Modal open onClose={onClose} title={x.id ? 'Bewerken' : 'Nieuw in het programma'}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="label">Dag</span>
            <select className="input" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })}>{days.map((d) => <option key={d} value={d}>{formatDay(d)}</option>)}</select>
          </label>
          <label className="block"><span className="label">Tijd</span><input type="time" className="input" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} required /></label>
        </div>
        <div className="flex gap-2">
          <input className="input w-16 text-center text-xl" value={f.emoji} onChange={(e) => setF({ ...f, emoji: e.target.value })} maxLength={4} aria-label="Emoji" />
          <input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Bijv. Diner bij de Brück'n Stadl" required minLength={2} maxLength={120} />
        </div>
        <input className="input" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Plek (optioneel)" maxLength={120} />
        <button type="button" onClick={() => setF({ ...f, notify: !f.notify })} className={`chip py-2 text-sm ${f.notify ? 'bg-orange-500 text-white' : 'bg-white/10'}`}>
          {f.notify ? <><Bell size={14} /> Melding 30 min vooraf</> : <><BellOff size={14} /> Geen melding</>}
        </button>
        <button className="btn-primary w-full">Opslaan</button>
      </form>
    </Modal>
  )
}
