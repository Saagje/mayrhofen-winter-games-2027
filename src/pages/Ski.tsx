import { useState } from 'react'
import { MountainSnow } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q } from '../lib/supabase'
import type { SkiStat } from '../lib/types'
import { PageHeader, Tabs, Section } from '../components/ui'
import { SkiForm } from '../components/SkiForm'
import { Leaderboard } from '../components/Leaderboard'
import { computeMetricStandings } from '../lib/standings'
import { formatDay, minutesToText } from '../lib/time'
import { num } from '../lib/format'

type Metric = 'km' | 'vertical_m' | 'runs' | 'lifts' | 'ski_minutes'
const metrics: { value: Metric; label: string; unit: string; fmt: (n: number) => string }[] = [
  { value: 'km', label: 'Kilometers', unit: 'km', fmt: (n) => num(n, 1) },
  { value: 'vertical_m', label: 'Hoogtemeters', unit: 'm', fmt: (n) => num(n) },
  { value: 'runs', label: 'Afdalingen', unit: '', fmt: (n) => num(n) },
  { value: 'lifts', label: 'Liftritten', unit: '', fmt: (n) => num(n) },
  { value: 'ski_minutes', label: 'Skitijd', unit: '', fmt: (n) => minutesToText(n) },
]

export default function Ski() {
  const { meId, participants, days, today } = useApp()
  const [tab, setTab] = useState<'invoer' | 'dag' | 'week'>('invoer')
  const [day, setDay] = useState(days.includes(today) ? today : days[0])
  const [metric, setMetric] = useState<Metric>('km')
  const stats = useLive(['ski_stats'], async () => (await q(supabase.from('ski_stats').select('*').order('day'))) as SkiStat[])
  const all = stats.data ?? []
  const mine = all.filter((s) => s.participant_id === meId)
  const m = metrics.find((x) => x.value === metric)!

  const val = (s: SkiStat) => Number(s[metric])
  const rows =
    tab === 'dag'
      ? computeMetricStandings(participants, (p) => all.filter((s) => s.participant_id === p.id && s.day === day).reduce((a, s) => a + val(s), 0))
      : computeMetricStandings(participants, (p) => all.filter((s) => s.participant_id === p.id).reduce((a, s) => a + val(s), 0))

  const groupTotal = all.reduce((a, s) => ({ km: a.km + Number(s.km), v: a.v + s.vertical_m, r: a.r + s.runs }), { km: 0, v: 0, r: 0 })

  return (
    <div>
      <PageHeader title="Mijn kilometers" subtitle="Elke skidag bijhouden" icon={<MountainSnow className="text-ice-300" />} />
      <Tabs value={tab} onChange={setTab} options={[{ value: 'invoer', label: 'Mijn invoer' }, { value: 'dag', label: 'Dagklassement' }, { value: 'week', label: 'Weekklassement' }]} />

      {tab === 'invoer' ? (
        <>
          <SkiForm participantId={meId!} day={day} days={days} onDayChange={setDay} existing={mine.find((s) => s.day === day)} onSaved={stats.reload} />
          <Section title="Mijn skidagen" className="mt-5">
            {mine.length === 0 ? (
              <p className="card p-4 text-center text-sm text-white/60">Nog geen skidagen ingevoerd.</p>
            ) : (
              <div className="card divide-y divide-white/5">
                {mine.map((s) => (
                  <button key={s.id} onClick={() => setDay(s.day)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                    <span className="w-24 text-sm font-semibold">{formatDay(s.day)}</span>
                    <span className="flex-1 text-sm text-white/70">{num(Number(s.km), 1)} km · {num(s.vertical_m)} m · {s.runs} afd. · {minutesToText(s.ski_minutes)}</span>
                  </button>
                ))}
              </div>
            )}
          </Section>
        </>
      ) : (
        <>
          <div className="card mb-4 grid grid-cols-3 p-3 text-center">
            <div><p className="h-display text-xl">{num(groupTotal.km, 0)}</p><p className="text-[11px] text-ice-300">km samen</p></div>
            <div><p className="h-display text-xl">{num(groupTotal.v)}</p><p className="text-[11px] text-ice-300">hoogtemeters</p></div>
            <div><p className="h-display text-xl">{num(groupTotal.r)}</p><p className="text-[11px] text-ice-300">afdalingen</p></div>
          </div>
          {tab === 'dag' && <Tabs value={day} onChange={setDay} options={days.map((d, i) => ({ value: d, label: `Dag ${i + 1}` }))} />}
          <Tabs value={metric} onChange={setMetric} options={metrics.map((x) => ({ value: x.value, label: x.label }))} />
          <Leaderboard rows={rows} unit={m.unit} format={m.fmt} showChange={false} empty="Nog geen gegevens" />
        </>
      )}
    </div>
  )
}
