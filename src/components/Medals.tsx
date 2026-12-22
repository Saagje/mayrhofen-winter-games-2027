import type { Participant, RoundResult, VoteCategory, VoteRound } from '../lib/types'
import { Avatar } from './ui'

/** De drie echte wisselmedailles. Ze gaan elke avond naar de winnaar van die stemcategorie. */
export const MEDALS = [
  { slug: 'mvp', prize: 'Gouden medaille', icon: '🥇' },
  { slug: 'pechvogel', prize: 'Medaille met koeienbel', icon: '🔔' },
  { slug: 'clown', prize: 'Medaille met roze heuptas', icon: '👛' },
] as const

export type MedalState = {
  slug: string
  prize: string
  icon: string
  cat?: VoteCategory
  holders: string[]
  holderDay?: string
  wins: { id: string; n: number }[]
  leaders: string[]
}

export function medalStates(rounds: VoteRound[], results: RoundResult[], cats: VoteCategory[]): MedalState[] {
  const pub = rounds.filter((r) => r.status === 'gepubliceerd').sort((a, b) => (a.day + (a.published_at ?? '')).localeCompare(b.day + (b.published_at ?? '')))
  return MEDALS.map((m) => {
    const cat = cats.find((c) => c.slug === m.slug)
    const firsts = cat ? results.filter((r) => r.category_id === cat.id && r.place === 1) : []
    let holders: string[] = []
    let holderDay: string | undefined
    for (const r of pub) {
      const w = firsts.filter((f) => f.round_id === r.id).map((f) => f.participant_id)
      if (w.length) { holders = w; holderDay = r.day }
    }
    const pubIds = new Set(pub.map((r) => r.id))
    const count = new Map<string, number>()
    for (const f of firsts) if (pubIds.has(f.round_id)) count.set(f.participant_id, (count.get(f.participant_id) ?? 0) + 1)
    const wins = [...count].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n)
    const leaders = wins.filter((w) => w.n === wins[0]?.n).map((w) => w.id)
    return { ...m, cat, holders, holderDay, wins, leaders }
  })
}

export function MedalsCard({ states, byId }: { states: MedalState[]; byId: Map<string, Participant> }) {
  const names = (ids: string[]) => ids.map((id) => byId.get(id)?.name ?? '?').join(' & ')
  return (
    <div className="card mb-5 overflow-hidden">
      <div className="bg-gradient-to-r from-gold/30 to-orange-500/20 px-4 py-3">
        <p className="h-display text-xl">🏅 Wisselmedailles</p>
        <p className="text-xs text-white/70">De winnaar van elke avond draagt de medaille. Wie hem aan het eind van de week het vaakst won, mag hem houden. Gelijk? Dan beslist een duel.</p>
      </div>
      <div className="divide-y divide-white/5">
        {states.map((m) => (
          <div key={m.slug} className="px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="text-3xl">{m.icon}</span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">{m.cat ? `${m.cat.emoji} ${m.cat.name}` : m.slug}</p>
                <p className="text-xs text-white/50">{m.prize}</p>
              </div>
              {m.holders.length > 0 ? (
                <div className="flex items-center gap-2 text-right">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-gold">Draagt hem nu</p>
                    <p className="text-sm font-semibold">{names(m.holders)}</p>
                  </div>
                  <div className="flex -space-x-2">{m.holders.map((id) => <Avatar key={id} p={byId.get(id)} size={36} ring="gold" />)}</div>
                </div>
              ) : (
                <p className="text-xs text-white/40">Nog niet uitgereikt</p>
              )}
            </div>
            {m.wins.length > 0 && (
              <p className="mt-2 text-xs text-white/60">
                Vaakst gewonnen: {m.wins.slice(0, 4).map((w) => `${byId.get(w.id)?.name ?? '?'} ${w.n}×`).join(' · ')}
                {m.leaders.length > 1 && <span className="text-orange-300"> · gelijk, duel beslist</span>}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
