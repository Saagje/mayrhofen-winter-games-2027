import type { LedgerRow, Participant } from './types'

export type Standing = {
  participant: Participant
  points: number
  /** Verdiende punten, zonder startpunten */
  earned: number
  rank: number
  prevRank: number | null
  change: number | null
}

/** Rangschikking met gedeelde plaatsen (1, 1, 3, …). */
export function rankBy<T>(items: T[], score: (t: T) => number): Map<T, number> {
  const sorted = [...items].sort((a, b) => score(b) - score(a))
  const ranks = new Map<T, number>()
  sorted.forEach((it, i) => {
    const prev = sorted[i - 1]
    ranks.set(it, i > 0 && score(prev) === score(it) ? ranks.get(prev)! : i + 1)
  })
  return ranks
}

/**
 * Berekent een klassement uit het puntenoverzicht.
 * Positieverandering = verschil met de stand tot en met gisteren.
 */
export function computeStandings(
  participants: Participant[],
  rows: LedgerRow[],
  opts: { sources?: LedgerRow['source'][]; day?: string; today?: string; base?: number } = {},
): Standing[] {
  const active = participants.filter((p) => p.active)
  const filtered = rows.filter((r) => (!opts.sources || opts.sources.includes(r.source)) && (!opts.day || r.day === opts.day))
  const total = new Map<string, number>()
  const prev = new Map<string, number>()
  for (const r of filtered) {
    total.set(r.participant_id, (total.get(r.participant_id) ?? 0) + r.points)
    if (opts.today && r.day < opts.today) prev.set(r.participant_id, (prev.get(r.participant_id) ?? 0) + r.points)
  }
  const ranks = rankBy(active, (p) => total.get(p.id) ?? 0)
  const prevRanks = rankBy(active, (p) => prev.get(p.id) ?? 0)
  const hasPrev = !opts.day && opts.today && filtered.some((r) => r.day < opts.today!)
  return active
    .map((p) => {
      const rank = ranks.get(p)!
      const prevRank = hasPrev ? prevRanks.get(p)! : null
      const earned = total.get(p.id) ?? 0
      return { participant: p, points: earned + (opts.base ?? 0), earned, rank, prevRank, change: prevRank === null ? null : prevRank - rank }
    })
    .sort((a, b) => a.rank - b.rank || a.participant.name.localeCompare(b.participant.name))
}

/** Klassement op basis van een willekeurige score (bv. kilometers). */
export function computeMetricStandings(participants: Participant[], score: (p: Participant) => number): Standing[] {
  const active = participants.filter((p) => p.active)
  const ranks = rankBy(active, score)
  return active
    .map((p) => ({ participant: p, points: score(p), earned: score(p), rank: ranks.get(p)!, prevRank: null, change: null }))
    .sort((a, b) => a.rank - b.rank || a.participant.name.localeCompare(b.participant.name))
}
