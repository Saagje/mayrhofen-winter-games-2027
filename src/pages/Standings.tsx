import { useState } from 'react'
import { Trophy } from 'lucide-react'
import { useApp } from '../lib/app'
import { useLive } from '../hooks/useLive'
import { supabase, q } from '../lib/supabase'
import { computeMetricStandings, computeStandings } from '../lib/standings'
import type { SkiStat } from '../lib/types'
import { Leaderboard } from '../components/Leaderboard'
import { PageHeader, Tabs } from '../components/ui'
import { formatDay } from '../lib/time'
import { num } from '../lib/format'

type Tab = 'algemeen' | 'dag' | 'ski' | 'awards' | 'voorspellingen' | 'km' | 'afdalingen' | 'hoogtemeters'

export default function Standings() {
  const { participants, ledger, today, days, settings } = useApp()
  const [tab, setTab] = useState<Tab>('algemeen')
  const defaultDay = days.includes(today) ? today : days[0]
  const [day, setDay] = useState(defaultDay)
  const ski = useLive(['ski_stats'], async () => (await q(supabase.from('ski_stats').select('*'))) as SkiStat[])

  const sum = (pid: string, f: (s: SkiStat) => number) => (ski.data ?? []).filter((s) => s.participant_id === pid).reduce((a, s) => a + f(s), 0)

  let content
  if (tab === 'algemeen')
    content = (
      <>
        <Leaderboard rows={computeStandings(participants, ledger, { today, base: settings?.start_points ?? 0 })} />
        {!!settings?.start_points && <p className="mt-3 px-2 text-center text-xs text-white/40">Iedereen begint met {settings.start_points} startpunten. Die tellen alleen mee in dit totaal.</p>}
      </>
    )
  else if (tab === 'dag') content = <Leaderboard rows={computeStandings(participants, ledger, { day })} showChange={false} empty="Nog geen punten op deze dag" />
  else if (tab === 'ski') content = <Leaderboard rows={computeStandings(participants, ledger, { today, sources: ['ski'] })} />
  else if (tab === 'awards') content = <Leaderboard rows={computeStandings(participants, ledger, { today, sources: ['stemmen', 'award'] })} />
  else if (tab === 'voorspellingen') content = <Leaderboard rows={computeStandings(participants, ledger, { today, sources: ['voorspellingen'] })} empty="Nog geen voorspellingen beoordeeld" />
  else if (tab === 'km') content = <Leaderboard rows={computeMetricStandings(participants, (p) => sum(p.id, (s) => Number(s.km)))} unit="km" format={(n) => num(n, 1)} showChange={false} empty="Nog geen kilometers geregistreerd" />
  else if (tab === 'afdalingen') content = <Leaderboard rows={computeMetricStandings(participants, (p) => sum(p.id, (s) => s.runs))} unit="" showChange={false} empty="Nog geen afdalingen geregistreerd" />
  else content = <Leaderboard rows={computeMetricStandings(participants, (p) => sum(p.id, (s) => s.vertical_m))} unit="m" format={(n) => num(n)} showChange={false} empty="Nog geen hoogtemeters geregistreerd" />

  const info: Record<Tab, string> = {
    algemeen: 'Alle punten opgeteld: stemrondes, voorspellingen, ski-dagtoppers, awards en bonuspunten. Pijltjes tonen de verandering t.o.v. gisteren.',
    dag: 'Punten die op de gekozen dag zijn verdiend.',
    ski: 'Per dag krijgen de top 3 in kilometers, hoogtemeters en afdalingen 3, 2 en 1 punt. Snelheid levert bewust géén punten op.',
    awards: 'Punten uit de dagelijkse stemrondes (5/3/1) en extra awards.',
    voorspellingen: 'Elke juiste voorspelling levert 3 punten op.',
    km: 'Totaal aantal geskiede kilometers deze week.',
    afdalingen: 'Totaal aantal afdalingen deze week.',
    hoogtemeters: 'Totaal aantal hoogtemeters (afdalend) deze week.',
  }

  return (
    <div>
      <PageHeader title="Klassement" subtitle="Live" icon={<Trophy className="text-gold" />} />
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'algemeen', label: 'Algemeen' },
          { value: 'dag', label: 'Dag' },
          { value: 'ski', label: 'Ski' },
          { value: 'awards', label: 'Awards' },
          { value: 'voorspellingen', label: 'Voorspellingen' },
          { value: 'km', label: 'Kilometers' },
          { value: 'afdalingen', label: 'Afdalingen' },
          { value: 'hoogtemeters', label: 'Hoogtemeters' },
        ]}
      />
      {tab === 'dag' && (
        <Tabs value={day} onChange={setDay} options={days.map((d, i) => ({ value: d, label: `Dag ${i + 1} · ${formatDay(d)}` }))} />
      )}
      <p className="mb-3 px-1 text-xs text-white/50">{info[tab]}</p>
      {content}
    </div>
  )
}
