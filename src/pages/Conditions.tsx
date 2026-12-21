import { useEffect, useState } from 'react'
import { MountainSnow, ExternalLink } from 'lucide-react'
import { PageHeader, Spinner, Tabs } from '../components/ui'
import { formatDateTime } from '../lib/time'

type Item = { name: string; status: string; kind: string; difficulty: string | null }
type Cond = {
  lifts: { updated: string | null; lifts: Item[]; slopes: Item[]; liftsOpen: number; slopesOpen: number } | null
  avalanche: { day: string; regions: { region: string; level: number; ratings: { level: number; value: string; above: string | null; below: string | null }[]; problems: string[]; highlights: string | null; validTo: string | null }[] } | null
}
type Snow = { current: { snow_depth: number; temperature_2m: number }; daily: { snowfall_sum: number[] } }

const LEVEL_NL = ['onbekend', 'gering', 'matig', 'aanzienlijk', 'groot', 'zeer groot']
const LEVEL_COLOR = ['bg-white/20', 'bg-[#ccff66] text-navy-900', 'bg-[#ffff00] text-navy-900', 'bg-[#ff9900] text-navy-900', 'bg-[#ff0000]', 'bg-[#a00000]']
const PROBLEM_NL: Record<string, string> = { new_snow: 'verse sneeuw', wind_slab: 'ijzelplaten door wind', persistent_weak_layers: 'oude zwakke lagen', wet_snow: 'natte sneeuw', gliding_snow: 'glijsneeuw', cornices: 'overhangende sneeuw', no_distinct_problem: 'geen duidelijk probleem', favourable_situation: 'gunstige situatie' }
const bound = (x: string) => (x === 'treeline' ? 'de boomgrens' : `${x} m`)
const DIFF: Record<string, string> = { easy: '🔵', medium: '🔴', difficult: '⚫', freeride: '🟠' }

// Penken op ±2000 m voor sneeuwhoogte bovenop de berg
const SNOW_URL = 'https://api.open-meteo.com/v1/forecast?latitude=47.17&longitude=11.83&elevation=2000&current=snow_depth,temperature_2m&daily=snowfall_sum&timezone=Europe%2FVienna&forecast_days=3'

export default function Conditions() {
  const [c, setC] = useState<Cond | null>(null)
  const [snow, setSnow] = useState<Snow | null>(null)
  const [err, setErr] = useState(false)
  const [tab, setTab] = useState<'liften' | 'pistes'>('liften')
  useEffect(() => {
    fetch('/api/conditions').then((r) => r.json()).then(setC).catch(() => setErr(true))
    fetch(SNOW_URL).then((r) => r.json()).then(setSnow).catch(() => {})
  }, [])

  const list = (tab === 'liften' ? c?.lifts?.lifts : c?.lifts?.slopes) ?? []
  const sorted = [...list].sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open') || a.name.localeCompare(b.name, 'nl', { numeric: true }))

  return (
    <div>
      <PageHeader title="Pistes & condities" subtitle="Live uit Mayrhofen" icon={<MountainSnow className="text-ice-300" />} />
      {!c && !err && <Spinner />}
      {err && <p className="card mb-3 p-4 text-sm text-white/70">De live gegevens zijn nu niet bereikbaar. Probeer het later opnieuw.</p>}

      <div className="mb-4 grid grid-cols-3 gap-2">
        <div className="card p-3 text-center"><p className="text-[11px] text-ice-300">Liften open</p><p className="h-display text-2xl">{c?.lifts ? `${c.lifts.liftsOpen}/${c.lifts.lifts.length}` : '–'}</p></div>
        <div className="card p-3 text-center"><p className="text-[11px] text-ice-300">Pistes open</p><p className="h-display text-2xl">{c?.lifts ? `${c.lifts.slopesOpen}/${c.lifts.slopes.length}` : '–'}</p></div>
        <div className="card p-3 text-center"><p className="text-[11px] text-ice-300">Sneeuw boven</p><p className="h-display text-2xl">{snow ? `${Math.round(snow.current.snow_depth * 100)} cm` : '–'}</p></div>
      </div>
      {snow && snow.daily.snowfall_sum.some((x) => x > 0) && (
        <p className="card mb-4 p-3 text-sm">❄️ Verse sneeuw verwacht: {snow.daily.snowfall_sum.map((x, i) => `${['vandaag', 'morgen', 'overmorgen'][i]} ${Math.round(x)} cm`).join(' · ')}</p>
      )}

      {c?.avalanche && (
        <div className="mb-4">
          <h2 className="mb-2 px-1 text-sm font-bold uppercase tracking-wider text-ice-200">Lawinegevaar</h2>
          <div className="grid gap-2">
            {c.avalanche.regions.map((r) => (
              <div key={r.region} className="card p-4">
                <div className="flex items-center gap-3">
                  <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-2xl font-black ${LEVEL_COLOR[r.level]}`}>{r.level || '?'}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold capitalize">{LEVEL_NL[r.level]}</p>
                    <p className="text-xs text-white/60">{r.region}</p>
                  </div>
                </div>
                {r.ratings.length > 1 && <p className="mt-2 text-xs text-white/70">{r.ratings.map((x) => `${x.above ? `boven ${bound(x.above)}` : x.below ? `onder ${bound(x.below)}` : 'overal'}: ${LEVEL_NL[x.level]}`).join(' · ')}</p>}
                {r.problems.length > 0 && <p className="mt-1 text-xs text-white/70">Let op: {r.problems.map((p) => PROBLEM_NL[p] ?? p).join(', ')}</p>}
              </div>
            ))}
          </div>
          <p className="mt-2 px-1 text-xs text-white/40">Bron: Lawinenwarndienst Tirol (avalanche.report). Buiten de piste skiën doe je op eigen risico; volg altijd de officiële waarschuwingen.</p>
        </div>
      )}

      {c?.lifts && (
        <>
          <Tabs value={tab} onChange={setTab} options={[{ value: 'liften', label: `Liften (${c.lifts.liftsOpen})` }, { value: 'pistes', label: `Pistes (${c.lifts.slopesOpen})` }]} />
          <div className="card divide-y divide-white/5">
            {sorted.map((x, i) => (
              <div key={x.name + i} className="flex items-center gap-3 px-4 py-2.5">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${x.status === 'open' ? 'bg-green-400' : x.status === 'closed' ? 'bg-red-400' : 'bg-white/30'}`} />
                <span className="flex-1 text-sm">{tab === 'pistes' && x.difficulty ? `${DIFF[x.difficulty] ?? ''} ` : ''}{x.name}</span>
                <span className="text-xs text-white/40">{tab === 'liften' ? x.kind : ''}</span>
              </div>
            ))}
          </div>
          {c.lifts.updated && <p className="mt-2 px-1 text-xs text-white/40">Bijgewerkt: {formatDateTime(c.lifts.updated + (c.lifts.updated.endsWith('Z') ? '' : '+01:00'))}</p>}
        </>
      )}
      <a href="https://zillertal.intermaps.com/mayrhofen?show=lifts,slopes" target="_blank" rel="noreferrer" className="btn-ghost mt-4 w-full">Interactieve pistekaart <ExternalLink size={16} /></a>
    </div>
  )
}
