import { Link } from 'react-router-dom'
import type { Standing } from '../lib/standings'
import { Avatar, Empty, RankChange, medalFor, ringFor } from './ui'
import { useApp } from '../lib/app'

const rowStyle = (rank: number) =>
  rank === 1
    ? 'bg-gradient-to-r from-gold/30 via-gold/10 to-transparent border-gold/50'
    : rank === 2
      ? 'bg-gradient-to-r from-silver/25 via-silver/5 to-transparent border-silver/40'
      : rank === 3
        ? 'bg-gradient-to-r from-bronze/30 via-bronze/5 to-transparent border-bronze/50'
        : 'bg-white/5 border-white/10'

export function Leaderboard({ rows, unit = 'pt', format = (n: number) => String(n), showChange = true, empty = 'Nog geen punten' }: { rows: Standing[]; unit?: string; format?: (n: number) => string; showChange?: boolean; empty?: string }) {
  const { meId } = useApp()
  if (!rows.length || rows.every((r) => r.points === 0)) return <Empty icon="🏁" text={empty} />
  return (
    <ol className="flex flex-col gap-2">
      {rows.map((r, i) => (
        <li key={r.participant.id} className="animate-fade" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
          <Link
            to={`/profiel/${r.participant.id}`}
            className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 ${rowStyle(r.rank)} ${r.participant.id === meId ? 'outline outline-2 outline-orange-500/70' : ''}`}
          >
            <span className="w-7 text-center text-lg font-extrabold">{medalFor(r.rank) ?? <span className="text-sm text-white/60">{r.rank}</span>}</span>
            <Avatar p={r.participant} size={40} ring={ringFor(r.rank)} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{r.participant.name}{r.participant.id === meId && <span className="ml-1.5 text-xs text-orange-400">(jij)</span>}</p>
              {r.participant.nickname && <p className="truncate text-xs text-white/50">{r.participant.nickname}</p>}
            </div>
            {showChange && <RankChange change={r.change} />}
            <span className="min-w-14 text-right text-lg font-extrabold tabular-nums">
              {format(r.points)}
              <span className="ml-0.5 text-xs font-semibold text-white/50">{unit}</span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  )
}
