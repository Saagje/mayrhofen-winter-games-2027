import type { Participant } from '../lib/types'
import { Avatar } from './ui'

export type PodiumEntry = { participant: Participant; place: number; value: string }

const heights = { 1: 'h-28', 2: 'h-20', 3: 'h-14' } as Record<number, string>
const colors = {
  1: 'from-gold to-amber-600 text-navy-900',
  2: 'from-silver to-slate-400 text-navy-900',
  3: 'from-bronze to-orange-800 text-white',
} as Record<number, string>

/** Geanimeerd podium. Bij gelijke stand staan meerdere personen op dezelfde trede. */
export function Podium({ entries, big = false }: { entries: PodiumEntry[]; big?: boolean }) {
  const byPlace = (n: number) => entries.filter((e) => e.place === n)
  const order = [2, 1, 3]
  const size = big ? 96 : 52
  return (
    <div className="flex items-end justify-center gap-2 pt-4">
      {order.map((place, col) => {
        const list = byPlace(place)
        return (
          <div key={place} className="flex w-1/3 max-w-[12rem] flex-col items-center">
            <div className="mb-2 flex min-h-10 flex-wrap items-end justify-center gap-1">
              {list.map((e, i) => (
                <div key={e.participant.id} className="animate-pop flex flex-col items-center" style={{ animationDelay: `${(2 - col) * 350 + 700 + i * 120}ms` }}>
                  {place === 1 && <span className={big ? 'text-5xl' : 'text-2xl'}>👑</span>}
                  <Avatar p={e.participant} size={list.length > 1 ? size * 0.75 : size} ring={place === 1 ? 'gold' : place === 2 ? 'silver' : 'bronze'} />
                  <span className={`mt-1 max-w-[6.5rem] truncate text-center font-bold ${big ? 'text-2xl max-w-[12rem]' : 'text-xs'}`}>{e.participant.name}</span>
                  <span className={`${big ? 'text-lg' : 'text-[10px]'} text-white/60`}>{e.value}</span>
                </div>
              ))}
            </div>
            <div
              className={`animate-rise w-full rounded-t-2xl bg-gradient-to-b ${colors[place]} ${big ? { 1: 'h-56', 2: 'h-40', 3: 'h-28' }[place] : heights[place]} grid place-items-start justify-center pt-2 shadow-lg`}
              style={{ animationDelay: `${(2 - col) * 350}ms` }}
            >
              <span className={`h-display ${big ? 'text-6xl' : 'text-2xl'}`}>{place}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
