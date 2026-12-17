import { useState } from 'react'
import { useApp } from '../../lib/app'
import { useLive } from '../../hooks/useLive'
import { supabase, q } from '../../lib/supabase'
import type { SkiStat } from '../../lib/types'
import { SkiForm } from '../../components/SkiForm'
import { Section } from '../../components/ui'

export function StatsAdmin() {
  const { participants, days, today } = useApp()
  const active = participants.filter((p) => p.active)
  const [pid, setPid] = useState(active[0]?.id ?? '')
  const [day, setDay] = useState(days.includes(today) ? today : days[0])
  const stats = useLive(['ski_stats'], async () => (await q(supabase.from('ski_stats').select('*').eq('participant_id', pid))) as SkiStat[], [pid])
  return (
    <Section title="Skistatistieken corrigeren">
      <label className="mb-3 block">
        <span className="label">Deelnemer</span>
        <select className="input" value={pid} onChange={(e) => setPid(e.target.value)}>
          {active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {pid && <SkiForm participantId={pid} day={day} days={days} onDayChange={setDay} existing={stats.data?.find((s) => s.day === day)} onSaved={stats.reload} />}
      <p className="mt-2 px-1 text-xs text-white/40">Elke correctie door een beheerder wordt vastgelegd in het logboek.</p>
    </Section>
  )
}
